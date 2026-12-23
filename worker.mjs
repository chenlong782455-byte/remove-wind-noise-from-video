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
        return json({ error: "file_over_limit" }, 409);
      }
      if (!accepted) return json({ error: "quota_exhausted" }, 429);
      const row = await env.DB.prepare(
        "SELECT COALESCE(SUM(exported_seconds), 0) AS used FROM quota_exports WHERE created_at >= ?"
      )
        .bind(monthStart)
        .first();
      // Replay returns what the first call returned: the stored export itself
      // counts toward the sum, so this reproduces its remaining minutes.
      const remaining = Math.max(0, Math.round((FREE_MONTHLY_MINUTES - (row?.used ?? 0) / 60) * 100) / 100);
      return json({ accepted: true, exportMinutesRemaining: remaining });
    }
    if (fileSeconds > FREE_MAX_FILE_SECONDS || fileMb > FREE_MAX_FILE_MB) {
      await env.DB.prepare(
        "INSERT INTO quota_exports (id, exported_seconds, file_seconds, file_mb, accepted, created_at) VALUES (?, ?, ?, ?, 0, ?)"
      )
        .bind(exportId, exportedSeconds, fileSeconds, fileMb, new Date().toISOString())
        .run();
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
  // Google sign-in (the owner's own client): with GOOGLE_CLIENT_ID /
  // GOOGLE_CLIENT_SECRET bound these routes sign visitors in with Google
  // and keep accounts and sessions in D1; without them they keep the old
  // not-connected answers, so anonymous free use is untouched.
  if (request.method === "GET" && path === "/api/auth/config") return json({ sign_in_ready: Boolean(googleClient(env)) });
  if (request.method === "GET" && path === "/api/auth/google/start") return googleStart(request, url, env);
  if (request.method === "GET" && path === "/api/auth/google/callback") return googleCallback(url, env);
  if (request.method === "GET" && path === "/api/auth/me") return authMe(request, env);
  if (request.method === "POST" && path === "/api/auth/logout") return authLogout(request, url, env);
  if (request.method === "GET" && path === "/api/pay/status") {
    const status = json(payStatus(env));
    status.headers.set("X-Shipsite-Checkout", "inline-v1");
    return status;
  }
  if (request.method === "GET" && path === "/api/pay/plan") return json(plans(env));
  if (request.method === "GET" && path === "/api/pay/checkout") return startCheckout(request, url, env);
  if (request.method === "POST" && path === "/api/pay/webhook") return handleWebhook(request, env);
  if (request.method === "GET" && path === "/api/pay/return") return handlePayReturn(request, url, env);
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
// WINDPRO1 with restrictions.first_time_transaction. Pro sessions
// apply it automatically so the hosted checkout charges exactly the
// $1 first month the page states; every other tier (and a failed code
// lookup) keeps allow_promotion_codes so the buyer can still enter a
// code. Price ids come from environment vars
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

// The entry offer's published end (the approved pricing contract): the
// plan answer names it so the page, checkout and this route share one end.
const PRO_INTRO_OFFER_END = "2026-12-31T23:59:59.000Z";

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
    offers: [{ plan: "pro", ends_at: PRO_INTRO_OFFER_END, active: Date.now() < Date.parse(PRO_INTRO_OFFER_END) }],
  };
}

