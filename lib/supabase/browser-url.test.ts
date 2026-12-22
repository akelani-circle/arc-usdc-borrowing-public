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

import { createClient } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { authCookieName, browserSupabaseUrl } from "@/lib/supabase/browser-url";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import nextConfig from "@/next.config";
import { config as proxyConfig } from "@/proxy";

vi.mock("@supabase/ssr", () => ({ createBrowserClient: vi.fn(), createServerClient: vi.fn() }));

const LOCAL = "http://127.0.0.1:54321";
const HOSTED = "https://abc.supabase.co";
const PREVIEW = "https://xyz.preview.studio.arc.io";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("browserSupabaseUrl", () => {
  it.each(["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"])(
    "calls a local Supabase directly from %s",
    (page) => {
      expect(browserSupabaseUrl(LOCAL, new URL(page))).toBe(LOCAL);
    },
  );

  it.each([LOCAL, "http://localhost:54321"])(
    "goes through the app when %s is not reachable from the page",
    (url) => {
      expect(browserSupabaseUrl(url, new URL(`${PREVIEW}/`))).toBe(`${PREVIEW}/supabase-proxy`);
    },
  );

  it.each(["http://localhost:3000", PREVIEW])("calls a hosted Supabase directly from %s", (page) => {
    expect(browserSupabaseUrl(HOSTED, new URL(page))).toBe(HOSTED);
  });
});

describe("getSupabaseBrowserClient", () => {
  function clientArgs(supabaseUrl: string, page: string) {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
    vi.stubGlobal("location", new URL(page));
    getSupabaseBrowserClient();
    return vi.mocked(createBrowserClient).mock.calls[0];
  }

  it("keeps the server's cookie name when it goes through the app", () => {
    expect(clientArgs(LOCAL, PREVIEW)).toEqual([
      `${PREVIEW}/supabase-proxy`,
      "key",
      { cookieOptions: { name: "sb-127-auth-token" } },
    ]);
  });

  it.each([
    [LOCAL, "http://localhost:3000"],
    [HOSTED, PREVIEW],
  ])("leaves the defaults alone when it calls %s from %s", (supabaseUrl, page) => {
    expect(clientArgs(supabaseUrl, page)).toEqual([supabaseUrl, "key", undefined]);
  });

  it.each([LOCAL, "http://localhost:54321", HOSTED])(
    "names the cookie for %s the way supabase-js does",
    (url) => {
      const client = createClient(url, "key", { auth: { persistSession: false } });
      expect(authCookieName(url)).toBe((client as unknown as { storageKey: string }).storageKey);
    },
  );
});

describe("Supabase rewrites", () => {
  it("forwards only the auth and data APIs of a local Supabase", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", LOCAL);
    expect(await nextConfig.rewrites!()).toEqual([
      {
        source: "/supabase-proxy/:api(auth|rest)/v1/:path*",
        destination: `${LOCAL}/:api/v1/:path*`,
      },
    ]);
  });

  it.each([HOSTED, "", "your-project-url"])("adds nothing when the URL is %j", async (url) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    expect(await nextConfig.rewrites!()).toEqual([]);
  });
});

describe("proxy matcher", () => {
  const matches = (url: string) =>
    unstable_doesMiddlewareMatch({ config: proxyConfig, nextConfig: {}, url });

  it("skips forwarded Supabase calls and still covers the app", () => {
    expect(matches("/supabase-proxy/auth/v1/user")).toBe(false);
    expect(matches("/supabase-proxy/rest/v1/activity_log")).toBe(false);
    expect(matches("/")).toBe(true);
    expect(matches("/api/wallet-accounts/me")).toBe(true);
  });
});
