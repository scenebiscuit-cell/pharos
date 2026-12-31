# Pharos Support Desk — notes for Claude Code

A portfolio demo by Nick Lax (nlaxatx@gmail.com) for AI support-ops freelancing. Pharos is a **fictional project-management app for small teams**. Never reintroduce the old booking/reminders company.

## What's here
- `docs/` 12 help articles · `macros/macros.json` 24 macros · `data/` sample (20) and unseen (36) tickets with hand labels
- `support_ops/` Python engine: BM25 search (`kb.py`), rules triage + LLM prompt (`triage_engine.py`), taxonomy, macros
- `chat.py`, `triage.py`, `export_macros.py` — CLI tools (Python stdlib only, no pip installs)
- `demo/template.html` → **generated** `demo/index.html` and `index.html` (site home): agent demo (help chat, agent desk with triage, macros)
- `portal/template.html` → **generated** `portal/index.html`: public help center (Ask the Keeper, Help articles, Contact support, My requests). Never show triage data, macros, internal notes, article drafts, content gaps, or incident titles there.
- `shared/desk-store.js`: the request store both pages share via localStorage (key `pharos-desk-v1`); `build_demo.py` inlines it at `/*__DESK_STORE__*/`. The agent desk (Agent desk tab) is modeled on Jira Service Management.
- `shared/kb.js`: knowledge base helpers both pages share (escape-first Markdown, search over published articles, usage counts, content gaps); inlined at `/*__KB_SHARED__*/`. The **Knowledge base** tab (`#kb`) browses the built-in articles and lets agents write new ones (stored in the same localStorage). Two search indexes on purpose: `search` (built-in only) feeds triage so `tests/parity.js` stays exact; `searchAll` (built-in + published) feeds chat, portal, sidebar and palette.
- Incidents (`Desk.data.incidents`, each ticket's `state.incident`) group requests inside one queue; **Update all linked** replies to every linked ticket. The portal shows only "Linked to incident INC-n": never the title, drafts, gaps or other customers.
- Agent speed-ups: `/` in the reply box opens a macro picker (`bindSlash`, `applyMacro`); each macro can have an Alt + 1–9 key (`Desk.data.macroKeys`); highlighting text and right-clicking searches the knowledge base or a configured site (`Desk.data.lookups`, only http/https with `{q}`).
- Security: `build_demo.py` (`add_csp`) writes a Content-Security-Policy meta tag that allows the single inline script by hash. Keep **one** `<script>` per page, no inline `on…=` handlers, no `eval`, and escape every value that goes into `innerHTML`. A new outside host must be added to the policy in `add_csp`.
- `specs/` holds design notes and build plans (`docs/` is only for help articles).
- `worker/worker.template.js` → **generated** `worker/worker.js`: Cloudflare Worker (Llama 3.3 70B) with daily caps, origin lock, and a voice guard that cleans AI drafts
- Real email (optional): Cloudflare Email Routing sends an address on Nick's domain to the Worker's `email()` handler. Allowlisted senders only (`EMAIL_ALLOWLIST` secret); emails are kept 24 hours under one KV key and read through `GET /inbox`, which needs the `INBOX_KEY` secret. The desk polls only when the browser holds that key (connect once with `#inbox=<key>`). Secrets live in the Cloudflare dashboard, never in the repo.
- `DESIGN.md` is the design system (lapis + gold, papyrus page, IBM Plex, canvas wave masthead). Follow it.

## Workflow
1. Edit templates and Python sources only — never hand-edit the generated files.
2. `python build_demo.py` (rebuilds all pages and `worker/worker.js`)
3. Tests, all must pass:
   - `node tests/parity.js` — the page's JS triage must match the Python rules engine exactly (0 mismatches). JS search/triage in `demo/template.html` mirrors `support_ops/`; change both together.
   - `node tests/worker_voice.mjs` — Worker draft cleanup
   - `node tests/worker_email.mjs` — Worker real-email path (allowlist, MIME reader, `/inbox`)
   - `python -m http.server 8000` then `node tests/e2e_desk.js` — portal → agent desk → portal loop (Playwright)
   - `node tests/e2e_inbox.js` — a real email arriving on the agent desk, with a stand-in Worker (same server)
   - `node tests/e2e_features.js` — queue views, shortcuts, routing, collision warnings (two tabs), customer history, CSAT from the portal, Reports
   - `node tests/kb_shared.js` and `node tests/e2e_kb.js` — knowledge base helpers; then KB tab, content gaps, article drafting, incidents, slim masthead and phone layout (same server)
   - `node tests/e2e_shortcuts.js` and `node tests/csp.js` — `/` macro picker, macro shortcut keys, right-click search; the security policy in each built page
   - `python triage.py --eval` — sample set should stay at 100% category/priority. Report the unseen-set number (`--tickets data/holdout_tickets.json --labels data/holdout_labels.json --out output/holdout`); don't tune rules on the unseen tickets.
4. For visual changes, screenshot the pages with Playwright (desktop + 390px phone, light + dark).

## Hard rules
- **Never modify `worker/wrangler.toml` or `.github/workflows/`.** They hold the live Cloudflare config.
- Never commit API keys, tokens, or secrets.
- Don't push to `main`. Work on a branch and open a pull request for Nick to review. Pushing `worker/**` to main redeploys the live Worker.
- Keep the pages self-contained: inline CSS/JS, fonts only from Google Fonts, no build tools or frameworks.
- Keep `[hidden]{display:none!important}`, reduced-motion support, keyboard access, and the 16px phone gutter.

## Reply voice (drafts, macros, and the Worker's cleanup)
- Open with "Thank you for contacting Pharos." Never "Thanks for reaching out."
- Don't restate the customer's problem. No corporate filler ("I understand your frustration", "we apologize for any inconvenience", "rest assured").
- Billing mistakes: one short, kind apology ("Sorry about that!"), then what was done. Not groveling.
- Greeting "Hi {first name}," and sign-off "Best,\nAlex\nPharos Support".
- Refunds, identity checks, and security reports always set `needs_human`.
