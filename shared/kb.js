/* ---------- shared knowledge-base helpers ----------
   Used by the agent desk's Knowledge base tab and the portal's Help articles. build_demo.py inlines this
   file into both pages right after the desk store; edit it here, not in the pages.
   Articles a visitor writes, the questions the articles couldn't answer (content gaps) and per-article
   usage counts all live in the desk store, so they stay in that visitor's browser. */
const kbEsc = s => String(s ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
// Bold and code only. The text is escaped first, so nothing a visitor types becomes live HTML.
const kbInline = s => kbEsc(s).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[\s(])\*([^*\s][^*\n]*)\*(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
function kbMd(text) {
  const lines = String(text ?? "").split("\n"); let html = "", i = 0;
  const special = /^(\||\d+\.\s|[-*]\s)/;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("|")) {
      const rows = []; while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const cells = r => r.split("|").slice(1, -1).map(x => x.trim());
      const body = rows.filter((r, j) => !(j === 1 && /^[|\s:-]+$/.test(r)));
      html += `<div class="tbl"><table>${body.map((r, j) => `<tr>${cells(r).map(x => j ? `<td>${kbInline(x)}</td>` : `<th>${kbInline(x)}</th>`).join("")}</tr>`).join("")}</table></div>`;
      continue;
    }
    if (/^\d+\.\s/.test(l)) { const it = []; while (i < lines.length && /^\d+\.\s/.test(lines[i])) it.push(lines[i++].replace(/^\d+\.\s/, "")); html += `<ol>${it.map(x => `<li>${kbInline(x)}</li>`).join("")}</ol>`; continue; }
    if (/^[-*]\s/.test(l)) { const it = []; while (i < lines.length && /^[-*]\s/.test(lines[i])) it.push(lines[i++].slice(2)); html += `<ul>${it.map(x => `<li>${kbInline(x)}</li>`).join("")}</ul>`; continue; }
    const p = []; while (i < lines.length && lines[i].trim() && !special.test(lines[i])) p.push(lines[i++]);
    html += `<p>${kbInline(p.join(" "))}</p>`;
  }
  return html;
}
const kbSlug = title => String(title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
// Split an article body into sections the way support_ops/kb.py does: text before the first "## " is the
// Overview, each "## " heading starts a section, and empty sections are dropped.
function kbChunks(a) {
  const out = [], intro = [];
  let heading = null, lines = [];
  const flush = () => { if (heading === null) return; const text = lines.join("\n").trim(); if (text) out.push({ slug: a.slug, title: a.title, heading, text, intro: "", custom: true }); };
  for (const line of String(a.body ?? "").split("\n")) {
    if (line.startsWith("## ")) { flush(); heading = line.slice(3).trim() || "Section"; lines = []; }
    else if (line.startsWith("# ")) continue;
    else if (heading === null) intro.push(line);
    else lines.push(line);
  }
  flush();
  const lead = intro.join("\n").trim();
  if (lead) out.unshift({ slug: a.slug, title: a.title, heading: "Overview", text: lead, intro: "", custom: true });
  return out;
}
// BM25 over a list of chunks, with the page's own tokenizer. Same formula as the pages' built-in search.
function kbIndex(chunks, tokenize) {
  const K1 = 1.4, B = 0.75;
  const docs = chunks.map(c => ({ c, tokens: tokenize(`${c.title} ${c.heading} ${c.heading} ${c.intro || ""} ${c.text}`) }));
  const avg = docs.reduce((n, d) => n + d.tokens.length, 0) / (docs.length || 1), df = {}, idf = {};
  for (const d of docs) for (const t of new Set(d.tokens)) df[t] = (df[t] || 0) + 1;
  for (const [t, n] of Object.entries(df)) idf[t] = Math.log(1 + (docs.length - n + .5) / (n + .5));
  return (q, k = 3) => {
    const qs = new Set(tokenize(q)); if (!qs.size) return [];
    const res = [];
    for (const d of docs) {
      const tf = {}; for (const t of d.tokens) if (qs.has(t)) tf[t] = (tf[t] || 0) + 1;
      const keys = Object.keys(tf); if (!keys.length) continue;
      let s = 0; for (const t of keys) { const f = tf[t]; s += (idf[t] || 0) * f * (K1 + 1) / (f + K1 * (1 - B + B * d.tokens.length / avg)); }
      res.push({ c: d.c, chunk: d.c, score: s, coverage: keys.length / qs.size });
    }
    return res.sort((a, b) => b.score - a.score).slice(0, k);
  };
}
const kbPublished = () => (Desk.data.articles || []).filter(a => a.status === "published");
const kbArticle = key => (Desk.data.articles || []).find(a => a.slug === key || a.id === key);
// Changes whenever the set of published articles (or their text) changes, so pages know to rebuild their index.
const kbStamp = () => kbPublished().map(a => `${a.id}:${a.updated_at}`).join("|");
const KB_STATS = ["views", "shared", "solved", "helpful", "unhelpful"];
function kbStat(slug) {
  const s = (Desk.data.kbStats || {})[slug] || {};
  return Object.fromEntries(KB_STATS.map(k => [k, s[k] || 0]));
}
function kbBump(slug, field) {
  if (!slug || !KB_STATS.includes(field)) return;
  Desk.update(m => { const s = (m.kbStats ||= {})[slug] ||= {}; s[field] = (s[field] || 0) + 1; });
}
// A content gap: a question the help articles couldn't answer. The same question asked again counts up.
// Case, spacing and punctuation don't make a different question.
const kbNorm = q => String(q ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
function kbGap(q, source) {
  const norm = kbNorm(q).slice(0, 200); if (!norm) return;
  const now = new Date().toISOString();
  Desk.update(m => {
    const gaps = (m.gaps ||= []), g = gaps.find(x => x.norm === norm);
    if (g) {
      g.count += 1; g.last_at = now; g.dismissed = false;
      // Asked again after its article went live: the article didn't answer it, so the gap opens again.
      if (g.article && (m.articles || []).some(a => a.id === g.article && a.status === "published")) g.article = null;
      return;
    }
    gaps.push({ q: String(q).replace(/\s+/g, " ").trim().slice(0, 200), norm, count: 1, first_at: now, last_at: now, source, dismissed: false, article: null });
    // Keep the list short: drop a dismissed gap first, otherwise the least-asked one that isn't this new one.
    while (gaps.length > 50) {
      let i = gaps.findIndex(x => x.dismissed);
      if (i < 0) { i = 0; for (let j = 1; j < gaps.length - 1; j++) if (gaps[j].count < gaps[i].count) i = j; }
      gaps.splice(i, 1);
    }
  });
}
// Open gaps, most-asked first. A gap is closed when it is dismissed or its article is published.
function kbOpenGaps() {
  const live = new Set(kbPublished().map(a => a.id));
  return (Desk.data.gaps || []).filter(g => !g.dismissed && !(g.article && live.has(g.article)))
    .sort((a, b) => b.count - a.count || new Date(b.last_at) - new Date(a.last_at));
}
