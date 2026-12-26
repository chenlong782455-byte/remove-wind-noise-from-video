// Server-only trial_task settlement (measurement task, project prj_6573cf10-3b9).
//
// One shipsite_events row per logical export job, written by the Worker from
// the quota ledger's reliable server evidence (quota_exports). Never callable
// from a browser: storeEvent's allowlist rejects the name, and this module is
// only imported by worker.mjs's quota path.
//
// Measurement policy (unknowns stay null, never inferred):
//   access      - 'free' | 'paid' | null, from the entitlement the reservation
//                 actually drew on (the quota ledger is the free tier's
//                 reservation; no pack or paid reservation exists server-side,
//                 so paid is only produced when a future paid reservation
//                 passes it in).
//   outcome     - 'ok' only for a usable delivery (accepted reservation),
//                 else 'error'.
//   cost_micros - actual total USD millionths incl. retries; the tool runs on
//                 the visitor's device, so there is no measured USD cost
//                 server-side -> null.
//   allowance   - the free limit per 30 days, in seconds, when access=free.
//   hit         - 1 once per account reaching the allowance (this settlement
//                 is the crossing: usedBefore < allowance <= usedAfter,
//                 computed over the ledger the way /api/quota counts it),
//                 else 0.
//   covered_from- ISO only since continuous complete measurement under this
//                 policy. Measurement starts with this policy, and the quota
//                 ledger is not proven complete before it, so callers pass
//                 null rather than invent a start date.

const textEncoder = new TextEncoder();

// evs_ + first 16 lowercase hex of SHA-256 of the UTF-8 JSON array
// ["trial_task", projectId, stableJobId]. Deterministic: a replayed job maps
// to the same id, so INSERT OR IGNORE below dedupes retries to one row.
export async function trialTaskId(projectId, stableJobId) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    textEncoder.encode(JSON.stringify(["trial_task", projectId, stableJobId]))
  );
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `evs_${hex.slice(0, 16)}`;
}

// 1 when this settlement is the crossing of allowanceSeconds, 0 otherwise,
// null when either side of the ledger is unknown.
export function allowanceHit(usedBeforeSeconds, usedAfterSeconds, allowanceSeconds) {
  if (![usedBeforeSeconds, usedAfterSeconds, allowanceSeconds].every((n) => Number.isFinite(n) && n >= 0)) {
    return null;
  }
  return usedBeforeSeconds < allowanceSeconds && usedAfterSeconds >= allowanceSeconds ? 1 : 0;
}

// job: { projectId, stableJobId, access, outcome, costMicros, allowanceSeconds,
//        hit, coveredFrom }. Returns false (writes nothing) without a
// projectId + stableJobId + DB; unknown fields are stored as null.
export async function settleTrialTask(env, job) {
  if (!env?.DB) return false;
  const projectId = typeof job?.projectId === "string" ? job.projectId : "";
  const stableJobId = typeof job?.stableJobId === "string" ? job.stableJobId : "";
  if (!projectId || !stableJobId) return false;
  const id = await trialTaskId(projectId, stableJobId);
  const props = {
    project: projectId,
    access: job.access ?? null,
    outcome: job.outcome ?? null,
    cost_micros: job.costMicros ?? null,
    allowance: job.allowanceSeconds ?? null,
    allowance_unit: job.allowanceSeconds == null ? null : "seconds",
    hit: job.hit ?? null,
    covered_from: job.coveredFrom ?? null,
  };
  await env.DB.prepare(
    "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, 'trial_task', '/', ?, ?, '')"
  )
    .bind(id, JSON.stringify(props), new Date().toISOString())
    .run();
  return true;
}
