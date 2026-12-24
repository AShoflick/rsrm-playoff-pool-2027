// RSRM Playoff Pool: the Make Picks tab.
'use strict';
const blank = () => ({name:'', fantasy:{}, side:{}, rank:{}, bracket:{NFC:{wc:[], div:[]}, AFC:{wc:[], div:[]}}});
const dkey = () => `rsrm-draft-${isDemo() ? 'demo' : S.pool.season}-${S.mk}`;
const draft = () => S.draft || (S.draft = S.proxy ? blank() : store.get(dkey()) || {...blank(), name:S.me});
const keep = () => { if (!S.proxy) store.set(dkey(), S.draft); };
const slotsOf = r => { const gs = S.games.filter(g => g.round === r && g.away && g.home); return r === 3 ? gs.flatMap(g => [{g, h:''}, {g, h:':1H'}]) : gs.map(g => ({g, h:''})); };
const numOr = v => v === '' || v == null ? null : +v;
function draftEntry() {
  const d = draft(), sl = slotsOf(S.mk), n = sl.length, list = Array(n).fill(null);
  sl.forEach(({g, h}) => { const k = gameKey(g) + h; if (d.side[k] && d.rank[k]) list[n - d.rank[k]] = d.side[k] + h; });
  return {fantasy:d.fantasy, fantasyTotal:numOr(d.ft), pickem:list, tbTeam:d.tbTeam || null, tbPts:numOr(d.tbPts)};
}
function draftBracket() { const b = draft().bracket, o = {}; for (const c of ['NFC', 'AFC']) o[c] = {...b[c], total:numOr(b[c].total)}; return o; }
// Puts a sent entry back into the form, so it can be changed on any device.
function fillDraft(name, e) {
  const d = {...blank(), name, fantasy:{...e.picks.fantasy}, ft:e.picks.fantasyTotal, tbTeam:e.picks.tbTeam, tbPts:e.picks.tbPts}, sl = slotsOf(S.mk);
  e.picks.pickem.forEach((tok, i) => { const [t, h] = tok.split(':'), x = sl.find(y => (y.g.away === t || y.g.home === t) && y.h === (h ? ':1H' : '')); if (x) { const k = gameKey(x.g) + x.h; d.side[k] = t; d.rank[k] = sl.length - i; } });
  if (e.bracket) d.bracket = JSON.parse(JSON.stringify(e.bracket));
  S.draft = d; keep();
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
  if (!S.proxy && !/^\d{4}$/.test(S.pin || '')) e.push('Enter your 4-number PIN');
  const {picks, bracket} = cleanEntry(S.mk, draftEntry(), draftBracket());
  return [...e, ...checkEntry(S.mk, picks, bracket, S.games, S.seeds)];
}
const pinKey = () => 'rsrm-pin' + (isDemo() ? '-demo' : '');

