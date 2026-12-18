'use strict';
/* I miei conti — app personale, dati sul dispositivo + sincronizzazione con il proprio Google Drive. */
const VERSION = '1.7.1';
const COLLS = ['accounts', 'categories', 'tx', 'recurring'];
const GROUPS = [['bank', 'Banche'], ['cash', 'Contanti'], ['savings', 'Risparmi e investimenti'], ['loan', 'Prestiti da restituire'], ['other', 'Altri conti']];
const SYM = { EUR: '€', PEN: 'S/', GBP: '£', USD: '$', AUD: 'A$', MXN: 'MX$', CLP: 'CLP' };
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MSHORT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const SHARED_HINT = new Set(['Cibo', 'Trasporti', 'Vita sociale', 'Casa']);

const S = { db: null, view: 'conti', p: {}, sel: new Set(), selMode: false, visible: [], lastSel: null, sheet: null, token: null, tokenExp: 0, syncing: false, lastSync: null, syncErr: null, dirty: false };

/* ---------------- utilità ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => new Date().toISOString();
const uid = (p = 't') => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const ym = (date) => date.slice(0, 7);
function fmt(v, cur = 'EUR', sign = false) {
  const n = Number(v) || 0;
  const s = Math.abs(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  const sg = n < 0 ? '− ' : (sign && n > 0 ? '+ ' : '');
  return `${sg}${SYM[cur] || cur} ${s}`;
}
const fmt0 = (v, cur = 'EUR') => `${(Number(v) < 0 ? '− ' : '')}${SYM[cur] || cur} ${Math.round(Math.abs(Number(v) || 0)).toLocaleString('it-IT', { useGrouping: 'always' })}`;
function parseNum(s) {
  if (typeof s === 'number') return s;
  s = String(s ?? '').trim().replace(/[€$£\s']|S\/|PEN|EUR|GBP/g, '');
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > ld) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return neg ? -n : n;
}
const r2 = (n) => Math.round(n * 100) / 100;
function dLabel(date) { const [y, m, d] = date.split('-'); return `${+d} ${MSHORT[+m - 1].toLowerCase()} ${y}`; }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600); }
function addMonths(date, n, day) {
  const [y, m] = date.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return isoDate(new Date(d.getFullYear(), d.getMonth(), Math.min(day, last)));
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const icon = {
  home: '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  luca: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M15.5 14.6c2.6-.3 4.9 1.3 5.6 4.4"/>',
  bank: '<path d="M3 10h18L12 4 3 10ZM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  back: '<path d="m15 18-6-6 6-6"/>', next: '<path d="m9 18 6-6-6-6"/>', close: '<path d="M18 6 6 18M6 6l12 12"/>',
  repeat: '<path d="M17 2 21 6l-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', warn: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
};
const svg = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[n]}</svg>`;

/* ---------------- archivio locale (IndexedDB) ---------------- */
const IDB = {
  open() { return new Promise((ok, ko) => { const r = indexedDB.open('miei-conti', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); },
  async get(k) { const db = await this.open(); return new Promise((ok, ko) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((ok, ko) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); }); },
};
function emptyDb() { return { accounts: {}, categories: {}, tx: {}, recurring: {}, settings: { id: 'settings', mainCurrency: 'EUR', labels: ['Casa', 'Terreno', 'Società'], monthlyRates: { PEN: {} }, lastRates: {}, updatedAt: '1970-01-01T00:00:00Z' } }; }
function fromExport(data) {
  const db = emptyDb();
  for (const c of COLLS) for (const r of data[c] || []) db[c][r.id] = r;
  if (data.settings) db.settings = Object.assign(db.settings, data.settings);
  return db;
}
function toExport(db) {
  const o = { app: 'soldi', version: 1, exportedAt: now(), settings: db.settings };
  for (const c of COLLS) o[c] = Object.values(db[c]);
  return o;
}
let saveTimer = null;
function save(touchSync = true) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => IDB.set('db', S.db).catch((e) => toast('Errore nel salvataggio: ' + e.message)), 150);
  if (touchSync) { S.dirty = true; localStorage.setItem('dirty', '1'); scheduleSync(); }
}
function put(coll, rec) { rec.updatedAt = now(); S.db[coll][rec.id] = rec; save(); }
function del(coll, id) { const r = S.db[coll][id]; if (!r) return; r.deleted = true; r.updatedAt = now(); save(); }
const live = (coll) => Object.values(S.db[coll]).filter((r) => !r.deleted);

/* ---------------- cambi ---------------- */
function lastRate(cur) {
  if (cur === 'EUR') return 1;
  const lr = S.db.settings.lastRates || {};
  if (lr[cur]) return lr[cur];
  const m = S.db.settings.monthlyRates?.[cur]; if (m) { const k = Object.keys(m).sort().pop(); if (k) return m[k]; }
  return { PEN: 3.9, GBP: 0.84, USD: 1.16, AUD: 1.66, MXN: 20.5, CLP: 1015 }[cur] || 1;
}
function monthRate(cur, month) {
  if (cur === 'EUR') return 1;
  const daily = S.db.settings.dailyRates || {};
  const vals = Object.entries(daily).filter(([d]) => d.startsWith(month)).map(([, v]) => v[cur]).filter(Boolean);
  const seed = S.db.settings.monthlyRates?.[cur]?.[month];
  if (vals.length) {
    const w = (S.db.settings.seedWeights || {})[month] || 0;
    if (seed && w) return (seed * w + vals.reduce((a, b) => a + b, 0)) / (w + vals.length);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  return seed || lastRate(cur);
}
function toEur(amount, cur, date) { return cur === 'EUR' ? amount : amount / monthRate(cur, ym(date || today())); }
async function refreshRates() {
  if (!navigator.onLine) return;
  const st = S.db.settings; const d = today();
  if (st.dailyRates?.[d]) return;
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/EUR'); if (!r.ok) return;
    const j = await r.json(); if (j.result !== 'success') return;
    const keep = ['PEN', 'GBP', 'USD', 'AUD', 'MXN', 'CLP'];
    const rates = {}; keep.forEach((k) => j.rates[k] && (rates[k] = j.rates[k]));
    st.dailyRates = st.dailyRates || {}; st.dailyRates[d] = rates; st.lastRates = rates;
    if (!st.seedWeights) st.seedWeights = { '2026-12': 14 };
    st.updatedAt = now(); save();
  } catch (e) { /* senza linea o servizio non raggiungibile: si usa l'ultimo cambio */ }
}

/* ---------------- calcoli ---------------- */
const acc = (id) => S.db.accounts[id];
const cat = (id) => S.db.categories[id];
const curOf = (t) => (t.accountId ? acc(t.accountId)?.currency : t.currency) || 'EUR';
function eurOf(t) { if (typeof t.eur === 'number' && t.source !== 'app-edit') return t.eur; return toEur(t.amount, curOf(t), t.date); }
function catPath(id) { const c = cat(id); if (!c) return 'Senza categoria'; const p = c.parentId && cat(c.parentId); return p ? `${p.name} › ${c.name}` : c.name; }
function topCat(id) { const c = cat(id); if (!c) return null; return c.parentId ? cat(c.parentId) : c; }
function balances(upto) {
  const b = {};
  for (const a of Object.values(S.db.accounts)) b[a.id] = a.deleted ? 0 : (a.opening || 0);
  for (const t of live('tx')) {
    if (upto && t.date > upto) continue;
    if (t.type === 'in' && t.accountId) b[t.accountId] = (b[t.accountId] || 0) + t.amount;
    else if (t.type === 'out' && t.accountId) b[t.accountId] = (b[t.accountId] || 0) - t.amount;
    else if (t.type === 'transfer') { b[t.accountId] = (b[t.accountId] || 0) - t.amount; b[t.toAccountId] = (b[t.toAccountId] || 0) + (t.toAmount ?? t.amount); }
    else if (t.type === 'adj' && t.accountId) b[t.accountId] = (b[t.accountId] || 0) + t.amount;
  }
  return b;
}
function lucaEffect(t) {
  const op = S.db.settings.lucaOpening; if (!op || t.deleted || t.date <= op.date) return 0;
  const cur = curOf(t); const rate = monthRate(cur, ym(t.date)); const E = (x) => x / rate;
  if (t.lucaRepay) return -E(t.amount);
  const L = t.luca; if (!L || t.type !== 'out') return 0;
  const a = t.amount;
  if (L.paidBy === 'luca') {
    if (L.mode === 'half') return -E(a / 2);
    if (L.mode === 'none') return -E(a);
    if (L.mode === 'custom') return -E(a - (L.share || 0));
    return 0;
  }
  if (L.mode === 'half') return E(a / 2);
  if (L.mode === 'his') return E(a);
  if (L.mode === 'custom') return E(L.share || 0);
  return 0;
}
function lucaBalance() { const op = S.db.settings.lucaOpening || { amount: 0 }; return live('tx').reduce((s, t) => s + lucaEffect(t), op.amount); }
const lucaTodo = () => live('tx').filter((t) => t.lucaTodo && !t.luca && t.date > (S.db.settings.lucaOpening?.date || '')).sort((a, b) => b.date.localeCompare(a.date));
const needsCheck = () => live('tx').filter((t) => t.needsCheck).sort((a, b) => a.date.localeCompare(b.date));
const countsAsMine = (t) => (t.type === 'in' || t.type === 'out') && t.accountId && !t.lucaRepay;

/* ---------------- ricorrenti ---------------- */
function processRecurring() {
  const td = today(); let made = 0;
  for (const r of live('recurring')) {
    if (!r.active || !r.auto) continue;
    let guard = 0;
    while (r.nextDate && r.nextDate <= td && guard++ < 24) {
      const id = `r-${r.id}-${r.nextDate}`;
      if (!S.db.tx[id]) {
        S.db.tx[id] = { id, date: r.nextDate, type: r.type, accountId: r.accountId, amount: r.amount, categoryId: r.categoryId, note: r.name, labels: [...(r.labels || [])], luca: r.luca ? { ...r.luca } : null, recurringId: r.id, autoAdded: true, source: 'app', updatedAt: now() };
        made++;
      }
      r.nextDate = addMonths(r.nextDate, 1, r.day || +r.nextDate.slice(8)); r.updatedAt = now();
    }
  }
  if (made) save();
  return made;
}
function alerts() {
  const out = []; const bal = balances(); const lim = isoDate(new Date(Date.now() + 14 * 864e5));
  const recs = live('recurring').filter((r) => r.active && r.nextDate && r.nextDate <= lim && r.type === 'out').sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const used = {};
  for (const r of recs) {
    const a = acc(r.accountId); if (!a) continue;
    used[a.id] = (used[a.id] || 0) + r.amount;
    const after = (bal[a.id] || 0) - used[a.id];
    if (after < (a.minBalance || 0)) out.push({ kind: 'low', r, a, after });
  }
  const recent = live('tx').filter((t) => t.autoAdded && !t.seen && t.date >= isoDate(new Date(Date.now() - 10 * 864e5)));
  for (const t of recent) out.push({ kind: 'auto', t });
  return out;
}

