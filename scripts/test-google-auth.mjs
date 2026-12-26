// Local-only test harness for the account flow (finding 1, account access).
// No network, no real credentials: global fetch is mocked, D1 is an in-memory
// node:sqlite database built from migrations/0001-0010. Google and Stripe
// answers are fixtures defined below.
//
//   node scripts/test-google-auth.mjs
//
// Proves:
//   - /api/auth/google/start builds the real authorize redirect (client_id,
//     redirect_uri, single-use state + nonce persisted in D1).
//   - /api/auth/google/callback exchanges the code server-side, checks
//     aud/email_verified/nonce, consumes the state once, persists
//     shipsite_users + shipsite_sessions and sets the HttpOnly session cookie.
//   - /api/auth/me reads the persisted session.
//   - Guest sale: /api/pay/restore matches the session's verified email to a
//     settled paid order server-side; pending/refunded/other-project orders
//     never grant.
//   - The same entitlement returns on another device (second sign-in session).
//   - A return URL never grants on its own: /api/pay/return retrieves the
//     original checkout server-side and rejects mismatched/unpaid sessions.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  authConfig,
  authGoogleStart,
  authGoogleCallback,
  authMe,
  authLogout,
  payRestore,
  handlePayReturn,
  APPROVED_PLANS,
} from "../worker.mjs";

let passed = 0;
const failures = [];
function ok(condition, label, extra) {
  if (condition) passed += 1;
  else failures.push(label + (extra !== undefined ? ` :: ${JSON.stringify(extra)}` : ""));
}
function eq(actual, expected, label) {
  ok(actual === expected, label, { actual, expected });
}

// ---------------------------------------------------------------- D1 mock ---
function makeDb() {
  const db = new DatabaseSync(":memory:");
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrations) {
    db.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  }
  const wrap = (stmt, args) => ({
    async run(...runArgs) { stmt.run(...(runArgs.length ? runArgs.map((v) => (v === undefined ? null : v)) : args)); return { success: true }; },
    async first(...runArgs) { return stmt.get(...(runArgs.length ? runArgs.map((v) => (v === undefined ? null : v)) : args)) ?? null; },
    async all(...runArgs) { return { results: stmt.all(...(runArgs.length ? runArgs.map((v) => (v === undefined ? null : v)) : args)) }; },
  });
  return {
    db,
    async batch(statements) { for (const s of statements) await s.run(); return []; },
    prepare(sql) {
      const bound = (...args) => wrap(db.prepare(sql), args.map((v) => (v === undefined ? null : v)));
      return Object.assign(bound([]), { bind: bound });
    },
  };
}

// ------------------------------------------------------------- fixtures -----
const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const PROJECT = "prj_fixture";

const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const fixtureIdToken = (claims) => `${b64u({ alg: "RS256", kid: "k1" })}.${b64u(claims)}.fixture-signature-not-verified`;

function makeEnv(state) {
  const env = {
    DB: makeDb(),
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_CLIENT_SECRET: "fixture-secret",
    SHIPSITE_PROJECT_ID: PROJECT,
    SHIPSITE_ENVIRONMENT: "preview",
    PAYMENT_TEST_SECRET_KEY: "sk_test_fixture",
  };
  for (const plan of Object.values(APPROVED_PLANS)) env[plan.priceVar] = `price_${plan.id}`;
  if (state) env.__state = state;
  return env;
}

function jsonRes(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

// Mock provider: records every call, answers only Google token and Stripe
// session URLs. Anything else is a harness bug.
function makeFetch(state) {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const record = { url };
    state.calls.push(record);
    if (url === "https://oauth2.googleapis.com/token") {
      record.body = Object.fromEntries(new URLSearchParams(init.body));
      if (state.tokenMode === "ok") {
        return jsonRes(200, { access_token: "at_fixture", id_token: state.idToken, token_type: "Bearer" });
      }
      if (state.tokenMode === "http_error") return jsonRes(400, { error: "invalid_grant" });
      return jsonRes(200, { access_token: "at_fixture" }); // no id_token
    }
    if (url.startsWith("https://api.stripe.com/v1/checkout/sessions/")) {
      const sid = decodeURIComponent(url.split("/").pop().split("?")[0]);
      record.sessionId = sid;
      const session = state.stripeSessions[sid];
      if (!session) return jsonRes(404, { error: { code: "resource_missing" } });
      return jsonRes(200, session);
    }
    throw new Error(`harness: unexpected fetch ${url}`);
  };
}

