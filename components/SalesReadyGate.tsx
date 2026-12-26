"use client";

import { useEffect } from "react";

/** Selling gate: the pricing page's checkout links are in the static HTML so
 *  every tier's offer is reachable and crawlable, but a paid action stays
 *  disabled when this environment's payment keys or price ids are not bound
 *  (GET /api/pay/status answers ready=false, e.g. production before its live
 *  price ids go live). The links also carry the funnel's checkout-open beacon,
 *  so a click that cannot open checkout is still recorded. */
export function SalesReadyGate() {
  useEffect(() => {
    let live = true;
    fetch("/api/pay/status", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((status) => {
        if (!live || !status) return;
        if (status.ready && (status.mode === "test" || status.mode === "live")) return;
        document.querySelectorAll<HTMLAnchorElement>("[data-shipsite-checkout]").forEach((a) => {
          a.setAttribute("aria-disabled", "true");
          a.title = "Sales are not open right now — the free tier still does the whole job.";
          a.addEventListener("click", prevent);
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return null;
}

function prevent(event: MouseEvent) {
  event.preventDefault();
}
