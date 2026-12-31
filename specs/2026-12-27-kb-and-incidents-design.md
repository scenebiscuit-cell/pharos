# Knowledge base, content gaps, linked incidents, and six UI fixes

Design for three additions to Pharos Support Desk, plus six UI changes from a review of the live pages. Written 2026-12-27. Branch: `kb-and-incidents` (cut from `origin/main` at 6e452cf).

## Intent

Nick wants Pharos to feel closer to Jira Service Management working with Confluence, without bloat. The Jira side is already strong (queues, SLAs, notes, routing, collision warnings, ratings, reports). Two gaps remain:

- **No knowledge base.** Help articles exist only as search results; "Read the full article" leaves the site for GitHub. Agents can't browse, write or improve articles, and nothing records the questions the articles failed to answer.
- **Tickets stand alone.** Several customers reporting one problem can't be tied together or updated at once.

## Goals

1. **Knowledge base tab** in the agent demo, and in-place article pages in the portal.
2. **Content gaps and article drafting**: unanswered questions collect in a list; an agent turns a ticket or a gap into a draft article, publishes it, and the Keeper and portal suggestions use it. Each article shows simple usage numbers.
3. **Linked incidents**: link requests to one incident, send one update to all, resolve them together.
4. **Less scrolling to do the work**: the six UI changes under "UI changes" below. Nick asked for all six, built alongside the features.

## Non-goals

- No connection to a real Atlassian account or API.
- No Worker changes (`worker/**` untouched, so merging only updates the site). That rules out an AI "write this article" button.
- No changes to the Python rules engine, taxonomy, macros or ticket data. Accuracy numbers must not move.
- No rich-text editor, page versions, comments, permissions, spaces, automation rule builder, or asset/change management.
- No seeded demo incident or demo article.

## Anti-goals

- The portal showing drafts, content gaps, incident titles, other customers' requests, or anything internal.
- Visitor-written articles changing triage results or the parity test.
- A page that feels heavier: no new framework, no extra network requests, no new fonts.

## Constraints (from CLAUDE.md and DESIGN.md)

- Edit `demo/template.html`, `portal/template.html`, `shared/*.js`, `build_demo.py`; run `python build_demo.py`; never hand-edit generated files.
- Pages stay self-contained (inline CSS/JS). Follow DESIGN.md: workspace panes, lapis for actions, gold only in masthead/highlights, IBM Plex, status lozenges, 40px touch targets, no sideways scroll at 390px, light and dark themes, keyboard access, reduced motion, `[hidden]` rule.
- All existing tests keep passing: parity (0 mismatches), worker voice, worker email, e2e desk, e2e inbox, e2e features, `triage.py --eval` 100%/100% on the sample set.
- Never touch `worker/wrangler.toml` or `.github/workflows/`. No push to `main`; open a pull request.
- Everything a visitor creates lives in their browser's localStorage (`pharos-desk-v1`), like requests today.

## Approaches considered

**What to build** (Nick picked option A):
- **A. Knowledge base + gaps/drafting + linked incidents.** Covers the Confluence half and the most visible missing Jira feature. Picked.
- B. Knowledge base and gaps only. Smaller, but leaves the Jira side unchanged.
- C. A plus refund approvals. Fits the "refunds need a person" guardrail but adds a fourth moving part.

**How visitor-written articles reach search** (my call):
- **Two indexes. Picked.** The built-in index (`search`) stays exactly as it is and remains the only one triage uses. A second function, `searchAll`, covers built-in plus published custom articles and is used by the help chat, the portal Keeper, portal suggestions, the ticket sidebar's Knowledge base block, the Knowledge base tab and the command palette. Triage and parity can't be affected.
- One merged index. Simpler, but a published article would shift BM25 scores and could change triage's cited articles in a visitor's browser.
- Custom articles shown but not searchable. Safe, but then publishing does nothing, which defeats the feature.

## Design

### Data (in `shared/desk-store.js`)

Add to `blank()` (old saved data picks these up through the existing spread; keep `v: 1`):

```
articles: [],   // {id:"KB-1", slug:"kb-1-<slugified-title>", title, category, body, status:"draft"|"published",
                //  from:{ticket:"PH-101"}|{gap:"<question>"}|null, created_at, updated_at}
kbSeq: 0,
gaps: [],       // {q, norm, count, first_at, last_at, source:"portal"|"desk", dismissed:false, article:null|"KB-1"}
kbStats: {},    // slug -> {views, shared, solved, helpful, unhelpful}
incidents: [],  // {id:"INC-1", set:"live"|"sample"|"unseen", title, status:"open"|"resolved", created_at, resolved_at, tickets:[ids]}
incSeq: 0,
```

