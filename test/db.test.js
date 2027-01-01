import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createStore } from "../src/db.js";

const url = process.env.TEST_DATABASE_URL;

test("prices and simulations are saved", { skip: !url && "TEST_DATABASE_URL is not set" }, async () => {
  // A separate schema, removed at the end, keeps existing tables untouched
  const schema = `test_${randomUUID().replaceAll("-", "")}`;
  const admin = createStore(url);
  await admin.pool.query(`CREATE SCHEMA ${schema}`);
  const separator = url.includes("?") ? "&" : "?";
  const store = createStore(`${url}${separator}options=${encodeURIComponent(`-c search_path=${schema}`)}`);
  try {
    // Tables as version 1 used them: the script must upgrade them
    await store.pool.query(`
      CREATE TABLE opportunities (block_number INT, pair TEXT, dex_buy TEXT, dex_sell TEXT, spread_pct FLOAT8)`);
    const sql = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
    await store.pool.query(sql);
    await store.pool.query(sql);

    await store.savePrices([]);
    await store.savePrices([{ dex: "uniswap-v2", base: "USDC", quote: "WETH", price: 2000, blockNumber: 7 }]);
    await store.saveSimulation(7, {
      base: "USDC", quote: "WETH", buy: "uniswap-v2", sell: "sushiswap-v2",
      spread: 0.02, amountIn: 50_000_000n, amountOut: 51_000_000n, gasCost: 0.8, netProfit: 0.2,
    });

    const price = (await store.pool.query("SELECT * FROM dex_prices")).rows;
    assert.equal(price.length, 1);
    assert.equal(price[0].price_base_in_quote, 1 / 2000);
    const [sim] = (await store.pool.query("SELECT * FROM opportunities")).rows;
    assert.equal(sim.pair, "USDC/WETH");
    assert.equal(sim.amount_out, "51000000");
    assert.equal(sim.net_profit, 0.2);
  } finally {
    await store.close();
    await admin.pool.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
  }
});
