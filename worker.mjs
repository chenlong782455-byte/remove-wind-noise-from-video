// Platform kit mounts, rewritten by the build — never edited by hand
// (owner-accounts.md). handleShipsiteAuth owns Google sign-in's config,
// start and callback routes; handleShipsiteRelay owns /api/pay/relay and
// hands its verified events to fulfillStripeEvent below.
import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "./lib/shipsite-relay.mjs";
import { settleTrialTask, allowanceHit } from "./backend/trial-task.mjs";

// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The production Worker's workers.dev address was the site's first home.
//   Once the owner's domain (windnoiseclip.com) went live, that host still
//   answered 200, so old links and search engines held a second live copy of
//   every page and asset. Any request that arrives on the old host — pages,
//   /_next/static assets and /api alike — is moved once, permanently, to the
//   same path and query on the domain. The domain itself, and the preview and
//   dev Workers (their own workers.dev names), are never redirected here.
const PRODUCTION_DOMAIN = "windnoiseclip.com";
const LEGACY_WORKERS_DEV_HOST =
  "shipsite-site-prj-6573cf10-3b9-remove-wind-noi.chenlong782455.workers.dev";

export function domainRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.hostname.toLowerCase() !== LEGACY_WORKERS_DEV_HOST) return null;
  url.protocol = "https:";
  url.hostname = PRODUCTION_DOMAIN;
  url.port = "";
  return url.toString();
}

// - A host that is the twin of the configured canonical host (www.windnoiseclip.com,
//   or the bare apex when the canonical is the www form) must not serve a second
//   live copy of the site either. Only static public pages move, and only in
//   production: never an /api route, payment, auth or preview host, never a
//   request whose query carries an oauth or checkout parameter, and only when the
//   configured canonical host is a plain https hostname (never workers.dev,
//   pages.dev or localhost), so an uncertain or conflicting host rule is skipped.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - A public hashed stylesheet that answers 404 on production (a deploy the
//   browser cached longer than the Worker kept) is restored from the edge cache's
//   exact copy of the same URL, and every 200 text/css answer is cached there for
//   the client-side kit's recovery retry to find. The cache availability never
//   blocks asset delivery, and the copy is kept without blocking the response.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    // The old production workers.dev host answers nothing itself any more:
    // every request it gets is the domain's to serve (see domainRedirectFor).
    // A plain http request on it takes the two hops http -> https workers.dev
    // -> https domain, which is fine for a one-time move of old links.
    const domainUrl = domainRedirectFor(request.url);
    if (domainUrl) return new Response(null, { status: 301, headers: { Location: domainUrl, "Cache-Control": "public, max-age=3600" } });
    const url = new URL(request.url);
    // Platform mounts first (owner-accounts.md): the auth module owns
    // Google sign-in (config, start, callback) and the relay owns
    // /api/pay/relay, handing its verified Stripe events to the site's
    // shared fulfillStripeEvent. Both return null for requests that are
    // not theirs, so /api/auth/me, /api/auth/logout and /api/pay/webhook
    // fall through to the site's own handlers below.
    const authResponse = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID });
    if (authResponse) return authResponse;
    const relayResponse = await handleShipsiteRelay(request, env, { projectId: env.SHIPSITE_PROJECT_ID, fulfill: (event, e) => fulfillStripeEvent(event, e) });
    if (relayResponse) return relayResponse;
    // Custom routes first: an alias-host redirect never takes an /api/ route.
    if (url.pathname.startsWith("/api/")) return handleApi(request, url, env);
    // Static public pages only, production only, after the custom routes.
    const hostUrl = publicHostRedirect(request, env);
    if (hostUrl) return new Response(null, { status: 301, headers: { Location: hostUrl, "Cache-Control": "public, max-age=3600" } });
    const response = await env.ASSETS.fetch(request);
    // The exact cached public hashed stylesheet on a production 404, awaited
    // before the response headers below are applied.
    const styleResponse = await retainedStyle(request, response, env, ctx);
    const headers = new Headers(styleResponse.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, styleResponse.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = styleResponse.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(styleResponse.status);
    return new Response(styleResponse.body, { status, statusText: status === styleResponse.status ? styleResponse.statusText : "Permanent Redirect", headers });
  },
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// --- Free-tier quota (backend-manifest.json, servedFor GET /api/quota and POST /api/quota/export) ---