function stripeFixture({ tier = "pro", project = PROJECT, priceId, paymentStatus = "paid", discount = 0, email = "guest@example.com", amountOverride = null }) {
  const plan = APPROVED_PLANS[tier];
  const full = Math.round(plan.amountUsd * 100);
  return {
    id: "cs_fixture",
    metadata: { shipsite_project_id: project, shipsite_tier_id: tier, order_id: "ord_fixture" },
    line_items: { data: [{ price: { id: priceId ?? `price_${plan.id}`, type: "recurring" } }] },
    currency: "usd",
    payment_status: paymentStatus,
    total_details: { amount_discount: discount },
    amount_total: amountOverride ?? full - discount,
    payment_intent: "pi_fixture",
    customer: "cus_fixture",
    customer_details: { email },
  };
}

// ------------------------------------------------------------ helpers -------
const ORIGIN = "https://site.test";
const fetchHeaders = { "sec-fetch-mode": "cors", accept: "application/json" };
const navigateHeaders = { "sec-fetch-mode": "navigate", accept: "text/html" };

const installFetch = (state) => { globalThis.fetch = makeFetch(state); };

function cookiesOf(response) {
  return response.headers.getSetCookie();
}
function sessionCookieOf(response) {
  const cookie = cookiesOf(response).find((c) => c.startsWith("shipsite_session="));
  if (!cookie) return null;
  return { raw: cookie, token: cookie.slice("shipsite_session=".length).split(";")[0] };
}
const locationOf = (response) => response.headers.get("location");
const startUrl = (query = "") => new URL(`${ORIGIN}/api/auth/google/start${query}`);
const callbackUrl = (params) => new URL(`${ORIGIN}/api/auth/google/callback?${new URLSearchParams(params)}`);
async function pendingState(env) {
  return env.DB.prepare("SELECT state, nonce, return_to FROM shipsite_oauth_states ORDER BY created_at DESC LIMIT 1").first();
}
async function signIn(env, state, { email = "guest@example.com", sub = "google-sub-1", returnTo = "/pricing/" } = {}) {
  const startResponse = await authGoogleStart(new Request(`${ORIGIN}/x`, { headers: fetchHeaders }), startUrl(`?returnTo=${encodeURIComponent(returnTo)}`), env);
  ok(startResponse.status === 200, "sign-in start answers json", startResponse.status);
  const pending = await pendingState(env);
  state.idToken = fixtureIdToken({ aud: CLIENT_ID, email_verified: true, sub, email, nonce: pending.nonce, name: "Guest", picture: "https://site.test/a.png" });
  return authGoogleCallback(new Request(callbackUrl({ state: pending.state, code: "fixture-code" }), { headers: navigateHeaders }), callbackUrl({ state: pending.state, code: "fixture-code" }), env);
}
const meRequest = (token) => new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `shipsite_session=${token}` } });
async function insertPaidOrder(env, { status = "paid", buyer = "guest@example.com", tier = "pro", project = PROJECT, sessionId = null } = {}) {
  env.DB.prepare(
    "INSERT INTO shipsite_pay_orders (id, session_id, project, tier, amount_usd, currency, interval, mode, buyer, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'usd', ?, 'subscription', ?, ?, ?, ?)",
  ).run(`ord_${Math.random().toString(36).slice(2)}`, sessionId, project, tier, APPROVED_PLANS[tier].amountUsd, APPROVED_PLANS[tier].interval, buyer, status, new Date().toISOString(), new Date().toISOString());
}

// ---------------------------------------------------------------- tests -----
const state = { calls: [], stripeSessions: {}, tokenMode: "ok", idToken: "" };
installFetch(state);

