# ETH arbitrage bot

[![CI](https://github.com/wm-cooking-lab/eth-arbitrage-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/wm-cooking-lab/eth-arbitrage-bot/actions/workflows/ci.yml)

The same crypto token can have a different price on two exchanges at the same moment. In theory, you could buy it where it is cheap, sell it where it is expensive and keep the difference. This is called **arbitrage**.

This bot looks for these price differences on Ethereum and checks whether they would really make money. It compares two exchanges, Uniswap and SushiSwap.

By default, the bot only simulates trades. You can run it without a wallet and without spending anything.

## Why simulate?

A price difference is not a profit. Three things can cancel it out:

- **Exchange fees:** you pay them on the purchase and again on the sale.
- **Network fees:** Ethereum charges for every transaction.
- **Your own trade:** buying pushes the price up and selling pushes it down. The less money an exchange holds for a token, the stronger this effect.

The bot takes all three into account before it calls a price difference an opportunity.

## How it works

Ethereum records transactions in blocks, about every 12 seconds. At each new block, the bot:

1. reads the prices of three tokens in USDC, a cryptocurrency worth about one dollar: WETH, WBTC and SHIB;
2. compares the prices between the exchanges;
3. if the difference is 1% or more, simulates buying on one exchange and selling on the other;
4. subtracts the fees and shows what would be left.

The bot can save the prices and simulations in a PostgreSQL database. A Python script then summarises them.

```mermaid
flowchart TD
    Block[New Ethereum block] --> Prices[Read the prices]
    Prices --> Gap{Difference of 1% or more?}
    Gap -->|yes| Sim[Simulate buy and sell]
    Prices --> DB[(PostgreSQL)]
    Sim --> DB
    DB --> Analysis[Python analysis]
```

## What I found

I let the bot run for about 25 minutes, with simulated trades of 50 USDC. It found no profitable trade.

- **WETH and WBTC:** the prices were almost the same on every exchange, with differences of about 0.2% to 0.3%. The exchange fees cost more than that.
- **SHIB:** the price difference was about 38%, which looks like a great deal. But the exchanges compared held very little money for this token. In the simulation, buying and selling back lost almost all of the 50 USDC.

The SHIB case shows why the bot simulates the trade instead of trusting the displayed price. A 25-minute test is too short to say that profitable trades never happen.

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

## Technical details

- **Prices:** Uniswap V2 and SushiSwap prices come from the pool reserves. Uniswap V3 prices come from `sqrtPriceX96`. All pools are read at the same block.
- **Simulation:** the bot asks the exchange contracts what each swap would return, then subtracts an estimated gas cost.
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
