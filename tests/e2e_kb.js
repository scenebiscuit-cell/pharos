const {chromium}=require('playwright');
// End-to-end check of the knowledge base, content gaps, article drafting, linked incidents and the layout changes
// that came with them. Needs Playwright (npm i -D playwright).
// Serve the repo root first:  python -m http.server 8000   then:  node tests/e2e_kb.js
const B=process.env.PHAROS_URL || 'http://localhost:8000/';
const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1360,height:900},colorScheme:'light',reducedMotion:'reduce'});
const errs=[]; await ctx.route('**/*workers.dev/**', r=>r.abort()); await ctx.route('**/localhost:11434/**', r=>r.abort());
const desk=await ctx.newPage(), portal=await ctx.newPage();
for (const p of [desk,portal]) p.on('pageerror',e=>errs.push(String(e)));
const text=async (p,s)=>(await p.textContent(s))||'';
const wait=(p,ms=350)=>p.waitForTimeout(ms);
const statsOf=async slug=>{ await desk.click('#tab-kb'); await desk.click(`#kb-list [data-kb="${slug}"]`); await wait(desk,150); return text(desk,'.kbt-stats'); };

/* ---- 1. Knowledge base tab ---- */
await desk.goto(B+'#kb'); await wait(desk,600);
ok((await desk.$$('#kb-list [data-kb]')).length===12,'Knowledge base lists the 12 built-in articles');
await desk.click('#kb-list [data-kb="integrations"]'); await wait(desk,150);
ok((await text(desk,'#kb-view')).includes('Slack') && (await text(desk,'#kb-view')).includes('Built in'),'an article opens in full, marked Built in');
ok((await desk.$$('#kb-view [data-kba]')).length===0,'built-in articles are read-only');
await desk.fill('#kb-q','refund'); await wait(desk,150);
ok((await text(desk,'#kb-list [data-kb]')).includes('Billing'),'search ranks the billing article first for "refund"');
await desk.fill('#kb-q','');
await desk.goto(B+'#triage'); await wait(desk,500);
await desk.click('#set-seg [data-set="sample"]'); await wait(desk,200);
await desk.click('#queue .qitem[data-id="T-1003"]'); await wait(desk,200);
const kbLink=await desk.$('#detail .kb-item [data-kb-open]'); ok(!!kbLink,'the ticket sidebar links to knowledge base articles');
const shareSlug=await desk.getAttribute('#detail [data-share]','data-share');
await desk.click('#detail [data-share]'); await wait(desk,150);
ok((await desk.inputValue('#cmp')).includes(`portal/#article/${shareSlug}`),'Share with customer links to the article in the help portal');
ok(/titles|\w/.test(await text(desk,'#detail .grounded')) && !(await text(desk,'#detail .grounded')).includes('getting-started'),'"Grounded in" shows article titles');
await desk.click('#detail .kb-item [data-kb-open]'); await wait(desk,200);
ok(!(await desk.$eval('#kb',e=>e.hidden)) && (await text(desk,'#kb-view h3')).length>3,'clicking it opens the Knowledge base tab at that article');
ok((await statsOf(shareSlug)).includes('Shared 1'),'sharing an article counts on its usage line');

/* ---- 2. Portal help articles ---- */
await portal.goto(B+'portal/#articles'); await wait(portal,500);
ok((await portal.$$('#art-list a.art')).length===12,'the portal lists the 12 articles');
await portal.click('#art-list a.art[href="#article/integrations"]'); await wait(portal);
ok((await text(portal,'#art-detail')).includes('Slack') && (await portal.$$('#art-detail .art-body h4')).length>=3,'a portal article opens with its sections');
await portal.click('[data-helpful="yes"]'); await wait(portal,150);
ok((await text(portal,'#art-detail .helpful')).includes('Glad it helped'),'Was this helpful? takes an answer');
await desk.reload(); await wait(desk,500);
const st=await statsOf('integrations');
ok(st.includes('Viewed 1') && st.includes('1 of 1 found it helpful'),'the desk shows the views and helpful votes: '+st.trim());
await portal.goto(B+'portal/#article/nope'); await wait(portal);
ok((await text(portal,'#art-detail')).includes("This article isn't available"),'a link to a missing article explains itself');
await portal.goto(B+'portal/#ask'); await wait(portal);
ok(await portal.$eval('#suggestions',e=>e.parentElement.id==='messages'),'suggested questions start inside the conversation');
await portal.fill('#question','How do I reset my password?'); await portal.press('#question','Enter'); await wait(portal,700);
ok(await portal.$eval('#suggestions',e=>e.parentElement.id!=='messages'),'and move below it once the chat has content');
await portal.click('.source summary'); await portal.click('.source-copy a'); await wait(portal);
ok(new URL(portal.url()).pathname.endsWith('/portal/') && portal.url().includes('#article/'),'"Read the full article" stays in the portal: '+portal.url().split('#')[1]);
await portal.goto(B+'portal/#new'); await wait(portal);
await portal.fill('#rf-subj','Slack stopped posting task updates'); await wait(portal,500);
const solvedSlug=await portal.getAttribute('#rf-sugs [data-solved]','data-solved');
await portal.click('#rf-sugs details summary'); await portal.click('#rf-sugs [data-solved]'); await wait(portal,200);
await desk.reload(); await wait(desk,500);
ok((await statsOf(solvedSlug)).includes('Solved 1'),'"This answered my question" counts as Solved on that article');

