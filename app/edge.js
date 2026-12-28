/* ===== Edge: how each tag, and each pair of tags, has done =====
   Reads tags already on executed trades (playbook fields, psychology answers, custom statistics) plus a few worked out
   from the clock and the order of trades. Nothing here is stored or written back to a trade.
   A tag key is `group::label`. S.sub.eg holds the stacked filter, S.sub.em the measure ('usd' | 'r'). */
'use strict';

/* Location names are grouped so "Prior-day VAL" and "Prior-day VAH" can add up. The exact names show once a group is picked. */
const LOC_FAMILY = [[/HVN/i, 'HVN'], [/LVN/i, 'LVN'], [/VWAP/i, 'VWAP'], [/^OR\b|^OR-|opening range/i, 'Opening range'], [/^(OVN|Globex|overnight)/i, 'Overnight levels'], [/^(prior|pd)/i, 'Prior-day value'], [/re-?bid|re-?offer/i, 'Re-bid / re-offer']];
const locFamily = x => (LOC_FAMILY.find(f => f[0].test(x)) || [0, x])[1];
const EDGE_FEW = 5, EDGE_PAIR = 4;

function edgeOrder() { // automatic tags by trade id
  const out = new Map(), by = {};
  for (const t of allTrades('live').filter(t => t._.closed && (G.account === 'all' || t.account === G.account)).sort((a, b) => a._.ts - b._.ts)) {
    const d = by[t._.date] || (by[t._.date] = []); const L = [d.length === 0 ? '1st trade of the day' : d.length === 1 ? '2nd trade of the day' : '3rd or later'];
    if (d.length) L.push(d[d.length - 1] > 0 ? 'After a win' : 'After a loss');
    d.push(t._.pnl); out.set(t.id, L);
  }
  return out;
}
function edgeTime(t) { const s = String(t.entryTime || '').slice(11, 16); return s < '09:30' || s >= '16:00' ? 'Outside RTH' : s < '10:00' ? '9:30–10:00' : s < '11:00' ? '10:00–11:00' : s < '12:00' ? '11:00–12:00' : 'Afternoon'; }
function edgeGroups() {
  const nm = (kind, id) => { const x = pbRef(kind, id); return x ? x.name + (x.status === 'deleted' ? ' (deleted)' : '') : null; };
  const order = edgeOrder();
  return [
    { id: 'clarp', name: 'Clarity before the session', scale: 1, fn: t => clarLabel(clarPre(t)) },
    { id: 'clart', name: 'Clarity on the trade', scale: 1, fn: t => clarLabel(clarLive(t)) },
    { id: 'state', name: 'Market state', read: 1, fn: t => PB_STATES[t.pb?.state] },
    { id: 'loc', name: 'Location', read: 1, fn: t => pbLocs(t.pb).map(locFamily) },
    { id: 'lvl', name: 'Exact level', fn: t => pbLocs(t.pb) },
    { id: 'htf', name: 'Setup', read: 1, fn: t => nm('htf', t.pb?.htf) },
    { id: 'trig', name: 'Trigger', read: 1, fn: t => pbTrigIds(t.pb).map(id => nm('trig', id)) },
    { id: 'rules', name: 'Playbook', fn: t => { const c = pbClassify(t).status; return c === 'unreviewed' ? null : PB_CLASS[c][0]; } },
    { id: 'why', name: 'Why I entered', fn: t => PSY_MOTIVE[t.psy?.motive]?.l },
    { id: 'exit', name: 'Exit', fn: t => ({ sys: 'Systematic', emo: 'Emotional' })[t.psy?.exit] },
    ...S.settings.stats.map(st => ({ id: 'st_' + st.id, name: st.name, fn: t => (t.stats?.[st.id] || []).filter(x => x !== 'None' && x !== 'N/A') })),
    { id: 'side', name: 'Side and market', auto: 1, fn: t => [t.dir === 'short' ? 'Short' : 'Long', t.instrument] },
    { id: 'time', name: 'Time of day', auto: 1, fn: edgeTime },
    { id: 'seq', name: 'Order in the day', auto: 1, fn: t => order.get(t.id) },
  ];
}
function edgeKeys(t, groups) { const s = new Set(); for (const g of groups) for (const v of [].concat(g.fn(t) ?? [])) if (v) s.add(g.id + '::' + v); return s; }
function edgeStat(L) { const w = L.filter(t => t._.pnl > 0).length, rs = L.map(t => t._.r).filter(isNum), net = sum(L.map(t => t._.pnl)); return { n: L.length, w, wr: L.length ? w / L.length : null, net, usd: L.length ? net / L.length : null, r: avg(rs), nr: rs.length }; }
const edgeLabel = k => k.split('::').slice(1).join('::');
const edgeTitle = k => (k.startsWith('clarp::') ? 'Clarity before ' : k.startsWith('clart::') ? 'Clarity on trade ' : '') + edgeLabel(k);

