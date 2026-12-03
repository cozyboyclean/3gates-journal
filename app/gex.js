/* ===== GEX levels: logged in pre-market prep, graded after the session, accuracy tracked over time =====
   Day field:  S.journal[date].gex = [{ id, type: 'call' | 'put' | 'zero' | 'other', price, hit, react, pts, note }]
               hit / react are 'yes' | 'no' | undefined (not reviewed yet). react only counts when hit === 'yes'.
   Writes go through patchDay (forms.js) so the rest of the day (plan, levels, psy...) is kept. */
'use strict';

const GEX_TYPES = { call: 'Call wall', put: 'Put wall', zero: 'Zero gamma / HVL', other: 'Other GEX level' };
const gexList = j => (j && Array.isArray(j.gex) ? j.gex : []);
const gexFilled = g => g && String(g.price ?? '').trim() !== '';
const gexStarter = () => [{ id: 'gx' + uid(), type: 'call' }, { id: 'gx' + uid(), type: 'put' }];

/* nav + title (views.js owns NAV / IC / TITLES) */
IC.gexi = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>';
(() => { const an = NAV.find(s => s[0] === 'Analytics'); if (an && !an[1].some(x => x[0] === 'gex')) an[1].splice(2, 0, ['gex', 'GEX levels', 'gexi']); })();
TITLES.gex = 'GEX level accuracy';

