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

import { NextResponse } from "next/server";
import type { AuthError, User } from "@supabase/supabase-js";

import type { AuthResponse } from "@/lib/authUser";
import { badRequest, readJsonBody } from "@/lib/routeAuth";

/** A ready-made 403 when another site's page sent the request, so it cannot sign a visitor in or out. */
export function rejectCrossSite(req: Request): NextResponse | null {
  const site = req.headers.get("sec-fetch-site");
  return site === null || site === "same-origin"
    ? null
    : NextResponse.json({ message: "You are not allowed to do this." }, { status: 403 });
}

/** The email and password of a sign-in or sign-up request, or a ready-made error response. */
export async function readCredentials(
  req: Request,
): Promise<{ email: string; password: string } | { response: NextResponse }> {
  const denied = rejectCrossSite(req);
  if (denied) return { response: denied };
  const read = await readJsonBody(req);
  if ("response" in read) return read;

  const { email, password } = read.body;
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return { response: badRequest("Email and password are required.") };
  }
  return { email, password };
}

export function userResponse(user: User | null | undefined) {
  return NextResponse.json<AuthResponse>({ user: user ? { id: user.id, email: user.email } : null });
}

/** Supabase reports an unreachable server as status 0, which is not a valid response status. */
export function authErrorResponse(error: AuthError) {
  return NextResponse.json({ message: error.message }, { status: error.status || 503 });
}