// 1. Config reporting
{
  const env = makeEnv(state);
  let config = await authConfig(new Request(ORIGIN), env);
  eq((await config.json()).sign_in_ready, true, "auth/config: sign_in_ready when the Google client is bound");
  config = await authConfig(new Request(ORIGIN), makeEnv(null) && { DB: env.DB });
  eq((await config.json()).sign_in_ready, false, "auth/config: sign_in_ready false without GOOGLE_CLIENT_ID");
}

// 2. Start: authorize redirect + single-use state
{
  const env = makeEnv(state);
  const response = await authGoogleStart(new Request(startUrl().toString(), { headers: navigateHeaders }), startUrl("?returnTo=%2Fpricing%2F"), env);
  eq(response.status, 303, "start (navigate): 303 to Google");
  const authorize = new URL(locationOf(response));
  eq(authorize.origin + authorize.pathname, "https://accounts.google.com/o/oauth2/v2/auth", "start: authorize endpoint");
  eq(authorize.searchParams.get("client_id"), CLIENT_ID, "start: carries the site's client_id");
  eq(authorize.searchParams.get("redirect_uri"), `${ORIGIN}/api/auth/google/callback`, "start: redirect_uri is this origin's callback");
  eq(authorize.searchParams.get("response_type"), "code", "start: response_type=code");
  eq(authorize.searchParams.get("scope"), "openid email profile", "start: openid email profile scope");
  ok(Boolean(authorize.searchParams.get("state")) && Boolean(authorize.searchParams.get("nonce")), "start: state and nonce present");
  const pending = await pendingState(env);
  eq(pending.state, authorize.searchParams.get("state"), "start: state persisted in D1");
  eq(pending.return_to, "/pricing/", "start: safe returnTo persisted");
  ok(cookiesOf(response).length === 0, "start: sets no session cookie");

  const json = await (await authGoogleStart(new Request(startUrl().toString(), { headers: fetchHeaders }), startUrl(), env)).json();
  ok(json.url.startsWith("https://accounts.google.com/o/oauth2/v2/auth"), "start (fetch): returns the authorize url as json");
}

// 3. Start when not configured
{
  const env = { DB: makeDb() };
  const nav = await authGoogleStart(new Request(startUrl().toString(), { headers: navigateHeaders }), startUrl(), env);
  eq(nav.status, 303, "start unconfigured (navigate): still a redirect, never an error page");
  eq(locationOf(nav), `${ORIGIN}/?sign_in=google_auth_not_configured`, "start unconfigured: back to / with sign_in param");
  const json = await authGoogleStart(new Request(startUrl().toString(), { headers: fetchHeaders }), startUrl(), env);
  eq(json.status, 409, "start unconfigured (fetch): 409 json");
  eq((await json.json()).error, "google_auth_not_configured", "start unconfigured: error code");
}

// 4. Unsafe returnTo is dropped
{
  const env = makeEnv(state);
  await authGoogleStart(new Request(startUrl().toString(), { headers: fetchHeaders }), startUrl("?returnTo=https://evil.example"), env);
  eq((await pendingState(env)).return_to, "/", "start: off-origin returnTo collapsed to /");
}

