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
import { describe, expect, it } from "vitest";

import { ALICE, DEFAULT_MARKET_ID, borrowKit, marketInfo, post, readMarketLiquidity, signIn } from "../helpers/route-mocks";

async function callMarket(body: unknown) {
  const { POST } = await import("@/app/api/borrow/market/route");
  return POST(post(body));
}

// Regression tests: Borrow Kit's market economics are a cache that refreshes
// about once a minute, so the Market Liquidity card lagged every loan action.
// The route now takes liquidity from Morpho and everything else from Borrow Kit.
describe("/api/borrow/market", () => {
  const cached = {
    ...marketInfo,
    lltv: 0.86,
    liquidity: { token: "USDC", tokenAddress: marketInfo.loanAsset.address, amount: "1005510.83", decimals: 6 },
    refreshedAt: "2026-12-22T16:18:40Z",
  };

  it("returns the on-chain liquidity in the loan token's units, and Borrow Kit's other fields", async () => {
    signIn(ALICE);
    borrowKit.getMarket.mockResolvedValue(cached);
    readMarketLiquidity.mockResolvedValue(1_005_510_930_632n);

    const res = await callMarket({});

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ...cached,
      liquidity: { token: "USDC", tokenAddress: marketInfo.loanAsset.address, amount: "1005510.930632", decimals: 6 },
    });
    expect(readMarketLiquidity).toHaveBeenCalledWith(DEFAULT_MARKET_ID);
  });

  it("reads the market that was asked for", async () => {
    signIn(ALICE);
    const other = "0x" + "cd".repeat(32);
    borrowKit.getMarket.mockResolvedValue({ ...cached, marketId: other });
    readMarketLiquidity.mockResolvedValue(0n);

    expect((await callMarket({ marketId: other })).status).toBe(200);
    expect(readMarketLiquidity).toHaveBeenCalledWith(other);
    expect(borrowKit.getMarket).toHaveBeenCalledWith(expect.objectContaining({ marketId: other }));
  });

  it("fails instead of falling back to the cached liquidity when the chain read fails", async () => {
    signIn(ALICE);
    borrowKit.getMarket.mockResolvedValue(cached);
    readMarketLiquidity.mockRejectedValue(new Error("rpc down"));

    const res = await callMarket({});

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ message: "rpc down" });
  });
});
