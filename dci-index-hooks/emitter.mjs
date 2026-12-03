import { createHmac } from "node:crypto";

export const PLATFORM_ID = "healthie";
export const ACTIONS = [
  {
    "id": "pack_scanned_new",
    "category": "create",
    "weight_ref": "FOUNDER_FILL"
  },
  {
    "id": "pack_data_verified",
    "category": "verify",
    "weight_ref": "FOUNDER_FILL"
  }
];

export function planRetry(attempt, rand = Math.random) {
  const n = Number(attempt);
  if (!Number.isInteger(n) || n < 0) return { dlq: false, delay_ms: 0, lease_s: 30, attempt: 0 };
  if (n >= 8) return { dlq: true, delay_ms: null, lease_s: 30, attempt: n };
  const base = Math.min(30000, 100 * 2 ** n);
  const jitter = Math.floor(rand() * base);
  return { dlq: false, delay_ms: base + jitter, lease_s: 30, attempt: n };
}

export function hmacHex(body, key) {
  return createHmac("sha256", key).update(body).digest("hex");
}

export function createOutbox() {
  return [];
}

function off(reason) {
  return {
    status: "off",
    flag: "DCI_EARN_ENABLED",
    wrote: false,
    networked: false,
    data: null,
    reason,
  };
}

export function emitEarn(event, env = {}, deps = {}) {
  const enabled = env.DCI_EARN_ENABLED === "1" || env.DCI_EARN_ENABLED === "true";
  if (!enabled) return off("DCI_EARN_ENABLED is off");
  if (!event || typeof event !== "object" || !event.platform_id || !event.action_id || !event.weight_ref) {
    return {
      status: "error",
      wrote: false,
      networked: false,
      error: { code: "invalid_event", message: "platform id, action id, and weight ref are required", request_id: "local" },
    };
  }
  if (event.platform_id !== PLATFORM_ID) {
    return {
      status: "error",
      wrote: false,
      networked: false,
      error: { code: "wrong_platform", message: "platform id does not match this repo", request_id: "local" },
    };
  }
  if (event.weight_ref === "FOUNDER_FILL") return off("FOUNDER_FILL weights refuse compute");
  const testMarked = env.DCI_EARN_TEST === "1" && event.test === true && String(event.weight_ref).startsWith("test:");
  if (!testMarked) {
    return {
      status: "error",
      wrote: false,
      networked: false,
      error: { code: "weights_refused", message: "only test-marked weights are accepted", request_id: "local" },
    };
  }
  const outbox = deps.outbox;
  if (!Array.isArray(outbox)) return off("no outbox");
  if (event.idempotency_key && outbox.some((row) => row.idempotency_key === event.idempotency_key)) {
    return { status: "live", wrote: false, networked: false, reason: "idempotent replay", data: { replay: true }, test: true };
  }
  if (!event.hmac_key) {
    return {
      status: "error",
      wrote: false,
      networked: false,
      error: { code: "bad_hmac", message: "test hmac key missing", request_id: "local" },
    };
  }
  const transport = deps.transport;
  if (typeof transport !== "function") return off("no local transport");
  const body = JSON.stringify({
    platform_id: event.platform_id,
    action_id: event.action_id,
    weight_ref: event.weight_ref,
    idempotency_key: event.idempotency_key || "",
    subject_ref: event.subject_ref || "",
  });
  const row = {
    platform_id: event.platform_id,
    action_id: event.action_id,
    weight_ref: event.weight_ref,
    subject_ref: event.subject_ref || null,
    idempotency_key: event.idempotency_key || null,
    hmac: hmacHex(body, event.hmac_key),
    test: true,
  };
  let delivered = false;
  let attempts = 0;
  for (; attempts < 8; attempts += 1) {
    try {
      const result = transport(row, attempts);
      if (result && result.ok === false) throw new Error("not ok");
      delivered = true;
      break;
    } catch {
      const plan = planRetry(attempts + 1, deps.rand || (() => 0));
      if (plan.dlq) break;
    }
  }
  if (!delivered) {
    if (Array.isArray(deps.dlq)) deps.dlq.push({ ...row, attempts });
    return {
      status: "error",
      wrote: false,
      networked: true,
      test: true,
      error: { code: "dlq", message: "retry exhausted", request_id: "local" },
    };
  }
  outbox.push(row);
  return { status: "live", wrote: true, networked: true, data: row, attempts, test: true };
}
