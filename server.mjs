// Pocket — team spending budgets on Fiber, run by an AI controller.
// Zero dependencies: Node's http + fetch talking to Fiber node JSON-RPC.
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3500);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = path.join(ROOT, 'data', 'state.json');
const SHANNON = 100_000_000n;
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ADMIN_TOKEN = process.env.POCKET_ADMIN_TOKEN || ''; // when set, money-moving calls need it

// ---------- network layout (one Fiber node per wallet) ----------
const NODES = {
  company: { rpc: process.env.RPC_COMPANY || 'http://127.0.0.1:8227' },
  ada: { rpc: process.env.RPC_ADA || 'http://127.0.0.1:8237' },
  kofi: { rpc: process.env.RPC_KOFI || 'http://127.0.0.1:8247' },
  shop: { rpc: process.env.RPC_SHOP || 'http://127.0.0.1:8257' },
};

const MEMBERS = [
  { id: 'ada', name: 'Ada Mensah', role: 'Design lead', team: 'Design', node: 'ada' },
  { id: 'kofi', name: 'Kofi Boateng', role: 'Sales', team: 'Sales', node: 'kofi' },
];

// Merchants are real Fiber invoices, all issued by one test "shop" node (stand-in for real sellers).
const MERCHANTS = [
  { id: 'figma', name: 'Figma', category: 'Software', known: true },
  { id: 'notion', name: 'Notion', category: 'Software', known: true },
  { id: 'googleads', name: 'Google Ads', category: 'Marketing', known: true },
  { id: 'uber', name: 'Uber', category: 'Travel', known: true },
  { id: 'cloud', name: 'Hetzner Cloud', category: 'Infrastructure', known: true },
  { id: 'printco', name: 'PrintCo Ltd', category: 'Supplies', known: false },
];

const DEFAULT_POLICY = {
  aiAutoApproveMax: 1500, // CKB; the AI can never approve above this on its own
  allowedCategories: { Design: ['Software', 'Supplies'], Sales: ['Travel', 'Marketing', 'Software'] },
  quietHours: [0, 6], // local hours where unusual spends need a human
  idleDays: 14,
};

// ---------- state ----------
let state;
async function load() {
  if (existsSync(DATA)) state = JSON.parse(await readFile(DATA, 'utf8'));
  else state = { policy: DEFAULT_POLICY, spends: [], events: [], monthlyBudget: { ada: 5000, kofi: 5000 } };
  state.policy = { ...DEFAULT_POLICY, ...state.policy };
}
let saving = Promise.resolve();
function save() {
  saving = saving.then(async () => {
    await mkdir(path.dirname(DATA), { recursive: true });
    await writeFile(DATA, JSON.stringify(state, null, 1));
  });
  return saving;
}
function log(kind, text, extra = {}) {
  const e = { id: randomUUID(), at: Date.now(), kind, text, ...extra };
  state.events.unshift(e);
  state.events = state.events.slice(0, 300);
  return e;
}

// ---------- Fiber RPC ----------
async function rpc(node, method, params) {
  const res = await fetch(NODES[node].rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params === undefined ? [] : [params] }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.data || j.error.message);
  return j.result;
}
const hex = (ckb) => '0x' + (BigInt(Math.round(Number(ckb) * 1e8))).toString(16);
const ckb = (h) => Number(BigInt(h)) / 1e8;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pubkeys = {};
async function pubkey(node) {
  if (!pubkeys[node]) pubkeys[node] = (await rpc(node, 'node_info')).pubkey;
  return pubkeys[node];
}

async function channelWith(node, peerNode) {
  const pk = await pubkey(peerNode);
  const { channels } = await rpc(node, 'list_channels', { pubkey: pk });
  return channels.find((c) => c.state.state_name === 'ChannelReady');
}

async function waitPayment(node, hash, want = ['Success', 'Failed'], ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const p = await rpc(node, 'get_payment', { payment_hash: hash }).catch(() => null);
    if (p && want.includes(p.status)) return p;
    await sleep(700);
  }
  return rpc(node, 'get_payment', { payment_hash: hash });
}
async function waitInvoice(node, hash, want, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await rpc(node, 'get_invoice', { payment_hash: hash });
    if (want.includes(r.status)) return r.status;
    await sleep(600);
  }
  return (await rpc(node, 'get_invoice', { payment_hash: hash })).status;
}

