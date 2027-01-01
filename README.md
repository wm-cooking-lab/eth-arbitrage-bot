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

The simulation takes all three into account.

For example, an earlier version of this bot found a 0.41% difference on SHIB between Uniswap V2 and Uniswap V3. It looked like a profit, but these two pools charge 0.6% in total. The trade would have lost money.

## How it works

Ethereum records transactions in blocks, about every 12 seconds. At each new block, the bot:

1. reads the prices of three tokens in USDC, a cryptocurrency worth about one dollar: WETH, WBTC and SHIB;
2. compares the prices between the exchanges;
3. if the difference is 0.1% or more, simulates buying on one exchange and selling on the other;
4. subtracts the fees and shows what would be left.

The bot can save the prices and simulations in a PostgreSQL database. A Python script then summarises them.

```mermaid
flowchart TD
    Block[New Ethereum block] --> Prices[Read the prices]
    Prices --> Gap{Difference of 0.1% or more?}
    Gap -->|yes| Sim[Simulate buy and sell]
    Prices --> DB[(PostgreSQL)]
    Sim --> DB
    DB --> Analysis[Python analysis]
```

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
| `MIN_SPREAD` | `0.001` | Gap that triggers a simulation (0.1%) |
| `MIN_PROFIT_USDC` | `1` | Smallest profit accepted for a real trade, even if prices move slightly |
| `LIVE_TRADING` | `false` | Sends real trades when set to `true` |
| `PRIVATE_KEY` | Empty | Wallet key, used only for real trades |

## Real trades

**Real trades can lose money. This code has never been used to trade with real funds.** The swaps were tested on a local copy of the blockchain.

- **A trade must stay profitable in the worst accepted case.** Prices can move between the simulation and the trade. The bot allows a small change, and only trades if the result would still be a profit at the estimated network fee.
- **The two swaps are separate transactions.** If the second one fails, the wallet keeps the token it bought. The bot then turns real trades off.
- **Transactions are public before they are confirmed.** Faster bots can see them and trade first.
- **Each approval covers one trade.** The bot never requests an unlimited approval.

Grouping both swaps in one smart contract would remove the risk of being left with the token. This project does not include one.

## Secrets

An early version of this project committed its `.env` file, which contained an Infura API key and a local database address. No wallet key was exposed.

I rewrote the Git history to remove the file. `.env` is now ignored, the bot needs no secret in simulation mode, and GitHub checks on every push that no `.env` file is in the history.

## Tests

```sh
npm test
cd analysis && python -m unittest
```

The database test needs `TEST_DATABASE_URL` and is skipped without it. GitHub runs all the tests on every push to `main`.