const FREE_MAX_FILE_SECONDS = 180;
const FREE_MAX_FILE_MB = 100;
const FREE_MAX_BATCH_FILES = 1;
const FREE_MONTHLY_MINUTES = 30;
const FREE_PERIOD_RESET_AT = "2027-01-01T00:00:00Z";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The UTC first instant of the month the request lands in; the allowance is a
// simple monthly sum over quota_exports.created_at.
function monthStartIso(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

// --- Server-only trial_task settlement (backend/trial-task.mjs) ---
// One shipsite_events row per logical export job, keyed by the evs_ digest of
// ["trial_task", projectId, exportId]; INSERT OR IGNORE dedupes replays and
// provider-style retries to the first settled verdict. access is the
// entitlement the ledger reservation actually drew on (free tier; no packs
// exist server-side, so paid is only exercised in mocks), outcome is ok only
// for an accepted (usable) export, cost_micros stays null because processing
// is on-device with no measured USD cost, hit marks the one settlement that
// crosses the free allowance, and covered_from stays null: measurement under
// this policy starts with this code, so there is no earlier continuous
// complete window. Never called from a browser context and never changes the
// quota answer.
async function settleQuotaTask(env, exportId, exportedSeconds, accepted, usedBeforeSeconds = null) {
  try {
    let usedBefore = usedBeforeSeconds;
    if (!Number.isFinite(usedBefore)) {
      const row = await env.DB.prepare(
        "SELECT COALESCE(SUM(exported_seconds), 0) AS used FROM quota_exports WHERE created_at >= ?"
      )
        .bind(monthStartIso())
        .first();
      usedBefore = Math.max(0, (row?.used ?? 0) - exportedSeconds);
    }
    const allowanceSeconds = FREE_MONTHLY_MINUTES * 60;
    await settleTrialTask(env, {
      projectId: env.SHIPSITE_PROJECT_ID,
      stableJobId: exportId,
      access: "free",
      outcome: accepted ? "ok" : "error",
      costMicros: null,
      allowanceSeconds,
      hit: allowanceHit(Math.max(0, usedBefore), Math.max(0, usedBefore) + exportedSeconds, allowanceSeconds),
      coveredFrom: null,
    });
  } catch {
    // Settlement must never break the quota answer.
  }
}

async function quotaStatus(env) {
  let exportMinutesRemaining = FREE_MONTHLY_MINUTES;
  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        "SELECT COALESCE(SUM(exported_seconds), 0) AS used FROM quota_exports WHERE created_at >= ?"
      )
        .bind(monthStartIso())
        .first();
      exportMinutesRemaining = Math.max(0, Math.round((FREE_MONTHLY_MINUTES - (row?.used ?? 0) / 60) * 100) / 100);
    } catch {
      // probeSafe: the health probe must stay 200 with the free-tier limits.
      exportMinutesRemaining = FREE_MONTHLY_MINUTES;
    }
  }
  return json({
    tier: "free",
    signedIn: false,
    maxFileSeconds: FREE_MAX_FILE_SECONDS,
    maxFileMb: FREE_MAX_FILE_MB,
    maxBatchFiles: FREE_MAX_BATCH_FILES,
    exportMinutesRemaining,
    periodResetAt: FREE_PERIOD_RESET_AT,
  });
}

