/* ===== Clarity: how clear the read was, 1 (no idea) to 5 (clear read) =====
   Two separate ratings:
     S.journal[date].clarity   before the session, set once on Today. Every trade of that day shows it. It is always looked up
                               from the day, never copied to the trade, so imported trades get it too.
     trade.clarity             the read on that trade, during the session, set on the trade form.
   Clarity never decides playbook compliance or the process score. */
'use strict';

const CLARITY = { 5: 'Clear read', 4: 'Mostly clear', 3: 'Mixed', 2: 'Unclear', 1: 'No idea' };
const clarOk = v => [1, 2, 3, 4, 5].includes(+v) ? +v : null;
const clarDay = date => clarOk((S.journal[date] || {}).clarity);
const clarPre = t => bookOf(t) === 'bt' ? null : clarDay(t._?.date || String(t.entryTime || '').slice(0, 10)); // a backtest has no session of its own
const clarLive = t => clarOk(t.clarity);
const clarLabel = v => v ? `${v} · ${CLARITY[v]}` : null;
function clarSeg(attr, v) { return `<div class="seg yn clar" role="group">${[1, 2, 3, 4, 5].map(n => `<button class="${v === n ? 'on ' + (n >= 4 ? 'yes' : n <= 2 ? 'no' : 'unknown') : ''}" ${attr}="${n}" aria-pressed="${v === n}" title="${n} · ${CLARITY[n]}">${n}</button>`).join('')}</div>`; }
function clarPill(v, what) { return v ? `<span class="pill clar-${v >= 4 ? 'hi' : v <= 2 ? 'lo' : 'mid'}" title="${what}: ${clarLabel(v)}">${v}</span>` : `<span class="faint" title="${what}: not rated">–</span>`; }
const clarCell = t => `<span class="clarpair">${clarPill(clarPre(t), 'Before the session')}<span class="faint">/</span>${clarPill(clarLive(t), 'During the trade')}</span>`;

/* trade form */
function clarFormSection() {
  const bt = bookOf(F) === 'bt', d = bt ? null : clarDay(String(F.entryTime || '').slice(0, 10));
  return `<div class="fgrid">
    <div class="f span2"><label>My clarity on this trade <span class="faint" style="text-transform:none;letter-spacing:0">1 no idea · 5 clear read</span></label>${clarSeg('data-tclar', clarLive(F))}</div>
    ${bt ? '' : `<div class="f span2"><label>Clarity before the session <span class="faint" style="text-transform:none;letter-spacing:0">from Today</span></label><div class="row" style="min-height:31px">${d ? `${clarPill(d, 'Before the session')}<span>${CLARITY[d]}</span>` : '<span class="hint">Not rated that day. Rate it on Today and it shows on every trade.</span>'}</div></div>`}
  </div>`;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-tclar],[data-dclar]'); if (!el) return;
  if (el.dataset.tclar && F) { const v = +el.dataset.tclar; if (F.clarity === v) delete F.clarity; else F.clarity = v; el.closest('.clar').outerHTML = clarSeg('data-tclar', clarLive(F)); return; }
  if (el.dataset.dclar) { const v = +el.dataset.dclar, y = window.scrollY; patchDay(o => { if (o.clarity === v) delete o.clarity; else o.clarity = v; }); render(); window.scrollTo(0, y); }
});
