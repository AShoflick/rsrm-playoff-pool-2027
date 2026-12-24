// RSRM Playoff Pool: the Make Picks tab.
'use strict';
const blank = () => ({name:'', fantasy:{}, side:{}, rank:{}, bracket:{NFC:{wc:[], div:[]}, AFC:{wc:[], div:[]}}});
const dkey = () => `rsrm-draft-${isDemo() ? 'demo' : S.pool.season}-${S.mk}`;
const draft = () => S.draft || (S.draft = startDraft());
const keep = () => { if (!S.proxy) store.set(dkey(), S.draft); };
const slotsOf = r => { const gs = S.games.filter(g => g.round === r && g.away && g.home); return r === 3 ? gs.flatMap(g => [{g, h:''}, {g, h:':1H'}]) : gs.map(g => ({g, h:''})); };
const numOr = v => v === '' || v == null ? null : +v;
function draftEntry() {
  const d = draft(), sl = slotsOf(S.mk), n = sl.length, list = Array(n).fill(null);
  sl.forEach(({g, h}) => { const k = gameKey(g) + h; if (d.side[k] && d.rank[k]) list[n - d.rank[k]] = d.side[k] + h; });
  return {fantasy:d.fantasy, fantasyTotal:numOr(d.ft), pickem:list, tbTeam:d.tbTeam || null, tbPts:numOr(d.tbPts)};
}
function draftBracket() { const b = draft().bracket, o = {}; for (const c of ['NFC', 'AFC']) o[c] = {...b[c], total:numOr(b[c].total)}; return o; }
// Turns a sent entry back into a form, so it can be changed on any device.
function fromEntry(name, e) {
  const d = {...blank(), name, fantasy:{...e.picks.fantasy}, ft:e.picks.fantasyTotal, tbTeam:e.picks.tbTeam, tbPts:e.picks.tbPts}, sl = slotsOf(S.mk);
  e.picks.pickem.forEach((tok, i) => { const [t, h] = tok.split(':'), x = sl.find(y => (y.g.away === t || y.g.home === t) && y.h === (h ? ':1H' : '')); if (x) { const k = gameKey(x.g) + x.h; d.side[k] = t; d.rank[k] = sl.length - i; } });
  if (e.bracket) d.bracket = JSON.parse(JSON.stringify(e.bracket));
  return d;
}
const lastSent = s => s && (s.pending || s.returned || s.approved);
// Unsent changes on this device win. Otherwise start from what was last sent, from any device.
function startDraft() {
  if (S.proxy) { const e = lastSent(S.admin.subs[S.mk][S.proxy.name]); return e ? fromEntry(S.proxy.name, e) : {...blank(), name:S.proxy.name}; }
  const name = S.mine ? S.mine.name : '', d = store.get(dkey()), e = S.mine && lastSent(S.mine.subs[S.mk]);
  if (d && d.name === name && (d.dirty || !e)) return d;
  return e ? fromEntry(name, e) : {...blank(), name};
}
// ── Who's picking ────────────────────────────────────────────────────────────
// S.mine is the signed-in player and what they've sent. The name and PIN stay on this device.
const ID = 'rsrm-player' + (isDemo() ? '-demo' : '');
function signedIn(name, pin, mine) { S.id = {name, pin}; store.set(ID, S.id); S.mine = {name, ...mine}; S.me = name; store.set('rsrm-me', name); }
function forget() { S.id = S.mine = S.draft = null; S.who = ''; store.set(ID, null); }
async function loadMine() {
  if (S.id === undefined) S.id = store.get(ID);
  if (!S.id || !backendOn()) return;
  const id = S.id;
  try { const o = await api('mine', id); if (S.id === id) S.mine = {name:id.name, ...o.mine}; }
  catch (e) { if (S.id === id && /match|Set your PIN|from the list/.test(e.message)) forget(); }
}
// The NFL reseeds: the #1 seed plays the lowest seed left, and the other two play each other.
// If both Divisional winners would have to meet, only one can win. The rules allow it, so this only warns.
function clash(b, seed) {
  if (!seed || b.wc.length !== 3 || b.div.length !== 2 || !b.wc.every(t => seedRanks[t] > 1)) return false;
  const low = b.wc.reduce((x, t) => seedRanks[t] > seedRanks[x] ? t : x);
  return b.div.includes(seed) === b.div.includes(low);
}
function draftIssues() {
  const d = draft(), e = [];
  if (!d.name) e.push('Choose your name');
  const {picks, bracket} = cleanEntry(S.mk, draftEntry(), draftBracket());
  return [...e, ...checkEntry(S.mk, picks, bracket, S.games, S.seeds)];
}