async function quotaExport(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const exportId = typeof body?.exportId === "string" ? body.exportId.trim().toLowerCase() : "";
  if (!UUID_RE.test(exportId)) return json({ error: "invalid_request" }, 400);
  const exportedSeconds = Number(body?.exportedSeconds);
  const fileSeconds = Number(body?.fileSeconds);
  const fileMb = Number(body?.fileMb);
  if (![exportedSeconds, fileSeconds, fileMb].every((n) => Number.isFinite(n) && n >= 0)) {
    return json({ error: "invalid_request" }, 400);
  }
  if (!env.DB) return json({ error: "quota_unavailable" }, 500);
  const monthStart = monthStartIso();
  try {
    const existing = await env.DB.prepare("SELECT exported_seconds, file_seconds, file_mb, accepted FROM quota_exports WHERE id = ?")
      .bind(exportId)
      .first();
    // Idempotent: a retried exportId replays the first stored verdict, and the
    // remaining minutes it reported (everything stored except this row).
    if (existing) {
      const accepted = existing.accepted === 1;
      if (!accepted && (existing.file_seconds > FREE_MAX_FILE_SECONDS || existing.file_mb > FREE_MAX_FILE_MB)) {
        await settleQuotaTask(env, exportId, existing.exported_seconds, false);
        return json({ error: "file_over_limit" }, 409);
      }
      if (!accepted) {
        await settleQuotaTask(env, exportId, existing.exported_seconds, false);
        return json({ error: "quota_exhausted" }, 429);
      }
      const row = await env.DB.prepare(
        "SELECT COALESCE(SUM(exported_seconds), 0) AS used FROM quota_exports WHERE created_at >= ?"
      )
        .bind(monthStart)
        .first();
      // Replay returns what the first call returned: the stored export itself
      // counts toward the sum, so this reproduces its remaining minutes.
      const remaining = Math.max(0, Math.round((FREE_MONTHLY_MINUTES - (row?.used ?? 0) / 60) * 100) / 100);
      await settleQuotaTask(env, exportId, existing.exported_seconds, true);
      return json({ accepted: true, exportMinutesRemaining: remaining });
    }
    if (fileSeconds > FREE_MAX_FILE_SECONDS || fileMb > FREE_MAX_FILE_MB) {
      await env.DB.prepare(
        "INSERT INTO quota_exports (id, exported_seconds, file_seconds, file_mb, accepted, created_at) VALUES (?, ?, ?, ?, 0, ?)"
      )
        .bind(exportId, exportedSeconds, fileSeconds, fileMb, new Date().toISOString())
        .run();
      await settleQuotaTask(env, exportId, exportedSeconds, false);
      return json({ error: "file_over_limit" }, 409);
    }
    const used = await env.DB.prepare("SELECT COALESCE(SUM(exported_seconds), 0) AS used FROM quota_exports WHERE created_at >= ?")
      .bind(monthStart)
      .first();
    if ((used?.used ?? 0) / 60 >= FREE_MONTHLY_MINUTES) {
      await env.DB.prepare(
        "INSERT INTO quota_exports (id, exported_seconds, file_seconds, file_mb, accepted, created_at) VALUES (?, ?, ?, ?, 0, ?)"
      )
        .bind(exportId, exportedSeconds, fileSeconds, fileMb, new Date().toISOString())
        .run();
      await settleQuotaTask(env, exportId, exportedSeconds, false);
      return json({ error: "quota_exhausted" }, 429);
    }
    await env.DB.prepare(
      "INSERT INTO quota_exports (id, exported_seconds, file_seconds, file_mb, accepted, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    )
      .bind(exportId, exportedSeconds, fileSeconds, fileMb, new Date().toISOString())
      .run();
    const remaining = Math.max(
      0,
      Math.round((FREE_MONTHLY_MINUTES - ((used?.used ?? 0) + exportedSeconds) / 60) * 100) / 100
    );
    await settleQuotaTask(env, exportId, exportedSeconds, true, used?.used ?? 0);
    return json({ accepted: true, exportMinutesRemaining: remaining });
  } catch {
    return json({ error: "quota_unavailable" }, 500);
  }
}

async function handleApi(request, url, env) {
  const path = url.pathname;
  // Free-tier quota (backend-manifest.json). GET is a probeSafe health probe:
  // it answers 200 with the free-tier limits even when D1 is unreachable.
  if (request.method === "GET" && path === "/api/quota") return quotaStatus(env);
  if (request.method === "POST" && path === "/api/quota/export") return quotaExport(request, env);
  // /api/auth/me and /api/auth/logout stay the site's own: they read and
  // revoke the shipsite_sessions rows (token_hash = SHA-256 hex of the
  // shipsite_session token). The config/start/callback routes are also the
  // site's own when the mounted module declines them: lib/shipsite-auth.mjs
  // serves Google sign-in only on the platform's unified broker secrets,
  // and this site signs in with its own GOOGLE_CLIENT_ID / GOOGLE_CLIENT_
  // SECRET client (owner-accounts.md), writing the same standard rows.
  if (request.method === "GET" && path === "/api/auth/config") return authConfig(request, env);
  if (request.method === "GET" && path === "/api/auth/google/start") return authGoogleStart(request, url, env);
  if (request.method === "GET" && path === "/api/auth/google/callback") return authGoogleCallback(request, url, env);
  if (request.method === "GET" && path === "/api/auth/me") return authMe(request, env);
  if (request.method === "POST" && path === "/api/auth/logout") return authLogout(request, url, env);
  if (request.method === "GET" && path === "/api/pay/status") {
    const status = json(payStatus(env));
    status.headers.set("X-Shipsite-Checkout", "inline-v1");
    return status;
  }
  if (request.method === "GET" && path === "/api/pay/plan") return json(plans(env));
  if (request.method === "GET" && path === "/api/pay/checkout") return startCheckout(url, env, globalThis.fetch, await readSession(request, env));
  if (request.method === "POST" && path === "/api/pay/webhook") return handleWebhook(request, env);
  if (request.method === "GET" && path === "/api/pay/return") return handlePayReturn(url, env);
  // Restore a guest purchase: a verified Google session (never a return
  // URL) is matched server-side to the paid order's buyer email.
  if (request.method === "POST" && path === "/api/pay/restore") return payRestore(request, env);
  // The buyer's manage/cancel path: a real billing-portal session for the
  // customer their order is bound to (site-outcome:checkout-manage-missing).
  if (request.method === "GET" && path === "/api/pay/portal") return payPortal(request, url, env);
  if (path.startsWith("/api/pay/")) return json({ error: "billing_not_connected" }, 503);
  if (path.startsWith("/api/export/")) return json({ error: "billing_not_connected", allowed: false }, 503);
  if (request.method === "POST" && path === "/api/_site/contact") return storeContact(request, url, env);
  if (request.method === "POST" && path === "/api/_site/events") return storeEvent(request, env);
  if (request.method === "GET" && path === "/api/_site/stats") return resultsStats(env);
  // Health probes (backend-manifest): plain 200 with the Worker's own state,
  // no D1 dependency, so they answer even before the first migration lands.
  if (request.method === "GET" && (path === "/api/health" || path === "/api/_site/health")) {
    return json({ ok: true, service: "wind-noise-clip", time: new Date().toISOString() });
  }
  return json({ error: "not_found" }, 404);
}

// --- Payments (Stripe hosted checkout) --------------------------------
// Approved pricing contract (monetization/1.3, `tiers`): Pro $7/mo,
// Pro annual $70/yr, Studio $19/mo, Studio annual $190/yr. The intro
// offer is Pro's first month at $1, first-time customers only: Stripe
// coupon (amount_off 600 USD, duration once) behind promotion code
// WINDPRO1 with restrictions.first_time_transaction, applied by the
// buyer at hosted checkout via allow_promotion_codes — never baked into
// every session as a discount. Price ids come from environment vars
// ([env.preview.vars] carries the test-mode ids; production gets live
// ids when sales open there), so no price id is a literal. Keys are
// picked by the environment the Worker runs in (SHIPSITE_ENVIRONMENT
// from wrangler.toml), never by which keys it finds: preview charges
// with PAYMENT_TEST_SECRET_KEY, production with the live
// PAYMENT_SECRET_KEY (the test key is never on the production Worker).
// The pricing page stays closed while the site launches free-first;
// these routes only answer once this environment's keys AND price ids
// are bound.
export const APPROVED_PLANS = {
  pro: { id: "pro", name: "Pro", amountUsd: 7, interval: "month", priceVar: "STRIPE_PRICE_PRO" },
  "pro-annual": { id: "pro-annual", name: "Pro", amountUsd: 70, interval: "year", priceVar: "STRIPE_PRICE_PRO_ANNUAL" },
  studio: { id: "studio", name: "Studio", amountUsd: 19, interval: "month", priceVar: "STRIPE_PRICE_STUDIO" },
  "studio-annual": { id: "studio-annual", name: "Studio", amountUsd: 190, interval: "year", priceVar: "STRIPE_PRICE_STUDIO_ANNUAL" },
};

// Tier limits are the contract's per-tier quotas, unchanged.
const PLAN_LIMITS = {
  pro: { max_clip_seconds: 1800, minutes_per_month: 360 },
  studio: { max_clip_seconds: 3600, minutes_per_month: 1800 },
};

function payKey(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
}

function payMode(key) {
  return /^(sk|rk)_live_/.test(key || "") ? "live" : "test";
}

export function payStatus(env) {
  const key = payKey(env);
  const keysBound = Boolean(key);
  const planList = Object.values(APPROVED_PLANS);
  const products = planList.map((plan) => env[plan.priceVar]).filter(Boolean);
  return {
    keysBound,
    mode: keysBound ? payMode(key) : "setup",
    project: env.SHIPSITE_PROJECT_ID || null,
    products,
    ready: keysBound && products.length === planList.length,
  };
}

// The pricing contract's entry offer: Pro's first month at $1 (regular
// $7) until this instant, first-time customers only — Stripe enforces the
// same end on the WINDPRO1 promotion code checkout applies via
// allow_promotion_codes, so /api/pay/plan and checkout never disagree.
const ENTRY_OFFER = {
  plan: "pro",
  price_usd: 1,
  regular_price_usd: 7,
  interval: "month",
  ends_at: "2026-12-31T23:59:59.000Z",
};

function plans(env) {
  const free = { max_clip_seconds: 60, minutes_per_month: 0 };
  const tiers = { free: { id: "free", name: "Free", price_usd: 0, interval: "none", limits: free } };
  for (const plan of Object.values(APPROVED_PLANS)) {
    tiers[plan.id] = { id: plan.id, name: plan.name, price_usd: plan.amountUsd, interval: plan.interval, limits: PLAN_LIMITS[plan.id.replace(/-annual$/, "")] };
  }
  return {
    public_sales: payStatus(env).ready,
    paid: false,
    plan: null,
    limits: free,
    used: { minutes: 0 },
    plans: tiers,
    offers: [{ ...ENTRY_OFFER, active: Date.now() < Date.parse(ENTRY_OFFER.ends_at) }],
  };
}

// The opaque merchant reference is minted BEFORE the provider call: it is
// the checkout's client_reference_id and metadata[order_id] (also on the
// subscription and payment intent), so every later provider event joins
// back to this exact row before any grant is considered.
function newOrderId() {
  return `ord_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

// An opaque order row is persisted before the buyer is redirected, bound
// to project, tier, approved amount, currency, period and environment
// mode, keyed by the provider session id (idempotent on duplicate
// callbacks). No sign-in requirement is enforced yet, so the buyer column
// stays unset until a buyer session exists.
async function recordOrder(env, session, plan, mode, orderId = newOrderId(), buyer = null, customer = null) {
  if (!env.DB || !session?.id) return;
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO shipsite_pay_orders (id, session_id, project, tier, amount_usd, currency, interval, mode, buyer, customer, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)"
  ).bind(orderId, session.id, env.SHIPSITE_PROJECT_ID || "", plan.id, plan.amountUsd, "usd", plan.interval, mode, buyer, customer, "pending", now, now).run();
}

// Idempotent per order: the status guard means a retried or duplicated
// event on either fulfillment route re-applies nothing once the order has
// left "pending" (dedupe by order/business effect).
function settleStatement(env, sessionId, status, paymentIntent, now, customer = null, buyer = null) {
  // COALESCE keeps the first bound value: the pre-redirect order row (with
  // the buyer session and, once known, the Stripe customer) is never
  // overwritten by a later event that carries less.
  return env.DB.prepare(
    "UPDATE shipsite_pay_orders SET status = ?, payment_intent = COALESCE(payment_intent, ?), customer = COALESCE(customer, ?), buyer = COALESCE(buyer, ?), updated_at = ? WHERE session_id = ? AND status = 'pending'"
  ).bind(status, paymentIntent ?? null, customer, buyer, now, sessionId);
}

async function settleOrder(env, sessionId, status, paymentIntent, customer = null, buyer = null) {
  if (!env.DB || !sessionId) return;
  await settleStatement(env, sessionId, status, paymentIntent, new Date().toISOString(), customer, buyer).run();
}

function stripeCustomerId(value) {
  if (typeof value === "string" && value) return value;
  return typeof value?.id === "string" ? value.id : null;
}

export async function startCheckout(url, env, fetchImpl = globalThis.fetch, buyerSession = null) {
  const plan = APPROVED_PLANS[(url.searchParams.get("plan") || "").trim()];
  if (!plan) return json({ error: "unknown_plan", plans: Object.keys(APPROVED_PLANS) }, 400);
  const intervalParam = url.searchParams.get("interval");
  if (intervalParam && intervalParam !== plan.interval) {
    return json({ error: "wrong_interval", plan: plan.id, interval: plan.interval }, 400);
  }
  const key = payKey(env);
  if (!key) return json({ error: "sales_closed", reason: "payment_keys_unbound", public_sales: false }, 503);
  const priceId = env[plan.priceVar];
  if (!priceId) return json({ error: "missing_price", reason: plan.priceVar, public_sales: false }, 503);
  const origin = env.NEXT_PUBLIC_SITE_URL || url.origin;
  // The order is minted before the provider call and rides on the checkout
  // session, the subscription and (in payment mode) the payment intent, so
  // fulfillment — webhook or relay — always joins back to this exact order.
  const orderId = newOrderId();
  const mode = "subscription";
  const form = new URLSearchParams();
  form.set("mode", mode);
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("client_reference_id", orderId);
  form.set("allow_promotion_codes", "true");
  form.set("success_url", `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${origin}/pricing/?checkout=cancelled`);
  form.set("metadata[shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
  form.set("metadata[shipsite_tier_id]", plan.id);
  form.set("metadata[order_id]", orderId);
  form.set("subscription_data[metadata][shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
  form.set("subscription_data[metadata][shipsite_tier_id]", plan.id);
  form.set("subscription_data[metadata][order_id]", orderId);
  // payment_intent_data is only valid in payment mode (Stripe rejects it in
  // subscription mode); a payment-mode tier would carry the same keys.
  if (mode === "payment") {
    form.set("payment_intent_data[metadata][shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
    form.set("payment_intent_data[metadata][shipsite_tier_id]", plan.id);
    form.set("payment_intent_data[metadata][order_id]", orderId);
  }
  let session;
  try {
    const response = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    session = await response.json();
    if (!response.ok || typeof session?.url !== "string" || !session.url.startsWith("https://")) {
      return json({ error: "checkout_failed", reason: session?.error?.code || `provider_status_${response.status}` }, 503);
    }
  } catch {
    return json({ error: "checkout_failed", reason: "provider_unreachable" }, 503);
  }
  // The order is bound to the buyer session (pre-redirect persistence) and
  // to the Stripe customer once the provider names one, so /api/pay/portal
  // can later open this buyer's billing portal without guessing.
  await recordOrder(
    env,
    session,
    plan,
    payMode(key),
    orderId,
    session.customer_details?.email || session.customer_email || buyerSession?.user_email || null,
    stripeCustomerId(session.customer)
  );
  // A browser follows this to the provider's hosted page; the inline
  // checkout wrapper turns it into { redirect } for scripts.
  return new Response(null, { status: 302, headers: { Location: session.url, "Cache-Control": "private, no-store" } });
}

// On return, the original checkout is retrieved server-side with this
// environment's own credentials: project, tier, price id, currency,
// payment status and the settled amount against the approved price
// (settled + discount == approved, so the first-time coupon shows but no
// price is manipulated). Unverifiable or mismatched orders stay ungranted.
async function handlePayReturn(url, env) {
  const sessionId = (url.searchParams.get("session_id") || "").trim();
  const key = payKey(env);
  let verified = false;
  if (sessionId && key) {
    try {
      const endpoint = `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=line_items.data.price`;
      const response = await globalThis.fetch(endpoint, { headers: { Authorization: `Bearer ${key}` } });
      const session = await response.json();
      const plan = APPROVED_PLANS[session?.metadata?.shipsite_tier_id || ""];
      const price = session?.line_items?.data?.[0]?.price;
      const full = plan ? plan.amountUsd * 100 : null;
      const discount = session?.total_details?.amount_discount;
      verified = Boolean(
        plan &&
        session.metadata.shipsite_project_id === env.SHIPSITE_PROJECT_ID &&
        price?.id === env[plan.priceVar] &&
        price?.type === "recurring" &&
        session.currency === "usd" &&
        session.payment_status === "paid" &&
        Number.isInteger(discount) && discount >= 0 && discount < full &&
        session.amount_total === full - discount
      );
      if (verified) {
        await settleOrder(
          env,
          sessionId,
          "paid",
          session.payment_intent,
          stripeCustomerId(session.customer),
          session.customer_details?.email || null
        );
      }
    } catch {
      verified = false;
    }
  }
  const back = new URL(verified ? "/pricing/?checkout=complete" : "/pricing/?checkout=unverified", url.origin);
  return Response.redirect(back.toString(), 302);
}

// Restore a guest purchase: the visitor signs in with Google, and THIS
// route (never a return URL) matches the session's verified email to the
// settled paid order's buyer email server-side, then restores the
// entitlement on the account row keyed by google_sub — so the same plan
// answers on any device that signs in with the same Google account.
// Refunded and pending orders never grant; an account that already holds
// a plan is reported as-is and left untouched.
async function payRestore(request, env) {
  if (!env.DB) return json({ restored: false, error: "unavailable" }, 503);
  const session = await readSession(request, env);
  if (!session?.user_email || !session.user_sub) return json({ restored: false, error: "signed_out" }, 401);
  if ((session.plan || "free") !== "free") return json({ restored: true, plan: session.plan, already: true });
  let order = null;
  try {
    order = await env.DB.prepare(
      "SELECT tier FROM shipsite_pay_orders WHERE project = ? AND status = 'paid' AND lower(buyer) = lower(?) ORDER BY updated_at DESC LIMIT 1"
    ).bind(env.SHIPSITE_PROJECT_ID || "", session.user_email).first();
  } catch {
    return json({ restored: false, error: "unavailable" }, 503);
  }
  if (!order?.tier || !APPROVED_PLANS[order.tier]) return json({ restored: false, error: "no_paid_order" }, 404);
  try {
    await env.DB.prepare(
      "UPDATE shipsite_users SET plan = ? WHERE google_sub = ? AND (plan IS NULL OR plan = 'free')"
    ).bind(order.tier, session.user_sub).run();
  } catch {
    return json({ restored: false, error: "unavailable" }, 503);
  }
  return json({ restored: true, plan: order.tier });
}

// Shared Stripe fulfillment, called ONLY with an already verified event:
// /api/pay/webhook verifies STRIPE_WEBHOOK_SECRET above, and the platform
// relay mount (handleShipsiteRelay) verifies OWNER_RELAY_SECRET — no
// signature or relay check happens here. One D1 transaction per settling
// event: the idempotent, status-guarded order write plus the event-id row
// (shipsite_pay_events) deduplicates retries and duplicates across BOTH
// routes. {received:true} is returned only after those writes commit; a
// failed write returns false and the caller answers 5xx so the provider
// retries.
export // The buyer's manage/cancel path (site-outcome:checkout-manage-missing):
// a signed-in buyer gets Stripe's billing portal for the customer their
// paid order is bound to; a visitor without a session signs in first; a
// buyer with no known customer falls back to the pricing page, told why.
async function payPortal(request, url, env) {
  const origin = env.NEXT_PUBLIC_SITE_URL || url.origin;
  const session = await readSession(request, env);
  if (!session) {
    const back = new URL("/api/auth/google/start", url.origin);
    back.searchParams.set("returnTo", "/api/pay/portal");
    return Response.redirect(back.toString(), 303);
  }
  const key = payKey(env);
  if (!key) return Response.redirect(new URL("/pricing/?portal=unavailable", url.origin).toString(), 302);
  try {
    let customer = null;
    if (env.DB) {
      const row = await env.DB.prepare(
        "SELECT customer FROM shipsite_pay_orders WHERE buyer = ? AND customer IS NOT NULL ORDER BY updated_at DESC LIMIT 1"
      ).bind(session.user_email || "").first();
      customer = row?.customer || null;
    }
    if (!customer && session.user_email) {
      const list = await globalThis.fetch(
        `https://api.stripe.com/v1/customers?email=${encodeURIComponent(session.user_email)}&limit=1`,
        { headers: { Authorization: `Bearer ${key}` } }
      );
      const data = await list.json();
      customer = data?.data?.[0]?.id || null;
    }
    if (!customer) return Response.redirect(new URL("/pricing/?portal=none", url.origin).toString(), 302);
    const form = new URLSearchParams();
    form.set("customer", customer);
    form.set("return_url", `${origin}/pricing/?portal=returned`);
    const response = await globalThis.fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const portal = await response.json();
    if (response.ok && typeof portal?.url === "string" && portal.url.startsWith("https://")) {
      return Response.redirect(portal.url, 302);
    }
  } catch {
    // fall through to the pricing page rather than leaving the buyer stuck
  }
  return Response.redirect(new URL("/pricing/?portal=unavailable", url.origin).toString(), 302);
}

