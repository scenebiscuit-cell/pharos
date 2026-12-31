# Knowledge base, content gaps, linked incidents, six UI fixes: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an in-app knowledge base, content gaps with article drafting, linked incidents, and six UI fixes to Pharos Support Desk.

**Architecture:** Everything a visitor creates is stored in the existing localStorage store (`shared/desk-store.js`). A new `shared/kb.js`, inlined into both pages by `build_demo.py`, holds the helpers both pages need. The built-in search index is untouched and stays the only one triage uses; a second `searchAll` adds published visitor-written articles for chat, portal and the Knowledge base tab.

**Tech Stack:** Vanilla HTML/CSS/JS in two templates, Python stdlib build script, Node + Playwright tests.

**Spec:** `specs/2026-12-27-kb-and-incidents-design.md`

## Global Constraints

- Edit only `demo/template.html`, `portal/template.html`, `shared/*.js`, `build_demo.py`, `tests/`, docs. Run `python build_demo.py` after template changes; never hand-edit `index.html`, `demo/index.html`, `portal/index.html`, `worker/worker.js`.
- No changes under `worker/`, `.github/workflows/`, `support_ops/`, `macros/`, `data/`. After the build, `git status` must show no change to `worker/worker.js`.
- Pages stay self-contained: inline CSS/JS, no new fonts or network requests.
- Follow DESIGN.md: lapis for actions, gold only in masthead/highlights, workspace panes, `[hidden]{display:none!important}`, 40px tap targets on touch/narrow, no sideways scroll at 390px, light and dark, keyboard access, reduced motion.
- The portal never shows drafts, content gaps, incident titles, internal notes, triage data or other customers' requests.
- Must stay green: `node tests/parity.js` (0 mismatches), `node tests/worker_voice.mjs`, `node tests/worker_email.mjs`, `node tests/e2e_desk.js`, `node tests/e2e_inbox.js`, `node tests/e2e_features.js`, `python triage.py --eval` (100%/100%).
- No push to `main`; open a pull request from `kb-and-incidents`.

## Review Focus

1. **HTML in visitor text** (article title/body, gap question, incident title): must render as text everywhere, on both pages. Test in Task 1 (`kbMd`) and Task 3 (publish an article whose body contains `<img src=x onerror=...>`; no page error, no `img` element created).
2. **Old saved data** without the new keys: page loads and works. Test in Task 1 (store loaded from a v1 blob lacking `articles`, `gaps`, `kbStats`, `incidents`).
3. **Link to an article that no longer exists** (`portal/#article/<deleted>` from an old reply): portal shows "This article isn't available" with a link to all articles. Test in Task 2.
4. **Reset the queue with an incident in it**: incidents of that queue are removed with the ticket state; no stale chips or banners. Test in Task 4.
5. **Second tab writes while the article editor or a reply is open**: the storage event must not wipe unsaved text. Test in Task 3 (editor) by writing to localStorage from the portal tab while the editor has text.

---

### Task 1: Store, shared helpers, build data

**Files:**
- Modify: `shared/desk-store.js`, `build_demo.py`, `demo/template.html` and `portal/template.html` (marker only)
- Create: `shared/kb.js`, `tests/kb_shared.js`

