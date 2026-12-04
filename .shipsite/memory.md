# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-03 · Maker chose build: The production typecheck must pass. In components/native/AboutPage.tsx, PrivacyPage.tsx, RefundPage.tsx, and TermsPage.tsx, the first two import paths each end — why: The version never deployed because next build failed typecheck after compiling. The only errors are TS5097 on explicit `.tsx` imports in four legal/about page components (lines 1 and 2 of each). That is a code defect a fresh engineer turn c (from run_d30a06e2-154)

## Open issues
_(none yet)_

## Lessons
- 2026-12-03 · Native page components must import sibling modules without a .tsx (or .ts) extension. Next typecheck rejects extensioned imports unless allowImportingTsExtensions is on, and that flag must stay off. — why: Build run ver_d30a06e2-154 failed only on TS5097 in AboutPage, PrivacyPage, RefundPage, and TermsPage lines 1–2. (from run_d30a06e2-154)
- 2026-12-03 · 手机首屏把可用的选片键放在格式说明之前。 — why: 390×844 首绘中导语与重复拖放提示把入口推到 515px；半屏界线是 422px。 (from run_62ca2cd6-737-design)
