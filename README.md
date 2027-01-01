# ETH arbitrage bot

[![CI](https://github.com/wm-cooking-lab/eth-arbitrage-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/wm-cooking-lab/eth-arbitrage-bot/actions/workflows/ci.yml)

This bot reads token prices from Uniswap and SushiSwap at each Ethereum block and looks for price gaps. When it finds one, it simulates the full trade to check whether the gap is worth anything.

It runs in **simulation mode by default**: it needs no wallet and sends no transaction. Prices and simulations can be saved to PostgreSQL and summarised with a Python script.

## What the data shows

I ran the bot in simulation mode on 120 Ethereum blocks, on the night of 31 December 2026. Trades were set to 50 USDC.

| Pair | Median gap | Largest gap | Blocks where the gap exceeded the pool fees |
|---|---|---|---|
| USDC/WETH | 0.21% | 0.31% | 0% |
| USDC/WBTC | 0.30% | 0.30% | 0% |
| USDC/SHIB | 37.58% | 37.58% | 100% |

**The SHIB gap looks huge, but it is a false signal.** The pools hold less than 50 USDC each, so the trade moves the price against itself. Every simulation lost almost the full 50 USDC.

This is a sample of about 25 minutes. It shows why a displayed price is not enough, not that profitable gaps never happen.

## Quick start

You need Node.js 20 or later.

```sh
git clone https://github.com/wm-cooking-lab/eth-arbitrage-bot.git
cd eth-arbitrage-bot
npm ci
cp .env.example .env
npm start
```

The example settings use a free public Ethereum endpoint. Results are printed in the terminal until you add a database.

### Save and analyse the results

Create a PostgreSQL database and set `DATABASE_URL` in `.env`. Then run:

```sh
npm run db:init
npm start
```

After a few blocks, stop the bot with Ctrl+C and run the analysis with Python 3.9 or later:

```sh
pip install -r analysis/requirements.txt
DATABASE_URL=postgresql://user:password@localhost:5432/arbitrage python analysis/analyze.py
```

## How it works

```mermaid
flowchart TD
    Block[New Ethereum block] --> Prices[Read the pool prices]
    Prices --> Gap{Gap of 1% or more?}
    Gap -->|yes| Sim[Simulate buy and sell]
    Prices --> DB[(PostgreSQL)]
    Sim --> DB
    DB --> Analysis[Python analysis]
```

- **Prices:** Uniswap V2 and SushiSwap prices come from the pool reserves. Uniswap V3 prices come from `sqrtPriceX96`. All pools are read at the same block.
- **Pairs:** USDC/WETH, USDC/WBTC and USDC/SHIB.
- **Simulation:** the bot asks the exchange contracts what a 50 USDC round trip would return. The answer includes pool fees and price impact. The bot then subtracts an estimated gas cost.
- **Slow endpoints:** a request without an answer is dropped after 5 seconds and tried again.
- **One block at a time:** if new blocks arrive while the bot is working, it keeps only the latest one.

| File | Role |
|---|---|
| `src/index.js` | Starts and stops the bot |
| `src/bot.js` | Processes each block |
| `src/fetchPrices.js`, `src/pricing.js` | Read pools and calculate prices |
| `src/provider.js`, `src/retry.js` | Handle slow or late endpoints |
| `src/simulate.js` | Simulates a round trip |
| `src/execute.js` | Sends real trades, when enabled |
| `db/schema.sql` | Database tables |
| `analysis/analyze.py` | Summarises the saved data |

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `RPC_URL` | Required | Ethereum mainnet endpoint |
| `DATABASE_URL` | Empty | PostgreSQL connection |
| `AMOUNT_USDC` | `50` | Trade size |
| `MIN_SPREAD` | `0.01` | Gap that triggers a simulation (1%) |
| `MIN_PROFIT_USDC` | `1` | Net profit required for a real trade |
| `LIVE_TRADING` | `false` | Sends real trades when set to `true` |
| `PRIVATE_KEY` | Empty | Wallet key, used only for real trades |

## Real trades

**Real trades can lose money. This code has never been used to trade with real funds.** The swaps were tested on a local copy of the blockchain.

- **The two swaps are separate transactions.** If the second one fails, the wallet keeps the token it bought. The bot then turns real trades off.
- **Transactions are public before they are confirmed.** Faster bots can see them and trade first.
- **Each approval covers one trade.** The bot never requests an unlimited approval.

Grouping both swaps in one smart contract would remove the first risk. This project does not include one.

## Secrets

An early version of this project committed its `.env` file, which contained an Infura API key and a local database address. No wallet key was exposed.

I rewrote the Git history to remove the file. `.env` is now ignored, the bot needs no secret in simulation mode, and GitHub checks on every push that no `.env` file is in the history.

## Tests

```sh
npm test
cd analysis && python -m unittest
```

The database test needs `TEST_DATABASE_URL` and is skipped without it. GitHub runs all the tests on every push to `main`.
