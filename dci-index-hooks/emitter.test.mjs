import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACTIONS, PLATFORM_ID, emitEarn, planRetry } from "./emitter.mjs";


const here = dirname(fileURLToPath(import.meta.url));

test("weights stay FOUNDER_FILL", () => {
  assert.equal(PLATFORM_ID, "healthie");
  assert.ok(ACTIONS.length > 0);
  for (const action of ACTIONS) assert.equal(action.weight_ref, "FOUNDER_FILL");
});

test("flag off returns immediately and does not call transport", () => {
  let calls = 0;
  const transport = () => {
    calls += 1;
    throw new Error("socket");
  };
  const res = emitEarn(
    { platform_id: PLATFORM_ID, action_id: ACTIONS[0].id, weight_ref: "FOUNDER_FILL", hmac_key: "test-only-not-a-secret" },
    {},
    { transport, outbox: [] },
  );
  assert.equal(res.status, "off");
  assert.equal(res.networked, false);
  assert.equal(res.wrote, false);
  assert.equal(calls, 0);
});

test("FOUNDER_FILL refuses compute when the flag is on", () => {
  let calls = 0;
  const res = emitEarn(
    { platform_id: PLATFORM_ID, action_id: ACTIONS[0].id, weight_ref: "FOUNDER_FILL" },
    { DCI_EARN_ENABLED: "1" },
    { transport: () => { calls += 1; return { ok: true }; }, outbox: [] },
  );
  assert.match(res.reason, /FOUNDER_FILL/);
  assert.equal(calls, 0);
});

test("test weight reaches a local stub once and replay does not double", () => {
  const outbox = [];
  let calls = 0;
  const event = {
    platform_id: PLATFORM_ID,
    action_id: ACTIONS[0].id,
    weight_ref: "test:1",
    test: true,
    subject_ref: "subj_test_01",
    idempotency_key: "idem_test_01",
    hmac_key: "test-only-not-a-secret",
  };
  const env = { DCI_EARN_ENABLED: "1", DCI_EARN_TEST: "1" };
  const deps = { outbox, transport: () => { calls += 1; return { ok: true }; }, rand: () => 0 };
  const first = emitEarn(event, env, deps);
  assert.equal(first.wrote, true);
  assert.equal(first.networked, true);
  assert.equal(first.test, true);
  assert.equal(calls, 1);
  const again = emitEarn(event, env, deps);
  assert.equal(again.data.replay, true);
  assert.equal(calls, 1);
  assert.equal(outbox.length, 1);
});

test("eight failures go to the dlq and do not write the outbox", () => {
  const outbox = [];
  const dlq = [];
  let calls = 0;
  const res = emitEarn(
    {
      platform_id: PLATFORM_ID,
      action_id: ACTIONS[0].id,
      weight_ref: "test:1",
      test: true,
      idempotency_key: "idem_fail",
      hmac_key: "test-only-not-a-secret",
      subject_ref: "subj_test_02",
    },
    { DCI_EARN_ENABLED: "1", DCI_EARN_TEST: "1" },
    { outbox, dlq, rand: () => 0, transport: () => { calls += 1; throw new Error("down"); } },
  );
  assert.equal(res.error.code, "dlq");
  assert.equal(calls, 8);
  assert.equal(outbox.length, 0);
  assert.equal(dlq.length, 1);
  assert.equal(planRetry(8, () => 0).dlq, true);
  assert.equal(planRetry(8, () => 0).lease_s, 30);
});

test("source does not open a socket by itself", () => {
  const src = readFileSync(join(here, "emitter.mjs"), "utf8");
  assert.equal(src.includes("fetch("), false);
  assert.equal(src.includes("https.request"), false);
  assert.equal(src.includes("createConnection"), false);
});

