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

/* ---- 5. Linked incidents ---- */
const state=id=>desk.evaluate(i=>Desk.data.state[i],id);
const chips=async()=>(await desk.$$('#queue .inc-chip')).length;
await desk.click('#tab-triage'); await desk.click('#set-seg [data-set="live"]'); await wait(desk,200);
for (let i=0;i<3;i++){ await desk.click('#sim-email'); await wait(desk,200); }
await portal.goto(B+'portal/#new'); await wait(portal);
await portal.fill('#rf-name','Jamie Rivera'); await portal.fill('#rf-email','jamie@rivera.example'); await portal.fill('#rf-subj','New hire cannot open her invite');
await portal.fill('#rf-body','Our new designer says her invite link does not work. Can you resend it?'); await portal.click('#req-form button[type=submit]'); await wait(portal,400); await wait(desk,400);
await desk.click('#queue .qitem[data-id="PH-101"]'); await wait(desk,200);
await desk.click('#detail [data-inc-new]'); await wait(desk,150);
ok((await desk.inputValue('#inc-title'))==='Invite link expired for new hire','a new incident is named after the request by default');
await desk.fill('#inc-title','Invite links expiring early <b>'); await desk.click('#detail [data-inc-create]'); await wait(desk,250);
ok((await chips())===1 && (await text(desk,'#detail .inc-banner')).includes('INC-1') && (await text(desk,'#detail .incident')).includes('Invite links expiring early <b>'),'the request shows its incident in the queue, the banner and the sidebar');
await desk.click('#queue .qitem[data-id="PH-104"]'); await wait(desk,200);
await desk.selectOption('#inc-link','INC-1'); await wait(desk,250);
ok((await chips())===2 && (await text(desk,'#detail .incident')).includes('2 linked requests'),'a second request links to the open incident');
await desk.click('#detail .ctabs [data-mode="all"]'); await wait(desk,150);
ok((await text(desk,'#detail .ctabs [data-mode="all"]')).includes('(2)') && (await desk.inputValue('#cmp')).startsWith('Hi {first name},'),'the composer offers one update for both, starting from a template');
const upd='Hi {first name},\n\nThank you for contacting Pharos. We found the cause and a fix is rolling out now.\n\nBest,\nAlex\nPharos Support';
await desk.fill('#cmp',upd); await desk.click('#detail [data-send-all]:not([data-resolve])'); await wait(desk,300);
let a1=await state('PH-101'), a4=await state('PH-104'), a2=await state('PH-102');
ok(a1.thread.at(-1).text.startsWith('Hi Rachel,') && a4.thread.at(-1).text.startsWith('Hi Jamie,'),'each customer gets the update with their own first name');
ok(a1.status==='progress' && a4.status==='progress' && !!a4.first_response_at,'both move to In progress');
ok(!a2.thread.some(e=>e.who==='agent') && !a2.incident,'a request that is not linked is left alone');
await portal.goto(B+'portal/#request/PH-104'); await wait(portal,500);
const pt=await text(portal,'#req-detail');
ok(pt.includes('a fix is rolling out') && pt.includes('Linked to incident INC-1'),'the customer sees the update and that it is linked to an incident');
ok(!pt.includes('Invite links expiring early') && !pt.includes('Rachel'),'but not the incident title or the other customer');
await desk.click('#queue .qitem[data-id="PH-104"]'); await wait(desk,150);
await desk.click('#detail .ctabs [data-mode="all"]'); await desk.fill('#cmp',upd.replace('rolling out now','live')); await desk.click('#detail [data-send-all][data-resolve]'); await wait(desk,300);
ok((await state('PH-101')).status==='resolved' && (await state('PH-104')).status==='resolved' && (await desk.evaluate(()=>Desk.data.incidents[0].status))==='resolved','Send and resolve incident resolves every linked request and the incident');
await desk.click('#toast-root button'); await wait(desk,300);
ok((await state('PH-101')).status==='progress' && (await state('PH-104')).status==='progress' && (await desk.evaluate(()=>Desk.data.incidents[0].status))==='open','Undo puts them all back');
await desk.click('#detail [data-inc-unlink]'); await wait(desk,250);
ok((await chips())===1 && !(await state('PH-104')).incident,'a request can be unlinked');
await desk.click('#set-seg [data-set="sample"]'); await desk.click('#queue .qitem[data-id="T-1019"]'); await wait(desk,200);
await desk.click('#detail [data-inc-new]'); await desk.click('#detail [data-inc-create]'); await wait(desk,250);
ok((await desk.$$('#detail [data-inc-add]')).length>=1,'similar open requests in the same category are suggested');
await desk.click('#detail [data-inc-add]'); await wait(desk,250);
ok((await chips())===2,'and link with one click');
await desk.evaluate(()=>{ Desk.update(m=>{ for (const t of D.sets.sample.tickets) Desk.ensure(m,t).status='resolved'; }); pickSet('sample'); }); await wait(desk,200);
await desk.click('#reset-queue'); await wait(desk,250);
ok((await chips())===0 && (await desk.evaluate(()=>Desk.data.incidents.filter(i=>i.set==='sample').length))===0 && (await desk.evaluate(()=>Desk.data.incidents.length))===1,'Reset the queue removes that queue\'s incidents and no others');

