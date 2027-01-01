import { ethers } from "ethers";
import { DEXES, TOKENS } from "./config.js";
import { withSlippage } from "./pricing.js";

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
];
const ROUTER_V2_ABI = [
  "function swapExactTokensForTokens(uint256,uint256,address[],address,uint256) returns (uint256[])",
];
const ROUTER_V3_ABI = [
  "function exactInputSingle(tuple(address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)",
];

const SLIPPAGE_BPS = 30; // 0.3%
const DEADLINE_SECONDS = 60;
const TX_TIMEOUT_MS = 120_000;

async function swap(signer, dexName, tokenIn, tokenOut, amountIn, minOut) {
  const dex = DEXES[dexName];
  const me = await signer.getAddress();
  const input = new ethers.Contract(TOKENS[tokenIn].address, ERC20_ABI, signer);
  const output = new ethers.Contract(TOKENS[tokenOut].address, ERC20_ABI, signer);

  // Approve this trade only, never an unlimited amount
  if ((await input.allowance(me, dex.router)) < amountIn) {
    await (await input.approve(dex.router, amountIn)).wait(1, TX_TIMEOUT_MS);
  }

  const before = await output.balanceOf(me);
  const deadline = Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;
  let tx;
  if (dex.proto === "v3") {
    const router = new ethers.Contract(dex.router, ROUTER_V3_ABI, signer);
    tx = await router.exactInputSingle({
      tokenIn: TOKENS[tokenIn].address,
      tokenOut: TOKENS[tokenOut].address,
      fee: dex.fee,
      recipient: me,
      deadline,
      amountIn,
      amountOutMinimum: minOut,
      sqrtPriceLimitX96: 0n,
    });
  } else {
    const router = new ethers.Contract(dex.router, ROUTER_V2_ABI, signer);
    const path = [TOKENS[tokenIn].address, TOKENS[tokenOut].address];
    tx = await router.swapExactTokensForTokens(amountIn, minOut, path, me, deadline);
  }
  console.log(`  ${tokenIn} -> ${tokenOut} on ${dexName}: ${tx.hash}`);
  await tx.wait(1, TX_TIMEOUT_MS);
  return (await output.balanceOf(me)) - before;
}

// The two swaps are separate transactions. If the second one fails, the wallet
// keeps the token bought by the first one.
export async function executeRoundTrip(signer, trade) {
  const { base, quote, buy, sell, amountIn, bought, amountOut } = trade;
  const received = await swap(signer, buy, base, quote, amountIn, withSlippage(bought, SLIPPAGE_BPS));
  return swap(signer, sell, quote, base, received, withSlippage(amountOut, 2 * SLIPPAGE_BPS));
}
