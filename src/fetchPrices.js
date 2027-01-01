import { ethers } from "ethers";
import { DEXES, PAIRS, TOKENS } from "./config.js";
import { priceFromReserves, priceFromSqrtX96 } from "./pricing.js";
import { errorMessage, retryRead } from "./retry.js";

const FACTORY_ABI = [
  "function getPair(address,address) view returns (address)",
  "function getPool(address,address,uint24) view returns (address)",
];
const POOL_ABI = [
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
  "function liquidity() view returns (uint128)",
];

// A pool address never changes, so it is looked up only once
const poolAddresses = new Map();

async function getPoolAddress(provider, dexName, base, quote) {
  const key = `${dexName}:${base}/${quote}`;
  if (!poolAddresses.has(key)) {
    const dex = DEXES[dexName];
    const factory = new ethers.Contract(dex.factory, FACTORY_ABI, provider);
    const pair = [TOKENS[base].address, TOKENS[quote].address];
    poolAddresses.set(
      key,
      dex.proto === "v3" ? await factory.getPool(...pair, dex.fee) : await factory.getPair(...pair),
    );
  }
  return poolAddresses.get(key);
}

export async function fetchPrice(provider, dexName, base, quote, blockTag) {
  const address = await getPoolAddress(provider, dexName, base, quote);
  if (address === ethers.ZeroAddress) return null;

  const pool = new ethers.Contract(address, POOL_ABI, provider);
  const b = TOKENS[base];
  const q = TOKENS[quote];
  // Uniswap sorts the two tokens of a pool by address
  const baseIsToken0 = BigInt(b.address) < BigInt(q.address);

  if (DEXES[dexName].proto === "v3") {
    const [slot0, liquidity] = await Promise.all([pool.slot0({ blockTag }), pool.liquidity({ blockTag })]);
    if (liquidity === 0n) return null;
    return priceFromSqrtX96(slot0.sqrtPriceX96, baseIsToken0, b.decimals, q.decimals);
  }
  const { reserve0, reserve1 } = await pool.getReserves({ blockTag });
  return baseIsToken0
    ? priceFromReserves(reserve0, reserve1, b.decimals, q.decimals)
    : priceFromReserves(reserve1, reserve0, b.decimals, q.decimals);
}

// Reads every pool at the same block. A pool that fails does not stop the others.
export async function fetchAllPrices(provider, blockNumber) {
  const requests = PAIRS.flatMap(([base, quote]) =>
    Object.keys(DEXES).map(async (dex) => {
      try {
        const price = await retryRead(() => fetchPrice(provider, dex, base, quote, blockNumber));
        return price === null ? null : { dex, base, quote, price, blockNumber };
      } catch (err) {
        console.error(`${base}/${quote} on ${dex}: ${errorMessage(err)}`);
        return null;
      }
    }),
  );
  return (await Promise.all(requests)).filter(Boolean);
}
