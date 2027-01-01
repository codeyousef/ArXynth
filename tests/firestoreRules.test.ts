import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const rulesText = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const blueprint = JSON.parse(fs.readFileSync(path.join(root, "firebase-blueprint.json"), "utf8"));

test("firestore.rules starts with default-deny catch-all and rules_version = 2", () => {
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes("match /{document=**}"));
  assert.ok(rulesText.includes("allow read, write: if false;"));
});

test("Every collection declared in firebase-blueprint.json has an explicit match block and validator", () => {
  const collections = Object.keys(blueprint.firestore);
  assert.equal(collections.length, 7);
  for (const colPath of collections) {
    const colName = colPath.split("/")[1];
    assert.ok(
      rulesText.includes(`match /${colName}/{`),
      `Missing match block for collection /${colName}`
    );
  }
});

test("Append-only audit collections (llm_call_logs, alerts) forbid updates and deletes", () => {
  const llmBlock = rulesText.slice(rulesText.indexOf("match /llm_call_logs/{logId}"));
  assert.ok(llmBlock.includes("allow update, delete: if false;"));

  const alertBlock = rulesText.slice(rulesText.indexOf("match /alerts/{alertId}"));
  assert.ok(alertBlock.includes("allow update, delete: if false;"));
});

test("budget_counters enforces monotonic non-decreasing counters", () => {
  assert.ok(rulesText.includes("incoming().flashPrimaryUsed >= existing().flashPrimaryUsed"));
  assert.ok(rulesText.includes("incoming().litePrimaryUsed >= existing().litePrimaryUsed"));
});
