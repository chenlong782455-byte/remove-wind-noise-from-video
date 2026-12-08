"use client";

import { useEffect } from "react";
import config from "@/lib/site-config.json";

type Tags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};

type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: Clarity;
  }
}

const siteConfig = config as { analyticsTags?: Tags };
let initialized = false;

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || initialized) return;
    const tags: Tags | undefined = siteConfig.analyticsTags;
    if (!tags) return;
    initialized = true;

    function load(src: string, attributes: Record<string, string> = {}) {
      const script = document.createElement("script");
      script.async = true;
      script.src = src;
      for (const [key, value] of Object.entries(attributes)) script.setAttribute(key, value);
      document.head.appendChild(script);
    }

    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer!.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }
    if (tags.clarity) {
      window.clarity = window.clarity || function () {
        (window.clarity!.q ||= []).push(arguments);
      };
      load(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }
    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }
    if (tags.cloudflare) {
      load("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }
    if (tags.plausible?.src && tags.plausible.domain) {
      load(tags.plausible.src, { "data-domain": tags.plausible.domain });
    }
  }, []);
  return null;
}
