import { ethers } from "ethers";

export const TOKENS = {
  USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
  WETH: { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 },
  WBTC: { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 },
  SHIB: { address: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", decimals: 18 },
};

// [base, quote]: trades start and end in the base token
export const PAIRS = [
  ["USDC", "WETH"],
  ["USDC", "WBTC"],
  ["USDC", "SHIB"],
];

const V3_FACTORY = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
const V3_ROUTER = "0xE592427A0AEce92De3Edee1F18E0157C05861564";

export const DEXES = {
  "uniswap-v2": {
    proto: "v2",
    factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
    router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
  },
  "sushiswap-v2": {
    proto: "v2",
    factory: "0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac",
    router: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F",
  },
  "uniswap-v3-500": { proto: "v3", factory: V3_FACTORY, router: V3_ROUTER, fee: 500 },
  "uniswap-v3-3000": { proto: "v3", factory: V3_FACTORY, router: V3_ROUTER, fee: 3000 },
};

export const QUOTER_V3 = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6";

function readNumber(env, name, fallback) {
  const raw = env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a positive number`);
  return value;
}

export function loadSettings(env = process.env) {
  if (!env.RPC_URL) throw new Error("RPC_URL is missing: copy .env.example to .env");

  // Only the exact value "true" enables real trades
  const live = env.LIVE_TRADING === "true";
  if (live && !env.PRIVATE_KEY) throw new Error("LIVE_TRADING=true requires PRIVATE_KEY");

  const amountUsdc = readNumber(env, "AMOUNT_USDC", 50);
  if (amountUsdc === 0) throw new Error("AMOUNT_USDC must be greater than 0");

  return {
    rpcUrl: env.RPC_URL,
    databaseUrl: env.DATABASE_URL || null,
    amountIn: ethers.parseUnits(amountUsdc.toFixed(6), TOKENS.USDC.decimals),
    minSpread: readNumber(env, "MIN_SPREAD", 0.001),
    minProfitUsdc: readNumber(env, "MIN_PROFIT_USDC", 1),
    live,
    privateKey: live ? env.PRIVATE_KEY : null,
  };
}
