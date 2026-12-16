// Apex Pharaoh dashboard — static page, no server.
// Signs in with Firebase Auth (email/password) and reads Firestore directly with the
// signed-in user's token. The Firestore rules decide who may read: only the owner's email.
// Nothing secret lives in this file: the apiKey is a public project identifier.

const CFG = {
  apiKey: 'AIzaSyDWrUFSZs4ET0IjyJkyeghgJ61YUa7EQQI',
  authDomain: 'apex-pharaoh.firebaseapp.com',
  projectId: 'apex-pharaoh',
};
const OWNER_EMAIL = 'ahmohamed3ahmed5@gmail.com';
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:';
const TOKEN = 'https://securetoken.googleapis.com/v1/token';
const FS = 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId + '/databases/(default)/documents';

const $ = (id) => document.getElementById(id);
const STORE_NAMES = { play: 'جوجل بلاي', samsung: 'جالاكسي ستور', huawei: 'أب جاليري', amazon: 'أمازون', aptoide: 'أبتويد', sideload: 'تحميل مباشر', web: 'ويب', other: 'متجر تاني' };
const STORES = ['play', 'samsung', 'huawei', 'amazon', 'aptoide', 'sideload'];
const storeName = (s) => STORE_NAMES[s] || s;
const fmtLap = (ms) => { if (!ms) return '--:--'; const s = ms / 1000, m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(2); };
const fmtWhen = (ms) => {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const day = (x) => x.toISOString().slice(0, 10);
  const days = Math.round((new Date(day(now)) - new Date(day(d))) / 864e5);
  if (days <= 0) return 'النهاردة ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'إمبارح';
  if (days < 7) return 'من ' + days + ' أيام';
  return d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
};
const dayKey = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

let data = null;
let pick = 'all';
let session = null;

// ---------- theme ----------
const THEMES = ['bold', 'gold', 'light'];
const DEFAULT_THEME = 'bold';   // his pick, 16 Dec 2026
function applyTheme(t) {
  if (!THEMES.includes(t)) t = DEFAULT_THEME;
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('apex_theme', t);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', t === 'light' ? '#f2f5fa' : t === 'bold' ? '#101114' : '#0b0b0d');
}
applyTheme(localStorage.getItem('apex_theme') || DEFAULT_THEME);

// ---------- firebase auth (REST, no SDK) ----------
function saveSession(s) { session = s; try { localStorage.setItem('apex_session', JSON.stringify(s)); } catch (_) { } }
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem('apex_session') || 'null');
    if (s && s.refreshToken) { session = s; return s; }
  } catch (_) { }
  return null;
}
function clearSession() { session = null; try { localStorage.removeItem('apex_session'); } catch (_) { } }

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && (j.error.message || j.error.status)) || ('HTTP' + r.status));
  return j;
}

async function signIn(email, pass) {
  const j = await post(AUTH + 'signInWithPassword?key=' + encodeURIComponent(CFG.apiKey), { email, password: pass, returnSecureToken: true });
  saveSession({ email: j.email, idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (parseInt(j.expiresIn, 10) || 3600) * 1000 });
  return j.email;
}

