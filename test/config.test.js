import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSettings } from "../src/config.js";

const env = { RPC_URL: "http://localhost" };

test("simulation is the default, even when a private key is present", () => {
  const settings = loadSettings({ ...env, PRIVATE_KEY: "secret" });
  assert.equal(settings.live, false);
  assert.equal(settings.privateKey, null);
});

test("only the exact value true enables real trades", () => {
  for (const LIVE_TRADING of ["1", "yes", "TRUE", "false", ""]) {
    assert.equal(loadSettings({ ...env, LIVE_TRADING, PRIVATE_KEY: "secret" }).live, false);
  }
  assert.equal(loadSettings({ ...env, LIVE_TRADING: "true", PRIVATE_KEY: "secret" }).live, true);
});

test("invalid settings are rejected", () => {
  assert.throws(() => loadSettings({}), /RPC_URL/);
  assert.throws(() => loadSettings({ ...env, LIVE_TRADING: "true" }), /PRIVATE_KEY/);
  assert.throws(() => loadSettings({ ...env, AMOUNT_USDC: "abc" }), /AMOUNT_USDC/);
  assert.throws(() => loadSettings({ ...env, AMOUNT_USDC: "0" }), /AMOUNT_USDC/);
  assert.throws(() => loadSettings({ ...env, MIN_SPREAD: "-1" }), /MIN_SPREAD/);
});

test("the amount is converted to USDC units", () => {
  assert.equal(loadSettings({ ...env, AMOUNT_USDC: "12.5" }).amountIn, 12_500_000n);
});