/* ---- 6. Layout: slim masthead, reply in view, grouped details ---- */
const ui=await ctx.newPage(); ui.on('pageerror',e=>errs.push(String(e)));
const bandH=()=>ui.$eval('.band',e=>e.getBoundingClientRect().height);
await ui.goto(B); await wait(ui,500);
ok((await bandH())>300,'the full masthead shows on first load');
await ui.click('#tab-triage'); await wait(ui,250);
ok((await bandH())<140,'choosing a tab shrinks the masthead: '+Math.round(await bandH())+'px');
await ui.click('#set-seg [data-set="sample"]'); await wait(ui,200);
ok((await ui.$eval('#cmp',e=>e.getBoundingClientRect().top))<900,'the reply box is on screen without scrolling');
ok((await ui.$eval('#detail .verdict',e=>e.getBoundingClientRect().height))<90,'the verdict is a one-line banner');
ok(await ui.$eval('#detail .composer-box',e=>!!e.querySelector('.macro-note')),'the macro note sits inside the reply box');
ok(await ui.$eval('#detail details.triage-details',e=>!e.open && e.textContent.includes('Sentiment')),'triage fields are grouped under a closed Triage details');
ok(await ui.$eval('#detail .issue-side',e=>{const k=[...e.children]; return k.findIndex(x=>x.classList.contains('kb'))<k.findIndex(x=>x.classList.contains('triage-details'));}),'the knowledge base sits above the triage details');
await ui.click('#band-home'); await wait(ui,200);
ok((await bandH())>300,'clicking the product name brings the full masthead back');

/* ---- 7. Phone ---- */
const ph=await ctx.newPage(); ph.on('pageerror',e=>errs.push(String(e))); await ph.setViewportSize({width:390,height:844});
const shown=s=>ph.$eval(s,e=>!!e.offsetParent);
const tiny=()=>ph.evaluate(()=>[...document.querySelectorAll('#triage *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<12).map(e=>e.className||e.tagName).slice(0,6));
await ph.goto(B+'#triage'); await wait(ph,500); await ph.click('#set-seg [data-set="sample"]'); await wait(ph,200);
ok((await shown('#queue')) && !(await shown('#detail')),'on a phone the queue shows on its own');
ok(await ph.$eval('#queue',e=>e.scrollHeight<=e.clientHeight+1),'and it is a plain list with no scroll box of its own');
ok((await ph.$$eval('.qviews button',b=>Math.min(...b.map(x=>x.getBoundingClientRect().height))))>=40,'view filters are at least 40px tall');
let t=await tiny(); ok(t.length===0,'no text under 12px in the queue '+JSON.stringify(t));
await ph.click('#queue .qitem'); await wait(ph,250);
ok(!(await shown('#queue')) && (await shown('#detail')),'tapping a ticket opens it as its own view');
await ph.$eval('#detail details.triage-details',e=>{e.open=true;});
t=await tiny(); ok(t.length===0,'no text under 12px in the ticket '+JSON.stringify(t));
ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=390),'no sideways scroll on the ticket');
await ph.click('#detail [data-backq]'); await wait(ph,200);
ok((await shown('#queue')) && !(await shown('#detail')),'Back to the queue returns to the list');
await ph.goto(B+'#kb'); await wait(ph,400);
ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=390),'no sideways scroll on the Knowledge base tab');
await ph.goto(B+'portal/#articles'); await wait(ph,400);
ok((await ph.evaluate(()=>document.documentElement.scrollWidth<=390)) && (await ph.$$eval('.pnav a',a=>a.length))===4,'the portal nav fits four items on a phone');
await ph.click('#art-list a.art'); await wait(ph,300);
ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=390),'no sideways scroll on a portal article');

