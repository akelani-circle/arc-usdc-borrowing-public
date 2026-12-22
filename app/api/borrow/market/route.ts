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
import { formatUnits, type Hex } from "viem";
import { borrowKit, CHAIN, DEFAULT_MARKET_ID, serializeError } from "@/lib/borrowKit";
import { limits } from "@/lib/limits";
import { readMarketLiquidity } from "@/lib/morpho";
import { badRequest, readJsonBody, requireUser, tooManyRequests } from "@/lib/routeAuth";
import { logRouteError } from "@/lib/routeLog";
import { parseMarketId } from "@/lib/validation";

export async function POST(req: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const read = await readJsonBody(req);
  if ("response" in read) return read.response;

  const marketId = parseMarketId(read.body.marketId, DEFAULT_MARKET_ID);
  if (!marketId.ok) return badRequest(marketId.message);

  const limited = limits.quote(auth.user.id);
  if (!limited.ok) return tooManyRequests(limited);

  try {
    // Borrow Kit's market economics are a cache that refreshes about once a
    // minute, so its liquidity lagged loan actions. Read liquidity from Morpho.
    const [market, liquidity] = await Promise.all([
      borrowKit.getMarket({ chain: CHAIN, marketId: marketId.value }),
      readMarketLiquidity(marketId.value as Hex),
    ]);
    const { symbol, address, decimals } = market.loanAsset;
    return NextResponse.json({
      ...market,
      liquidity: { token: symbol, tokenAddress: address, amount: formatUnits(liquidity, decimals), decimals },
    });
  } catch (error) {
    logRouteError("market", error);
    return NextResponse.json(serializeError(error), { status: 500 });
  }
}