// keysend between our own nodes (budget top-ups, reclaims, moves)
async function keysend(from, to, amount, note) {
  const r = await rpc(from, 'send_payment', { target_pubkey: await pubkey(to), amount: hex(amount), keysend: true });
  const p = await waitPayment(from, r.payment_hash);
  if (p.status !== 'Success') throw new Error(p.failed_error || 'payment did not finish');
  return { hash: r.payment_hash, fee: ckb(p.fee || '0x0'), note };
}

// ---------- AI controller ----------
// A payment goes to a listed seller, or to any Fiber invoice a teammate pastes (an "external" seller on the public network).
function merchantOf(spend) {
  if (spend.payInvoice) return { id: 'inv:' + spend.payee, name: spend.merchantName, category: spend.category || 'Other', known: state.spends.some((x) => x.id !== spend.id && x.payee === spend.payee && x.status === 'paid') };
  return MERCHANTS.find((m) => m.id === spend.merchantId);
}
function hardRules(spend, member) {
  const p = state.policy;
  const merchant = merchantOf(spend);
  const flags = [];
  if (spend.amount > p.aiAutoApproveMax) flags.push(`over the ${p.aiAutoApproveMax} CKB the AI may approve alone`);
  const allowed = p.allowedCategories[member.team] || [];
  if (merchant.category !== 'Fiber invoice' && !allowed.includes(merchant.category)) flags.push(`${merchant.category} is outside ${member.team}'s categories`);
  if (!merchant.known) flags.push(`first payment to ${merchant.name}`);
  const h = new Date().getHours();
  if (h >= p.quietHours[0] && h < p.quietHours[1]) flags.push('made at night');
  const recentSame = state.spends.filter((s) => s.id !== spend.id && s.memberId === member.id && s.merchantId === spend.merchantId && Date.now() - s.at < 3600e3 && s.status !== 'refused').length;
  if (recentSame >= 2) flags.push('third payment to the same seller within an hour');
  return { flags, merchant };
}

const MODELS = [GEMINI_MODEL, ...(process.env.GEMINI_FALLBACK || 'gemini-flash-lite-latest').split(',')];
async function gemini(prompt, schemaHint) {
  if (!GEMINI_KEY) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = await geminiOnce(prompt, schemaHint, MODELS[Math.min(attempt, MODELS.length - 1)]);
    if (out) return out;
    await sleep(800);
  }
  return null;
}
async function geminiOnce(prompt, schemaHint, model) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt + '\n\nReply with JSON only: ' + schemaHint }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(25000),
    });
    const j = await res.json();
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const t = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('');
    if (!t) console.error('gemini: empty', JSON.stringify(j).slice(0, 300));
    const m = t.match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : null;
  } catch (e) {
    console.error('gemini:', e.message);
    return null;
  }
}

