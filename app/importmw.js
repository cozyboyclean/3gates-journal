/* ===== MotiveWave executions import =====
   MotiveWave exports one row per fill: Account, "Order ID", Underlying, Symbol, Exchange, Time, Action (BOT/SLD), Quantity, Price, "Fill Id".
   Fills are grouped by account + underlying and walked in time order; a trade runs from flat back to flat.
   Fills that add to the position become entries (layered entries), fills that reduce it become exits (partials).
   A fill that flips the position is split: the closing part ends one trade, the rest opens the next.
   A position still open at the end of the file is left out. Each trade gets `imp = { src: 'motivewave', key }`
   (account + underlying + first fill's order id and time) so importing an overlapping file skips trades already there. */
'use strict';

/* point value, tick, typical round-trip fee per contract — used only to add instruments the journal doesn't have yet */
const FUT_SPECS = {
  ES: [50, 0.25, 4.5], MES: [5, 0.25, 1.5], NQ: [20, 0.25, 4.5], MNQ: [2, 0.25, 1.5], YM: [5, 1, 4.5], MYM: [0.5, 1, 1.5],
  RTY: [50, 0.1, 4.5], M2K: [5, 0.1, 1.5], CL: [1000, 0.01, 4.5], MCL: [100, 0.01, 1.5], NG: [10000, 0.001, 4.5],
  GC: [100, 0.1, 4.5], MGC: [10, 0.1, 1.5], SI: [5000, 0.005, 4.5], SIL: [1000, 0.005, 1.5], HG: [25000, 0.0005, 4.5],
  ZN: [1000, 0.015625, 3], ZB: [1000, 0.03125, 3], ZF: [1000, 0.0078125, 3], '6E': [125000, 0.00005, 4.5], '6J': [12500000, 0.0000005, 4.5],
};
const MW_COLS = ['account', 'order id', 'underlying', 'symbol', 'time', 'action', 'quantity', 'price'];
function isMWExec(hdr) { const h = (hdr || []).map(x => String(x).trim().toLowerCase()); return MW_COLS.every(c => h.includes(c)); }
function mwTime(s) {
  // "12/10/2026 10:00:52.362-0500" -> local datetime string the journal uses
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*([+-]\d{2}):?(\d{2})?$/.exec(String(s).trim());
  if (!m) { const d = new Date(s); return isNaN(d) ? null : { ms: d.getTime(), lt: lt(d) }; }
  const iso = `${m[3]}-${pad(+m[1])}-${pad(+m[2])}T${pad(+m[4])}:${m[5]}:${m[6]}.${(m[7] || '0').padEnd(3, '0').slice(0, 3)}${m[8]}:${m[9] || '00'}`;
  const d = new Date(iso); return isNaN(d) ? null : { ms: d.getTime(), lt: lt(d) };
}
function mwParse(rows) {
  const h = rows[0].map(x => String(x).trim().toLowerCase()); const ix = k => h.indexOf(k);
  const fills = []; let bad = 0;
  for (const r of rows.slice(1)) {
    const t = mwTime(r[ix('time')]), q = Math.abs(parseFloat(r[ix('quantity')])), px = parseFloat(String(r[ix('price')]).replace(/,/g, ''));
    const act = String(r[ix('action')] || '').trim().toUpperCase();
    if (!t || !isFinite(q) || !q || !isFinite(px) || !/^(BOT|BUY|B|SLD|SELL|S)/.test(act)) { if (r.some(x => String(x).trim())) bad++; continue; }
    fills.push({ acct: String(r[ix('account')] || '').trim(), oid: String(r[ix('order id')] || '').trim(), und: String(r[ix('underlying')] || r[ix('symbol')] || '').trim().toUpperCase(), sym: String(r[ix('symbol')] || '').trim(), ms: t.ms, time: t.lt, side: /^(BOT|BUY|B)/.test(act) ? 1 : -1, q, px });
  }
  return { fills, bad };
}
function mwTrades(fills) {
  const groups = new Map();
  for (const f of fills) { const k = f.acct + '|' + f.und; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  const trades = [], open = [];
  for (const [, fs] of groups) {
    fs.sort((a, b) => a.ms - b.ms || (a.oid < b.oid ? -1 : 1));
    let pos = 0, cur = null;
    for (const f of fs) {
      let q = f.q;
      while (q > 1e-9) {
        if (pos === 0) { cur = { acct: f.acct, und: f.und, sym: f.sym, dir: f.side > 0 ? 'long' : 'short', ent: [], ex: [], first: f }; }
        const sameWay = Math.sign(pos) === f.side || pos === 0;
        if (sameWay) { cur.ent.push({ price: f.px, size: q, time: f.time }); pos += f.side * q; q = 0; }
        else { const close = Math.min(q, Math.abs(pos)); cur.ex.push({ price: f.px, size: close, time: f.time }); pos += f.side * close; q -= close; if (Math.abs(pos) < 1e-9) { pos = 0; trades.push(cur); cur = null; } }
      }
    }
    if (cur) open.push(cur);
  }
  return { trades: trades.sort((a, b) => a.first.ms - b.first.ms), open };
}
const mwKey = c => `mw:${c.acct}:${c.und}:${c.first.oid}:${c.first.time}`;
function mwBuild(rows) {
  const { fills, bad } = mwParse(rows); const { trades, open } = mwTrades(fills);
  const have = new Set(S.trades.filter(t => t.imp && t.imp.key).map(t => t.imp.key));
  const accts = [...new Set(fills.map(f => f.acct))];
  const map = {}; const saved = S.settings.importMap || {};
  for (const a of accts) { const j = saved[a] && S.settings.accounts.find(x => x.id === saved[a]) ? saved[a] : (S.settings.accounts.find(x => (x.broker || '').includes(a) || (x.name || '').includes(a))?.id || '__new'); map[a] = j; }
  return { fills: fills.length, bad, trades: trades.map(c => Object.assign(c, { key: mwKey(c), dupe: have.has(mwKey(c)) })), open, accts, map, book: IMP.book || 'live' };
}
function mwToTrade(c, account) {
  const sp = FUT_SPECS[c.und]; const ins = S.settings.instruments.find(i => i.sym === c.und);
  const fee = ins ? (ins.fee || 0) : sp ? sp[2] : 0;
  const size = sum(c.ent.map(e => e.size)); const entry = +(sum(c.ent.map(e => e.price * e.size)) / size).toFixed(6);
  const t = { id: uid(), account, instrument: c.und, dir: c.dir, entryTime: c.ent[0].time, entry, size, stop: null, target: null,
    exits: c.ex.map(e => ({ price: e.price, size: e.size, time: e.time })), fees: +(size * fee).toFixed(2), setup: '', mfe: null, mae: null,
    stats: {}, comments: { pre: [], entry: [], mgmt: [], exit: [] }, notes: '', shots: [], imp: { src: 'motivewave', key: c.key, symbol: c.sym, acct: c.acct } };
  if (c.ent.length > 1) t.entries = c.ent.map(e => ({ price: e.price, size: e.size, time: e.time }));
  return t;
}
function mwPreviewTrade(c) {
  // price the preview with the standard specs of instruments that only get added on import
  const L = S.settings.instruments; const tmp = !L.some(i => i.sym === c.und) && FUT_SPECS[c.und];
  if (tmp) L.push({ sym: c.und, pv: FUT_SPECS[c.und][0], tick: FUT_SPECS[c.und][1], fee: FUT_SPECS[c.und][2] });
  try { return calc(mwToTrade(c, 'preview')); } finally { if (tmp) L.splice(L.findIndex(i => i.sym === c.und), 1); }
}
function mwDrawImport() {
  const M = IMP.mw; const fresh = M.trades.filter(c => !c.dupe); const known = new Set(S.settings.instruments.map(i => i.sym));
  const newInst = [...new Set(fresh.map(c => c.und))].filter(u => !known.has(u));
  const unknown = newInst.filter(u => !FUT_SPECS[u]);
  const P = fresh.map(mwPreviewTrade); const net = sum(P.map(t => t._.pnl || 0));
  openModal(`<div class="modal"><div class="mhead"><h3>Import MotiveWave executions</h3><button class="btn ghost" data-act="close">Close</button></div>
    <div class="mbody">
      <div class="banner"><span><b>${M.fills}</b> fills grouped into <b>${M.trades.length}</b> trades${M.trades.length - fresh.length ? ` · <b>${M.trades.length - fresh.length}</b> already in your journal and will be skipped` : ''}${M.open.length ? ` · ${M.open.length} position${M.open.length > 1 ? 's' : ''} still open at the end of the file left out` : ''}${M.bad ? ` · ${M.bad} unreadable row${M.bad > 1 ? 's' : ''} ignored` : ''}.</span></div>
      <div class="fgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        ${M.accts.map(a => `<div class="f"><label>MotiveWave account ${esc(a)} goes to</label><select class="sel" data-mwacc="${esc(a)}">${S.settings.accounts.map(x => `<option value="${esc(x.id)}" ${M.map[a] === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="__new" ${M.map[a] === '__new' ? 'selected' : ''}>New account: ${esc(a)}</option></select></div>`).join('')}
        <div class="f"><label>Import as</label><select class="sel" data-mwbook="1">${Object.entries(BOOKS).map(([k, l]) => `<option value="${k}" ${M.book === k ? 'selected' : ''}>${l} trades</option>`).join('')}</select></div>
      </div>
      ${newInst.length ? `<p class="hint" style="margin:0">${newInst.filter(u => FUT_SPECS[u]).length ? `New instrument${newInst.length > 1 ? 's' : ''} added with standard contract specs: <b>${newInst.filter(u => FUT_SPECS[u]).join(', ')}</b> (check fees in Settings → Instruments). ` : ''}${unknown.length ? `<b>${unknown.join(', ')}</b> isn't a contract the journal knows, so its P&L will be off until you set its point value in Settings → Instruments.` : ''}</p>` : ''}
      <div class="tbl-wrap"><table><thead><tr><th>Entry</th><th>Instr.</th><th>Side</th><th class="r">Contracts</th><th class="r">Fills</th><th class="r">Avg entry</th><th class="r">Avg exit</th><th class="r">P&L</th><th></th></tr></thead><tbody>
      ${M.trades.map(c => { const t = mwPreviewTrade(c); return `<tr class="${c.dupe ? 'faint' : ''}"><td>${fmtDate(t.entryTime, true)}</td><td><b>${esc(c.und)}</b></td><td><span class="pill ${c.dir}">${c.dir === 'long' ? 'Long' : 'Short'}</span></td><td class="r num">${t._.size}</td><td class="r num">${c.ent.length} in · ${c.ex.length} out</td><td class="r num">${+t.entry.toFixed(4)}</td><td class="r num">${isNum(t._.avgExit) ? +t._.avgExit.toFixed(4) : '—'}</td><td class="r num ${cls(t._.pnl)}">${fmtS$(t._.pnl, 2)}</td><td>${c.dupe ? 'Already imported' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="hint" style="margin:0">Net of estimated fees: <b class="num ${cls(net)}">${fmtS$(net, 2)}</b>. Imported trades arrive <b>Not classified</b>: add setup, location, trigger, gates and your stop afterwards. Times are converted to this computer's time zone.</p>
    </div>
    <div class="mfoot"><button class="btn ghost" data-act="imp-restart">Choose another file</button><button class="btn pri" data-act="imp-go" ${fresh.length ? '' : 'disabled'}>${fresh.length ? `Import ${fresh.length} trade${fresh.length > 1 ? 's' : ''}` : 'Nothing new to import'}</button></div></div>`);
}
function mwImport() {
  const M = IMP.mw; const fresh = M.trades.filter(c => !c.dupe); if (!fresh.length) return;
  const s = S.settings; s.importMap = s.importMap || {};
  for (const a of M.accts) {
    if (M.map[a] === '__new') { const id = 'acc_' + uid(); s.accounts.push({ id, name: a, broker: 'MotiveWave · ' + a, start: 50000, txns: [] }); M.map[a] = id; }
    s.importMap[a] = M.map[a];
  }
  for (const u of new Set(fresh.map(c => c.und))) if (!s.instruments.some(i => i.sym === u) && FUT_SPECS[u]) { const [pv, tick, fee] = FUT_SPECS[u]; s.instruments.push({ sym: u, pv, tick, fee }); }
  saveSettings();
  for (const c of fresh) { const t = mwToTrade(c, M.map[c.acct]); if (M.book && M.book !== 'live') t.kind = M.book; saveTrade(calc(t)); }
  closeModal(); IMP = null; S.showDemo = false;
  toast(`Imported ${fresh.length} trade${fresh.length > 1 ? 's' : ''} from MotiveWave`); render();
}
document.addEventListener('change', e => {
  const d = e.target.dataset || {}; if (!IMP || !IMP.mw) return;
  if (d.mwacc) { IMP.mw.map[d.mwacc] = e.target.value; return mwDrawImport(); }
  if (d.mwbook) { IMP.mw.book = e.target.value; return mwDrawImport(); }
});
