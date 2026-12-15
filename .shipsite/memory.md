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
- 2026-12-13 · Home page carries a visible "Last updated" <time> marker derived from lib/site-config.json routes["/"].lastModified, and the same date as dateModified in home.json's SoftwareApplication schema node — keep both one date w — why: Post-launch re-check of ver_41fe2706-ea8: route-2:description ran past SERP display length and the home page promised show_last_updated but rendered no time/dateModified marker; fixed in commit b60daf1. (from run_1147a3c0-117)
- 2026-12-13 · Funnel tracking: the tool reports used_tool via sendBeacon /api/_site/events once per segment when a cleanup check completes (same channel as tool_job and export); worker.mjs storeEvent persists to the D1 shipsite_events — why: Owner request orq_r70oq9bdui (conversion review step 1): the site recorded page views and jobs but never "used the tool" or "export", so the funnel had no measurement truth; verified locally with a Playwright sendBeacon and D1 rows in run's turn 3. (from run_5674d834-26a)
- 2026-12-12 · Entry-offer-first decision (conversion review, experiment dated 2026-12-12): every paid control must lead with the contract's entry offer — Pro, one dollar for the first month, then seven a month, checkout link carrying  — why: Conversion review step 4 found paid controls led with another plan's price; the Paywall starter's documented example used Studio's intro values and was corrected to the Pro entry offer. (from run_3bfe84cb-f91)
- 2026-12-08 · The site's mailbox is set up on windnoiseclip.com: Cloudflare Email Routing is enabled (Cloudflare MX, SPF and DKIM records), and hello@windnoiseclip.com forwards to chenlong782455@gmail.com (owner's destination address, — why: The contact page (P14) needs a genuinely reachable hello@ address; this repair set the forwarding up on the owner's zone so mail to it arrives at the owner's Gmail. (from run_37c5685f-d4a)
- 2026-12-04 · Maker chose build: Make the production build check pass end to end. (1) Typecheck to zero: every TS5097 is gone — no import specifier anywhere in the repo ends in .ts or .tsx, wit — why: The layer is code, not plan or design. The gate excerpt shows the version died at TypeScript with 12 TS5097 errors on extensioned imports in 4 native page components — a mechanical defect. The engineer's own blocked report proves the tool i (from run_e83d7830-1d3)
- 2026-12-04 · The frozen short-clip acceptance fixture in .shipsite/plan/tool-specs.json must be a real, playable ~2s MP4 (H.264 + AAC). Its frozen bytes were a 12-byte truncated ftyp box (AAAAGGZ0eXBpc29t) with no tracks, so the succ — why: Engineer decoded the fixture and proved corruption; a real 52s recording cleans in ~1.7s and downloads correctly, so the tool works and only the fixture bytes were wrong. (from run_e83d7830-1d3)

## Open issues
_(none yet)_