async function freshToken() {
  if (!session) throw new Error('NO_SESSION');
  if (session.exp && session.exp - 60000 > Date.now()) return session.idToken;
  const r = await fetch(TOKEN + '?key=' + encodeURIComponent(CFG.apiKey), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { clearSession(); throw new Error('NO_SESSION'); }
  saveSession({ email: session.email, idToken: j.id_token, refreshToken: j.refresh_token, exp: Date.now() + (parseInt(j.expires_in, 10) || 3600) * 1000 });
  return session.idToken;
}

async function fsGet(path) {
  const t = await freshToken();
  const r = await fetch(FS + path, { headers: { Authorization: 'Bearer ' + t } });
  if (r.status === 403) throw new Error('FORBIDDEN');
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP' + r.status));
  return j;
}
async function fsPatch(path, fields, mask) {
  const t = await freshToken();
  const q = mask.map((k) => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(FS + path + '?' + q, {
    method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP' + r.status));
  return j;
}

function field(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return parseInt(v.integerValue, 10) || 0;
  if ('doubleValue' in v) return Number(v.doubleValue) || 0;
  if ('booleanValue' in v) return !!v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map((x) => field(x));
  if ('mapValue' in v) { const o = {}; const f = v.mapValue.fields || {}; for (const k of Object.keys(f)) o[k] = field(f[k]); return o; }
  return null;
}

async function listPlayers() {
  const out = [];
  let token = '';
  do {
    const j = await fsGet('/players?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    for (const d of (j && j.documents) || []) {
      const f = d.fields || {}; const o = {};
      for (const k of Object.keys(f)) o[k] = field(f[k]);
      out.push({
        id: String(d.name || '').split('/').pop(),
        email: o.email || '', createdMs: o.createdMs || 0, lastPlayedMs: o.lastPlayedMs || 0,
        races: o.races || 0, bestLapMs: o.bestLapMs || 0, bestTrack: o.bestTrack || '',
        car: o.car || '', store: o.store || '', career: o.career || null,
        firstSeenMs: o.firstSeenMs || o.createdMs || 0, firstRaceMs: o.firstRaceMs || 0,
        days: Array.isArray(o.days) ? o.days : [], tracks: o.tracks || {}, cars: o.cars || {},
        device: o.device || '', crashes: o.crashes || 0, crashLog: o.crashLog || '',
      });
    }
    token = (j && j.nextPageToken) || '';
  } while (token);
  return out;
}

async function readCounts() {
  const j = await fsGet('/config/storeCounts');
  const m = (j && j.fields && j.fields.counts && j.fields.counts.mapValue && j.fields.counts.mapValue.fields) || {};
  const o = {};
  for (const k of Object.keys(m)) o[k] = field(m[k]) || 0;
  return o;
}
async function writeCounts(counts) {
  const fields = {};
  for (const k of Object.keys(counts)) fields[k] = { integerValue: String(Math.round(counts[k] || 0)) };
  await fsPatch('/config/storeCounts', { counts: { mapValue: { fields } }, updatedMs: { integerValue: String(Date.now()) } }, ['counts', 'updatedMs']);
}

// ---------- aggregation ----------
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
const plusDays = (key, n) => dayKey(new Date(key + 'T12:00:00').getTime() + n * 864e5);
const topN = (map, n) => Object.keys(map).map((k) => [k, map[k]]).sort((a, b) => b[1] - a[1]).slice(0, n);

function aggregate(rows, counts, lastVisitMs) {
  const today = dayKey(Date.now());
  const yest = dayKey(Date.now() - 864e5);
  const weekAgo = Date.now() - 7 * 864e5;
  const stores = {};
  const ensure = (s) => (stores[s] = stores[s] || { store: s, registered: 0, today: 0, week: 0, downloads: 0, cameBack: 0, races: 0 });
  for (const s of STORES) ensure(s);

  const tracks = {}, cars = {}, devices = {}, errs = {};
  let d1 = 0, d1e = 0, d7 = 0, d7e = 0, dropOff = 0, racesTotal = 0, crashTotal = 0, crashPlayers = 0;

  for (const r of rows) {
    const st = ensure(r.store || 'sideload');
    st.registered++;
    st.races += r.races || 0;
    racesTotal += r.races || 0;
    const last = r.lastPlayedMs ? dayKey(r.lastPlayedMs) : '';
    if (last === today) st.today++;
    if (r.lastPlayedMs >= weekAgo) st.week++;
    const days = Array.isArray(r.days) ? r.days : [];
    if (new Set(days).size >= 2) st.cameBack++;

    for (const k of Object.keys(r.tracks || {})) tracks[k] = (tracks[k] || 0) + (r.tracks[k] || 0);
    for (const k of Object.keys(r.cars || {})) cars[k] = (cars[k] || 0) + (r.cars[k] || 0);
    if (r.device) devices[r.device] = (devices[r.device] || 0) + 1;
    if (r.crashes) { crashTotal += r.crashes; crashPlayers++; }
    if (r.crashLog) { try { for (const m of JSON.parse(r.crashLog)) errs[m] = (errs[m] || 0) + 1; } catch (_) { } }

    const fs = r.firstSeenMs || r.createdMs;
    if (fs) {
      if (!r.firstRaceMs) dropOff++;
      const age = Math.floor((Date.now() - fs) / 864e5);
      const d0 = dayKey(fs);
      const set = new Set(days);
      if (age >= 1) { d1e++; if (set.has(plusDays(d0, 1))) d1++; }
      if (age >= 7) { d7e++; const k7 = plusDays(d0, 7); if ([...set].some((d) => d >= k7)) d7++; }
    }
  }
  for (const k of Object.keys(counts || {})) ensure(k).downloads = counts[k];
  for (const s of Object.values(stores)) s.rate = pct(s.registered, s.downloads);
  for (const s of Object.values(stores)) s.avgRaces = s.registered ? +(s.races / s.registered).toFixed(1) : 0;

  const best = rows.filter((r) => r.bestLapMs > 0).sort((a, b) => a.bestLapMs - b.bestLapMs)[0] || null;
  const chart = [];
  for (let i = 6; i >= 0; i--) {
    const key = dayKey(Date.now() - i * 864e5);
    chart.push({ day: key, n: rows.filter((r) => r.lastPlayedMs && dayKey(r.lastPlayedMs) === key).length });
  }
  const carTop = topN(cars, 5);
  const trackTop = topN(tracks, 5);
  const newSince = lastVisitMs ? rows.filter((r) => (r.createdMs || 0) > lastVisitMs).length : 0;

  return {
    totals: {
      registered: rows.length,
      today: rows.filter((r) => r.lastPlayedMs && dayKey(r.lastPlayedMs) === today).length,
      yesterday: rows.filter((r) => r.lastPlayedMs && dayKey(r.lastPlayedMs) === yest).length,
      week: rows.filter((r) => r.lastPlayedMs >= weekAgo).length,
      avgRaces: rows.length ? +(racesTotal / rows.length).toFixed(1) : 0,
    },
    retention: { d1: d1e ? pct(d1, d1e) : null, d7: d7e ? pct(d7, d7e) : null, d1e, d7e },
    dropOff: { n: dropOff, pct: pct(dropOff, rows.length) },
    best: best ? { email: best.email, ms: best.bestLapMs, track: best.bestTrack } : null,
    topCar: carTop[0] ? carTop[0][0] : '',
    carTop, trackTop,
    devices: topN(devices, 6),
    crashes: { total: crashTotal, players: crashPlayers, top: topN(errs, 3) },
    newSince,
    stores: STORES.map((s) => stores[s]),
    chart,
    rows: rows.sort((a, b) => b.lastPlayedMs - a.lastPlayedMs),
    generatedAt: Date.now(),
  };
}

// ---------- render ----------
function render(d) {
  data = d;
  const t = d.totals;
  $('kpis').innerHTML = [
    kpi('مسجلين', t.registered, 'كل اللاعبين اللي عملوا حساب'),
    kpi('لعبوا النهاردة', t.today, 'من غير التصفيات'),
    kpi('إمبارح', t.yesterday, ''),
    kpi('الأسبوع ده', t.week, 'آخر 7 أيام'),
  ].join('');

  $('highlights').innerHTML = [
    `<div class="hl"><div class="label">أسرع لفة</div><div class="val big">${d.best ? fmtLap(d.best.ms) : '--:--'}</div><div class="label">${d.best ? d.best.email : 'لسه مفيش'}</div></div>`,
    `<div class="hl"><div class="label">أكتر عربية</div><div class="val">${d.topCar || '--'}</div><div class="label">اللي اللاعبين بيختاروها</div></div>`,
  ].join('');

  const dlTotal = d.stores.reduce((a, s) => a + (s.downloads || 0), 0);
  const cameBack = d.stores.reduce((a, s) => a + s.cameBack, 0);
  $('kpis2').innerHTML = [
    kpi('متوسط السباقات', d.totals.avgRaces, 'لكل لاعب'),
    kpi('رجوع اليوم اللي بعده', d.retention.d1 === null ? '—' : d.retention.d1 + '%', d.retention.d1e ? d.retention.d1e + ' لاعب عدّت عليهم' : 'لسه مفيش بيانات'),
    kpi('رجوع بعد 7 أيام', d.retention.d7 === null ? '—' : d.retention.d7 + '%', d.retention.d7e ? d.retention.d7e + ' لاعب' : 'لسه مفيش بيانات'),
    kpi('معدل التسجيل', dlTotal ? Math.round((d.totals.registered / dlTotal) * 100) + '%' : '—', 'مسجلين ÷ تحميلات'),
  ].join('');

  const opened = d.totals.registered, raced = opened - d.dropOff.n;
  const funnel = [
    ['فتحوا اللعبة', opened, 100],
    ['خلصوا أول سباق', raced, opened ? Math.round((raced / opened) * 100) : 0],
    ['رجعوا يوم تاني', cameBack, opened ? Math.round((cameBack / opened) * 100) : 0],
  ];
  $('funnel').innerHTML = funnel.map(([label, n, p]) => `
    <div class="bar-row"><span>${label}</span><div class="track"><div class="fill" style="width:${p}%"></div></div><span>${n} · ${p}%</span></div>`).join('');
  $('funnelHint').textContent = d.dropOff.n ? `${d.dropOff.n} لاعب فتحوا ومكملوش أول سباق` : 'الكل كمّل أول سباق';

  const mini = (list, empty) => list.length ? list.map(([k, n]) => `<div class="mini-row"><span class="t">${k}</span><span class="n">${n}</span></div>`).join('') : `<div class="muted">${empty}</div>`;
  $('topTracks').innerHTML = mini(d.trackTop, 'لسه مفيش سباقات');
  $('topCars').innerHTML = mini(d.carTop, 'لسه مفيش');
  $('devices').innerHTML = mini(d.devices, 'لسه مفيش أجهزة') +
    `<div class="mini-row" style="margin-top:8px"><span class="t muted">أعطال</span><span class="n">${d.crashes.total}</span></div>` +
    (d.crashes.top.length ? d.crashes.top.map(([m, n]) => `<div class="mini-row"><span class="t muted" style="direction:ltr;text-align:right">${m.slice(0, 40)}</span><span class="n">${n}</span></div>`).join('') : '');
  $('crashSum').textContent = d.crashes.players ? `${d.crashes.players} لاعب عندهم أعطال` : 'مفيش أعطال';

  const max = Math.max(1, ...d.chart.map((c) => c.n));
  $('chart').innerHTML = d.chart.map((c) => {
    const label = new Date(c.day + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'short' });
    return `<div class="bar"><div class="n">${c.n}</div><div class="fill" style="height:${Math.max(4, (c.n / max) * 78)}%"></div><div class="d">${label}</div></div>`;
  }).join('');
  $('chartTotal').textContent = d.chart.reduce((a, c) => a + c.n, 0) + ' لاعب';

  $('storeTabs').innerHTML = ['all'].concat(d.stores.map((s) => s.store)).map((s) =>
    `<button class="tab ${pick === s ? 'on' : ''}" data-store="${s}">${s === 'all' ? 'الكل' : storeName(s)}</button>`).join('');
  $('storeTabs').querySelectorAll('.tab').forEach((b) => { b.onclick = () => { pick = b.dataset.store; render(data); }; });

  const list = pick === 'all' ? d.stores : d.stores.filter((s) => s.store === pick);
  $('storePanels').innerHTML = list.map((s) => `
    <div class="store-row">
      <div><div class="name">${storeName(s.store)}</div><div class="meta">النهاردة ${s.today} · الأسبوع ${s.week}</div></div>
      <div class="reg"><div class="big">${s.registered}</div><div class="cap">مسجلين</div></div>
      <div class="dl">
        <input id="dl_${s.store}" type="number" inputmode="numeric" min="0" value="${s.downloads || ''}" placeholder="تحميلات">
        <button data-save="${s.store}">حفظ</button>
      </div>
    </div>`).join('');
  $('storePanels').querySelectorAll('[data-save]').forEach((b) => {
    b.onclick = async () => {
      const store = b.dataset.save, v = $(`dl_${store}`).value;
      b.textContent = '...';
      try {
        const counts = {};
        for (const s of d.stores) counts[s.store] = s.downloads || 0;
        counts[store] = parseInt(v, 10) || 0;
        await writeCounts(counts);
        d.stores.find((s) => s.store === store).downloads = counts[store];
        b.textContent = 'تم';
      } catch (e) { b.textContent = e.message === 'FORBIDDEN' ? 'مش مسموح' : 'خطأ'; }
      setTimeout(() => { b.textContent = 'حفظ'; }, 1500);
    };
  });

  $('storeCmp').innerHTML = '<div class="cmp-row head"><span>المتجر</span><span>مسجلين</span><span>رجعوا</span><span>متوسط سباقات</span></div>' +
    d.stores.filter((s) => s.registered || s.downloads).map((s) =>
      `<div class="cmp-row"><span>${storeName(s.store)}</span><span>${s.registered}${s.downloads ? ' · ' + s.rate + '%' : ''}</span><span>${s.cameBack}</span><span>${s.avgRaces}</span></div>`).join('');

  const badge = $('newBadge');
  if (d.newSince > 0) { badge.textContent = 'جديد ' + d.newSince; badge.classList.remove('hidden'); }
  else badge.classList.add('hidden');

  const rows = pick === 'all' ? d.rows : d.rows.filter((r) => r.store === pick);
  $('rows').innerHTML = rows.slice(0, 80).map((r, i) => `
    <div class="row" data-row="${i}">
      <div><div class="em">${r.email || '—'}</div><div class="st">${storeName(r.store)} · ${fmtWhen(r.lastPlayedMs)}${r.device ? ' · ' + r.device : ''}</div></div>
      <div class="r"><span class="lap">${fmtLap(r.bestLapMs)}</span><br>${r.races} سباق</div>
    </div>`).join('') || '<div class="muted" style="padding:12px 0">مفيش صفوف لسه</div>';
  $('rows').querySelectorAll('[data-row]').forEach((el) => { el.onclick = () => openPlayer(rows[+el.dataset.row]); });

  $('stamp').textContent = 'آخر تحديث ' + new Date(d.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function openPlayer(r) {
  if (!r) return;
  $('pTitle').textContent = r.email || 'لاعب';
  const days = Array.isArray(r.days) ? r.days : [];
  const fmtMap = (m) => { const k = Object.keys(m || {}); return k.length ? k.map((x) => x + ': ' + m[x]).join(' · ') : '—'; };
  const c = r.career || {};
  const kv = [
    ['المتجر', storeName(r.store)],
    ['الجهاز', r.device || '—'],
    ['أول مرة', r.firstSeenMs ? new Date(r.firstSeenMs).toLocaleDateString('ar-EG-u-nu-latn') : '—'],
    ['أول سباق', r.firstRaceMs ? new Date(r.firstRaceMs).toLocaleDateString('ar-EG-u-nu-latn') : 'مكملش أول سباق'],
    ['أيام لعب', String(new Set(days).size)],
    ['آخر لعب', r.lastPlayedMs ? new Date(r.lastPlayedMs).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'],
    ['سباقات', String(r.races || 0)],
    ['أسرع لفة', fmtLap(r.bestLapMs)],
    ['الحلبات', fmtMap(r.tracks)],
    ['العربيات', fmtMap(r.cars)],
    ['المسيرة', c.name ? c.name + ' · موسم ' + c.season + ' · ' + (c.wins || 0) + ' فوز' : 'لسه مبدأش'],
    ['أعطال', String(r.crashes || 0)],
  ];
  $('pBody').innerHTML = kv.map(([k, v]) => '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>').join('');
  $('player').classList.remove('hidden');
}

const kpi = (label, num, sub) => `<div class="kpi"><div class="label">${label}</div><div class="num">${num.toLocaleString('en-US')}</div><div class="sub">${sub}</div></div>`;

function csv(rows) {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const head = ['email', 'store', 'races', 'bestLap', 'car', 'lastPlayed', 'created', 'firstSeen', 'firstRace', 'daysPlayed', 'device', 'crashes', 'careerName', 'season', 'tier', 'race', 'cash', 'wins', 'podiums', 'titles'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const c = r.career || {};
    lines.push([q(r.email), q(r.store), r.races, r.bestLapMs ? (r.bestLapMs / 1000).toFixed(3) : '', q(r.car),
      q(r.lastPlayedMs ? new Date(r.lastPlayedMs).toISOString() : ''), q(r.createdMs ? new Date(r.createdMs).toISOString() : ''),
      q(r.firstSeenMs ? new Date(r.firstSeenMs).toISOString() : ''), q(r.firstRaceMs ? new Date(r.firstRaceMs).toISOString() : ''),
      new Set(Array.isArray(r.days) ? r.days : []).size, q(r.device || ''), r.crashes || 0,
      q(c.name || ''), c.season || '', c.tier || '', c.race || '', c.cash || '', c.wins || '', c.podiums || '', c.titles || ''].join(','));
  }
  return '\ufeff' + lines.join('\r\n');
}

// ---------- screens ----------
function showLogin(msg) {
  $('login').classList.remove('hidden'); $('app').classList.add('hidden');
  if (msg) $('loginMsg').textContent = msg;
}
function showApp() { $('login').classList.add('hidden'); $('app').classList.remove('hidden'); }

async function load() {
  $('stamp').textContent = 'بنقرأ الأرقام...';
  try {
    const last = +localStorage.getItem('apex_last_visit') || 0;
    const rows = await listPlayers();
    const counts = await readCounts().catch(() => ({}));
    render(aggregate(rows, counts, last));
    try { localStorage.setItem('apex_last_visit', String(Date.now())); } catch (_) { }
  } catch (e) {
    if (e.message === 'FORBIDDEN') { clearSession(); showLogin('الحساب ده مش مسموح له يقرأ الأرقام'); return; }
    if (e.message === 'NO_SESSION') { showLogin(); return; }
    $('stamp').textContent = 'مش عارفنا نجيب الأرقام — ' + e.message;
  }
}

const MSG = {
  EMAIL_NOT_FOUND: 'الإيميل ده مش متسجل', INVALID_PASSWORD: 'الباسورد غلط', INVALID_LOGIN_CREDENTIALS: 'الإيميل أو الباسورد غلط',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'محاولات كتير، استنى شوية', CONFIGURATION_NOT_FOUND: 'تسجيل الإيميل مش مفعّل في المشروع لسه',
};

$('loginBtn').onclick = async () => {
  $('loginMsg').textContent = '';
  $('loginBtn').textContent = '...';
  try {
    await signIn($('u').value.trim(), $('p').value);
    showApp(); await load();
  } catch (e) {
    $('loginMsg').textContent = MSG[e.message] || ('مش عارفنا ندخل (' + e.message + ')');
  }
  $('loginBtn').textContent = 'دخول';
};
$('p').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('loginBtn').click(); });

$('csvBtn').onclick = () => {
  if (!data) return;
  const blob = new Blob([csv(data.rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'apex-players-' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
$('refreshBtn').onclick = load;
$('logoutBtn').onclick = () => { clearSession(); showLogin(); };
$('playerClose').onclick = () => $('player').classList.add('hidden');
$('themeBtn').onclick = () => $('sheet').classList.remove('hidden');
$('sheetClose').onclick = () => $('sheet').classList.add('hidden');
document.querySelectorAll('[data-theme-pick]').forEach((b) => { b.onclick = () => applyTheme(b.dataset.themePick); });

// ---------- boot ----------
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  const s = loadSession();
  if (!s) { showLogin(); return; }
  showApp();
  $('who').textContent = s.email;
  await load();
})();
