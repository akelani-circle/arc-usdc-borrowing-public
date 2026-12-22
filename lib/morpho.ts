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

import { createPublicClient, http, type Hex } from "viem";
import { arcTestnet } from "viem/chains";

/**
 * Morpho Blue on Arc Testnet: the contract Borrow Kit's loans run through
 * (verified as `Morpho` on explorer.testnet.arc.io).
 */
export const MORPHO_ADDRESS = "0x65f435eB4FF05f1481618694bC1ff7Ee4680c0A4";

/** `market(Id)` from Morpho Blue's ABI. */
const morphoAbi = [
  {
    type: "function",
    name: "market",
    stateMutability: "view",
    inputs: [{ name: "id", type: "bytes32" }],
    outputs: [
      { name: "totalSupplyAssets", type: "uint128" },
      { name: "totalSupplyShares", type: "uint128" },
      { name: "totalBorrowAssets", type: "uint128" },
      { name: "totalBorrowShares", type: "uint128" },
      { name: "lastUpdate", type: "uint128" },
      { name: "fee", type: "uint128" },
    ],
  },
] as const;

const client = createPublicClient({ chain: arcTestnet, transport: http() });

/**
 * A Morpho market's available liquidity, in the loan token's smallest unit:
 * totalSupplyAssets - totalBorrowAssets. `market()` leaves out interest accrued
 * since the last interaction, but accruing adds the same interest to both
 * totals, so their difference is already exact.
 */
export async function readMarketLiquidity(marketId: Hex): Promise<bigint> {
  const [totalSupplyAssets, , totalBorrowAssets] = await client.readContract({
    address: MORPHO_ADDRESS,
    abi: morphoAbi,
    functionName: "market",
    args: [marketId],
  });
  return totalSupplyAssets - totalBorrowAssets;
}
