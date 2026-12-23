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

import { isAuthRetryableFetchError } from "@supabase/supabase-js";

import { authErrorResponse, userResponse } from "@/lib/authRoute";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Who is signed in. The link in a confirmation email opens the app with a one-time `code`;
 * passing it here finishes that sign-in. It only works in the browser that signed up, which
 * holds the matching verifier cookie.
 */
export async function GET(req: Request) {
  const supabase = await getSupabaseServerClient();

  const code = new URL(req.url).searchParams.get("code");
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return userResponse(data.user);
  }

  const { data, error } = await supabase.auth.getUser();
  // Supabase being unreachable does not mean the user is signed out.
  if (isAuthRetryableFetchError(error)) return authErrorResponse(error);
  return userResponse(data.user);
}
