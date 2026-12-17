import type { ReactNode } from "react";

/** Render a body string: split into paragraphs, and [label](href) links become
 * anchors. Nothing else is interpreted — copy stays as approved. */
export function richParagraphs(body: string): ReactNode[] {
  return body.split(/\n\n+/).map((para, i) => (
    <p key={i}>{inline(para)}</p>
  ));
}

/** Inline form: paragraphs of approved copy with [label](href) links. */
export function renderRich(text: string): ReactNode[] {
  return inline(text);
}

export function inline(text: string): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (m) {
      const external = /^https?:\/\//.test(m[2]);
      return (
        <a key={i} href={m[2]} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {m[1]}
        </a>
      );
    }
    // **Bold lead labels** give a long line a scannable anchor; the rest is plain copy.
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    if (boldParts.length > 1) {
      return (
        <span key={i}>
          {boldParts.map((b, j) =>
            /^\*\*[^*]+\*\*$/.test(b) ? <strong key={j}>{b.slice(2, -2)}</strong> : b,
          )}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}
