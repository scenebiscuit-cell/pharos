// Checks the shared knowledge-base helpers (shared/kb.js) and the store's new keys, without a browser.
//   node tests/kb_shared.js
const fs = require("fs"), path = require("path");
const read = f => fs.readFileSync(path.join(__dirname, "..", "shared", f), "utf8");
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
function load(seed) {
  const mem = {}; if (seed) mem["pharos-desk-v1"] = seed;
  const localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const names = "Desk,kbEsc,kbMd,kbSlug,kbChunks,kbIndex,kbPublished,kbArticle,kbStat,kbBump,kbGap,kbOpenGaps,kbStamp";
  return new Function("localStorage", `${read("desk-store.js")}\n${read("kb.js")}\nreturn {${names}};`)(localStorage);
}
const K = load();
ok(K.kbSlug("Reconnecting Slack!") === "reconnecting-slack", "slug from a title");
ok(K.kbSlug("x".repeat(80)).length === 50, "slug is capped at 50 characters");
const ch = K.kbChunks({ slug: "kb-1-a", title: "A", body: "Intro line\n\n## Fix\nDo this\n\n## Empty\n" });
ok(ch.map(c => c.heading).join() === "Overview,Fix", "body splits into Overview + sections, empty sections dropped");
ok(ch[1].text === "Do this" && ch[1].slug === "kb-1-a" && ch[1].custom === true, "section keeps its text and article");
const html = K.kbMd("<script>x</script> **b** `c`\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |");
ok(html.includes("&lt;script&gt;") && !/<script/i.test(html), "HTML in article text is escaped");
ok(html.includes("<strong>b</strong>") && html.includes("<code>c</code>"), "bold and code render");
ok(html.includes("<ul><li>one</li><li>two</li></ul>") && html.includes("<th>A</th>") && html.includes("<td>2</td>") && !html.includes("---"), "lists and tables render");
ok(!/<img/i.test(K.kbMd('<img src=x onerror="alert(1)">')), "an img tag stays text");
K.kbGap(" Do you sell  Gift cards? ", "portal"); K.kbGap("do you sell gift cards?", "desk");
ok(K.Desk.data.gaps.length === 1 && K.Desk.data.gaps[0].count === 2, "the same question asked twice is one gap, count 2");
ok(K.Desk.data.gaps[0].q === "Do you sell Gift cards?", "gap keeps the first wording, spaces tidied");
K.kbGap("   ", "portal"); ok(K.Desk.data.gaps.length === 1, "an empty question is ignored");
for (let i = 0; i < 60; i++) K.kbGap(`question number ${i}`, "portal");
ok(K.Desk.data.gaps.length === 50, "gap list is capped at 50");
K.kbBump("a", "solved"); K.kbBump("a", "solved"); K.kbBump("a", "bogus");
ok(K.kbStat("a").solved === 2 && K.kbStat("a").views === 0 && K.kbStat("none").shared === 0, "usage counts add up and default to zero");
K.Desk.update(m => { m.articles.push({ id: "KB-1", slug: "kb-1-gift", title: "Gift cards", body: "## Answer\nNo gift cards.", status: "draft", updated_at: "t1" }); });
ok(K.kbPublished().length === 0 && K.kbStamp() === "", "a draft is not published");
K.Desk.update(m => { m.articles[0].status = "published"; m.gaps.find(g => g.norm === "do you sell gift cards?").article = "KB-1"; });
ok(K.kbPublished().length === 1 && K.kbArticle("kb-1-gift").id === "KB-1" && K.kbArticle("KB-1").slug === "kb-1-gift", "published article is found by slug or id");
ok(!K.kbOpenGaps().some(g => g.article === "KB-1") && K.kbOpenGaps()[0].count >= 1, "a gap with a published article is closed");
const tok = t => t.toLowerCase().match(/[a-z0-9]+/g) || [];
const find = K.kbIndex([...K.kbChunks(K.kbArticle("KB-1")), { slug: "b", title: "Billing", heading: "Refunds", text: "Refunds take five days", intro: "" }], tok);
ok(find("gift cards")[0].c.slug === "kb-1-gift" && find("refunds")[0].chunk.slug === "b" && find("zzz").length === 0, "index ranks the matching article first");
const old = load(JSON.stringify({ v: 1, seq: 103, requests: [], state: {} }));
ok(Array.isArray(old.Desk.data.articles) && old.Desk.data.seq === 103 && old.Desk.data.incidents.length === 0 && old.kbOpenGaps().length === 0, "data saved before this change still loads");
console.log(process.exitCode ? "FAILED" : "all passed");
