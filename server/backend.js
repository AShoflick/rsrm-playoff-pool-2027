// RSRM Playoff Pool: the private half. Runs in Google Apps Script after js/rules.js
// (server/build.py joins them into server/Code.gs). The demo runs the same code in the browser.
// Every rule is enforced here, so a doctored web page can't get around them.
'use strict';

class Refuse extends Error {}
const no = m => { throw new Refuse(m); };
const WEEKS = [1, 2, 3];
const subKey = (r, n) => `sub|${r}|${n}`;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;

function load(env) {
  const all = env.all(), cfg = {...env.defaults(), ...(all.config || {})};
  const subs = {1:{}, 2:{}, 3:{}}, bids = {}, pins = {};
  for (const [k, v] of Object.entries(all)) {
    const [t, a, b] = k.split('|');
    if (t === 'sub') subs[a][b] = v; else if (t === 'bid') bids[a] = v; else if (t === 'pin') pins[a] = v;
  }
  return {cfg, subs, bids, pins};
}
const week = (env, cfg, r, games) => weekStatus(cfg, r, games, env.now(), env.noLock);

function publicState(env) {
  const {cfg, subs, pins} = load(env), games = env.games(cfg), out = {...cfg, picks:{}, brackets:{}, week:{}, sent:{}, waiting:{}, joined:cfg.entrants.filter(n => own(pins, n))};
  delete out.paid;
  for (const r of WEEKS) {
    out.week[r] = week(env, cfg, r, games);
    const e = Object.entries(subs[r]).filter(([n]) => cfg.entrants.includes(n));
    out.sent[r] = e.filter(([, s]) => s.approved || s.pending).map(([n]) => n);
    out.waiting[r] = e.filter(([, s]) => s.pending).map(([n]) => n);
    if (out.week[r].state !== 'locked' && !env.noLock) continue;          // nobody sees picks early
    out.picks[r] = {};
    e.forEach(([n, s]) => { if (s.approved) { out.picks[r][n] = s.approved.picks; if (r === 1) out.brackets[n] = s.approved.bracket; } });
  }
  return out;
}
function adminState(env) {
  const {cfg, subs, bids, pins} = load(env), games = env.games(cfg), weeks = {};
  WEEKS.forEach(r => { weeks[r] = week(env, cfg, r, games); });
  return {cfg, subs, bids, pins:Object.keys(pins), weeks, sched:{games, seeds:env.seeds()}};
}

function throttle(env, key, max) { if ((env.recall('f|' + key) || 0) >= max) no('Too many wrong tries. Wait 15 minutes and try again.'); }
const strike = (env, key) => env.remember('f|' + key, (env.recall('f|' + key) || 0) + 1, 900);

function player(env, d, q) {
  if (!d.cfg.entrants.includes(q.name)) no('Choose your name from the list.');
  if (!/^\d{4}$/.test(String(q.pin || ''))) no('Your PIN is 4 numbers.');
  throttle(env, q.name, 6);
  const has = own(d.pins, q.name), h = env.hash(`pin|${q.name}|${q.pin}`);
  if (has && has.h !== h) { strike(env, q.name); no("That PIN doesn't match this name. If you forgot it, ask Kenny to reset it."); }
  return () => { if (!has) env.put('pin|' + q.name, {h}); };               // first valid send sets the PIN
}
function legal(env, d, q) {
  const r = q.round; if (!WEEKS.includes(r)) no('Unknown week.');
  const games = env.games(d.cfg);
  if (week(env, d.cfg, r, games).state === 'waiting') no("This week's matchups aren't set yet.");
  const seeds = d.cfg.topSeeds || env.seeds();
  if (r === 1 && !(seeds.NFC && seeds.AFC)) no("The #1 seeds aren't in yet. Try again in a few minutes.");
  const e = cleanEntry(r, q.picks, q.bracket);
  return {entry:{...e, at:env.now()}, issues:checkEntry(r, e.picks, e.bracket, games, seeds), games};
}
const mine = (d, name) => ({subs:Object.fromEntries(WEEKS.map(r => [r, own(d.subs[r], name) || null])), bid:own(d.bids, name) || null});

