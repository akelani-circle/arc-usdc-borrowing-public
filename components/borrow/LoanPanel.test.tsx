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
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoanPanel } from "@/components/borrow/LoanPanel";
import { postJson } from "@/lib/api";
import { useUcwSession } from "@/contexts/UcwSessionContext";

vi.mock("@/lib/api", () => ({ postJson: vi.fn() }));
vi.mock("@/lib/activityLog", () => ({ logEvent: vi.fn() }));
vi.mock("@/contexts/UcwSessionContext", () => ({ useUcwSession: vi.fn() }));

const mockedPostJson = vi.mocked(postJson);
const CLOSED = "Loan closed — collateral returned.";

beforeEach(() => {
  mockedPostJson.mockReset();
  mockedPostJson.mockResolvedValue({ status: "confirmed" });
  vi.mocked(useUcwSession).mockReturnValue({
    session: { sessionId: "sess-1", userToken: "tok", encryptionKey: "key" },
  } as ReturnType<typeof useUcwSession>);
});

/** Closes loan-1 through the panel, then re-renders it the way the page does once the loan reads as closed. */
async function closeLoan() {
  const onSuccess = vi.fn();
  const { rerender } = render(<LoanPanel activeLoanId="loan-1" onSuccess={onSuccess} />);
  await userEvent.click(screen.getByRole("button", { name: "Quote close" }));
  const close = screen.getByRole("button", { name: "Close loan" });
  await waitFor(() => expect(close).toBeEnabled());
  await userEvent.click(close);
  await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  rerender(<LoanPanel activeLoanId={undefined} onSuccess={onSuccess} />);
}

describe("LoanPanel close result", () => {
  // Regression test: the close result lived inside the close controls, which
  // only render while there is an active loan. Once the refetched loans showed
  // the loan as closed, the controls and the "Loan closed" message vanished
  // together, so a successful close looked like nothing happened.
  it("keeps the close result after the loan is no longer active", async () => {
    await closeLoan();

    expect(screen.getByText(CLOSED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open loan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close loan" })).not.toBeInTheDocument();
  });

  it("clears the close result when the user starts a new action", async () => {
    await closeLoan();

    await userEvent.click(screen.getByRole("button", { name: "Quote" }));

    expect(screen.queryByText(CLOSED)).not.toBeInTheDocument();
  });
});
