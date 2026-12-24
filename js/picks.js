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
  return `${label('100th square auction', 'Only Kenny sees bids')}<div class="cd txt"><p>One sealed bid each. The highest wins, and the earliest wins a tie. ${b ? `<strong>Your bid: ${usd(b.amount)}.</strong> Sending a new amount replaces it and resets your time.` : ''}</p><div class="form" style="margin-top:10px"><label>Your bid in dollars<input id="bid" type="number" inputmode="numeric" min="1" step="1"></label></div><p class="err" id="bid-err" role="alert"></p><div class="row"><button class="btn go" data-pk="bid">Place bid</button></div></div>`;
}
function whoHtml() {
  const names = S.pool.entrants, card = (h, b) => `${label(h)}<div class="cd txt">${b}</div>`;
  const sel = (cur, k) => `<label>Name<select data-${k}><option value="">Choose…</option>${names.map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  if (S.proxy) return card('Whose picks are these?', `<div class="form">${sel(S.proxy.name, 'proxy')}</div>`);
  if (S.mine) return `<div class="whoami"><span>Picking as <strong>${esc(S.mine.name)}</strong></span><button class="btn" data-pk="leave">Not you?</button></div>`;
  const n = S.who, isNew = n && !(S.pool.joined || []).includes(n);
  const pin = (id, l) => `<label>${l}<input id="${id}" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></label>`;
  return card(!n ? "Who's picking?" : isNew ? 'Set your PIN' : 'Enter your PIN', `<div class="form">${sel(n, 'who')}${!n ? '' : isNew ? pin('pin', 'New PIN (4 numbers)') + pin('pin2', 'Same PIN again') : pin('pin', 'Your 4-number PIN')}</div>
  ${n ? `<p class="sub" style="margin-top:8px">${isNew ? `This keeps anyone else from sending picks as ${esc(n)}. Pick something you'll remember, but not a PIN you use elsewhere.` : 'Forgot it? Ask Kenny to reset it.'}</p><p class="err" id="who-err" role="alert"></p><div class="row"><button class="btn go" data-pk="${isNew ? 'setPin' : 'enterPin'}">${isNew ? 'Set PIN' : 'Continue'}</button></div>` : ''}`);
}

// ── The picking screens: one contest at a time, then a last look before sending ──
const stepsOf = r => [['fantasy', 'Fantasy', /^Fantasy/], ['pickem', "Pick 'Em", /^Pick 'em/], ...(r === 1 ? [['bracket', 'Bracket', /bracket:/]] : []), ['send', 'Send', /$^/]];
const leftIn = (id, issues) => issues.filter(x => stepsOf(S.mk).find(s => s[0] === id)[2].test(x)).length;
function stepsHtml() {
  const is = draftIssues();
  return stepsOf(S.mk).map(([id, l]) => `<button data-step="${id}" aria-pressed="${S.step === id}" class="${id !== 'send' && !leftIn(id, is) ? 'done' : ''}">${l}</button>`).join('');
}
// Every pick has a rank from the start, so ordering is only ever dragging.
function fillRanks(d, sl) {
  const n = sl.length, used = new Set(), keys = sl.map(x => gameKey(x.g) + x.h);
  keys.forEach(k => { const v = +d.rank[k]; if (v >= 1 && v <= n && !used.has(v)) { used.add(v); d.rank[k] = v; } else delete d.rank[k]; });
  keys.filter(k => !d.rank[k]).forEach(k => { for (let v = n; v; v--) if (!used.has(v)) { used.add(v); d.rank[k] = v; break; } });
}
// One pretty version of an entry, for the last look, a locked week and Kenny's approvals.
function entryHtml(e, r) {
  const p = e.picks, n = p.pickem.length, b = e.bracket, none = '<span class="muted">Not picked</span>', t = x => x ? pill(logo(x, 'xs') + esc(x)) : none;
  return `<div class="sum"><h3>Fantasy</h3>${tiles(SLOTS.map(s => ({slot:s, team:p.fantasy[s] || '', pts:null})))}${tb(p.fantasyTotal == null ? 'Not filled in' : p.fantasyTotal + ' points')}
  <h3>Pick 'Em</h3><div class="pills">${p.pickem.map((x, i) => pill(`<b>${n - i}</b>${x ? esc(x.replace(':1H', ' 1H')) : '?'}`)).join('')}</div>${tb(p.tbTeam && p.tbPts != null ? `${esc(teamName(p.tbTeam))} by ${p.tbPts}` : 'Not filled in')}
  ${r === 1 && b ? ['NFC', 'AFC'].map(c => `<h3>${c} bracket</h3>${[['Wild Card', b[c].wc], ['Divisional', b[c].div], ['Champion', b[c].champ ? [b[c].champ] : []]].map(([l, a]) => `<div class="br"><span>${l}</span><div>${a.length ? a.map(t).join('') : none}</div></div>`).join('')}${tb(b[c].total == null ? 'Not filled in' : b[c].total + ' points')}`).join('') : ''}</div>`;
}
const STEP = {
  fantasy(d, r, sl, teams) {
    const used = t => SLOTS.filter(s => d.fantasy[s] === t), a = S.slot = S.slot || SLOTS.find(s => !d.fantasy[s]) || SLOTS[0];
    const vs = t => { const g = sl.map(x => x.g).find(g => g.away === t || g.home === t); return g.away === t ? '@ ' + g.home : 'vs ' + g.away; };
    const twin = /^(RB|WR)/.test(a) ? d.fantasy[slotGroup(a) + (a.endsWith('1') ? '2' : '1')] : null;
    const off = t => r === 3 && d.fantasy[a] !== t && (used(t).length >= 2 || twin === t);
    return label('Your roster', r === 3 ? 'Two spots from each team' : '8 different teams') + `<div class="tiles pickable">${SLOTS.map(s => `<button data-fslot="${s}" aria-pressed="${s === a}" class="${d.fantasy[s] ? 'has' : ''}"><small>${SLOT_NAMES[s]}</small>${d.fantasy[s] ? logo(d.fantasy[s]) : '<span class="logo plus">+</span>'}<b>${esc(d.fantasy[s] ? teamName(d.fantasy[s]) : 'Pick')}</b></button>`).join('')}</div>`
      + label(`Tap a team for ${SLOT_NAMES[a]}`, r === 3 && /^(RB|WR)/.test(a) ? `Not the same as your other ${slotGroup(a)}` : '') + `<div class="teams">${teams.map(t => `<button data-fteam="${t}" aria-pressed="${d.fantasy[a] === t}" class="${used(t).length ? 'used' : ''}" ${off(t) ? 'disabled' : ''}>${logo(t)}<b>${esc(teamName(t))}</b><small>${used(t).length ? used(t).map(s => SLOT_NAMES[s]).join(', ') : vs(t)}</small></button>`).join('')}</div>`
      + label('Tiebreaker') + `<div class="cd txt"><label>Total points your 8 spots will score<input type="number" inputmode="numeric" min="0" step="1" data-f="ft" value="${esc(d.ft)}"></label></div>`;
  },
  pickem(d, r, sl, teams) {
    const n = sl.length, order = [...sl].sort((x, y) => d.rank[gameKey(y.g) + y.h] - d.rank[gameKey(x.g) + x.h]);
    return label('Tap who beats the spread', 'Drag to rank') + `<div id="ranked">${order.map(({g, h}) => {
      const k = gameKey(g) + h, v = d.rank[k], b = t => `<button class="tm" data-side="${k}" data-team="${t}" aria-pressed="${d.side[k] === t}">${logo(t)}<span>${esc(teamName(t))}</span></button>`;
      return `<div class="cd gm rk-card" data-key="${k}">${b(g.away)}<div><b class="worth">${plural(v, 'pt')}</b><span>${h ? '1st half · ' : r === 3 ? 'Final · ' : ''}${esc(shortLine(lineFor(g, S.pool, !!h)))}</span><button class="grab" data-grab="${k}" aria-label="Move this game. Press the up or down arrow key."><i></i></button></div>${b(g.home)}</div>`;
    }).join('')}</div><p class="foot">Put your surest pick on top: it's worth ${n} points. Spreads can move, and only the one at kickoff counts.</p>`
      + label('Tiebreaker') + `<div class="cd txt"><div class="form"><label>Beats the final spread by the most<select data-f="tbTeam"><option value="">Choose…</option>${teams.map(t => `<option value="${t}" ${d.tbTeam === t ? 'selected' : ''}>${teamName(t)}</option>`).join('')}</select></label><label>By how many points<input type="number" inputmode="decimal" min="0" step="0.5" data-f="tbPts" value="${esc(d.tbPts)}"></label></div></div>`;
  },
  bracket(d, r, sl) {
    return `<div class="note">This is locked for the whole playoffs once week 1 starts.</div>` + ['NFC', 'AFC'].map(c => {
      const b = d.bracket[c], seed = S.seeds[c], gs = sl.map(x => x.g).filter(g => confOf(g.home) === c);
      const btn = (k, t, on, off) => `<button class="tm" data-br="${c}|${k}|${t}" aria-pressed="${on}" ${off && !on ? 'disabled' : ''}>${logo(t)}<span>${esc(teamName(t))}${t === seed ? ' #1' : ''}</span></button>`;
      const next = [...(seed && b.wc.length ? [seed] : []), ...b.wc];
      return label(`${c}: Wild Card winners`, '1 point each') + gs.map(g => `<div class="cd gm">${btn('wc', g.away, b.wc.includes(g.away))}<div><span>${esc(shortLine(lineFor(g, S.pool)))}</span></div>${btn('wc', g.home, b.wc.includes(g.home))}</div>`).join('')
        + label(`${c}: two Divisional winners`, '2 points each') + `<div class="cd opts">${next.length ? next.map(t => btn('div', t, b.div.includes(t), b.div.length >= 2)).join('') : '<p class="muted">Pick the Wild Card winners first</p>'}</div>`
        + (clash(b, seed) ? `<div class="note warn" role="status"><strong>Only one of these can win.</strong> With your Wild Card winners, the ${esc(teamName(b.div[0]))} and ${esc(teamName(b.div[1]))} would play each other in this round. You can still send it.</div>` : '')
        + label(`${c} champion`, '3 points') + `<div class="cd opts">${b.div.length ? b.div.map(t => btn('champ', t, b.champ === t)).join('') : '<p class="muted">Pick the Divisional winners first</p>'}</div>`
        + `<div class="cd txt"><label>Tiebreaker: total points in the ${c} title game<input type="number" inputmode="numeric" min="0" step="1" data-br-total="${c}" value="${esc(b.total)}"></label></div>`;
    }).join('');
  },
  send(d, r) {
    const is = draftIssues(), steps = stepsOf(r).filter(([id]) => id !== 'send' && leftIn(id, is));
    const e = cleanEntry(r, draftEntry(), draftBracket());
    return `<div id="send">${S.sendErr ? `<div class="note bad" role="alert">${esc(S.sendErr)}</div>` : ''}${is.length ? `<div class="note ${S.tried ? 'bad' : 'warn'}" ${S.tried ? 'role="alert"' : ''}><strong>${S.tried ? "Not sent. These picks aren't legal yet:" : 'Still to do:'}</strong><ul>${is.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="row">${steps.map(([id, l]) => `<button class="btn" data-step="${id}">Go to ${l}</button>`).join('')}</div></div>` : ''}</div>`
      + label(S.proxy ? 'Their picks' : 'Your picks', 'Tap a step above to change') + `<div class="cd txt">${entryHtml(e, r)}</div>`;
  },
};
function makeHtml() {
  S.mk = S.mk || (isDemo() ? 1 : liveRound());
  const r = S.mk, sl = slotsOf(r), teams = [...new Set(sl.flatMap(x => [x.g.away, x.g.home]))].sort((a, b) => teamName(a).localeCompare(teamName(b))), st = wk(r);
  const head = `<h2 class="big-h">${S.proxy ? 'Enter picks for someone' : `Week ${r} picks`}</h2>` + seg([1, 2, 3].map(x => [x, 'Week ' + x]), r, 'mk') + (S.proxy ? `<div class="note warn">These count as approved as soon as you save${st.state === 'locked' ? ', even though this week is locked' : ''}.</div>` : '');
  if (!S.pool.entrants.length) return head + '<div class="cd empty"><strong>No names yet</strong>Picks open once Kenny adds everyone.</div>';
  if (S.proxy ? !S.proxy.name : !S.mine) return head + (isDemo() && !S.proxy ? '<div class="note">Try it: choose any player and make up a PIN. The demo stays on this device.</div>' : '') + whoHtml();
  const tail = auctionHtml(), d = draft(), sent = !S.proxy && lastSent(S.mine.subs[r]);
  if (st.state === 'waiting') return head + whoHtml() + tail + `<div class="cd empty"><strong>Nothing to do yet</strong>Week ${r} picks open here once the matchups are set${r > 1 ? `, after the ${ROUNDS[r - 1].name} games` : ''}.</div>`;
  if (st.state === 'locked' && !S.proxy) return head + whoHtml() + myStatus(r) + tail + (sent ? label('What you sent') + `<div class="cd txt">${entryHtml(sent, r)}</div>` : `<div class="cd empty">Week ${r} is locked.</div>`);
  fillRanks(d, sl);
  const steps = stepsOf(r); if (!steps.some(s => s[0] === S.step)) S.step = sent && !d.dirty ? 'send' : 'fantasy';
  const canSend = S.proxy || (backendOn() && st.state === 'open'), i = steps.findIndex(s => s[0] === S.step), nx = steps[i + 1];
  return head + whoHtml() + (S.proxy ? '' : (canSend ? '' : `<div class="note warn">Kenny has closed week ${r} for now. You can fill this in, and send it once he reopens the week.</div>`) + (S.step === 'send' ? myStatus(r) : '')) + (S.step === 'send' ? tail : '')
    + `<div class="steps" id="steps">${stepsHtml()}</div>` + STEP[S.step](d, r, sl, teams)
    + `<div class="actbar">${nx ? `<button class="btn go" data-step="${nx[0]}">${nx[0] === 'send' ? 'Next: check and send' : `Next: ${nx[1]}`}</button>` : sent && !d.dirty ? '<button class="btn" data-step="fantasy">Change my picks</button>' : `<button class="btn go" data-pk="send" ${canSend ? '' : 'disabled'}>${S.proxy ? 'Save as approved' : 'Send to Kenny'}</button>`}</div>`;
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
    try { const o = await api(op, {name, pin}); signedIn(name, pin, o.mine); S.draft = S.step = null; S.tried = false; S.sendErr = ''; await reloadPool(); }
    catch (x) {
      if (/Set your PIN|already has a PIN/.test(x.message)) { await reloadPool(); }      // this page was out of date
      if ($('#who-err')) $('#who-err').textContent = x.message;
      b.disabled = false;
    }
  },
  leave() { forget(); S.tried = false; S.step = null; render(); },
  async send(b) {
    S.tried = true; S.sendErr = '';
    if (draftIssues().length) { render(); $('#send').scrollIntoView({block:'start'}); return; }
    b.disabled = true; b.textContent = 'Sending…';
    const d = draft(), body = {name:d.name, round:S.mk, picks:draftEntry(), bracket:S.mk === 1 ? draftBracket() : null};
    try {
      const o = S.proxy ? await api('enter', {...body, token:S.token}) : await api('submit', {...body, pin:S.id.pin});
      if (!o.ok) { S.sendErr = 'Not sent. ' + o.issues.join('. '); render(); return; }
      S.tried = false;
      if (S.proxy) { S.admin = o.admin; S.proxy = false; S.draft = S.mk = S.step = null; S.flash = `Saved week ${body.round} for ${d.name}.`; go('commish'); }
      else { S.mine = {name:d.name, ...o.mine}; d.dirty = false; keep(); S.step = 'send'; render(); scrollTo(0, 0); }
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
  unproxy() { leaveMake(); go('commish'); },
};
function edited(redraw) { const d = draft(); S.sendErr = ''; d.dirty = true; keep(); if (redraw) render(); else if ($('#steps')) $('#steps').innerHTML = stepsHtml(); }
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !S.pool) return;
  const D = b.dataset;
  if (D.pk) return PK[D.pk](b);
  if (D.mk) { S.mk = +D.mk; S.draft = S.step = S.slot = null; S.tried = false; S.sendErr = ''; return render(); }
  if (S.tab !== 'make') return;
  if (D.step) { S.step = D.step; S.slot = null; render(); return scrollTo(0, 0); }
  if (D.fslot) { S.slot = D.fslot; return render(); }
  if (!(D.fteam || D.side || D.br)) return;
  const d = draft();
  if (D.fteam) {
    const f = d.fantasy, t = D.fteam, a = S.slot;
    if (f[a] === t) delete f[a];
    else {
      if (S.mk < 3) SLOTS.forEach(s => { if (f[s] === t) delete f[s]; });      // one spot per team, so tapping it again moves it
      f[a] = t; const i = SLOTS.indexOf(a), open = [...SLOTS.slice(i + 1), ...SLOTS.slice(0, i)].find(s => !f[s]); if (open) S.slot = open;
    }
  } else if (D.side) d.side[D.side] = D.team;
  else {
    const [c, k, t] = D.br.split('|'), x = d.bracket[c], flip = a => a.includes(t) ? a.filter(y => y !== t) : [...a, t];
    if (k === 'wc') { const g = slotsOf(1).map(y => y.g).find(y => y.away === t || y.home === t), other = g.away === t ? g.home : g.away; x.wc = flip(x.wc.filter(y => y !== other)); }
    else if (k === 'champ') x.champ = x.champ === t ? null : t; else x.div = flip(x.div);
    x.div = x.div.filter(y => x.wc.includes(y) || y === S.seeds[c]);      // dropping a team drops it from later rounds
    if (!x.div.includes(x.champ)) x.champ = null;
  }
  edited(true);
});
// Ranking by drag. The other cards move around the one being held, because phones stop tracking a finger if its own card is moved.
let held = null;
function renumber() {
  const cards = [...document.querySelectorAll('#ranked .rk-card')], d = draft();
  cards.forEach((c, i) => { const v = cards.length - i; d.rank[c.dataset.key] = v; c.querySelector('.worth').textContent = plural(v, 'pt'); });
}
function shift(el, y) {
  const mid = x => { const b = x.getBoundingClientRect(); return b.top + b.height / 2; };
  for (let p = el.previousElementSibling; p && y < mid(p); p = el.previousElementSibling) el.after(p);
  for (let n = el.nextElementSibling; n && y > mid(n); n = el.nextElementSibling) el.before(n);
  renumber();
}
document.addEventListener('pointerdown', e => { const g = e.target.closest('.grab'); if (!g || held) return; e.preventDefault(); touch = null; held = {el:g.closest('.rk-card'), id:e.pointerId}; held.el.classList.add('held'); });
document.addEventListener('pointermove', e => {
  if (!held || e.pointerId !== held.id) return;
  if (e.clientY < 90) scrollBy(0, -12); else if (e.clientY > innerHeight - 110) scrollBy(0, 12);
  shift(held.el, e.clientY);
});
const drop = e => { if (!held || e.pointerId !== held.id) return; held.el.classList.remove('held'); held = null; edited(false); };
document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
document.addEventListener('keydown', e => {
  const g = e.target.closest('.grab'); if (!g || !/^Arrow(Up|Down)$/.test(e.key)) return;
  e.preventDefault(); const c = g.closest('.rk-card'), up = e.key === 'ArrowUp', o = up ? c.previousElementSibling : c.nextElementSibling;
  if (o) { up ? c.after(o) : c.before(o); renumber(); edited(false); g.focus(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && /^pin2?$/.test(e.target.id)) { const b = $('[data-pk=setPin],[data-pk=enterPin]'); if (b) b.click(); } });
document.addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (S.tab !== 'make' || /^(pin2?|bid)$/.test(t.id)) return;
  if ('who' in D) { S.who = t.value; render(); if ($('#pin')) $('#pin').focus(); return; }
  if ('proxy' in D) { S.proxy.name = t.value; S.draft = S.step = null; S.tried = false; return render(); }
  const d = draft();
  if (D.f) d[D.f] = t.value; else if (D.brTotal) d.bracket[D.brTotal].total = t.value; else return;
  edited(false);                                                           // no redraw, so the next tap or Tab key lands where it was aimed
});