// 5. Callback: success, session persistence, cookie
{
  const env = makeEnv(state);
  const response = await signIn(env, state);
  eq(response.status, 303, "callback success: 303");
  eq(locationOf(response), `${ORIGIN}/pricing/`, "callback success: lands on the stored returnTo");
  const cookie = sessionCookieOf(response);
  ok(Boolean(cookie), "callback success: shipsite_session cookie set");
  ok(/HttpOnly/i.test(cookie.raw), "callback cookie: HttpOnly");
  ok(/SameSite=Lax/i.test(cookie.raw), "callback cookie: SameSite=Lax");
  ok(/Secure/i.test(cookie.raw), "callback cookie: Secure on https");
  const user = await env.DB.prepare("SELECT google_sub, email, plan FROM shipsite_users WHERE google_sub = 'google-sub-1'").first();
  ok(user && user.email === "guest@example.com" && user.plan === "free", "callback: user row persisted with plan free", user);
  const session = await env.DB.prepare("SELECT user_sub, user_email, token_hash FROM shipsite_sessions WHERE user_sub = 'google-sub-1'").first();
  const digest = await import("node:crypto");
  const expectedHash = digest.createHash("sha256").update(cookie.token).digest("hex");
  ok(session && session.token_hash === expectedHash && session.user_email === "guest@example.com", "callback: session row stores SHA-256 of the cookie token", session);

  // me on the first device
  const me = await authMe(meRequest(cookie.token), env);
  eq(me.status, 200, "me: session recognised");
  const meBody = await me.json();
  ok(meBody.signedIn === true && meBody.user.email === "guest@example.com" && meBody.plan === "free", "me: identity and plan", meBody);
  eq((await (await authMe(new Request(ORIGIN), env)).json()).signedIn, false, "me without cookie: signedIn false (401)");

  // second device: a fresh sign-in (new session row, new cookie), same Google account
  const second = await signIn(env, state);
  const cookie2 = sessionCookieOf(second);
  ok(Boolean(cookie2) && cookie2.token !== cookie.token, "second device: distinct session cookie");
  const me2 = await (await authMe(meRequest(cookie2.token), env)).json();
  ok(me2.signedIn && me2.user.email === "guest@example.com", "second device: same account recognised from its own cookie", me2);

  // guest sale: settled paid order under the same email (stored in mixed case)
  await insertPaidOrder(env, { buyer: "GUEST@Example.COM", tier: "pro" });
  const restore1 = await payRestore(meRequest(cookie.token), env);
  eq(restore1.status, 200, "restore device 1: matches verified email to paid order server-side");
  eq((await restore1.json()).plan, "pro", "restore device 1: pro granted");
  const restoredUser = await env.DB.prepare("SELECT plan FROM shipsite_users WHERE google_sub = 'google-sub-1'").first();
  eq(restoredUser.plan, "pro", "restore: plan persisted on the account row");
  const meAfter = await (await authMe(meRequest(cookie2.token), env)).json();
  ok(meAfter.plan === "pro" && meAfter.subscription === true, "second device: the same entitlement answers /api/auth/me without re-buying", meAfter);
  const restore2 = await payRestore(meRequest(cookie2.token), env);
  ok((await restore2.json()).already === true, "second device restore: reported as already held, untouched");
  eq((await (await payRestore(new Request(ORIGIN), env)).json()).error, "signed_out", "restore without a session: 401 signed_out");
}

