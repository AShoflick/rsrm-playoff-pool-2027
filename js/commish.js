// RSRM Playoff Pool: Kenny's tab. The password is checked by the backend, never here.
'use strict';
const TK = 'rsrm-commish-token' + (isDemo() ? '-demo' : '');
S.sec = 'approve';
function signOut(m) { S.token = null; S.admin = null; store.set(TK, null); if (S.tab === 'commish') S.tab = 'board'; render(); if (m) openGate(m); }
function openGate(m) { $('#gate-err').textContent = m || ''; $('#pw').value = ''; $('#gate').showModal(); $('#pw').focus(); }
$('#pencil').onclick = () => { if (S.token) return go('commish'); openGate(isDemo() ? 'Demo password: demo' : ''); };
$('#gate-no').onclick = () => $('#gate').close();
$('#pw-show').onchange = e => { $('#pw').type = e.target.checked ? 'text' : 'password'; };
$('#gate-form').onsubmit = async e => {
  e.preventDefault(); const b = $('#gate-ok'); b.disabled = true; $('#gate-err').textContent = '';
  try {
    if (!backendOn()) throw new Error("Sign-in isn't switched on yet.");
    const o = await api('login', {password:$('#pw').value}); S.token = o.token; S.admin = o.admin; store.set(TK, S.token); await sync(); $('#gate').close(); go('commish');
  } catch (x) { $('#gate-err').textContent = x.message; }
  b.disabled = false; $('#pw').value = '';
};
// The backend can't reach ESPN itself, so whoever is signed in here passes it the matchups, kickoffs and #1 seeds.
// Only the schedule parts of S.admin change: cfg must stay what the screen is showing (see save).
async function sync() {
  await pull();
  if (isDemo() || !backendOn() || !S.token || S.error || !S.games.length) return;
  try {
    if (!S.admin) S.admin = (await api('admin', {token:S.token})).admin;
    const games = S.games.map(g => ({round:g.round, away:g.away, home:g.home, kickoff:g.kickoff})), seeds = {NFC:S.seeds.NFC, AFC:S.seeds.AFC};
    if (JSON.stringify({games, seeds}) === JSON.stringify(S.admin.sched)) return;
    const a = (await api('schedule', {token:S.token, games, seeds})).admin;
    S.admin.sched = a.sched; S.admin.weeks = a.weeks; await loadPool();
  } catch (e) { console.warn('Schedule not updated:', e.message); }
}
// Picks up entries, bids and PINs that arrived since the last look. Settings stay as shown, for the same reason.
async function pull() {
  if (!S.token || !S.admin) return;
  const token = S.token;
  try {
    const a = (await api('admin', {token})).admin; if (S.token !== token || !S.admin) return;
    const was = JSON.stringify([S.admin.subs, S.admin.weeks]); for (const k of ['subs', 'bids', 'pins', 'weeks', 'sched']) S.admin[k] = a[k];
    if (S.tab === 'commish' && S.sec === 'approve' && was !== JSON.stringify([a.subs, a.weeks])) render();
  } catch (e) { if (/sign in again/i.test(e.message)) signOut(S.tab === 'commish' ? e.message : ''); }
}
async function act(op, data, done) {
  try { const o = await api(op, {...data, token:S.token}); S.admin = o.admin; S.flash = done || ''; S.oops = ''; await reloadPool(); }
  catch (x) {
    if (/sign in again/i.test(x.message)) return signOut(x.message);
    S.flash = ''; S.oops = x.message;
    if (/just changed/.test(x.message)) S.admin = (await api('admin', {token:S.token})).admin;
    render();
  }
  scrollTo(0, 0);
}
// base is what this screen was showing, so the backend can tell if another commissioner got there first.
const save = (patch, done) => act('save', {patch, base:Object.fromEntries(Object.keys(patch).map(k => [k, S.admin.cfg[k]]))}, done);