async function fulfillStripeEvent(event, env) {
  const object = event?.data?.object || {};
  const eventId = typeof event?.id === "string" && event.id ? event.id : null;
  const tier = object.metadata?.shipsite_tier_id || "";
  const amount = typeof object.amount_total === "number" ? object.amount_total / 100 : typeof object.amount_paid === "number" ? object.amount_paid / 100 : null;
  const now = new Date().toISOString();
  const statements = [];
  // Settle the original order row: paid on completed checkout, refunded
  // when the provider refunds it. Pending, mismatched or unverifiable
  // orders stay ungranted; unrelated notifications take no side effect.
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (!env.DB) return false;
    statements.push(settleStatement(
      env,
      object.id,
      object.payment_status === "paid" ? "paid" : "pending",
      object.payment_intent || null,
      now,
      stripeCustomerId(object.customer),
      object.customer_details?.email || object.customer_email || null
    ));
  } else if (event.type === "charge.refunded" && object.payment_intent) {
    if (!env.DB) return false;
    statements.push(env.DB.prepare("UPDATE shipsite_pay_orders SET status = 'refunded', updated_at = ? WHERE payment_intent = ? AND status = 'paid'").bind(now, object.payment_intent));
  } else {
    return { received: true, type: event.type || "unknown", tier, amount_usd: amount };
  }
  if (eventId) {
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO shipsite_pay_events (event_id, type, order_key, applied_at) VALUES (?, ?, ?, ?)").bind(eventId, event.type, object.id || null, now));
  }
  try {
    await env.DB.batch(statements);
  } catch {
    return false;
  }
  return { received: true, type: event.type || "unknown", tier, amount_usd: amount };
}

