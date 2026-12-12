/* ===== Weekly recap: a shareable card of one week's executed trades, drawn on a canvas and saved as PNG =====
   Options live in settings.recap = { money: true, metric: 'pts' | 'R', handle: '', fmt: 'post' | 'story' }.
   Uses executed trades only (allTrades('live')), closed, filtered by the global account selector. */
'use strict';

IC.share = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.6"/>';
(() => { const j = NAV.find(s => s[0] === 'Journal'); if (j && !j[1].some(x => x[0] === 'recap')) j[1].splice(4, 0, ['recap', 'Weekly recap', 'share']); })();
TITLES.recap = 'Weekly recap';

const recapOpt = () => Object.assign({ money: true, metric: 'pts', handle: '', fmt: 'post' }, S.settings.recap || {});
function setRecapOpt(k, v) { S.settings.recap = Object.assign(recapOpt(), { [k]: v }); saveSettings(); }
function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); }
function recapWeekStart() {
  if (S.sub.rw) return parseLT(S.sub.rw);
  // default: this week, or the latest week with trades if this one is empty
  const L = allTrades('live').filter(t => t._.closed); const now = mondayOf(new Date());
  const has = m => L.some(t => t._.date >= ymd(m) && t._.date <= ymd(new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6)));
  if (has(now) || !L.length) return now;
  return mondayOf(parseLT(L.reduce((a, t) => (t._.date > a ? t._.date : a), '0000')));
}
function recapData(mon) {
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const a = ymd(mon), b = ymd(sun);
  const T = allTrades('live').filter(t => t._.closed && t._.date >= a && t._.date <= b && (G.account === 'all' || t.account === G.account)).sort((x, y) => x._.ts - y._.ts);
  const m = metrics(T);
  const inst = new Map();
  for (const t of T) { const k = t.instrument || '—'; if (!inst.has(k)) inst.set(k, []); inst.get(k).push(t); }
  const insts = [...inst.entries()].map(([k, ts]) => ({ sym: k, n: ts.length, won: ts.filter(t => t._.res === 'W').length, pnl: sum(ts.map(t => t._.pnl)), pts: sum(ts.map(t => t._.pts || 0)), r: sum(ts.map(t => t._.r).filter(isNum)) })).sort((x, y) => y.n - x.n);
  const days = [];
  for (let i = 0; i < 7; i++) { const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i); const ts = T.filter(t => t._.date === ymd(d)); if (i < 5 || ts.length) days.push({ d, ts, pnl: sum(ts.map(t => t._.pnl)), r: sum(ts.map(t => t._.r).filter(isNum)) }); }
  return { mon, sun: days[days.length - 1].d, T, m, insts, days, week: isoWeek(mon) };
}

