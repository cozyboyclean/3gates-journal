// Runs the real desktop app (Electron) against a stand-in for the Claude API, with HYPOTHETICAL sessions.
// Run: PLAYWRIGHT=/path/to/playwright ELECTRON=/path/to/electron xvfb-run -a node tests/app-test.js
// Optional: SEED=/path/journal.json to try it on another journal file, OUT=/dir for screenshots.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || path.join(os.tmpdir(), 'app-shots'), HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gj-'));
fs.mkdirSync(OUT, { recursive: true });
const { trades, journal } = require('./psych-seed');
const KEY = 'test-key-0123456789abcdefghij';
let mode = 'ok', last = null;
const answer = '```json\n' + JSON.stringify({ headline: 'Clean reads, <b>early</b> exits', focus: { do: 'Hold to target or invalidation.', check: 'No more than one early exit by Friday.' }, worked: [{ text: 'You waited at the level.', trades: ['T1', 'T99'] }], leaked: [{ text: 'You cut the winner.', trades: ['T2'] }], edge: [{ tags: ['state::Balance'], verdict: 'Keep testing', why: 'Too few so far.' }, { tags: ['loc::Nowhere'], verdict: 'Lean in', why: 'x' }], charts: [{ trade: 'T1', text: 'Watch the exit.' }], question: 'What did you expect if you held?' }) + '\n```';
const api = http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { last = { h: q.headers, b: JSON.parse(b) }; const send = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (mode === '401') return send(401, { error: { message: 'invalid x-api-key' } }); if (mode === 'hang') return; if (mode === 'junk') return send(200, { content: [{ type: 'text', text: 'Sorry, here you go' }], stop_reason: 'end_turn', usage: {} });
  send(200, { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: answer }], stop_reason: 'end_turn', usage: { input_tokens: 20000, output_tokens: 3000 } }); }); });
