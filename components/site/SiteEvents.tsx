"use client";

import { useEffect } from "react";
import { sendSiteEvent, newAttempt } from "../../lib/site-events";

/** The site's measurement kit: reports the task events a visitor's run
 * produces to the site's own Worker (POST /api/_site/events, D1 table
 * shipsite_events). Nothing here tracks the visitor across sites and nothing
 * is sent to a third party:
 * - task_start  — when the tool's state turns working;
 * - task_complete — when the state turns success or error (once per attempt);
 * - task_error  — on error, with the reason code the tool showed;
 * - export      — on press of a[download] / [data-shipsite-export].
 * Each event carries the visitor's sid and the attempt's attempt_id (see
 * lib/site-events.ts) so the conversion funnel can attribute the steps.
 * The tool component itself never sends these three: this observer reads the
 * tool's data-state so the numbers stay honest even when the tool is used
 * from any page that renders it. */
export function SiteEvents() {
  useEffect(() => {
    const tool = () => document.querySelector<HTMLElement>("[data-tool]");
    let last = tool()?.getAttribute("data-state") ?? null;
    let attempt = "";
    let lastAttempt = "";

    const onState = () => {
      const el = tool();
      const state = el?.getAttribute("data-state") ?? null;
      if (state === last) return;
      const name = el?.getAttribute("data-tool") ?? "tool";
      if (state === "working" && !attempt) {
        attempt = newAttempt();
        sendSiteEvent("task_start", { tool: name }, attempt);
      } else if (attempt && (state === "success" || state === "error")) {
        sendSiteEvent("task_complete", { tool: name, outcome: state === "success" ? "ok" : "error" }, attempt);
        if (state === "error") {
          const reason =
            el?.querySelector<HTMLElement>("[data-error-kind]")?.getAttribute("data-error-kind") ?? "unknown";
          sendSiteEvent("task_error", { tool: name, reason }, attempt);
        }
        lastAttempt = attempt;
        attempt = "";
      }
      last = state;
    };

    const observer = new MutationObserver(onState);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-state"] });

    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest("a[download], [data-shipsite-export]") : null;
      if (target) {
        const el = tool();
        sendSiteEvent("export", { tool: el?.getAttribute("data-tool") ?? "tool", format: "mp4" }, attempt || lastAttempt);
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