/* ---------------- sincronizzazione Google Drive ---------------- */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE = 'miei-conti.json';
let gisReady = null, syncTimer = null, tokenClient = null;
function loadGis() {
  if (gisReady) return gisReady;
  gisReady = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = () => { gisReady = null; ko(new Error('Non riesco a raggiungere Google')); }; document.head.appendChild(s); });
  return gisReady;
}
function tokenValid() { return S.token && Date.now() < S.tokenExp - 60000; }
async function requestToken() {
  const cid = S.db.settings.clientId || localStorage.getItem('clientId');
  if (!cid) throw new Error('Manca il codice Client ID: inseriscilo in Impostazioni');
  await loadGis();
  return new Promise((ok, ko) => {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: cid, scope: SCOPE, prompt: localStorage.getItem('driveConsent') ? '' : 'consent',
      callback: (r) => { if (r.error) return ko(new Error(r.error_description || r.error)); S.token = r.access_token; S.tokenExp = Date.now() + (r.expires_in || 3600) * 1000; localStorage.setItem('driveConsent', '1'); localStorage.setItem('tok', JSON.stringify([S.token, S.tokenExp])); ok(); },
      error_callback: (e) => ko(new Error(e.message || 'Accesso annullato')),
    });
    tokenClient.requestAccessToken();
  });
}
async function gfetch(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + S.token } });
  if (r.status === 401) { S.token = null; throw new Error('Accesso a Drive scaduto'); }
  if (!r.ok) throw new Error('Drive: errore ' + r.status);
  return r;
}
function merge(local, remote) {
  const out = emptyDb(); let changedLocal = false, changedRemote = false;
  for (const c of COLLS) {
    const ids = new Set([...Object.keys(local[c] || {}), ...Object.keys(remote[c] || {})]);
    for (const id of ids) {
      const a = local[c]?.[id], b = remote[c]?.[id];
      if (!b) { out[c][id] = a; changedRemote = true; } else if (!a) { out[c][id] = b; changedLocal = true; } else if ((a.updatedAt || '') >= (b.updatedAt || '')) { out[c][id] = a; if (a.updatedAt !== b.updatedAt) changedRemote = true; } else { out[c][id] = b; changedLocal = true; }
    }
  }
  const sa = local.settings, sb = remote.settings || sa;
  const freshLocal = !Object.keys(local.tx || {}).length;
  const newer = freshLocal ? sb : ((sa.updatedAt || '') >= (sb.updatedAt || '') ? sa : sb);
  const older = newer === sa ? sb : sa;
  out.settings = { ...older, ...newer, clientId: sa.clientId || sb.clientId };
  out.settings.dailyRates = Object.assign({}, sb.dailyRates, sa.dailyRates);
  out.settings.monthlyRates = { PEN: Object.assign({}, older.monthlyRates?.PEN, newer.monthlyRates?.PEN) };
  if (newer === sb && sb !== sa) changedLocal = true; else if (sa.updatedAt !== sb.updatedAt) changedRemote = true;
  return { db: out, changedLocal, changedRemote };
}
async function sync(interactive = false) {
  if (S.syncing) return;
  if (!navigator.onLine) { S.syncErr = 'Senza linea: sincronizzo quando torna'; renderTop(); return; }
  if (!tokenValid()) { if (!interactive) { renderTop(); return; } }
  S.syncing = true; S.syncErr = null; renderTop();
  try {
    if (!tokenValid()) await requestToken();
    const q = encodeURIComponent(`name='${FILE}'`);
    const list = await (await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`)).json();
    const f = list.files?.[0];
    let merged = { db: S.db, changedLocal: false, changedRemote: true };
    if (f) {
      const remote = fromExport(await (await gfetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`)).json());
      merged = merge(S.db, remote);
    }
    if (merged.changedLocal) { S.db = merged.db; await IDB.set('db', S.db); }
    if (merged.changedRemote || !f) {
      const body = JSON.stringify(toExport(merged.db));
      if (f) await gfetch(`https://www.googleapis.com/upload/drive/v3/files/${f.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
      else {
        const fd = new FormData();
        fd.append('metadata', new Blob([JSON.stringify({ name: FILE, parents: ['appDataFolder'] })], { type: 'application/json' }));
        fd.append('file', new Blob([body], { type: 'application/json' }));
        await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: fd });
      }
    }
    S.dirty = false; localStorage.removeItem('dirty'); S.lastSync = new Date(); localStorage.setItem('lastSync', S.lastSync.toISOString());
    if (merged.changedLocal) { processRecurring(); scanTransfers(); render(); }
  } catch (e) { S.syncErr = e.message; }
  S.syncing = false; renderTop();
}
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { if (tokenValid()) sync(false); else renderTop(); }, 4000); }

/* ---------------- navigazione ---------------- */
const NAV = [['conti', 'Conti', 'home'], ['calendario', 'Calendario', 'cal'], ['menu', 'Menu', 'list'], ['grafici', 'Grafici', 'chart']];
const SIDE_EXTRA = [['riepiloghi', 'Riepiloghi', 'list'], ['mesi', 'Entrate e uscite per mese', 'chart'], ['movimenti', 'Movimenti e ricerca', 'search'], ['luca', 'Conti con Luca', 'luca'], ['prestiti', 'Prestiti', 'bank'], ['controllo', 'Controllo banca', 'bank'], ['ricorrenti', 'Ricorrenti', 'repeat'], ['impostazioni', 'Impostazioni', 'gear']];
function go(view, p = {}) { if (view !== S.view) { S.selMode = false; S.sel.clear(); } S.view = view; S.p = p; history.pushState({ view, p }, '', '#' + view); render(); window.scrollTo(0, 0); }
window.addEventListener('popstate', (e) => { if (S.sheet) { closeSheet(false); return; } const st = e.state || { view: 'conti', p: {} }; S.view = st.view; S.p = st.p || {}; render(); });
function renderNav() {
  const SUB = ['riepiloghi', 'mesi', 'movimenti', 'luca', 'prestiti', 'controllo', 'ricorrenti', 'impostazioni'];
  const cur = (v) => S.view === v || (v === 'menu' && SUB.includes(S.view) && window.innerWidth < 900);
  const mk = ([v, l, i]) => `<button data-go="${v}" ${cur(v) ? 'aria-current="page"' : ''}>${svg(i)}<span>${l}</span></button>`;
  $('#bottomnav').innerHTML = NAV.map(mk).join('');
  $('#sidenav').innerHTML = NAV.filter(([v]) => v !== 'menu').map(mk).join('') + '<div style="height:10px"></div>' + SIDE_EXTRA.map(mk).join('');
}
function syncChip() {
  const hasId = S.db.settings.clientId || localStorage.getItem('clientId');
  if (!hasId) return `<button class="syncchip gray" data-go="impostazioni">Drive non collegato</button>`;
  if (S.syncing) return `<span class="syncchip gray">Sincronizzo…</span>`;
  if (!navigator.onLine) return `<span class="syncchip off">Senza linea · salvato qui</span>`;
  if (S.syncErr) return `<button class="syncchip off" data-action="sync">${esc(S.syncErr.length > 34 ? 'Tocca per sincronizzare' : S.syncErr)}</button>`;
  if (!tokenValid()) return `<button class="syncchip off" data-action="sync">${S.dirty ? 'Da sincronizzare · tocca' : 'Tocca per sincronizzare'}</button>`;
  return `<button class="syncchip ok" data-action="sync">✓ Drive aggiornato</button>`;
}
const TITLES = { conti: 'I miei conti', calendario: 'Calendario', riepiloghi: 'Riepiloghi', grafici: 'Grafici', luca: 'Conti con Luca', categoria: 'Categoria', menu: 'Menu', prestiti: 'Prestiti da restituire', mesi: 'Entrate e uscite per mese', controllo: 'Controllo banca', ricorrenti: 'Pagamenti ricorrenti', movimenti: 'Tutti i movimenti', impostazioni: 'Impostazioni', conto: 'Conto', benvenuta: 'Benvenuta' };
function renderTop() {
  const d = new Date();
  const sub = S.view === 'conti' ? `<div class="sub">${d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : '';
  const back = ['luca', 'controllo', 'ricorrenti', 'movimenti', 'impostazioni', 'conto', 'categoria', 'riepiloghi', 'prestiti', 'mesi'].includes(S.view) ? `<button class="iconbtn only-mobile" data-action="back" aria-label="Indietro" style="margin-left:-10px">${svg('back')}</button>` : '';
  const title = S.view === 'conto' ? (acc(S.p.id)?.name || 'Conto') : S.view === 'categoria' ? (cat(S.p.id)?.name || 'Senza categoria') : TITLES[S.view];
  $('#top').innerHTML = `<div class="row" style="justify-content:flex-start;gap:4px">${back}<div><h1>${esc(title)}</h1>${sub}</div></div><div class="row" style="gap:4px">${syncChip()}${S.view !== 'movimenti' ? `<button class="iconbtn" data-go="movimenti" aria-label="Cerca movimenti">${svg('search')}</button>` : ''}${S.view === 'conti' ? `<button class="iconbtn" data-go="impostazioni" aria-label="Impostazioni">${svg('gear')}</button>` : ''}</div>`;
}
function render() {
  if (!S.db) return;
  renderNav(); renderTop();
  // la ricerca e i filtri restano anche dopo aver aperto e chiuso un movimento
  if (!S.sheet) { try { history.replaceState({ view: S.view, p: S.p }, '', '#' + S.view); } catch (_) {} }
  const v = VIEWS[S.view] || VIEWS.conti;
  $('#view').innerHTML = v();
  $('#fab').hidden = S.view !== 'conti';
  after[S.view]?.();
}
const after = {};

/* ---------------- viste ---------------- */
const VIEWS = {};
function rowOpen(t) {
  if (!S.selMode) return `class="item${t.ok ? ' okrow' : ''}" data-edit="${t.id}"`;
  const on = S.sel.has(t.id);
  return `class="item${on ? ' selected' : ''}${t.ok ? ' okrow' : ''}" data-sel="${t.id}" aria-pressed="${on}"`;
}
const selBox = (t) => (S.selMode ? `<span class="cbox" aria-hidden="true">${S.sel.has(t.id) ? '✓' : ''}</span>` : '');
const okMark = (t) => (t.ok ? '<span class="okmark" title="Controllato">✓ controllato</span> ' : '');
function selBar() {
  if (!S.selMode) return `<button class="btn small ghost" data-action="sel-on">Seleziona</button>`;
  const ids = [...S.sel]; const txs = ids.map((id) => S.db.tx[id]).filter(Boolean);
  const tot = {}; for (const t of txs) { if (t.type !== 'in' && t.type !== 'out') continue; const c = curOf(t); tot[c] = (tot[c] || 0) + (t.type === 'in' ? t.amount : -t.amount); }
  return `<div class="selbar"><strong>${ids.length} selezionati</strong><span class="num small">${Object.entries(tot).map(([c, v]) => fmt(v, c, true)).join(' · ')}</span>
    <span class="wrap"><button class="btn small ghost" data-action="sel-all">Tutti</button><button class="btn small ghost" data-action="sel-none">Nessuno</button>
    <button class="btn small" data-action="sel-ok" ${ids.length ? '' : 'disabled'}>Segna controllati</button><button class="btn small" data-action="sel-edit" ${ids.length ? '' : 'disabled'}>Modifica insieme</button>
    <button class="btn small danger" data-action="sel-del" ${ids.length ? '' : 'disabled'}>Elimina</button><button class="btn small ghost" data-action="sel-off">Fine</button></span></div>`;
}

function txRow(t, showAcc = true) {
  const cur = curOf(t);
  let title, sub, val, cls = '';
  if (t.type === 'adj') {
    title = 'Correzione saldo' + (t.note ? ' · ' + t.note : ''); sub = `${dLabel(t.date)}${showAcc ? ' · ' + (acc(t.accountId)?.name || '') : ''}`; val = fmt(t.amount, cur, true); if (t.amount > 0) cls = 'pos';
  } else if (t.type === 'transfer') {
    title = t.note || 'Trasferimento'; sub = `${dLabel(t.date)} · ${acc(t.accountId)?.name || '?'} → ${acc(t.toAccountId)?.name || '?'}`; val = fmt(t.amount, cur);
  } else {
    title = t.categoryId ? catPath(t.categoryId) : (t.lucaRepay ? 'Rimborso di Luca' : 'Da classificare');
    if (t.note) title += ' · ' + t.note;
    const accName = t.accountId ? acc(t.accountId)?.name : 'Pagato da Luca';
    sub = `${dLabel(t.date)}${showAcc ? ' · ' + accName : ''}${t.labels?.length ? ' · ' + t.labels.join(', ') : ''}${t.luca && t.luca.mode !== 'none' ? ' · con Luca' : ''}`;
    val = t.type === 'in' ? fmt(t.amount, cur, true) : fmt(-t.amount, cur); if (t.type === 'in') cls = 'pos';
  }
  return `<button ${rowOpen(t)}>${selBox(t)}<span class="t"><span>${esc(title)}</span><span class="s">${okMark(t)}${esc(sub)}</span></span><span class="v num ${cls}">${val}</span></button>`;
}
function monthSums(month) {
  let inc = 0, out = 0;
  for (const t of live('tx')) { if (!t.date.startsWith(month) || !countsAsMine(t)) continue; if (t.type === 'in' && !cat(t.categoryId)?.noStats) inc += eurOf(t); else if (t.type === 'out') out += eurOf(t); }
  return { inc, out };
}

VIEWS.benvenuta = () => `
  <div class="stack" style="margin-top:12px">
    <div class="card pad stack">
      <strong style="font-size:17px">Iniziamo</strong>
      <span class="muted" style="line-height:1.5">Se è il primo dispositivo, carica il file <b>dati-iniziali.json</b>. Se hai già usato l'app su un altro dispositivo, collega Google Drive e i dati arrivano da lì.</span>
      <label class="btn primary" style="text-align:center">Carica dati-iniziali.json<input type="file" accept=".json,application/json" data-import="initial" hidden></label>
      <button class="btn" data-go="impostazioni">Collega Google Drive</button>
      <button class="btn ghost" data-action="start-empty">Inizia senza dati</button>
    </div>
  </div>`;

function accGroups(groups) {
  const bal = balances(); const accs = live('accounts').filter((a) => !a.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  let h = '';
  for (const [g, label] of GROUPS) {
    if (!groups.includes(g)) continue;
    const list = accs.filter((a) => a.group === g && !a.parentId); const kids = accs.filter((a) => a.group === g && a.parentId);
    if (!list.length && !kids.length) continue;
    let tot = 0; [...list, ...kids].forEach((a) => (tot += toEur(bal[a.id] || 0, a.currency)));
    h += `<div class="section"><span>${label}</span><span class="num">≈ ${fmt0(tot)}</span></div><div class="list">`;
    for (const a of [...list, ...kids]) {
      const parent = a.parentId && acc(a.parentId);
      h += `<button class="item" data-go="conto" data-id="${a.id}"><span class="t"><span>${esc(a.name)}</span>${parent ? `<span class="s">dentro ${esc(parent.name)}${a.currency !== parent.currency ? ' · in ' + a.currency : ''}</span>` : ''}</span><span class="v num">${fmt(bal[a.id] || 0, a.currency)}</span></button>`;
    }
    h += '</div>';
  }
  return h;
}
VIEWS.conti = () => {
  const bal = balances(); const m = ym(today()); const ms = monthSums(m); const al = alerts();
  let h = `<div class="grid2" style="margin-top:6px"><div class="kpi"><span>Uscite ${MONTHS[+m.slice(5) - 1]}</span><span class="num">${fmt(ms.out)}</span></div><div class="kpi"><span>Entrate ${MONTHS[+m.slice(5) - 1]}</span><span class="num pos">${fmt(ms.inc)}</span></div></div>`;
  for (const a of al) {
    if (a.kind === 'low') h += `<div class="alert" style="margin-top:10px">${svg('warn', 20)}<div><strong>${dLabel(a.r.nextDate)} · ${esc(a.r.name)} ${fmt(a.r.amount, a.a.currency)}</strong><div>Su ${esc(a.a.name)} resterebbero ${fmt(a.after, a.a.currency)}. Ricordati di ricaricare il conto.</div><div class="acts"><button class="btn small warn" data-go="ricorrenti">Vedi i ricorrenti</button></div></div></div>`;
    else h += `<div class="alert" style="margin-top:10px">${svg('repeat', 20)}<div><strong>Inserito in automatico: ${esc(a.t.note)} ${fmt(a.t.amount, curOf(a.t))}</strong><div>${dLabel(a.t.date)} da ${esc(acc(a.t.accountId)?.name || '')}. Se non è stato pagato, annullalo.</div><div class="acts"><button class="btn small warn" data-action="auto-ok" data-id="${a.t.id}">Va bene</button><button class="btn small warn" data-action="auto-undo" data-id="${a.t.id}">Non è stato pagato</button></div></div></div>`;
  }
  h += accGroups(['bank', 'cash', 'savings', 'other']);
  const arch = live('accounts').filter((a) => a.archived);
  if (arch.length) h += `<details style="margin-top:14px"><summary class="muted small" style="cursor:pointer;padding:6px 2px">Archivio (${arch.length} conti)</summary><div class="list" style="margin-top:6px">${arch.map((a) => `<button class="item" data-go="conto" data-id="${a.id}"><span class="t"><span>${esc(a.name)}</span></span><span class="v num">${fmt(bal[a.id] || 0, a.currency)}</span></button>`).join('')}</div></details>`;
  return h;
};

VIEWS.menu = () => {
  const todo = lucaTodo().length, chk = needsCheck().length; const lb = lucaBalance();
  const bal = balances(); const loans = live('accounts').filter((a) => a.group === 'loan' && !a.archived);
  const loanTot = loans.reduce((x, a) => x + toEur(bal[a.id] || 0, a.currency), 0);
  const recs = live('recurring').filter((r) => r.active).sort((a, b) => (a.nextDate || '').localeCompare(b.nextDate || ''));
  const it = (view, title, sub, val = '', icn = 'next') => `<button class="item" data-go="${view}"><span class="t"><span>${title}</span>${sub ? `<span class="s">${sub}</span>` : ''}</span><span class="row" style="gap:6px"><span class="v num">${val}</span>${svg(icn, 18)}</span></button>`;
  return `${chk ? `<div class="alert" style="margin-top:6px">${svg('warn', 20)}<div><strong>${chk} movimenti da verificare</strong><div class="acts"><button class="btn small warn" data-action="show-check">Verifica</button></div></div></div>` : ''}
  <div class="section"><span>Analisi</span></div><div class="list">
    ${it('riepiloghi', 'Riepiloghi', 'Casa, terreno, società, per categoria')}
    ${it('mesi', 'Entrate e uscite per mese', 'Grafico e mese per mese')}
    ${it('movimenti', 'Ultimi movimenti e ricerca', `${live('tx').length} movimenti`)}
  </div>
  <div class="section"><span>Soldi da avere e da dare</span></div><div class="list">
    ${it('luca', 'Conti con Luca', todo ? `${todo} spese da assegnare` : 'Tutto assegnato', fmt(lb))}
    ${it('prestiti', 'Prestiti da restituire', loans.map((a) => a.name.replace('Prestito ', '')).join(', '), fmt0(loanTot))}
  </div>
  <div class="section"><span>Controlli</span></div><div class="list">
    ${it('controllo', 'Controllo banca', 'Carica il file della banca')}
    ${it('ricorrenti', 'Pagamenti ricorrenti', recs.length ? `prossimo: ${esc(recs[0].name)} il ${dLabel(recs[0].nextDate)}` : 'Nessuno')}
  </div>
  <div class="section"><span>App</span></div><div class="list">${it('impostazioni', 'Impostazioni', 'Drive, backup, categorie, cambi')}</div>`;
};

VIEWS.prestiti = () => {
  const h = accGroups(['loan']);
  return (h || '<div class="empty">Nessun prestito</div>') + '<div class="small muted" style="margin:10px 2px;line-height:1.5">Apri un prestito e tocca "Registra una restituzione" quando restituisci dei soldi: il saldo scende da solo.</div>';
};

VIEWS.mesi = () => {
  let h = '';
  {
    const yr = S.p.hy || today().slice(0, 4); const ms = Array.from({ length: 12 }, (_, i) => `${yr}-${pad(i + 1)}`);
    const ss = ms.map((k) => ({ k, ...monthSums(k) })); const top = Math.max(1, ...ss.map((x) => Math.max(x.inc, x.out)));
    const lastM = yr === today().slice(0, 4) ? +today().slice(5, 7) : 12; const shown = ss.slice(0, lastM).reverse();
    const ti = ss.reduce((a, x) => a + x.inc, 0), to = ss.reduce((a, x) => a + x.out, 0);
    h += `<div class="section"><span>Entrate e uscite per mese</span><span class="row" style="gap:2px;text-transform:none;letter-spacing:0"><button class="iconbtn" data-hy="${+yr - 1}" aria-label="Anno precedente" style="width:34px;height:34px">${svg('back', 18)}</button><span class="num">${yr}</span><button class="iconbtn" data-hy="${+yr + 1}" aria-label="Anno successivo" style="width:34px;height:34px">${svg('next', 18)}</button></span></div>
    <div class="card pad stack"><div class="row"><div class="legend"><span><i style="background:var(--acc)"></i>Entrate ${fmt0(ti)}</span><span><i style="background:var(--bar2)"></i>Uscite ${fmt0(to)}</span></div></div>
    <div class="chart c12" role="img" aria-label="Entrate e uscite mese per mese nel ${yr}">${ss.map((x) => `<button class="col" data-go="calendario" data-m="${x.k}" style="border:0;background:transparent;padding:0;cursor:pointer" aria-label="${MONTHS[+x.k.slice(5) - 1]}: entrate ${fmt(x.inc)}, uscite ${fmt(x.out)}"><div class="bars"><div style="background:var(--acc);height:${Math.round((x.inc / top) * 120)}px"></div><div style="background:var(--bar2);height:${Math.round((x.out / top) * 120)}px"></div></div><span class="small muted">${MSHORT[+x.k.slice(5) - 1][0]}</span></button>`).join('')}</div>
    <div class="small muted">In euro. Tocca un mese per aprirlo nel calendario.</div></div>
    <div class="list" style="margin-top:8px">${shown.map((x) => `<button class="item" data-go="calendario" data-m="${x.k}"><span class="t"><span>${MONTHS[+x.k.slice(5) - 1][0].toUpperCase() + MONTHS[+x.k.slice(5) - 1].slice(1)}</span><span class="s num">entrate ${fmt(x.inc)} · uscite ${fmt(x.out)}</span></span><span class="v num ${x.inc - x.out >= 0 ? 'pos' : ''}">${fmt(x.inc - x.out, 'EUR', true)}</span></button>`).join('')}</div>`;
  }
  return h;
};

VIEWS.conto = () => {
  const a = acc(S.p.id); if (!a) return '<div class="empty">Conto non trovato</div>';
  const txs = live('tx').filter((t) => t.accountId === a.id || t.toAccountId === a.id).sort((x, y) => x.date.localeCompare(y.date));
  let run = a.opening || 0; const rows = [];
  for (const t of txs) {
    const amt = t.type === 'adj' ? t.amount : t.type === 'transfer' ? (t.toAccountId === a.id ? (t.toAmount ?? t.amount) : -t.amount) : (t.type === 'in' ? t.amount : -t.amount);
    run += amt; rows.push([t, amt, run]);
  }
  const lim = S.p.all ? rows.length : 80;
  const shown = rows.slice(-lim).reverse();
  return `<div class="kpi dark" style="margin-top:6px"><span>Saldo</span><span class="num" style="font-size:28px">${fmt(run, a.currency)}</span><span class="s small">${esc(GROUPS.find((g) => g[0] === a.group)?.[1] || '')}${a.parentId ? ' · dentro ' + esc(acc(a.parentId)?.name || '') : ''}</span></div>
  <div class="wrap" style="margin-top:10px">${a.group !== 'loan' ? `<button class="btn small" data-action="new-acc" data-id="${a.id}">+ Aggiungi</button>` : ''}<button class="btn small ghost" data-action="edit-account" data-id="${a.id}">Modifica conto</button>${a.group !== 'loan' ? `<button class="btn small ghost" data-action="adj" data-id="${a.id}">Correggi saldo</button>` : ''}${a.group === 'loan' ? `<button class="btn small" data-action="repay" data-id="${a.id}">Registra una restituzione</button>` : ''}</div>
  <div class="section"><span>Movimenti</span><span class="row" style="gap:8px;text-transform:none;letter-spacing:0"><span class="num">${rows.length}</span>${S.selMode ? '' : selBar()}</span></div>${S.selMode ? selBar() : ''}
  <div class="list">${(S.visible = shown.map(([t]) => t.id), '')}${shown.map(([t, amt, r]) => `<button ${rowOpen(t)}>${selBox(t)}<span class="t"><span>${esc(t.type === 'adj' ? 'Correzione saldo' + (t.note ? ' · ' + t.note : '') : t.type === 'transfer' ? (t.note || 'Trasferimento') + (t.toAccountId === a.id ? ' da ' + (acc(t.accountId)?.name || '') : ' a ' + (acc(t.toAccountId)?.name || '')) : (t.categoryId ? catPath(t.categoryId) : 'Da classificare') + (t.note ? ' · ' + t.note : ''))}</span><span class="s">${okMark(t)}${dLabel(t.date)} · saldo ${fmt(r, a.currency)}</span></span><span class="v num ${amt > 0 ? 'pos' : ''}">${fmt(amt, a.currency, true)}</span></button>`).join('') || '<div class="empty">Nessun movimento</div>'}</div>
  ${rows.length > lim ? `<button class="btn ghost" style="margin-top:10px;width:100%" data-go="conto" data-id="${a.id}" data-all="1">Mostra tutti (${rows.length})</button>` : ''}`;
};

VIEWS.movimenti = () => {
  const q = (S.p.q || '').trim().toLowerCase(); const ty = S.p.ty || 'all'; const exact = !!S.p.exact;
  let txs = live('tx');
  if (S.p.check) txs = needsCheck();
  if (q) txs = txs.filter((t) => exact ? (t.note || '').trim().toLowerCase() === q : `${t.note || ''} ${catPath(t.categoryId)} ${acc(t.accountId)?.name || ''} ${(t.labels || []).join(' ')} ${String(t.amount).replace('.', ',')} ${t.amount}`.toLowerCase().includes(q));
  if (ty !== 'all') txs = txs.filter((t) => t.type === ty);
  txs = txs.sort((a, b) => b.date.localeCompare(a.date));
  const tot = { in: {}, out: {} };
  for (const t of txs) if (t.type === 'in' || t.type === 'out') { const c = curOf(t); tot[t.type][c] = (tot[t.type][c] || 0) + t.amount; }
  const line = (o) => Object.entries(o).map(([c, v]) => fmt(v, c)).join(' · ') || '—';
  const seg = [['all', 'Tutti'], ['out', 'Uscite'], ['in', 'Entrate'], ['transfer', 'Trasferimenti']].map(([k, l]) => `<button data-mv="ty" data-v="${k}" aria-pressed="${ty === k}">${l}</button>`).join('');
  return `<div class="row" style="gap:8px;margin-top:6px"><input class="in" type="search" placeholder="Cerca per nome, categoria, conto, importo…" value="${esc(S.p.q || '')}" data-search></div>
  <div class="seg" style="margin-top:10px">${seg}</div>
  ${q ? `<label class="row small muted" style="justify-content:flex-start;gap:8px;margin:8px 2px"><input type="checkbox" data-mv-exact ${exact ? 'checked' : ''}> Solo con questo nome esatto</label>` : ''}
  ${S.p.check ? '<div class="alert" style="margin-top:10px">Movimenti da verificare: aprili, correggi importo o categoria e togli la spunta "da verificare".</div>' : ''}
  ${q || ty !== 'all' ? `<div class="grid2" style="margin-top:10px"><div class="kpi"><span>Uscite trovate</span><span class="num" style="font-size:16px">${line(tot.out)}</span></div><div class="kpi"><span>Entrate trovate</span><span class="num pos" style="font-size:16px">${line(tot.in)}</span></div></div>` : ''}
  <div class="section"><span>${txs.length} movimenti</span>${S.selMode ? '' : selBar()}</div>${S.selMode ? selBar() : ''}${(S.visible = txs.slice(0, 300).map((t) => t.id), '')}<div class="list">${txs.slice(0, 300).map((t) => txRow(t)).join('') || '<div class="empty">Nessun risultato</div>'}</div>${txs.length > 300 ? '<div class="empty small">Mostro i primi 300: affina la ricerca</div>' : ''}`;
};

VIEWS.calendario = () => {
  const m = S.p.m || ym(today()); const [y, mo] = m.split('-').map(Number);
  const first = new Date(y, mo - 1, 1); const days = new Date(y, mo, 0).getDate(); const off = (first.getDay() + 6) % 7;
  const per = {}; for (const t of live('tx')) { if (!t.date.startsWith(m) || !countsAsMine(t)) continue; const d = +t.date.slice(8); per[d] = per[d] || { i: 0, o: 0 }; if (t.type === 'in') per[d].i += eurOf(t); else per[d].o += eurOf(t); }
  const ms = monthSums(m); const sel = S.p.d || (m === ym(today()) ? +today().slice(8) : null);
  let cells = '<span class="h">L</span><span class="h">M</span><span class="h">M</span><span class="h">G</span><span class="h">V</span><span class="h">S</span><span class="h">D</span>';
  for (let i = 0; i < off; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const p = per[d]; const isT = `${m}-${pad(d)}` === today();
    cells += `<button data-day="${d}" aria-pressed="${sel === d}" class="${isT ? 'today' : ''}" aria-label="${d} ${MONTHS[mo - 1]}"><span class="d">${d}</span><span class="i num">${p && p.i ? '+' + Math.round(p.i) : ''}</span><span class="o num">${p && p.o ? '−' + Math.round(p.o) : ''}</span></button>`;
  }
  const dayTx = sel ? live('tx').filter((t) => t.date === `${m}-${pad(sel)}`).sort((a, b) => a.type.localeCompare(b.type)) : [];
  const prev = ym(addMonths(m + '-01', -1, 1)), next = ym(addMonths(m + '-01', 1, 1));
  return `<div class="row" style="margin-top:2px"><button class="iconbtn" data-go="calendario" data-m="${prev}" aria-label="Mese precedente">${svg('back')}</button><strong style="font-size:18px">${MONTHS[mo - 1][0].toUpperCase() + MONTHS[mo - 1].slice(1)} ${y}</strong><button class="iconbtn" data-go="calendario" data-m="${next}" aria-label="Mese successivo">${svg('next')}</button></div>
  <div class="grid4" style="grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;margin:6px 0 10px"><div><div class="small muted">Entrate</div><div class="num pos" style="font-weight:650">${fmt(ms.inc)}</div></div><div><div class="small muted">Uscite</div><div class="num" style="font-weight:650">${fmt(ms.out)}</div></div><div><div class="small muted">Differenza</div><div class="num" style="font-weight:650">${fmt(ms.inc - ms.out, 'EUR', true)}</div></div></div>
  <div class="card" style="padding:10px 8px"><div class="cal">${cells}</div></div>
  <div class="small muted" style="margin:6px 2px">Importi del calendario in euro, arrotondati.</div>
  ${sel ? `<div class="section"><span>${sel} ${MONTHS[mo - 1]}</span><button class="btn small" data-action="new-day" data-date="${m}-${pad(sel)}">+ Aggiungi</button></div><div class="list">${dayTx.map((t) => txRow(t)).join('') || '<div class="empty">Nessun movimento</div>'}</div>` : ''}`;
};

function periodFilter(p) {
  const td = today();
  if (p.per === 'anno') { const y = p.y || td.slice(0, 4); return { f: (t) => t.date.startsWith(y), label: y, prev: { y: String(+y - 1) }, next: { y: String(+y + 1) } }; }
  if (p.per === 'mese') { const m = p.m || ym(td); const [y, mo] = m.split('-').map(Number); return { f: (t) => t.date.startsWith(m), label: `${MONTHS[mo - 1]} ${y}`, prev: { m: ym(addMonths(m + '-01', -1, 1)) }, next: { m: ym(addMonths(m + '-01', 1, 1)) } }; }
  return { f: () => true, label: 'da sempre' };
}
VIEWS.riepiloghi = () => {
  const p = S.p; const dim = p.dim || 'Casa'; const per = p.per || 'sempre';
  const labels = S.db.settings.labels || [];
  const pf = periodFilter({ ...p, per });
  if (dim === 'luca') return riepLuca(p, per, pf, labels);
  let txs = live('tx').filter((t) => t.type === 'out' && pf.f(t));
  let title;
  if (labels.includes(dim)) { txs = txs.filter((t) => t.labels?.includes(dim)); title = `Totale speso · ${dim}`; }
  else if (dim === 'luca') { txs = txs.filter((t) => t.luca && t.luca.mode !== 'none'); title = 'Spese divise con Luca (totale speso, non quanto ti deve)'; }
  else { txs = txs.filter((t) => t.accountId); title = 'Totale uscite'; }
  const byCat = (t) => (dim === 'cat' ? (p.top ? cat(t.categoryId)?.name : topCat(t.categoryId)?.name) : catPath(t.categoryId)) || 'Senza categoria';
  const nCats = new Set(txs.map(byCat)).size;
  const by = p.by || (dim !== 'cat' && nCats <= 1 ? 'note' : 'cat');
  const noteKey = (t) => { const n = (t.note || '').trim().replace(/\s+/g, ' '); return n ? n[0].toUpperCase() + n.slice(1) : (cat(t.categoryId)?.name || 'Senza nota'); };
  const groupBy = (t) => (by === 'note' ? noteKey(t) : byCat(t));
  if (dim === 'cat' && p.top) txs = txs.filter((t) => topCat(t.categoryId)?.id === p.top);
  const g = {}; let totE = 0; const totC = {};
  for (const t of txs) {
    const k = groupBy(t); const c = curOf(t); const e = eurOf(t);
    g[k] = g[k] || { e: 0, c: {}, n: 0, ids: [] }; g[k].e += e; g[k].c[c] = (g[k].c[c] || 0) + t.amount; g[k].n++; g[k].ids.push(t.id);
    totE += e; totC[c] = (totC[c] || 0) + t.amount;
  }
  const rows = Object.entries(g).sort((a, b) => b[1].e - a[1].e);
  const one = Object.keys(totC).length === 1 ? Object.keys(totC)[0] : null;
  const chips = [...labels.map((l) => [l, l]), ['luca', 'Con Luca'], ['cat', 'Per categoria']].map(([k, l]) => `<button class="chip" data-rp="dim" data-v="${k}" aria-pressed="${dim === k}">${esc(l)}</button>`).join('');
  const seg = [['sempre', 'Da sempre'], ['anno', 'Anno'], ['mese', 'Mese']].map(([k, l]) => `<button data-rp="per" data-v="${k}" aria-pressed="${per === k}">${l}</button>`).join('');
  const tops = dim === 'cat' ? `<select class="in" data-rp-sel="top" style="margin-top:8px"><option value="">Tutte le categorie</option>${live('categories').filter((c) => !c.parentId && c.type === 'out').sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<option value="${c.id}" ${p.top === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : '';
  const nav = pf.prev ? `<div class="row" style="margin-top:6px"><button class="iconbtn" data-rp-nav="prev" aria-label="Periodo precedente">${svg('back')}</button><strong>${esc(pf.label)}</strong><button class="iconbtn" data-rp-nav="next" aria-label="Periodo successivo">${svg('next')}</button></div>` : '';
  const wide = window.matchMedia('(min-width:900px)').matches;
  const curs = Object.keys(totC).sort();
  let body;
  if (wide) {
    body = `<div class="scroll"><table class="tbl"><thead><tr><th>Voce</th><th class="r">Movimenti</th>${curs.map((c) => `<th class="r">${SYM[c] || c}</th>`).join('')}<th class="r">In euro</th><th class="r">%</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr data-rp-open="${esc(k)}" style="cursor:pointer"><td>${esc(k)}</td><td class="r num">${v.n}</td>${curs.map((c) => `<td class="r num">${v.c[c] ? fmt(v.c[c], c).replace(/^\S+ /, '') : ''}</td>`).join('')}<td class="r num">${fmt(v.e)}</td><td class="r num">${totE ? ((v.e / totE) * 100).toFixed(1).replace('.', ',') : 0}%</td></tr>`).join('')}</tbody><tfoot><tr><th>Totale</th><td class="r num">${txs.length}</td>${curs.map((c) => `<td class="r num"><b>${fmt(totC[c], c).replace(/^\S+ /, '')}</b></td>`).join('')}<td class="r num"><b>${fmt(totE)}</b></td><td class="r">100%</td></tr></tfoot></table></div>`;
  } else {
    body = `<div class="list">${rows.map(([k, v]) => `<button class="item" data-rp-open="${esc(k)}"><span class="t"><span>${esc(k)}</span><span class="s">${v.n} movimenti · ${totE ? ((v.e / totE) * 100).toFixed(1).replace('.', ',') : 0}%</span></span><span class="v num">${Object.keys(v.c).length === 1 ? fmt(Object.values(v.c)[0], Object.keys(v.c)[0]) : fmt(v.e)}</span></button>`).join('') || '<div class="empty">Nessuna spesa in questo periodo</div>'}</div>`;
  }
  const open = p.open && g[p.open] ? `<div class="section"><span>${esc(p.open)}</span><button class="btn small ghost" data-rp-open="">Chiudi</button></div><div class="list">${g[p.open].ids.map((id) => S.db.tx[id]).sort((a, b) => b.date.localeCompare(a.date)).map((t) => txRow(t)).join('')}</div>` : '';
  return `<div class="wrap" style="margin-top:4px">${chips}</div>${tops}<div class="seg" style="margin-top:10px">${seg}</div>${nav}
  <div class="kpi dark" style="margin-top:10px"><span>${esc(title)}</span><span class="num" style="font-size:26px">${one ? fmt(totC[one], one) : fmt(totE)}</span>${one && one !== 'EUR' ? `<span class="s small num">≈ ${fmt0(totE)}</span>` : (!one && curs.length ? `<span class="s small">${curs.map((c) => fmt(totC[c], c)).join(' · ')}</span>` : '')}</div>
  <div class="section"><span>In cosa</span><span class="wrap" style="text-transform:none;letter-spacing:0"><button class="chip" data-rp="by" data-v="cat" aria-pressed="${by === 'cat'}">Per categoria</button><button class="chip" data-rp="by" data-v="note" aria-pressed="${by === 'note'}">Per nota</button></span></div>${body}${open}
  <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn small ghost" data-action="export-rp">Esporta CSV</button></div>`;
};

function rpHeader(p, dim, per, pf, labels) {
  const chips = [...labels.map((l) => [l, l]), ['luca', 'Con Luca'], ['cat', 'Per categoria']].map(([k, l]) => `<button class="chip" data-rp="dim" data-v="${k}" aria-pressed="${dim === k}">${esc(l)}</button>`).join('');
  const seg = [['sempre', 'Da sempre'], ['anno', 'Anno'], ['mese', 'Mese']].map(([k, l]) => `<button data-rp="per" data-v="${k}" aria-pressed="${per === k}">${l}</button>`).join('');
  const nav = pf.prev ? `<div class="row" style="margin-top:6px"><button class="iconbtn" data-rp-nav="prev" aria-label="Periodo precedente">${svg('back')}</button><strong>${esc(pf.label)}</strong><button class="iconbtn" data-rp-nav="next" aria-label="Periodo successivo">${svg('next')}</button></div>` : '';
  return `<div class="wrap" style="margin-top:4px">${chips}</div><div class="seg" style="margin-top:10px">${seg}</div>${nav}`;
}
function riepLuca(p, per, pf, labels) {
  const op = S.db.settings.lucaOpening || { date: '', amount: 0 };
  const g = {}; let tot = 0;
  const add = (k, e, id) => { g[k] = g[k] || { e: 0, n: 0, ids: [] }; g[k].e += e; g[k].n++; if (id) g[k].ids.push(id); tot += e; };
  for (const t of live('tx')) {
    if (!pf.f(t)) continue; const e = lucaEffect(t); if (!e) continue;
    const k = t.lucaRepay ? 'Rimborsi di Luca' : t.luca?.paidBy === 'luca' ? 'Spese pagate da Luca (la tua parte)' : catPath(t.categoryId);
    add(k, e, t.id);
  }
  const inPeriod = op.date && pf.f({ date: op.date });
  if (per === 'sempre' || inPeriod) add(`Saldo di partenza al ${dLabel(op.date)}`, op.amount, null);
  const rows = Object.entries(g).sort((a, b) => b[1].e - a[1].e);
  const title = per === 'sempre' ? 'Luca ti deve, in totale' : `Quanto si è aggiunto · ${pf.label}`;
  const open = p.open && g[p.open] && g[p.open].ids.length ? `<div class="section"><span>${esc(p.open)}</span><button class="btn small ghost" data-rp-open="">Chiudi</button></div><div class="list">${g[p.open].ids.map((id) => S.db.tx[id]).sort((a, b) => b.date.localeCompare(a.date)).map((t) => txRow(t)).join('')}</div>` : '';
  return `${rpHeader(p, 'luca', per, pf, labels)}
  <div class="kpi dark" style="margin-top:10px"><span>${esc(title)}</span><span class="num" style="font-size:26px">${fmt(tot)}</span><span class="s small">La sua parte di ogni spesa divisa, al cambio medio del mese, meno i rimborsi.</span></div>
  <div class="section"><span>In cosa</span><span class="num">${rows.length} voci</span></div>
  <div class="list">${rows.map(([k, v]) => `<button class="item" data-rp-open="${esc(k)}"><span class="t"><span>${esc(k)}</span><span class="s">${v.ids.length ? v.n + ' movimenti' : 'dal foglio Excel'}</span></span><span class="v num">${fmt(v.e)}</span></button>`).join('') || '<div class="empty">Niente in questo periodo</div>'}</div>${open}
  <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn small ghost" data-go="luca">Apri Conti con Luca</button></div>`;
}

VIEWS.grafici = () => {
  const m = S.p.m || ym(today()); const [y, mo] = m.split('-').map(Number); const ty = S.p.ty || 'out';
  const by = {}; let tot = 0;
  for (const t of live('tx')) { if (t.type !== ty || !t.date.startsWith(m) || !countsAsMine(t)) continue; const c = topCat(t.categoryId); const k = c?.id || '-'; by[k] = (by[k] || 0) + eurOf(t); tot += eurOf(t); }
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]); const max = rows[0]?.[1] || 1;
  const months = []; for (let i = 5; i >= 0; i--) months.push(ym(addMonths(m + '-01', -i, 1)));
  const ss = months.map((k) => ({ k, ...monthSums(k) })); const top = Math.max(1, ...ss.map((s) => Math.max(s.inc, s.out)));
  const prev = ym(addMonths(m + '-01', -1, 1)), next = ym(addMonths(m + '-01', 1, 1));
  const seg = [['out', 'Uscite'], ['in', 'Entrate']].map(([k, l]) => `<button data-gr-ty="${k}" aria-pressed="${ty === k}">${l}</button>`).join('');
  return `<div class="row" style="margin-top:2px"><button class="iconbtn" data-go="grafici" data-m="${prev}" data-ty="${ty}" aria-label="Mese precedente">${svg('back')}</button><strong style="font-size:18px">${MONTHS[mo - 1][0].toUpperCase() + MONTHS[mo - 1].slice(1)} ${y}</strong><button class="iconbtn" data-go="grafici" data-m="${next}" data-ty="${ty}" aria-label="Mese successivo">${svg('next')}</button></div>
  <div class="seg" style="margin-top:6px">${seg}</div>
  <div class="cols"><div class="wide"><div class="card pad stack" style="margin-top:8px"><div class="row"><strong>${ty === 'out' ? 'Uscite' : 'Entrate'} del mese</strong><span class="num" style="font-weight:650">${fmt(tot)}</span></div>
  ${rows.map(([k, v]) => `<button class="stack" data-go="categoria" data-id="${k}" data-y="${y}" data-m="${m}" style="gap:4px;border:0;background:transparent;padding:4px 0;text-align:left;cursor:pointer;width:100%"><div class="row small"><span style="font-size:13px">${esc(cat(k)?.name || 'Senza categoria')} ›</span><span class="num" style="font-size:13px;color:var(--ink2)">${fmt(v)} · ${Math.round((v / (tot || 1)) * 100)}%</span></div><div class="bar"><div style="width:${Math.max(1.5, (v / max) * 100)}%"></div></div></button>`).join('') || `<div class="empty">Nessuna ${ty === 'out' ? 'uscita' : 'entrata'}</div>`}
  <div class="small muted">Tocca una categoria per vedere l'andamento dell'anno e le singole voci.</div></div></div>
  <div class="narrow"><div class="card pad stack" style="margin-top:8px"><div class="row"><strong>Ultimi 6 mesi</strong><div class="legend"><span><i style="background:var(--acc)"></i>Entrate</span><span><i style="background:var(--bar2)"></i>Uscite</span></div></div>
  <div class="chart" role="img" aria-label="Entrate e uscite degli ultimi sei mesi">${ss.map((s) => `<div class="col"><div class="bars"><div style="background:var(--acc);height:${Math.round((s.inc / top) * 120)}px" title="Entrate ${fmt(s.inc)}"></div><div style="background:var(--bar2);height:${Math.round((s.out / top) * 120)}px" title="Uscite ${fmt(s.out)}"></div></div><span class="small muted">${MSHORT[+s.k.slice(5) - 1]}</span></div>`).join('')}</div>
  <div class="small muted">Importi in euro. Esclusi trasferimenti tra conti e spese pagate da Luca.</div></div></div></div>`;
};