function rnd(n) { const a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function entryHtml(e, r) {
  const p = e.picks, n = p.pickem.length;
  return `<div class="kv"><b>Fantasy:</b> ${SLOTS.map(s => `${SLOT_NAMES[s]} ${esc(p.fantasy[s])}`).join(', ')}. Total ${p.fantasyTotal}</div><div class="kv"><b>Pick 'em:</b> ${p.pickem.map((t, i) => `${n - i}: ${esc(t.replace(':1H', ' 1H'))}`).join(', ')}. Best vs spread: ${esc(p.tbTeam)} by ${p.tbPts}</div>`
  + (r === 1 && e.bracket ? ['NFC', 'AFC'].map(c => { const b = e.bracket[c]; return `<div class="kv"><b>${c}:</b> ${b.wc.join(', ')} → ${b.div.join(', ')} → ${b.champ}. Total ${b.total}</div>`; }).join('') : '');
}
const queue = () => [1, 2, 3].flatMap(r => Object.entries(S.admin.subs[r]).filter(([, s]) => s.pending).map(([name, s]) => ({r, name, s}))).sort((a, b) => a.s.pending.at - b.s.pending.at);
const isoPT = d => new Date(+new Date(d) - 8 * 36e5).toISOString().slice(0, 16);       // January and February are always UTC-8

// What Kenny should do next, worked out from where the pool is.
function todos() {
  const A = S.admin, c = A.cfg, out = [], add = (t, b, sec, r) => out.push({t, b, sec, r}), list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
  const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, has = (r, n) => { const x = A.subs[r][n]; return x && (x.approved || x.pending); };
  if (!c.entrants.length) add("Add everyone's names", 'Add names', 'people');
  const off = [1, 2, 3].filter(r => { const ks = S.games.filter(g => g.round === r).map(g => +new Date(g.kickoff)), due = +new Date(c.deadlines[r]); return ks.length && A.weeks[r].state !== 'locked' && Math.min(...ks) - due > 4 * 864e5; });
  if (off.length && !isDemo()) add(`The week ${list(off)} due date${off.length > 1 ? 's are' : ' is'} too early for the NFL schedule`, 'Fix dates', 'weeks');
  const q = queue().length; if (q) add(`${s(q, 'entry').replace('entrys', 'entries')} to approve`, 'Review', 'approve');
  for (const r of [1, 2, 3]) if (A.weeks[r].state === 'open' && c.entrants.length) {
    if (c.entrants.includes(c.commish) && !has(r, c.commish)) add(`Send your own week ${r} picks before looking at anyone else's`, 'Make picks', 'make', r);
    const w = c.entrants.filter(n => n !== c.commish && !has(r, n)).length; if (w) add(`Week ${r} is open. Make sure the group knows: ${s(w, 'person').replace('persons', 'people')} still to send`, "See who's missing", 'approve');
  }
  const G = S.games.filter(g => g.round < 4 && g.away && g.home), begun = g => Date.now() >= +new Date(g.kickoff);
  const half = G.filter(g => g.round === 3 && begun(g) && !lineFor(g, c, true)).length, full = G.filter(g => begun(g) && !lineFor(g, c)).length;
  if (half) add(`Enter ${s(half, 'first-half spread')}`, 'Enter', 'lines');
  if (full) add(`ESPN is missing ${s(full, 'spread')}`, 'Enter', 'lines');
  const u = S.games.flatMap(g => g.unknown || []).length; if (u) add(`Tell the site what position ${s(u, 'scorer')} played`, 'Fix', 'lines');
  if (S.scored.comps.every(x => x.state === 'final')) {
    if (!c.auction) add(c.auctionOpen ? 'Close bidding when time is up' : Object.keys(A.bids).length ? 'Award the 100th square' : 'Open bidding for the 100th square', 'Go', 'finale');
    else if (!c.grid) add('Draw the Super Bowl grid', 'Go', 'finale');
  }
  return out;
}
function todoHtml() {
  const t = todos();
  return `<div class="card"><div class="card-h"><h2>Your to-do list</h2></div><div class="card-b">${t.length ? `<ul class="todo-list">${t.map(x => `<li><span>${esc(x.t)}</span><button class="btn" ${x.sec === 'make' ? `data-tab="make" data-mk="${x.r}"` : `data-sec="${x.sec}"`}>${x.b}</button></li>`).join('')}</ul>` : "<p>Nothing to do right now.</p>"}</div></div>`;
}

const who = x => `data-n="${esc(x.name)}" data-r="${x.r}" data-at="${x.s.pending.at}"`;
const SEC = {
  approve() {
    const q = queue(), A = S.admin;
    const openNow = [1, 2, 3].filter(r => A.weeks[r].state === 'open');
    return `<div class="card"><div class="card-h"><h2>Waiting for approval</h2>${q.length > 1 ? '<button class="btn go" data-cm="all">Approve all</button>' : ''}</div><div class="card-b">${q.length ? q.map(x => `<div class="entry"><strong>${esc(x.name)}</strong> <span class="sub">week ${x.r}, sent ${pt(x.s.pending.at, {weekday:'short', hour:'numeric', minute:'2-digit'})} PT${x.s.approved ? ', replaces approved picks' : ''}. Passed every rule check.</span><details><summary>See the picks</summary>${entryHtml(x.s.pending, x.r)}</details><div class="row"><button class="btn go" data-cm="ok" ${who(x)}>Approve</button><button class="btn" data-cm="back" ${who(x)}>Send back</button></div></div>`).join('') : '<p class="muted">Nothing waiting.</p>'}</div></div>
    ${[1, 2, 3].map(r => { const a = A.cfg.entrants.filter(n => (A.subs[r][n] || {}).approved), w = A.cfg.entrants.filter(n => !a.includes(n) && !(A.subs[r][n] || {}).pending); return a.length || openNow.includes(r) ? `<div class="card"><div class="card-h"><h2>Week ${r}</h2><span class="sub">${a.length} of ${A.cfg.entrants.length} approved</span></div><div class="card-b"><p>${w.length ? `<strong>Still missing: ${w.length}</strong>` : 'Nobody is missing.'}</p>${w.map(n => `<div class="missing"><span>${esc(n)}</span><button class="btn" data-cm="proxy" data-n="${esc(n)}" data-r="${r}">Enter their picks</button></div>`).join('')}</div></div>` : ''; }).join('')}`;
  },
  weeks() {
    const c = S.admin.cfg, txt = {waiting:'Opens by itself once the matchups are set', closed:'Closed by you', open:'Open now', locked:'Locked'};
    return `<div class="card"><div class="card-h"><h2>Weeks</h2></div><div class="card-b"><p>Weeks open and lock by themselves. After each round, open this site once so it picks up the new matchups, then let the group know.</p>${[1, 2, 3].map(r => { const w = S.admin.weeks[r]; return `<div class="entry"><strong>Week ${r}: ${ROUNDS[r].name}</strong> <span class="sub">${w.state === 'waiting' && (c.closed || {})[r] ? 'Will stay closed until you reopen it' : txt[w.state]}${w.lockAt && w.state !== 'locked' ? `, locks ${pt(w.lockAt, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'})} PT` : ''}</span><div class="row"><button class="btn ${(c.closed || {})[r] ? 'go' : ''}" data-cm="toggle" data-r="${r}" ${w.state === 'locked' ? 'disabled' : ''}>${(c.closed || {})[r] ? 'Reopen week' : 'Close week'} ${r}</button></div></div>`; }).join('')}</div></div>
    <div class="card"><div class="card-h"><h2>Dates</h2><span class="sub">Pacific time</span></div><div class="card-b"><div class="form">${[1, 2, 3].map(r => `<label>Week ${r} picks due<input type="datetime-local" id="due${r}" value="${isoPT(c.deadlines[r])}"></label>`).join('')}<label>Buy-in due<input id="d-buyin" value="${esc(c.dates.buyin)}"></label><label>Auction<input id="d-auction" value="${esc(c.dates.auction)}"></label></div><p class="sub" style="margin-top:10px">A week locks at its due date or first kickoff, whichever is first. If the due date comes more than four days before kickoff, only kickoff counts.</p><div class="row"><button class="btn go" data-cm="dates">Save dates</button></div></div></div>`;
  },
  people() {
    const c = S.admin.cfg;
    return `<div class="card"><div class="card-h"><h2>Entrants</h2><span class="sub">${c.entrants.length} of 27</span></div><div class="card-b"><label>One name per line<textarea id="ents">${esc(c.entrants.join('\n'))}</textarea></label><div class="row"><button class="btn go" data-cm="ents">Save names</button></div></div></div>
    ${c.entrants.length ? `<div class="card"><div class="card-h"><h2>Buy-ins and PINs</h2><span class="sub">${(c.paid || []).length} paid. Only you see this.</span></div><div class="wrap"><table><tbody>${c.entrants.map(n => `<tr><td class="name">${esc(n)}</td><td><label class="check" style="margin:0"><input type="checkbox" data-paid="${esc(n)}" ${(c.paid || []).includes(n) ? 'checked' : ''}> Paid $100</label></td><td>${S.admin.pins.includes(n) ? `<button class="btn" data-cm="pin" data-n="${esc(n)}">Reset PIN</button>` : '<span class="muted">No PIN yet</span>'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  },
  lines() {
    const L = S.admin.cfg.lines || {}, rounds = [1, 2, 3].filter(r => S.games.some(g => g.round === r && g.away && g.home));
    const row = (g, half) => { const k = gameKey(g), l = (L[k] || {})[half ? 'half' : 'full'] || {}, id = `${k}|${half ? 'half' : 'full'}`; return `<div class="pick"><div class="cap">${esc(teamName(g.away))} at ${esc(teamName(g.home))}${half ? ', first half' : g.round === 3 ? ', final score' : ''}${!half && g.espnLine ? `. ESPN has ${g.espnLine.pts ? `${g.espnLine.fav} -${g.espnLine.pts}` : 'even'}` : ''}</div><label>Favorite<select data-fav="${id}"><option value="">–</option>${[g.away, g.home].map(t => `<option value="${t}" ${l.fav === t ? 'selected' : ''}>${teamName(t)}</option>`).join('')}</select></label><label>By (0 if even)<input type="number" inputmode="decimal" step="0.5" min="0" data-pts="${id}" value="${l.pts == null ? '' : l.pts}"></label><span></span></div>`; };
    const unknown = S.games.flatMap(g => (g.unknown || []).map(n => [n, gameKey(g)]));
    return `<div class="card"><div class="card-h"><h2>Spreads</h2><span class="sub">Automatic from ESPN</span></div><div class="card-b"><p>Leave full-game spreads blank to use ESPN's closing line. Anything you enter here replaces it. ESPN doesn't have first-half spreads, so week 3's two need entering at kickoff.</p>${rounds.length ? rounds.map(r => `<h3>Week ${r}: ${ROUNDS[r].name}</h3>${S.games.filter(g => g.round === r && g.away && g.home).map(g => row(g) + (r === 3 ? row(g, true) : '')).join('')}`).join('') + '<div class="row"><button class="btn go" data-cm="lines">Save spreads</button></div>' : '<p class="muted">Matchups aren\'t set yet.</p>'}</div></div>
    ${unknown.length ? `<div class="card"><div class="card-h"><h2>Missing positions</h2></div><div class="card-b"><p>ESPN didn't list a position for these scorers.</p><div class="form">${unknown.map(([n, g]) => `<label>${esc(n)} (${g})<select data-pos="${esc(n)}"><option value="">Choose…</option>${['QB', 'RB', 'WR', 'TE', 'OL'].map(x => `<option>${x}</option>`).join('')}</select></label>`).join('')}</div></div></div>` : ''}`;
  },
  finale() {
    const c = S.admin.cfg, bids = Object.entries(S.admin.bids).sort((a, b) => b[1].amount - a[1].amount || a[1].at - b[1].at), t = gridTokens(c, S.scored), done = S.scored.comps.every(x => x.state === 'final');
    return `<div class="card"><div class="card-h"><h2>100th square auction</h2><span class="sub">${c.auction ? 'Awarded' : c.auctionOpen ? 'Open now' : 'Closed'}</span></div><div class="card-b">${c.auction ? `<p><strong>${esc(c.auction.winner)}</strong> won at ${usd(c.auction.amount)}.</p>` : ''}${bids.length ? `<div class="wrap"><table><tbody>${bids.map(([n, b]) => `<tr><td class="name">${esc(n)}</td><td class="big">${usd(b.amount)}</td><td class="muted">${pt(b.at, {weekday:'short', hour:'numeric', minute:'2-digit', second:'2-digit'})} PT</td><td><button class="btn" data-cm="award" data-n="${esc(n)}" data-a="${b.amount}" ${c.auctionOpen ? 'disabled' : ''}>Award</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No bids yet.</p>'}<div class="row"><button class="btn go" data-cm="auction">${c.auctionOpen ? 'Close bidding' : 'Open bidding'}</button>${c.auction ? '<button class="btn" data-cm="unaward">Undo award</button>' : ''}</div></div></div>
    <div class="card"><div class="card-h"><h2>Super Bowl grid</h2><span class="sub">${c.grid ? 'Drawn' : 'Not drawn'}</span></div><div class="card-b"><p>${t.length} of 100 squares are spoken for.${done ? '' : ' Some contests aren\'t final yet.'}${c.auction ? '' : ' The auction isn\'t settled yet.'}</p><p class="muted">The draw puts every square in a random spot, then draws the numbers 0 to 9 for each side. Everyone sees it right away.</p><div class="row"><button class="btn go" data-cm="draw" ${t.length === 100 && done && c.auction ? '' : 'disabled'}>${c.grid ? 'Redraw everything' : 'Draw the grid'}</button></div></div></div>`;
  },
};
const SECS = [['approve', 'Approvals'], ['weeks', 'Weeks and dates'], ['people', 'People'], ['lines', 'Spreads'], ['finale', 'Auction and grid']];
function commishHtml() {
  if (!S.token) return '<div class="card"><div class="empty">Press the pencil at the top to sign in.</div></div>';
  if (!S.admin) { api('admin', {token:S.token}).then(async o => { S.admin = o.admin; await sync(); render(); }, e => /sign in again/i.test(e.message) ? signOut(e.message) : (S.oops = e.message, $('#view').innerHTML = `<div class="note bad">${esc(e.message)}</div>`)); return '<div class="empty">Loading…</div>'; }
  const n = queue().length;
  return `<div class="sub-nav">${SECS.map(([k, l]) => `<button class="chip" data-sec="${k}" aria-pressed="${S.sec === k}">${l}${k === 'approve' && n ? `<span class="count">${n}</span>` : ''}</button>`).join('')}<button class="chip" data-cm="proxy">Enter picks for someone</button><button class="chip" data-cm="refresh">Refresh</button><button class="chip" data-cm="out">Sign out</button></div>
  ${S.flash ? `<div class="note" role="status">${esc(S.flash)}</div>` : ''}${S.oops ? `<div class="note bad" role="alert">${esc(S.oops)}</div>` : ''}${todoHtml()}${SEC[S.sec]()}`;
}
const pick = x => ({name:x.name, round:x.r, at:x.s.pending.at});
const CM = {
  out() { signOut(); }, refresh() { return act('admin', {}, 'Up to date.'); },
  ok(b) { const D = b.dataset; return act('decide', {items:[{name:D.n, round:+D.r, at:+D.at, ok:true}]}, `Approved ${D.n}, week ${D.r}.`); },
  all() { const q = queue(); if (confirm(`Approve all ${q.length} entries?`)) return act('decide', {items:q.map(x => ({...pick(x), ok:true}))}, `Approved ${q.length} entries.`); },
  back(b) { const D = b.dataset, note = prompt(`What should ${D.n} fix? They'll see this note.`); if (note !== null) return act('decide', {items:[{name:D.n, round:+D.r, at:+D.at, ok:false, note}]}, `Sent back to ${D.n}.`); },
  proxy(b) { S.proxy = {name:b.dataset.n || ''}; if (b.dataset.r) S.mk = +b.dataset.r; S.draft = null; S.tried = false; S.sendErr = ''; go('make'); },
  toggle(b) { const r = b.dataset.r, closed = {...S.admin.cfg.closed}; if (closed[r]) delete closed[r]; else closed[r] = true; return save({closed}, closed[r] ? `Week ${r} is closed.` : `Week ${r} isn't closed any more.`); },
  dates() { const v = r => $('#due' + r).value; if (![1, 2, 3].every(v)) { S.oops = 'Fill in all three due dates.'; return render(); } return save({deadlines:Object.fromEntries([1, 2, 3].map(r => [r, v(r) + ':00-08:00'])), dates:{buyin:$('#d-buyin').value.trim(), auction:$('#d-auction').value.trim()}}, 'Dates saved.'); },
  ents() {
    const list = $('#ents').value.split('\n').map(s => s.trim()).filter(Boolean), A = S.admin;
    const gone = A.cfg.entrants.filter(n => !list.includes(n) && ([1, 2, 3].some(r => A.subs[r][n]) || A.bids[n]));
    if (gone.length && !confirm(`${gone.join(', ')} already sent picks. Remove them and their picks for good?`)) return;
    return save({entrants:list}, 'Names saved.');
  },
  pin(b) { if (confirm(`Reset ${b.dataset.n}'s PIN? The next PIN used with that name becomes theirs.`)) return act('resetPin', {name:b.dataset.n}, 'PIN reset.'); },
  lines() {
    const L = {}, bad = [];
    document.querySelectorAll('[data-pts]').forEach(i => { const id = i.dataset.pts, [k, h] = id.split('|'), fav = $(`[data-fav="${id}"]`).value; if (i.value === '' && !fav) return; if (i.value === '' || +i.value < 0 || (+i.value > 0 && !fav)) return bad.push(k); (L[k] = L[k] || {})[h] = {fav:+i.value ? fav : null, pts:+i.value}; });
    if (bad.length) return alert(`Each spread needs a favorite and a number. Check ${bad.join(', ')}.`);
    return save({lines:L}, 'Spreads saved.');
  },
  auction() { return save({auctionOpen:!S.admin.cfg.auctionOpen}, S.admin.cfg.auctionOpen ? 'Bidding is closed.' : 'Bidding is open.'); },
  award(b) { if (confirm(`Award the 100th square to ${b.dataset.n} for ${usd(+b.dataset.a)}?`)) return save({auction:{winner:b.dataset.n, amount:+b.dataset.a}}, 'Square awarded.'); },
  unaward() { if (confirm('Undo the award?')) return save({auction:null}, 'Award undone.'); },
  draw() {
    if (S.admin.cfg.grid && !confirm('A grid is already drawn. Replace it with a new random draw?')) return;
    const t = shuffle(gridTokens(S.admin.cfg, S.scored)), d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    return save({grid:{cells:d.map(r => t.slice(r * 10, r * 10 + 10)), afc:shuffle(d), nfc:shuffle(d), drawn:new Date().toISOString()}}, 'The grid is drawn and live.');
  },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sec) { S.sec = b.dataset.sec; S.flash = S.oops = ''; return render(); }
  if (b.dataset.cm) { b.disabled = true; try { await CM[b.dataset.cm](b); } finally { b.disabled = false; } }
});
document.addEventListener('change', e => {
  const D = e.target.dataset, c = S.admin && S.admin.cfg;
  if (D.paid) save({paid:e.target.checked ? [...(c.paid || []), D.paid] : c.paid.filter(n => n !== D.paid)}, '');
  if (D.pos && e.target.value) save({positions:{...c.positions, [D.pos]:e.target.value}}, 'Saved. Points update on the next refresh.');
});
refresh();