**Interfaces (produces):**
- Store `blank()` gains `articles: [], kbSeq: 0, gaps: [], kbStats: {}, incidents: [], incSeq: 0`.
- `shared/kb.js`, inlined at `/*__KB_SHARED__*/` directly after `/*__DESK_STORE__*/` in both templates:
  - `kbEsc(s) -> string`
  - `kbMd(text) -> string` safe HTML: paragraphs, `-`/`*` and numbered lists, pipe tables, `**bold**`, `` `code` ``; everything escaped first.
  - `kbSlug(title) -> string` lowercase, non-alphanumerics to `-`, trimmed, max 50 chars.
  - `kbChunks(article) -> [{slug, title, heading, text, intro:"", custom:true}]` same split rule as `support_ops/kb.py`: text before the first `## ` becomes an "Overview" chunk, each `## ` starts a section, empty sections dropped.
  - `kbIndex(chunks, tokenize) -> (q, k=3) => [{c, chunk, score, coverage}]` BM25 with K1=1.4, B=0.75, tokens from `title heading heading intro text` (same formula as the pages' `search`).
  - `kbPublished() -> article[]`, `kbArticle(slugOrId) -> article|undefined`
  - `kbBump(slug, field)` where field is one of `views|shared|solved|helpful|unhelpful`
  - `kbStat(slug) -> {views, shared, solved, helpful, unhelpful}` (zeros when absent)
  - `kbGap(q, source)` normalizes (lowercase, trim, collapse spaces), ignores empty, stores `q` cut to 200 chars; same `norm` increments `count` and sets `last_at`; cap 50 (drop oldest dismissed first, then oldest).
  - `kbOpenGaps() -> gap[]` not dismissed and no published article, most-asked first.
- Build data: `D.kb.articles = [{slug, title, category}]` in demo and portal data, from `support_ops.kb.load_articles()`.

- [ ] **Step 1:** Write `tests/kb_shared.js` (plain Node, no browser): loads `shared/desk-store.js` + `shared/kb.js` with a fake `localStorage`. Asserts: `kbSlug("Reconnecting Slack!") === "reconnecting-slack"`; `kbChunks` on `"Intro line\n\n## Fix\nDo this\n\n## Empty\n"` gives headings `["Overview","Fix"]`; `kbMd("<script>x</script> **b**")` contains `&lt;script&gt;` and `<strong>b</strong>` and no `<script`; `kbGap` twice with `" Do you sell  Gift cards? "` and `"do you sell gift cards?"` gives one gap with `count === 2`; 60 distinct gaps leave 50; `kbBump("a","solved")` twice gives `kbStat("a").solved === 2`; a store seeded with `{"v":1,"seq":103,"requests":[],"state":{}}` loads with `articles` an empty array and `seq === 103`.
- [ ] **Step 2:** Run `node tests/kb_shared.js`; expect failure (file missing).
- [ ] **Step 3:** Implement the store keys, `shared/kb.js`, the build changes and the two markers.
- [ ] **Step 4:** `python build_demo.py && node tests/kb_shared.js && node tests/parity.js`; expect all pass, 0 mismatches, `git status --short worker/` empty.
- [ ] **Step 5:** Commit.

### Task 2: Knowledge base tab and portal articles

**Files:** Modify `demo/template.html`, `portal/template.html`. Create `tests/e2e_kb.js`.

**Interfaces:**
- Consumes: Task 1.
- Produces (demo): `TABS` includes `"kb"` after `"macros"`; tab button `#tab-kb`, panel `#kb`; `openArticle(slug)` shows the tab at that article; `renderKB()`; elements `#kb-q`, `#kb-cat`, `#kb-list` (rows `[data-kb="<slug>"]`), `#kb-view`; `portalArticleUrl(slug) -> absolute URL` ending `portal/#article/<slug>`.
- Produces (portal): nav link `a[data-view="articles"]`; views `#view-articles` with `#art-list` (links `a.art[href="#article/<slug>"]`) and `#art-detail`; helpful buttons `[data-helpful="yes|no"]`.

- [ ] **Step 1:** Write the first checks in `tests/e2e_kb.js` (same header, `ok()` helper and route aborts as `tests/e2e_features.js`): desk `#kb` lists 12 `[data-kb]` rows; clicking `[data-kb="integrations"]` shows `#kb-view` containing "Slack"; a ticket sidebar article title click lands on `#kb`; `[data-share]` puts `portal/#article/` in `#cmp`; portal `#articles` has 12 `a.art`; opening one shows its sections and raises its Viewed count on the desk; a Keeper source's "Read the full article" keeps `location.pathname` on `/portal/`; `portal/#article/nope` shows "This article isn't available"; form suggestion "This answered my question" raises that article's Solved count.
- [ ] **Step 2:** Run with the server up; expect failures.
- [ ] **Step 3:** Implement per spec "Feature 1" (desk tab, sidebar/chat/trace/"Grounded in"/palette links, portal nav and views, stats).
- [ ] **Step 4:** Build; run `tests/e2e_kb.js`, `tests/e2e_desk.js` (update only the share-link expectation), `tests/e2e_features.js`, parity.
- [ ] **Step 5:** Commit.

### Task 3: Content gaps and article drafting

**Files:** Modify both templates, `tests/e2e_kb.js`.

**Interfaces:**
- Consumes: Tasks 1-2.
- Produces: `searchAll(q, k)` on both pages (built-in `search` result shape; equals `search` when nothing is published; index rebuilt when the published set changes); editor fields `#kbe-title`, `#kbe-cat`, `#kbe-body`, buttons `[data-kbe="save|publish|cancel"]`; article actions `[data-kba="edit|publish|unpublish|delete"]`; `#kb-new`; gap rows `[data-gap]` with `[data-gap-write]`, `[data-gap-dismiss]`; ticket sidebar button `[data-draft-article]`; `editArticle(id|null, prefill)`.
- Category mapping for "Draft article from this ticket": billing, refund, seats, cancellation -> Billing; account_access, security, data_privacy -> Account; integrations -> Integrations; notifications -> Notifications; workspace_setup -> Projects; bug, outage -> Troubleshooting; everything else -> Other.

- [ ] **Step 1:** Add checks: a portal question with no answer ("Do you sell gift cards?") twice shows one `[data-gap]` on the desk with "2"; Write opens the editor with that title; draft from a sample ticket prefills title = subject and a body with `## Problem` and `## Solution`, no "Hi ", no "Best,"; Save draft leaves portal `#articles` at 12; Publish makes it 13 and the request-form suggestions find it by its title words; triage of that same ticket still cites the same articles as before publishing; a body containing `<img src=x onerror="window.__x=1">` creates no `img` and `window.__x` stays undefined on both pages; a storage write from the portal tab while `#kbe-body` has text leaves the text in place; Reports "Your desk" shows a "Content gaps" KPI.
- [ ] **Step 2:** Run; expect failures.
- [ ] **Step 3:** Implement per spec "Feature 2"; switch chat, Keeper, form suggestions, sidebar Knowledge base block, KB tab search and palette to `searchAll`; leave `rulesTriage` on `search`.
- [ ] **Step 4:** Build; run e2e_kb, e2e_desk, e2e_features, parity.
- [ ] **Step 5:** Commit.

### Task 4: Linked incidents

**Files:** Modify `demo/template.html`, `tests/e2e_kb.js`.

**Interfaces:**
- Produces: sidebar block `.incident` with `[data-inc-new]`, `#inc-title` + `[data-inc-create]`, `#inc-link` (select), `[data-inc-unlink]`, `[data-inc-add="<ticket id>"]`, `[data-inc-reopen]`; queue chip `.inc-chip`; banner `.inc-banner`; composer tab `[data-mode="all"]`, buttons `[data-send-all]` and `[data-send-all][data-resolve]`; `incidentOf(t) -> incident|null`; `linkedTickets(inc) -> ticket[]`.

- [ ] **Step 1:** Add checks: on a live queue with three simulated emails, create an incident from the first (title defaults to the subject), link the second from Similar or the select; both rows show `INC-1`; "Update all linked (2)" with `Hi {first name},` sends a reply to both threads with each customer's own first name and status In progress; the third ticket is untouched; a portal-raised linked request shows the reply and "Linked to incident INC-1" but not the incident title; Send and resolve incident sets both to Resolved; Undo restores both and the incident; unlink removes the chip; on the sample queue, Reset the queue after creating an incident leaves no `.inc-chip`.
- [ ] **Step 2:** Run; expect failures.
- [ ] **Step 3:** Implement per spec "Feature 3".
- [ ] **Step 4:** Build; run all e2e and parity.
- [ ] **Step 5:** Commit.

### Task 5: Six UI changes

**Files:** Modify both templates, `tests/e2e_kb.js`, existing e2e tests where needed.

**Interfaces:**
- Produces: `body.slim` (or equivalent class on the band) when the masthead is slim; `#band-home` button restores it; ticket order header, presence, `.verdict`, timeline, composer, summary, grounded-in; `details.triage-details`; under 860px `#triage` has class `ticket-open` while a ticket is shown and the queue is hidden.

- [ ] **Step 1:** Add checks: load `/` with no hash, masthead height over 300px; click `#tab-triage`, height under 140px; click `#band-home`, over 300px again; at 1360x900 after `#triage` loads, `#cmp`'s top is less than the viewport height; `.verdict` height under 90px; `details.triage-details` exists and is closed; "Grounded in" contains "Troubleshooting" style titles, not `getting-started`; at 390px a tapped ticket hides `#queue`, `[data-backq]` shows it again; `.qviews button` height at least 40px at 390px; no element in `#triage` with font-size under 12px at 390px; portal `#suggestions` is inside `#messages`' container.
- [ ] **Step 2:** Run; expect failures.
- [ ] **Step 3:** Implement per spec "UI changes" 1-6.
- [ ] **Step 4:** Build; run every test in Global Constraints plus `tests/e2e_kb.js` and `tests/kb_shared.js`; fix existing tests only by giving each assertion an equivalent.
- [ ] **Step 5:** Commit.

### Task 6: Docs, screenshots, pull request

- [ ] **Step 1:** Update README (feature table, end-to-end steps, tests list, layout), CLAUDE.md, DESIGN.md, PRODUCT.md, `.github/copilot-instructions.md`, and the How it works tab copy.
- [ ] **Step 2:** Screenshot desktop (light and dark) and 390px phone for the Knowledge base tab, a linked incident, the portal article page and the regrouped ticket; add `screenshots/knowledge-base.png` and `screenshots/incident.png` to the README; refresh `screenshots/agent-desk.png`.
- [ ] **Step 3:** Full test run; `python triage.py --eval` and the unseen-set command; record the numbers.
- [ ] **Step 4:** Commit, push the branch, open a pull request.
