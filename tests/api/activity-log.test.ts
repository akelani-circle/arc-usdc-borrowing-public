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
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ getUser: vi.fn(), insert: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({
    auth: { getUser: db.getUser },
    from: () => ({ insert: db.insert, select: () => ({ order: () => ({ limit: db.limit }) }) }),
  }),
}));

import { GET, POST } from "@/app/api/activity-log/route";

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/activity-log", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.getUser.mockReset().mockResolvedValue({ data: { user: { id: "u-1" } }, error: null });
  db.insert.mockReset().mockResolvedValue({ error: null });
  db.limit.mockReset().mockResolvedValue({ data: [], error: null });
});

describe("/api/activity-log", () => {
  it("needs a signed-in user", async () => {
    db.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await GET()).status).toBe(401);
    expect((await post({ label: "x" })).status).toBe(401);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("returns the saved entries", async () => {
    const entries = [{ id: 1, label: "Borrow", data: { a: 1 }, created_at: "2026-12-23T00:00:00Z" }];
    db.limit.mockResolvedValue({ data: entries, error: null });
    expect(await (await GET()).json()).toEqual({ entries });
    expect(db.limit).toHaveBeenCalledWith(50);
  });

  it("saves only the label and data, including responses over the usual 16 KiB", async () => {
    const data = { raw: "x".repeat(100_000) };
    expect((await post({ label: "Borrow", data, user_id: "someone-else" })).status).toBe(200);
    expect(db.insert).toHaveBeenCalledWith({ label: "Borrow", data });
  });

  it("refuses an entry without a label, and one that is far too large", async () => {
    expect((await post({ data: 1 })).status).toBe(400);
    expect((await post({ label: "Borrow", data: "x".repeat(1024 * 1024) })).status).toBe(413);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("does not show database errors to the browser", async () => {
    const error = { message: "secret table detail" };
    db.insert.mockResolvedValue({ error });
    db.limit.mockResolvedValue({ data: null, error });
    for (const res of [await post({ label: "x" }), await GET()]) {
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain("secret");
    }
  });
});
