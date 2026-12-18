const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); if (s < 60) return `${s}s ago`; if (s < 3600) return `${Math.round(s / 60)} min ago`; return new Date(t).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }); };
let S = null;
let busy = false;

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

const short = (h) => h ? `${h.slice(0, 8)}…${h.slice(-4)}` : '';
function receipt(s, kind) {
  if (kind === 'refused') return `<span class="rcpt">Fiber: route refused · “insufficient outbound liquidity” · nothing moved</span>`;
  const hold = `hold <span class="mono" title="${esc(s.hash)}">${short(s.hash)}</span>`;
  if (s.status === 'paid') return `<span class="rcpt">Fiber: ${hold} settled → seller paid <span class="mono" title="${esc(s.sellerPayment?.hash)}">${short(s.sellerPayment?.hash)}</span> ✓</span>`;
  if (s.status === 'refunded') return `<span class="rcpt">Fiber: ${hold} settled → seller unreachable → refunded <span class="mono">${short(s.refund?.hash)}</span></span>`;
  if (s.status === 'declined') return `<span class="rcpt">Fiber: ${hold} cancelled → budget returned</span>`;
  if (s.status === 'awaiting') return `<span class="rcpt">Fiber: ${hold} locked, waiting for you</span>`;
  return '';
}

function render() {
  const { members, balances: B, spends, events, policy, merchants } = S;
  const paid = spends.filter((s) => s.status === 'paid');
  const waiting = spends.filter((s) => s.status === 'awaiting');
  const auto = paid.filter((s) => s.approvedBy === 'Pocket AI').length;
  const refused = spends.filter((s) => s.status === 'refused').length;
  $('stats').innerHTML = [
    ['In team budgets', fmt(members.reduce((a, m) => a + (B[m.id]?.available || 0), 0)) + ' CKB'],
    ['Paid', paid.length],
    ['Approved by AI', paid.length ? Math.round((auto / paid.length) * 100) + '%' : '—'],
    ['Stopped by network', refused],
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('');

  $('needsCard').classList.toggle('empty', !waiting.length);
  $('needs').innerHTML = waiting.length ? waiting.map((s) => `
    <div class="ask">
      <div class="what">${esc(s.memberName)} wants to pay <span class="num">${fmt(s.amount)} CKB</span> to ${esc(s.merchantName)}${s.note ? ` · “${esc(s.note)}”` : ''}</div>
      <div class="why">${(s.ai?.rules || []).map((r) => `<span class="chip rule">Rule</span>${esc(r)}`).join('<br>')}${s.ai?.aiConcern ? `${s.ai?.rules?.length ? '<br>' : ''}<span class="chip ai">AI noticed</span>${esc(s.ai.aiConcern)}` : ''}</div>
      <div class="why soft">${esc(s.ai?.reason || '')}</div>
      <div class="lock">Held on Fiber ${ago(s.at)} · nothing has left the company yet</div>
      <div class="acts">
        <button class="danger" data-resolve="${s.id}" data-a="decline">Decline</button>
        <button class="primary" data-resolve="${s.id}" data-a="approve">Approve</button>
      </div>
    </div>`).join('') : '<p class="empty-note">Nothing waiting. Pocket handled everything within your rules.</p>';

  $('team').innerHTML = members.map((m) => {
    const b = B[m.id];
    const avail = b?.available || 0;
    const pct = b ? Math.max(2, Math.min(100, (avail / Math.max(S.monthly?.[m.id] || 5000, avail)) * 100)) : 0;
    const spent = paid.filter((s) => s.memberId === m.id).reduce((a, s) => a + s.amount, 0);
    return `<div class="member">
      <div class="avatar">${esc(m.name.split(' ').map((x) => x[0]).join(''))}</div>
      <div class="who"><b>${esc(m.name)}</b><span>${esc(m.role)} · ${esc(m.team)}</span></div>
      <div class="money"><b>${fmt(avail)}</b> CKB left${b?.held ? `<br><small class="heldamt">${fmt(b.held)} held for approval</small>` : ''}</div>
      <div class="meter" title="${fmt(avail)} CKB available"><i style="width:${pct}%"></i></div>
      <div class="acts">
        <button data-top="${m.id}">+ Add 1,000</button>
        <button data-back="${m.id}" ${avail < 500 ? 'disabled' : ''}>Take back 500</button>
        <span class="hint">Spent ${fmt(spent)} CKB · channel holds ${b ? fmt(b.capacity) : '—'} CKB</span>
      </div>
    </div>`;
  }).join('');

  $('events').innerHTML = events.slice(0, 40).map((e) => {
    const label = { ai: 'AI approved', ask: 'Held', refused: 'Stopped', human: 'You', budget: 'Budget', policy: 'Rules' }[e.kind] || e.kind;
    const sp = e.spendId && spends.find((x) => x.id === e.spendId);
    return `<li class="ev-${e.kind}"><span class="tag ${e.kind}">${label}</span>${esc(e.text)}${sp ? receipt(sp, e.kind) : ''}<time>${ago(e.at)}</time></li>`;
  }).join('') || '<li>No activity yet.</li>';

  if (!$('who').options.length) {
    $('who').innerHTML = members.map((m) => `<option value="${m.id}">${esc(m.name.split(' ')[0])}</option>`).join('');
    $('merchant').innerHTML = merchants.map((m) => `<option value="${m.id}">${esc(m.name)} · ${esc(m.category)}</option>`).join('');
    $('limit').value = policy.aiAutoApproveMax;
  }
  $('limitVal').textContent = fmt($('limit').value);
  const me = B[$('who').value];
  $('myBal').textContent = me ? `${fmt(me.available)} CKB` : '—';
  $('myCap').textContent = me ? (me.held ? `${fmt(me.held)} CKB held for approval · hard limit set by your Fiber channel` : 'Hard limit set by your Fiber channel') : '';

  $('nodes').innerHTML = Object.entries(S.nodes).map(([k, v]) => `<div class="node"><span>${{ company: 'Company treasury', ada: 'Ada’s wallet', kofi: 'Kofi’s wallet', shop: 'Test seller' }[k] || k}</span><span class="mono" title="${esc(v)}">${esc(v || 'offline')}</span></div>`).join('')
    + `<div class="node"><span>Treasury in channels</span><span class="mono">${fmt(B.treasury.inChannels)} CKB</span></div>`;
}

async function notes() {
  $('summary').textContent = 'Pocket is reading this week’s payments…';
  try {
    const n = await api('/api/insights');
    $('summary').textContent = n.summary;
    $('suggest').innerHTML = n.suggestions.map((s, i) => `<div class="sugg"><span>${esc(s.text)}</span><button class="primary" data-sugg="${i}">${s.type === 'move' ? `Move ${fmt(s.amount)}` : `Take back ${fmt(s.amount)}`}</button></div>`).join('');
    notes.list = n.suggestions;
  } catch (e) { $('summary').textContent = 'Could not read notes right now.'; }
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
  if (t.dataset.resolve) act(() => api('/api/resolve', { id: t.dataset.resolve, action: t.dataset.a }), t, t.dataset.a === 'approve' ? 'Approved. Seller paid over Fiber.' : 'Declined. Money returned to their budget.').then(notes);
  else if (t.dataset.top) act(() => api('/api/topup', { memberId: t.dataset.top, amount: 1000 }), t, 'Added 1,000 CKB to the budget.');
  else if (t.dataset.back) act(() => api('/api/reclaim', { memberId: t.dataset.back, amount: 500 }), t, 'Took back 500 CKB to the treasury.');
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
$('who').onchange = render;
$('limit').oninput = () => ($('limitVal').textContent = fmt($('limit').value));
$('limit').onchange = () => act(() => api('/api/policy', { aiAutoApproveMax: Number($('limit').value) }), null, 'Rule saved.');

$('payForm').onsubmit = (e) => {
  e.preventDefault();
  const out = $('result');
  out.hidden = false;
  out.innerHTML = '<b>Paying…</b>Locking the money on Fiber and asking Pocket.';
  act(async () => {
    const body = { memberId: $('who').value, note: $('note').value };
    if (mode === 'invoice') body.invoice = $('invoice').value.trim();
    else Object.assign(body, { merchantId: $('merchant').value, amount: Number($('amount').value) });
    const s = await api('/api/spend', body);
    out.innerHTML = {
      paid: `<b>Paid ✓</b>Pocket approved it: ${esc(s.ai?.reason)}`,
      awaiting: `<b>Waiting for approval</b>${esc(s.ai?.reason)} Your money is held, not spent.`,
      refused: `<b>Stopped by the network</b>${esc(s.error)}. Nothing was spent.`,
    }[s.status] || `<b>${esc(s.status)}</b>`;
    notes();
  }, $('payBtn'));
};

refresh().then(notes);
setInterval(() => { if (!busy) refresh(); }, 4000);
