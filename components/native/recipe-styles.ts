// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>;
// the platform ships no stylesheet of its own, so the site's look is this
// recipe and the styles its engineer writes. Rules that fetch, execute or
// cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#0c2c4a;--surface:#14375c;--text:#f3f6f8;--accent:#e8a317;--ink:#1c1408;--secondary:#8eb4d4;--heading-font:Outfit, sans-serif;--font:Figtree, sans-serif;}html,body{background:var(--background);color:var(--text);font-family:var(--font);font-size:18px;line-height:1.55;}h1,h2,h3{font-family:var(--heading-font);font-weight:650;text-wrap:balance;}p,li{text-wrap:pretty;max-width:72ch;}a:focus-visible,button:focus-visible{outline:3px solid var(--accent);outline-offset:3px;}button{min-height:48px;}@media (max-width:700px){body{font-size:17px;}}";