function myStatus(r) {
  if (!S.mine || S.mine.name !== draft().name) return '';
  const s = S.mine.subs[r];
  if (!s) return `<div class="note">You haven't sent week ${r} picks yet.</div>`;
  if (s.note) return `<div class="note bad"><strong>Kenny sent your picks back:</strong> ${esc(s.note)}${s.approved ? ' Your earlier approved picks still count until he approves new ones.' : ' Fix them below and send again.'}</div>`;
  if (s.pending) return `<div class="note warn"><strong>Sent ${pt(s.pending.at, {weekday:'short', hour:'numeric', minute:'2-digit'})} PT. Waiting for Kenny's approval.</strong>${s.approved ? ' Your earlier approved picks still count until then.' : ''}</div>`;
  return '<div class="note"><strong>Your picks are approved. You\'re all set.</strong> You can still change them until the week locks.</div>';
}
function auctionHtml() {
  if (!S.pool.auctionOpen || S.pool.auction || S.proxy) return '';
  const b = S.mine && S.mine.bid;
  return `<div class="card"><div class="card-h"><h2>100th square auction</h2><span class="sub">Only Kenny sees bids</span></div><div class="card-b"><p>One sealed bid each. The highest wins, and the earliest wins a tie. ${b ? `<strong>Your bid: ${usd(b.amount)}.</strong> Sending a new amount replaces it and resets your time.` : ''}</p><div class="form" style="margin-top:10px"><label>Your bid in dollars<input id="bid" type="number" inputmode="numeric" min="1" step="1"></label></div><p class="err" id="bid-err" role="alert"></p><div class="row"><button class="btn go" data-pk="bid">Place bid</button></div></div></div>`;
}
const whoHtml = () => {
  const d = draft(), names = S.pool.entrants;
  return `<div class="card"><div class="card-h"><h2>Who's picking?</h2></div><div class="card-b"><div class="form"><label>Name<select data-f="name"><option value="">Choose…</option>${names.map(x => `<option ${x === d.name ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
  ${S.proxy ? '' : `<label>4-number PIN<input id="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(S.pin || '')}"></label>`}</div>
  ${S.proxy ? '' : `<p class="sub" style="margin-top:8px">First time? Make up a PIN. It keeps anyone else from sending picks as you.</p><p class="err" id="who-err" role="alert"></p><div class="row"><button class="btn" data-pk="mine">Check my picks</button></div>`}</div></div>`;
};

function makeHtml() {
  S.mk = S.mk || (isDemo() ? 1 : liveRound());
  if (S.pin === undefined) S.pin = store.get(pinKey()) || '';
  const r = S.mk, d = draft(), sl = slotsOf(r), n = sl.length, teams = [...new Set(sl.flatMap(x => [x.g.away, x.g.home]))].sort(), st = wk(r);
  const nav = `<div class="sub-nav">${[1, 2, 3].map(x => `<button class="chip" data-mk="${x}" aria-pressed="${r === x}">Week ${x}: ${ROUNDS[x].name}</button>`).join('')}</div>`;
  const head = nav + (S.proxy ? `<div class="note warn"><strong>Entering picks for someone else.</strong> They count as approved as soon as you save. <button class="btn" data-pk="unproxy" style="margin-left:8px">Stop</button></div>` : '');
  if (!S.pool.entrants.length) return head + '<div class="card"><div class="empty">Picks open once Kenny adds the entrants.</div></div>';
  const tail = auctionHtml();
  if (st.state === 'waiting') return head + (tail ? whoHtml() : '') + tail + `<div class="card"><div class="empty">Week ${r} matchups aren't set yet. The form appears here as soon as they are.</div></div>`;
  if (st.state === 'locked' && !S.proxy) return head + whoHtml() + myStatus(r) + tail + `<div class="card"><div class="empty">Week ${r} is locked. Everyone's picks are on the Fantasy, Bracket and Pick 'Em tabs.</div></div>`;
  const opts = (cur, block) => `<option value="">Choose…</option>${teams.map(t => `<option value="${t}" ${cur === t ? 'selected' : ''} ${block(t) && cur !== t ? 'disabled' : ''}>${teamName(t)}</option>`).join('')}`;
  const used = t => SLOTS.filter(s => d.fantasy[s] === t).length;
  const block = s => t => used(t) >= (r === 3 ? 2 : 1) || (r === 3 && /^(RB|WR)/.test(s) && d.fantasy[slotGroup(s) + (s.endsWith('1') ? '2' : '1')] === t);
  const issues = S.tried ? draftIssues() : [];
  const canSend = S.proxy || (backendOn() && st.state === 'open');
  const why = !backendOn() ? "Sending isn't switched on yet." : st.state === 'closed' ? `Kenny hasn't opened week ${r} yet. Fill this in now if you like; it stays on this device until you can send it.` : `Open until ${pt(st.lockAt || deadline(r), {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'})} PT.`;
  return head + (S.proxy ? '' : `<div class="note ${canSend ? '' : 'warn'}">${isDemo() ? 'Try it: choose a player and any PIN. The demo stays on this device.' : why}</div>`) + whoHtml() + myStatus(r) + tail + `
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
  <div class="row" style="margin-top:0"><button class="btn go" data-pk="send" ${canSend ? '' : 'disabled'}>${S.proxy ? 'Save as approved' : 'Send my picks'}</button><span class="sub">${canSend ? 'Picks are checked against every rule before they go.' : esc(why)}</span></div></div></div>`;
}

const PK = {
  async mine() {
    const d = draft(), err = m => { const e = $('#who-err'); if (e) e.textContent = m; };
    if (!d.name || !/^\d{4}$/.test(S.pin)) return err('Choose your name and enter your 4-number PIN.');
    try {
      const o = await api('mine', {name:d.name, pin:S.pin}); S.mine = {name:d.name, ...o.mine}; if (o.known) store.set(pinKey(), S.pin);
      const s = o.mine.subs[S.mk], e = s && (s.pending || s.returned || s.approved);
      if (e && slotsOf(S.mk).length) fillDraft(d.name, e);
      render();
    } catch (x) { err(x.message); }
  },
  async send(b) {
    S.tried = true; S.sendErr = '';
    if (draftIssues().length) { render(); $('#send').scrollIntoView({block:'center'}); return; }
    b.disabled = true; b.textContent = 'Sending…';
    const d = draft(), body = {name:d.name, round:S.mk, picks:draftEntry(), bracket:S.mk === 1 ? draftBracket() : null};
    try {
      const o = S.proxy ? await api('enter', {...body, token:S.token}) : await api('submit', {...body, pin:S.pin});
      if (!o.ok) { S.sendErr = 'Not sent. ' + o.issues.join('. '); render(); return; }
      S.tried = false;
      if (S.proxy) { S.admin = o.admin; S.proxy = false; S.draft = null; S.flash = `Saved week ${S.mk} for ${d.name}.`; go('commish'); }
      else { S.mine = {name:d.name, ...o.mine}; store.set(pinKey(), S.pin); render(); scrollTo(0, 0); }
      await reloadPool();
    } catch (x) { S.sendErr = x.message; render(); $('#send').scrollIntoView({block:'center'}); }
  },
  async bid(b) {
    const err = m => { $('#bid-err').textContent = m; }, d = draft(), a = +$('#bid').value;
    if (!d.name || !/^\d{4}$/.test(S.pin)) return err('Choose your name and enter your PIN above first.');
    if (!Number.isInteger(a) || a < 1) return err('Enter a whole number of dollars.');
    b.disabled = true;
    try { const o = await api('bid', {name:d.name, pin:S.pin, amount:a}); S.mine = {name:d.name, ...o.mine}; store.set(pinKey(), S.pin); render(); }
    catch (x) { err(x.message); b.disabled = false; }
  },
  unproxy() { S.proxy = false; S.draft = null; go('commish'); },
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
  S.sendErr = ''; keep(); render();
});
document.addEventListener('input', e => { if (e.target.id === 'pin') { S.pin = e.target.value; S.mine = null; } });
document.addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (S.tab !== 'make' || t.id === 'pin' || t.id === 'bid') return;
  const d = draft();
  if (D.f) d[D.f] = t.value; else if (D.slot) d.fantasy[D.slot] = t.value; else if (D.rank) d.rank[D.rank] = t.value; else if (D.brTotal) d.bracket[D.brTotal].total = t.value; else return;
  if (D.f === 'name' && !S.proxy) { S.me = t.value; store.set('rsrm-me', S.me); }
  S.sendErr = ''; keep();
  const next = document.activeElement && document.activeElement !== t ? document.activeElement : null;
  const sel = next && ['f', 'slot', 'rank', 'brTotal'].filter(k => next.dataset[k]).map(k => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${next.dataset[k]}"]`)[0];
  render(); if (sel && $(sel)) $(sel).focus();                             // keep keyboard users where they were heading
});
