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
import { badRequest, readJsonBody, requireUser } from "@/lib/routeAuth";
import { logRouteError } from "@/lib/routeLog";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Entries hold raw Borrow Kit responses. The table caps the stored size at 256 KiB. */
const MAX_ENTRY_BYTES = 1024 * 1024;

/** The signed-in user's latest entries, newest first. Row level security scopes both calls. */
export async function GET() {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("activity_log")
    .select("id, label, data, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    logRouteError("activity-log", error);
    return NextResponse.json({ message: "Could not load your activity." }, { status: 500 });
  }
  return NextResponse.json({ entries: data });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const read = await readJsonBody(req, MAX_ENTRY_BYTES);
  if ("response" in read) return read.response;

  const { label, data } = read.body;
  if (typeof label !== "string" || !label) return badRequest("label is required.");

  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.from("activity_log").insert({ label, data });
  if (error) {
    logRouteError("activity-log", error);
    return NextResponse.json({ message: "Could not save the activity." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