function lineChart(vals, labels, sel) {
  const W = 340, H = 150, pl = 8, pr = 8, pt = 14, pb = 22; const max = Math.max(1, ...vals);
  const x = (i) => pl + (i * (W - pl - pr)) / (vals.length - 1); const yv = (v) => pt + (H - pt - pb) * (1 - v / max);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${yv(v).toFixed(1)}`).join(' ');
  const area = `${x(0)},${H - pb} ${pts} ${x(vals.length - 1)},${H - pb}`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Andamento mensile" style="display:block;overflow:visible">
    <line x1="${pl}" y1="${H - pb}" x2="${W - pr}" y2="${H - pb}" stroke="#E6E2DA"/>
    <polygon points="${area}" fill="#1E5E58" opacity=".08"/>
    <polyline points="${pts}" fill="none" stroke="#1E5E58" stroke-width="2.2" stroke-linejoin="round"/>
    ${vals.map((v, i) => `<g data-cm="${i}" style="cursor:pointer"><rect x="${x(i) - 12}" y="${pt - 10}" width="24" height="${H - pt + 6}" fill="transparent"/><circle cx="${x(i)}" cy="${yv(v)}" r="${i === sel ? 5 : 3.2}" fill="${i === sel ? '#1E5E58' : '#fff'}" stroke="#1E5E58" stroke-width="2"/><text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${i === sel ? '#1E5E58' : '#6B6760'}" font-weight="${i === sel ? 700 : 400}">${labels[i]}</text></g>`).join('')}
    <text x="${pl}" y="9" font-size="10" fill="#6B6760">max ${fmt0(max)}</text>
    ${sel >= 0 ? `<text x="${Math.min(W - 30, Math.max(30, x(sel)))}" y="${Math.max(10, yv(vals[sel]) - 10)}" text-anchor="middle" font-size="11" font-weight="700" fill="#1E5E58">${fmt0(vals[sel])}</text>` : ''}
  </svg>`;
}
VIEWS.categoria = () => {
  const c = cat(S.p.id); const y = S.p.y || today().slice(0, 4); const mSel = S.p.m && S.p.m.startsWith(y) ? S.p.m : null;
  const isTop = c && !c.parentId; const ids = new Set(c ? [c.id, ...(isTop ? live('categories').filter((x) => x.parentId === c.id).map((x) => x.id) : [])] : []);
  const ty = c?.type || 'out';
  const all = live('tx').filter((t) => t.type === ty && countsAsMine(t) && t.date.startsWith(y) && (c ? ids.has(t.categoryId) : !t.categoryId));
  const vals = Array(12).fill(0); for (const t of all) vals[+t.date.slice(5, 7) - 1] += eurOf(t);
  const tot = vals.reduce((a, b) => a + b, 0); const nM = y === today().slice(0, 4) ? +today().slice(5, 7) : 12;
  const list = (mSel ? all.filter((t) => t.date.startsWith(mSel)) : all).sort((a, b) => b.date.localeCompare(a.date));
  const subs = {}; if (isTop) for (const t of list) { const k = t.categoryId === c.id ? c.name : cat(t.categoryId)?.name; subs[k] = (subs[k] || 0) + eurOf(t); }
  const subRows = Object.entries(subs).sort((a, b) => b[1] - a[1]); const sMax = subRows[0]?.[1] || 1;
  return `<div class="row" style="margin-top:2px"><button class="iconbtn" data-go="categoria" data-id="${c?.id || '-'}" data-y="${+y - 1}" aria-label="Anno precedente">${svg('back')}</button><strong style="font-size:18px">${y}</strong><button class="iconbtn" data-go="categoria" data-id="${c?.id || '-'}" data-y="${+y + 1}" aria-label="Anno successivo">${svg('next')}</button></div>
  <div class="grid2" style="margin-top:6px"><div class="kpi"><span>Totale ${y}</span><span class="num">${fmt(tot)}</span></div><div class="kpi ${mSel ? 'dark' : ''}"><span>${mSel ? MONTHS[+mSel.slice(5) - 1][0].toUpperCase() + MONTHS[+mSel.slice(5) - 1].slice(1) + ' ' + y : 'Mese'}</span><span class="num">${mSel ? fmt(vals[+mSel.slice(5) - 1]) : '—'}</span>${mSel ? '' : '<span class="s small muted">Tocca un mese sul grafico</span>'}</div></div>
  <div class="card pad" style="margin-top:10px">${lineChart(vals, MSHORT, mSel ? +mSel.slice(5) - 1 : -1)}<div class="small muted" style="margin-top:4px">Importi in euro. Tocca un mese per vedere solo quelle voci.</div></div>
  ${subRows.length > 1 ? `<div class="section"><span>Sottocategorie${mSel ? ' · ' + MONTHS[+mSel.slice(5) - 1] : ''}</span></div><div class="card pad stack">${subRows.map(([k, v]) => `<div class="stack" style="gap:4px"><div class="row"><span style="font-size:13px">${esc(k)}</span><span class="num" style="font-size:13px;color:var(--ink2)">${fmt(v)}</span></div><div class="bar"><div style="width:${Math.max(1.5, (v / sMax) * 100)}%"></div></div></div>`).join('')}</div>` : ''}
  <div class="section"><span>${mSel ? MONTHS[+mSel.slice(5) - 1] + ' ' + y : 'Tutto il ' + y} · ${list.length} voci</span>${mSel ? `<button class="btn small ghost" data-go="categoria" data-id="${c?.id || '-'}" data-y="${y}">Tutto l'anno</button>` : ''}</div>
  <div class="list">${list.map((t) => txRow(t)).join('') || '<div class="empty">Nessuna voce</div>'}</div>`;
};

VIEWS.luca = () => {
  const op = S.db.settings.lucaOpening || { date: '2026-09-30', amount: 0 };
  const bal = lucaBalance(); const todo = lucaTodo();
  const months = {};
  for (const t of live('tx')) {
    const e = lucaEffect(t); if (!e && !(t.luca && t.luca.mode !== 'none' && t.date > op.date)) continue;
    const k = ym(t.date); const M = months[k] = months[k] || { shared: 0, half: 0, his: 0, fixed: 0, byLuca: 0, repay: 0, tot: 0 };
    const rate = monthRate(curOf(t), k); const E = (x) => x / rate;
    if (t.lucaRepay) M.repay += E(t.amount);
    else if (t.luca?.paidBy === 'luca') M.byLuca += -e;
    else if (t.luca?.mode === 'half') { M.shared += E(t.amount); M.half += e; }
    else if (t.luca?.mode === 'his') M.his += e;
    else if (t.luca?.mode === 'custom') M.fixed += e;
    M.tot += e;
  }
  const keys = Object.keys(months).sort().reverse();
  const L = (l, v) => `<div class="item" style="cursor:default"><span>${l}</span><span class="v num">${fmt(v)}</span></div>`;
  let h = `<div class="kpi dark" style="margin-top:6px"><span>Luca ti deve, in totale</span><span class="num" style="font-size:30px">${fmt(bal)}</span><span class="s small">Partenza ${fmt(op.amount)} al ${dLabel(op.date)} · cambio medio del mese</span></div>
  <div class="wrap" style="margin-top:10px"><button class="btn primary" data-action="luca-repay">Registra un rimborso di Luca</button><button class="btn" data-action="new" data-paidby="luca">Spesa pagata da Luca</button></div>`;
  if (todo.length) {
    h += `<div class="section"><span>Da assegnare (${todo.length})</span></div><div class="small muted" style="margin:-4px 2px 8px">Spese dal ${dLabel(op.date)} in poi di categorie che di solito dividete. Scegli per ognuna.</div><div class="list">`;
    for (const t of todo.slice(0, 60)) h += `<div class="item" style="cursor:default;flex-wrap:wrap"><span class="t" style="flex:1 1 180px"><span>${esc(catPath(t.categoryId))}${t.note ? ' · ' + esc(t.note) : ''}</span><span class="s">${dLabel(t.date)} · ${esc(acc(t.accountId)?.name || '')} · ${fmt(t.amount, curOf(t))}</span></span><span class="wrap"><button class="btn small" data-luca="${t.id}" data-mode="half">Metà</button><button class="btn small ghost" data-luca="${t.id}" data-mode="none">Solo mia</button><button class="btn small ghost" data-luca="${t.id}" data-mode="his">Tutta sua</button></span></div>`;
    h += `</div>${todo.length > 60 ? `<div class="small muted" style="margin:6px 2px">Mostro le prime 60.</div>` : ''}`;
  }
  for (const k of keys) {
    const M = months[k]; const [y, m] = k.split('-');
    h += `<div class="section"><span>${MONTHS[+m - 1]} ${y}</span><span class="num">cambio ${monthRate('PEN', k).toFixed(4).replace('.', ',')} S/ per €</span></div><div class="list">${L('Spese a metà pagate da te', M.shared)}${L('Sua metà', M.half)}${M.his ? L('Spese solo sue', M.his) : ''}${M.fixed ? L('Quote fisse (prestito BOI…)', M.fixed) : ''}${M.byLuca ? L('Tua parte delle spese pagate da Luca', -M.byLuca) : ''}${M.repay ? L('Rimborsi di Luca', -M.repay) : ''}<div class="item" style="cursor:default;font-weight:650"><span>Variazione del mese</span><span class="v num">${fmt(M.tot, 'EUR', true)}</span></div></div>`;
  }
  return h;
};

VIEWS.ricorrenti = () => {
  const recs = live('recurring').sort((a, b) => (a.nextDate || '').localeCompare(b.nextDate || ''));
  return `<div class="small muted" style="margin:4px 2px 10px;line-height:1.5">I pagamenti ricorrenti vengono inseriti da soli il giorno previsto. Se uno rischia di lasciare il conto senza soldi, lo vedi nella Home nei 14 giorni prima.</div>
  <div class="list">${recs.map((r) => `<button class="item" data-action="edit-rec" data-id="${r.id}"><span class="t"><span>${esc(r.name)}${r.active ? '' : ' (sospeso)'}</span><span class="s">ogni mese il ${r.day} · ${esc(acc(r.accountId)?.name || '')} · prossimo ${r.nextDate ? dLabel(r.nextDate) : '—'}</span></span><span class="v num">${fmt(r.type === 'out' ? -r.amount : r.amount, acc(r.accountId)?.currency)}</span></button>`).join('') || '<div class="empty">Nessun pagamento ricorrente</div>'}</div>
  <button class="btn primary" style="margin-top:12px;width:100%" data-action="edit-rec">Aggiungi un pagamento ricorrente</button>`;
};

/* ---------- controllo banca ---------- */
const BANK = { file: null, rows: null, accountId: null, parsed: null, pdfPass: '' };
VIEWS.controllo = () => {
  const accs = live('accounts').filter((a) => !a.archived && ['bank', 'savings'].includes(a.group));
  const a = acc(BANK.accountId) || accs[0]; BANK.accountId = a?.id;
  let h = `<div class="small muted" style="margin:4px 2px 10px;line-height:1.5">Carica il file che scarichi dalla banca: l'app trova i movimenti che mancano e controlla il saldo. Il file resta su questo dispositivo.</div>
  <div class="card pad stack"><label class="f">Conto<select class="in" data-bank-acc>${accs.map((x) => `<option value="${x.id}" ${x.id === a?.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
  <label class="btn" style="text-align:center">Scegli il file (CSV o PDF)<input type="file" accept=".csv,.txt,.pdf,text/csv,application/pdf" data-bank-file hidden></label>
  <div class="small muted">Crédit Agricole e Revolut: file CSV. BCP: il PDF dell'estratto conto (ti chiede la password, che resta qui). Bank of Ireland: CSV di 365 online.</div></div>`;
  if (BANK.error) h += `<div class="alert" style="margin-top:10px">${esc(BANK.error)}</div>`;
  if (BANK.parsed && BANK.parsed.accountId === a?.id) h += bankResult(a);
  return h;
};
function bankResult(a) {
  const P = BANK.parsed; const rows = P.rows; if (!rows.length) return '<div class="alert" style="margin-top:10px">Nel file non ho trovato movimenti.</div>';
  const from = rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0].date), to = rows.reduce((m, r) => (r.date > m ? r.date : m), rows[0].date);
  const appTx = live('tx').filter((t) => (t.accountId === a.id || t.toAccountId === a.id) && t.date >= addDays(from, -3) && t.date <= addDays(to, 3));
  const signed = (t) => (t.type === 'adj' ? t.amount : t.type === 'transfer' ? (t.toAccountId === a.id ? (t.toAmount ?? t.amount) : -t.amount) : (t.type === 'in' ? t.amount : -t.amount));
  const used = new Set();
  for (const r of rows) {
    r.match = null;
    const byRef = appTx.find((t) => t.bankRef === r.ref); if (byRef) { r.match = byRef.id; used.add(byRef.id); continue; }
    let best = null, bd = 9;
    for (const t of appTx) { if (used.has(t.id)) continue; if (Math.abs(signed(t) - r.amount) > 0.005) continue; const dd = Math.abs(daysBetween(t.date, r.date)); if (dd <= 4 && dd < bd) { best = t; bd = dd; } }
    if (best) { r.match = best.id; used.add(best.id); }
  }
  // movimenti dell'app raggruppati (es. 2 Yape da 250 = 1 movimento da 500 nello stesso giorno)
  const unApp = appTx.filter((t) => !used.has(t.id) && t.date >= addDays(from, -3) && t.date <= addDays(to, 3));
  for (const t of unApp) {
    const same = rows.filter((r) => !r.match && Math.abs(daysBetween(r.date, t.date)) <= 4 && Math.sign(r.amount) === Math.sign(signed(t)));
    for (let i = 0; i < same.length; i++) for (let j = i + 1; j < same.length; j++) if (Math.abs(same[i].amount + same[j].amount - signed(t)) < 0.005 && !same[i].match && !same[j].match) { same[i].match = same[j].match = t.id; used.add(t.id); }
  }
  // trasferimenti tra valute diverse registrati con un importo stimato: li riconosco anche se l'importo differisce fino al 5%
  for (const r of rows) {
    r.fix = null; if (r.match) continue;
    let best = null, bd = 9;
    for (const t of appTx) {
      if (used.has(t.id) || t.type !== 'transfer') continue; const c1 = acc(t.accountId)?.currency, c2 = acc(t.toAccountId)?.currency; if (c1 === c2) continue;
      const v = signed(t); if (Math.sign(v) !== Math.sign(r.amount) || Math.abs(v - r.amount) > Math.abs(r.amount) * 0.05) continue;
      const dd = Math.abs(daysBetween(t.date, r.date)); if (dd <= 4 && dd < bd) { best = t; bd = dd; }
    }
    if (best) { r.match = best.id; r.fix = best.id; used.add(best.id); }
  }
  const fixes = rows.filter((r) => r.fix);
  const missing = rows.filter((r) => !r.match); const extra = appTx.filter((t) => !used.has(t.id) && t.date >= from && t.date <= to);
  const bal = balances(to)[a.id] || 0; const bankBal = P.endBalance;
  const diff = typeof bankBal === 'number' ? r2(bankBal - bal) : null;
  const opts = live('categories').filter((c) => !c.archived).sort((x, y) => catPath(x.id).localeCompare(catPath(y.id)));
  const catSel = (r, i) => `<select class="in" data-bank-cat="${i}" style="padding:6px 8px;font-size:13px"><option value="">Categoria…</option>${opts.filter((c) => c.type === (r.amount < 0 ? 'out' : 'in')).map((c) => `<option value="${c.id}" ${guessCat(r) === c.id ? 'selected' : ''}>${esc(catPath(c.id))}</option>`).join('')}<option value="transfer" ${guessCat(r) === 'transfer' ? 'selected' : ''}>Trasferimento tra miei conti</option></select>`;
  let h = `<div class="grid4" style="margin-top:12px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))"><div class="kpi"><span>Periodo del file</span><span class="num" style="font-size:15px">${dLabel(from)} – ${dLabel(to)}</span></div><div class="kpi"><span>Saldo nell'app al ${dLabel(to)}</span><span class="num">${fmt(bal, a.currency)}</span></div><div class="kpi"><span>Saldo della banca</span><span class="num">${typeof bankBal === 'number' ? fmt(bankBal, a.currency) : '<input class="in" inputmode="decimal" placeholder="Scrivilo qui" data-bank-bal style="padding:6px 8px">'}</span></div>
  <div class="kpi ${diff === 0 ? 'dark' : ''}" style="${diff ? 'background:var(--warn-bg);color:var(--warn)' : ''}"><span>Differenza</span><span class="num">${diff === null ? '—' : fmt(diff, a.currency) + (diff === 0 ? ' · i conti tornano' : '')}</span></div></div>`;
  if (fixes.length) h += `<div class="section"><span>Importo stimato da correggere (${fixes.length})</span></div><div class="list">${fixes.map((r) => { const t = S.db.tx[r.fix]; return `<div class="item"><span class="t"><span>${esc(t.note || 'Trasferimento')} · ${dLabel(t.date)}</span><span class="s">Nell'app ${fmt(signed(t), a.currency, true)} · in banca ${fmt(r.amount, a.currency, true)}</span></span><button class="btn small" data-action="bank-fix" data-i="${rows.indexOf(r)}">Usa importo banca</button></div>`; }).join('')}</div>`;
  h += `<div class="section"><span>Nel file ma non nell'app (${missing.length})</span>${missing.length ? '<button class="btn small" data-action="bank-add-all">Aggiungi tutti</button>' : ''}</div>`;
  h += missing.length ? `<div class="scroll"><table class="tbl"><thead><tr><th style="width:14%">Data</th><th style="width:38%">Descrizione</th><th class="r" style="width:16%">Importo</th><th style="width:32%">Categoria</th></tr></thead><tbody>${missing.map((r) => { const i = rows.indexOf(r); return `<tr><td class="num">${dLabel(r.date)}</td><td>${esc(r.desc)}</td><td class="r num">${fmt(r.amount, a.currency, true)}</td><td><div class="row" style="gap:6px">${catSel(r, i)}<button class="btn small" data-bank-add="${i}">Aggiungi</button></div></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="card pad small muted">Nessuno: tutto quello che c\'è nel file è già nell\'app.</div>';
  if (missing.length) h += `<div class="small muted" style="margin:6px 2px"><b>Aggiungi</b> apre il modulo completo, già compilato: puoi cambiare nota, etichette, Con Luca e chi ha pagato prima di salvare. <b>Aggiungi tutti</b> li inserisce subito con la categoria scelta; quelli in soles finiscono tra le spese da assegnare con Luca.</div>`;
  h += `<div class="section"><span>Nell'app ma non nel file (${extra.length})</span></div>`;
  h += extra.length ? `<div class="list">${extra.map((t) => txRow(t, false)).join('')}</div><div class="small muted" style="margin:6px 2px">Controlla se sono stati registrati due volte, con l'importo sbagliato o sul conto sbagliato.</div>` : '<div class="card pad small muted">Nessuno.</div>';
  h += `<div class="section"><span>Già nell'app (${rows.length - missing.length})</span></div>`;
  return h;
}
const addDays = (d, n) => isoDate(new Date(new Date(d + 'T12:00:00').getTime() + n * 864e5));
const daysBetween = (a, b) => Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5);
function findCat(parentName, name, type = 'out') {
  const p = live('categories').find((c) => !c.parentId && c.name === parentName && c.type === type);
  if (!name) return p?.id; return live('categories').find((c) => c.parentId === p?.id && c.name === name)?.id;
}
function guessCat(r) {
  const d = r.desc.toUpperCase();
  const prev = live('tx').filter((t) => t.bankDesc && t.categoryId).find((t) => t.bankDesc.toUpperCase().slice(0, 18) === d.slice(0, 18));
  if (prev) return prev.categoryId;
  const a = acc(BANK.accountId);
  if (/^WARDA\b|EXCHANGED TO|TRANSF\.|INTERNATIONAL TRANSFER|TRANSFER TO|RETIRO EFECTIVO|PRELIEVO/.test(d)) return 'transfer';
  if (/COMMISSION|CANONE|BOLLO|IMPUESTO ITF|FEE|MANTENIMIENTO/.test(d)) return findCat('Commissioni banca', a?.name) || findCat('Commissioni banca');
  if (/SORGENIA|SCG GAS|ENEL/.test(d)) return findCat('Casa Italia', 'Bollette');
  if (/UNOBRAVO/.test(d)) return findCat('Crescita personale', 'Terapia');
  if (/STARLINK/.test(d)) return findCat('Casa', 'Bollette');
  if (/INTEREST|RETURN PAID|INTERESES/.test(d)) return findCat('Interessi e rendimenti', null, 'in');
  if (/ARCHITECTURAL|INTERIOR DESIGN/.test(d)) return findCat('Stipendio', null, 'in');
  return '';
}

