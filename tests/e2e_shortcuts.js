const {chromium}=require('playwright');
// End-to-end check of the agent speed-ups: the / macro picker in the reply box, a shortcut key set per macro in the
// Macro library, and the right-click search on highlighted text with its configurable sites.
// Serve the repo root first:  python -m http.server 8000   then:  node tests/e2e_shortcuts.js
const B=process.env.PHAROS_URL || 'http://localhost:8000/';
const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1360,height:900},reducedMotion:'reduce'});
const errs=[]; await ctx.route('**/*workers.dev/**', r=>r.abort());
const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(String(e)));
const wait=(ms=250)=>p.waitForTimeout(ms), val=()=>p.inputValue('#cmp'), shown=s=>p.$eval(s,e=>!e.hidden && !!e.offsetParent);
const end=()=>p.$eval('#cmp',e=>{e.focus(); e.setSelectionRange(e.value.length,e.value.length);});

/* ---- 1. The / picker ---- */
await p.goto(B+'#triage'); await wait(600); await p.click('#set-seg [data-set="sample"]'); await wait();
await p.click('#queue .qitem[data-id="T-1001"]'); await wait();
const draft=await val();
await end(); await p.keyboard.type(' /'); await wait(150);
ok(!(await p.$eval('#slash',e=>e.hidden)) && (await p.$$('#slash [data-sl]')).length>1,'typing / in the reply opens the macro picker');
await p.keyboard.type('cancel'); await wait(150);
ok((await p.textContent('#slash [data-sl]')).toLowerCase().includes('cancel'),'typing narrows it to matching macros');
await p.keyboard.press('Escape'); await wait(100);
ok((await p.$eval('#slash',e=>e.hidden)) && (await val()).endsWith('/cancel'),'Esc closes the picker and leaves the text alone');
await p.keyboard.press('Backspace'); await p.keyboard.type('l'); await wait(150);
await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await wait(300);
const swapped=await val();
ok(swapped!==draft && swapped.startsWith('Hi ') && !swapped.includes('/cancel') && !swapped.includes('{{'),'Enter replaces an untouched draft with the macro, name filled in');
await p.click('#toast-root button'); await wait(250);
ok((await val()).trim()===draft.trim(),'Undo puts the draft back');
await p.fill('#cmp','Hi Dana,\n\nMy own words first.\n\n'); await end(); await p.keyboard.type('/duplicate'); await wait(150); await p.keyboard.press('Enter'); await wait(300);
const mixed=await val();
ok(mixed.startsWith('Hi Dana,\n\nMy own words first.') && mixed.includes('refunded it in full') && (mixed.match(/Hi /g)||[]).length===1 && !mixed.includes('Pharos Support'),'in a reply already written, only the middle of the macro goes in at the cursor');

/* ---- 2. A shortcut key per macro ---- */
await p.click('#tab-macros'); await wait(); await p.click('#mac-list [data-mac="M01"]'); await wait(150);
await p.selectOption('#mac-key','1'); await wait(200);
ok(await p.evaluate(()=>Desk.data.macroKeys.M01==='1') && (await p.textContent('#mac-list [data-mac="M01"]')).includes('1'),'a macro can be given a shortcut key in the Macro library');
await p.click('#mac-list [data-mac="M02"]'); await wait(150); await p.selectOption('#mac-key','1'); await wait(200);
ok(await p.evaluate(()=>Desk.data.macroKeys.M02==='1' && !Desk.data.macroKeys.M01),'giving the same key to another macro moves it');
await p.click('#tab-triage'); await wait(); await p.click('#queue .qitem[data-id="T-1004"]'); await wait();
const before=await val(), m02=await p.evaluate(()=>MACROS.M02.body.split('\n\n')[1].slice(30,70));
await p.click('#detail h2'); await p.keyboard.press('Alt+Digit1'); await wait(300);
ok((await val())!==before && (await val()).includes(m02),'pressing the key on a ticket puts that macro in the reply');
await end(); await p.keyboard.type(' /'); await wait(150);
ok((await p.textContent('#slash [data-sl]')).includes('M02'),'macros with a key come first in the picker');
await p.keyboard.press('Escape');

