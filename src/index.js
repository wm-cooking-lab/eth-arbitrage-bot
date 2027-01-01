import "dotenv/config";
import { ethers } from "ethers";
import { createBot } from "./bot.js";
import { loadSettings } from "./config.js";
import { createStore } from "./db.js";
import { createProvider } from "./provider.js";

const settings = loadSettings();
const provider = createProvider(settings.rpcUrl);
const { chainId } = await provider.getNetwork();
if (chainId !== 1n) throw new Error(`Expected Ethereum mainnet, got chain ${chainId}`);

const signer = settings.live ? new ethers.Wallet(settings.privateKey, provider) : null;
const store = settings.databaseUrl ? createStore(settings.databaseUrl) : null;
const bot = createBot({ settings, provider, signer, store });

console.log(settings.live ? `REAL TRADES from ${signer.address}` : "Simulation mode: no transaction is sent");
if (!store) console.log("DATABASE_URL is empty: results are not saved");

let work = bot.onBlock(await provider.getBlockNumber());
provider.on("block", (blockNumber) => {
  work = bot.onBlock(blockNumber);
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log("Stopping after the current block...");
  provider.removeAllListeners();
  await work; // a trade in progress must not be cut in half
  await store?.close();
  provider.destroy();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
