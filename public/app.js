const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); if (s < 60) return `${Math.max(1, s)}s ago`; if (s < 3600) return `${Math.round(s / 60)} min ago`; return new Date(t).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }); };
const initials = (n) => n.split(' ').map((x) => x[0]).join('');
const first = (n) => n.split(' ')[0];
let S = null;
let busy = false;
let pending = null; // a payment this browser is sending right now

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }

async function refresh() {
  try {
    S = await api('/api/state');
    $('live').classList.add('on');
    $('live').querySelector('span').textContent = 'Live on Fiber testnet';
    render();
  } catch {
    $('live').classList.remove('on');
    $('live').querySelector('span').textContent = 'Fiber nodes offline';
  }
}

/* ---------- the rope: one payment's journey along Fiber ---------- */
const STOPS = [
  { x: 70, y: 160, t: 'Teammate pays', s: 'from their budget' },
  { x: 330, y: 100, t: 'Locked on Fiber', s: 'hold invoice' },
  { x: 600, y: 160, t: 'Rules check', s: 'your policy' },
  { x: 860, y: 100, t: 'AI review', s: 'finance controller' },
  { x: 1130, y: 145, t: 'Seller paid', s: 'over Fiber' },
];
const rope = { p: 0, target: 0, len: 0, key: '', raf: 0 };
function ropeSetup() {
  const path = $('ropeBase');
  rope.len = path.getTotalLength();
  for (const st of STOPS) { // where along the rope each stop sits
    let best = 1e9;
    for (let l = 0; l <= rope.len; l += 2) { const q = path.getPointAtLength(l); const d = (q.x - st.x) ** 2 + (q.y - st.y) ** 2; if (d < best) { best = d; st.at = l / rope.len; } }
  }
  $('stops').innerHTML = STOPS.map((st, i) => {
    const pt = path.getPointAtLength(st.at * rope.len);
    const up = i % 2 === 1;
    const y1 = up ? pt.y - 44 : pt.y + 44, y2 = up ? pt.y - 26 : pt.y + 62;
    return `<g class="stop" id="stop${i}"><circle cx="${pt.x}" cy="${pt.y}" r="11"/><text x="${pt.x}" y="${y1}">${st.t}</text><text class="sub" x="${pt.x}" y="${y2}">${st.s}</text></g>`;
  }).join('');
  ropeDraw();
}
function ropeDraw() {
  const path = $('ropeBase');
  $('ropeDone').style.strokeDasharray = `${rope.p * rope.len} ${rope.len + 10}`;
  const pt = path.getPointAtLength(Math.max(0.001, rope.p) * rope.len);
  $('spark').setAttribute('transform', `translate(${pt.x} ${pt.y})`);
}
function ropeTo(target) {
  rope.target = target;
  cancelAnimationFrame(rope.raf);
  const step = () => {
    const d = rope.target - rope.p;
    if (Math.abs(d) < 0.0015) { rope.p = rope.target; ropeDraw(); return; }
    rope.p += Math.sign(d) * Math.min(Math.abs(d), Math.max(0.004, Math.abs(d) * 0.06));
    ropeDraw();
    rope.raf = requestAnimationFrame(step);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { rope.p = target; ropeDraw(); } else step();
}
function ropeShow(stage, { bad = -1, last = null, state = '', label = '', caption = '', idle = false } = {}) {
  STOPS.forEach((st, i) => {
    const g = $('stop' + i); if (!g) return;
    g.classList.toggle('done', i < stage);
    g.classList.toggle('now', i === stage && bad !== i);
    g.classList.toggle('bad', i === bad);
    if (i === 4) g.querySelector('text').textContent = last || st.t;
  });
  $('spark').classList.toggle('idle', idle);
  $('jState').className = 'j-state ' + state;
  $('jState').textContent = label;
  $('jCaption').innerHTML = caption;
  ropeTo(idle ? 0 : STOPS[Math.min(stage, 4)].at);
}
function ropeFor(s) {
  if (!s) return ropeShow(0, { idle: true, label: 'Ready', caption: 'Make a payment as a teammate and watch it travel.' });
  const who = esc(first(s.memberName)), what = `${who} → ${esc(s.merchantName)} · <b>${fmt(s.amount)} CKB</b>`;
  const map = {
    locking: [1, { state: 'awaiting', label: 'Locking…', caption: `${what} · locking the money in ${who}'s Fiber channel` }],
    held: [3, { state: 'awaiting', label: 'Checking…', caption: `${what} · locked on Fiber, Pocket is checking` }],
    awaiting: [3, { state: 'awaiting', label: 'Needs you', last: 'Waiting for you', caption: `${what} · held for you: ${esc(s.ai?.aiConcern || s.ai?.rules?.[0] || s.ai?.reason || '')}` }],
    paid: [5, { state: 'paid', label: s.approvedBy === 'Pocket AI' ? 'Paid by AI' : 'Paid', caption: `${what} · ${esc(s.ai?.reason || 'approved')}` }],
    declined: [4, { state: 'declined', bad: 4, label: 'Declined', last: 'Money returned', caption: `${what} · declined, the hold was cancelled and the money went back` }],
    refunded: [4, { state: 'declined', bad: 4, label: 'Refunded', last: 'Refunded', caption: `${what} · seller unreachable, refunded over Fiber` }],
    refused: [1, { state: 'refused', bad: 1, label: 'Stopped', caption: `${what} · Fiber refused it: more than the budget. Nothing moved.` }],
    settled: [4, { state: 'awaiting', label: 'Paying seller', caption: `${what} · approved, paying the seller` }],
  };
  const [stage, o] = map[s.status] || [0, { caption: what }];
  const key = s.id + s.status;
  if (key === rope.key) return;
  rope.key = key;
  ropeShow(stage, o);
}

/* ---------- receipts ---------- */
const short = (h) => h ? `${h.slice(0, 8)}…${h.slice(-4)}` : '';
function receipt(s, kind) {
  if (kind === 'refused') return `<span class="rc">route refused · nothing moved</span>`;
  const hold = `hold <b title="${esc(s.hash)}">${short(s.hash)}</b>`;
  if (kind === 'ask' || s.status === 'awaiting') return `<span class="rc">${hold} locked</span>`;
  if (s.status === 'paid') return `<span class="rc">${hold} → paid <b title="${esc(s.sellerPayment?.hash)}">${short(s.sellerPayment?.hash)}</b></span>`;
  if (s.status === 'refunded') return `<span class="rc">${hold} → refund <b>${short(s.refund?.hash)}</b></span>`;
  if (s.status === 'declined') return `<span class="rc">${hold} cancelled</span>`;
  return `<span class="rc">${hold}</span>`;
}
/* ---------- motion helpers: numbers count, rings sweep, rows drop in ---------- */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const prev = {};
function tween(el, to, { key = el.id, suffix = '', dur = 900 } = {}) {
  if (!el) return;
  const from = prev[key] ?? to;
  prev[key] = to;
  if (from === to || calm()) { el.textContent = fmt(to) + suffix; return; }
  const t0 = performance.now();
  cancelAnimationFrame(el._raf);
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e) + suffix;
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
function countAll(root) {
  root.querySelectorAll('[data-count]').forEach((el) => tween(el, Number(el.dataset.count), { key: el.dataset.key, suffix: el.dataset.suffix || '' }));
  root.querySelectorAll('.ring .fg').forEach((c) => {
    const key = 'ring-' + c.dataset.key, to = Number(c.dataset.off), from = prev[key] ?? to;
    prev[key] = to;
    c.style.strokeDashoffset = from;
    requestAnimationFrame(() => requestAnimationFrame(() => (c.style.strokeDashoffset = to)));
  });
}
const sig = {};
function paint(id, html) { // only touch the DOM when something really changed
  if (sig[id] === html) return false;
  sig[id] = html; $(id).innerHTML = html; countAll($(id));
  return true;
}
function ring(pct, key) {
  const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="${r}"/><circle class="fg" data-key="${key}" data-off="${c * (1 - pct / 100)}" cx="32" cy="32" r="${r}" stroke-dasharray="${c}"/><text x="32" y="36.5" text-anchor="middle">${Math.round(pct)}%</text></svg>`;
}

/* ---------- budget sheet with a dial ---------- */
const sheet = { member: null, start: 0, value: 0 };
const DIAL_MAX = 10000;
function openSheet(id) {
  const m = S.members.find((x) => x.id === id), b = S.balances[id];
  sheet.member = m; sheet.start = sheet.value = Math.floor(b?.available || 0);
  $('shAv').className = 'av ' + m.id; $('shAv').textContent = initials(m.name);
  $('shName').textContent = m.name; $('shRole').textContent = `${m.role} · ${m.team}`;
  prev['shVal'] = sheet.value;
  drawDial(true);
  $('sheetWrap').hidden = false;
  requestAnimationFrame(() => $('sheetWrap').classList.add('open'));
}
function closeSheet() {
  $('sheetWrap').classList.remove('open');
  setTimeout(() => ($('sheetWrap').hidden = true), 320);
}
function drawDial(instant) {
  const r = 84, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, sheet.value / DIAL_MAX));
  const arc = $('dialArc');
  arc.style.transition = instant ? 'none' : '';
  arc.setAttribute('stroke-dasharray', c);
  arc.style.strokeDashoffset = c * (1 - f);
  $('dialKnob').style.transition = instant ? 'none' : '';
  $('dialKnob').style.transform = `rotate(${f * 360}deg)`;
  tween($('shVal'), sheet.value, { key: 'shVal', dur: 600 });
  const d = sheet.value - sheet.start;
  $('shDiff').textContent = d === 0 ? 'No change yet' : d > 0 ? `+${fmt(d)} CKB from the treasury, instantly over Fiber` : `${fmt(-d)} CKB back to the treasury, instantly over Fiber`;
  $('shDiff').className = 'sh-diff ' + (d > 0 ? 'up' : d < 0 ? 'down' : '');
  $('shGo').disabled = d === 0;
  $('shGo').textContent = d === 0 ? 'Set budget' : `Set budget to ${fmt(sheet.value)} CKB`;
}
function bump(delta, btn) {
  sheet.value = Math.max(0, Math.min(DIAL_MAX, sheet.value + delta));
  drawDial(false);
  btn.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
  const p = document.createElement('span'); // the little badge that pops off the chip
  p.className = 'pop ' + (delta > 0 ? 'up' : 'down');
  p.textContent = (delta > 0 ? '+' : '−') + fmt(Math.abs(delta));
  btn.appendChild(p); setTimeout(() => p.remove(), 900);
}

function render() {
  const { members, balances: B, spends, events, policy, merchants } = S;
  const paid = spends.filter((s) => s.status === 'paid');
  const waiting = spends.filter((s) => s.status === 'awaiting');
  const auto = paid.filter((s) => s.approvedBy === 'Pocket AI').length;
  const refused = spends.filter((s) => s.status === 'refused').length;

  tween($('sBudgets'), members.reduce((a, m) => a + (B[m.id]?.available || 0), 0), { suffix: ' CKB' });
  tween($('sPaid'), paid.length);
  tween($('sPaidAmt'), paid.reduce((a, s) => a + s.amount, 0), { suffix: ' CKB' });
  if (paid.length) tween($('sAuto'), Math.round((auto / paid.length) * 100), { suffix: '%' }); else $('sAuto').textContent = '—';
  tween($('sStop'), refused);
  tween($('cardBal'), B.treasury?.inChannels || 0, { suffix: ' CKB' });
  const pk = (S.nodes.company || '').toUpperCase();
  if (pk) $('cardNum').textContent = `${pk.slice(2, 6)} •••• •••• ${pk.slice(-4)}`;
  $('navBadge').hidden = $('bellDot').hidden = !waiting.length;
  $('navBadge').textContent = waiting.length;

  $('needsCard').classList.toggle('empty', !waiting.length);
  paint('needs', waiting.length ? waiting.map((s) => `
    <div class="ask" data-id="${s.id}">
      <div class="av ${esc(s.memberId)}">${esc(initials(s.memberName))}</div>
      <div class="what">${esc(first(s.memberName))} wants to pay ${fmt(s.amount)} CKB to ${esc(s.merchantName)}${s.note ? ` · “${esc(s.note)}”` : ''}</div>
      <div class="why">${(s.ai?.rules || []).map((r) => `<span class="chip rule">Rule</span>${esc(r)}`).join('<br>')}${s.ai?.aiConcern ? `${s.ai?.rules?.length ? '<br>' : ''}<span class="chip ai">AI noticed</span>${esc(s.ai.aiConcern)}` : ''}</div>
      <div class="why soft">${esc(s.ai?.reason || '')}</div>
      <div class="lock">Locked on Fiber ${ago(s.at)} · nothing has left the company yet</div>
      <div class="acts">
        <button class="danger" data-resolve="${s.id}" data-a="decline">Decline</button>
        <button class="primary" data-resolve="${s.id}" data-a="approve">Approve</button>
      </div>
    </div>`).join('') : '<p class="empty-note">Nothing waiting. Pocket handled everything within your rules.</p>');

  paint('team', members.map((m) => {
    const b = B[m.id];
    const avail = b?.available || 0, held = b?.held || 0;
    const spent = paid.filter((s) => s.memberId === m.id).reduce((a, s) => a + s.amount, 0);
    const pct = Math.max(0, Math.min(100, (avail / Math.max(1, avail + held + spent)) * 100));
    return `<div class="member">
      <div class="av ${esc(m.id)}">${esc(initials(m.name))}</div>
      <div class="who"><b>${esc(m.name)}</b><span>${esc(m.role)} · ${esc(m.team)}</span></div>
      <div class="money"><b data-count="${Math.floor(avail)}" data-key="m-${m.id}">${fmt(avail)}</b> CKB<small>left${held ? ` · <span class="heldamt">${fmt(held)} locked</span>` : ''}</small></div>
      ${ring(pct, m.id)}
      <div class="acts">
        <button class="primary" data-adjust="${m.id}">Adjust budget</button>
        <span class="hint">Spent ${fmt(spent)} CKB · channel holds ${b ? fmt(b.capacity) : '—'} CKB</span>
      </div>
    </div>`;
  }).join(''));

  const label = { ai: 'AI approved', ask: 'Held', refused: 'Stopped', human: 'You', budget: 'Budget', policy: 'Rules' };
  const fresh = render.seen ? events.filter((e) => !render.seen.has(e.id)).map((e) => e.id) : [];
  render.seen = new Set(events.map((e) => e.id));
  const evHtml = events.slice(0, 14).map((e) => {
    const sp = e.spendId && spends.find((x) => x.id === e.spendId);
    const icon = sp ? `<span class="av sm ${esc(sp.memberId)}">${esc(initials(sp.memberName))}</span>` : `<span class="ic">${e.kind === 'policy' ? '⚖' : '⇄'}</span>`;
    return `<tr data-ev="${esc(e.id)}">
      <td class="t">${ago(e.at)}</td>
      <td><div class="desc">${icon}<div>${sp ? `<small>${esc(sp.memberName)} → ${esc(sp.merchantName)}</small>` : ''}<b title="${esc(e.text)}">${esc(e.text)}</b>${sp ? receipt(sp, e.kind) : ''}</div></div></td>
      <td><span class="st ${e.kind}">${label[e.kind] || esc(e.kind)}</span></td>
      <td class="r amt">${sp ? fmt(sp.amount) + ' CKB' : ''}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="empty-note">No activity yet.</td></tr>';
  if (paint('events', evHtml)) fresh.forEach((id, i) => { const tr = $('events').querySelector(`[data-ev="${CSS.escape(id)}"]`); if (tr) { tr.style.animationDelay = `${i * 120}ms`; tr.classList.add('fresh'); } });

  if (!$('people').children.length) {
    $('people').innerHTML = members.map((m) => `<button type="button" data-who="${m.id}"><span class="av ${esc(m.id)}">${esc(initials(m.name))}</span>${esc(first(m.name))}</button>`).join('');
    $('merchant').innerHTML = merchants.map((m) => `<option value="${m.id}">${esc(m.name)} · ${esc(m.category)}</option>`).join('');
    $('limit').value = policy.aiAutoApproveMax;
  }
  document.querySelectorAll('[data-who]').forEach((b) => b.classList.toggle('on', b.dataset.who === $('who').value));
  $('limitVal').textContent = fmt($('limit').value);
  const me = B[$('who').value];
  if (me) tween($('myBal'), me.available, { key: 'my-' + $('who').value, suffix: ' CKB' }); else $('myBal').textContent = '—';
  $('myCap').textContent = me ? (me.held ? `${fmt(me.held)} CKB locked for approval · hard limit set by the Fiber channel` : 'Hard limit set by the Fiber channel') : '';

  const cats = {};
  for (const s of paid) cats[s.category || 'Other'] = (cats[s.category || 'Other'] || 0) + s.amount;
  const list = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...list.map((x) => x[1]));
  $('chartTotal').textContent = list.length ? `${fmt(paid.reduce((a, s) => a + s.amount, 0))} CKB paid` : '';
  $('bars').innerHTML = list.length ? list.map(([k, v], i) => `<div class="b ${i === 0 ? 'lead' : ''}"><span><i data-v="${fmt(v)} CKB" style="height:${Math.max(6, (v / max) * 100)}%"></i></span><small>${esc(k === 'Fiber invoice' ? 'Invoices' : k)}</small></div>`).join('') : '<p class="empty-note">No payments yet.</p>';

  const names = { company: 'Company treasury', ada: 'Ada’s wallet', kofi: 'Kofi’s wallet', shop: 'Test seller' };
  $('nodeList').innerHTML = Object.entries(S.nodes).map(([k, v]) => `<div class="node"><b>${names[k] || esc(k)}</b><span class="mono" title="${esc(v)}">${esc(v || 'offline')}</span></div>`).join('')
    + `<div class="node"><b>Treasury in channels</b><span class="mono">${fmt(B.treasury.inChannels)} CKB</span></div>`;

  if (!pending) ropeFor(spends[0]);
  const out = $('result'), mine = out.dataset.spend && spends.find((x) => x.id === out.dataset.spend);
  if (mine && mine.status !== 'awaiting' && !out.classList.contains(mine.status)) { // keep the teammate's box in step after you decide
    out.className = 'result ' + (mine.status === 'paid' ? 'paid' : 'refused');
    out.innerHTML = { paid: `<b>Approved and paid ✓</b>${esc(mine.approvedBy || 'You')} approved it. The seller was paid over Fiber.`, declined: '<b>Declined</b>The hold was cancelled and the money went back to the budget.', refunded: '<b>Refunded</b>The seller could not be reached, so the money came back.' }[mine.status] || `<b>${esc(mine.status)}</b>`;
    out.classList.add(mine.status);
  }
}