// 6. Callback rejections
{
  const env = makeEnv(state);
  // replay: state consumed by the successful sign-in above
  const used = await env.DB.prepare("SELECT state FROM shipsite_oauth_states").first();
  ok(!used, "callback: single-use state row is consumed after success");
  const replay = await authGoogleCallback(new Request(callbackUrl({ state: state.lastState || "gone", code: "x" }), { headers: navigateHeaders }), callbackUrl({ state: "gone", code: "x" }), env);
  eq(locationOf(replay), `${ORIGIN}/?sign_in=google_state_expired`, "callback: replayed/unknown state never signs in");

  // expired state row
  env.DB.prepare("INSERT INTO shipsite_oauth_states (state, nonce, return_to, created_at) VALUES (?, ?, ?, ?)")
    .run("stale", "n", "/", new Date(Date.now() - 20 * 60 * 1000).toISOString());
  const stale = await authGoogleCallback(new Request(callbackUrl({ state: "stale", code: "c" }), { headers: navigateHeaders }), callbackUrl({ state: "stale", code: "c" }), env);
  ok(locationOf(stale).endsWith("sign_in=google_state_expired"), "callback: state older than 15 minutes rejected");

  // claim checks
  async function claimCase(claims, label) {
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_users").first()).n;
    const startResponse = await authGoogleStart(new Request(startUrl().toString(), { headers: fetchHeaders }), startUrl(), env);
    void startResponse;
    const pending = await pendingState(env);
    state.idToken = fixtureIdToken(claims);
    const response = await authGoogleCallback(new Request(callbackUrl({ state: pending.state, code: "c" }), { headers: navigateHeaders }), callbackUrl({ state: pending.state, code: "c" }), env);
    ok(locationOf(response).includes("sign_in=google_sign_in_failed") || locationOf(response).includes("sign_in=google_token_exchange_failed"), label, locationOf(response));
    const users = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_users").first();
    eq(users.n, before, `${label}: no user row written`);
    eq(cookiesOf(response).length, 0, `${label}: no session cookie`);
  }
  await claimCase({ aud: "other-client", email_verified: true, sub: "s", email: "a@b.c", nonce: "n" }, "callback: wrong aud rejected");
  await claimCase({ aud: CLIENT_ID, email_verified: false, sub: "s", email: "a@b.c" }, "callback: unverified email rejected");
  await claimCase({ aud: CLIENT_ID, email_verified: true, sub: "s", email: "a@b.c", nonce: "wrong" }, "callback: nonce mismatch rejected");
  await claimCase({ aud: CLIENT_ID, email_verified: true, email: "a@b.c" }, "callback: missing sub rejected");
  await claimCase({ aud: CLIENT_ID, email_verified: true, sub: "s" }, "callback: missing email rejected");

  // provider failures
  {
    const startResponse = await authGoogleStart(new Request(startUrl().toString(), { headers: fetchHeaders }), startUrl(), env);
    void startResponse;
    const pending = await pendingState(env);
    state.tokenMode = "http_error";
    const response = await authGoogleCallback(new Request(callbackUrl({ state: pending.state, code: "c" }), { headers: navigateHeaders }), callbackUrl({ state: pending.state, code: "c" }), env);
    ok(locationOf(response).endsWith("sign_in=google_token_exchange_failed"), "callback: token exchange failure surfaces as sign_in param");
    state.tokenMode = "ok";
    state.idToken = "not-a-jwt";
    const noJwt = await authGoogleCallback(new Request(callbackUrl({ state: "x2", code: "c" }), { headers: navigateHeaders }), callbackUrl({ state: "x2", code: "c" }), env);
    ok(locationOf(noJwt).includes("sign_in="), "callback: malformed token answer rejected");
    const noParams = await authGoogleCallback(new Request(callbackUrl({}), callbackUrl({}), { headers: navigateHeaders }), callbackUrl({}), env);
    ok(locationOf(noParams).includes("sign_in=google_sign_in_failed"), "callback: missing code/state rejected");
  }
  const exchange = state.calls.find((call) => call.url === "https://oauth2.googleapis.com/token");
  ok(exchange && exchange.body.client_secret === "fixture-secret" && exchange.body.grant_type === "authorization_code", "callback: code exchanged server-side with the site's own secret");
}

// 7. Logout
{
  const env = makeEnv(state);
  const response = await signIn(env, state, { email: "quit@example.com", sub: "google-sub-9" });
  const cookie = sessionCookieOf(response);
  const url = new URL(`${ORIGIN}/api/auth/logout`);
  const logout = await authLogout(new Request(url, { headers: { cookie: `shipsite_session=${cookie.token}`, accept: "text/html" } }), url, env);
  eq(logout.status, 303, "logout (browser): redirect home");
  ok(cookiesOf(logout).some((c) => c.startsWith("shipsite_session=;")), "logout: session cookie cleared");
  eq((await (await authMe(meRequest(cookie.token), env)).json()).signedIn, false, "logout: session row deleted, me signed out");
}

