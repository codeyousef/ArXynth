import test from "node:test";
import assert from "node:assert/strict";
import { verifyCronBearerAuth, sliceCronBatch } from "../lib/cronAuth";

test("verifyCronBearerAuth rejects missing secret configuration with 503", () => {
  const res = verifyCronBearerAuth("Bearer something", undefined);
  assert.equal(res.authorized, false);
  assert.equal(res.statusCode, 503);
});

test("verifyCronBearerAuth rejects missing or malformed Authorization header with 401", () => {
  const res1 = verifyCronBearerAuth(null, "super-secret-cron-token-2027");
  assert.equal(res1.authorized, false);
  assert.equal(res1.statusCode, 401);

  const res2 = verifyCronBearerAuth("Basic abc123", "super-secret-cron-token-2027");
  assert.equal(res2.authorized, false);
  assert.equal(res2.statusCode, 401);
});

test("verifyCronBearerAuth rejects wrong bearer token with 403", () => {
  const res = verifyCronBearerAuth("Bearer wrong-token-value", "super-secret-cron-token-2027");
  assert.equal(res.authorized, false);
  assert.equal(res.statusCode, 403);
});

test("verifyCronBearerAuth accepts exact matching CRON_SECRET", () => {
  const secret = "super-secret-cron-token-2027";
  const res = verifyCronBearerAuth(`Bearer ${secret}`, secret);
  assert.equal(res.authorized, true);
  assert.equal(res.statusCode, 200);
});

test("sliceCronBatch slices small bounded batches with accurate nextOffset", () => {
  const watches = ["w1", "w2", "w3", "w4", "w5"];
  const s1 = sliceCronBatch(watches, 0, 2);
  assert.deepEqual(s1.batch, ["w1", "w2"]);
  assert.equal(s1.nextOffset, 2);

  const s2 = sliceCronBatch(watches, 4, 2);
  assert.deepEqual(s2.batch, ["w5"]);
  assert.equal(s2.nextOffset, null);
});
