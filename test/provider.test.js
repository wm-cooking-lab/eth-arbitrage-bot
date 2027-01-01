import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { createProvider } from "../src/provider.js";
import { retryRead } from "../src/retry.js";

test("a request that never gets an answer is dropped and tried again", async () => {
  let gasRequests = 0;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body);
    const calls = [parsed].flat();
    if (calls.some((c) => c.method === "eth_gasPrice") && ++gasRequests === 1) return; // never answers
    const answers = calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: "0x1" }));
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(Array.isArray(parsed) ? answers : answers[0]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const provider = createProvider(`http://127.0.0.1:${server.address().port}`, 200);
  try {
    const result = await retryRead(() => provider.send("eth_gasPrice", []), { delayMs: 1 });
    assert.equal(result, "0x1");
    assert.equal(gasRequests, 2);
  } finally {
    provider.destroy();
    server.closeAllConnections();
    server.close();
  }
});
