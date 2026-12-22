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

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MarketInfo, ListLoansResult } from "@circle-fin/borrow-kit";
import { ApiError, postJson } from "@/lib/api";
import { useUcwSession, WALLET_BALANCES_QUERY_KEY } from "@/contexts/UcwSessionContext";

const REFETCH_INTERVAL = 15_000;

// Circle's KitError code for "the wallet's signing method isn't indexed yet" —
// expected for a few seconds right after PIN setup, not a real failure. Retry
// it on a short fixed interval instead of giving up after the default 3
// attempts and going quiet until the next refetchInterval.
const WALLET_NOT_READY_CODE = 1098;
const WALLET_NOT_READY_RETRIES = 10;
const WALLET_NOT_READY_RETRY_DELAY = 2_000;

// A loan action (open/borrow/repay/close) settles on-chain and then needs a
// moment before Borrow Kit's own indexing reflects it in getLoans — the same
// class of lag as WALLET_NOT_READY above. A single invalidate right after
// the action can win the race and show stale collateral/borrowed/health
// figures, so follow up a couple more times instead of waiting out the full
// refetchInterval. The action also moves tokens in or out of the wallet, so
// the header's wallet balances are refreshed on the same schedule.
const POST_ACTION_REFETCH_DELAYS = [0, 2_000, 5_000];

export function useBorrowState() {
  const { session, wallet } = useUcwSession();
  const sessionId = session?.sessionId;
  const queryClient = useQueryClient();

  const marketQuery = useQuery({
    queryKey: ["borrow", "market"],
    queryFn: () => postJson<MarketInfo>("/api/borrow/market", {}),
    refetchInterval: REFETCH_INTERVAL,
  });

  const loansQuery = useQuery({
    queryKey: ["borrow", "loans", sessionId],
    queryFn: () =>
      postJson<{ walletAddress: string } & ListLoansResult>("/api/borrow/loans", { sessionId }),
    // Wait for the wallet to actually be confirmed (loadWallet resolved a
    // listWallets hit) — sessionId alone goes true before the PIN challenge
    // finishes and the signing method is established server-side, which was
    // causing this query to fire and fail repeatedly right after sign-up.
    enabled: !!sessionId && !!wallet,
    refetchInterval: REFETCH_INTERVAL,
    retry: (failureCount, error) =>
      error instanceof ApiError && error.code === WALLET_NOT_READY_CODE
        ? failureCount < WALLET_NOT_READY_RETRIES
        : failureCount < 3,
    retryDelay: (failureCount, error) =>
      error instanceof ApiError && error.code === WALLET_NOT_READY_CODE
        ? WALLET_NOT_READY_RETRY_DELAY
        : Math.min(1000 * 2 ** failureCount, 30_000),
  });

  // Each Loan already carries collateral/borrowed/health/ltv/liquidationPrice —
  // no separate getPosition(loanId) call needed for the primary display.
  // getLoans also lists closed loans (READY, zeroed amounts, status
  // 'closed'); those are history, not the user's current loan.
  const loans = loansQuery.data?.loans ?? [];
  const activeLoan = loans.find((loan) => loan.status !== "closed");

  function refetchAll() {
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ["borrow"] });
      void queryClient.invalidateQueries({ queryKey: WALLET_BALANCES_QUERY_KEY });
    };
    for (const delay of POST_ACTION_REFETCH_DELAYS) {
      if (delay === 0) {
        invalidate();
      } else {
        setTimeout(invalidate, delay);
      }
    }
  }

  return {
    market: marketQuery.data,
    isMarketLoading: marketQuery.isLoading,
    loans,
    activeLoanId: activeLoan?.loanId,
    position: activeLoan,
    isLoansLoading: loansQuery.isLoading,
    refetchAll,
  };
}