async function handleWebhook(request, env) {
  const raw = await request.text();
  const signature = request.headers.get("stripe-signature") || "";
  const secret = env.STRIPE_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;
  if (secret && !(await stripeSigned(raw, signature, secret))) return json({ error: "bad_signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_body" }, 400); }
  const fulfilled = await fulfillStripeEvent(event, env);
  if (!fulfilled) return json({ error: "fulfillment_failed" }, 500);
  return json(fulfilled);
}

async function stripeSigned(raw, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((part) => part.split("=")));
  const timestamp = parts.t;
  const expected = parts.v1;
  if (!timestamp || !expected) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${raw}`));
  const hex = [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex === expected;
}

async function storeContact(request, url, env) {
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  const name = String(body.name || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 2 || message.length > 8000) return json({ error: "invalid" }, 400);
  if (!env.DB) return json({ error: "unavailable" }, 503);
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = `msg_${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const path = String(body.path || "/contact/").slice(0, 200);
  const payload = JSON.stringify({ name, email, message });
  await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)").bind(id, path, payload, new Date().toISOString()).run();
  return json({ ok: true, id });
}

async function storeEvent(request, env) {
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) return json({error:'invalid_origin'},403);
  const event = await request.json().catch(() => null);
  const path = typeof event?.path === 'string' ? (event.path.endsWith('/') ? event.path : event.path + '/') : '';
  // Any internal page path is a valid event path (every page fires page_view);
  // a fixed allowlist went stale each time a page was added and 400'd the
  // beacon (tool-smoke: invalid_event on the guide pages).
  const isPagePath = (path === '/' || /^\/[a-z0-9][a-z0-9-]*\/$/.test(path)) && !path.startsWith('/api/');
  if (!event || !['page_view','visit','tool_job','tool_start','task_start','task_complete','task_error','download','export','result','used_tool','checkout_open'].includes(event.name) || !isPagePath) return json({error:'invalid_event'},400);
  if (!env.DB) return json({ error: "unavailable" }, 503);
  event.path = path;
  const props = {};
  for (const k of ['entrance', 'retry']) if (typeof event.props?.[k] === 'boolean') props[k] = event.props[k];
  for (const k of ['tool', 'outcome', 'reason', 'format']) {
    const v = event.props?.[k];
    if (typeof v === 'string' && v.length > 0 && v.length <= 40) props[k] = v;
  }
  if (event.name === 'tool_job') {
    const input = event.props || {};
    for (const [key, allowed] of Object.entries({next:['play','download','adjust','retry','another','leave'], outcome:['ok','error','stopped'],lane:['device'],fmt:['mp4','mov','webm','m4v','other']})) {
      if (!allowed.includes(input[key])) return json({error:'invalid_event'},400);
      props[key] = input[key];
    }
    for (const key of ['ms','dur_s']) if (Number.isFinite(input[key]) && input[key]>=0) props[key]=Math.round(input[key]);
    if (['no-audio','too-long','unsupported','damaged','failed','retry','no-file','corrupt'].includes(input.reason)) props.reason=input.reason;
  }
  const id = 'evt_' + crypto.randomUUID().replaceAll('-','').slice(-16);
  await env.DB.batch([env.DB.prepare('DELETE FROM shipsite_events WHERE occurred_at < ?').bind(new Date(Date.now()-90*86400000).toISOString()),env.DB.prepare('INSERT INTO shipsite_events(id,name,path,props,occurred_at,sid) VALUES(?,?,?,?,?,?)').bind(id,event.name,event.path,JSON.stringify(props),new Date().toISOString(),'')]);
  return json({ok:true});
}

