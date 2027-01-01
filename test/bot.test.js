import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createBot, latestOnly } from "../src/bot.js";
import { simulateRoundTrip } from "../src/simulate.js";

for (const method of ["log", "error"]) mock.method(console, method, () => {});

const prices = [
  { dex: "uniswap-v3-500", base: "USDC", quote: "WETH", price: 2000 },
  { dex: "sushiswap-v2", base: "USDC", quote: "WETH", price: 2100 },
];
const provider = { getFeeData: async () => ({ gasPrice: 1_000_000_000n }) };

function setup({ live, netProfit = 5, worstProfit = netProfit, execute = async () => 55_000_000n, ...options }) {
  const executed = mock.fn(execute);
  const bot = createBot({
    settings: { live, minSpread: 0.01, minProfitUsdc: 1, amountIn: 50_000_000n },
    provider,
    signer: {},
    fetchPrices: async () => prices,
    simulate: async (opp) => ({ ...opp, netProfit, worstProfit }),
    execute: executed,
    ...options,
  });
  return { bot, executed };
}

test("simulation mode never sends a trade", async () => {
  const { bot, executed } = setup({ live: false });
  assert.equal((await bot.processBlock(1)).length, 1);
  assert.equal(executed.mock.callCount(), 0);
});

test("live mode sends a profitable trade", async () => {
  const { bot, executed } = setup({ live: true });
  await bot.processBlock(1);
  assert.equal(executed.mock.callCount(), 1);
});

test("live mode skips a trade below the minimum profit", async () => {
  const { bot, executed } = setup({ live: true, netProfit: 0.99 });
  await bot.processBlock(1);
  assert.equal(executed.mock.callCount(), 0);
});

test("live mode skips a trade that could end in a loss", async () => {
  const { bot, executed } = setup({ live: true, netProfit: 5, worstProfit: -55 });
  await bot.processBlock(1);
  assert.equal(executed.mock.callCount(), 0);
});

test("a failed trade turns real trades off", async () => {
  const { bot, executed } = setup({
    live: true,
    execute: async () => {
      throw new Error("sell reverted");
    },
  });
  await bot.processBlock(1);
  await bot.processBlock(2);
  assert.equal(executed.mock.callCount(), 1);
});

test("a database error does not stop the bot", async () => {
  const fail = async () => {
    throw new Error("connection lost");
  };
  const { bot } = setup({ live: false, store: { savePrices: fail, saveSimulation: fail } });
  assert.equal((await bot.processBlock(1)).length, 1);
});

test("the net profit includes the gas cost", async () => {
  const quotes = [10n ** 18n, 51_000_000n];
  const sim = await simulateRoundTrip(
    { base: "USDC", quote: "WETH", buy: "a", sell: "b" },
    // 400,000 gas x 1 gwei x 2,000 USDC = 0.80 USDC
    { amountIn: 50_000_000n, gasPrice: 1_000_000_000n, ethPrice: 2000, quote: async () => quotes.shift() },
  );
  assert.ok(Math.abs(sim.gasCost - 0.8) < 1e-9);
  assert.ok(Math.abs(sim.netProfit - 0.2) < 1e-9);
});

test("the worst case uses the smallest amount a trade accepts", async () => {
  const quotes = [10n ** 18n, 10_009_000_000n];
  const sim = await simulateRoundTrip(
    { base: "USDC", quote: "WETH", buy: "a", sell: "b" },
    { amountIn: 10_000_000_000n, gasPrice: 0n, ethPrice: 2000, quote: async () => quotes.shift() },
  );
  assert.ok(Math.abs(sim.netProfit - 9) < 1e-9);
  assert.ok(Math.abs(sim.worstProfit - -51.054) < 1e-9);
});

test("blocks never overlap and only the latest waiting block is kept", async () => {
  const seen = [];
  let active = 0;
  const push = latestOnly(async (n) => {
    assert.equal(++active, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    seen.push(n);
    active--;
  });
  push(1);
  push(2);
  await push(3);
  assert.deepEqual(seen, [1, 3]);
  await push(4);
  assert.deepEqual(seen, [1, 3, 4]);
});
