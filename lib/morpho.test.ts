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
import { describe, expect, it, vi } from "vitest";
import { arcTestnet } from "viem/chains";

// The client is built once, when lib/morpho loads, so keep the options it got.
const { readContract, client } = vi.hoisted(() => ({
  readContract: vi.fn(),
  client: { options: undefined as unknown },
}));

vi.mock("viem", async (importOriginal) => ({
  ...(await importOriginal<typeof import("viem")>()),
  createPublicClient: (options: unknown) => {
    client.options = options;
    return { readContract };
  },
}));

import { MORPHO_ADDRESS, readMarketLiquidity } from "@/lib/morpho";

const MARKET_ID = `0x${"ab".repeat(32)}` as const;

describe("readMarketLiquidity", () => {
  it("reads Morpho's market() on Arc Testnet", async () => {
    readContract.mockResolvedValue([10n, 0n, 3n, 0n, 0n, 0n]);

    await readMarketLiquidity(MARKET_ID);

    expect(client.options).toEqual(expect.objectContaining({ chain: arcTestnet }));
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: MORPHO_ADDRESS, functionName: "market", args: [MARKET_ID] }),
    );
  });

  it("is total supply assets minus total borrow assets", async () => {
    // totalSupplyAssets, totalSupplyShares, totalBorrowAssets, totalBorrowShares, lastUpdate, fee
    readContract.mockResolvedValue([1_009_733_279_630_000n, 999n, 4_222_148_994_000n, 888n, 1n, 0n]);

    expect(await readMarketLiquidity(MARKET_ID)).toBe(1_005_511_130_636_000n);
  });
});
