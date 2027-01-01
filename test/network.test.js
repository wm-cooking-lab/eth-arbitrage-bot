import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ethers } from "ethers";
import { executeRoundTrip } from "../src/execute.js";
import { fetchAllPrices, fetchPrice } from "../src/fetchPrices.js";
import { simulateRoundTrip } from "../src/simulate.js";
import { addressOf, FakeChain, quoter, routerOf } from "../test-support/fakeChain.js";

for (const method of ["log", "error"]) mock.method(console, method, () => {});

const USDC = addressOf("USDC");
const WETH = addressOf("WETH");
// Buys 1 WETH for 2,000 USDC and sells it for 2,100 USDC
const buyRate = (token, amount) => (token === USDC ? (amount * 10n ** 18n) / 2_000_000_000n : 0n);
const sellRate = (token, amount) => (token === WETH ? (amount * 2_100_000_000n) / 10n ** 18n : 0n);

test("prices are read from V2 and V3 pools at the requested block", async () => {
  const chain = new FakeChain();
  const v2 = await fetchPrice(chain, "sushiswap-v2", "USDC", "WETH", 7);
  const v3 = await fetchPrice(chain, "uniswap-v3-3000", "USDC", "WETH", 7);
  assert.ok(Math.abs(v2 - 2000) < 1e-6, `V2 price ${v2}`);
  assert.ok(Math.abs(v3 - 2500) < 1e-6, `V3 price ${v3}`);
  assert.equal(chain.blockTags.filter((tag) => tag === "0x7").length, 3); // reserves, slot0, liquidity
});

test("an empty V3 pool has no price", async () => {
  const chain = new FakeChain({ emptyV3: true });
  assert.equal(await fetchPrice(chain, "uniswap-v3-500", "USDC", "WETH", 7), null);
});

test("a pool that fails does not stop the others", async () => {
  const chain = new FakeChain();
  const read = chain.read.bind(chain);
  chain.read = (to, data) => {
    if (data.startsWith(ethers.id("slot0()").slice(0, 10))) throw new Error("node error");
    return read(to, data);
  };
  const dexes = new Set((await fetchAllPrices(chain, 7)).map((row) => row.dex));
  assert.deepEqual([...dexes].sort(), ["sushiswap-v2", "uniswap-v2"]);
});

for (const [buy, sell] of [
  ["uniswap-v2", "uniswap-v3-500"],
  ["uniswap-v3-3000", "sushiswap-v2"],
]) {
  async function setup(sellRateAtTrade = sellRate) {
    const quotedBy = (dex) => (dex.startsWith("uniswap-v3") ? quoter : routerOf(dex));
    const chain = new FakeChain({ rates: { [quotedBy(buy)]: buyRate, [quotedBy(sell)]: sellRate } });
    const trade = await simulateRoundTrip(
      { base: "USDC", quote: "WETH", buy, sell },
      { provider: chain, amountIn: 50_000_000n, gasPrice: 0n, ethPrice: 2000, blockTag: 7 },
    );
    chain.rates[routerOf(buy)] = buyRate;
    chain.rates[routerOf(sell)] = sellRateAtTrade;
    chain.balances.set(USDC, 50_000_000n);
    return { chain, trade, signer: ethers.Wallet.createRandom(chain) };
  }

  test(`${buy} -> ${sell}: the trade returns the simulated amount`, async () => {
    const { chain, trade, signer } = await setup();
    assert.equal(trade.amountOut, 52_500_000n);
    assert.equal(await executeRoundTrip(signer, trade), 52_500_000n);

    assert.deepEqual(chain.swaps.map((swap) => swap.router), [routerOf(buy), routerOf(sell)]);
    assert.deepEqual(chain.swaps.map((swap) => swap.amountIn), [50_000_000n, trade.bought]);
    for (const swap of chain.swaps) assert.ok(Number(swap.deadline) > Date.now() / 1000);
    // Each approval covers exactly one swap, so nothing is left
    assert.deepEqual(chain.approvals, [50_000_000n, trade.bought]);
    assert.ok([...chain.allowances.values()].every((left) => left === 0n));
  });

  test(`${buy} -> ${sell}: the sale is refused when the price falls too much`, async () => {
    const { chain, trade, signer } = await setup((token, amount) => (sellRate(token, amount) * 99n) / 100n);
    await assert.rejects(executeRoundTrip(signer, trade), { code: "CALL_EXCEPTION" });
    assert.equal(chain.swaps.length, 1);
    assert.equal(chain.balance(WETH), trade.bought); // known risk: the wallet keeps the token
  });
}