/* ---------- daily journal section ---------- */
function gexSeg(i, key, val, disabled) {
  return `<div class="seg gxseg">${[['yes', 'Yes'], ['no', 'No']].map(([k, l]) => `<button class="${val === k ? 'on ' + k : ''}" data-gxset="${i}:${key}" data-val="${k}" ${disabled ? 'disabled' : ''} aria-pressed="${val === k}">${l}</button>`).join('')}</div>`;
}
function gexSection(j) {
  const L = gexList(j).length ? gexList(j) : gexStarter();
  return `<div class="f"><div class="row between"><label>GEX levels</label><span class="hint">Log them before the open. After the session, mark whether price traded into each one and whether it reacted.</span></div>
    <div class="gexwrap"><div class="gexhead" aria-hidden="true"><span>Level</span><span>Price</span><span>Traded into?</span><span>Reaction?</span><span>Reaction (pts)</span><span>Note</span><span></span></div>
    ${L.map((g, i) => `<div class="gexrow ${g.type}">
      <select class="sel" data-gx="${i}:type" aria-label="Level type">${Object.entries(GEX_TYPES).map(([k, l]) => `<option value="${k}" ${g.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="inp num" data-gx="${i}:price" inputmode="decimal" autocomplete="off" value="${esc(g.price ?? '')}" placeholder="Price" aria-label="Price">
      <div><span class="gxl">Traded into?</span>${gexSeg(i, 'hit', g.hit, false)}</div>
      <div><span class="gxl">Reaction?</span>${gexSeg(i, 'react', g.react, g.hit !== 'yes')}</div>
      <input class="inp num" data-gx="${i}:pts" inputmode="decimal" value="${esc(g.pts ?? '')}" placeholder="pts" aria-label="Reaction size in points" ${g.react === 'yes' ? '' : 'disabled'}>
      <input class="inp" data-gx="${i}:note" value="${esc(g.note || '')}" placeholder="Note" aria-label="Note">
      <button class="btn sm ghost" data-gxdel="${i}" aria-label="Remove level">Remove</button></div>`).join('')}
    <div class="row"><button class="btn sm" data-gxadd="call">${icon('plus')}Call wall</button><button class="btn sm" data-gxadd="put">${icon('plus')}Put wall</button><button class="btn sm" data-gxadd="zero">${icon('plus')}Zero gamma</button><button class="btn sm" data-gxadd="other">${icon('plus')}Other level</button></div></div></div>`;
}
/* edit the day's list; untouched starter rows become real on first edit */
function gexPatch(mut, delay) {
  patchDay(o => { let L = gexList(o).map(g => Object.assign({}, g)); if (!L.length) L = gexStarter(); mut(L); o.gex = L; }, delay);
}
function gexRerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
document.addEventListener('click', e => {
  const el = e.target.closest('[data-gxset],[data-gxdel],[data-gxadd]'); if (!el || S.view !== 'diary') return;
  const d = el.dataset;
  if (d.gxset) {
    const [i, k] = d.gxset.split(':');
    gexPatch(L => { const g = L[+i]; if (!g) return; g[k] = g[k] === d.val ? undefined : d.val; if (!g[k]) delete g[k];
      if (k === 'hit' && g.hit !== 'yes') { delete g.react; delete g.pts; }
      if (k === 'react' && g.react !== 'yes') delete g.pts; }, 0);
    return gexRerender();
  }
  if (d.gxdel != null) { gexPatch(L => { L.splice(+d.gxdel, 1); }, 0); return gexRerender(); }
  if (d.gxadd) { gexPatch(L => { L.push({ id: 'gx' + uid(), type: d.gxadd }); }, 0); return gexRerender(); }
});
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.gx) return;
  const [i, k] = el.dataset.gx.split(':'); const v = el.value;
  gexPatch(L => { const g = L[+i]; if (!g) return; if (String(v).trim()) g[k] = v; else delete g[k]; }, el.tagName === 'SELECT' ? 0 : 700);
  if (el.tagName === 'SELECT') { const row = el.closest('.gexrow'); if (row) row.className = 'gexrow ' + v; }
});

/* ---------- read-only levels for the Live session page ---------- */
function liveLevelsPanel(date) {
  const j = S.journal[date] || {}; const L = j.levels || {};
  const keys = DAY_LEVELS.filter(([k]) => String(L[k] ?? '').trim());
  const gx = gexList(j).filter(gexFilled);
  const gcls = { call: 'up', put: 'dn', zero: 'pivot', other: '' };
  const body = !keys.length && !gx.length
    ? `<p class="muted" style="margin:0">No levels for today yet. Add your key levels and GEX levels in the Daily journal before the open.</p>`
    : `<div class="grid g2">
        <div class="f"><label>Key levels</label>${keys.length ? `<div class="ladder ro">${keys.map(([k, l, c]) => `<div class="lv ${c}"><span>${l}</span><b>${esc(L[k])}</b></div>`).join('')}</div>` : '<p class="muted" style="margin:0">None logged.</p>'}</div>
        <div class="f"><label>GEX levels</label>${gx.length ? `<div class="ladder ro">${gx.map(g => `<div class="lv ${gcls[g.type] || ''}"><span>${GEX_TYPES[g.type] || 'Level'}${g.note ? `<small>${esc(g.note)}</small>` : ''}</span><b>${esc(g.price)}</b></div>`).join('')}</div>` : '<p class="muted" style="margin:0">None logged.</p>'}</div>
      </div>`;
  return `<div class="panel stack"><h2>Today's levels <button class="btn sm ghost" data-day="${date}">Edit in Daily journal</button></h2>${body}</div>`;
}