VIEWS.tagedge = {
  html() {
    const all = closedScoped(); if (!all.length) return noData();
    const groups = edgeGroups(); const keys = new Map(all.map(t => [t.id, edgeKeys(t, groups)]));
    const sel = (S.sub.eg || []), m = S.sub.em === 'r' ? 'r' : 'usd', fmt = v => m === 'usd' ? fmtS$(v) : fmtR(v);
    const L = all.filter(t => sel.every(k => keys.get(t.id).has(k))), rest = all.filter(t => !L.includes(t));
    const s = edgeStat(L), so = edgeStat(rest), kept = targetKept(L), mm = metrics(L);
    const agg = new Map(); for (const t of L) for (const k of keys.get(t.id)) { if (!agg.has(k)) agg.set(k, []); agg.get(k).push(t); }
    const val = x => x[m] ?? -1e12; const top = m === 'usd' ? Math.max(1, ...[...agg.values()].filter(x => x.length >= EDGE_FEW).map(x => Math.abs(edgeStat(x).usd))) : 2;
    const row = (label, x, attr, on) => { const v = x[m] ?? 0, w = Math.min(50, Math.abs(v) / top * 50); return `<tr class="click ${x.n < EDGE_FEW ? 'few' : ''} ${on ? 'on' : ''}" ${attr} tabindex="0"><td style="white-space:normal">${esc(label)}</td><td class="r num">${x.n}</td><td class="r num">${pct(x.wr, 0)}</td><td style="width:110px"><div class="bar mid"><i style="${v < 0 ? 'right' : 'left'}:50%;width:${w}%;background:var(--${v < 0 ? 'neg' : 'pos'})"></i></div></td><td class="r num ${cls(x[m])}">${fmt(x[m])}</td></tr>`; };
    const sort = R => R.sort((a, b) => ((a[1].n < EDGE_FEW) - (b[1].n < EDGE_FEW)) || (val(b[1]) - val(a[1])));
    const head = l => `<thead><tr><th>${l}</th><th class="r">Trades</th><th class="r">Win</th><th></th><th class="r">Average</th></tr></thead>`;
    const locOn = sel.some(k => k.startsWith('loc::'));
    const cards = groups.filter(g => g.id !== 'lvl' || locOn).map(g => {
      const R0 = [...agg.entries()].filter(([k]) => k.startsWith(g.id + '::')).map(([k, ts]) => [k, edgeStat(ts)]);
      const R = g.scale ? R0.sort((a, b) => b[0].localeCompare(a[0])) : sort(R0); // a 1-5 scale reads top to bottom
      return R.length ? `<div class="panel"><h2>${esc(g.name)}</h2><table class="edge">${head('Tag')}<tbody>${R.map(([k, x]) => row(edgeLabel(k), x, `data-eg="${esc(k)}"`, sel.includes(k))).join('')}</tbody></table></div>` : '';
    }).filter(Boolean);
    const rk = [...agg.keys()].filter(k => groups.find(g => g.read && k.startsWith(g.id + '::'))); const pairs = [];
    rk.forEach((a, i) => rk.slice(i + 1).forEach(b => { if (a.split('::')[0] === b.split('::')[0]) return; const ts = agg.get(a).filter(t => keys.get(t.id).has(b)); if (ts.length >= EDGE_PAIR) pairs.push([a, b, edgeStat(ts)]); }));
    pairs.sort((a, b) => val(b[2]) - val(a[2])); const P = pairs.length > 10 ? [...pairs.slice(0, 7), ...pairs.slice(-3)] : pairs;
    const tagged = L.filter(t => pbHas(t)).length;
    return `<div class="row between"><div><b style="font-size:17px">${sel.length ? esc(sel.map(edgeTitle).join(' + ')) : 'Every trade you took'}</b><div class="hint">${sel.length ? 'Click a tag again to drop it.' : 'Click tags to stack them and see how that kind of trade does.'}</div></div>
        <div class="row">${sel.length ? '<button class="btn sm" data-egclear="1">Clear</button>' : ''}<div class="seg"><button class="${m === 'usd' ? 'on' : ''}" data-sub="em:usd">Dollars</button><button class="${m === 'r' ? 'on' : ''}" data-sub="em:r">R</button></div></div></div>
      <div class="kpis">
        ${kpi('Trades', s.n, `${tagged} classified`)}
        ${kpi('Win rate', pct(s.wr, 0), `${s.w} of ${s.n}`)}
        ${kpi('Average', fmt(s[m]), m === 'r' ? `${s.nr} have a stop` : 'per trade', cls(s[m]))}
        ${kpi('Net P&L', fmtS$(s.net), '', cls(s.net))}
        ${sel.length ? kpi('Without these tags', fmt(so[m]), `average of the other ${so.n}`, cls(so[m])) : kpi('Profit factor', mm.pf === Infinity ? '∞' : f2(mm.pf))}
        ${kpi('Kept of target', pct(kept.rate, 0), kept.n ? `${kept.n} winners that got there` : 'needs target and best price')}
      </div>
      <p class="hint" style="margin:0">Faded rows have fewer than ${EDGE_FEW} trades. Under about 30, treat a result as a lead to follow, not proof.${s.n - tagged > 0 ? ` ${s.n - tagged} of these trades aren't classified yet, so the playbook tables leave them out.` : ''}</p>
      ${P.length ? `<div class="panel"><h2>State, location, setup and trigger together <small>pairs seen in at least ${EDGE_PAIR} trades, best to worst</small></h2><table class="edge">${head('Pair')}<tbody>${P.map(([a, b, x]) => row(edgeLabel(a) + ' + ' + edgeLabel(b), x, `data-egpair="${esc(a + '|' + b)}"`)).join('')}</tbody></table></div>` : ''}
      <div class="grid g2" style="align-items:start"><div class="stack" style="gap:16px">${cards.filter((_, i) => i % 2 === 0).join('')}</div><div class="stack" style="gap:16px">${cards.filter((_, i) => i % 2).join('')}</div></div>
      ${sel.length ? `<div class="panel"><h2>The trades behind it</h2>${tradeTable([...L].reverse(), true)}</div>` : ''}`;
  }
};
function edgeClick(e) {
  const el = e.target.closest('[data-eg],[data-egpair],[data-egclear]'); if (!el || S.view !== 'tagedge') return;
  const d = el.dataset, cur = S.sub.eg || [], y = window.scrollY;
  if (d.eg) S.sub.eg = cur.includes(d.eg) ? cur.filter(k => k !== d.eg) : [...cur, d.eg];
  else if (d.egpair) S.sub.eg = [...new Set([...cur, ...d.egpair.split('|')])];
  else S.sub.eg = [];
  render(); window.scrollTo(0, d.eg ? y : 0);
}
document.addEventListener('click', edgeClick);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-eg],[data-egpair]')) edgeClick(e); });
