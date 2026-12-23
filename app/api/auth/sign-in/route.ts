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

import { authErrorResponse, readCredentials, userResponse } from "@/lib/authRoute";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Signs in on the server so that the server sets the login cookie. Arc Studio's preview does
 * not pass on cookies that were created in the browser.
 */
export async function POST(req: Request) {
  const credentials = await readCredentials(req);
  if ("response" in credentials) return credentials.response;

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  return error ? authErrorResponse(error) : userResponse(data.user);
}
