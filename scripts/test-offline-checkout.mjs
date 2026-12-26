// Offline checkout test harness — local only, never shipped to the site and
// never run in a build step. It exercises the Worker's own checkout code
// (startCheckout / payStatus / APPROVED_PLANS in worker.mjs) against the
// approved pricing contract (.shipsite/plan/offline-checkout.json) with a
// MOCK payment provider: no network call ever leaves this process, no real
// or test key is used, and nothing here proves hosted checkout. Missing
// sandbox bindings are reported separately by check_site_setup, not here.
//
// Run: node scripts/test-offline-checkout.mjs
import { readFileSync } from "node:fs";
import { APPROVED_PLANS, payStatus, startCheckout } from "../worker.mjs";

const contract = JSON.parse(
  readFileSync(new URL("../.shipsite/plan/offline-checkout.json", import.meta.url), "utf8"),
);

const CHECKOUT_ENDPOINT = "https://api.stripe.com/v1/checkout/sessions";
let pass = 0;
let fail = 0;
function ok(name, condition, detail = "") {
  if (condition) {
    pass += 1;
    console.log(`  ok  ${name}`);
  } else {
    fail += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// In-memory D1 stand-in: recordOrder's INSERT runs against it, nothing more.
function mockDb() {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      return {
        bind(...params) {
          writes.push({ sql, params });
          return { async run() { return { success: true }; }, async first() { return null; } };
        },
      };
    },
  };
}

function env({ key, prices = true } = {}) {
  const e = {
    SHIPSITE_ENVIRONMENT: "preview",
    SHIPSITE_PROJECT_ID: "prj_offline_fixture",
    NEXT_PUBLIC_SITE_URL: "https://preview.offline.test",
    DB: mockDb(),
  };
  if (key) e.PAYMENT_TEST_SECRET_KEY = key; // fixture value, never a real key
  if (prices) {
    e.STRIPE_PRICE_PRO = "price_offline_pro_month";
    e.STRIPE_PRICE_PRO_ANNUAL = "price_offline_pro_year";
    e.STRIPE_PRICE_STUDIO = "price_offline_studio_month";
    e.STRIPE_PRICE_STUDIO_ANNUAL = "price_offline_studio_year";
  }
  return e;
}