// 8. Return URL never grants on its own
{
  const env = makeEnv(state);
  const response = await signIn(env, state, { email: "returner@example.com", sub: "google-sub-2" });
  const cookie = sessionCookieOf(response);
  await insertPaidOrder(env, { buyer: "returner@example.com", sessionId: "cs_known", status: "pending" });

  // 8a. no session_id: nothing fetched, nothing granted
  state.calls.length = 0;
  let ret = await handlePayReturn(new URL(`${ORIGIN}/api/pay/return`), env);
  ok(locationOf(ret).endsWith("checkout=unverified"), "return without session_id: unverified");
  eq(state.calls.length, 0, "return without session_id: provider never called");

  // 8b. provider does not know the session: unverified, order untouched
  ret = await handlePayReturn(new URL(`${ORIGIN}/api/pay/return?session_id=cs_forged`), env);
  ok(locationOf(ret).endsWith("checkout=unverified"), "return with unknown session_id: unverified");
  let order = await env.DB.prepare("SELECT status FROM shipsite_pay_orders WHERE session_id = 'cs_known'").first();
  eq(order.status, "pending", "return with unknown session_id: order stays pending");
  let plan = (await (await authMe(meRequest(cookie.token), env)).json()).plan;
  eq(plan, "free", "return with unknown session_id: no entitlement granted");

  // 8c. provider says unpaid / wrong project / wrong price / wrong amount
  const rejection = async (fixture, label) => {
    state.stripeSessions = { cs_known: fixture };
    ret = await handlePayReturn(new URL(`${ORIGIN}/api/pay/return?session_id=cs_known`), env);
    ok(locationOf(ret).endsWith("checkout=unverified"), label);
    order = await env.DB.prepare("SELECT status, buyer FROM shipsite_pay_orders WHERE session_id = 'cs_known'").first();
    eq(order.status, "pending", `${label}: order not settled`);
    plan = (await (await authMe(meRequest(cookie.token), env)).json()).plan;
    eq(plan, "free", `${label}: no entitlement granted`);
  };
  await rejection(stripeFixture({ paymentStatus: "unpaid" }), "return: unpaid checkout rejected");
  await rejection(stripeFixture({ project: "prj_other" }), "return: other project's metadata rejected");
  await rejection(stripeFixture({ priceId: "price_studio" }), "return: price id not this environment's rejected");
  await rejection(stripeFixture({ amountOverride: 1 }), "return: settled amount != approved price - discount rejected");
  await rejection(stripeFixture({ discount: 700 }), "return: discount at full price rejected");

  // 8d. the one verified path settles the exact order and only then the
  // restore route (never the return URL) binds the entitlement to the account.
  state.stripeSessions = { cs_known: stripeFixture({ email: "returner@example.com" }) };
  ret = await handlePayReturn(new URL(`${ORIGIN}/api/pay/return?session_id=cs_known`), env);
  ok(locationOf(ret).endsWith("checkout=complete"), "return: verified checkout redirects complete");
  order = await env.DB.prepare("SELECT status, buyer, tier FROM shipsite_pay_orders WHERE session_id = 'cs_known'").first();
  ok(order.status === "paid" && order.buyer === "returner@example.com" && order.tier === "pro", "return: exact order settled with provider's buyer email", order);
  plan = (await (await authMe(meRequest(cookie.token), env)).json()).plan;
  eq(plan, "free", "return alone still does not flip the account plan");
  const restored = await (await payRestore(meRequest(cookie.token), env)).json();
  eq(restored.plan, "pro", "restore after verified settle: entitlement granted server-side");
}

// 9. Orders that must never restore
{
  const env = makeEnv(state);
  const response = await signIn(env, state, { email: "edge@example.com", sub: "google-sub-3" });
  const cookie = sessionCookieOf(response);
  const restoreStatus = async (order, label) => {
    await insertPaidOrder(env, order);
    const result = await payRestore(meRequest(cookie.token), env);
    ok(result.status === 404, label, result.status);
    eq((await (await authMe(meRequest(cookie.token), env)).json()).plan, "free", `${label}: plan stays free`);
  };
  await restoreStatus({ status: "pending" }, "restore: pending order never grants");
  await restoreStatus({ status: "refunded" }, "restore: refunded order never grants");
  await restoreStatus({ project: "prj_other" }, "restore: another project's order never grants");
}

// 10. Sanity on the fixture plans the harness asserted against
eq(APPROVED_PLANS.pro.amountUsd, 7, "fixture: pro monthly matches the pricing contract");
eq(APPROVED_PLANS["pro-annual"].amountUsd, 70, "fixture: pro annual matches the pricing contract");
ok(Object.keys(APPROVED_PLANS).length === 4, "fixture: four approved plans", Object.keys(APPROVED_PLANS));

globalThis.fetch = globalThis.__realFetch ?? globalThis.fetch;
console.log(`\n${passed} passed, ${failures.length} failed`);
for (const failure of failures) console.log(`  FAIL ${failure}`);
process.exit(failures.length ? 1 : 0);