/* ---- 3. Highlight, right-click, search ---- */
const pick=s=>p.evaluate(s=>{const n=document.querySelector(s), r=document.createRange(); r.selectNodeContents(n); const g=getSelection(); g.removeAllRanges(); g.addRange(r);},s);
await p.evaluate(()=>getSelection().removeAllRanges()); await p.click('#detail h2',{button:'right'}); await wait(150);
ok(await p.$eval('#ctx',e=>e.hidden),'with nothing highlighted the browser keeps its own menu');
await pick('#detail h2'); const subj=(await p.textContent('#detail h2')).trim();
await p.click('#detail h2',{button:'right'}); await wait(150);
ok(!(await p.$eval('#ctx',e=>e.hidden)) && (await p.textContent('#ctx')).includes('Search the knowledge base') && (await p.textContent('#ctx')).includes('Google'),'right-clicking highlighted text offers the knowledge base and the configured sites');
await p.click('#ctx [data-ctx="kb"]'); await wait(250);
ok(!(await p.$eval('#kb',e=>e.hidden)) && (await p.inputValue('#kb-q'))===subj,'Search the knowledge base opens that tab with the text searched');
await p.click('#tab-triage'); await wait(); await pick('#detail h2'); await p.click('#detail h2',{button:'right'}); await p.click('#ctx [data-ctx="set"]'); await wait(200);
await p.fill('#lk-rows [data-lk="url"][data-i="0"]','javascript:alert(1)//{q}'); await p.click('#lk-form button[type=submit]'); await wait(150);
ok(!(await p.$eval('#lk-err',e=>e.hidden)) && await p.evaluate(()=>Desk.data.lookups===null),'an address that is not http or https is refused');
await p.fill('#lk-rows [data-lk="name"][data-i="0"]','Admin <b>'); await p.fill('#lk-rows [data-lk="url"][data-i="0"]',B+'portal/?find={q}'); await p.click('#lk-form button[type=submit]'); await wait(200);
ok(await p.evaluate(()=>Desk.data.lookups[0].name==='Admin <b>'),'a site of your own can be saved');
await pick('#detail h2'); await p.click('#detail h2',{button:'right'}); await wait(150);
ok((await p.textContent('#ctx')).includes('Search in Admin <b>') && !(await p.$('#ctx b')),'its name shows as text, not HTML');
const [pop]=await Promise.all([ctx.waitForEvent('page'), p.click('#ctx [data-ctx="go"]')]);
ok(pop.url().startsWith(B+'portal/?find=') && decodeURIComponent(pop.url().split('find=')[1])===subj,'choosing it opens the site with the highlighted text filled in');
await pop.close();
await p.evaluate(()=>Desk.update(m=>{m.lookups=[{name:'Bad',url:'javascript:alert(1)//{q}'}];})); await pick('#detail h2'); await p.click('#detail h2',{button:'right'}); await wait(150);
ok(!(await p.textContent('#ctx')).includes('Bad'),'a tampered saved address is never offered');
await p.keyboard.press('Escape'); await wait(100);
ok(await p.$eval('#ctx',e=>e.hidden),'Esc closes the menu');

/* ---- 4. The security policy refuses injected code ---- */
const pwn=await p.evaluate(async()=>{ const s=document.createElement('script'); s.textContent='window.__pwn=1'; document.body.appendChild(s);
  const d=document.createElement('div'); d.innerHTML='<img src="data:image/gif;base64,AAAA" onerror="window.__pwn2=1"><a id="jsl" href="javascript:window.__pwn3=1">x</a>'; document.body.appendChild(d);
  d.querySelector('#jsl').click(); await new Promise(r=>setTimeout(r,300)); return [window.__pwn,window.__pwn2,window.__pwn3]; });
ok(pwn.every(v=>v===undefined),'an injected script, onerror handler and javascript: link are all refused '+JSON.stringify(pwn));

ok(errs.length===0,'no page errors '+JSON.stringify(errs));
await b.close();})();
