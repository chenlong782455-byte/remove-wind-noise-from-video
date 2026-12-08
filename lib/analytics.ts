/** The site's one event path: the same /api/_site/events beacons page_view uses (worker.mjs storeEvent). */
export type FunnelProps = Record<string, string | number | boolean | undefined>;

export function trackEvent(name: string, props: FunnelProps = {}): void {
  try {
    if (typeof window === "undefined") return;
    const body = JSON.stringify({ name, path: window.location.pathname, props });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/_site/events", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
    }
  } catch { /* measurement never blocks the tool */ }
}
