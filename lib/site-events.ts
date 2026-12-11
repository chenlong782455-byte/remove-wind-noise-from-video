"use client";

/** The site's client-side measurement helper. Every funnel event the site
 * records (POST /api/_site/events → D1 shipsite_events) goes through here, so
 * each row carries the visitor's session id (sid) and the events of one tool
 * run share an attempt_id — the conversion funnel (visit → tool_start →
 * result → …) is read per session, so a row without a sid cannot be
 * attributed to a step and the step counts as unmeasured. Nothing here
 * tracks the visitor across sites; the sid lives only in sessionStorage. */

const SID_KEY = "shipsite_sid";
const SID_TS_KEY = "shipsite_sid_ts";
const IDLE_MS = 30 * 60 * 1000;

function session(): string {
  try {
    const now = Date.now();
    let sid = sessionStorage.getItem(SID_KEY) ?? "";
    const ts = Number(sessionStorage.getItem(SID_TS_KEY) ?? "0");
    if (!sid || !ts || now - ts > IDLE_MS) {
      sid = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      sessionStorage.setItem(SID_KEY, sid);
    }
    sessionStorage.setItem(SID_TS_KEY, String(now));
    return sid;
  } catch {
    return "";
  }
}

/** One attempt id per tool run: task_start, task_complete, task_error and the
 * export of the same attempt share it. */
export function newAttempt(): string {
  try {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  } catch {
    return `a${Date.now().toString(36)}`;
  }
}

export function sendSiteEvent(
  name: string,
  props: Record<string, unknown> = {},
  attemptId = "",
): void {
  try {
    const body = JSON.stringify({
      name,
      path: location.pathname,
      props,
      sid: session(),
      ...(attemptId ? { attempt_id: attemptId } : {}),
    });
    navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
  } catch {
    /* measurement must never break the page */
  }
}