/* ---- 8. Fixes from the review pass (a clean browser) ---- */
const ctx2=await b.newContext({viewport:{width:1024,height:800},reducedMotion:'reduce'}); await ctx2.route('**/*workers.dev/**', r=>r.abort());
const d2=await ctx2.newPage(); d2.on('pageerror',e=>errs.push(String(e)));
await d2.goto(B+'#triage'); await wait(d2,500);
ok(await d2.$eval('.tabs',e=>e.scrollWidth<=e.clientWidth+1),'all six tabs fit at 1024px wide');
await d2.click('#set-seg [data-set="live"]'); await wait(d2,200);
for (let i=0;i<2;i++){ await d2.click('#sim-email'); await wait(d2,200); }
await d2.click('#queue .qitem[data-id="PH-101"]'); await wait(d2,200);
await d2.click('#detail [data-inc-new]'); await d2.press('#inc-title','Escape'); await wait(d2,150);
ok(!(await d2.$('#inc-title')) && await d2.evaluate(()=>document.activeElement?.hasAttribute('data-inc-new')),'Escape cancels a new incident and puts focus back on its button');
await d2.click('#detail [data-inc-new]'); await d2.click('#detail [data-inc-create]'); await wait(d2,200);
await d2.click('#queue .qitem[data-id="PH-102"]'); await wait(d2,200); await d2.selectOption('#inc-link','INC-1'); await wait(d2,200);
ok(await d2.$eval('#queue .inc-chip',e=>e.title.length>3),'the incident chip in the queue carries the incident title');
const thread=id=>d2.evaluate(i=>Desk.data.state[i].thread.filter(e=>e.who==='agent').length,id);
await d2.click('#detail .ctabs [data-mode="all"]'); await wait(d2,150);
await d2.click('#detail [data-send-all]:not([data-resolve])'); await wait(d2,250);
ok((await thread('PH-101'))===0 && (await thread('PH-102'))===0,'the untouched template is not sent to everyone');
await d2.evaluate(()=>Desk.update(m=>{ m.state['PH-101'].status='resolved'; m.requests.find(r=>r.id==='PH-102').customer.name='$& Smith'; }));
await d2.click('#queue .qitem[data-id="PH-102"]'); await wait(d2,200); await d2.click('#detail .ctabs [data-mode="all"]'); await wait(d2,150);
await d2.fill('#cmp','Hi {first name},\n\nThank you for contacting Pharos. The fix is on its way.\n\nBest,\nAlex\nPharos Support');
await d2.click('#detail [data-send-all]:not([data-resolve])'); await wait(d2,300);
const st2=await d2.evaluate(()=>({a:Desk.data.state['PH-101'].status,b:Desk.data.state['PH-102'].status,t:Desk.data.state['PH-102'].thread.filter(e=>e.who==='agent').at(-1).text}));
ok(st2.a==='resolved' && st2.b==='progress','an update to all leaves an already resolved request resolved');
ok(st2.t.startsWith('Hi $&,'),'a first name with $ in it is used as written');
await d2.click('#tab-kb'); await d2.click('#kb-new'); await d2.fill('#kbe-title','Gift cards'); await d2.fill('#kbe-body','We do not sell gift cards.');
await d2.click('[data-kbe="cancel"]'); await wait(d2,100);
ok((await text(d2,'[data-kbe="cancel"]'))==='Discard changes?','Cancel asks before throwing away what was typed');
await d2.click('[data-kbe="publish"]'); await wait(d2,250);
await d2.click('[data-kba="edit"]'); await wait(d2,150);
ok((await d2.$$('[data-kbe="publish"]')).length===0 && (await text(d2,'[data-kbe="save"]'))==='Save changes','a published article offers Save changes, not Save draft');
await d2.fill('#kbe-body',''); await d2.click('[data-kbe="save"]'); await wait(d2,150);
ok(!(await d2.$eval('#kbe-err',e=>e.hidden)) && await d2.evaluate(()=>Desk.data.articles[0].body.includes('gift cards')),'a published article cannot be saved empty');
await d2.fill('#kbe-body','We do not sell gift cards yet.'); await d2.click('[data-kbe="save"]'); await wait(d2,200);
ok(await d2.evaluate(()=>Desk.data.articles[0].status==='published' && Desk.data.articles[0].body.endsWith('yet.')),'Save changes keeps it published with the new text');
await d2.setViewportSize({width:390,height:844}); await d2.click('#tab-chat'); await d2.fill('#q','Can I talk to a person?'); await d2.press('#q','Enter'); await wait(d2,500);
await d2.click('[data-open-req]'); await wait(d2,300);
ok(await d2.$eval('#detail',e=>!!e.offsetParent) && !(await d2.$eval('#queue',e=>!!e.offsetParent)),'on a phone, "See the request on the agent desk" opens the ticket itself');

ok(errs.length===0,'no page errors '+JSON.stringify(errs));
await b.close();})();
