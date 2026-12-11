"use client";

import { useEffect } from "react";

/** The site's measurement kit: reports the task events a visitor's run
 * produces to the site's own Worker (POST /api/_site/events, D1 table
 * shipsite_events). Nothing here tracks the visitor across sites and nothing
 * is sent to a third party:
 * - task_start  — when the tool's state turns working;
 * - task_complete — when the state turns success or error (once per attempt);
 * - task_error  — on error, with the reason code the tool showed;
 * - export      — on press of a[download] / [data-shipsite-export].
 * The tool component itself never sends these three: this observer reads the
 * tool's data-state so the numbers stay honest even when the tool is used
 * from any page that renders it. */
export function SiteEvents() {
  useEffect(() => {
    const send = (name: string, props: Record<string, unknown>) => {
      try {
        navigator.sendBeacon(
          "/api/_site/events",
          new Blob([JSON.stringify({ name, path: location.pathname, props })], { type: "application/json" }),
        );
      } catch {
        /* measurement must never break the page */
      }
    };

    const tool = () => document.querySelector<HTMLElement>("[data-tool]");
    let last = tool()?.getAttribute("data-state") ?? null;
    let running = false;

    const onState = () => {
      const el = tool();
      const state = el?.getAttribute("data-state") ?? null;
      if (state === last) return;
      const name = el?.getAttribute("data-tool") ?? "tool";
      if (state === "working" && !running) {
        running = true;
        send("task_start", { tool: name });
        // The selling funnel's "used the tool" step, under its own name.
        send("tool_start", { tool: name });
      } else if (running && (state === "success" || state === "error")) {
        running = false;
        send("task_complete", { tool: name, outcome: state === "success" ? "ok" : "error" });
        // The funnel's "got a result" step: only a finished clean counts.
        if (state === "success") send("result", { tool: name, outcome: "ok" });
        if (state === "error") {
          const reason =
            el?.querySelector<HTMLElement>("[data-error-kind]")?.getAttribute("data-error-kind") ?? "unknown";
          send("task_error", { tool: name, reason });
        }
      }
      last = state;
    };

    const observer = new MutationObserver(onState);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-state"] });

    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest("a[download], [data-shipsite-export]") : null;
      if (target) {
        const el = tool();
        send("export", { tool: el?.getAttribute("data-tool") ?? "tool", format: "mp4" });
      }
    };
    document.addEventListener("click", onClick, { capture: true });

    return () => {
      observer.disconnect();
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  return null;
}
