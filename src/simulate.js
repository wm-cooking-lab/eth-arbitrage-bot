import { ethers } from "ethers";
import { DEXES, QUOTER_V3, TOKENS } from "./config.js";
import { minReturned } from "./pricing.js";

const ROUTER_V2_ABI = ["function getAmountsOut(uint256,address[]) view returns (uint256[])"];
const QUOTER_V3_ABI = [
  "function quoteExactInputSingle(address,address,uint24,uint256,uint160) view returns (uint256)",
];

// Rough gas use of a full trade: two approvals and two swaps
export const GAS_UNITS = 400_000n;

export async function quoteSwap(provider, dexName, tokenIn, tokenOut, amountIn, blockTag) {
  const dex = DEXES[dexName];
  const path = [TOKENS[tokenIn].address, TOKENS[tokenOut].address];
  if (dex.proto === "v3") {
    const quoter = new ethers.Contract(QUOTER_V3, QUOTER_V3_ABI, provider);
    return quoter.quoteExactInputSingle(...path, dex.fee, amountIn, 0n, { blockTag });
  }
  const router = new ethers.Contract(dex.router, ROUTER_V2_ABI, provider);
  return (await router.getAmountsOut(amountIn, path, { blockTag })).at(-1);
}

// Simulates buy + sell for the real trade size. Unlike the spot price, the quotes
// include the pool fees and the price impact.
export async function simulateRoundTrip(opp, { provider, amountIn, gasPrice, ethPrice, blockTag, quote = quoteSwap }) {
  const bought = await quote(provider, opp.buy, opp.base, opp.quote, amountIn, blockTag);
  const amountOut = bought === 0n ? 0n : await quote(provider, opp.sell, opp.quote, opp.base, bought, blockTag);

  const gasCost = Number(ethers.formatEther(GAS_UNITS * gasPrice)) * ethPrice;
  const netProfit = toUsdc(amountOut - amountIn) - gasCost;
  // What remains if the prices move as far as a real trade accepts
  const worstProfit = toUsdc(minReturned(amountOut) - amountIn) - gasCost;
  return { ...opp, amountIn, bought, amountOut, gasCost, netProfit, worstProfit };
}

export function toUsdc(amount) {
  return Number(ethers.formatUnits(amount, TOKENS.USDC.decimals));
}