A ticket's state gains `incident: "INC-1"` when linked.

Shared helpers that both pages need go in a new `shared/kb.js`, inlined by `build_demo.py` at a `/*__KB_SHARED__*/` marker in both templates: slugify, split a custom article body into chunks (same rule as `support_ops/kb.py`: text before the first `## ` is the intro/Overview, each `## ` heading starts a section), bump a stat, record a gap (normalize: lowercase, trim, collapse spaces; same `norm` increments `count`; cap the list at 50, dropping a dismissed gap first, otherwise the least-asked), and a safe Markdown renderer.

**Markdown rendering.** The demo page already has `md()`/`inline()` (paragraphs, lists, tables, bold, code). The portal has only `setRich` (bold and code). Article pages need lists and tables in both, so move one renderer into `shared/kb.js` and use it for articles on both pages. It must escape all text first; article bodies are visitor-written, so nothing in them may become live HTML. Leave the portal chat's `setRich` and the demo's existing `md()` call sites working as they are.

### Build data (`build_demo.py`)

- Add `kb.articles`: `[{slug, title, category}]` for the 12 built-in articles, in both the demo and portal data. Chunks already carry the section text. The category is the `category:` line in each `docs/*.md` front matter, which `support_ops.kb.load_articles()` already reads; pass it through, don't invent a new grouping.
- Keep each chunk's GitHub `url` (used for a "Source file" link). In-app links are built from the slug.
- Inline `shared/kb.js`.

### Feature 1: Knowledge base

**Agent demo: new tab "Knowledge base"**, inserted after Macro library; no existing tab moves (tab order: Help chat, Agent desk, Reports, Macro library, Knowledge base, How it works; hash `#kb`). One workspace, laid out like the Macro library:

```
+-- Knowledge base ------------------------------------------------------+
| [Search articles…]  [All categories v]   [+ New article]               |
+-----------------------------+------------------------------------------+
| CONTENT GAPS (3)            |  Integrations                            |
|  "Do you sell gift cards?"  |  Integrations · 5 sections · Built in     |
|     asked 2x  [Write] [x]   |  Viewed 4 · Shared 2 · Solved 1 · 3 of 4 |
| BILLING                     |  found it helpful                        |
|  Billing and refunds        |  ----------------------------------------|
|  Change or cancel plan      |  ## Slack                                |
| INTEGRATIONS                |  To connect Slack…                       |
|  Integrations          <-   |  …                                       |
| DRAFTS (1)                  |  [Open in portal ↗] [Source file ↗]      |
|  Reconnecting Slack  DRAFT  |  (custom: [Edit] [Unpublish] [Delete])   |
+-----------------------------+------------------------------------------+
```

- Left pane: content gaps first (only when there are open ones), then articles grouped by category, then drafts. Custom published articles sit in their category with a small "Written here" tag. Search uses `searchAll` and lists matching articles.
- Right pane: the article in full, section by section, with its usage line. Built-in articles are read-only. Custom ones have Edit, Publish/Unpublish and Delete (Delete asks once, the same two-click pattern the Send button uses).
- **Editor** (replaces the reader in the right pane): Title, Category (the built-in categories plus "Other"), Body (plain textarea; a hint says `## ` starts a section), Save draft, Publish, Cancel. Publish needs a title and a non-empty body.
- Ticket sidebar "Knowledge base" block: article titles now open the Knowledge base tab at that article (not GitHub). "Share with customer" keeps its exact sentence but uses the portal article address, built from the current page location (`…/portal/#article/<slug>`). Each share adds 1 to that article's `shared`.
- Help chat "Source" links and the trace open the Knowledge base tab. "Grounded in:" links under a ticket do the same.
- Command palette: Help center entries open the article in the Knowledge base tab; published custom articles are included.
- How it works tab: one short line per new feature in the existing text; no new cards.

**Portal: a fourth nav item "Help articles"** (short label "Articles"; the phone nav grid becomes four equal columns, labels Ask · Articles · Contact · Requests).