// An opaque order row is persisted before the buyer is redirected, bound
// to project, tier, approved amount, currency, period and environment
// mode, keyed by the provider session id (idempotent on duplicate
// callbacks). No sign-in exists yet, so the buyer column stays unset.
async function recordOrder(env, session, plan, mode, buyer = null) {
  if (!env.DB || !session?.id) return;
  const now = new Date().toISOString();
  const id = `ord_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  await env.DB.prepare(
    "INSERT OR IGNORE INTO shipsite_pay_orders (id, session_id, project, tier, amount_usd, currency, interval, mode, buyer, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
  ).bind(id, session.id, env.SHIPSITE_PROJECT_ID || "", plan.id, plan.amountUsd, "usd", plan.interval, mode, buyer, "pending", now, now).run();
}

async function settleOrder(env, sessionId, status, paymentIntent, customer = null) {
  if (!env.DB || !sessionId) return;
  const now = new Date().toISOString();
  if (paymentIntent) {
    await env.DB.prepare("UPDATE shipsite_pay_orders SET status = ?, payment_intent = ?, stripe_customer = COALESCE(?, stripe_customer), updated_at = ? WHERE session_id = ? AND status = 'pending'").bind(status, paymentIntent, customer, now, sessionId).run();
  } else {
    await env.DB.prepare("UPDATE shipsite_pay_orders SET status = ?, stripe_customer = COALESCE(?, stripe_customer), updated_at = ? WHERE session_id = ? AND status = 'pending'").bind(status, customer, now, sessionId).run();
  }
}

// A visitor who opens checkout by clicking (a browser navigation) must
// never land on a raw JSON error: send them back to pricing, which shows
// the state in plain words. The page's own fetch calls keep the JSON.
function checkoutAnswer(request, url, payload, status) {
  const browser = request.headers.get("accept")?.includes("text/html") && !request.headers.get("x-requested-with");
  if (browser) return Response.redirect(new URL("/pricing/?checkout=unavailable", url.origin).toString(), 302);
  return json(payload, status);
}

export async function startCheckout(request, url, env, fetchImpl = globalThis.fetch) {
  const plan = APPROVED_PLANS[(url.searchParams.get("plan") || "").trim()];
  if (!plan) return checkoutAnswer(request, url, { error: "unknown_plan", plans: Object.keys(APPROVED_PLANS) }, 400);
  const intervalParam = url.searchParams.get("interval");
  if (intervalParam && intervalParam !== plan.interval) {
    return checkoutAnswer(request, url, { error: "wrong_interval", plan: plan.id, interval: plan.interval }, 400);
  }
  const key = payKey(env);
  if (!key) return checkoutAnswer(request, url, { error: "sales_closed", reason: "payment_keys_unbound", public_sales: false }, 503);
  const priceId = env[plan.priceVar];
  if (!priceId) return checkoutAnswer(request, url, { error: "missing_price", reason: plan.priceVar, public_sales: false }, 503);
  // A signed-in buyer gets their email on the checkout (so the provider
  // account and the billing portal resolve to them) and the order row
  // records them as its buyer.
  const user = await readSession(request, env);
  const origin = env.NEXT_PUBLIC_SITE_URL || url.origin;
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("client_reference_id", plan.id);
  // Pro's $1 first month is applied automatically (entry-offer-first:
  // the page states $1 for the first month, so checkout must charge it
  // without the buyer hunting for a code). The promo lookup uses this
  // environment's own key, so test mode gets the test promo and live
  // mode the live one; any lookup failure falls back to
  // allow_promotion_codes so checkout never blocks.
  let promoApplied = false;
  if (plan.id === "pro") {
    try {
      const promoRes = await fetchImpl(`https://api.stripe.com/v1/promotion_codes?code=WINDPRO1&active=true&limit=1`, { headers: { Authorization: `Bearer ${key}` } });
      const promo = await promoRes.json().catch(() => null);
      const code = promo?.data?.[0];
      if (promoRes.ok && code?.id && code?.coupon?.valid !== false) {
        form.set("discounts[0][promotion_code]", code.id);
        promoApplied = true;
      }
    } catch {
      // fall through to allow_promotion_codes
    }
  }
  if (!promoApplied) form.set("allow_promotion_codes", "true");
  form.set("success_url", `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${origin}/pricing/?checkout=cancelled`);
  form.set("metadata[shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
  form.set("metadata[shipsite_tier_id]", plan.id);
  form.set("subscription_data[metadata][shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
  form.set("subscription_data[metadata][shipsite_tier_id]", plan.id);
  if (user) form.set("customer_email", user.email);
  let session;
  try {
    const response = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    session = await response.json();
    if (!response.ok || typeof session?.url !== "string" || !session.url.startsWith("https://")) {
      return checkoutAnswer(request, url, { error: "checkout_failed", reason: session?.error?.code || `provider_status_${response.status}` }, 503);
    }
  } catch {
    return checkoutAnswer(request, url, { error: "checkout_failed", reason: "provider_unreachable" }, 503);
  }
  await recordOrder(env, session, plan, payMode(key), user?.email ?? null);
  // A browser follows this to the provider's hosted page; the inline
  // checkout wrapper turns it into { redirect } for scripts.
  return new Response(null, { status: 302, headers: { Location: session.url, "Cache-Control": "private, no-store" } });
}

// On return, the original checkout is retrieved server-side with this
// environment's own credentials: project, tier, price id, currency,
// payment status and the settled amount against the approved price
// (settled + discount == approved, so the first-time coupon shows but no
// price is manipulated). Unverifiable or mismatched orders stay ungranted.
async function handlePayReturn(request, url, env) {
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
        await settleOrder(env, sessionId, "paid", session.payment_intent, session.customer);
        // The returning browser carries the buyer's session cookie (same
        // device that started checkout), so the order is bound to them.
        const user = await readSession(request, env);
        if (user) {
          await env.DB.prepare("UPDATE shipsite_pay_orders SET buyer = ? WHERE session_id = ? AND buyer IS NULL").bind(user.email, sessionId).run();
        }
      }
    } catch {
      verified = false;
    }
  }
  const back = new URL(verified ? "/pricing/?checkout=complete" : "/pricing/?checkout=unverified", url.origin);
  return Response.redirect(back.toString(), 302);
}

