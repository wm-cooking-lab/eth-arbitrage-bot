import { ethers } from "ethers";

// ethers waits up to 5 minutes by default: one stuck request would freeze the bot
export function createProvider(url, timeoutMs = 5000) {
  const request = new ethers.FetchRequest(url);
  request.timeout = timeoutMs;
  return new ethers.JsonRpcProvider(request);
}
