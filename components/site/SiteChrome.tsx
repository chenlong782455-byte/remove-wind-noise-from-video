'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SiteConfig, Route } from '../../lib/site-config';
import { uiStringsFor } from '../../lib/ui-strings';

export function SiteHeader({ config, route, currentPath }: { config: SiteConfig; route?: Route; currentPath?: string }) {
  const u = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const here = currentPath || pathname || route?.path || '/';
  useEffect(() => {
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const entrance = navEntry?.type !== 'reload' && (!document.referrer || new URL(document.referrer).origin !== location.origin);
    navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({name:'page_view',path:here,props:{entrance}})],{type:'application/json'}));
  }, [here]);
  const nav = config.nav;
  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content">{u.skipMain}</a>
      <div className="wrap header-bar">
        <a className="brand" href="/">
          {config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : null}
          <span className="brand-full">{config.brandName}</span>
          <span className="brand-short">Remove wind</span>
        </a>
        <button type="button" className="menu-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((value) => !value)}>
          {open ? u.closeMenu : u.openMenu}
        </button>
        <nav id="site-nav" className={open ? 'nav-group open' : 'nav-group'} aria-label={u.navigationMenu}>
          {nav.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === here ? 'page' : undefined}>{item.label}</a>
          ))}
        </nav>
        {here !== "/" ? <a className="header-action" href="/#tool">{u.chooseVideo}</a> : null}
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer">
      <div className="wrap foot-grid">
        <p className="foot-note">{config.footerNote}</p>
        {groups.map((group) => (
          <nav key={group.title} aria-label={group.title}>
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
