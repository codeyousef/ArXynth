import test from "node:test";
import assert from "node:assert/strict";
import { safeParseJson } from "../lib/http";

test("safeParseJson parses valid JSON responses cleanly", async () => {
  const res = new Response(JSON.stringify({ ok: true, count: 3 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
  const data = await safeParseJson<{ ok: boolean; count: number }>(res);
  assert.equal(data.ok, true);
  assert.equal(data.count, 3);
});

test("safeParseJson turns HTML 504 gateway pages into a readable error instead of JSON SyntaxError", async () => {
  const html = "<html> <head><title>504 Gateway Timeout</title></head><body><h1>504</h1></body></html>";
  const res = new Response(html, {
    status: 504,
    headers: { "Content-Type": "text/html" },
  });
  await assert.rejects(
    () => safeParseJson(res),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /504 Gateway Timeout/);
      assert.doesNotMatch(err.message, /Unexpected token/);
      return true;
    }
  );
});
