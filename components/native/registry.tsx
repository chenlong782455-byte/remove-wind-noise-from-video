import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { AboutPage } from "./AboutPage";
import { IphoneGuidePage } from "./IphoneGuidePage";
import { HowToRemoveWindNoisePage } from "./HowToRemoveWindNoisePage";
import { GoproGuidePage } from "./GoproGuidePage";
import { DroneGuidePage } from "./DroneGuidePage";
import { VlogLandingPage } from "./VlogLandingPage";
import { HowLocalVideoCleanupWorksPage } from "./HowLocalVideoCleanupWorksPage";
import { ContactPage } from "./ContactPage";
import { CookiesPage } from "./CookiesPage";
import { PricingPage } from "./PricingPage";
import { PrivacyPage } from "./PrivacyPage";
import { RefundPage } from "./RefundPage";
import { TermsPage } from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/remove-wind-noise-from-video-iphone/": IphoneGuidePage,
  "/remove-wind-noise-from-gopro-video/": GoproGuidePage,
  "/remove-wind-noise-from-drone-video/": DroneGuidePage,
  "/remove-wind-noise-from-vlog-video/": VlogLandingPage,
  "/how-local-video-cleanup-works/": HowLocalVideoCleanupWorksPage,
  "/how-to-remove-wind-noise-from-video/": HowToRemoveWindNoisePage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
};

