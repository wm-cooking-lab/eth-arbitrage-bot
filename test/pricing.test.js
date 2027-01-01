import assert from "node:assert/strict";
import { test } from "node:test";
import { findOpportunities, priceFromReserves, priceFromSqrtX96, minBought, minReturned } from "../src/pricing.js";

const near = (actual, expected) => assert.ok(Math.abs(actual / expected - 1) < 1e-9, `${actual} != ${expected}`);
const row = (dex, price, quote = "WETH") => ({ dex, base: "USDC", quote, price });

test("V2 price takes the token decimals into account", () => {
  // 4,000 USDC (6 decimals) and 2 WETH (18 decimals)
  near(priceFromReserves(4_000_000_000n, 2n * 10n ** 18n, 6, 18), 2000);
});

test("V2 price is null for an empty pool", () => {
  assert.equal(priceFromReserves(0n, 1n, 6, 18), null);
});

test("V3 price is the same whichever token comes first", () => {
  // sqrt(token1/token0) = 2, so the raw ratio is 4
  const sqrt = 2n << 96n;
  near(priceFromSqrtX96(sqrt, false, 18, 18), 4);
  near(priceFromSqrtX96(sqrt, true, 18, 18), 0.25);
});

test("V3 price takes the token decimals into account", () => {
  // USDC is token0 and 1 WETH costs 2,500 USDC: raw ratio = 1e18 / 2.5e9 = 4e8
  near(priceFromSqrtX96(20_000n << 96n, true, 6, 18), 2500);
});

test("buys on the cheap pool and sells on the expensive one", () => {
  const [opp, ...others] = findOpportunities([row("a", 102), row("b", 100)], 0.01);
  assert.equal(others.length, 0);
  assert.equal(opp.buy, "b");
  assert.equal(opp.sell, "a");
  near(opp.spread, 0.02);
});

test("ignores small gaps and never mixes pairs", () => {
  assert.deepEqual(findOpportunities([row("a", 100.5), row("b", 100)], 0.01), []);
  assert.deepEqual(findOpportunities([row("a", 200, "WBTC"), row("b", 100)], 0.01), []);
});

test("slippage lowers the minimum amount without losing precision", () => {
  assert.equal(minBought(10n ** 30n), 997n * 10n ** 27n);
  assert.equal(minReturned(10n ** 30n), 994n * 10n ** 27n);
});