## Lessons
- 2026-12-14 · worker.mjs static path: publicHostRedirect (production-only alias→canonical host redirect for static public pages) is applied after custom-route/ASSETS handling and after the /api/ short-circuit; retainedStyle(request, r — why: Maintenance run added these two helpers to the existing static path (commit 4dfc89d, build check passed); synthetic tests covered preview, unrelated hosts, missing assets and CSS recovery, and the transport/preview/security-header behavior stayed green. (from run_1dfee34d-818)
- 2026-12-11 · run_command/quick_check can answer cloudflare_not_connected for every command (even `echo ok`) while run_build_check on the same tree still passes; verify via run_build_check's own browser probes plus web_fetch of the li — why: Seen across turns 1–4 of run strat-2026-12-11-5857c873: three commands failed with the gate, then the full run_build_check passed and its commit was judged normally. (from run_58ba4e96-18b)
- 2026-12-11 · home.json heroText is frozen approved copy; the tool first-screen char budget (findings on 441 chars) is met by HomePage.lede() rendering only its first sentence and by trustCheckout/longClipNotice rendering only after a — why: Turn-2 quick_check refused home.json for copy cuts; restoring the verbatim text still passes the first-screen checks because lede() shows one sentence. (from run_92d42e4f-de9)
- 2026-12-10 · check_design 的 visual_recipe.css 括号必须严格配平：结尾 @media(prefers-reduced-motion) 块多写一个 } 会让整份 recipe 被静默拒收（只在 advice 里出现，passes 仍 true）。 — why: 连续 4 轮「unbalanced braces」拒收，真因是末尾多一个闭合括号，删掉后通过。 (from run_53885a8d-f28-design)
- 2026-12-10 · 工具的 A/B/Original/Cleaned 按钮行必须 flex-wrap + 子元素 min-width:0，手机上主动作要留在首屏（可在 ≤899px 用 sticky bottom 或紧凑行）。 — why: 首屏渲染实测 Cleaned 被 80px 容器裁切、手机 Play 落在 980px 超出 844 首屏，均判 blocking。 (from run_53885a8d-f28-design)
- 2026-12-10 · 风噪站（及同类深色工具站）：控件边线 --edge 必须对 --surface 达到 3:1（用 #6d7f72 系），#3a463c 只有 ~1.5:1 会被渲染测量判 controls:contrast 阻断。 — why: render_draft 实测 drop zone/Choose file/Play 边线 1.4-1.6:1 判 blocking；#6d7f72 对 #1a231c 约 3.9:1 通过。 (from run_53885a8d-f28-design)
- 2026-12-08 · The runner has no ffmpeg on PATH: for MP4 test fixtures use `npm install --no-save ffmpeg-static`, then `$(node -e "process.stdout.write(require('ffmpeg-static'))")` as the binary, writing fixtures under .cache/fixtures  — why: A long clip over the free 60-second limit is needed to reach the preview/paywall state on /; without ffmpeg the fixture can't be made. (from run_0919ae17-d80)
- 2026-12-08 · In worker.mjs, keep exports to functions and the default handler: a plain const export (e.g. a host-name constant) makes the Workers runtime fail at startup with "Incorrect type for map entry … not of type 'function or E — why: Run 1 of the workers.dev→windnoiseclip.com redirect repair exported the two redirect constants and the build check died on MiniflareCoreError ERR_RUNTIME_FAILURE before the tool smoke could run; making them module-local fixed it on run 2. (from run_0d44812d-4e4)
- 2026-12-04 · For the free-first launch, remove unused checkout components as well as the pricing buy actions; keep the Worker’s paused-sales contract. — why: The entry-point check found checkout markup in an unimported paywall even though no exported page rendered it. (from run_fbb25d2b-9c9)
- 2026-12-04 · Fixing TS5097 from a check excerpt's named files is not enough: enumerate every error in the full list, grep the whole tree for import paths ending in .ts/.tsx, and run the typecheck to zero before finishing. — why: The first repair fixed only the 4 excerpted files; the gate failed again on 12 errors in 4 files, two of them (ContactPage, PricingPage) never named in the first brief. (from run_e83d7830-1d3)
- 2026-12-04 · 验收用的选片必须有可解码的画面和音轨；无文件、无音轨和文件损坏要分别测试，不能把坏片当成功。 — why: 原两秒成功样本只有 12 字节的 MP4 文件头，而名为无音轨的样本实际上没有选片。 (from run_e83d7830-1d3)
- 2026-12-03 · Native page components must import sibling modules without a .tsx (or .ts) extension. Next typecheck rejects extensioned imports unless allowImportingTsExtensions is on, and that flag must stay off. — why: Build run ver_d30a06e2-154 failed only on TS5097 in AboutPage, PrivacyPage, RefundPage, and TermsPage lines 1–2. (from run_d30a06e2-154)
- 2026-12-03 · 手机首屏把可用的选片键放在格式说明之前。 — why: 390×844 首绘中导语与重复拖放提示把入口推到 515px；半屏界线是 422px。 (from run_62ca2cd6-737-design)