// GET /api/pay/portal — the billing portal: manage or cancel a paid plan.
// A signed-in buyer with a settled Stripe checkout goes straight to the
// provider's own portal session; anyone else gets the visitor-link answer:
// a browser navigation is redirected to the pricing page, which says in
// plain words what to do next, and a fetch keeps JSON.
async function payPortal(request, url, env) {
  const browser = request.headers.get("accept")?.includes("text/html") && !request.headers.get("x-requested-with");
  const pricing = new URL("/pricing/?portal=billing", url.origin);
  let portalUrl = null;
  const key = payKey(env);
  const user = await readSession(request, env);
  if (user && env.DB && key) {
    try {
      const row = await env.DB.prepare("SELECT stripe_customer FROM shipsite_pay_orders WHERE buyer = ? AND status = 'paid' AND stripe_customer IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(user.email).first();
      const customer = row?.stripe_customer;
      if (customer) {
        const form = new URLSearchParams();
        form.set("customer", customer);
        form.set("return_url", new URL("/pricing/?portal=returned", url.origin).toString());
        const response = await globalThis.fetch("https://api.stripe.com/v1/billing_portal/sessions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
        const created = await response.json().catch(() => null);
        if (response.ok && typeof created?.url === "string" && created.url.startsWith("https://")) portalUrl = created.url;
      }
    } catch {
      // fall through to the in-site answer
    }
  }
  if (portalUrl) return new Response(null, { status: 302, headers: { Location: portalUrl, "Cache-Control": "private, no-store" } });
  if (browser) return Response.redirect(pricing.toString(), 302);
  return json({ error: "portal_unavailable", sign_in_ready: Boolean(googleClient(env)) }, 409);
}

async function handleWebhook(request, env) {
  const raw = await request.text();
  const signature = request.headers.get("stripe-signature") || "";
  const secret = env.PAYMENT_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET;
  if (secret && !(await stripeSigned(raw, signature, secret))) return json({ error: "bad_signature" }, 400);
  let event = {};
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_body" }, 400); }
  const object = event.data?.object || {};
  const tier = object.metadata?.shipsite_tier_id || "";
  const amount = typeof object.amount_total === "number" ? object.amount_total / 100 : typeof object.amount_paid === "number" ? object.amount_paid / 100 : null;
  // Settle the original order row: paid on completed checkout (idempotent,
  // keyed by session id), refunded when the provider refunds it. Pending,
  // mismatched or unverifiable orders stay ungranted.
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    await settleOrder(env, object.id, object.payment_status === "paid" ? "paid" : "pending", object.payment_intent || null, object.customer || null);
  } else if (event.type === "charge.refunded" && object.payment_intent) {
    await env.DB?.prepare("UPDATE shipsite_pay_orders SET status = 'refunded', updated_at = ? WHERE payment_intent = ? AND status = 'paid'")
      .bind(new Date().toISOString(), object.payment_intent).run();
  }
  return json({ received: true, type: event.type || "unknown", tier, amount_usd: amount });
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

// --- Google sign-in (the owner's own client) ---------------------------
// The owner saved GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in Studio; both
// sit as secrets on the preview and production Workers. Without them every
// route keeps the not-connected answer (sign_in_ready false, start back to
// /?sign_in=unavailable), so nothing changes until the client is bound.
// With them, /api/auth/google/start sends the browser to Google with scope
// "openid email profile", a one-use state row and a nonce in D1; the
// callback exchanges the code server-side with the client secret and the
// registered redirect_uri, checks the id_token (aud, issuer, expiry, nonce
// and a verified email, signature verified by Google's tokeninfo
// endpoint), upserts the visitor in shipsite_users and opens a 30-day
// session in shipsite_sessions carried by an HttpOnly cookie plus a
// readable shipsite_session_hint, so /api/auth/me is only asked while a
// session exists. Free use needs no account; a signed-in visitor is on the
// free plan until a purchase grants a paid one, so anonymous free use and
// pricing stay exactly as they are.

function googleClient(env) {
  const id = String(env.GOOGLE_CLIENT_ID || "").trim();
  const secret = String(env.GOOGLE_CLIENT_SECRET || "").trim();
  return id && secret ? { id, secret } : null;
}

function hex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeReturnTo(raw) {
  const value = String(raw || "/");
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value.slice(0, 300);
}

function callbackOrigin(env, url) {
  // redirect_uri must match exactly what is registered for this client.
  return String(env.NEXT_PUBLIC_SITE_URL || url.origin).replace(/\/$/, "");
}

function redirectWithCookies(location, cookies, status = 302) {
  const headers = new Headers({ Location: location.toString(), "Cache-Control": "private, no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
}

function sessionCookie(sessionId) {
  return `shipsite_session=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}`;
}

const SESSION_HINT_COOKIE = `shipsite_session_hint=1; Path=/; SameSite=Lax; Max-Age=${30 * 86400}`;
const CLEAR_COOKIES = [
  "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
  "shipsite_session_hint=; Path=/; SameSite=Lax; Max-Age=0",
];

function sessionIdFrom(request) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("shipsite_session=")) return decodeURIComponent(trimmed.slice("shipsite_session=".length));
  }
  return null;
}

async function googleStart(request, url, env) {
  const client = googleClient(env);
  const browser = request.headers.get("accept")?.includes("text/html");
  if (!client) {
    return browser
      ? Response.redirect(new URL("/?sign_in=unavailable", url.origin).toString(), 302)
      : json({ error: "google_auth_not_configured" }, 409);
  }
  if (!env.DB) {
    return browser
      ? Response.redirect(new URL("/?sign_in=unavailable", url.origin).toString(), 302)
      : json({ error: "store_unavailable" }, 503);
  }
  const state = hex(crypto.getRandomValues(new Uint8Array(24)));
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM shipsite_oauth_states WHERE created_at < ?").bind(new Date(Date.now() - 15 * 60000).toISOString()),
    env.DB.prepare("INSERT INTO shipsite_oauth_states (state, nonce, return_to, created_at) VALUES (?, ?, ?, ?)")
      .bind(state, nonce, safeReturnTo(url.searchParams.get("returnTo")), new Date().toISOString()),
  ]);
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", client.id);
  authorize.searchParams.set("redirect_uri", `${callbackOrigin(env, url)}/api/auth/google/callback`);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("nonce", nonce);
  authorize.searchParams.set("prompt", "select_account");
  return new Response(null, { status: 302, headers: { Location: authorize.toString(), "Cache-Control": "private, no-store" } });
}

