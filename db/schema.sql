-- Safe to run more than once
CREATE TABLE IF NOT EXISTS dex_prices (
  id                  BIGSERIAL PRIMARY KEY,
  dex                 TEXT NOT NULL,
  base                TEXT NOT NULL,
  quote               TEXT NOT NULL,
  block_number        BIGINT NOT NULL,
  price_quote_in_base DOUBLE PRECISION NOT NULL,
  price_base_in_quote DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS opportunities (
  id           BIGSERIAL PRIMARY KEY,
  block_number BIGINT NOT NULL,
  pair         TEXT NOT NULL,
  dex_buy      TEXT NOT NULL,
  dex_sell     TEXT NOT NULL,
  spread_pct   DOUBLE PRECISION NOT NULL -- ratio: 0.01 means 1%
);

-- Columns added in version 2, so that an older database can be upgraded
ALTER TABLE dex_prices ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS amount_in NUMERIC;  -- in USDC units (6 decimals)
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS amount_out NUMERIC; -- in USDC units (6 decimals)
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS gas_cost DOUBLE PRECISION;   -- in USDC
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS net_profit DOUBLE PRECISION; -- in USDC

CREATE INDEX IF NOT EXISTS dex_prices_block_idx ON dex_prices (block_number, base, quote);