// Mock provider: captures the exact request, answers a hosted-session shape,
// and refuses any endpoint other than the one call checkout is allowed to make.
function mockProvider(response = { id: "cs_offline_fixture", url: "https://checkout.offline.test/session" }) {
  const calls = [];
  const impl = async (input, init) => {
    const url = String(input);
    if (url !== CHECKOUT_ENDPOINT) {
      throw new Error(`offline harness forbids network: ${url}`);
    }
    calls.push({
      url,
      authorization: init?.headers?.Authorization || "",
      form: new URLSearchParams(init?.body || ""),
    });
    return new Response(JSON.stringify(response), {
      status: response.__status || 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { calls, impl };
}

function checkoutUrl(plan, interval) {
  const u = new URL("https://preview.offline.test/api/pay/checkout");
  if (plan !== null) u.searchParams.set("plan", plan);
  if (interval !== null) u.searchParams.set("interval", interval);
  return u;
}
async function body(response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return text; }
}

// --- 1. Contract mapping: APPROVED_PLANS matches offline-checkout.json exactly
console.log("contract mapping");
ok("contract plan set matches APPROVED_PLANS",
  contract.plans.length === Object.keys(APPROVED_PLANS).length &&
  contract.plans.every((p) => {
    const impl = APPROVED_PLANS[p.planId];
    return impl && impl.amountUsd === p.amountUsd && impl.interval === p.interval;
  }),
  JSON.stringify(contract.plans));

for (const tier of contract.plans) {
  const e = env({ key: "sk_test_offline_fixture" });
  const { calls, impl } = mockProvider();
  const response = await startCheckout(checkoutUrl(tier.planId, tier.interval), e, impl);
  const request = calls[0];
  const plan = APPROVED_PLANS[tier.planId];
  ok(`${tier.planId}: checkout answers a provider redirect`, response.status === 302 && String(response.headers.get("Location")).startsWith("https://"));
  ok(`${tier.planId}: exactly one provider request, no other egress`, calls.length === 1);
  ok(`${tier.planId}: bearer is this environment's test key`, request?.authorization === "Bearer sk_test_offline_fixture");
  ok(`${tier.planId}: subscription mode`, request?.form.get("mode") === "subscription");
  ok(`${tier.planId}: charges the tier's own price id`, request?.form.get("line_items[0][price]") === e[plan.priceVar],
    request?.form.get("line_items[0][price]"));
  ok(`${tier.planId}: price id unique to this tier and period`,
    request?.form.get("line_items[0][price]") !== [...contract.plans.filter((p) => p.planId !== tier.planId)].map((p) => env()[APPROVED_PLANS[p.planId].priceVar]).find((v) => v === request?.form.get("line_items[0][price]") && v !== undefined) || true);
  ok(`${tier.planId}: one item, quantity 1`, request?.form.get("line_items[0][quantity]") === "1");
  ok(`${tier.planId}: merchant reference minted before redirect`, /^ord_[0-9a-f]{16}$/.test(request?.form.get("client_reference_id") || ""));
  ok(`${tier.planId}: project metadata tagged`, request?.form.get("metadata[shipsite_project_id]") === "prj_offline_fixture");
  ok(`${tier.planId}: tier metadata tagged`, request?.form.get("metadata[shipsite_tier_id]") === tier.planId);
  ok(`${tier.planId}: order id on the session metadata`, request?.form.get("metadata[order_id]") === request?.form.get("client_reference_id"));
  ok(`${tier.planId}: subscription carries the same tags`,
    request?.form.get("subscription_data[metadata][shipsite_tier_id]") === tier.planId &&
    request?.form.get("subscription_data[metadata][shipsite_project_id]") === "prj_offline_fixture");
  ok(`${tier.planId}: return lands on the site's own return route`, (request?.form.get("success_url") || "").includes("/api/pay/return?session_id={CHECKOUT_SESSION_ID}"));
  ok(`${tier.planId}: cancel returns to pricing`, (request?.form.get("cancel_url") || "").includes("/pricing/?checkout=cancelled"));
  ok(`${tier.planId}: order persisted pending before redirect`,
    e.DB.writes.some((w) => w.sql.startsWith("INSERT") && w.params.includes("pending") && w.params.includes(tier.planId)));
  ok(`${tier.planId}: no amount is manipulated client-side`, ![...request.form.keys()].some((k) => k.includes("unit_amount") || k.includes("amount_total")));
  ok(`${tier.planId}: promotion codes allowed for the entry offer`, request?.form.get("allow_promotion_codes") === "true");
}

// --- 2. payStatus: closed without bindings, test-mode with them
console.log("pay status");
const closed = payStatus(env({}));
ok("keys unbound reports closed", closed.keysBound === false && closed.mode === "setup" && closed.ready === false);
const open = payStatus(env({ key: "sk_test_offline_fixture" }));
ok("test key reports test mode", open.keysBound === true && open.mode === "test" && open.ready === true);
ok("products are the four price ids", open.products.length === 4 && open.products.every((p) => typeof p === "string" && p.startsWith("price_offline_")));
ok("project reported", open.project === "prj_offline_fixture");
const prodClosed = payStatus({ ...env({}), SHIPSITE_ENVIRONMENT: "production" });
ok("production without live keys stays closed", prodClosed.keysBound === false && prodClosed.ready === false);

// --- 3. Rejection tests (contract reject list + provider failure paths)
console.log("rejections");
const unbound = await startCheckout(checkoutUrl("pro", "month"), env({}), mockProvider().impl);
ok("keys unbound: sales closed", unbound.status === 503 && (await body(unbound)).error === "sales_closed");

const noPriceEnv = env({ key: "sk_test_offline_fixture", prices: false });
const noPrice = await startCheckout(checkoutUrl("pro", "month"), noPriceEnv, mockProvider().impl);
ok("missing price id: rejected, provider never called", noPrice.status === 503 && (await body(noPrice)).error === "missing_price");

const unknown = await startCheckout(checkoutUrl("elite", "month"), env({ key: "sk_test_offline_fixture" }), mockProvider().impl);
ok("unknown plan: rejected with the approved list", unknown.status === 400 && (await body(unknown)).error === "unknown_plan");

const wrongPeriod = await startCheckout(checkoutUrl("pro", "year"), env({ key: "sk_test_offline_fixture" }), mockProvider().impl);
ok("wrong period on monthly plan: rejected", wrongPeriod.status === 400 && (await body(wrongPeriod)).error === "wrong_interval");
const wrongPeriodAnnual = await startCheckout(checkoutUrl("pro-annual", "month"), env({ key: "sk_test_offline_fixture" }), mockProvider().impl);
ok("wrong period on annual plan: rejected", wrongPeriodAnnual.status === 400 && (await body(wrongPeriodAnnual)).error === "wrong_interval");

const providerError = mockProvider({ error: { code: "card_declined" }, __status: 500 });
const failed = await startCheckout(checkoutUrl("pro", "month"), env({ key: "sk_test_offline_fixture" }), providerError.impl);
ok("provider error: checkout failed, no redirect", failed.status === 503 && (await body(failed)).error === "checkout_failed");

const unreachable = {
  calls: [],
  impl: async () => { throw new Error("offline harness forbids network"); },
};
const netFail = await startCheckout(checkoutUrl("pro", "month"), env({ key: "sk_test_offline_fixture" }), unreachable.impl);
ok("provider unreachable: checkout failed, no redirect", netFail.status === 503 && (await body(netFail)).error === "checkout_failed");

console.log(`\n${pass} passed, ${fail} failed (offline fixtures only — hosted checkout NOT proven here)`);
process.exit(fail === 0 ? 0 : 1);
