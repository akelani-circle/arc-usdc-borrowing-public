/**
 * Copyright 2026 Circle Internet Group, Inc.  All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

// @vitest-environment node
import { AuthError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  getUser: vi.fn(),
  exchangeCodeForSession: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: async () => ({ auth }) }));

import { GET as session } from "@/app/api/auth/session/route";
import { POST as signIn } from "@/app/api/auth/sign-in/route";
import { POST as signOut } from "@/app/api/auth/sign-out/route";
import { POST as signUp } from "@/app/api/auth/sign-up/route";

const CREDENTIALS = { email: "a@example.com", password: "secret-1" };
const USER = { id: "u-1", email: "a@example.com", app_metadata: { provider: "email" } };
const PUBLIC_USER = { id: "u-1", email: "a@example.com" };

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/auth/x", { method: "POST", body: JSON.stringify(body), headers });
const check = (query = "") => session(new Request(`http://localhost/api/auth/session${query}`));
const read = async (res: Response) => ({ status: res.status, body: await res.json() });

beforeEach(() => {
  Object.values(auth).forEach((method) => method.mockReset().mockResolvedValue({ data: {}, error: null }));
});

describe.each([
  ["sign-in", signIn],
  ["sign-up", signUp],
  ["sign-out", signOut],
])("POST /api/auth/%s", (_name, route) => {
  it.each(["cross-site", "same-site"])("refuses a %s request", async (site) => {
    expect((await route(post(CREDENTIALS, { "sec-fetch-site": site }))).status).toBe(403);
    Object.values(auth).forEach((method) => expect(method).not.toHaveBeenCalled());
  });
});

describe.each([
  ["sign-in", signIn],
  ["sign-up", signUp],
])("POST /api/auth/%s", (_name, route) => {
  it.each([{}, { email: "a@example.com" }, { ...CREDENTIALS, password: "" }, { ...CREDENTIALS, email: 1 }])(
    "rejects %j",
    async (body) => {
      expect((await route(post(body))).status).toBe(400);
      expect(auth.signInWithPassword).not.toHaveBeenCalled();
      expect(auth.signUp).not.toHaveBeenCalled();
    },
  );
});

describe("signing in", () => {
  it("answers with the user and no tokens", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: USER, session: { access_token: "secret-token" } },
      error: null,
    });
    const res = await signIn(post(CREDENTIALS, { "sec-fetch-site": "same-origin" }));
    expect(await read(res)).toEqual({ status: 200, body: { user: PUBLIC_USER } });
    expect(auth.signInWithPassword).toHaveBeenCalledWith(CREDENTIALS);
  });

  it("passes on why it failed", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: new AuthError("Invalid login credentials", 400),
    });
    expect(await read(await signIn(post(CREDENTIALS)))).toEqual({
      status: 400,
      body: { message: "Invalid login credentials" },
    });
  });

  it("answers 503 when Supabase cannot be reached", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: new AuthRetryableFetchError("fetch failed", 0),
    });
    expect((await signIn(post(CREDENTIALS))).status).toBe(503);
  });
});

describe("signing up", () => {
  it("signs in right away when no confirmation is needed", async () => {
    auth.signUp.mockResolvedValue({ data: { user: USER, session: { user: USER } }, error: null });
    expect((await read(await signUp(post(CREDENTIALS)))).body).toEqual({ user: PUBLIC_USER });
  });

  it("does not count as signed in until the email is confirmed", async () => {
    auth.signUp.mockResolvedValue({ data: { user: USER, session: null }, error: null });
    expect((await read(await signUp(post(CREDENTIALS)))).body).toEqual({ user: null });
  });
});

describe("GET /api/auth/session", () => {
  it("answers with the signed-in user", async () => {
    auth.getUser.mockResolvedValue({ data: { user: USER }, error: null });
    expect(await read(await check())).toEqual({ status: 200, body: { user: PUBLIC_USER } });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("answers null when nobody is signed in", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthError("Auth session missing!", 400) });
    expect(await read(await check())).toEqual({ status: 200, body: { user: null } });
  });

  it("does not report signed out when Supabase cannot be reached", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("fetch failed", 0) });
    expect((await check()).status).toBe(503);
  });

  it("finishes the sign-in of a confirmation link", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: USER }, error: null });
    expect((await read(await check("?code=abc"))).body).toEqual({ user: PUBLIC_USER });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });

  it("keeps the current login when the code is no good", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: new AuthError("expired", 400) });
    auth.getUser.mockResolvedValue({ data: { user: USER }, error: null });
    expect((await read(await check("?code=old"))).body).toEqual({ user: PUBLIC_USER });
  });
});