const SIGNED_IN = 90 * 864e5;                    // long enough to last from December through the Super Bowl
const signIn = (env, exp) => `${exp}.${env.hash(`commish|${env.password()}|${exp}`)}`;
function admin(env, q) {
  const exp = +String(q.token || '').split('.')[0];
  if (!env.password() || !exp || exp < env.now() || q.token !== signIn(env, exp)) no('Please sign in again.');
}

// ESPN refuses Google's servers, so a signed-in commissioner's browser passes the schedule along.
const ready = (games, r) => games.filter(g => g.round === r && g.away && g.home);
function cleanSchedule(q, old) {
  const team = t => t == null ? null : Object.keys(TEAMS).includes(t) ? t : no('Bad schedule.');
  if (!Array.isArray(q.games) || q.games.length > 20) no('Bad schedule.');
  const games = q.games.map(g => {
    if (!g || !own(ROUNDS, String(g.round)) || isNaN(new Date(g.kickoff))) no('Bad schedule.');
    return {round:+g.round, away:team(g.away), home:team(g.home), kickoff:String(g.kickoff)};
  });
  for (const r of [1, 2, 3, 4]) {
    const n = ready(games, r), t = n.flatMap(g => [g.away, g.home]);
    if (games.filter(g => g.round === r).length > ROUNDS[r].games || new Set(t).size < t.length) no('Bad schedule.');
    if (n.length < ready(old.games, r).length) no('That schedule is missing games.');
  }
  const field = ready(games, 1).flatMap(g => [g.away, g.home]), seeds = {};
  for (const c of ['NFC', 'AFC']) {
    const s = team((q.seeds || {})[c]) || old.seeds[c];
    if (s && field.length === 12 && confOf(s) === c && !field.includes(s)) seeds[c] = s;
  }
  return {games, seeds};
}

