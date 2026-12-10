"use client";

// The owner's analytics tags, read from lib/site-config.json's analyticsTags.
// Shipsite keeps that object current from the owner's settings, so this code
// never writes an id: it loads whatever the config holds, and each vendor's
// tag only when its key is there. Rendered on the production build only
// (NEXT_PUBLIC_BUILD_ENV=production); a preview never loads analytics.
//
// Every vendor's bootstrap is ordinary code here, not script text: the
// enforced CSP hashes inline scripts by their exact bytes, and a document
// script would neither match nor run. The only addresses this file names are
// the five vendor hosts the production CSP allowlists.

import { useEffect } from "react";
import { isPreviewDeployment, siteConfig } from "../../lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  gtm?: string;
  plausible?: { src?: string; domain?: string };
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

function appendScript(src: string, attrs: Record<string, string> = {}) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  document.head.appendChild(script);
}

export function AnalyticsTags() {
  useEffect(() => {
    // Preview and dev builds stay analytics-free; only the production
    // compile carries NEXT_PUBLIC_BUILD_ENV=production.
    if (isPreviewDeployment()) return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags | null }).analyticsTags;
    if (!tags) return;

    // Google Analytics 4: the gtag bootstrap, then the loader.
    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity: the recording bootstrap, then its tag.
    if (tags.clarity) {
      window.clarity =
        window.clarity ||
        function clarity(...args: unknown[]) {
          const c = window.clarity as { q?: unknown[] };
          c.q = c.q || [];
          c.q.push(args);
        };
      appendScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager: the container's gtm.start event, then the loader.
    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics: the beacon with its token attribute.
    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible: the script address and domain come from the config.
    const plausible = tags.plausible;
    if (plausible?.src) {
      appendScript(plausible.src, plausible.domain ? { "data-domain": plausible.domain } : {});
    }
  }, []);

  // Nothing renders: the tags are appended to document.head in the effect.
  return null;
}
