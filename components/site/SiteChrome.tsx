"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig, Route } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteEvents } from "./SiteEvents";

/** The site's chrome: one dark bar with the brand mark, its nav links grouped
 * close together and the main action at the far right; one menu drawer on a
 * phone. The footer carries every inner page in columns. */

export function SiteHeader({ config, route, currentPath }: { config: SiteConfig; route?: Route; currentPath?: string }) {
  const u = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const here = currentPath || pathname || route?.path || "/";
  useEffect(() => {
    const navEntry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const entrance = navEntry?.type !== "reload" && (!document.referrer || new URL(document.referrer).origin !== location.origin);
    navigator.sendBeacon("/api/_site/events", new Blob([JSON.stringify({ name: "page_view", path: here, props: { entrance } })], { type: "application/json" }));
  }, [here]);
  const nav = config.nav;
  return (
    <header className="site-header">
      <SiteEvents />
      <a className="skip-link" href="#main-content">{u.skipMain}</a>
      <div className="wrap header-bar">
        <a className="brand" href="/" aria-current={here === "/" ? "page" : undefined}>
          {config.brandLogo ? (
            <img src={config.brandLogo} className="brand-logo" alt="" width={32} height={32} />
          ) : (
            <svg viewBox="0 0 64 64" aria-hidden="true" className="brand-mark">
              <rect x="10" y="10" width="44" height="44" rx="10" fill="#1a231c" />
              <path d="M20 38c6-14 12-14 16-8s8 4 8-6" fill="none" stroke="#e9b44c" strokeWidth="5" strokeLinecap="round" />
              <path d="M18 28c4-6 8-6 10-2" fill="none" stroke="#8a948b" strokeWidth="5" strokeLinecap="round" />
            </svg>
          )}
          <span className="brand-full">Remove Wind Noise From Video</span>
          <span className="brand-short">Remove Wind Noise</span>
        </a>
        <button type="button" className="menu-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((v) => !v)}>
          {open ? u.closeMenu : u.openMenu}
        </button>
        <nav id="site-nav" className={open ? "nav-group open" : "nav-group"} aria-label={u.navigationMenu}>
          {nav.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === here ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          {here !== "/" ? <a className="header-action nav-mobile-action" href="/#wind-tool">{u.chooseVideo}</a> : null}
        </nav>
        {here !== "/" ? <a className="header-action" href="/#wind-tool">{u.chooseVideo}</a> : null}
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer">
      <div className="wrap foot-grid">
        <div className="foot-brand">
          <p className="foot-name">Remove Wind Noise From Video</p>
          <p className="foot-note">{config.footerNote}</p>
        </div>
        {groups.map((group) => (
          <nav key={group.title} aria-label={group.title} className="foot-col">
            <p className="foot-title">{group.title}</p>
            {group.links.map((link) => (
              <a key={link.href} href={link.href}>{link.label}</a>
            ))}
          </nav>
        ))}
      </div>
    </footer>
  );
}