// Real last-7-days results count, read from this site's own D1 event log.
// Counts one entry per clip the tool actually finished cleaning (event name "result").
async function resultsStats(env) {
  if (!env.DB) return json({ error: "unavailable" }, 503);
  try {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name = 'result' AND occurred_at >= ?").bind(since).first();
    return json({ results7d: row ? (row.n || 0) : 0 });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}

// --- Sessions (rows written by the mounted platform auth module) --------
// lib/shipsite-auth.mjs owns Google sign-in and writes shipsite_sessions
// rows (id, token_hash = SHA-256 hex of the shipsite_session cookie token,
// user_sub, user_email, expires_at). These site handlers only read and
// revoke them: /api/auth/me answers the signed-in visitor's identity and
// plan; /api/auth/logout revokes the row and clears both cookies.
// Existing sessions stay valid: migration 0008 re-hashed every legacy row
// id into token_hash, and this site's own table name is unchanged.

function sessionTokenFrom(request) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("shipsite_session=")) return decodeURIComponent(trimmed.slice("shipsite_session=".length));
  }
  return null;
}

async function sessionTokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const CLEAR_COOKIES = [
  "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
  "shipsite_session_hint=; Path=/; SameSite=Lax; Max-Age=0",
];

function redirectWithCookies(location, cookies, status = 303) {
  const headers = new Headers({ Location: location.toString(), "Cache-Control": "private, no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
}

async function readSession(request, env) {
  const token = sessionTokenFrom(request);
  if (!token || !env.DB) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT s.user_email, s.user_sub, s.expires_at, u.name, u.picture, u.plan" +
        " FROM shipsite_sessions s LEFT JOIN shipsite_users u ON u.google_sub = s.user_sub" +
        " WHERE s.token_hash = ?"
    ).bind(await sessionTokenHash(token)).first();
    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(await sessionTokenHash(token)).run();
      return null;
    }
    return row;
  } catch {
    return null;
  }
}

