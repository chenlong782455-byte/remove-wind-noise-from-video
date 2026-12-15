import type { PaywallOffer } from "../components/Paywall";

// The pricing contract's (monetization/1.3, .shipsite/plan/pricing.md) entry
// offer, read by the paywall cards as entry.paywall.cards.offer. Pro, one
// dollar for the first month for new customers, then seven a month; the pro
// tier's limits are 10 minutes and 500 MB against the free tier's 3 minutes
// and 100 MB.
export type PricingEntry = {
  paywall: {
    cards: {
      offer: PaywallOffer;
    };
  };
};

export const entry: PricingEntry = {
  paywall: {
    cards: {
      offer: {
        id: "pro-intro",
        tierId: "pro",
        button: "Get Pro — $1 for your first month",
        terms: "then $7/month",
        href: "/api/pay/checkout?plan=pro&offer=pro-intro",
      },
    },
  },
};