/* parser dei file delle banche */
function splitCsv(text) {
  const first = text.split(/\r?\n/)[0]; const delim = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === delim) { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; } else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, ene: 1, abr: 4, ago: 8, set: 9, dic: 12, gen: 1, mag: 5, giu: 6, lug: 7, ott: 10 };
function parseDate(s, order = 'dmy') {
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s,]+(\d{2,4})/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`; }
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const [d, mo] = order === 'mdy' ? [m[2], m[1]] : [m[1], m[2]]; return `${y}-${pad(mo)}-${pad(d)}`; }
  return null;
}
async function hashRef(s) { const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)); return Array.from(new Uint8Array(b)).slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function parseBankText(text, a) {
  const rows = splitCsv(text.replace(/^\uFEFF/, '')); const head = rows[0].map((h) => h.trim().toLowerCase());
  const H = (re) => head.findIndex((h) => re.test(h));
  const out = []; let endBalance, start;
  if (H(/^data op/) >= 0 && H(/^importo/) >= 0) { // Crédit Agricole
    const iD = H(/^data op/), iC = H(/^causale/), iDs = H(/^descrizione/), iA = H(/^importo/), iB = H(/^saldo/);
    for (const r of rows.slice(1)) {
      const desc = (r[iDs] || '').trim();
      if (/^saldo iniziale/i.test(desc)) { const v = parseNum(r[iB]); if (!isNaN(v)) start = v; continue; }
      if (/^saldo /i.test(desc)) continue; // i saldi parziali del file non sono affidabili: il saldo si ricalcola dal saldo iniziale
      if (!r[iA] || !r[iA].trim()) continue;
      out.push({ date: parseDate(r[iD]), desc: cleanDesc(desc || r[iC]), amount: parseNum(r[iA]), raw: r.join('|') });
    }
    if (typeof start === 'number') endBalance = r2(out.reduce((x, r) => x + r.amount, start));
  } else if (H(/^completed date/) >= 0 && H(/^product/) >= 0) { // Revolut conto corrente
    const iD = H(/^completed date/), iP = H(/^product/), iDs = H(/^description/), iA = H(/^amount/), iF = H(/^fee/), iS = H(/^state/), iB = H(/^balance/);
    const want = a.name === 'Instant access savings' ? 'deposit' : 'current';
    for (const r of rows.slice(1)) {
      if ((r[iP] || '').toLowerCase() !== want || (r[iS] && r[iS] !== 'COMPLETED')) continue;
      out.push({ date: parseDate(r[iD], 'mdy'), desc: r[iDs], amount: r2(parseNum(r[iA]) - (parseNum(r[iF]) || 0)), raw: r.join('|') });
      endBalance = parseNum(r[iB]);
    }
  } else if (H(/^money in/) >= 0 && H(/^money out/) >= 0 && H(/^date/) >= 0) { // Revolut salvadanaio
    const iD = H(/^date/), iDs = H(/^description/), iI = H(/^money in/), iO = H(/^money out/), iB = H(/^balance/);
    const per = {};
    for (const r of rows.slice(1)) {
      const v = (parseNum(r[iI]) || 0) - (parseNum(r[iO]) || 0); if (!v) continue; const d = parseDate(r[iD]); endBalance = parseNum(r[iB]);
      if (/interest/i.test(r[iDs] || '')) { const k = ym(d); per[k] = per[k] || { v: 0, d }; per[k].v += v; if (d > per[k].d) per[k].d = d; continue; }
      out.push({ date: d, desc: r[iDs], amount: r2(v), raw: r.join('|') });
    }
    for (const [k, x] of Object.entries(per)) out.push({ date: x.d, desc: `Interessi ${MONTHS[+k.slice(5) - 1]}`, amount: r2(x.v), raw: 'int|' + k });
  } else if (H(/value, gbp/) >= 0) { // Revolut fondo in sterline: solo i movimenti reali, i rendimenti uniti per giorno
    const iD = H(/^date/), iDs = H(/^description/), iV = H(/value, gbp/); const per = {};
    for (const r of rows.slice(1)) {
      const d = parseDate(r[iD]); const ds = r[iDs] || ''; const v = parseNum(r[iV]);
      if (/^(BUY|Return Reinvested)/i.test(ds)) continue;
      if (/Return PAID|Service Fee|Withholding/i.test(ds)) { const k = ym(d); per[k] = per[k] || { v: 0, d }; per[k].v += v; if (d > per[k].d) per[k].d = d; continue; }
      out.push({ date: d, desc: ds, amount: r2(v), raw: r.join('|') });
    }
    for (const [k, x] of Object.entries(per)) out.push({ date: x.d, desc: `Rendimento netto ${MONTHS[+k.slice(5) - 1]}`, amount: r2(x.v), raw: 'ret|' + k });
  } else { // generico (es. Bank of Ireland 365): data, descrizione, importo oppure addebito/accredito
    const iD = H(/date|data|fecha/), iDs = H(/desc|detail|concept|causale/), iA = H(/^amount|^importo|^importe/), iDb = H(/debit|addebit|cargo|uscit/), iCr = H(/credit|accredit|abono|entrat/), iB = H(/balance|saldo/);
    if (iD < 0) throw new Error('Non riconosco le colonne di questo file. Mandalo a chi ti ha preparato l\'app per aggiungerlo.');
    for (const r of rows.slice(1)) {
      let v = iA >= 0 ? parseNum(r[iA]) : (parseNum(r[iCr]) || 0) - (parseNum(r[iDb]) || 0);
      if (isNaN(v) || !v) continue; const d = parseDate(r[iD]); if (!d) continue;
      out.push({ date: d, desc: (r[iDs] || '').trim(), amount: r2(v), raw: r.join('|') });
      if (iB >= 0 && !isNaN(parseNum(r[iB]))) endBalance = parseNum(r[iB]);
    }
  }
  for (const r of out) r.ref = await hashRef(a.id + '|' + r.raw);
  return { rows: out.filter((r) => r.date && !isNaN(r.amount)), endBalance };
}
function cleanDesc(s) {
  s = s.replace(/\s+/g, ' ').trim();
  let m = s.match(/^ORD:([A-Z' ]+?) DT\.ORD/); if (m) return 'Bonifico da ' + m[1].trim();
  m = s.match(/^\d+ [A-Z ]+? \d{6,} (.+?) V\/ORDINE/); if (m) return m[1].trim();
  return s.slice(0, 80);
}
/* PDF di BCP: righe "01NOV 01NOV DESCRIZIONE  importo" con colonne Cargos/Abonos */
let pdfjs = null;
async function parseBcpPdf(buf, password, a) {
  if (!pdfjs) { pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs'; }
  const doc = await pdfjs.getDocument({ data: buf, password }).promise;
  const lines = []; let year = null; let cargoX = null, abonoX = null;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p); const tc = await page.getTextContent();
    const items = tc.items.map((it) => ({ s: it.str, x: it.transform[4], y: Math.round(it.transform[5]) })).filter((i) => i.s.trim());
    for (const i of items) { if (/CARGOS/i.test(i.s)) cargoX = i.x; if (/ABONOS/i.test(i.s)) abonoX = i.x; const ym_ = i.s.match(/(20\d{2})/); if (!year && ym_ && /\d{2}\/\d{2}\/20\d{2}|20\d{2}/.test(i.s)) year = ym_[1]; }
    const byY = {}; for (const i of items) (byY[p * 10000 - i.y] = byY[p * 10000 - i.y] || []).push(i);
    for (const k of Object.keys(byY).sort((a, b) => a - b)) lines.push(byY[k].sort((a, b) => a.x - b.x));
  }
  year = year || today().slice(0, 4);
  const out = []; let endBalance;
  for (const L of lines) {
    const txt = L.map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
    const m = txt.match(/^(\d{2})([A-Z]{3})\s+(\d{2})([A-Z]{3})\s+(.+?)\s+\*?\s*([\d,]+\.\d{2})$/);
    if (/SALDO (FINAL|ACTUAL|AL )/i.test(txt)) { const v = txt.match(/([\d,]+\.\d{2})\s*$/); if (v) endBalance = parseNum(v[1]); }
    if (!m) continue;
    const amtItem = L[L.length - 1]; let sign = -1;
    if (cargoX !== null && abonoX !== null) sign = Math.abs(amtItem.x - abonoX) < Math.abs(amtItem.x - cargoX) ? 1 : -1;
    const mo = MON[m[2].toLowerCase()]; if (!mo) continue;
    out.push({ date: `${year}-${pad(mo)}-${m[1]}`, desc: m[5].replace(/\s*\*$/, '').trim(), amount: sign * parseNum(m[6]), raw: txt });
  }
  for (const r of out) r.ref = await hashRef(a.id + '|' + r.raw + '|' + r.date);
  return { rows: out, endBalance };
}

VIEWS.impostazioni = () => {
  const st = S.db.settings; const cid = st.clientId || localStorage.getItem('clientId') || '';
  const last = localStorage.getItem('lastSync');
  const rates = Object.entries(st.monthlyRates?.PEN || {}).sort().reverse().slice(0, 14);
  return `<div class="section"><span>Google Drive</span></div><div class="card pad stack">
    <label class="f">Client ID di Google (dalla guida, passo 2)<input class="in" data-set="clientId" value="${esc(cid)}" placeholder="123…apps.googleusercontent.com"></label>
    <div class="wrap"><button class="btn primary" data-action="sync">${tokenValid() ? 'Sincronizza ora' : 'Collega e sincronizza'}</button></div>
    <div class="small muted">${last ? 'Ultima sincronizzazione: ' + new Date(last).toLocaleString('it-IT') : 'Mai sincronizzato su questo dispositivo.'} L'app vede solo il proprio file nel tuo Drive, non gli altri tuoi file.</div></div>
  <div class="section"><span>Dati</span></div><div class="card pad stack">
    <div class="wrap"><button class="btn" data-action="export">Scarica un backup</button><label class="btn ghost">Ripristina un backup<input type="file" accept=".json" data-import="backup" hidden></label><label class="btn ghost">Carica dati-iniziali.json<input type="file" accept=".json" data-import="initial" hidden></label></div>
    <div class="small muted">${live('tx').length} movimenti · ${live('accounts').length} conti · ${live('categories').length} categorie. Il backup è un file che puoi tenere dove vuoi.</div></div>
  <div class="section"><span>Conti e categorie</span></div><div class="card pad wrap"><button class="btn" data-action="edit-account">Nuovo conto</button><button class="btn" data-action="cats">Gestisci categorie</button><button class="btn ghost" data-action="labels">Etichette</button></div>
  <div class="section"><span>Conti con Luca</span></div><div class="card pad stack"><div class="grid2"><label class="f">Saldo di partenza (€)<input class="in" inputmode="decimal" data-set="lucaAmount" value="${esc(String(st.lucaOpening?.amount ?? 0).replace('.', ','))}"></label><label class="f">Alla data<input class="in" type="date" data-set="lucaDate" value="${esc(st.lucaOpening?.date || '')}"></label></div></div>
  <div class="section"><span>Cambio medio soles per 1 euro</span></div><div class="card pad stack"><div class="small muted">Si aggiorna da solo quando c'è linea. Puoi correggere un mese a mano.</div>
    <div class="grid2">${rates.map(([k, v]) => `<label class="f">${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}<input class="in" inputmode="decimal" data-rate="${k}" value="${monthRate('PEN', k).toFixed(4).replace('.', ',')}"></label>`).join('')}</div></div>
  <div class="section"><span>Versione dell'app</span></div><div class="card pad stack"><div class="row"><span>Versione ${VERSION}</span><button class="btn small" data-action="update-app">Cerca aggiornamenti</button></div><div class="small muted">Scarica subito l'ultima versione da GitHub. I tuoi dati non vengono toccati.</div></div>`;
};

/* ---------------- moduli (sheet) ---------------- */
function openSheet(html, onMount) { const sh = $('#sheet'); sh.innerHTML = `<div class="inner">${html}</div>`; sh.hidden = false; document.body.style.overflow = 'hidden'; S.sheet = true; history.pushState({ sheet: 1, view: S.view, p: S.p }, ''); onMount?.(sh); sh.querySelector('input,select,button')?.focus({ preventScroll: true }); }
function closeSheet(popHistory = true) { const sh = $('#sheet'); sh.hidden = true; sh.innerHTML = ''; document.body.style.overflow = ''; if (S.sheet && popHistory) { S.sheet = false; history.back(); return; } S.sheet = false; }
const head = (title, extra = '') => `<div class="head"><button class="iconbtn" data-action="close" aria-label="Chiudi" style="margin-left:-10px">${svg('close')}</button><h2>${esc(title)}</h2><div>${extra}</div></div>`;

function txForm(id, preset = {}) {
  const t0 = id ? S.db.tx[id] : null;
  const f = t0 ? JSON.parse(JSON.stringify(t0)) : { id: uid('t'), type: 'out', date: today(), accountId: localStorage.getItem('lastAcc') || live('accounts').find((a) => !a.archived)?.id, amount: '', categoryId: null, note: '', labels: [], luca: { mode: 'none', paidBy: 'me' }, ...preset };
  if (preset.paidBy === 'luca') { f.luca = { mode: 'half', paidBy: 'luca' }; f.accountId = null; f.currency = 'PEN'; }
  const F = { f, isNew: !t0 };
  const draw = () => {
    const accs = live('accounts').filter((a) => !a.archived || a.id === f.accountId || a.id === f.toAccountId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const cur = f.accountId ? acc(f.accountId)?.currency : (f.currency || 'PEN');
    const topCats = live('categories').filter((c) => !c.parentId && c.type === f.type && !c.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const selTop = f.categoryId ? (cat(f.categoryId)?.parentId || f.categoryId) : null;
    const subs = selTop ? live('categories').filter((c) => c.parentId === selTop && !c.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
    const L = f.luca || { mode: 'none', paidBy: 'me' };
    const accOpts = (sel, withLuca) => `${withLuca ? `<option value="" ${!sel ? 'selected' : ''}>Pagato da Luca (non dai miei conti)</option>` : ''}${accs.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)} (${a.currency})</option>`).join('')}`;
    const lucaShare = L.mode === 'half' ? (Number(f.amount) || 0) / 2 : L.mode === 'his' ? (Number(f.amount) || 0) : L.mode === 'custom' ? (L.share || 0) : 0;
    let lucaTxt = '';
    if (f.type === 'out') {
      if (L.paidBy === 'luca') lucaTxt = L.mode === 'his' ? 'Spesa tutta sua: non cambia il saldo.' : `Gli devi ${fmt(L.mode === 'none' ? f.amount || 0 : L.mode === 'custom' ? (f.amount || 0) - (L.share || 0) : (f.amount || 0) / 2, cur)} (la tua parte).`;
      else if (L.mode !== 'none') lucaTxt = `Luca ti deve ${fmt(lucaShare, cur)} per questa spesa.`;
    }
    $('#sheet .inner').innerHTML = `${head(F.isNew ? 'Nuovo movimento' : 'Modifica movimento', !navigator.onLine ? '<span class="syncchip off">Senza linea</span>' : '')}
      <div class="seg">${[['out', 'Uscita'], ['in', 'Entrata'], ['transfer', 'Trasferimento']].map(([k, l]) => `<button data-f="type" data-v="${k}" aria-pressed="${f.type === k}">${l}</button>`).join('')}</div>
      <div class="card pad stack"><div class="row" style="justify-content:flex-start;gap:8px;align-items:baseline"><span class="muted" style="font-size:18px">${SYM[cur] || cur}</span><input class="amount num" inputmode="decimal" placeholder="0,00" data-fi="amount" value="${f.amount === '' ? '' : String(f.amount).replace('.', ',')}" aria-label="Importo"></div>
      <div class="grid2"><label class="f">${f.type === 'transfer' ? 'Da' : 'Conto'}<select class="in" data-fs="accountId">${accOpts(f.accountId, f.type === 'out')}</select></label><label class="f">Data<input class="in" type="date" data-fi="date" value="${f.date}"></label></div>
      ${!f.accountId && f.type === 'out' ? `<label class="f">Valuta<select class="in" data-fs="currency">${['PEN', 'EUR'].map((c) => `<option ${c === (f.currency || 'PEN') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
      ${f.type === 'transfer' ? `<div class="grid2"><label class="f">A<select class="in" data-fs="toAccountId"><option value="">Scegli…</option>${accOpts(f.toAccountId)}</select></label>${f.toAccountId && acc(f.toAccountId)?.currency !== cur ? `<label class="f">Arrivati (${acc(f.toAccountId).currency})<input class="in num" inputmode="decimal" data-fi="toAmount" value="${f.toAmount ? String(r2(f.toAmount)).replace('.', ',') : ''}" placeholder="${f.amount ? String(r2(f.amount * lastRate(acc(f.toAccountId).currency) / lastRate(cur))).replace('.', ',') : ''}"></label>` : ''}</div>` : ''}</div>
      ${f.type !== 'transfer' ? `<div class="section" style="margin:4px 2px 0"><span>Categoria</span></div><div class="tiles">${topCats.map((c) => `<button class="tile" data-cat="${c.id}" aria-pressed="${selTop === c.id}">${esc(c.name)}</button>`).join('')}</div>
      ${subs.length ? `<div class="wrap">${subs.map((c) => `<button class="chip" data-cat="${c.id}" aria-pressed="${f.categoryId === c.id}">${esc(c.name)}</button>`).join('')}</div>` : ''}
      <div class="section" style="margin:4px 2px 0"><span>Etichette · anche più di una</span></div><div class="wrap">${(S.db.settings.labels || []).map((l) => `<button class="chip" data-label="${esc(l)}" aria-pressed="${f.labels?.includes(l)}">${f.labels?.includes(l) ? '✓ ' : ''}${esc(l)}</button>`).join('')}</div>` : ''}
      ${f.type === 'out' ? `<div class="card pad stack"><span class="small" style="font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)">Con Luca</span>
        <div class="seg">${[['none', 'Solo mia'], ['half', 'Metà'], ['his', 'Tutta sua'], ['custom', 'Importo']].map(([k, l]) => `<button data-luca-mode="${k}" aria-pressed="${L.mode === k}">${l}</button>`).join('')}</div>
        ${L.mode === 'custom' ? `<label class="f">Parte di Luca (${SYM[cur]})<input class="in num" inputmode="decimal" data-luca-share value="${L.share ? String(L.share).replace('.', ',') : ''}"></label>` : ''}
        <div class="row small"><span class="muted">Ha pagato</span><span class="wrap"><button class="chip" data-paid="me" aria-pressed="${L.paidBy !== 'luca'}">Io</button><button class="chip" data-paid="luca" aria-pressed="${L.paidBy === 'luca'}">Luca</button></span></div>
        ${lucaTxt ? `<span class="small muted">${lucaTxt}</span>` : ''}</div>` : ''}
      <label class="f">Nota<input class="in" data-fi="note" value="${esc(f.note || '')}" placeholder="Facoltativa"></label>
      ${f.needsCheck ? `<label class="row card pad" style="justify-content:flex-start;gap:10px"><input type="checkbox" data-fc="needsCheck" checked> <span>Da verificare (togli la spunta quando è giusto)${f.checkWhy ? `<br><b>${esc(f.checkWhy)}</b>` : ''}</span></label>` : ''}
      <button class="btn primary" data-action="save-tx" style="height:52px">Salva</button>
      ${!F.isNew && f.note ? '<button class="btn ghost" data-action="same-name">Tutti i movimenti con questo nome</button>' : ''}
      ${!F.isNew ? '<button class="btn danger" data-action="del-tx">Elimina movimento</button>' : ''}
      <span class="small muted" style="text-align:center">Resta su questo dispositivo e va su Drive appena c'è linea.</span>`;
  };
  openSheet('', () => draw());
  const sh = $('#sheet');
  sh.oninput = (e) => {
    const k = e.target.dataset.fi;
    if (k === 'amount' || k === 'toAmount') { const v = parseNum(e.target.value); f[k] = isNaN(v) ? '' : v; if (k === 'amount' && (f.luca?.mode !== 'none' || f.luca?.paidBy === 'luca')) updLucaTxt(); return; }
    if (k) f[k] = e.target.value;
    if (e.target.matches('[data-luca-share]')) { const v = parseNum(e.target.value); f.luca.share = isNaN(v) ? 0 : v; }
  };
  const updLucaTxt = () => { const pos = document.activeElement?.selectionStart; const keep = document.activeElement?.dataset.fi; draw(); if (keep) { const el = sh.querySelector(`[data-fi="${keep}"]`); el?.focus(); try { el.setSelectionRange(pos, pos); } catch (_) {} } };
  sh.onchange = (e) => {
    const k = e.target.dataset.fs; if (k) { f[k] = e.target.value || null; if (k === 'accountId' && f.accountId) localStorage.setItem('lastAcc', f.accountId); draw(); }
    if (e.target.dataset.fc) f[e.target.dataset.fc] = e.target.checked;
  };
  sh.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f === 'type') { f.type = b.dataset.v; f.categoryId = null; if (f.type !== 'out') f.luca = null; else f.luca = f.luca || { mode: 'none', paidBy: 'me' }; if (f.type !== 'out' && !f.accountId) f.accountId = live('accounts').find((a) => !a.archived)?.id; draw(); }
    else if (b.dataset.cat) { f.categoryId = b.dataset.cat; draw(); }
    else if (b.dataset.label) { const l = b.dataset.label; f.labels = f.labels || []; f.labels = f.labels.includes(l) ? f.labels.filter((x) => x !== l) : [...f.labels, l]; draw(); }
    else if (b.dataset.lucaMode) { f.luca = f.luca || { paidBy: 'me' }; f.luca.mode = b.dataset.lucaMode; delete f.lucaTodo; draw(); }
    else if (b.dataset.paid) { f.luca = f.luca || { mode: 'half' }; f.luca.paidBy = b.dataset.paid; if (b.dataset.paid === 'luca') { f.accountId = null; f.currency = f.currency || 'PEN'; } else if (!f.accountId) f.accountId = live('accounts').find((a) => !a.archived)?.id; draw(); }
    else if (b.dataset.action === 'save-tx') {
      const amt = Number(f.amount); if (!(amt > 0)) { toast('Scrivi un importo'); sh.querySelector('[data-fi="amount"]').focus(); return; }
      if (f.type === 'transfer' && !f.toAccountId) { toast('Scegli il conto di arrivo'); return; }
      if (f.type !== 'transfer' && !f.categoryId && !f.lucaRepay) { toast('Scegli una categoria'); return; }
      const rec = { ...f, amount: r2(amt) };
      if (rec.type === 'transfer') { const c1 = acc(rec.accountId).currency, c2 = acc(rec.toAccountId).currency; rec.toAmount = c1 === c2 ? rec.amount : r2(Number(f.toAmount) || rec.amount * lastRate(c2) / lastRate(c1)); rec.luca = null; rec.categoryId = null; }
      if (rec.type !== 'out') rec.luca = null; else if (rec.luca && rec.luca.mode !== 'none') delete rec.lucaTodo;
      if (rec.luca) rec.lucaTodo = false;
      rec.eur = r2(toEur(rec.amount, rec.accountId ? acc(rec.accountId).currency : rec.currency || 'EUR', rec.date));
      if (t0 && t0.source === 'mm' && t0.amount === rec.amount && t0.date === rec.date && t0.accountId === rec.accountId) rec.eur = t0.eur;
      if (!rec.needsCheck) { delete rec.needsCheck; delete rec.checkWhy; }
      put('tx', rec); closeSheet(); render(); toast('Salvato');
    } else if (b.dataset.action === 'del-tx') { if (confirm('Eliminare questo movimento?')) { del('tx', f.id); closeSheet(); render(); toast('Eliminato'); } }
    else if (b.dataset.action === 'same-name') { const q = (f.note || '').trim(); closeSheet(); setTimeout(() => go('movimenti', { q, exact: true }), 300); }
    else if (b.dataset.action === 'close') closeSheet();
  };
}