async function authMe(request, env) {
  const session = await readSession(request, env);
  if (!session) return json({ signedIn: false }, 401);
  return json({
    signedIn: true,
    user: {
      email: session.user_email || null,
      name: session.name || null,
      picture: session.picture || null,
    },
    plan: session.plan || "free",
    subscription: (session.plan || "free") !== "free",
  });
}

async function authLogout(request, url, env) {
  const token = sessionTokenFrom(request);
  if (token && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(await sessionTokenHash(token)).run();
    } catch {
      // The cookies are cleared either way; an unremoved row dies at expiry.
    }
  }
  // A browser navigation (an Accept for text/html, no fetch marker) goes
  // back to the home page, so sign-out never leaves a raw JSON page; a
  // fetch keeps the JSON answer.
  const browser = request.headers.get("accept")?.includes("text/html") && !request.headers.get("x-requested-with");
  if (browser) return redirectWithCookies(new URL("/", url.origin), CLEAR_COOKIES, 303);
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const cookie of CLEAR_COOKIES) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

// ---------------------------------------------------------------------------
// Google sign-in with the site's own OAuth client (direct OAuth).
//
// The mounted lib/shipsite-auth.mjs serves /api/auth/google/* only when the
// platform's unified broker secrets are bound; without them it returns null
// and the site's own handlers serve the request (owner-accounts.md). These
// use the site's own GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET and write the
// same standard rows the kit writes: shipsite_oauth_states (0006) for the
// single-use state, shipsite_users (0006) and shipsite_sessions with
// token_hash = SHA-256 hex of the shipsite_session token (0008) for the
// account and session that /api/auth/me above reads.
// ---------------------------------------------------------------------------

