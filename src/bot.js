import { ethers } from "ethers";
import { executeRoundTrip } from "./execute.js";
import { fetchAllPrices } from "./fetchPrices.js";
import { findOpportunities } from "./pricing.js";
import { errorMessage, retryRead } from "./retry.js";
import { simulateRoundTrip } from "./simulate.js";

// Runs one task at a time. If blocks arrive while it works, only the latest is kept.
export function latestOnly(task) {
  let running = null;
  let next = null;
  const loop = async () => {
    while (next !== null) {
      const value = next;
      next = null;
      await task(value);
    }
    running = null;
  };
  return (value) => {
    next = value;
    running ??= loop();
    return running;
  };
}

// The defaults use the network. Tests replace them.
export function createBot({
  settings,
  provider,
  signer = null,
  store = null,
  fetchPrices = fetchAllPrices,
  simulate = simulateRoundTrip,
  execute = executeRoundTrip,
}) {
  let live = settings.live && signer !== null;

  async function save(action) {
    if (store === null) return;
    try {
      await action();
    } catch (err) {
      console.error("database:", err.message);
    }
  }

  async function processBlock(blockNumber) {
    const prices = await fetchPrices(provider, blockNumber);
    await save(() => store.savePrices(prices));

    const opportunities = findOpportunities(prices, settings.minSpread);
    console.log(`Block ${blockNumber}: ${prices.length} prices, ${opportunities.length} price gap(s)`);
    if (opportunities.length === 0) return [];

    // The deepest WETH pool gives the ETH price used to convert the gas cost
    const eth = prices.find((r) => r.quote === "WETH" && r.dex === "uniswap-v3-500")
      ?? prices.find((r) => r.quote === "WETH");
    const { gasPrice } = await retryRead(() => provider.getFeeData());
    if (!eth || !gasPrice) {
      console.error("  Gas cost unknown, skipping this block");
      return [];
    }

    const results = [];
    for (const opp of opportunities) {
      const label = `${opp.base}/${opp.quote} ${opp.buy} -> ${opp.sell}`;
      try {
        const sim = await retryRead(() =>
          simulate(opp, {
            provider,
            amountIn: settings.amountIn,
            gasPrice,
            ethPrice: eth.price,
            blockTag: blockNumber,
          }),
        );
        results.push(sim);
        console.log(`  ${label}: gap ${(opp.spread * 100).toFixed(2)}%, net ${sim.netProfit.toFixed(2)} USDC`);
        await save(() => store.saveSimulation(blockNumber, sim));
      } catch (err) {
        console.error(`  ${label}: simulation failed: ${errorMessage(err)}`);
      }
    }

    // The worst accepted result must still be a profit, not only the expected one
    const best = results.sort((a, b) => b.worstProfit - a.worstProfit)[0];
    if (live && best && best.worstProfit > 0 && best.worstProfit >= settings.minProfitUsdc) {
      try {
        const out = await execute(signer, best);
        console.log(`  Trade done: received ${ethers.formatUnits(out, 6)} USDC`);
      } catch (err) {
        live = false;
        console.error(`  Trade failed: ${errorMessage(err)}`);
        console.error("  Real trades are now off. Check the wallet before restarting.");
      }
    }
    return results;
  }

  return {
    onBlock: latestOnly(async (blockNumber) => {
      try {
        await processBlock(blockNumber);
      } catch (err) {
        console.error(`Block ${blockNumber}:`, errorMessage(err));
      }
    }),
    processBlock,
  };
}
