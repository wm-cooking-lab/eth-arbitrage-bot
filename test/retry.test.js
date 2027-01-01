import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { retryRead } from "../src/retry.js";

const options = { attempts: 3, delayMs: 1 };
const missing = Object.assign(new Error("missing revert data"), {
  info: { error: { code: -32000, message: "header not found" } },
});

test("a block that is not readable yet is tried again", async () => {
  let calls = 0;
  const result = await retryRead(async () => {
    if (++calls < 3) throw missing;
    return "price";
  }, options);
  assert.equal(result, "price");
});

test("gives up after the last attempt", async () => {
  const action = mock.fn(async () => { throw missing; });
  await assert.rejects(retryRead(action, options));
  assert.equal(action.mock.callCount(), 3);
});

test("other errors are not retried", async () => {
  const action = mock.fn(async () => { throw new Error("execution reverted"); });
  await assert.rejects(retryRead(action, options));
  assert.equal(action.mock.callCount(), 1);
});
