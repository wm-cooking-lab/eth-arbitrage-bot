"""Summarise the price gaps recorded by the bot.

Usage: DATABASE_URL=postgresql://... python analysis/analyze.py
"""

import os
import sys

import pandas as pd

# Fee kept by each pool on every swap, in percent
POOL_FEES = {
    "uniswap-v2": 0.30,
    "sushiswap-v2": 0.30,
    "uniswap-v3-500": 0.05,
    "uniswap-v3-3000": 0.30,
}


def best_gaps(prices: pd.DataFrame) -> pd.DataFrame:
    """Return, for each block and pair, the route with the largest gap after pool fees."""
    keys = ["block_number", "pair"]
    routes = prices.merge(prices, on=keys, suffixes=("_buy", "_sell"))
    routes = routes[routes["dex_buy"] != routes["dex_sell"]].copy()
    fees = routes["dex_buy"].map(POOL_FEES) + routes["dex_sell"].map(POOL_FEES)
    routes["gap_pct"] = (routes["price_sell"] / routes["price_buy"] - 1) * 100
    routes["after_fees_pct"] = routes["gap_pct"] - fees
    best = routes.sort_values("after_fees_pct").groupby(keys).tail(1)
    return best.sort_values(keys).reset_index(drop=True)


def summarise_gaps(best: pd.DataFrame) -> pd.DataFrame:
    """Return one line per pair."""
    summary = best.groupby("pair").agg(
        blocks=("block_number", "nunique"),
        median_gap_pct=("gap_pct", "median"),
        max_gap_pct=("gap_pct", "max"),
        blocks_above_fees_pct=("after_fees_pct", lambda s: (s > 0).mean() * 100),
    )
    return summary.reset_index()


def summarise_simulations(simulations: pd.DataFrame) -> pd.DataFrame:
    """Return one line per pair, comparing the displayed gap with the simulated result."""
    done = simulations.dropna(subset=["net_profit"])
    summary = done.groupby("pair").agg(
        simulations=("net_profit", "size"),
        median_gap_pct=("spread_pct", lambda s: s.median() * 100),
        median_net_usdc=("net_profit", "median"),
        best_net_usdc=("net_profit", "max"),
        profitable=("net_profit", lambda s: int((s > 0).sum())),
    )
    return summary.reset_index()


def load(url: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    import psycopg

    with psycopg.connect(url) as connection:

        def read(query: str) -> pd.DataFrame:
            cursor = connection.execute(query)
            return pd.DataFrame(cursor.fetchall(), columns=[c.name for c in cursor.description])

        prices = read(
            """SELECT DISTINCT ON (block_number, base, quote, dex)
                      block_number, base || '/' || quote AS pair, dex, price_quote_in_base AS price
               FROM dex_prices
               ORDER BY block_number, base, quote, dex, id DESC"""
        )
        simulations = read("SELECT pair, spread_pct, net_profit FROM opportunities")
    return prices, simulations


def main() -> None:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is missing")
    prices, simulations = load(url)
    if prices.empty:
        sys.exit("No prices yet: run the bot first")

    print(f"Blocks {prices['block_number'].min()} to {prices['block_number'].max()}\n")
    print("Largest price gap in each block")
    print(summarise_gaps(best_gaps(prices)).to_string(index=False, float_format="%.3f"))
    print("\nSimulated trades")
    if simulations["net_profit"].notna().any():
        print(summarise_simulations(simulations).to_string(index=False, float_format="%.3f"))
    else:
        print("None: no gap reached MIN_SPREAD")


if __name__ == "__main__":
    main()