// Two layers: hard rules (code, cannot be argued with) + an AI review that looks for what rules can't see.
// The AI may only ever make things stricter: it can hold a rule-clean payment, never approve a flagged one.
const TZ = process.env.COMPANY_TZ || 'UTC';
async function decide(spend, member) {
  const { flags, merchant } = hardRules(spend, member);
  const past = state.spends.filter((s) => s.id !== spend.id && s.memberId === member.id && ['paid', 'declined', 'awaiting'].includes(s.status));
  const same = past.filter((s) => (s.payee ? 'inv:' + s.payee : s.merchantId) === merchant.id && s.status === 'paid');
  const usual = same.length ? Math.round(same.reduce((a, s) => a + s.amount, 0) / same.length) : null;
  const when = new Date().toLocaleString('en-GB', { timeZone: TZ, weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const history = past.slice(0, 10).map((s) => `${s.merchantName} ${s.amount} CKB "${s.note || ''}" (${s.status})`).join('; ') || 'none yet';
  const ai = await gemini(
    `You are Pocket, the AI finance controller for a small company. Hard policy rules have already run. Your job is the judgement rules can't make.
Teammate: ${member.name}, ${member.role}, team ${member.team}.
Payment: ${spend.amount} CKB to ${merchant.name} (category ${merchant.category}). Their note: "${spend.note || '(no note)'}". Time: ${when} (${TZ}).
Their usual payment to ${merchant.name}: ${usual ? usual + ' CKB' : 'no history'}. Their recent payments: ${history}.
Rules that fired: ${flags.length ? flags.join('; ') : 'none'}.
Look for: a note that doesn't match the seller or the person's job, spending that looks personal rather than business, an amount far above their usual for this seller, a missing or vague note on a larger amount, or a pattern like splitting one purchase into several.
Having no payment history is NOT a concern on its own, and listed sellers (Figma, Notion, Google Ads, Uber, Hetzner Cloud, PrintCo) are approved company vendors. Hold only for a clear, specific problem you can name. Most routine payments are fine.
If nothing is off, verdict "fine". If something is off, verdict "concern" and say exactly what in "concern" (max 14 words, plain English, name the numbers).
"reason": one short sentence a busy founder reads in 3 seconds explaining the payment and your view.`,
    '{"verdict":"fine|concern","concern":"string","reason":"string"}'
  );
  const aiConcern = ai?.verdict === 'concern' && ai.concern ? ai.concern : '';
  const decision = flags.length || aiConcern ? 'ask' : 'approve';
  const source = flags.length ? 'rule' : aiConcern ? 'ai' : ai ? 'ai' : 'rules';
  const reason = ai?.reason || (flags.length ? `Needs you: ${flags.join(', ')}.` : `Routine ${merchant.category.toLowerCase()} spend within policy.`);
  return { decision, reason, rules: flags, flags, aiConcern, usual, source, by: ai ? 'ai' : 'rules' };
}

// ---------- spend flow ----------
// 1. company issues a HOLD invoice; 2. teammate's node pays it (budget locked, can't exceed channel);
// 3. controller decides; approve -> settle + company pays the seller; refuse -> cancel, money returns.
async function parseInvoice(invoice) {
  invoice = String(invoice || '').trim().replace(/^fiber:/i, '');
  if (!/^fibt[0-9a-z]+$/i.test(invoice) || invoice.length > 2000) throw new Error('That is not a Fiber testnet invoice (it should start with "fibt")');
  const { invoice: inv } = await rpc('company', 'parse_invoice', { invoice });
  const attrs = Object.assign({}, ...inv.data.attrs);
  if (!inv.amount) throw new Error('This invoice has no amount');
  if (attrs.udt_script) throw new Error('Pocket budgets are in CKB; this invoice asks for a token');
  const expires = Number(BigInt(inv.data.timestamp)) + Number(BigInt(attrs.expiry_time || '0xe10')) * 1000;
  if (expires < Date.now()) throw new Error('This invoice has expired');
  const payee = attrs.payee_public_key || '';
  const shop = await pubkey('shop').catch(() => '');
  return { invoice, amount: ckb(inv.amount), description: attrs.description || '', payee, isOurShop: payee === shop };
}

async function spend({ memberId, merchantId, amount, note, invoice }) {
  const member = MEMBERS.find((m) => m.id === memberId);
  let merchant, ext = null;
  if (invoice) {
    ext = await parseInvoice(invoice);
    amount = ext.amount;
    merchant = { id: 'inv', name: ext.description ? `“${ext.description.slice(0, 40)}”` : `Fiber node ${ext.payee.slice(0, 8)}…`, category: 'Fiber invoice', known: false };
  } else merchant = MERCHANTS.find((m) => m.id === merchantId);
  amount = Number(amount);
  if (!member || !merchant || !(amount > 0) || amount > 1e6) throw new Error('bad request');
  const preimage = '0x' + randomBytes(32).toString('hex');
  const hash = '0x' + createHash('sha256').update(Buffer.from(preimage.slice(2), 'hex')).digest('hex');
  const s = {
    id: randomUUID().slice(0, 8), at: Date.now(), memberId, memberName: member.name, team: member.team,
    merchantId: ext ? 'inv' : merchantId, merchantName: merchant.name, category: merchant.category, amount, note: note || '',
    hash, preimage, status: 'locking',
    ...(ext ? { payInvoice: ext.invoice, payee: ext.payee } : {}),
  };
  state.spends.unshift(s);
  const inv = await rpc('company', 'new_invoice', {
    amount: hex(amount), currency: 'Fibt', description: `${member.name} · ${merchant.name}`.slice(0, 60),
    payment_hash: hash, expiry: '0xe10', hash_algorithm: 'sha256',
  });
  try {
    await rpc(member.node, 'send_payment', { invoice: inv.invoice_address });
  } catch (e) {
    s.status = 'refused';
    s.error = /Insufficient balance|outbound liquidity/i.test(e.message) ? 'Over budget — the Fiber channel refused it' : e.message;
    log('refused', `${member.name}'s ${amount} CKB payment to ${merchant.name} was refused by the network: not enough budget.`, { spendId: s.id });
    await rpc('company', 'cancel_invoice', { payment_hash: hash }).catch(() => {});
    await save();
    return s;
  }
  const st = await waitInvoice('company', hash, ['Received', 'Paid', 'Cancelled', 'Expired']);
  if (st !== 'Received') {
    s.status = 'refused'; s.error = `payment did not arrive (${st})`;
    await save();
    return s;
  }
  s.status = 'held';
  const d = await decide(s, member);
  s.ai = d;
  if (d.decision === 'approve') {
    log('ai', `Approved ${member.name}'s ${amount} CKB to ${merchant.name}. ${d.reason}`, { spendId: s.id });
    await settle(s, 'Pocket AI');
  } else {
    s.status = 'awaiting';
    log('ask', `Holding ${member.name}'s ${amount} CKB to ${merchant.name} for you. ${d.rules.length ? 'Rule: ' + d.rules.join(', ') + '.' : ''}${d.aiConcern ? ' AI noticed: ' + d.aiConcern : ''}`, { spendId: s.id });
  }
  await save();
  return s;
}

async function settle(s, by) {
  await rpc('company', 'settle_invoice', { payment_hash: s.hash, payment_preimage: s.preimage });
  s.approvedBy = by;
  // pay the seller from the company treasury

  // Settle-then-pay is two payments, so a seller failure must never strand the teammate's money:
  // retry the seller up to 3 times, and if it still fails refund the teammate's budget from the treasury.
  let p = null, r = null;
  for (let i = 0; i < 3; i++) {
    try {
      const invoiceToPay = s.payInvoice || (await rpc('shop', 'new_invoice', {
        amount: hex(s.amount), currency: 'Fibt', description: `${s.merchantName} order ${s.id}`, expiry: '0xe10', hash_algorithm: 'sha256',
      })).invoice_address;
      r = await rpc('company', 'send_payment', { invoice: invoiceToPay, max_fee_rate: '0x5' });
      s.route = (r.routers || []).flatMap((x) => x.nodes || []).length || undefined;
      p = await waitPayment('company', r.payment_hash);
      if (p.status === 'Success') break;
    } catch (e) { p = { status: 'Failed', failed_error: e.message }; }
    await sleep(1500);
  }
  s.sellerPayment = { hash: r?.payment_hash, status: p.status, fee: ckb(p.fee || '0x0'), error: p.failed_error || undefined };
  s.paidAt = Date.now();
  if (p.status === 'Success') s.status = 'paid';
  else {
    const member = MEMBERS.find((m) => m.id === s.memberId);
    const back = await keysend('company', member.node, s.amount).catch(() => null);
    s.status = back ? 'refunded' : 'settled';
    s.refund = back;
    log('refused', `Couldn't pay ${s.merchantName} after 3 tries, so ${s.amount} CKB went back to ${s.memberName}'s budget.`, { spendId: s.id });
  }
  if (by !== 'Pocket AI') log('human', `${by} approved ${s.memberName}'s ${s.amount} CKB to ${s.merchantName}. Seller paid.`, { spendId: s.id });
}

async function resolve(id, action, by = 'Founder') {
  const s = state.spends.find((x) => x.id === id);
  if (!s || s.status !== 'awaiting') throw new Error('nothing to decide');
  if (action === 'approve') await settle(s, by);
  else {
    await rpc('company', 'cancel_invoice', { payment_hash: s.hash }).catch(async () => {
      // a held (Received) invoice can't be cancelled via cancel_invoice on some versions; let it time out
    });
    s.status = 'declined';
    log('human', `${by} declined ${s.memberName}'s ${s.amount} CKB to ${s.merchantName}. The money went back to their budget.`, { spendId: s.id });
  }
  await save();
  return s;
}

// ---------- budgets ----------
async function balances() {
  const out = {};
  for (const m of MEMBERS) {
    const c = await channelWith(m.node, 'company').catch(() => null);
    const held = state.spends.filter((x) => x.memberId === m.id && ['locking', 'held', 'awaiting'].includes(x.status)).reduce((a, x) => a + x.amount, 0);
    out[m.id] = c ? { available: ckb(c.local_balance) - held, held, capacity: ckb(c.local_balance) + ckb(c.remote_balance), channelId: c.channel_id, outpoint: c.channel_outpoint } : null;
  }
  const shop = await channelWith('company', 'shop').catch(() => null);
  out.treasury = { inChannels: 0 };
  const { channels } = await rpc('company', 'list_channels', {});
  out.treasury.inChannels = channels.reduce((a, c) => a + ckb(c.local_balance), 0);
  out.treasury.channels = channels.length;
  out.shopReceived = shop ? ckb(shop.remote_balance) : 0;
  return out;
}

async function topUp(memberId, amount, by = 'Founder') {
  const m = MEMBERS.find((x) => x.id === memberId);
  const r = await keysend('company', m.node, amount);
  log('budget', `${by} added ${amount} CKB to ${m.name}'s budget.`);
  await save();
  return r;
}
async function reclaim(memberId, amount, by = 'Founder') {
  const m = MEMBERS.find((x) => x.id === memberId);
  const r = await keysend(m.node, 'company', amount);
  log('budget', `${by} took back ${amount} CKB unused budget from ${m.name}.`);
  await save();
  return r;
}
async function move(fromId, toId, amount, by = 'Founder') {
  const a = MEMBERS.find((x) => x.id === fromId), b = MEMBERS.find((x) => x.id === toId);
  await keysend(a.node, 'company', amount);
  await keysend('company', b.node, amount);
  log('budget', `${by} moved ${amount} CKB from ${a.name} (${a.team}) to ${b.name} (${b.team}).`);
  await save();
}

// ---------- AI insights (suggestions the founder can accept in one tap) ----------
async function insights() {
  const bal = await balances();
  const week = state.spends.filter((s) => Date.now() - s.at < 7 * 864e5);
  const byTeam = {};
  for (const s of week.filter((s) => s.status === 'paid')) byTeam[s.team] = (byTeam[s.team] || 0) + s.amount;
  const suggestions = [];
  const low = MEMBERS.filter((m) => bal[m.id] && bal[m.id].available < 1000);
  const high = MEMBERS.filter((m) => bal[m.id] && bal[m.id].available > 3000);
  for (const l of low) {
    const h = high.find((x) => x.id !== l.id);
    if (h) suggestions.push({ type: 'move', from: h.id, to: l.id, amount: Math.min(1500, Math.floor(bal[h.id].available / 3)), text: `${l.name} is nearly out (${Math.floor(bal[l.id].available)} CKB left) while ${h.name} has ${Math.floor(bal[h.id].available)} unused.` });
  }
  for (const m of MEMBERS) {
    const last = state.spends.find((s) => s.memberId === m.id && s.status === 'paid');
    if (bal[m.id] && bal[m.id].available > 2000 && (!last || Date.now() - last.at > state.policy.idleDays * 864e5) && !suggestions.some((x) => x.from === m.id)) {
      suggestions.push({ type: 'reclaim', member: m.id, amount: Math.floor(bal[m.id].available / 2), text: `${m.name} hasn't spent in ${state.policy.idleDays}+ days. Take back half of the idle budget?` });
    }
  }
  const lines = week.map((s) => `${s.memberName} (${s.team}) ${s.amount} CKB ${s.merchantName} [${s.category}] ${s.status}${s.approvedBy ? ' by ' + s.approvedBy : ''}${s.error ? ' — reason: ' + s.error : ''}`).join('\n') || 'no spending yet';
  const ai = await gemini(
    `You are Pocket, an AI finance controller. Summarise this company's spending this week for the founder in 2 short plain sentences. Use ONLY facts in the list below; never invent reasons or events. 'refused' means the Fiber network blocked it because the budget was too small. No jargon.\n${lines}\nBudgets left: ${MEMBERS.map((m) => `${m.name} ${bal[m.id] ? Math.floor(bal[m.id].available) : '?'} CKB`).join(', ')}`,
    '{"summary":"string"}'
  );
  const paid = week.filter((s) => s.status === 'paid');
  const auto = paid.filter((s) => s.approvedBy === 'Pocket AI').length;
  return {
    summary: ai?.summary || `${paid.length} payments this week, ${auto} approved automatically.`,
    byTeam, suggestions, stats: { paid: paid.length, auto, held: state.spends.filter((s) => s.status === 'awaiting').length, refused: week.filter((s) => s.status === 'refused').length },
  };
}

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function body(req) {
  let b = '';
  for await (const c of req) { b += c; if (b.length > 1e5) throw new Error('too big'); }
  return b ? JSON.parse(b) : {};
}
const publicSpend = (s) => { const { preimage, ...rest } = s; return rest; };
let busy = Promise.resolve(); // money moves one at a time
const serial = (fn) => (busy = busy.then(fn, fn));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'POST' && ADMIN_TOKEN && req.headers['x-pocket-key'] !== ADMIN_TOKEN) return send(res, 401, { error: 'demo key needed' });
      if (url.pathname === '/api/state') {
        const bal = await balances();
        return send(res, 200, { members: MEMBERS, merchants: MERCHANTS, policy: state.policy, balances: bal, spends: state.spends.slice(0, 60).map(publicSpend), events: state.events.slice(0, 60), ai: !!GEMINI_KEY, nodes: Object.fromEntries(await Promise.all(Object.keys(NODES).map(async (n) => [n, await pubkey(n).catch(() => null)]))) });
      }
      if (url.pathname === '/api/insights') return send(res, 200, await insights());
      if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
      const b = await body(req);
      if (url.pathname === '/api/parse') return send(res, 200, await parseInvoice(b.invoice));
      if (url.pathname === '/api/spend') return send(res, 200, publicSpend(await serial(() => spend(b))));
      if (url.pathname === '/api/resolve') return send(res, 200, publicSpend(await serial(() => resolve(b.id, b.action))));
      if (url.pathname === '/api/topup') return send(res, 200, await serial(() => topUp(b.memberId, Number(b.amount))));
      if (url.pathname === '/api/reclaim') return send(res, 200, await serial(() => reclaim(b.memberId, Number(b.amount))));
      if (url.pathname === '/api/move') return send(res, 200, await serial(() => move(b.from, b.to, Number(b.amount))));
      if (url.pathname === '/api/policy') {
        const n = Number(b.aiAutoApproveMax);
        if (n >= 0 && n <= 100000) state.policy.aiAutoApproveMax = n;
        log('policy', `AI approval limit set to ${state.policy.aiAutoApproveMax} CKB.`);
        await save();
        return send(res, 200, state.policy);
      }
      return send(res, 404, { error: 'not found' });
    }
    let p = path.normalize(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.join(ROOT, 'public', p);
    if (!file.startsWith(path.join(ROOT, 'public'))) return send(res, 403, { error: 'no' });
    const data = await readFile(file).catch(() => null);
    if (!data) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    send(res, 500, { error: String(e.message || e).slice(0, 300) });
  }
});

// Fiber nodes don't remember local peers across restarts: reconnect company <-> everyone.
async function linkPeers() {
  for (const n of ['ada', 'kofi', 'shop']) {
    const port = Number(new URL(NODES[n].rpc).port) + 1;
    const host = process.env.P2P_HOST || '127.0.0.1';
    await rpc('company', 'connect_peer', { pubkey: await pubkey(n), address: `/ip4/${host}/tcp/${port}`, save: false }).catch((e) => console.error('peer', n, e.message));
  }
}
async function keepLinked() {
  try {
    const { peers } = await rpc('company', 'list_peers');
    const have = new Set(peers.map((p) => p.pubkey));
    for (const n of ['ada', 'kofi', 'shop']) if (!have.has(await pubkey(n))) { await linkPeers(); break; }
  } catch (e) { console.error('link', e.message); }
}

await load();
await keepLinked();
setInterval(keepLinked, 30000);
server.listen(PORT, HOST, () => console.log(`Pocket on http://${HOST}:${PORT} · AI ${GEMINI_KEY ? 'on' : 'off (rules only)'}`));