async function notes() {
  $('summary').textContent = 'Pocket is reading this week’s payments…';
  try {
    const n = await api('/api/insights');
    $('summary').textContent = n.summary;
    $('suggest').innerHTML = n.suggestions.map((s, i) => `<div class="sugg"><span>${esc(s.text)}</span><button class="primary" data-sugg="${i}">${s.type === 'move' ? `Move ${fmt(s.amount)}` : `Take back ${fmt(s.amount)}`}</button></div>`).join('');
    notes.list = n.suggestions;
  } catch { $('summary').textContent = 'Could not read notes right now.'; }
}

async function act(fn, btn, okText) {
  if (busy) return;
  busy = true; if (btn) btn.disabled = true;
  try { await fn(); if (okText) toast(okText); await refresh(); }
  catch (e) { toast(e.message); }
  finally { busy = false; if (btn) btn.disabled = false; }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.adjust) return openSheet(t.dataset.adjust);
  if (t.dataset.bump) return bump(Number(t.dataset.bump), t);
  if (t.id === 'shCancel') return closeSheet();
  if (t.id === 'shGo') {
    const d = sheet.value - sheet.start, m = sheet.member;
    return act(() => d > 0 ? api('/api/topup', { memberId: m.id, amount: d }) : api('/api/reclaim', { memberId: m.id, amount: -d }), t,
      d > 0 ? `Added ${fmt(d)} CKB to ${first(m.name)}'s budget over Fiber.` : `Took ${fmt(-d)} CKB back to the treasury over Fiber.`).then(closeSheet);
  }
  if (t.dataset.resolve) t.closest('.ask')?.classList.add(t.dataset.a === 'approve' ? 'leaving' : 'leaving-no');
  if (t.dataset.resolve) act(() => api('/api/resolve', { id: t.dataset.resolve, action: t.dataset.a }), t, t.dataset.a === 'approve' ? 'Approved. Seller paid over Fiber.' : 'Declined. Money returned to their budget.').then(notes);
  else if (t.dataset.top) act(() => api('/api/topup', { memberId: t.dataset.top, amount: 1000 }), t, 'Added 1,000 CKB to the budget.');
  else if (t.dataset.back) act(() => api('/api/reclaim', { memberId: t.dataset.back, amount: 500 }), t, 'Took back 500 CKB to the treasury.');
  else if (t.dataset.who) { $('who').value = t.dataset.who; render(); }
  else if (t.dataset.sugg) {
    const s = notes.list[Number(t.dataset.sugg)];
    act(() => s.type === 'move' ? api('/api/move', { from: s.from, to: s.to, amount: s.amount }) : api('/api/reclaim', { memberId: s.member, amount: s.amount }), t, 'Done.').then(notes);
  } else if (t.dataset.q) {
    const [w, m, a, n] = t.dataset.q.split(',');
    $('who').value = w; render(); $('merchant').value = m; $('amount').value = a; $('note').value = n;
  }
});
$('refreshNotes').onclick = notes;
let mode = 'seller';
document.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('on', x === b));
  $('sellerFields').hidden = mode !== 'seller'; $('invoiceFields').hidden = mode !== 'invoice';
});
$('invoice').oninput = async () => {
  const v = $('invoice').value.trim(); const pv = $('invPreview');
  if (v.length < 20) { pv.textContent = ''; return; }
  try { const p = await api('/api/parse', { invoice: v }); pv.innerHTML = `<b>${fmt(p.amount)} CKB</b> · ${esc(p.description || 'no description')} · to node <span class="mono">${esc(p.payee.slice(0, 10))}…</span>`; }
  catch (e) { pv.textContent = e.message; }
};
$('limit').oninput = () => ($('limitVal').textContent = fmt($('limit').value));
$('limit').onchange = () => act(() => api('/api/policy', { aiAutoApproveMax: Number($('limit').value) }), null, 'Rule saved.');