function bulkForm() {
  const txs = [...S.sel].map((id) => S.db.tx[id]).filter((t) => t && (t.type === 'in' || t.type === 'out'));
  const types = new Set(txs.map((t) => t.type)); const ty = types.size === 1 ? [...types][0] : null;
  const cats = ty ? live('categories').filter((c) => !c.archived && c.type === ty).sort((a, b) => catPath(a.id).localeCompare(catPath(b.id))) : [];
  const accs = live('accounts').filter((a) => !a.archived);
  const labels = S.db.settings.labels || [];
  openSheet(`${head(`Modifica ${txs.length} movimenti`)}
    <div class="small muted">Cambia solo i campi che scegli: gli altri restano come sono. I trasferimenti selezionati non vengono toccati.</div>
    ${ty ? `<label class="f">Categoria<select class="in" data-b="cat"><option value="">Non cambiare</option>${cats.map((c) => `<option value="${c.id}">${esc(catPath(c.id))}</option>`).join('')}</select></label>` : '<div class="alert">Hai selezionato sia entrate che uscite: la categoria si può cambiare solo se sono tutte dello stesso tipo.</div>'}
    <label class="f">Conto<select class="in" data-b="acc"><option value="">Non cambiare</option>${accs.map((a) => `<option value="${a.id}">${esc(a.name)} (${a.currency})</option>`).join('')}</select></label>
    <div class="section" style="margin:4px 2px 0"><span>Etichette</span></div>
    ${labels.map((l) => `<label class="f" style="flex-direction:row;align-items:center;justify-content:space-between;color:var(--ink);font-size:14px">${esc(l)}<select class="in" data-bl="${esc(l)}" style="width:auto"><option value="">Non cambiare</option><option value="add">Aggiungi</option><option value="rem">Togli</option></select></label>`).join('')}
    ${ty === 'out' ? `<label class="f">Con Luca<select class="in" data-b="luca"><option value="">Non cambiare</option><option value="none">Solo mia</option><option value="half">Metà</option><option value="his">Tutta sua</option></select></label>` : ''}
    <label class="f">Controllo<select class="in" data-b="ok"><option value="">Non cambiare</option><option value="1">Segna come controllati</option><option value="0">Togli il segno</option></select></label>
    <button class="btn primary" data-action="bulk-save">Applica a ${txs.length} movimenti</button>`);
  $('#sheet').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.action === 'close') return closeSheet();
    if (b.dataset.action !== 'bulk-save') return;
    const v = {}; $('#sheet').querySelectorAll('[data-b]').forEach((el) => (v[el.dataset.b] = el.value));
    const lv = {}; $('#sheet').querySelectorAll('[data-bl]').forEach((el) => (lv[el.dataset.bl] = el.value));
    for (const t of txs) {
      if (v.cat) t.categoryId = v.cat;
      if (v.acc && acc(v.acc)?.currency === curOf(t)) t.accountId = v.acc;
      t.labels = t.labels || [];
      for (const [l, a] of Object.entries(lv)) { if (a === 'add' && !t.labels.includes(l)) t.labels.push(l); if (a === 'rem') t.labels = t.labels.filter((x) => x !== l); }
      if (v.luca && t.type === 'out') { t.luca = { mode: v.luca, paidBy: t.luca?.paidBy || 'me' }; t.lucaTodo = false; }
      if (v.ok) t.ok = v.ok === '1';
      if (v.cat || v.acc) t.needsCheck = t.needsCheck && !v.cat ? t.needsCheck : false;
      t.updatedAt = now();
    }
    save(); closeSheet(); S.sel.clear(); render(); toast('Modifiche applicate');
  };
}