const SAVE = {
  entrants(v) {
    if (!Array.isArray(v)) no('Bad name list.');
    v = [...new Set(v.map(x => String(x).replace(/[|<>]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean))];
    if (v.length > 27) no(`That's ${v.length} names. The pool is capped at 27.`);
    if (v.some(x => x.length > 40)) no('Names can be up to 40 letters.');
    return v;
  },
  auction(v) { if (v && !(v.winner && +v.amount > 0)) no('The auction needs a winner and an amount.'); return v ? {winner:String(v.winner), amount:+v.amount} : null; },
  deadlines(v) { WEEKS.forEach(r => { if (isNaN(new Date(v[r]))) no(`Week ${r} needs a due date.`); }); return {1:v[1], 2:v[2], 3:v[3]}; },
};
['paid', 'lines', 'positions', 'topSeeds', 'grid', 'dates', 'closed', 'auctionOpen', 'commish'].forEach(k => { SAVE[k] = v => v; });

const OPS = {
  state:env => ({pool:publicState(env)}),

  submit:(env, q) => env.lock(() => {
    const d = load(env), setPin = player(env, d, q), L = legal(env, d, q), w = week(env, d.cfg, q.round, L.games).state;
    if (w === 'locked') no('Too late: this week is locked.');
    if (w !== 'open') no("Kenny has closed this week for now.");
    if (L.issues.length) return {ok:false, issues:L.issues};
    const s = own(d.subs[q.round], q.name) || {};
    env.put(subKey(q.round, q.name), {approved:s.approved || null, pending:L.entry, note:null});
    env.log(q.name, `sent week ${q.round}`, L.entry); setPin();
    return {ok:true, mine:mine(load(env), q.name)};
  }),
  mine:(env, q) => { const d = load(env); player(env, d, q); if (!own(d.pins, q.name)) no('Set your PIN first.'); return {mine:mine(d, q.name)}; },
  setPin:(env, q) => env.lock(() => {
    const d = load(env); if (own(d.pins, q.name)) no('That name already has a PIN. If it isn\'t yours, tell Kenny and he can reset it.');
    player(env, d, q)(); env.log(q.name, 'set a PIN', {});
    return {mine:mine(d, q.name)};
  }),
  bid:(env, q) => env.lock(() => {
    const d = load(env), setPin = player(env, d, q), a = q.amount;
    if (!d.cfg.auctionOpen || d.cfg.auction) no("The auction isn't open.");
    if (!Number.isInteger(a) || a < 1 || a > 100000) no('Bid a whole number of dollars.');
    const old = own(d.bids, q.name);
    if (!old || old.amount !== a) { env.put('bid|' + q.name, {amount:a, at:env.now()}); env.log(q.name, 'bid', {amount:a}); }
    setPin();
    return {ok:true, mine:mine(load(env), q.name)};
  }),

  login:(env, q) => {
    if (!env.password()) no('No commissioner password is set up yet.');
    throttle(env, '#commish', 10);
    if (String(q.password || '') !== env.password()) { strike(env, '#commish'); no('Wrong password.'); }
    return {token:signIn(env, env.now() + SIGNED_IN), admin:adminState(env)};
  },
  admin:(env, q) => { admin(env, q); return {admin:adminState(env)}; },
  schedule:(env, q) => env.lock(() => {
    admin(env, q);
    env.put('sched', cleanSchedule(q, {games:env.games(), seeds:env.seeds()}));
    return {admin:adminState(env)};
  }),
  decide:(env, q) => env.lock(() => {
    admin(env, q);
    const d = load(env);
    for (const x of q.items) {
      const s = own(d.subs[x.round] || {}, x.name);
      if (!s || !s.pending || s.pending.at !== x.at) no(`${x.name} just changed these picks. Look again before deciding.`);
    }
    for (const x of q.items) {
      const s = d.subs[x.round][x.name];
      env.put(subKey(x.round, x.name), x.ok ? {approved:s.pending, pending:null, note:null} : {approved:s.approved || null, pending:null, note:String(x.note || 'Kenny sent these back.').slice(0, 300), returned:s.pending});
      env.log('Commissioner', `${x.ok ? 'approved' : 'sent back'} ${x.name}, week ${x.round}`, x.ok ? s.pending : {note:x.note});
    }
    return {admin:adminState(env)};
  }),
  enter:(env, q) => env.lock(() => {              // Kenny entering picks for someone, allowed after the lock
    admin(env, q);
    const d = load(env); if (!d.cfg.entrants.includes(q.name)) no('Choose a name from the list.');
    const L = legal(env, d, q); if (L.issues.length) return {ok:false, issues:L.issues};
    env.put(subKey(q.round, q.name), {approved:{...L.entry, by:'commish'}, pending:null, note:null});
    env.log('Commissioner', `entered week ${q.round} for ${q.name}`, L.entry);
    return {ok:true, admin:adminState(env)};
  }),
  save:(env, q) => env.lock(() => {
    admin(env, q);
    const raw = env.all(), cfg = {...(raw.config || {})}, before = load(env);
    const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
    for (const k of Object.keys(q.patch || {})) if (!same(before.cfg[k], (q.base || {})[k])) no('Someone else just changed this, so yours was not saved. The latest version is below. Make your change again if you still need it.');
    for (const [k, v] of Object.entries(q.patch || {})) { if (!own(SAVE, k)) no('Unknown setting.'); cfg[k] = SAVE[k](v); }
    if (cfg.entrants) before.cfg.entrants.filter(n => !cfg.entrants.includes(n)).forEach(n => {
      [...WEEKS.map(r => subKey(r, n)), 'pin|' + n, 'bid|' + n].forEach(k => { if (own(raw, k)) env.del(k); });
    });
    env.put('config', cfg); env.log('Commissioner', 'changed ' + Object.keys(q.patch).join(', '), q.patch);
    return {admin:adminState(env)};
  }),
  resetPin:(env, q) => env.lock(() => { admin(env, q); env.del('pin|' + q.name); env.remember('f|' + q.name, 0, 1); env.log('Commissioner', 'reset PIN for ' + q.name, {}); return {admin:adminState(env)}; }),
};
function handle(env, q) {
  try { const op = own(OPS, String(q && q.op)); if (!op) no('Unknown request.'); return op(env, q); }
  catch (e) { if (e instanceof Refuse) return {error:e.message}; env.oops(e); return {error:'Something went wrong on the server. Try again.'}; }
}

// ── Google Apps Script plumbing ──────────────────────────────────────────────
function gasEnv() {
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const book = SpreadsheetApp.getActiveSpreadsheet(), data = book.getSheetByName('Data'), logs = book.getSheetByName('Log');
  let rows = null, last = null;                   // key -> row number, and the data as last read
  const read = () => {
    const n = data.getLastRow(), v = n ? data.getRange(1, 1, n, 2).getValues() : [], out = {}; rows = {};
    v.forEach(([k, j], i) => { if (k) { rows[k] = i + 1; out[k] = JSON.parse(j); } });
    return last = out;
  };
  const env = {
    noLock:false, now:() => Date.now(), all:read, defaults:() => JSON.parse(JSON.stringify(DEFAULTS)), oops:e => console.error(e.stack || e),
    put(k, v) {
      if (!rows) read();
      if (!rows[k]) rows[k] = Object.keys(rows).reduce((m, x) => Math.max(m, rows[x]), 0) + 1;
      data.getRange(rows[k], 1, 1, 3).setNumberFormat('@').setValues([[k, JSON.stringify(v), new Date().toISOString()]]);
      last = null; cache.remove('state');
    },
    del(k) { if (!rows) read(); if (rows[k]) { data.deleteRow(rows[k]); rows = null; } last = null; cache.remove('state'); },
    log(who, what, v) { logs.appendRow([new Date().toISOString(), who, what, JSON.stringify(v)]); },
    recall:k => JSON.parse(cache.get(k) || 'null'), remember:(k, v, s) => cache.put(k, JSON.stringify(v), s),
    password:() => props.getProperty('COMMISH_PASSWORD') || '',
    hash:s => Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, props.getProperty('SECRET'))),
    lock(fn) { const l = LockService.getScriptLock(); if (!l.tryLock(20000)) no('The pool is busy. Try again in a moment.'); try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); } },
    games:() => ((last || read()).sched || {}).games || [],
    seeds:() => ((last || read()).sched || {}).seeds || {},
  };
  return env;
}
const reply = o => ContentService.createTextOutput(typeof o === 'string' ? o : JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
function cachedState() {
  const c = CacheService.getScriptCache(), hit = c.get('state'); if (hit) return hit;
  const s = JSON.stringify(handle(gasEnv(), {op:'state'}));
  if (!s.startsWith('{"error"')) try { c.put('state', s, 20); } catch (e) { /* too big to cache */ }
  return s;
}
function doGet() { return reply(cachedState()); }
function doPost(e) {
  let q; try { q = JSON.parse(e.postData.contents); } catch (x) { return reply({error:'Unknown request.'}); }
  return reply(q && q.op === 'state' ? cachedState() : handle(gasEnv(), q));
}
// Run once from the Apps Script editor. Safe to run again.
// The script lives inside the pool's Sheet, so that is the only file Google lets it touch.
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  const b = SpreadsheetApp.getActiveSpreadsheet();
  if (!b.getSheetByName('Data')) b.insertSheet('Data');
  if (!b.getSheetByName('Log')) b.insertSheet('Log').appendRow(['When', 'Who', 'What', 'Details']);
  console.log(p.getProperty('COMMISH_PASSWORD') ? 'Ready.' : 'Almost ready: add a script property named COMMISH_PASSWORD.');
}
