// Pure price calculations: no network access, so they are easy to test.
// A price is the amount of base token paid for one quote token.

const Q192 = 1n << 192n;

export function priceFromReserves(reserveBase, reserveQuote, decBase, decQuote) {
  if (reserveBase === 0n || reserveQuote === 0n) return null;
  return (Number(reserveBase) / Number(reserveQuote)) * 10 ** (decQuote - decBase);
}

export function priceFromSqrtX96(sqrtPriceX96, baseIsToken0, decBase, decQuote) {
  if (sqrtPriceX96 === 0n) return null;
  const token1PerToken0 = Number(sqrtPriceX96 * sqrtPriceX96) / Number(Q192);
  const ratio = baseIsToken0 ? 1 / token1PerToken0 : token1PerToken0;
  return ratio * 10 ** (decQuote - decBase);
}

// Returns every route whose price gap reaches minSpread: buy where the quote
// token is cheap, sell where it is expensive.
export function findOpportunities(rows, minSpread) {
  const found = [];
  for (const buy of rows) {
    for (const sell of rows) {
      if (buy.base !== sell.base || buy.quote !== sell.quote || sell.price <= buy.price) continue;
      const spread = (sell.price - buy.price) / buy.price;
      if (spread >= minSpread) {
        found.push({ base: buy.base, quote: buy.quote, buy: buy.dex, sell: sell.dex, spread });
      }
    }
  }
  return found;
}

function withSlippage(amount, bps) {
  return (amount * BigInt(10_000 - bps)) / 10_000n;
}

// Smallest amounts a real trade accepts: 0.3% below the simulation for the
// purchase, 0.6% for the sale, which also suffers from a bad purchase.
export const minBought = (bought) => withSlippage(bought, 30);
export const minReturned = (amountOut) => withSlippage(amountOut, 60);