/* ---------- drawing ---------- */
const RC = { bg: '#0b0c10', ink: '#f2efe8', mute: '#8b8f9c', faint: '#3a3d48', pos: '#5fd6a4', neg: '#ff7a59', be: '#9aa0ad', rules: ['#7b7fe8', '#e6a23c', '#e2557b', '#4fb7d9'] };
const RF = { ui: '"Manrope", system-ui, sans-serif', mono: '"JetBrains Mono", ui-monospace, monospace' };
function money(v) { const s = Math.abs(Math.round(v)).toLocaleString('en-US'); return (v < 0 ? '−' : '+') + cur() + s; }
function rr(v) { return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(1) + 'R'; }
function fitText(ctx, txt, font, size, maxW) { let s = size; ctx.font = font.replace('{s}', s); while (ctx.measureText(txt).width > maxW && s > 20) { s -= 4; ctx.font = font.replace('{s}', s); } return s; }
function tracked(ctx, txt, x, y, sp) { for (const ch of txt) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + sp; } return x; }
function drawRecap(cv, D, o) {
  const W = 1080, H = o.fmt === 'story' ? 1920 : 1350, P = 72;
  cv.width = W; cv.height = H; const c = cv.getContext('2d');
  c.fillStyle = RC.bg; c.fillRect(0, 0, W, H);
  // glow across the top
  const glow = [['#3b3f9e', 0.15], ['#7a2f6b', 0.45], ['#a4542a', 0.75], ['#6b5a1e', 1]];
  for (const [col, fx] of glow) { const g = c.createRadialGradient(W * fx, -40, 0, W * fx, -40, 520); g.addColorStop(0, col + 'cc'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(0, 0, W, 560); }
  const fade = c.createLinearGradient(0, 120, 0, 520); fade.addColorStop(0, 'rgba(11,12,16,0)'); fade.addColorStop(1, RC.bg); c.fillStyle = fade; c.fillRect(0, 120, W, 400);
  const story = o.fmt === 'story'; let y = P + 14;
  const fmtD = d => `${MON[d.getMonth()].toUpperCase()} ${d.getDate()}`;
  c.textBaseline = 'alphabetic';
  // header
  c.fillStyle = RC.ink; c.font = `500 22px ${RF.mono}`;
  tracked(c, `WEEK ${D.week}  /  ${fmtD(D.mon)} – ${fmtD(D.sun)}`, P, y, 2.5);
  if (o.handle) { c.font = `500 22px ${RF.mono}`; c.fillStyle = RC.mute; const h = o.handle.trim(); const w = c.measureText(h).width + h.length * 2.5; tracked(c, h, W - P - w, y, 2.5); }
  y += story ? 140 : 96;
  c.fillStyle = RC.ink; c.font = `300 64px ${RF.ui}`; c.fillText('the week', P - 2, y);
  // headline number
  const net = o.money ? money(D.m.net) : rr(D.m.totalR || 0);
  y += story ? 250 : 215;
  const hs = fitText(c, net, `800 {s}px ${RF.ui}`, story ? 230 : 180, W - 2 * P); c.font = `800 ${hs}px ${RF.ui}`;
  c.fillStyle = RC.ink; c.fillText(net, P - 6, y);
  y += 56; c.font = `500 22px ${RF.mono}`; c.fillStyle = RC.ink;
  const sub = [o.money ? `AFTER ${cur()}${Math.round(D.m.fees).toLocaleString('en-US')} FEES` : `EXPECTANCY ${rr(D.m.expR || 0).replace('R', 'R / TRADE')}`, `${D.m.n} TRADE${D.m.n === 1 ? '' : 'S'}`, `${Math.round((D.m.wr || 0) * 100)}% WIN`].join('  ·  ');
  tracked(c, sub, P, y, 2.5);
  // instrument cards (up to 4)
  y += story ? 110 : 84;
  const cards = D.insts.slice(0, 4); const gap = 28, cw = cards.length ? (W - 2 * P - gap * (cards.length - 1)) / cards.length : 0;
  cards.forEach((k, i) => {
    const x = P + i * (cw + gap); c.fillStyle = RC.rules[i % RC.rules.length]; c.fillRect(x, y, cw, 3);
    c.fillStyle = RC.ink; c.font = `600 22px ${RF.mono}`; tracked(c, k.sym, x, y + 46, 2);
    const big = o.metric === 'R' ? (k.r < 0 ? '−' : '+') + Math.abs(k.r).toFixed(1) : (k.pts < 0 ? '−' : '+') + (Math.abs(k.pts) >= 100 ? Math.round(Math.abs(k.pts)) : +Math.abs(k.pts).toFixed(2));
    const val = o.metric === 'R' ? k.r : k.pts; const bs = fitText(c, big, `500 {s}px ${RF.ui}`, cards.length > 3 ? 64 : 76, cw - 70);
    c.font = `500 ${bs}px ${RF.ui}`; c.fillStyle = val < 0 ? RC.neg : RC.ink; c.fillText(big, x - 2, y + 46 + bs + 8);
    const bw = c.measureText(big).width; c.font = `500 20px ${RF.mono}`; c.fillStyle = RC.mute; c.fillText(o.metric === 'R' ? 'R' : 'PTS', x + bw + 10, y + 46 + bs + 8);
    c.font = `400 18px ${RF.mono}`; c.fillStyle = RC.mute;
    const parts = [...(o.money ? [money(k.pnl)] : []), `${k.n} TRADE${k.n === 1 ? '' : 'S'}`, `${k.won} WON`];
    tracked(c, parts.join(' · '), x, y + 46 + bs + 48, 1);
  });
  y += cards.length ? 240 : 40;
  // curve
  c.font = `500 20px ${RF.mono}`; c.fillStyle = RC.mute;
  tracked(c, o.money ? 'P&L CURVE BY TRADE  /  DOLLARS, AFTER FEES' : 'R CURVE BY TRADE', P, y, 2.5);
  const cy0 = y + 40, chH = story ? 620 : 250, cx0 = P + 58, cw2 = W - 2 * P - 58;
  const vals = [0]; let acc = 0; for (const t of D.T) { acc += o.money ? t._.pnl : (t._.r || 0); vals.push(acc); }
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
  const X = i => cx0 + (vals.length > 1 ? (i / (vals.length - 1)) * cw2 : cw2 / 2), Y = v => cy0 + 30 + (1 - (v - lo) / span) * (chH - 60);
  // day separators + labels
  let idx = 0; const dayMarks = [];
  D.days.forEach(dd => { const from = idx; idx += dd.ts.length; if (dd.ts.length) dayMarks.push({ d: dd.d, from, to: idx }); });
  c.strokeStyle = RC.faint; c.lineWidth = 1.5;
  dayMarks.forEach((mk, i) => { if (i > 0) { const xx = X(mk.from + 0.5); c.beginPath(); c.moveTo(xx, cy0); c.lineTo(xx, cy0 + chH); c.stroke(); } });
  c.setLineDash([4, 6]); c.beginPath(); c.moveTo(cx0, Y(0)); c.lineTo(cx0 + cw2, Y(0)); c.stroke(); c.setLineDash([]);
  c.font = `500 18px ${RF.mono}`; c.fillStyle = RC.mute; c.fillText(o.money ? cur() + '0' : '0R', P, Y(0) + 6);
  if (vals.length > 1) {
    const area = c.createLinearGradient(0, cy0, 0, cy0 + chH); area.addColorStop(0, 'rgba(110,104,220,0.38)'); area.addColorStop(1, 'rgba(110,104,220,0.02)');
    c.beginPath(); c.moveTo(X(0), Y(0)); vals.forEach((v, i) => c.lineTo(X(i), Y(v))); c.lineTo(X(vals.length - 1), Y(lo)); c.lineTo(X(0), Y(lo)); c.closePath(); c.fillStyle = area; c.fill();
    c.beginPath(); vals.forEach((v, i) => (i ? c.lineTo(X(i), Y(v)) : c.moveTo(X(i), Y(v)))); c.strokeStyle = RC.ink; c.lineWidth = 3.5; c.lineJoin = 'round'; c.stroke();
    D.T.forEach((t, i) => { c.beginPath(); c.arc(X(i + 1), Y(vals[i + 1]), 6, 0, Math.PI * 2); c.fillStyle = t._.res === 'W' ? RC.pos : t._.res === 'L' ? RC.neg : RC.be; c.fill(); c.lineWidth = 2.5; c.strokeStyle = RC.bg; c.stroke(); });
    const ex = X(vals.length - 1), ey = Y(vals[vals.length - 1]);
    c.beginPath(); c.arc(ex, ey, 11, 0, Math.PI * 2); c.strokeStyle = RC.ink; c.lineWidth = 3; c.stroke();
    // final figure sits above the chart, right-aligned, so it never covers the line
    c.font = `600 26px ${RF.mono}`; c.fillStyle = RC.ink; const lab = o.money ? money(vals[vals.length - 1]) : rr(vals[vals.length - 1]); const lw = c.measureText(lab).width;
    c.fillText(lab, W - P - lw, cy0 - 4);
  } else { c.font = `500 26px ${RF.ui}`; c.fillStyle = RC.mute; c.fillText('No closed trades this week', cx0, cy0 + chH / 2); }
  c.font = `500 18px ${RF.mono}`; c.fillStyle = RC.mute;
  dayMarks.forEach(mk => { const xx = (X(mk.from + 0.5) + X(mk.to + 0.5)) / 2; const s = WD[mk.d.getDay()].toUpperCase(); c.fillText(s, Math.max(cx0, Math.min(W - P - 40, xx - c.measureText(s).width / 2)), cy0 + chH + 30); });
  // daily totals
  y = cy0 + chH + (story ? 130 : 80);
  const cols = D.days.length, dw = (W - 2 * P - 24 * (cols - 1)) / cols;
  D.days.forEach((dd, i) => {
    const x = P + i * (dw + 24); c.fillStyle = RC.faint; c.fillRect(x, y, dw, 1.5);
    c.font = `500 18px ${RF.mono}`; c.fillStyle = RC.mute; tracked(c, `${WD[dd.d.getDay()].toUpperCase()} ${dd.d.getDate()}`, x, y + 32, 1.5);
    const v = dd.ts.length ? (o.money ? money(dd.pnl) : rr(dd.r)) : '—';
    const s2 = fitText(c, v, `500 {s}px ${RF.ui}`, cols > 5 ? 38 : 46, dw); c.font = `500 ${s2}px ${RF.ui}`;
    c.fillStyle = !dd.ts.length ? RC.mute : (o.money ? dd.pnl : dd.r) < 0 ? RC.neg : RC.ink; c.fillText(v, x - 1, y + 32 + s2 + 10);
    c.font = `400 17px ${RF.mono}`; c.fillStyle = RC.mute; tracked(c, `${dd.ts.length} TRADE${dd.ts.length === 1 ? '' : 'S'}`, x, y + 32 + s2 + 44, 1.5);
  });
}

/* ---------- view ---------- */
VIEWS.recap = {
  html() {
    const o = recapOpt(); const mon = recapWeekStart(); const D = recapData(mon);
    const prev = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7), next = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7);
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(o[k]) === String(v) ? 'on' : ''}" data-rcopt="${k}" data-val="${v}">${l}</button>`).join('')}</div>`;
    return `<div class="recap">
      <div class="panel recap-stage"><canvas id="recap-cv" aria-label="Weekly recap image"></canvas></div>
      <div class="panel stack recap-side">
        <div class="row between"><button class="btn sm" data-rcweek="${ymd(prev)}" aria-label="Previous week">‹</button><b>Week ${D.week} · ${MON[mon.getMonth()]} ${mon.getDate()} – ${MON[D.sun.getMonth()]} ${D.sun.getDate()}</b><button class="btn sm" data-rcweek="${ymd(next)}" aria-label="Next week">›</button></div>
        <p class="hint" style="margin:0">${D.m.n} executed trade${D.m.n === 1 ? '' : 's'} this week${G.account !== 'all' ? ' in the selected account' : ' across all accounts'}. Backtest and missed trades are left out.</p>
        <div class="f"><label>Show money</label>${seg('money', [['true', 'Dollars'], ['false', 'R only']])}</div>
        <div class="f"><label>Instrument totals in</label>${seg('metric', [['pts', 'Points'], ['R', 'R']])}</div>
        <div class="f"><label>Size</label>${seg('fmt', [['post', 'Post 4:5'], ['story', 'Story 9:16']])}</div>
        <div class="f"><label for="rc-handle">Handle on the card</label><input class="inp" id="rc-handle" data-rchandle="1" value="${esc(o.handle)}" placeholder="@yourhandle"></div>
        <div class="row"><button class="btn pri" data-act="recap-save">Save image</button><button class="btn" data-act="recap-copy">Copy image</button></div>
        <p class="hint" style="margin:0">Saves a PNG ready to post. "R only" hides every dollar figure.</p>
      </div></div>`;
  },
  after() {
    const cv = $('#recap-cv'); if (!cv) return;
    const o = recapOpt(), D = recapData(recapWeekStart());
    const go = () => drawRecap(cv, D, o);
    go();
    if (document.fonts && document.fonts.load) Promise.all(['300 64px Manrope', '800 200px Manrope', '500 22px "JetBrains Mono"'].map(f => document.fonts.load(f))).then(go, go);
  }
};
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-rcopt],[data-rcweek],[data-act="recap-save"],[data-act="recap-copy"]'); if (!el || S.view !== 'recap') return;
  const d = el.dataset;
  if (d.rcopt) { setRecapOpt(d.rcopt, d.val === 'true' ? true : d.val === 'false' ? false : d.val); return render(); }
  if (d.rcweek) { S.sub.rw = d.rcweek; return render(); }
  e.stopImmediatePropagation();
  const cv = $('#recap-cv'); if (!cv) return;
  const D = recapData(recapWeekStart()); const name = `week-${D.week}-${ymd(D.mon)}.png`; const url = cv.toDataURL('image/png');
  if (d.act === 'recap-save') {
    if (DESK && DESK.saveImage) { try { const p = await DESK.saveImage(name, url); if (p) toast('Saved ' + p.split(/[\\/]/).pop()); } catch (err) { toast('Could not save: ' + err.message); } return; }
    try { if (!Store.downloads && window.claude?.use) Store.downloads = await claude.use('downloads'); if (Store.downloads) { const blob = await (await fetch(url)).blob(); await Store.downloads.save({ filename: name, data: blob }); return; } } catch (err) { if (err && err.code === 'declined') return; }
    openModal(`<div class="modal"><div class="mhead"><h3>${esc(name)}</h3><button class="btn ghost" data-act="close">Close</button></div><div class="mbody"><p class="hint">Saving isn't available here. Right-click the image and choose "Save image as".</p><img src="${url}" alt="Weekly recap" style="max-height:70vh;align-self:center;border-radius:8px"></div></div>`);
    return;
  }
  if (DESK && DESK.copyImage) { try { await DESK.copyImage(url); toast('Image copied. Paste it into your post.'); } catch (err) { toast('Could not copy: ' + err.message); } return; }
  try { const blob = await new Promise(r => cv.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied. Paste it into your post.'); }
  catch (err) { toast("Copying images isn't allowed here. Use Save image instead."); }
}, true);
document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.rchandle) { setRecapOpt('handle', e.target.value.trim()); if (S.view === 'recap') render(); } });