function adjForm(accId, txId) {
  const a = acc(accId); const t0 = txId ? S.db.tx[txId] : null;
  const cur = balances()[a.id] || 0; const base = r2(cur - (t0 ? t0.amount : 0));
  openSheet(`${head('Correggi saldo · ' + esc(a.name))}
    <div class="small muted">Scrivi il saldo che vedi nell'app della banca. Aggiungo una <b>correzione</b> per la differenza: cambia il saldo, ma non conta come spesa o entrata nei grafici e nei riepiloghi.</div>
    <div class="grid2"><label class="f">Saldo nell'app<input class="in num" value="${String(base).replace('.', ',')}" disabled></label><label class="f">Saldo vero (${a.currency})<input class="in num" inputmode="decimal" data-adj="bal" value="${t0 ? String(r2(base + t0.amount)).replace('.', ',') : ''}"></label></div>
    <div class="grid2"><label class="f">Data<input class="in" type="date" data-adj="date" value="${t0 ? t0.date : today()}"></label><label class="f">Nota<input class="in" data-adj="note" value="${esc(t0?.note || '')}" placeholder="es. interessi, arrotondamenti"></label></div>
    <div class="kpi" data-adj-diff><span>Correzione</span><span class="num">—</span></div>
    <div class="small muted">Prima di correggere una differenza grande, cerca il movimento che manca o è sbagliato: la correzione serve per le piccole differenze o per quelle che non trovi.</div>
    <button class="btn primary" data-action="save-adj">Salva</button>${t0 ? '<button class="btn ghost danger" data-action="del-adj">Elimina correzione</button>' : ''}`, (sh) => {
    const upd = () => { const v = parseNum(sh.querySelector('[data-adj="bal"]').value); sh.querySelector('[data-adj-diff] .num').textContent = isNaN(v) ? '—' : fmt(r2(v - base), a.currency, true); };
    sh.querySelector('[data-adj="bal"]').oninput = upd; upd();
  });
  $('#sheet').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.action === 'close') return closeSheet();
    if (b.dataset.action === 'del-adj') { if (!confirm('Eliminare la correzione?')) return; del('tx', txId); closeSheet(); render(); return toast('Correzione eliminata'); }
    if (b.dataset.action === 'save-adj') {
      const sh = $('#sheet'); const v = parseNum(sh.querySelector('[data-adj="bal"]').value); if (isNaN(v)) return toast('Scrivi il saldo vero');
      const diff = r2(v - base); if (!diff && !t0) { closeSheet(); return toast('Il saldo era già giusto'); }
      const t = t0 ? { ...t0 } : { id: uid('t'), type: 'adj', accountId: a.id, source: 'app' };
      t.amount = diff; t.date = sh.querySelector('[data-adj="date"]').value || today(); t.note = sh.querySelector('[data-adj="note"]').value.trim();
      put('tx', t); closeSheet(); render(); toast('Saldo corretto');
    }
  };
}
function scanTransfers() {
  // trasferimenti tra valute diverse con lo stesso numero da tutte e due le parti (errore delle versioni precedenti)
  let n = 0;
  for (const t of live('tx')) {
    if (t.type !== 'transfer' || t.scan17) continue; t.scan17 = true;
    const c1 = acc(t.accountId)?.currency, c2 = acc(t.toAccountId)?.currency;
    if (c1 && c2 && c1 !== c2 && Math.abs(t.amount - (t.toAmount ?? t.amount)) < 0.005) { t.needsCheck = true; t.checkWhy = `Stesso importo in ${c1} e in ${c2}: probabilmente uno dei due conti è sbagliato.`; t.updatedAt = now(); n++; }
  }
  if (n) save();
  return n;
}
function accountForm(id) {
  const a0 = id ? S.db.accounts[id] : null;
  const f = a0 ? { ...a0 } : { id: uid('a'), name: '', group: 'bank', currency: 'EUR', parentId: null, archived: false, opening: 0, order: 99 };
  const parents = live('accounts').filter((a) => !a.parentId && a.id !== f.id && !a.archived);
  openSheet(`${head(a0 ? 'Modifica conto' : 'Nuovo conto')}
    <label class="f">Nome<input class="in" data-a="name" value="${esc(f.name)}"></label>
    <div class="grid2"><label class="f">Tipo<select class="in" data-a="group">${GROUPS.map(([k, l]) => `<option value="${k}" ${f.group === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Valuta<select class="in" data-a="currency">${Object.keys(SYM).map((c) => `<option ${f.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
    <label class="f">Dentro un altro conto (es. Warda dentro BCP)<select class="in" data-a="parentId"><option value="">No</option>${parents.map((p) => `<option value="${p.id}" ${f.parentId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">Saldo iniziale<input class="in num" inputmode="decimal" data-a="opening" value="${String(f.opening || 0).replace('.', ',')}"></label><label class="f">Avvisami se scende sotto<input class="in num" inputmode="decimal" data-a="minBalance" value="${String(f.minBalance || 0).replace('.', ',')}"></label></div>
    <label class="row card pad" style="justify-content:flex-start;gap:10px"><input type="checkbox" data-a="archived" ${f.archived ? 'checked' : ''}> <span>Archiviato (non compare nella Home)</span></label>
    <button class="btn primary" data-action="save-acc">Salva</button>`);
  $('#sheet').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.action === 'close') return closeSheet();
    if (b.dataset.action === 'save-acc') {
      $('#sheet').querySelectorAll('[data-a]').forEach((el) => { const k = el.dataset.a; f[k] = el.type === 'checkbox' ? el.checked : el.value; });
      f.opening = parseNum(f.opening) || 0; f.minBalance = parseNum(f.minBalance) || 0; f.parentId = f.parentId || null;
      if (!f.name.trim()) return toast('Scrivi un nome');
      put('accounts', f); closeSheet(); render(); toast('Conto salvato');
    }
  };
}

function recForm(id) {
  const r0 = id ? S.db.recurring[id] : null;
  const f = r0 ? JSON.parse(JSON.stringify(r0)) : { id: uid('r'), name: '', type: 'out', accountId: live('accounts').find((a) => !a.archived)?.id, amount: '', categoryId: null, labels: [], luca: { mode: 'none', paidBy: 'me' }, day: 1, nextDate: today(), active: true, auto: true };
  const cats = live('categories').filter((c) => !c.archived && c.type === f.type).sort((a, b) => catPath(a.id).localeCompare(catPath(b.id)));
  openSheet(`${head(r0 ? 'Pagamento ricorrente' : 'Nuovo pagamento ricorrente')}
    <label class="f">Nome<input class="in" data-r="name" value="${esc(f.name)}" placeholder="Es. Affitto"></label>
    <div class="grid2"><label class="f">Importo<input class="in num" inputmode="decimal" data-r="amount" value="${String(f.amount).replace('.', ',')}"></label><label class="f">Conto<select class="in" data-r="accountId">${live('accounts').filter((a) => !a.archived).map((a) => `<option value="${a.id}" ${a.id === f.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label></div>
    <label class="f">Categoria<select class="in" data-r="categoryId"><option value="">Scegli…</option>${cats.map((c) => `<option value="${c.id}" ${c.id === f.categoryId ? 'selected' : ''}>${esc(catPath(c.id))}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">Giorno del mese<input class="in num" inputmode="numeric" data-r="day" value="${f.day}"></label><label class="f">Prossima volta<input class="in" type="date" data-r="nextDate" value="${f.nextDate || ''}"></label></div>
    <label class="f">Con Luca<select class="in" data-r="lucamode">${[['none', 'Solo mia'], ['half', 'Metà'], ['custom', 'Importo fisso di Luca']].map(([k, l]) => `<option value="${k}" ${f.luca?.mode === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Parte fissa di Luca (solo se "Importo fisso")<input class="in num" inputmode="decimal" data-r="share" value="${String(f.luca?.share || '').replace('.', ',')}"></label>
    <label class="row card pad" style="justify-content:flex-start;gap:10px"><input type="checkbox" data-r="active" ${f.active ? 'checked' : ''}> <span>Attivo: inseriscilo da solo il giorno previsto</span></label>
    <button class="btn primary" data-action="save-rec">Salva</button>${r0 ? '<button class="btn danger" data-action="del-rec">Elimina</button>' : ''}`);
  $('#sheet').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.action === 'close') return closeSheet();
    if (b.dataset.action === 'del-rec') { if (confirm('Eliminare questo pagamento ricorrente? I movimenti già inseriti restano.')) { del('recurring', f.id); closeSheet(); render(); } return; }
    if (b.dataset.action === 'save-rec') {
      const v = {}; $('#sheet').querySelectorAll('[data-r]').forEach((el) => (v[el.dataset.r] = el.type === 'checkbox' ? el.checked : el.value));
      Object.assign(f, { name: v.name.trim(), amount: r2(parseNum(v.amount)), accountId: v.accountId, categoryId: v.categoryId || null, day: Math.min(31, Math.max(1, parseInt(v.day) || 1)), nextDate: v.nextDate, active: v.active, auto: true, luca: { mode: v.lucamode, paidBy: 'me', share: parseNum(v.share) || 0 } });
      if (!f.name || !(f.amount > 0) || !f.categoryId) return toast('Servono nome, importo e categoria');
      put('recurring', f); closeSheet(); processRecurring(); render(); toast('Salvato');
    }
  };
}

function catsForm() {
  const draw = () => {
    const tops = live('categories').filter((c) => !c.parentId).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    $('#sheet .inner').innerHTML = `${head('Categorie')}<div class="small muted">Tocca un nome per rinominarlo. Le categorie archiviate non compaiono più nel modulo, ma restano nei movimenti vecchi.</div>
    ${['out', 'in'].map((ty) => `<div class="section"><span>${ty === 'out' ? 'Uscite' : 'Entrate'}</span><button class="btn small" data-addcat="${ty}">+ Categoria</button></div><div class="list">${tops.filter((c) => c.type === ty).map((c) => `<div class="item" style="cursor:default;flex-direction:column;align-items:stretch"><div class="row"><button class="btn small ghost" data-ren="${c.id}" style="border:0;padding-left:0;font-size:15px;${c.archived ? 'color:var(--muted)' : ''}">${esc(c.name)}${c.archived ? ' (archiviata)' : ''}</button><span class="wrap"><button class="btn small ghost" data-addsub="${c.id}">+ Sotto</button><button class="btn small ghost" data-arch="${c.id}">${c.archived ? 'Riattiva' : 'Archivia'}</button></span></div>
      <div class="wrap">${live('categories').filter((s) => s.parentId === c.id).sort((a, b) => a.name.localeCompare(b.name)).map((s) => `<button class="chip" data-ren="${s.id}" style="${s.archived ? 'opacity:.5' : ''}">${esc(s.name)}</button>`).join('')}</div></div>`).join('')}</div>`).join('')}`;
  };
  openSheet('', draw);
  $('#sheet').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.action === 'close') return closeSheet();
    if (b.dataset.addcat || b.dataset.addsub) { const n = prompt('Nome della categoria'); if (!n) return; const p = b.dataset.addsub ? cat(b.dataset.addsub) : null; put('categories', { id: uid('c'), name: n.trim(), type: p ? p.type : b.dataset.addcat, parentId: p ? p.id : null, archived: false, order: 99 }); draw(); }
    else if (b.dataset.ren) { const c = cat(b.dataset.ren); const n = prompt('Nuovo nome (lascia vuoto per non cambiare). Per archiviare una sottocategoria scrivi: archivia', c.name); if (!n) return; if (n.trim().toLowerCase() === 'archivia') c.archived = !c.archived; else c.name = n.trim(); put('categories', c); draw(); }
    else if (b.dataset.arch) { const c = cat(b.dataset.arch); c.archived = !c.archived; put('categories', c); draw(); }
  };
}

/* ---------------- eventi ---------------- */
document.addEventListener('click', async (e) => {
  if (e.target.closest('#sheet')) return;
  const el = e.target.closest('[data-hy],[data-sel],[data-go],[data-action],[data-edit],[data-day],[data-rp],[data-rp-open],[data-rp-nav],[data-luca],[data-bank-add],[data-gr-ty],[data-mv],[data-cm]');
  if (!el) return;
  const d = el.dataset;
  if (d.hy) { S.p = { ...S.p, hy: d.hy }; return render(); }
  if (d.go) { const p = {}; if (d.id) p.id = d.id; if (d.m) p.m = d.m; if (d.y) p.y = d.y; if (d.ty) p.ty = d.ty; if (d.all) p.all = 1; return go(d.go, p); }
  if (d.sel) {
    const id = d.sel; const vis = S.visible || [];
    if (e.shiftKey && S.lastSel && vis.includes(S.lastSel)) { const [a, b] = [vis.indexOf(S.lastSel), vis.indexOf(id)].sort((x, y) => x - y); vis.slice(a, b + 1).forEach((x) => S.sel.add(x)); }
    else if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id);
    S.lastSel = id; const y = window.scrollY; render(); window.scrollTo(0, y); return;
  }
  if (d.edit) return S.db.tx[d.edit]?.type === 'adj' ? adjForm(S.db.tx[d.edit].accountId, d.edit) : txForm(d.edit);
  if (d.day) { S.p = { ...S.p, d: +d.day }; return render(); }
  if (d.grTy) { S.p = { ...S.p, ty: d.grTy }; return render(); }
  if (d.mv) { S.p = { ...S.p, [d.mv]: d.v }; return render(); }
  if (d.cm !== undefined && el.hasAttribute('data-cm')) { const y = S.p.y || today().slice(0, 4); const m = `${y}-${pad(+d.cm + 1)}`; S.p = { ...S.p, y, m: S.p.m === m ? null : m }; return render(); }
  if (d.rp) { S.p = { ...S.p, [d.rp]: d.v, open: null }; if (d.rp === 'dim') { delete S.p.by; if (d.v !== 'cat') delete S.p.top; } return render(); }
  if (d.rpOpen !== undefined && el.hasAttribute('data-rp-open')) { S.p = { ...S.p, open: d.rpOpen || null }; render(); if (d.rpOpen) setTimeout(() => $('#view .section:last-of-type')?.scrollIntoView({ behavior: 'smooth' }), 30); return; }
  if (d.rpNav) { const pf = periodFilter({ ...S.p, per: S.p.per || 'sempre' }); S.p = { ...S.p, ...(d.rpNav === 'prev' ? pf.prev : pf.next), open: null }; return render(); }
  if (d.luca) { const t = S.db.tx[d.luca]; t.luca = { mode: d.mode, paidBy: 'me' }; t.lucaTodo = false; put('tx', t); return render(); }
  if (d.bankAdd !== undefined && el.hasAttribute('data-bank-add')) return bankAdd([+d.bankAdd]);
  switch (d.action) {
    case 'new': return txForm(null, d.paidby ? { paidBy: d.paidby } : {});
    case 'new-day': return txForm(null, { date: d.date });
    case 'new-acc': return txForm(null, { accountId: d.id });
    case 'sel-on': S.selMode = true; S.sel.clear(); return render();
    case 'sel-off': S.selMode = false; S.sel.clear(); return render();
    case 'sel-all': (S.visible || []).forEach((id) => S.sel.add(id)); return render();
    case 'sel-none': S.sel.clear(); return render();
    case 'sel-ok': { const txs = [...S.sel].map((id) => S.db.tx[id]); const all = txs.every((t) => t.ok); for (const t of txs) { t.ok = !all; t.updatedAt = now(); } save(); toast(all ? 'Tolto il segno di controllo' : 'Segnati come controllati'); return render(); }
    case 'sel-del': { const n = S.sel.size; if (!confirm(`Eliminare ${n} movimenti? Non si può annullare.`)) return; for (const id of S.sel) del('tx', id); S.sel.clear(); toast(`Eliminati ${n} movimenti`); return render(); }
    case 'sel-edit': return bulkForm();
    case 'back': return history.back();
    case 'sync': return sync(true);
    case 'update-app': return updateApp();
    case 'start-empty': localStorage.setItem('started', '1'); return go('conti');
    case 'auto-ok': { const t = S.db.tx[d.id]; t.seen = true; put('tx', t); return render(); }
    case 'auto-undo': { if (confirm('Elimino questo movimento inserito in automatico?')) { del('tx', d.id); render(); } return; }
    case 'show-check': return go('movimenti', { check: 1 });
    case 'edit-account': return accountForm(d.id);
    case 'repay': return txForm(null, { type: 'transfer', toAccountId: d.id, accountId: live('accounts').find((a) => a.group === 'bank' && !a.archived)?.id, note: 'Restituzione ' + (acc(d.id)?.name.replace('Prestito ', '') || '') });
    case 'adj': return adjForm(d.id);
    case 'bank-fix': { const r = BANK.parsed.rows[+d.i]; const t = S.db.tx[r.fix]; const a = acc(BANK.accountId); if (!t) return; if (t.toAccountId === a.id) t.toAmount = Math.abs(r.amount); else t.amount = Math.abs(r.amount); t.bankRef = r.ref; delete t.needsCheck; delete t.checkWhy; if (t.note) t.note = t.note.replace(/\s*\((soles|sterline) stimat[ie]\)/i, ''); put('tx', t); render(); return toast('Importo corretto'); }
    case 'edit-rec': return recForm(d.id);
    case 'cats': return catsForm();
    case 'labels': { const v = prompt('Etichette separate da virgola', (S.db.settings.labels || []).join(', ')); if (v === null) return; S.db.settings.labels = v.split(',').map((s) => s.trim()).filter(Boolean); S.db.settings.updatedAt = now(); save(); return render(); }
    case 'luca-repay': return txForm(null, { type: 'in', lucaRepay: true, categoryId: findCat('Da Luca', null, 'in') || null, note: 'Rimborso di Luca' });
    case 'export': return download(`backup-miei-conti-${today()}.json`, JSON.stringify(toExport(S.db)));
    case 'export-rp': return exportRp();
    case 'bank-add-all': return bankAdd(BANK.parsed.rows.map((r, i) => (!r.match ? i : -1)).filter((i) => i >= 0));
  }
});
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-search]')) { S.p = { ...S.p, q: e.target.value }; const pos = e.target.selectionStart; render(); const el = $('[data-search]'); el.focus(); el.setSelectionRange(pos, pos); }
});
document.addEventListener('change', async (e) => {
  const t = e.target; if (t.closest('#sheet')) return;
  if (t.dataset.import) {
    const file = t.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text()); if (data.app !== 'soldi') throw new Error('Il file non è un backup di questa app');
      const incoming = fromExport(data);
      if (live('tx').length && !confirm('Unisco questi dati con quelli già presenti? (I movimenti uguali non vengono duplicati.)')) return;
      S.db = live('tx').length ? merge(S.db, incoming).db : incoming; await IDB.set('db', S.db); save(); localStorage.setItem('started', '1');
      processRecurring(); toast(`Caricati ${Object.keys(incoming.tx).length} movimenti`); go('conti');
    } catch (err) { alert('Non riesco a leggere il file: ' + err.message); }
    return;
  }
  if (t.dataset.set) {
    const st = S.db.settings; const v = t.value.trim();
    if (t.dataset.set === 'clientId') { st.clientId = v; localStorage.setItem('clientId', v); }
    if (t.dataset.set === 'lucaAmount') { st.lucaOpening = { ...(st.lucaOpening || {}), amount: parseNum(v) || 0 }; }
    if (t.dataset.set === 'lucaDate') { st.lucaOpening = { ...(st.lucaOpening || {}), date: v }; }
    st.updatedAt = now(); save(); toast('Salvato'); return;
  }
  if (t.dataset.rate) { const st = S.db.settings; const v = parseNum(t.value); if (v > 0) { st.monthlyRates.PEN[t.dataset.rate] = v; const dr = st.dailyRates || {}; Object.keys(dr).filter((k) => k.startsWith(t.dataset.rate)).forEach((k) => delete dr[k].PEN); st.updatedAt = now(); save(); toast('Cambio aggiornato'); } return; }
  if (t.matches('[data-mv-exact]')) { S.p = { ...S.p, exact: t.checked }; return render(); }
  if (t.matches('[data-rp-sel]')) { S.p = { ...S.p, top: t.value || null, open: null }; return render(); }
  if (t.matches('[data-bank-acc]')) { BANK.accountId = t.value; BANK.parsed = null; BANK.error = null; return render(); }
  if (t.matches('[data-bank-bal]')) { BANK.parsed.endBalance = parseNum(t.value); return render(); }
  if (t.matches('[data-bank-file]')) {
    const file = t.files[0]; if (!file) return; const a = acc(BANK.accountId); BANK.error = null;
    try {
      if (/\.pdf$/i.test(file.name)) {
        const buf = new Uint8Array(await file.arrayBuffer());
        let pass = '';
        for (;;) {
          try { BANK.parsed = await parseBcpPdf(buf.slice(), pass, a); break; }
          catch (err) { if (err && err.name === 'PasswordException') { pass = prompt(pass ? 'Password sbagliata. Riprova:' : 'Il PDF è protetto. Scrivi la password (resta su questo dispositivo):'); if (pass === null) throw new Error('Annullato'); } else throw err; }
        }
      } else BANK.parsed = await parseBankText(await file.text(), a);
      BANK.parsed.accountId = a.id;
    } catch (err) { BANK.error = 'Non riesco a leggere il file: ' + (err.message || err); BANK.parsed = null; }
    render(); return;
  }
});
function bankTarget(r, a) {
  // conto di arrivo/partenza per i trasferimenti: Warda se la banca lo dice, altrimenti un'altra banca
  const warda = live('accounts').find((x) => /warda/i.test(x.name) && x.id !== a.id);
  if (/WARDA/i.test(r.desc) && warda) return warda.id;
  if (/RETIRO|CAJERO|ATM|PRELIEVO/i.test(r.desc)) { const cash = live('accounts').find((x) => x.group === 'cash' && x.currency === a.currency && !x.archived); if (cash) return cash.id; }
  // se la descrizione nomina un'altra banca uso quella; altrimenti solo una banca nella stessa valuta, se no la scegli tu
  const banks = live('accounts').filter((x) => x.id !== a.id && x.group === 'bank' && !x.archived);
  const named = banks.find((x) => { const n = x.name.toUpperCase(); const d = r.desc.toUpperCase(); return d.includes(n) || (n.includes('IRELAND') && /\bBOI\b|BANK OF IRELAND/.test(d)) || (n.includes('AGRICOLE') && /AGRICOLE/.test(d)); });
  if (named) return named.id;
  return banks.find((x) => x.currency === a.currency)?.id || null;
}
function bankPreset(r, a, c) {
  const base = { id: 'k-' + r.ref, date: r.date, note: r.desc, bankDesc: r.desc, bankRef: r.ref, labels: [], source: 'banca' };
  if (c === 'transfer') {
    const out = r.amount < 0; const other = bankTarget(r, a); const v = Math.abs(r.amount);
    const oc = other ? acc(other).currency : a.currency; const conv = r2(v * lastRate(oc) / lastRate(a.currency)); // importo stimato nell'altra valuta
    const t = { ...base, type: 'transfer', accountId: out ? a.id : other, toAccountId: out ? other : a.id, amount: out ? v : (oc === a.currency ? v : conv), toAmount: out ? (oc === a.currency ? v : conv) : v, categoryId: null, luca: null };
    if (oc !== a.currency) { t.needsCheck = true; t.checkWhy = `Importo in ${oc} stimato col cambio: scrivi quello vero.`; }
    return t;
  }
  return { ...base, type: r.amount < 0 ? 'out' : 'in', amount: Math.abs(r.amount), accountId: a.id, categoryId: c || null, luca: r.amount < 0 ? { mode: 'none', paidBy: 'me' } : null };
}
function bankAdd(idxs) {
  const a = acc(BANK.accountId); let n = 0, skipped = 0;
  if (idxs.length === 1) { // un movimento: si apre il modulo completo (nota, etichette, Con Luca, chi ha pagato…)
    const i = idxs[0]; const r = BANK.parsed.rows[i]; if (r.match) return;
    const c = $(`[data-bank-cat="${i}"]`)?.value || guessCat(r);
    return txForm(null, bankPreset(r, a, c));
  }
  for (const i of idxs) {
    const r = BANK.parsed.rows[i]; if (r.match) continue;
    const c = $(`[data-bank-cat="${i}"]`)?.value || guessCat(r);
    const t = { ...bankPreset(r, a, c), updatedAt: now() };
    if (t.type === 'transfer' && !t.toAccountId) { skipped++; continue; }
    if (t.type !== 'transfer' && !c) t.needsCheck = true;
    if (t.type === 'out' && a.currency === 'PEN') { t.luca = null; t.lucaTodo = true; }
    t.eur = r2(toEur(t.amount, a.currency, t.date));
    S.db.tx[t.id] = t; r.match = t.id; n++;
  }
  save(); render(); toast(`Aggiunti ${n} movimenti${skipped ? ` · ${skipped} da aggiungere a mano` : ''}`);
}
function exportRp() {
  const rows = [['Data', 'Conto', 'Categoria', 'Nota', 'Importo', 'Valuta', 'Euro', 'Etichette']];
  const p = S.p; const dim = p.dim || 'Casa'; const pf = periodFilter({ ...p, per: p.per || 'sempre' });
  for (const t of live('tx').filter((t) => t.type === 'out' && pf.f(t)).sort((a, b) => a.date.localeCompare(b.date))) {
    if ((S.db.settings.labels || []).includes(dim) && !t.labels?.includes(dim)) continue;
    if (dim === 'luca' && !(t.luca && t.luca.mode !== 'none')) continue;
    rows.push([t.date, acc(t.accountId)?.name || 'Luca', catPath(t.categoryId), t.note || '', String(t.amount).replace('.', ','), curOf(t), String(r2(eurOf(t))).replace('.', ','), (t.labels || []).join(' ')]);
  }
  download(`riepilogo-${dim}-${today()}.csv`, '\uFEFF' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv');
}

async function updateApp() {
  if (!navigator.onLine) return toast('Serve la linea per aggiornare');
  toast('Aggiorno…');
  try {
    if (S.dirty && tokenValid()) await sync(false);
    await IDB.set('db', S.db);
    const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
    for (const r of regs) await r.unregister();
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) { /* si ricarica comunque */ }
  location.reload();
}
/* ---------------- avvio ---------------- */
async function start() {
  try { S.db = await IDB.get('db'); } catch (e) { S.db = null; }
  const tok = localStorage.getItem('tok'); if (tok) { try { [S.token, S.tokenExp] = JSON.parse(tok); } catch (_) {} }
  S.dirty = !!localStorage.getItem('dirty');
  if (!S.db) { S.db = emptyDb(); }
  if (!S.db.settings.clientId && localStorage.getItem('clientId')) S.db.settings.clientId = localStorage.getItem('clientId');
  const fresh = !Object.keys(S.db.tx).length && !localStorage.getItem('started');
  const hash = location.hash.slice(1);
  S.view = fresh ? 'benvenuta' : (VIEWS[hash] && !['conto', 'categoria', 'benvenuta'].includes(hash) ? hash : 'conti');
  history.replaceState({ view: S.view, p: {} }, '', '#' + S.view);
  processRecurring(); scanTransfers(); render();
  refreshRates().then(() => render());
  if (tokenValid()) sync(false);
  window.addEventListener('online', () => { renderTop(); refreshRates(); if (tokenValid()) sync(false); });
  window.addEventListener('offline', renderTop);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { processRecurring() && render(); if (tokenValid() && S.dirty) sync(false); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
}
start();