const GOOGLE_SESSION_TTL_SEC = 30 * 24 * 3600;
const GOOGLE_STATE_TTL_MS = 15 * 60 * 1000;

function googleClientConfigured(env) {
  return Boolean(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function googleWantsJson(request) {
  const mode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
  if (mode === "navigate" || mode === "nested-navigate") return false;
  const accept = request.headers.get("accept") || "";
  return accept.includes("application/json") && !accept.includes("text/html");
}

function googleSafeReturnTo(value) {
  if (typeof value === "string" && value.startsWith("/") && !value.startsWith("//")) return value;
  return "/";
}

function googleRedirect(url, cookies) {
  return redirectWithCookies(url, cookies, 303);
}

function googleFail(url, origin, code, cookies = []) {
  const target = new URL(googleSafeReturnTo(url.searchParams.get("returnTo")), origin);
  target.searchParams.set("sign_in", code);
  return googleRedirect(target, cookies);
}

function googleHex(bytes) {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => v.toString(16).padStart(2, "0")).join("");
}

function googleBase64UrlDecode(segment) {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
  return JSON.parse(atob(base64));
}

async function authConfig(request, env) {
  void request;
  return json({ sign_in_ready: googleClientConfigured(env) });
}

async function authGoogleStart(request, url, env) {
  const origin = url.origin;
  if (!googleClientConfigured(env)) {
    if (googleWantsJson(request)) return json({ error: "google_auth_not_configured" }, 409);
    const target = new URL("/", origin);
    target.searchParams.set("sign_in", "google_auth_not_configured");
    return googleRedirect(target, []);
  }
  const state = googleHex(16);
  const nonce = googleHex(16);
  const returnTo = googleSafeReturnTo(url.searchParams.get("returnTo"));
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM shipsite_oauth_states WHERE created_at < ?").bind(new Date(Date.now() - GOOGLE_STATE_TTL_MS).toISOString()),
      env.DB.prepare("INSERT INTO shipsite_oauth_states (state, nonce, return_to, created_at) VALUES (?, ?, ?, ?)")
        .bind(state, nonce, returnTo, new Date().toISOString()),
    ]);
  } catch {
    return googleFail(url, origin, "google_sign_in_failed");
  }
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("nonce", nonce);
  if (googleWantsJson(request)) return json({ url: authorize.toString() });
  return googleRedirect(authorize, []);
}

async function authGoogleCallback(request, url, env) {
  void request;
  const origin = url.origin;
  if (!googleClientConfigured(env)) return googleFail(url, origin, "google_auth_not_configured");
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (!state || !code) return googleFail(url, origin, "google_sign_in_failed");

  // Single-use state: read the pending row, then consume it. A replay or an
  // expired attempt finds nothing and fails.
  let pending;
  try {
    pending = await env.DB.prepare("SELECT nonce, return_to FROM shipsite_oauth_states WHERE state = ? AND created_at >= ?")
      .bind(state, new Date(Date.now() - GOOGLE_STATE_TTL_MS).toISOString())
      .first();
    if (pending) await env.DB.prepare("DELETE FROM shipsite_oauth_states WHERE state = ?").bind(state).run();
  } catch {
    return googleFail(url, origin, "google_sign_in_failed");
  }
  if (!pending) return googleFail(url, origin, "google_state_expired");

  let tokens;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return googleFail(url, origin, "google_token_exchange_failed");
    tokens = await tokenResponse.json();
  } catch {
    return googleFail(url, origin, "google_token_exchange_failed");
  }
  const idToken = typeof tokens?.id_token === "string" ? tokens.id_token : "";
  const segments = idToken.split(".");
  if (segments.length !== 3) return googleFail(url, origin, "google_sign_in_failed");
  let claims;
  try {
    claims = googleBase64UrlDecode(segments[1]);
  } catch {
    return googleFail(url, origin, "google_sign_in_failed");
  }
  if (claims.aud !== env.GOOGLE_CLIENT_ID || claims.email_verified !== true || !claims.sub || !claims.email) {
    return googleFail(url, origin, "google_sign_in_failed");
  }
  if (pending.nonce && claims.nonce && claims.nonce !== pending.nonce) {
    return googleFail(url, origin, "google_sign_in_failed");
  }

  const googleSub = String(claims.sub);
  const email = String(claims.email);
  const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim() : null;
  const picture = typeof claims.picture === "string" && /^https:\/\//.test(claims.picture) ? claims.picture : null;
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_users (id, google_sub, email, name, picture, plan, created_at, last_seen_at) " +
      "VALUES (?, ?, ?, ?, ?, 'free', ?, ?) " +
      "ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture, last_seen_at = excluded.last_seen_at",
    ).bind(crypto.randomUUID(), googleSub, email, name, picture, now, now).run();
    const token = googleHex(32);
    const expiresAt = new Date(Date.now() + GOOGLE_SESSION_TTL_SEC * 1000).toISOString();
    await env.DB.prepare("INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), await sessionTokenHash(token), googleSub, email, expiresAt).run();
    const secure = url.protocol === "https:";
    const base = secure ? "Path=/; Secure; SameSite=Lax" : "Path=/; SameSite=Lax";
    const cookies = [
      `shipsite_session=${token}; ${base}; HttpOnly; Max-Age=${GOOGLE_SESSION_TTL_SEC}`,
      `shipsite_session_hint=1; ${base}; Max-Age=${GOOGLE_SESSION_TTL_SEC}`,
    ];
    return googleRedirect(new URL(pending.return_to || "/", origin), cookies);
  } catch {
    return googleFail(url, origin, "google_sign_in_failed");
  }
}