- `#articles`: published articles grouped by category, built-in and custom together. No drafts.
- `#article/<slug>`: the full article, a "← All articles" link, and "Was this helpful? Yes / No". Opening it adds 1 to `views`; Yes/No adds to `helpful`/`unhelpful`, once per article per page load. No → a line offering Contact support.
- "Read the full article" (Keeper sources and form suggestions) goes to `#article/<slug>` in place.
- "This answered my question" on the request form still adds to `deflected`, and now also adds 1 to that article's `solved`.
- The Keeper and form suggestions use `searchAll`, so a published custom article can be found and cited. Its excerpt is sent to the Worker `/chat` like any other excerpt (no Worker change).

### Feature 2: Content gaps and drafting

- **A gap is recorded** whenever the Keeper hands off because the articles didn't cover the question: in the portal chat (`addHandoff`) and in the demo's Help chat (`handoffMsg` with reason "docs", not when the customer asked for a person). Store the question text only; cap at 200 characters.
- Gaps appear in the Knowledge base tab's left pane, most-asked first, with **Write article** (opens the editor, title prefilled with the question, `from: {gap}`) and **Dismiss**. Publishing an article written from a gap marks the gap done (it leaves the list).
- **"Draft article from this ticket"**: a button in the ticket sidebar's Knowledge base block, for live, sample and unseen tickets (not "Try your own", not spam). It opens the editor in the Knowledge base tab prefilled with:
  - Title: the ticket subject.
  - Category: mapped from the triage category to the nearest article category, else "Other".
  - Body: `## Problem` + the ticket subject as one line; `## Solution` + the latest agent reply in the thread if there is one, otherwise the current draft reply, with the greeting line ("Hi …,"), the "Thank you for contacting Pharos." opener and the sign-off block removed.
  - A warn-colored note above the editor: "Check for customer details before you publish. Articles are public."
  - On first save, the ticket's timeline gets an internal note (agents only): "Article draft KB-n started from this request."
- Reports tab: one added KPI in the "Your desk" view, "Content gaps", with the count of open gaps and the sub-line "questions the articles couldn't answer". Nothing else changes there.

### Feature 3: Linked incidents

In the ticket sidebar, a new **Incident** block under the SLA box (live, sample and unseen queues; not "Try your own", not spam):

- **Not linked:** "Create incident from this request" (title defaults to the ticket subject, editable inline before confirming), and, if open incidents exist in this queue, a select "Link to INC-n: title".
- **Linked:** incident id, title, status lozenge, and the list of linked requests (id, subject, status; each clickable like the customer history items), "Unlink this request", plus **Similar open requests**: up to 5 other unhandled tickets in the same queue with the same triage category that aren't linked, each with a "Link" button.
- An incident belongs to one queue (`set`); linking only offers tickets from that queue.
- Queue rows of linked tickets show a small mono chip `INC-n`. The issue header shows a banner: "Part of INC-n · 4 linked requests".
- Linking/unlinking writes a system line to that ticket's timeline: "Linked to incident INC-n" / "Unlinked from incident INC-n" (no title: system lines are visible in the portal).

**Updating everyone.** When the open ticket is linked, the composer gets a third tab, **Update all linked (n)**:

- The textarea starts with `Hi {first name},\n\nThank you for contacting Pharos. \n\nBest,\nAlex\nPharos Support`. `{first name}` is replaced per customer on send ("there" if no name).
- **Send update to all**: adds the reply to every linked ticket that isn't closed, sets `first_response_at` if empty, assignee Alex, status "In progress".
- **Send and resolve incident**: same, then each linked ticket becomes "Resolved" with the usual "Resolved by Alex" line, and the incident becomes resolved.
- The existing guards apply: empty text does nothing; unfilled `[brackets]` ask once; a teammate replying on the current ticket asks once.
- One toast with Undo restores every touched ticket and the incident (snapshot before, same pattern as the single send).
- Customers see the update under My requests as a normal reply. They never see the incident title or the other requests.
- A resolved incident stays readable on its tickets; "Reopen incident" sets it back to open (tickets are not changed).

### UI changes (from the review on 2026-12-27)

Measured on the current pages: the masthead is about 560px of a 915px desktop view and 529px of an 812px phone view on every tab; an open ticket is about 2,770px tall on a phone; the queue on a phone is a 360px box with its own scroll; view filters are 31px tall; about 75 text nodes in the desk are under 12px on a phone.

