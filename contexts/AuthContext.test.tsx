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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthProvider, useAuthSession } from "@/contexts/AuthContext";

const USER = { id: "u-1", email: "a@example.com" };
const fetchMock = vi.fn();

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderAuth() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useAuthSession(), { wrapper }).result;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("AuthProvider", () => {
  it("asks the server who is signed in", async () => {
    fetchMock.mockResolvedValue(reply({ user: USER }));
    const auth = renderAuth();
    expect(auth.current.status).toBe("loading");
    await waitFor(() => expect(auth.current.status).toBe("signed-in"));
    expect(auth.current.user).toEqual(USER);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/session");
  });

  it("signs in and out", async () => {
    fetchMock.mockResolvedValueOnce(reply({ user: null }));
    const auth = renderAuth();
    await waitFor(() => expect(auth.current.status).toBe("signed-out"));

    fetchMock.mockResolvedValueOnce(reply({ user: USER }));
    await act(() => auth.current.signIn("a@example.com", "secret-1"));
    await waitFor(() => expect(auth.current.status).toBe("signed-in"));

    fetchMock.mockResolvedValueOnce(reply({ user: null }));
    await act(() => auth.current.signOut());
    await waitFor(() => expect(auth.current.status).toBe("signed-out"));
  });

  it("explains a wrong password and stays signed out", async () => {
    fetchMock.mockResolvedValueOnce(reply({ user: null }));
    const auth = renderAuth();
    await waitFor(() => expect(auth.current.status).toBe("signed-out"));

    fetchMock.mockResolvedValueOnce(reply({ message: "Invalid login credentials" }, 400));
    await act(() => auth.current.signIn("a@example.com", "wrong-1"));
    await waitFor(() => expect(auth.current.error).toBe("That email or password isn't right."));
    expect(auth.current.status).toBe("signed-out");
  });

  it("hands over the code of a confirmation link and removes it from the address", async () => {
    window.history.replaceState(null, "", "/?code=a%2Bb&x=1");
    fetchMock.mockResolvedValue(reply({ user: USER }));
    const auth = renderAuth();
    await waitFor(() => expect(auth.current.status).toBe("signed-in"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/session?code=a%2Bb");
    expect(window.location.search).toBe("?x=1");
  });
});
