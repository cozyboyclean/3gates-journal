/* ===== GEX levels: logged before the open on the Today page =====
   Day field:  S.journal[date].gex = [{ id, type: 'call' | 'put' | 'zero' | 'other', price, note }]
               Days graded before 1.18.0 also hold hit / react / pts. They are kept in the data but no longer shown or asked for.
   Writes go through patchDay (forms.js) so the rest of the day (plan, levels, psy...) is kept. */
'use strict';

const GEX_TYPES = { call: 'Call wall', put: 'Put wall', zero: 'Zero gamma / HVL', other: 'Other GEX level' };
const gexList = j => (j && Array.isArray(j.gex) ? j.gex : []);
const gexFilled = g => g && String(g.price ?? '').trim() !== '';
const gexStarter = () => [{ id: 'gx' + uid(), type: 'call' }, { id: 'gx' + uid(), type: 'put' }];

/* ---------- daily journal section ---------- */
function gexSection(j) {
  const L = gexList(j).length ? gexList(j) : gexStarter();
  return `<div class="f"><label>GEX levels</label><div class="gexwrap">
    ${L.map((g, i) => `<div class="gexrow ${g.type}">
      <select class="sel" data-gx="${i}:type" aria-label="Level type">${Object.entries(GEX_TYPES).map(([k, l]) => `<option value="${k}" ${g.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="inp num" data-gx="${i}:price" inputmode="decimal" autocomplete="off" value="${esc(g.price ?? '')}" placeholder="Price" aria-label="Price">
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
  const el = e.target.closest('[data-gxdel],[data-gxadd]'); if (!el || S.view !== 'today') return;
  const d = el.dataset;
  if (d.gxdel != null) { gexPatch(L => { L.splice(+d.gxdel, 1); }, 0); return gexRerender(); }
  if (d.gxadd) { gexPatch(L => { L.push({ id: 'gx' + uid(), type: d.gxadd }); }, 0); return gexRerender(); }
});
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.gx) return;
  const [i, k] = el.dataset.gx.split(':'); const v = el.value;
  gexPatch(L => { const g = L[+i]; if (!g) return; if (String(v).trim()) g[k] = v; else delete g[k]; }, el.tagName === 'SELECT' ? 0 : 700);
  if (el.tagName === 'SELECT') { const row = el.closest('.gexrow'); if (row) row.className = 'gexrow ' + v; }
});

/* ---------- read-only levels, shown on Today once the session is on ---------- */
function dayLevelsRO(j) {
  const L = j.levels || {};
  const keys = DAY_LEVELS.filter(([k]) => String(L[k] ?? '').trim());
  const gx = gexList(j).filter(gexFilled);
  const gcls = { call: 'up', put: 'dn', zero: 'pivot', other: '' };
  if (!keys.length && !gx.length) return '';
  return `<div class="grid ${keys.length && gx.length ? 'g2' : ''}">
    ${keys.length ? `<div class="f"><label>Key levels</label><div class="ladder ro">${keys.map(([k, l, c]) => `<div class="lv ${c}"><span>${l}</span><b>${esc(L[k])}</b></div>`).join('')}</div></div>` : ''}
    ${gx.length ? `<div class="f"><label>GEX levels</label><div class="ladder ro">${gx.map(g => `<div class="lv ${gcls[g.type] || ''}"><span>${GEX_TYPES[g.type] || 'Level'}${g.note ? `<small>${esc(g.note)}</small>` : ''}</span><b>${esc(g.price)}</b></div>`).join('')}</div></div>` : ''}
  </div>`;
}