function myStatus(r) {
  const s = S.mine.subs[r];
  if (!s) return `<div class="note">You haven't sent week ${r} picks yet.</div>`;
  if (s.note) return `<div class="note bad"><strong>Kenny sent your picks back:</strong> ${esc(s.note)}${s.approved ? ' Your earlier approved picks still count until he approves new ones.' : ' Fix them below and send again.'}</div>`;
  if (s.pending) return `<div class="note warn"><strong>Sent ${pt(s.pending.at, {weekday:'short', hour:'numeric', minute:'2-digit'})} PT. Waiting for Kenny's approval.</strong>${s.approved ? ' Your earlier approved picks still count until then.' : ''}</div>`;
  return `<div class="note"><strong>Your week ${r} picks are approved. You're done${r < 3 ? ` until week ${r + 1}` : ''}.</strong>${wk(r).state === 'locked' ? '' : ' You can still change them until the week locks.'}</div>`;
}
function auctionHtml() {
  if (!S.pool.auctionOpen || S.pool.auction || S.proxy) return '';
  const b = S.mine && S.mine.bid;
  return `<div class="card"><div class="card-h"><h2>100th square auction</h2><span class="sub">Only Kenny sees bids</span></div><div class="card-b"><p>One sealed bid each. The highest wins, and the earliest wins a tie. ${b ? `<strong>Your bid: ${usd(b.amount)}.</strong> Sending a new amount replaces it and resets your time.` : ''}</p><div class="form" style="margin-top:10px"><label>Your bid in dollars<input id="bid" type="number" inputmode="numeric" min="1" step="1"></label></div><p class="err" id="bid-err" role="alert"></p><div class="row"><button class="btn go" data-pk="bid">Place bid</button></div></div></div>`;
}
function whoHtml() {
  const names = S.pool.entrants, card = (h, b) => `<div class="card"><div class="card-h"><h2>${h}</h2></div><div class="card-b">${b}</div></div>`;
  const sel = (cur, k) => `<label>Name<select data-${k}><option value="">Choose…</option>${names.map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  if (S.proxy) return card('Whose picks are these?', `<div class="form">${sel(S.proxy.name, 'proxy')}</div>`);
  if (S.mine) return `<div class="whoami"><span>Picking as <strong>${esc(S.mine.name)}</strong></span><button class="btn" data-pk="leave">Not you?</button></div>`;
  const n = S.who, isNew = n && !(S.pool.joined || []).includes(n);
  const pin = (id, l) => `<label>${l}<input id="${id}" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></label>`;
  return card(!n ? "Who's picking?" : isNew ? 'Set your PIN' : 'Enter your PIN', `<div class="form">${sel(n, 'who')}${!n ? '' : isNew ? pin('pin', 'New PIN (4 numbers)') + pin('pin2', 'Same PIN again') : pin('pin', 'Your 4-number PIN')}</div>
  ${n ? `<p class="sub" style="margin-top:8px">${isNew ? `This keeps anyone else from sending picks as ${esc(n)}. Pick something you'll remember, but not a PIN you use elsewhere.` : 'Forgot it? Ask Kenny to reset it.'}</p><p class="err" id="who-err" role="alert"></p><div class="row"><button class="btn go" data-pk="${isNew ? 'setPin' : 'enterPin'}">${isNew ? 'Set PIN' : 'Continue'}</button></div>` : ''}`);
}

function makeHtml() {
  S.mk = S.mk || (isDemo() ? 1 : liveRound());
  const r = S.mk, sl = slotsOf(r), n = sl.length, teams = [...new Set(sl.flatMap(x => [x.g.away, x.g.home]))].sort(), st = wk(r);
  const nav = `<div class="sub-nav">${[1, 2, 3].map(x => `<button class="chip" data-mk="${x}" aria-pressed="${r === x}">Week ${x}: ${ROUNDS[x].name}</button>`).join('')}</div>`;
  const head = nav + (S.proxy ? `<div class="note warn"><strong>Entering picks for someone else.</strong> They count as approved as soon as you save${wk(r).state === 'locked' ? ', even though this week is locked' : ''}. <button class="btn" data-pk="unproxy" style="margin-left:8px">Cancel</button></div>` : '');
  if (!S.pool.entrants.length) return head + '<div class="card"><div class="empty">Picks open once Kenny adds the entrants.</div></div>';
  if (S.proxy ? !S.proxy.name : !S.mine) return head + (isDemo() && !S.proxy ? '<div class="note">Try it: choose any player and make up a PIN. The demo stays on this device.</div>' : '') + whoHtml();
  const tail = auctionHtml(), d = draft();
  if (st.state === 'waiting') return head + whoHtml() + tail + `<div class="card"><div class="empty">Nothing to do yet. Week ${r} picks open here once the matchups are set${r > 1 ? `, after the ${ROUNDS[r - 1].name} games` : ''}.</div></div>`;
  if (st.state === 'locked' && !S.proxy) return head + whoHtml() + myStatus(r) + tail + `<div class="card"><div class="empty">Week ${r} is locked. Everyone's picks are on the Fantasy, Bracket and Pick 'Em tabs.</div></div>`;
  const opts = (cur, block) => `<option value="">Choose…</option>${teams.map(t => `<option value="${t}" ${cur === t ? 'selected' : ''} ${block(t) && cur !== t ? 'disabled' : ''}>${teamName(t)}</option>`).join('')}`;
  const used = t => SLOTS.filter(s => d.fantasy[s] === t).length;
  const block = s => t => used(t) >= (r === 3 ? 2 : 1) || (r === 3 && /^(RB|WR)/.test(s) && d.fantasy[slotGroup(s) + (s.endsWith('1') ? '2' : '1')] === t);
  const issues = S.tried ? draftIssues() : [];
  const canSend = S.proxy || (backendOn() && st.state === 'open');
  const why = !backendOn() ? "Sending isn't switched on yet." : st.state === 'closed' ? `Kenny has closed week ${r} for now. You can fill this in, and send it once he reopens the week.` : `Due ${dl(r)}.`;
  return head + whoHtml() + (S.proxy ? '' : (canSend ? '' : `<div class="note warn">${why}</div>`) + myStatus(r)) + tail + `
  <div class="card"><div class="card-h"><h2>1. Fantasy roster</h2><span class="sub">${r === 3 ? 'Two spots from each team; RBs and WRs from different teams' : '8 different teams'}</span></div><div class="card-b"><div class="form">${SLOTS.map(s => `<label>${SLOT_NAMES[s]}<select data-slot="${s}">${opts(d.fantasy[s], block(s))}</select></label>`).join('')}<label>Tiebreaker: total points your roster scores<input type="number" inputmode="numeric" min="0" step="1" data-f="ft" value="${esc(d.ft)}"></label></div></div></div>
  <div class="card"><div class="card-h"><h2>2. Pick 'em against the spread</h2><span class="sub">Most confident pick gets ${n} points</span></div><div class="card-b">${sl.map(({g, h}) => {
    const k = gameKey(g) + h, l = lineFor(g, S.pool, !!h);
    const b = t => `<button class="chip" data-side="${k}" data-team="${t}" aria-pressed="${d.side[k] === t}">${esc(teamName(t))}</button>`;
    return `<div class="pick"><div class="cap">${h ? 'FIRST HALF: ' : r === 3 ? 'FINAL SCORE: ' : ''}${esc(lineTxt(l))} · ${when(g)}</div>${b(g.away)}${b(g.home)}<label>Points<select data-rank="${k}"><option value="">–</option>${Array.from({length:n}, (_, i) => n - i).map(v => `<option ${+d.rank[k] === v ? 'selected' : ''} ${Object.entries(d.rank).some(([q, w]) => q !== k && +w === v) ? 'disabled' : ''}>${v}</option>`).join('')}</select></label></div>`;
  }).join('')}<div class="form" style="margin-top:12px"><label>Tiebreaker: team that beats the spread by the most<select data-f="tbTeam">${opts(d.tbTeam, () => false)}</select></label><label>…and by how many points<input type="number" inputmode="decimal" min="0" step="0.5" data-f="tbPts" value="${esc(d.tbPts)}"></label></div>
  <p class="sub" style="margin-top:10px">Lines move. Only the closing line at kickoff counts, whatever it says here.</p></div></div>
  ${r === 1 ? ['NFC', 'AFC'].map((c, i) => {
    const b = d.bracket[c], seed = S.seeds[c], ct = teams.filter(t => confOf(t) === c);
    const rival = t => { const g = sl.map(x => x.g).find(g => g.away === t || g.home === t); return g && (g.away === t ? g.home : g.away); };
    const chips = (k, list, on, off) => `<div class="row">${list.map(t => `<button class="chip" data-br="${c}|${k}|${t}" aria-pressed="${on(t)}" ${!on(t) && off(t) ? 'disabled' : ''}>${esc(teamName(t))}${t === seed ? ' (#1)' : ''}</button>`).join('') || '<span class="muted">Fill in the step above first</span>'}</div>`;
    const next = [...(seed && b.wc.length ? [seed] : []), ...b.wc];
    return `<div class="card"><div class="card-h"><h2>${i + 3}. ${c} bracket</h2><span class="sub">Locked for the whole playoffs</span></div><div class="card-b"><h3 style="margin-top:0">Three Wild Card winners (1 point each)</h3>${chips('wc', ct, t => b.wc.includes(t), t => b.wc.includes(rival(t)))}<h3>Two Divisional winners (2 points each)</h3>${chips('div', next, t => b.div.includes(t), () => b.div.length >= 2)}${clash(b, seed) ? `<div class="note warn" role="status" style="margin:12px 0 0"><strong>Only one of these can win.</strong> With your Wild Card winners, the ${esc(teamName(b.div[0]))} and ${esc(teamName(b.div[1]))} would play each other in this round. You can still send it.</div>` : ''}<h3>${c} champion (3 points)</h3>${chips('champ', b.div, t => b.champ === t, () => false)}<label style="max-width:280px;margin-top:14px">Tiebreaker: total points in the ${c} title game<input type="number" inputmode="numeric" min="0" step="1" data-br-total="${c}" value="${esc(b.total)}"></label></div></div>`;
  }).join('') : ''}
  <div class="card" id="send"><div class="card-h"><h2>${S.proxy ? 'Save their picks' : 'Send to Kenny'}</h2></div><div class="card-b">
  ${issues.length ? `<div class="note bad" role="alert"><strong>Not sent. These picks aren't legal yet:</strong><ul style="padding-left:18px">${issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : S.tried && !S.sendErr ? '<div class="note">All fixed. These picks are legal.</div>' : ''}
  ${S.sendErr ? `<div class="note bad" role="alert">${esc(S.sendErr)}</div>` : ''}
  <div class="row" style="margin-top:0"><button class="btn go" data-pk="send" ${canSend ? '' : 'disabled'}>${S.proxy ? 'Save as approved' : 'Send my picks'}</button><span class="sub">${canSend ? 'Picks are checked against every rule first.' : esc(why)}</span></div></div></div>`;
}

const PK = {
  async setPin(b) {
    const p = $('#pin').value, err = m => { $('#who-err').textContent = m; };
    if (!/^\d{4}$/.test(p)) return err('Your PIN needs to be 4 numbers.');
    if (p !== $('#pin2').value) return err("Those two PINs don't match. Type the same one twice.");
    return PK.enter(b, 'setPin', p);
  },
  async enterPin(b) { const p = $('#pin').value; if (!/^\d{4}$/.test(p)) { $('#who-err').textContent = 'Your PIN is 4 numbers.'; return; } return PK.enter(b, 'mine', p); },
  async enter(b, op, pin) {
    const name = S.who; b.disabled = true;
    try { const o = await api(op, {name, pin}); signedIn(name, pin, o.mine); S.draft = null; S.tried = false; S.sendErr = ''; await reloadPool(); }
    catch (x) {
      if (/Set your PIN|already has a PIN/.test(x.message)) { await reloadPool(); }      // this page was out of date
      if ($('#who-err')) $('#who-err').textContent = x.message;
      b.disabled = false;
    }
  },
  leave() { forget(); S.tried = false; render(); },
  async send(b) {
    S.tried = true; S.sendErr = '';
    if (draftIssues().length) { render(); $('#send').scrollIntoView({block:'center'}); return; }
    b.disabled = true; b.textContent = 'Sending…';
    const d = draft(), body = {name:d.name, round:S.mk, picks:draftEntry(), bracket:S.mk === 1 ? draftBracket() : null};
    try {
      const o = S.proxy ? await api('enter', {...body, token:S.token}) : await api('submit', {...body, pin:S.id.pin});
      if (!o.ok) { S.sendErr = 'Not sent. ' + o.issues.join('. '); render(); return; }
      S.tried = false;
      if (S.proxy) { S.admin = o.admin; S.proxy = false; S.draft = S.mk = null; S.flash = `Saved week ${body.round} for ${d.name}.`; go('commish'); }
      else { S.mine = {name:d.name, ...o.mine}; d.dirty = false; keep(); render(); scrollTo(0, 0); }
      await reloadPool();
    } catch (x) { S.sendErr = x.message; render(); $('#send').scrollIntoView({block:'center'}); }
  },
  async bid(b) {
    const err = m => { $('#bid-err').textContent = m; }, a = +$('#bid').value;
    if (!Number.isInteger(a) || a < 1) return err('Enter a whole number of dollars.');
    b.disabled = true;
    try { const o = await api('bid', {...S.id, amount:a}); S.mine = {name:S.id.name, ...o.mine}; render(); }
    catch (x) { err(x.message); b.disabled = false; }
  },
  unproxy() { S.proxy = false; S.draft = S.mk = null; S.tried = false; go('commish'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !S.pool) return;
  const D = b.dataset;
  if (D.pk) return PK[D.pk](b);
  if (D.mk) { S.mk = +D.mk; S.draft = null; S.tried = false; S.sendErr = ''; return render(); }
  if (S.tab !== 'make' || !(D.side || D.br)) return;
  const d = draft();
  if (D.side) d.side[D.side] = D.team;
  else {
    const [c, k, t] = D.br.split('|'), x = d.bracket[c], flip = a => a.includes(t) ? a.filter(y => y !== t) : [...a, t];
    if (k === 'champ') x.champ = x.champ === t ? null : t; else x[k] = flip(x[k]);
    x.div = x.div.filter(y => x.wc.includes(y) || y === S.seeds[c]);      // dropping a team drops it from later rounds
    if (!x.div.includes(x.champ)) x.champ = null;
  }
  S.sendErr = ''; d.dirty = true; keep(); render();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && /^pin2?$/.test(e.target.id)) { const b = $('[data-pk=setPin],[data-pk=enterPin]'); if (b) b.click(); } });
document.addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (S.tab !== 'make' || /^(pin2?|bid)$/.test(t.id)) return;
  if ('who' in D) { S.who = t.value; render(); if ($('#pin')) $('#pin').focus(); return; }
  if ('proxy' in D) { S.proxy.name = t.value; S.draft = null; S.tried = false; return render(); }
  const d = draft();
  if (D.f) d[D.f] = t.value; else if (D.slot) d.fantasy[D.slot] = t.value; else if (D.rank) d.rank[D.rank] = t.value; else if (D.brTotal) d.bracket[D.brTotal].total = t.value; else return;
  S.sendErr = ''; d.dirty = true; keep();
  const next = document.activeElement && document.activeElement !== t ? document.activeElement : null;
  const sel = next && ['f', 'slot', 'rank', 'brTotal'].filter(k => next.dataset[k]).map(k => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${next.dataset[k]}"]`)[0];
  render(); if (sel && $(sel)) $(sel).focus();                             // keep keyboard users where they were heading
});
