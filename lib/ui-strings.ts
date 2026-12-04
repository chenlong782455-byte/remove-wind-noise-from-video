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
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
export type UiStrings = { [key: string]: string };
const translations: Record<string, Partial<UiStrings>> = {};
const primary = {
 replyEmail:"Reply email", contactMessage:"Message", sendMessage:"Send message", sendingMessage:"Sending…", sentMessage:"Your message was saved.", failedMessage:"Could not save your message. Please try again.",
 skipMain:"Skip to the cleanup", navigationMenu:"Menu", accountLogin:"Sign in", toolName:"Wind noise cleanup",
 dropVideo:"Drop a video, or choose a file", chooseVideo:"Choose video", changeVideo:"Change video",
 removeWind:"Remove wind noise", chooseFirst:"Choose a video first",
 reading:"Reading the file", filtering:"Filtering wind", packing:"Packing the video",
 cancel:"Cancel", retry:"Retry this clip",
 original:"Original", cleaned:"Cleaned", playPreview:"Play preview", pausePreview:"Pause preview",
 exportVideo:"Export cleaned video", strength:"Wind reduction", strengthHint:"Gentle is the default. Raise it only if wind still covers the voice.",
 clipped:"This recording looks clipped. Cleanup cannot restore peaks that were already cut.",
 noAudio:"This video has no audio track.", unsupported:"This video’s codec is not supported in this browser.",
 damaged:"This file could not be read as a complete video. Choose the original file again.",
 tooLong:"This clip is longer than the free minute. A paid plan is not connected yet; trim the clip and try again.",
 failed:"Cleanup stopped before a video was ready. You can retry this clip.",
 privacyLine:"The file stays on this device. Nothing is uploaded.",
 recommended:"Recommended", comingSoon:"Coming soon", startFree:"Try a short clip", choosePlan:"Choose {plan}",
 billingPeriod:"Billing period", monthly:"Monthly", yearlySave:"Yearly, save 17%", checkedOn:"Checked",
 refundPolicy:"Refund policy", contactUs:"Contact", siteCredit:"Made with ShipSite",
 cleanVideo:"Clean video", chooseHint:"Drop a short video, or choose one from this device.", formatHint:"MP4, MOV, or WebM, up to 90 seconds.", replaceVideo:"Replace video", longClip:"This clip is longer than 90 seconds. Trim it, then try again.", codec:"This browser cannot play that video. Try MP4.", downloadVideo:"Download cleaned video", options:"Options", pause:"Pause", play:"Play", seek:"Seek", cancelled:"Cleanup cancelled."
};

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