async function googleCallback(url, env) {
  const client = googleClient(env);
  if (!client || !env.DB) return Response.redirect(new URL("/?sign_in=unavailable", url.origin).toString(), 302);
  const error = (url.searchParams.get("error") || "").trim();
  const code = (url.searchParams.get("code") || "").trim();
  const state = (url.searchParams.get("state") || "").trim();
  if (error) return Response.redirect(new URL("/?sign_in=cancelled", url.origin).toString(), 302);
  if (!code || !state) return Response.redirect(new URL("/?sign_in=invalid", url.origin).toString(), 302);
  let pendingState = null;
  try {
    pendingState = await env.DB.prepare("SELECT nonce, return_to, created_at FROM shipsite_oauth_states WHERE state = ?").bind(state).first();
    await env.DB.prepare("DELETE FROM shipsite_oauth_states WHERE state = ?").bind(state).run();
  } catch {
    pendingState = null;
  }
  if (!pendingState) return Response.redirect(new URL("/?sign_in=state", url.origin).toString(), 302);
  if (Date.now() - Date.parse(pendingState.created_at) > 10 * 60000) {
    return Response.redirect(new URL("/?sign_in=expired", url.origin).toString(), 302);
  }
  let tokens = null;
  try {
    const form = new URLSearchParams();
    form.set("code", code);
    form.set("client_id", client.id);
    form.set("client_secret", client.secret);
    form.set("redirect_uri", `${callbackOrigin(env, url)}/api/auth/google/callback`);
    form.set("grant_type", "authorization_code");
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const body = await response.json();
    if (response.ok && typeof body?.id_token === "string") tokens = body;
  } catch {
    tokens = null;
  }
  if (!tokens) return Response.redirect(new URL("/?sign_in=token", url.origin).toString(), 302);
  let claims = null;
  try {
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`);
    if (response.ok) claims = await response.json();
  } catch {
    claims = null;
  }
  const valid =
    claims &&
    claims.aud === client.id &&
    (claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com") &&
    Number(claims.exp) > Date.now() / 1000 &&
    String(claims.nonce || "") === pendingState.nonce &&
    claims.email_verified !== false &&
    typeof claims.email === "string" &&
    claims.email.length > 0;
  if (!valid) return Response.redirect(new URL("/?sign_in=invalid_token", url.origin).toString(), 302);
  const now = new Date().toISOString();
  const clip = (value, max) => (typeof value === "string" && value ? value.slice(0, max) : null);
  try {
    let user = await env.DB.prepare("SELECT id, plan FROM shipsite_users WHERE google_sub = ?").bind(String(claims.sub)).first();
    if (!user) {
      const id = `usr_${hex(crypto.getRandomValues(new Uint8Array(8)))}`;
      await env.DB.prepare("INSERT INTO shipsite_users (id, google_sub, email, name, picture, plan, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, 'free', ?, ?)")
        .bind(id, String(claims.sub), claims.email, clip(claims.name, 200), clip(claims.picture, 400), now, now)
        .run();
      user = { id, plan: "free" };
    } else {
      await env.DB.prepare("UPDATE shipsite_users SET email = ?, name = ?, picture = ?, last_seen_at = ? WHERE id = ?")
        .bind(claims.email, clip(claims.name, 200), clip(claims.picture, 400), now, user.id)
        .run();
    }
    const sessionId = hex(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("INSERT INTO shipsite_sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .bind(sessionId, user.id, now, new Date(Date.now() + 30 * 86400000).toISOString())
      .run();
    const back = new URL(safeReturnTo(pendingState.return_to), url.origin);
    return redirectWithCookies(back, [sessionCookie(sessionId), SESSION_HINT_COOKIE]);
  } catch {
    return Response.redirect(new URL("/?sign_in=store_error", url.origin).toString(), 302);
  }
}

async function readSession(request, env) {
  const sessionId = sessionIdFrom(request);
  if (!sessionId || !env.DB) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT s.id, s.expires_at, u.email, u.name, u.picture, u.plan FROM shipsite_sessions s JOIN shipsite_users u ON u.id = s.user_id WHERE s.id = ?"
    ).bind(sessionId).first();
    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(sessionId).run();
      return null;
    }
    return row;
  } catch {
    return null;
  }
}

async function authMe(request, env) {
  if (!googleClient(env)) return json({ user: null });
  const session = await readSession(request, env);
  if (!session) return json({ signedIn: false, user: null }, 401);
  return json({
    signedIn: true,
    user: { email: session.email, name: session.name || null, picture: session.picture || null },
    plan: session.plan || "free",
    subscription: session.plan !== "free",
  });
}

async function authLogout(request, url, env) {
  const sessionId = sessionIdFrom(request);
  if (sessionId && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(sessionId).run();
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