/* ---------- accuracy view ---------- */
function gexRows() {
  const [a, b] = rangeBounds();
  const out = [];
  for (const [date, j] of Object.entries(S.journal)) { if (date < a || date > b) continue; gexList(j).forEach(g => { if (gexFilled(g)) out.push(Object.assign({ date }, g)); }); }
  return out.sort((x, y) => (x.date < y.date ? 1 : -1));
}
function gexStats(L) {
  const rev = L.filter(g => g.hit === 'yes' || g.hit === 'no'), hit = L.filter(g => g.hit === 'yes');
  const rr = hit.filter(g => g.react === 'yes' || g.react === 'no'), re = hit.filter(g => g.react === 'yes');
  const pts = re.map(g => num(g.pts)).filter(isNum);
  return { n: L.length, rev: rev.length, hit: hit.length, rr: rr.length, re: re.length, hitRate: rev.length ? hit.length / rev.length : null, reactRate: rr.length ? re.length / rr.length : null, pts: avg(pts), ptsN: pts.length, maxPts: pts.length ? Math.max(...pts) : null };
}
const yn = v => v === 'yes' ? '<span class="pill W">Yes</span>' : v === 'no' ? '<span class="pill L">No</span>' : '<span class="faint">—</span>';
VIEWS.gex = {
  html() {
    const L = gexRows(); const today = ymd(new Date());
    if (!L.length) return `<div class="panel empty"><p><b>No GEX levels logged in this range.</b></p><p class="hint" style="max-width:540px;margin:6px auto 0">In the Daily journal, enter your call wall, put wall and any other GEX levels before the open. After the session, mark whether price traded into each one and whether it reacted. This page then shows how often your levels get tagged and how often they hold.</p><p style="margin-top:12px"><button class="btn pri" data-nav="diary">Open Daily journal</button></p></div>`;
    const s = gexStats(L);
    const todo = L.filter(g => !g.hit && g.date < today);
    const small = n => n && n < 20 ? ' <span class="pill" title="Fewer than 20 levels: too few to judge">small sample</span>' : '';
    const types = Object.keys(GEX_TYPES).filter(k => L.some(g => g.type === k));
    return `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        ${kpi('Levels logged', s.n, `${s.rev} reviewed · ${L.filter(g => !g.hit).length} not yet`)}
        ${kpi('Traded into', pct(s.hitRate, 0), `${s.hit} of ${s.rev} reviewed levels`)}
        ${kpi('Reaction when traded into', pct(s.reactRate, 0), `${s.re} of ${s.rr} touched levels`, s.reactRate == null ? '' : s.reactRate >= .6 ? 'pos' : s.reactRate < .4 ? 'neg' : '')}
        ${kpi('Avg reaction', s.pts == null ? '—' : s.pts.toFixed(1) + ' pts', s.ptsN ? `largest ${s.maxPts} pts · ${s.ptsN} measured` : 'add the size in points')}
      </div>
      ${todo.length ? `<div class="banner"><span><b>${todo.length}</b> level${todo.length > 1 ? 's' : ''} from past sessions still need grading.</span><span class="row">${[...new Set(todo.map(g => g.date))].slice(0, 6).map(d => `<button class="btn sm" data-day="${d}">${fmtDay(d)}</button>`).join('')}</span></div>` : ''}
      <div class="panel"><h2>Accuracy by level type <small>traded into = share of reviewed levels price reached · reaction = share of those that reacted</small></h2>
        <div class="tbl-wrap"><table><thead><tr><th>Level</th><th class="r">Logged</th><th class="r">Reviewed</th><th class="r">Traded into</th><th class="r">Reacted</th><th class="r">Avg reaction</th></tr></thead><tbody>
        ${types.map(k => { const x = gexStats(L.filter(g => g.type === k)); return `<tr><td><b>${GEX_TYPES[k]}</b>${small(x.rev)}</td><td class="r num">${x.n}</td><td class="r num">${x.rev}</td><td class="r num">${pct(x.hitRate, 0)} <span class="faint">(${x.hit})</span></td><td class="r num">${pct(x.reactRate, 0)} <span class="faint">(${x.re}/${x.rr})</span></td><td class="r num">${x.pts == null ? '—' : x.pts.toFixed(1) + ' pts'}</td></tr>`; }).join('')}
        </tbody></table></div></div>
      <div class="panel"><h2>Level history <small>click a date to open that day</small></h2>
        <div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Level</th><th class="r">Price</th><th>Traded into</th><th>Reaction</th><th class="r">Pts</th><th>Note</th></tr></thead><tbody>
        ${L.slice(0, 60).map(g => `<tr class="click" data-day="${g.date}"><td>${fmtDay(g.date)}</td><td>${GEX_TYPES[g.type] || 'Level'}</td><td class="r num">${esc(g.price)}</td><td>${yn(g.hit)}</td><td>${g.hit === 'yes' ? yn(g.react) : '<span class="faint">—</span>'}</td><td class="r num">${esc(g.pts ?? '') || '—'}</td><td class="muted" style="white-space:normal;max-width:320px">${esc(g.note || '')}</td></tr>`).join('')}
        </tbody></table></div></div>
      <p class="hint">Reaction rate only counts levels that price actually traded into. Under 20 reviewed levels, treat these numbers as early reads, not proof.</p>`;
  }
};
