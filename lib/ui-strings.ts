// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipMain: "Skip to the tool",
  openMenu: "Menu",
  closeMenu: "Close",
  navigationMenu: "Main",
  chooseVideo: "Clean a video",
  // tool: input
  dropTitle: "Drop your video here",
  chooseFile: "Choose file",
  formats: "MP4, MOV or WebM",
  changeVideo: "Choose another video",
  chooseFirst: "Choose a video to clean",
  removeWind: "Remove the wind",
  cleanPreview: "Clean the first 3 minutes (free)",
  retry: "Try again",
  cancel: "Cancel",
  // tool: strength
  strength: "Strength",
  strengthValues: "1 — light|2 — moderate|3 — safe for speech|4 — strong|5 — heavy",
  strengthHint: "Start gentle; raise it only if gusts still rumble under the voice.",
  strengthInvalid: "Strength is between 1 and 5. Set it from 1 (light) to 5 (heavy).",
  exportVideo: "Export full video",
  hearAgain: "Listen to this spot again",
  faqTitle: "Questions about cleaning wind noise",
  closingTitle: "Ready to hear your video without the wind?",
  // tool: progress
  reading: "Reading audio…",
  cleaning: "Cleaning the wind…",
  packing: "Writing the cleaned video…",
  working: "Working",
  secondsLeft: "s left",
  keepTabOpen: "Keep this tab open; the file stays on your device.",
  // tool: privacy line
  privacyLine: "Processing happens on this device — the file never uploads.",
  // tool: paid ask line (the paid ask opens the pricing page's checkout, never
  // the refund policy; the refund and cancel terms sit beside the offer on the
  // pricing page itself)
  trustCheckout: "Exports happen on this device — nothing uploads. Paid plans add longer files: see ",
  trustPricingLink: "pricing",
  trustPrivacyLead: " and the ",
  trustPrivacyLink: "privacy notice",
  trustEnd: ".",
  // tool: monitor
  monitor: "Monitor",
  monitorTagOriginal: "Original",
  monitorTagCleaned: "Cleaned",
  compare: "Which track you hear",
  samePosition: "Waveform with the playhead at the playing position",
  positionLabel: "Position",
  play: "Play",
  pause: "Pause",
  // tool: result
  doneNote: "Cleaned — the wind is reduced, the voice stays at the same loudness.",
  previewReady: "Preview ready — the first 3 minutes are cleaned.",
  windMayRemain: "Some gust noise can remain under heavy wind; raise the strength and listen again if it does.",
  clippingWarn: "The original audio is already clipping (loud parts hit full scale). Cleaning can reduce rumble but cannot repair distortion already in the recording.",
  previewHint: "Files over 3 minutes: the free plan cleans and exports the first 3 minutes so you can hear the result before you decide.",
  download: "Export full video",
  freeExportNote: "Free: first 3 minutes, watermark-free; paid adds longer files and batch.",
  loadExample: "Try a sample clip",
  exampleCta: "Try a sample clip",
  exampleLoading: "Loading sample…",
  exampleCredit: "Sample clip: “Trees in the wind” by דוד שי, Wikimedia Commons, CC BY-SA 4.0.",
  payLimitTitle: "This video is longer than the free 3 minutes.",
  payLimitFreeLabel: "Free",
  payLimitPaidLabel: "Pro",
  payLimitWorkaround: "Or trim your clip to 3 minutes and clean it free.",
  listenAgain: "Listen to this spot again",
  playbackUnsupported: "This browser could not play the result here. The export still contains the full cleaned video.",
  // tool: errors
  unsupported: "That format is not supported. Export an MP4, MOV or WebM from your editor — an MP4 with H.264 video and AAC audio is the most reliable — then choose the file again.",
  noAudio: "This file has no audio track to clean. Pick a video with sound.",
  corrupt: "This file could not be read. It may be damaged or use a codec this tool can't decode. The tool reads MP4, MOV or WebM — an MP4 with H.264 video and AAC audio is the most reliable.",
  pickAnother: "Choose a different file",
  corruptNext: "Trying this same file again will fail the same way. Pick a different file above, or convert this clip to MP4 (H.264 video, AAC audio) with your camera app or editor and choose the new copy here. “Try a sample clip” below shows the tool working meanwhile.",
  tooLongFree: "This file is longer than the free plan's 3-minute limit. Trim it, or export the first 3 minutes by cleaning the preview.",
  tooLongPaid: "This file is longer than your plan allows. Trim it, or get Pro — $1 for your first month, then $7/month — to clean longer files.",
  tooLarge: "This file is over {size}. Trim it or pick a smaller file.",
  retryFailed: "The cleanup did not finish. Your file was not changed — try again.",
  // tool: paywall lines
  longClipNotice: "Get Pro — $1 for your first month, then $7/month — to clean files up to 10 minutes and 500 MB, with no 3-minute cut.",
  notNow: "Not now",
  // contact form
  contactSend: "Send the message",
  contactSending: "Sending…",
  contactStored: "Your message is stored. We reply to the address you gave, usually within two days.",
  contactFailed: "The message did not go through. Please try again in a moment.",
  contactRateLimited: "You have sent several messages just now. Please wait a little and try again.",
  contactEmailLabel: "Your email (for the reply)",
  contactEmailPlaceholder: "you@example.com",
  contactSubjectLabel: "Subject",
  contactSubjectPlaceholder: "What is it about?",
  contactMessageLabel: "Your message",
  contactMessagePlaceholder: "Tell us what happened: which file, which browser, what you saw.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word. A key left out shows the
 * primary text. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
