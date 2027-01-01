import pg from "pg";

export function createStore(databaseUrl) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // Without this handler, losing an idle connection would stop the bot
  pool.on("error", (err) => console.error("database:", err.message));

  return {
    pool,
    async savePrices(rows) {
      if (rows.length === 0) return;
      const column = (f) => rows.map(f);
      await pool.query(
        `INSERT INTO dex_prices (dex, base, quote, block_number, price_quote_in_base, price_base_in_quote)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::bigint[], $5::float8[], $6::float8[])`,
        [
          column((r) => r.dex),
          column((r) => r.base),
          column((r) => r.quote),
          column((r) => r.blockNumber),
          column((r) => r.price),
          column((r) => 1 / r.price),
        ],
      );
    },
    async saveSimulation(blockNumber, sim) {
      await pool.query(
        `INSERT INTO opportunities
           (block_number, pair, dex_buy, dex_sell, spread_pct, amount_in, amount_out, gas_cost, net_profit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          blockNumber,
          `${sim.base}/${sim.quote}`,
          sim.buy,
          sim.sell,
          sim.spread,
          sim.amountIn,
          sim.amountOut,
          sim.gasCost,
          sim.netProfit,
        ],
      );
    },
    close: () => pool.end(),
  };
}