/* ---- 3. Content gaps ---- */
for (let i=0;i<2;i++){ await portal.goto(B+'portal/#ask'); await wait(portal); await portal.fill('#question','Do you sell gift cards?'); await portal.press('#question','Enter'); await wait(portal,500); }
await wait(desk,400);
ok((await desk.$$('#kb-list [data-gap]')).length===1 && (await text(desk,'#kb-list [data-gap]')).includes('2 times'),'a question the Keeper could not answer twice is one content gap, asked 2 times');
await desk.click('#tab-reports'); await desk.click('#rep-seg [data-src="live"]'); await wait(desk,150);
ok((await text(desk,'#rep-kpis')).includes('Content gaps'),'Reports shows a Content gaps number');
await desk.click('#tab-kb'); await desk.click('#kb-list [data-gap-write]'); await wait(desk,150);
ok((await desk.inputValue('#kbe-title'))==='Do you sell gift cards?','Write article opens the editor with the question as the title');
await desk.fill('#kbe-body','We do not sell gift cards.\n\n## Other ways to pay\n- Card\n- Invoice on the Business plan\n\n<img src=x onerror="window.__x=1">');
// a write from another tab must not wipe what is being typed
await portal.goto(B+'portal/#ask'); await wait(portal); await portal.fill('#question','Is there a student discount on moon bases?'); await portal.press('#question','Enter'); await wait(portal,500); await wait(desk,300);
ok((await desk.inputValue('#kbe-body')).includes('Other ways to pay'),'a change from another tab leaves the open editor alone');
await desk.click('[data-kbe="save"]'); await wait(desk,200);
ok((await text(desk,'#kb-view')).includes('Draft') && (await text(desk,'#kb-list')).includes('Drafts'),'Save draft keeps it as a draft');
await portal.goto(B+'portal/#articles'); await wait(portal);
ok((await portal.$$('#art-list a.art')).length===12,'a draft is not shown in the portal');
await desk.click('[data-kba="publish"]'); await wait(desk,300);
await portal.reload(); await wait(portal,500);
ok((await portal.$$('#art-list a.art')).length===13,'publishing adds it to the portal');
ok(!(await text(desk,'#kb-list')).includes('Do you sell gift cards?”'),'publishing the article closes its gap');
await portal.click('#art-list a.art[href^="#article/kb-1"]'); await wait(portal);
ok((await portal.$$('#art-detail img')).length===0 && (await portal.evaluate(()=>window.__x))===undefined && (await text(portal,'#art-detail')).includes('<img'),'HTML typed into an article stays text in the portal');
ok((await desk.$$('#kb-view img')).length===0 && (await desk.evaluate(()=>window.__x))===undefined,'and on the desk');
await portal.goto(B+'portal/#ask'); await wait(portal); await portal.fill('#question','Do you sell gift cards?'); await portal.press('#question','Enter'); await wait(portal,700);
ok((await text(portal,'#messages')).includes('gift cards') && !(await text(portal,'#messages')).includes("couldn’t find a reliable answer"),'the Keeper now answers from the published article');

/* ---- 4. Draft an article from a ticket ---- */
const citedBefore=await desk.evaluate(()=>rulesTriage(D.sets.sample.tickets.find(t=>t.id==='T-1003')).cited_articles.join());
await desk.click('#tab-triage'); await desk.click('#set-seg [data-set="sample"]'); await desk.click('#queue .qitem[data-id="T-1003"]'); await wait(desk,200);
const subj=(await text(desk,'#detail h2')).trim();
await desk.click('#detail [data-draft-article]'); await wait(desk,200);
const body=await desk.inputValue('#kbe-body');
ok((await desk.inputValue('#kbe-title'))===subj && (await desk.inputValue('#kbe-cat'))==='Integrations','Draft article from this ticket prefills the title and category');
ok(body.includes('## Problem') && body.includes('## Solution') && !/^Hi /m.test(body) && !body.includes('Best,') && !body.includes('Thank you for contacting'),'the body has Problem and Solution, without the greeting or sign-off');
ok((await text(desk,'#kbe')).includes('Check for customer details'),'the editor warns to check for customer details');
await desk.click('[data-kbe="publish"]'); await wait(desk,300);
await desk.click('#tab-triage'); await wait(desk,200);
ok((await text(desk,'.timeline')).includes('Article draft KB-2 started from this request'),'the ticket gets an internal note about the article');
ok((await desk.evaluate(()=>rulesTriage(D.sets.sample.tickets.find(t=>t.id==='T-1003')).cited_articles.join()))===citedBefore,'triage still cites the same built-in articles after publishing');
await portal.goto(B+'portal/#new'); await wait(portal);
await portal.fill('#rf-subj',subj); await wait(portal,500);
ok((await text(portal,'#rf-sugs')).includes(subj),'the request form suggests the new article');

ok(errs.length===0,'no page errors '+JSON.stringify(errs));
await b.close();})();
