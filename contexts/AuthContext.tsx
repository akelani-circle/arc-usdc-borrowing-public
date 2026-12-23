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

"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getJson, postJson } from "@/lib/api";
import type { AuthResponse, AuthUser } from "@/lib/authUser";
import { parseAuthError } from "@/lib/errors";

export type AuthStatus = "loading" | "signed-out" | "signed-in";

interface AuthValue {
  user: AuthUser | undefined;
  status: AuthStatus;
  isBusy: boolean;
  error: string | null;
  signUp: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AUTH_QUERY_KEY = ["auth", "session"] as const;

const AuthContext = createContext<AuthValue | null>(null);

export function useAuthSession() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthSession must be used within AuthProvider");
  return ctx;
}

async function fetchSession(): Promise<AuthResponse> {
  // Set when the page was opened from the link in a confirmation email. It works once.
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  if (!code) return getJson<AuthResponse>("/api/auth/session");

  url.searchParams.delete("code");
  window.history.replaceState(window.history.state, "", url);
  return getJson<AuthResponse>(`/api/auth/session?code=${encodeURIComponent(code)}`);
}

/**
 * The server holds the login and this only asks it who is signed in, so the app also works
 * where the browser cannot reach Supabase or set the login cookie, such as a hosted preview.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refetches when the tab gets focus, which picks up a sign-in or sign-out in another tab.
  const { data, isPending } = useQuery({ queryKey: AUTH_QUERY_KEY, queryFn: fetchSession });
  const user = data?.user ?? undefined;
  const status: AuthStatus = isPending ? "loading" : user ? "signed-in" : "signed-out";

  const submit = useCallback(
    async (path: string, body: unknown) => {
      setIsBusy(true);
      setError(null);
      try {
        const next = await postJson<AuthResponse>(path, body);
        // A check that started before this change must not overwrite it.
        await queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
        queryClient.setQueryData<AuthResponse>(AUTH_QUERY_KEY, next);
      } catch (err) {
        setError(parseAuthError(err).title);
      } finally {
        setIsBusy(false);
      }
    },
    [queryClient],
  );

  const signUp = useCallback(
    (email: string, password: string) => submit("/api/auth/sign-up", { email, password }),
    [submit],
  );
  const signIn = useCallback(
    (email: string, password: string) => submit("/api/auth/sign-in", { email, password }),
    [submit],
  );
  const signOut = useCallback(() => submit("/api/auth/sign-out", {}), [submit]);

  return (
    <AuthContext.Provider value={{ user, status, isBusy, error, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