let fail = 0; const chk = (n, ok, i) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${i !== undefined ? ' · ' + JSON.stringify(i) : ''}`); };
(async () => {
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  const seed = process.env.SEED ? fs.readFileSync(process.env.SEED, 'utf8') : JSON.stringify({ app: '3gates-journal', v: 1, settings: {}, trades, journal });
  const env = { ...process.env, XDG_CONFIG_HOME: HOME, HOME, JOURNAL_TEST_API: `http://127.0.0.1:${api.address().port}/v1/messages` };
  const app = await _electron.launch({ executablePath: process.env.ELECTRON, args: ['--no-sandbox', '--password-store=basic', ROOT], env });
  if (process.platform === 'linux') await app.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption(true)); // no keyring on a test machine
  const data = await app.evaluate(({ app }) => app.getPath('userData')); fs.mkdirSync(path.join(data, 'media'), { recursive: true }); fs.writeFileSync(path.join(data, 'journal.json'), seed);
  const pg = await app.firstWindow(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.evaluate(() => { window.onbeforeunload = null; deskTimer = null; }).catch(() => { }); await pg.reload(); await pg.waitForTimeout(900);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 960));
  const shot = async n => { await pg.waitForTimeout(400); await pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
  // sidebar
  const nav = await pg.$$eval('#side .nav', L => L.map(x => x.textContent)); chk('nine pages in the sidebar', nav.length === 9, nav);
  for (const [from, to] of [['diary', 'today'], ['live', 'today'], ['mind', 'dashboard'], ['mental', 'config'], ['calendar', 'trades'], ['gex', 'today'], ['recap', 'reviews'], ['simulator', 'dashboard'], ['gap', 'dashboard'], ['edge', 'dashboard']]) { const v = await pg.evaluate(f => { goto(f); return S.view; }, from); chk(`old page ${from} opens ${to}`, v === to, v); }
  await pg.evaluate(() => { S.sub = {}; G.range = 'all'; goto('dashboard'); }); await shot('dashboard');
  await pg.evaluate(() => { S.sub.tv = 'cal'; const d = S.trades.map(t => t._.date).sort().pop(); S.sub.cal = d.slice(0, 7); goto('trades'); }); await shot('trades-calendar');
  await pg.click('.cal .day.w, .cal .day.l'); chk('calendar day opens Today', await pg.evaluate(() => S.view) === 'today'); await shot('today-past');
  // fresh day
  await pg.click('[data-nav="today"]'); await pg.fill('#day-plan', 'Balance day. Short 7230 if offers refresh, invalid above 7236.');
  await pg.fill('#lv-pivot', '7212'); await pg.click('[data-py="tag"][data-v="fomo"]'); await pg.waitForTimeout(1500);
  const day = await pg.evaluate(() => S.journal[ymd(new Date())]); chk('plan, level and tag typed together are all kept', !!day.plan && day.levels?.pivot === '7212' && day.psy?.ev?.length === 1, day);
  await shot('today');
  // trade form
  await pg.evaluate(() => openTradeForm(null)); const secs = await pg.$$eval('.modal .sec-t', L => L.map(x => x.textContent));
  chk('trade form sections', JSON.stringify(secs) === JSON.stringify(['Trade', 'Entries', 'Exits', 'Screenshots, clips & what they show', 'Playbook: pre-trade qualification', 'Psychology']), secs);
  chk('three psychology questions', new Set(await pg.$$eval('[data-tpsy]', L => L.map(x => x.dataset.tpsy))).size === 3);
  chk('no level box, Gate 3 is order flow', !(await pg.$('[data-pb="level"]')) && /Gate 3 pass · order flow/i.test(await pg.textContent('.modal')) && !/aggression<|· aggression/i.test(await pg.innerHTML('.modal')));
  chk('evidence box shown without a clip', await pg.isVisible('[data-pb="evidence"]')); await shot('trade-form');
  await pg.evaluate(() => { F.shots.push({ file: 'x.mp4', kind: 'video' }); drawForm(); }); chk('evidence box stays with a clip', !!(await pg.$('[data-pb="evidence"]'))); await pg.evaluate(() => { F._added = []; F.shots = []; discardForm(); });
  // clarity
  await pg.evaluate(() => { S.sub.pyOpenA = false; goto('today'); }); await pg.click('[data-dclar="4"]'); await shot('today-clarity');
  await pg.evaluate(() => { openTradeForm(null); }); await pg.fill('#en-0-price', '100'); await pg.fill('[data-ex="0:price"]', '110'); await pg.click('[data-tclar="2"]'); chk('form shows both clarity ratings', /Mostly clear/.test(await pg.textContent('.modal')) && !!(await pg.$('[data-tclar="2"].on')) && !(await pg.$('[data-pbset="pre"]'))); await pg.locator('.pbbox').first().screenshot({ path: `${OUT}/playbook-box.png` });
  await pg.click('[data-act="save-trade"]'); await pg.waitForTimeout(400);
  const cl = await pg.evaluate(() => { const t = S.trades.find(t => t.clarity === 2), g = edgeGroups(), k = [...edgeKeys(t, g)].filter(x => x.startsWith('clar')); return { k, copied: Object.keys(cleanTrade(t)).filter(x => /clar/.test(x)), unrated: pbClassify(t).status }; });
  chk('trade carries the day rating without a copy', cl.k.length === 2 && cl.k[0] === 'clarp::4 · Mostly clear' && cl.k[1] === 'clart::2 · Unclear' && cl.copied.length === 1 && cl.unrated === 'unreviewed', cl);
  await pg.evaluate(() => patchDay(o => { o.clarity = 5; })); chk('changing the day changes its trades', await pg.evaluate(() => clarPre(S.trades.find(t => t.clarity === 2))) === 5);
  chk('compliance no longer needs a written plan, an old No still counts', await pg.evaluate(() => { const t = clone(S.trades.find(t => pbClassify(t).status === 'compliant' || pbClassify(t).status === 'research')); calc(t); const s = pbClassify(t).status; delete t.pb.pre; const a = pbClassify(t).status; t.pb.pre = 'no'; return a === s && pbClassify(t).reasons.includes('Plan not written before entry'); }));
  chk('review prompt includes clarity', await pg.evaluate(() => reviewPrompt(psyMondayOf(psyToday()), 'week', 0).text.includes('"clarityOnTrade":2')));
  await pg.evaluate(() => { S.sub.tv = 'list'; goto('trades'); }); await shot('trades'); console.log('trades table overflow px', await pg.evaluate(() => { const w = $('#view .tbl-wrap'); return w.scrollWidth - w.clientWidth; }));
  // edge
  await pg.evaluate(() => goto('tagedge')); await shot('edge');
  const st = await pg.evaluate(() => { const el = $('[data-eg^="state::"]'); return { n: +el.cells[1].textContent, k: el.dataset.eg }; }); await pg.click(`[data-eg="${st.k}"]`);
  chk('stacking a tag filters the trades', +(await pg.$eval('.kpi .v', e => e.textContent)) === st.n, st); await shot('edge-stacked');
  chk('edge totals match the trades', await pg.evaluate(() => { S.sub.eg = []; const L = closedScoped(), g = edgeGroups(); const a = L.filter(t => edgeKeys(t, g).has('side::Long')).length + L.filter(t => edgeKeys(t, g).has('side::Short')).length; return a === L.length; }));
  // reviews without a key
  await pg.evaluate(() => goto('reviews')); await shot('reviews-empty'); await pg.click('[data-ai="manual"]');
  const prompt = await pg.inputValue('#copybox'); chk('copy path has the prompt', prompt.includes('Reply with only this JSON') && prompt.includes('"T1"'), prompt.length);
  await pg.fill('#ai-paste', 'nope'); await pg.click('[data-ai="paste"]'); chk('bad paste is refused', (await pg.textContent('.modal')).includes("doesn't look like a finished review"));
  await pg.evaluate(() => closeModal());
  // key
  await pg.evaluate(() => goto('config')); await pg.waitForTimeout(200); await pg.fill('#ai-key', KEY); await pg.click('[data-ai="savekey"]'); await pg.waitForTimeout(500);
  const kf = path.join(data, 'claude-key.json'); chk('key saved and not readable in the file', fs.existsSync(kf) && !fs.readFileSync(kf, 'utf8').includes(KEY) && !Buffer.from(JSON.parse(fs.readFileSync(kf)).key, 'base64').toString('latin1').includes(KEY)); chk('key not in the page or journal', !(await pg.content()).includes(KEY) && !fs.readFileSync(path.join(data, 'journal.json'), 'utf8').includes(KEY)); await shot('settings');
  // screenshot on a trade, then review
  await pg.evaluate(async () => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = '#123'; x.fillRect(0, 0, 2400, 1200); const b = await new Promise(r => c.toBlob(r, 'image/png')); const m = await DESK.addMedia({ bytes: await b.arrayBuffer(), ext: 'png' });
    goto('reviews'); const k = S.sub.rvw, t = rvTrades(k, 'week', 'live')[0]; t.shots = [{ file: m.file, note: 'offers refreshing here' }]; saveTrade(t); render(); });
  mode = '401'; await pg.click('[data-ai="run"]'); await pg.waitForTimeout(900); chk('bad key explained', (await pg.textContent('.toast')).includes('did not accept'));
  mode = 'junk'; await pg.click('[data-ai="run"]'); await pg.waitForTimeout(900); chk('unusable answer explained, nothing stored', (await pg.textContent('.toast')).includes('incomplete') && !(await pg.$('.rvw')));
  mode = 'hang'; await pg.click('[data-ai="run"]'); await pg.waitForTimeout(500); await pg.click('[data-ai="stop"]'); await pg.waitForTimeout(500); chk('stop works', (await pg.textContent('.toast')) === 'Stopped' && !!(await pg.$('[data-ai="run"]')));
  mode = 'ok'; await pg.click('[data-ai="run"]'); await pg.waitForSelector('.rvw'); const c = last.b.messages[0].content, img = c.find(x => x.type === 'image');
  chk('request shape', last.h.authorization === 'Bearer ' + KEY && last.h['anthropic-version'] === '2026-10-21' && last.b.model === 'claude-opus-5-6' && !!img && img.source.media_type === 'image/jpeg' && c[c.length - 1].text.includes('offers refreshing here'), { parts: c.map(x => x.type), kb: Math.round(img?.source.data.length / 1024) });
  const txt = await pg.textContent('#view'); chk('review shown as plain text, unknown trades and tags dropped', txt.includes('<b>early</b>') && !txt.includes('Nowhere') && txt.includes('$0.14'), txt.match(/Cost about \S+/)?.[0]); await shot('review');
  await pg.fill('[data-rvans]', 'I expected it to come back on me.'); await pg.fill('#rv-commit', 'Hold.'); await pg.waitForTimeout(1300);
  await pg.reload(); await pg.waitForTimeout(900); const kept = await pg.evaluate(() => { const k = Object.keys(S.journal).find(d => S.journal[d].aiWeek); return { a: S.journal[k].aiWeek.answer, c: S.journal[k].psyWeek?.commit }; }); chk('review, answer and commitment survive a restart', !!kept.a && kept.c === 'Hold.', kept);
  await pg.evaluate(() => { S.sub.rvp = 'month'; goto('reviews'); }); await shot('review-month'); await pg.evaluate(() => { S.sub.rvp = 'share'; render(); }); await shot('share');
  await pg.evaluate(() => { S.settings.theme = 'light'; S.sub.rvp = 'week'; render(); }); await shot('review-light');
  chk('no page errors', !errs.filter(x => !/404|Not Found/.test(x)).length, errs);
  await app.close(); api.close(); console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
