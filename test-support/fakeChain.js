import { ethers } from "ethers";
import { DEXES, QUOTER_V3, TOKENS } from "../src/config.js";

// The interfaces are written again here, from the deployed contracts, so that a
// mistake in src/ is not repeated in the tests.
const iface = new ethers.Interface([
  "function getPair(address,address) view returns (address)",
  "function getPool(address,address,uint24) view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8,bool)",
  "function liquidity() view returns (uint128)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function getAmountsOut(uint256,address[]) view returns (uint256[])",
  "function quoteExactInputSingle(address,address,uint24,uint256,uint160) returns (uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address[],address,uint256) returns (uint256[])",
  "function exactInputSingle((address,address,uint24,address,uint256,uint256,uint256,uint160)) payable returns (uint256)",
]);
const V2_POOL = ethers.getAddress(`0x${"22".repeat(20)}`);
const V3_POOL = ethers.getAddress(`0x${"33".repeat(20)}`);
const HASH = `0x${"ab".repeat(32)}`;

export const routerOf = (dex) => ethers.getAddress(DEXES[dex].router);
export const addressOf = (token) => ethers.getAddress(TOKENS[token].address);
export const quoter = ethers.getAddress(QUOTER_V3);

// An Ethereum node kept in memory. The real ethers code runs on top of it: calls
// are encoded, signed and decoded as on the network.
// rates: router or quoter address -> (tokenIn, amountIn) => amountOut
export class FakeChain extends ethers.JsonRpcProvider {
  constructor({ rates = {}, emptyV3 = false, missingPools = false } = {}) {
    super("http://fake.invalid", 1, { staticNetwork: true, batchMaxCount: 1 });
    this.rates = rates;
    this.emptyV3 = emptyV3;
    this.missingPools = missingPools;
    this.balances = new Map();
    this.allowances = new Map();
    this.receipts = new Map();
    this.swaps = [];
    this.approvals = [];
    this.blockTags = [];
    this.nonce = 0;
  }

  balance(token) {
    return this.balances.get(token) ?? 0n;
  }

  read(to, data) {
    const { name, args } = iface.parseTransaction({ data });
    const give = (...values) => iface.encodeFunctionResult(name, values);
    switch (name) {
      case "getPair":
        return give(this.missingPools ? ethers.ZeroAddress : V2_POOL);
      case "getPool":
        return give(this.missingPools ? ethers.ZeroAddress : V3_POOL);
      case "getReserves":
        return give(4_000_000_000n, 2n * 10n ** 18n, 0);
      case "slot0":
        return give(20_000n << 96n, 0, 0, 0, 0, 0, true);
      case "liquidity":
        return give(this.emptyV3 ? 0n : 1n);
      case "balanceOf":
        return give(this.balance(to));
      case "allowance":
        return give(this.allowances.get(`${to}:${args[1]}`) ?? 0n);
      case "getAmountsOut":
        return give([args[0], this.rates[to](args[1][0], args[0])]);
      case "quoteExactInputSingle":
        return give(this.rates[to](args[0], args[3]));
      default:
        throw new Error(`unexpected read ${name}`);
    }
  }

  // Applies a transaction and returns false when it is reverted
  write(to, data) {
    const { name, args } = iface.parseTransaction({ data });
    if (name === "approve") {
      this.allowances.set(`${to}:${args[0]}`, args[1]);
      this.approvals.push(args[1]);
      return true;
    }
    let swap;
    if (name === "exactInputSingle") {
      const [tokenIn, tokenOut, , , deadline, amountIn, minOut] = args[0];
      swap = { router: to, tokenIn, tokenOut, deadline, amountIn, minOut };
    } else if (name === "swapExactTokensForTokens") {
      const [amountIn, minOut, [tokenIn, tokenOut], , deadline] = args;
      swap = { router: to, tokenIn, tokenOut, deadline, amountIn, minOut };
    } else {
      throw new Error(`unexpected transaction ${name}`);
    }

    const { tokenIn, tokenOut, amountIn } = swap;
    const key = `${tokenIn}:${to}`;
    const allowance = this.allowances.get(key) ?? 0n;
    const out = this.rates[to](tokenIn, amountIn);
    if (allowance < amountIn || this.balance(tokenIn) < amountIn || out < swap.minOut) return false;
    this.allowances.set(key, allowance - amountIn);
    this.balances.set(tokenIn, this.balance(tokenIn) - amountIn);
    this.balances.set(tokenOut, this.balance(tokenOut) + out);
    this.swaps.push(swap);
    return true;
  }

  async send(method, params) {
    switch (method) {
      case "eth_chainId":
        return "0x1";
      case "eth_blockNumber":
        return "0x64";
      case "eth_gasPrice":
      case "eth_maxPriorityFeePerGas":
        return "0x1";
      case "eth_estimateGas":
        return "0x30d40";
      case "eth_getTransactionCount":
        return ethers.toQuantity(this.nonce);
      case "eth_getBlockByNumber":
        return {
          number: "0x64",
          hash: HASH,
          parentHash: HASH,
          timestamp: "0x1",
          nonce: "0x0000000000000000",
          difficulty: "0x0",
          gasLimit: "0x1c9c380",
          gasUsed: "0x0",
          miner: ethers.ZeroAddress,
          extraData: "0x",
          baseFeePerGas: "0x1",
          transactions: [],
        };
      case "eth_call":
        this.blockTags.push(params[1]);
        return this.read(ethers.getAddress(params[0].to), params[0].data);
      case "eth_sendRawTransaction": {
        const tx = ethers.Transaction.from(params[0]);
        const done = this.write(tx.to, tx.data);
        this.nonce++;
        this.receipts.set(tx.hash, {
          transactionHash: tx.hash,
          transactionIndex: "0x0",
          blockHash: HASH,
          blockNumber: "0x64",
          from: tx.from,
          to: tx.to,
          contractAddress: null,
          logsBloom: `0x${"00".repeat(256)}`,
          logs: [],
          gasUsed: "0x1",
          cumulativeGasUsed: "0x1",
          effectiveGasPrice: "0x1",
          status: done ? "0x1" : "0x0",
          type: "0x2",
        });
        return tx.hash;
      }
      case "eth_getTransactionReceipt":
        return this.receipts.get(params[0]) ?? null;
      default:
        throw new Error(`unexpected request ${method}`);
    }
  }
}