1. **Slim masthead after the first view (agent demo only).** The full masthead (waves, tagline, credit row, stats) shows when the page loads with no hash. Once a tab is chosen, by click or by loading with a hash, it collapses to one slim band: lighthouse mark, product name, the eyebrow line with Pause waves, and the portal button. Tagline, credit row and stats are hidden; the canvas keeps running only if it still looks right at that height, otherwise it stops. Clicking the lighthouse or product name (a real button, with an accessible name) restores the full masthead. Honor reduced motion (no height animation). The choice lasts for the page load only. The portal masthead is unchanged.
2. **Reply box next to the customer's message.** Ticket order becomes: header, presence warning, verdict, conversation, composer, summary for the agent, grounded-in line. The verdict becomes a one-line banner (stamp, heading, the one-sentence explanation) instead of a tall block; keep `.verdict[data-v]` and the stamp text. The macro note moves inside the composer box as a single warn-edged line above the textarea, shown in reply mode. Check: at 1360x900, with the slim masthead, the first sample ticket's reply textarea is at least partly in view without scrolling.
3. **Sidebar regrouped.** Order: Customer (with other requests); Status, Assignee, SLA; Incident (new); Knowledge base (with "Draft article from this ticket"); Routing; Customer rating when present; then a closed-by-default `<details>` "Triage details" holding request type, priority, category, sentiment, churn risk, confidence, macro and labels in a two-column grid. Keep `#st-sel`, `.sla-box`, `[data-assign]`, `[data-share]` and the routing and customer markup, since tests and shortcuts use them.
4. **Short intro on the Agent desk.** Replace the section description with one sentence. The detail it loses already exists in How it works; add anything missing there.
5. **Phone layout for the desk (under 860px).** The queue is a normal full-length list with no inner scroll box. Opening a ticket shows the ticket as its own view with the queue hidden; "Back to the queue" returns to the list at the row that was open. View filters and sidebar links get 40px minimum tap height on touch or narrow screens. No text under 12px on phones (mono labels go from 11-11.5px to 12px there); update DESIGN.md's label size note.
6. **Small fixes.** "Grounded in:" shows article titles, not slugs. In the portal chat, the suggested questions sit inside the conversation area under the greeting, so the empty box isn't empty; they stay available after the first question.

Existing e2e tests may be updated where these changes move or hide what they click (for example the phone queue), but not weakened: every existing assertion keeps an equivalent.

### Tests

Add `tests/e2e_kb.js` (Playwright, same style and server as the other e2e tests; Worker and Ollama routes aborted), covering at least:

1. Knowledge base tab lists the 12 built-in articles and opens one with its sections.
2. Portal `#articles` lists them; an article page opens; "Read the full article" stays in the portal.
3. A portal question with no answer creates a content gap that shows on the desk with its count.
4. Draft article from a ticket: prefilled, save as draft (not in portal), publish, then the portal lists it, the form suggestions or Keeper find it, and "This answered my question" raises its Solved count on the desk.
5. Incident: create from one ticket, link a second, send an update to all (both threads get the reply with the right first names), the portal customer sees the reply but no incident title, resolve the incident (both tickets resolved), Undo restores.
6. No page errors; no sideways scroll at 390px on the Knowledge base tab and the portal articles view.
7. UI changes: masthead is slim after choosing a tab and full again after clicking the product name; the reply textarea check in UI change 2; on a 390px screen a ticket opens as its own view and Back returns to the queue; view filters are at least 40px tall there; "Grounded in" shows a title.

Update `tests/e2e_desk.js` only where the share link's address changes (the sentence check stays).

### Docs and screenshots

Update README (feature table, "A request, end to end", tests list, project layout), CLAUDE.md, DESIGN.md (the new tab's layout, the incident block, the portal nav), PRODUCT.md and `.github/copilot-instructions.md` to match. Add README screenshots of the Knowledge base tab and a linked incident; refresh existing ones only if they changed visibly.

## Left to the builder

Class names, exact copy beyond the strings quoted above, how the two indexes share code, the category mapping table, and CSS details within DESIGN.md.

## Calls made by Claude (not decided by Nick)

- The slim masthead applies to the agent demo only and resets on each page load.
- "Triage details" is closed by default.

- Two search indexes, so triage and parity can't change.
- No Worker changes, so no AI-written articles.
- No seeded demo incident or article.
- Incidents stay inside one queue.
- Gaps come only from Keeper handoffs, not from submitted requests.
- The spec lives in `specs/`, because `docs/` holds the help articles.

## Notes from the build

- Which requests belong to an incident is stored on each request (`state.incident`), not as a list on the incident, so there is one source of truth.
- Unlinking the last request deletes the incident. Reset the queue removes that queue's incidents.
- The phone layout (queue as a list, ticket as its own view) applies under 920px, the width where the desk already drops to one column.
- Article text also renders `*italic*`, because the built-in articles use it.