$('payForm').onsubmit = (e) => {
  e.preventDefault();
  const out = $('result');
  out.hidden = false; out.className = 'result';
  out.innerHTML = '<b>Paying…</b>Locking the money on Fiber and asking Pocket.';
  const m = S.members.find((x) => x.id === $('who').value);
  const amt = mode === 'invoice' ? null : Number($('amount').value);
  const sellerName = mode === 'invoice' ? 'a Fiber invoice' : S.merchants.find((x) => x.id === $('merchant').value)?.name;
  pending = true; rope.key = '';
  const what = `${esc(first(m.name))} → ${esc(sellerName)}${amt ? ` · <b>${fmt(amt)} CKB</b>` : ''}`;
  ropeShow(1, { state: 'awaiting', label: 'Locking…', caption: `${what} · locking the money in the Fiber channel` });
  const t1 = setTimeout(() => ropeShow(2, { state: 'awaiting', label: 'Checking…', caption: `${what} · locked on Fiber, checking your rules` }), 1400);
  const t2 = setTimeout(() => ropeShow(3, { state: 'awaiting', label: 'AI review…', caption: `${what} · the AI controller is reading it` }), 2800);
  act(async () => {
    const body = { memberId: $('who').value, note: $('note').value };
    if (mode === 'invoice') body.invoice = $('invoice').value.trim();
    else Object.assign(body, { merchantId: $('merchant').value, amount: amt });
    let s;
    try { s = await api('/api/spend', body); }
    finally { clearTimeout(t1); clearTimeout(t2); pending = null; rope.key = ''; }
    out.dataset.spend = s.id;
    out.className = 'result ' + s.status;
    out.innerHTML = {
      paid: `<b>Paid ✓</b>Pocket approved it: ${esc(s.ai?.reason)}`,
      awaiting: `<b>Waiting for approval</b>${esc(s.ai?.reason)} Your money is locked, not spent.`,
      refused: `<b>Stopped by the network</b>${esc(s.error)}. Nothing was spent.`,
    }[s.status] || `<b>${esc(s.status)}</b>`;
    ropeFor(s);
    notes();
  }, $('payBtn'));
};

ropeSetup();
refresh().then(notes);
setInterval(() => { if (!busy) refresh(); }, 4000);
