// RSRM Playoff Pool: the public page.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd = n => '$' + (Math.round(n * 100) / 100).toLocaleString();
const fmt = n => Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
const TABS = [['board','Squares'],['fantasy','Fantasy'],['pickem',"Pick 'Em"],['bracket','Bracket'],['grid','Grid']];
const S = {token:store.get('rsrm-commish-token' + (isDemo() ? '-demo' : '')), admin:null, tab:'board', round:1, pool:null, games:[], seeds:{}, scored:null, me:store.get('rsrm-me') || '', id:undefined, mine:null, who:'', error:'', conf:'NFC', step:null, slot:null, cell:null, prev:'board', open:new Set()};

const liveRound = () => {
  for (const r of [1, 2, 3]) { const g = S.games.filter(x => x.round === r); if (g.length < ROUNDS[r].games || g.some(x => !x.done)) return r; }
  return 3;
};
const pt = (d, o) => new Date(d).toLocaleString('en-US', {timeZone:'America/Los_Angeles', ...o});
const when = g => g.timeSet && g.away ? pt(g.kickoff, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT'
  : new Date(g.kickoff).toLocaleDateString('en-US', {timeZone:'America/New_York', weekday:'short', month:'short', day:'numeric'}) + ', time TBD';
const lineTxt = l => !l ? 'Line not posted' : (l.pts === 0 ? 'Even' : `${l.fav} -${l.pts}`) + (l.official ? ' (set by Kenny)' : ' (ESPN)');
const deadline = r => new Date(lockTime(S.pool, r, S.games));
// Until the NFL sets kickoff times, a deadline that depends on kickoff is only a day.
const roughDue = r => +deadline(r) !== +new Date(S.pool.deadlines[r]) && S.games.some(g => g.round === r && !g.timeSet);
const wk = r => { const s = (S.pool.week || {})[r]; return !isDemo() && s && s.state === 'waiting' ? s : weekStatus(S.pool, r, S.games, Date.now(), isDemo()); };
const dl = r => roughDue(r) ? 'around ' + pt(deadline(r), {weekday:'long', month:'long', day:'numeric'}) : pt(deadline(r), {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT';

// ── The countdown under the tabs ─────────────────────────────────────────────
const demoDue = Date.now() + 2 * 864e5 + 4 * 36e5 + 3e4;                    // the demo's games are over, so it shows an example
function leftTxt(ms, rough) {
  const m = Math.max(1, Math.floor(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24, u = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (rough) return d ? 'about ' + u(d, 'day') : 'about a day';
  return d ? u(d, 'day') + (h ? `, ${u(h, 'hour')}` : '') : h ? u(h, 'hour') + (m % 60 ? `, ${u(m % 60, 'minute')}` : '') : u(m, 'minute');
}
// Which week is next, how long is left and where the signed-in player stands.
function dueInfo() {
  if (!S.pool) return null;
  const r = isDemo() ? S.mk || 1 : [1, 2, 3].find(x => wk(x).state !== 'locked' && deadline(x) > Date.now());
  if (!r) return null;
  const at = isDemo() ? demoDue : +deadline(r), rough = !isDemo() && roughDue(r), left = at - Date.now(), st = wk(r).state, s = S.mine && S.mine.subs[r];
  const [cls, msg] = st === 'waiting' ? ['', 'Not open yet'] : st === 'closed' ? ['', 'Paused by Kenny'] : !S.mine ? ['', 'Picks are open']
    : !s ? ['todo', 'Not sent yet'] : s.pending ? ['wait', 'Waiting for Kenny'] : s.note ? ['todo', 'Sent back to you'] : ['ok', 'Approved'];
  return {r, cls, msg, left, open:st === 'open', text:`Week ${r} due in ${leftTxt(left, rough)}`, when:isDemo() ? 'Example countdown' : rough ? dl(r)[0].toUpperCase() + dl(r).slice(1) : pt(at, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT'};
}
function renderDue() {
  const i = dueInfo(), e = $('#due'), m = $('#make-btn'), set = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
  const h = i ? `<div><strong class="${i.left < 864e5 && i.cls === 'todo' ? 'soon' : ''}">${i.text}</strong><span>${i.when}</span></div><span class="tag ${i.cls}">${i.msg}</span>`
    : S.pool && S.pool.auctionOpen && !S.pool.auction ? '<div><strong>The 100th square auction is open</strong><span>One sealed bid each</span></div><button class="btn" data-tab="make">Place a bid</button>' : '';
  e.hidden = !h; set(e, h);
  const making = S.tab === 'make';
  m.className = 'pill-btn' + (!making && i && i.open && i.cls !== 'ok' && i.cls !== 'wait' ? ' hot' : '');
  set(m, making ? 'Done' : i && (i.cls === 'ok' || i.cls === 'wait') ? 'My picks' : 'Make picks');
}
setInterval(renderDue, 20000);

// ── Building blocks ──────────────────────────────────────────────────────────
const logo = (t, c) => t ? `<span class="logo ${c || ''}"><img src="https://a.espncdn.com/i/teamlogos/nfl/500-dark/${t.toLowerCase()}.png" alt="" decoding="sync" onerror="this.replaceWith('${t}')"></span>` : `<span class="logo none ${c || ''}">?</span>`;
const label = (a, b) => `<div class="lb"><h2>${a}</h2>${b ? `<span>${b}</span>` : ''}</div>`;
const seg = (items, on, attr) => `<div class="seg">${items.map(([v, l]) => `<button data-${attr}="${v}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`;
const roundNav = () => seg([1, 2, 3].map(r => [r, 'Week ' + r]), S.round, 'round');
const more = (key, n) => `<button class="more" data-open="${key}">${S.open.has(key) ? 'Show less' : `Show all ${n}`}</button>`;
const squares = n => `${fmt(n)} square${n === 1 ? '' : 's'}`;
const stateNote = c => ({pre:'Not started', live:'In progress', final:'Final'}[c.state]);
const shortLine = l => !l ? 'No spread yet' : l.pts === 0 ? 'Even' : `${l.fav} -${l.pts}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function gameCard(g) {
  const pre = g.state === 'pre', lost = (a, b) => g.done && a < b ? 'lost' : '', half = g.round === 3 && lineFor(g, S.pool, true);
  const side = (t, c) => `<div class="${c}">${logo(t)}<span>${esc(teamName(t))}</span></div>`;
  const time = g.timeSet && g.away ? pt(g.kickoff, {hour:'numeric', minute:'2-digit'}) : 'TBD', day = g.timeSet && g.away ? pt(g.kickoff, {weekday:'short', month:'short', day:'numeric'}) : new Date(g.kickoff).toLocaleDateString('en-US', {timeZone:'America/New_York', weekday:'short', month:'short', day:'numeric'});
  return `<div class="cd gm">${side(g.away, lost(g.as, g.hs))}<div><b>${pre ? time : `<i class="${lost(g.as, g.hs)}">${g.as}</i> – <i class="${lost(g.hs, g.as)}">${g.hs}</i>`}</b><span class="${g.state === 'in' ? 'live' : ''}">${pre ? day : esc(g.detail)}</span>${g.round < 4 && g.away ? `<span>${esc(shortLine(lineFor(g, S.pool)))}${half ? ` · 1st half ${esc(shortLine(half))}` : ''}</span>` : ''}</div>${side(g.home, lost(g.hs, g.as))}</div>`;
}
// Live games come first, then the next ones, then finals. The rest fold up behind them.
function gamesHtml(r) {
  const gs = S.games.filter(g => g.round === r), key = 'g' + r, all = S.open.has(key) || gs.length <= 2, o = {in:0, pre:1, post:2};
  const show = all ? gs : [...gs].sort((a, b) => o[a.state] - o[b.state]).slice(0, 2), done = gs.filter(g => g.done).length;
  return label('Games', done ? `${done} of ${gs.length} final` : ROUNDS[r].name) + `<div class="${all ? '' : 'stack'}">${show.map(gameCard).join('')}</div>` + (gs.length > 2 ? more(key, plural(gs.length, 'game')) : '');
}
// One person's card. head goes on the right of the name, body always shows, extra shows on a tap.
function person(c, r, {body = '', extra = '', key, open, status}) {
  const on = open || S.open.has(key), pre = c.state === 'pre', top = `<span class="rk r${pre ? 0 : r.rank}">${pre ? '' : (r.tied ? 'T' : '') + r.rank}</span><span class="nm">${esc(r.name)}${!pre && r.squares ? `<small class="${c.state === 'live' ? 'gold' : ''}">${squares(r.squares)}${c.state === 'live' ? ' right now' : ''}</small>` : ''}</span><span class="pts">${pre ? status || 'In' : `${r.total}<small>pts</small>`}</span>`;
  return `<div class="cd ${S.mine && r.name === S.mine.name ? 'me' : ''}">${open || !extra ? `<div class="rw">${top}</div>` : `<button class="rw" data-open="${esc(key)}" aria-expanded="${on}">${top}<span class="chev" aria-hidden="true"></span></button>`}${body}${on ? extra : ''}</div>`;
}
// Your own row: from the public results once the week locks, before that from what you sent.
function myRow(kind, c, r) {
  if (!S.mine) return null;
  const s = S.mine.subs[r], pub = c.rows.find(x => x.name === S.mine.name), e = s && (s.pending || s.returned || s.approved);
  if (pub) return {c, row:pub};
  if (!e) return null;
  const one = {...S.pool, picks:{[r]:{[S.mine.name]:e.picks}}, brackets:e.bracket ? {[S.mine.name]:e.bracket} : {}};
  const x = kind === 'B' ? scoreBracket(c.conf, one, S.games) : kind === 'F' ? scoreFantasy(r, one, S.games) : scorePickem(r, one, S.games);
  x.state = 'pre'; return x.rows[0] ? {c:x, row:x.rows[0], status:s.pending ? 'Waiting' : s.note ? 'Sent back' : 'Approved'} : null;
}
function contest(kind, c, r, parts) {
  const mine = myRow(kind, c, r), st = wk(r).state, key = 'all' + c.id, n = c.rows.length, all = S.open.has(key) || n <= 5, sent = ((S.pool.sent || {})[r] || []).length;
  const card = (x, o) => person(o.c || c, x, {...parts(x), key:c.id + x.name, ...o});
  return (mine ? label('Your picks') + card(mine.row, {c:mine.c, open:true, status:mine.status}) : st === 'open' ? label('Your picks') + `<button class="cd cta" data-tab="make">${S.mine ? `You haven't sent week ${r} picks yet` : 'Make your picks'}<span class="chev" aria-hidden="true"></span></button>` : '')
    + label('Everyone', n ? `${c.provisional ? 'Provisional' : stateNote(c)} · ${kind === 'B' ? '8 / 3 / 1' : '5 / 2 / 1'} squares` : '')
    + (n ? c.rows.slice(0, all ? n : 3).map(x => card(x, {})).join('') + (n > 5 ? more(key, n) : '')
      : `<div class="cd empty">${st === 'locked' ? 'No approved picks for this week.' : `<strong>Hidden until the deadline</strong>${S.pool.entrants.length ? `${sent} of ${S.pool.entrants.length} are in so far` : 'Names appear once Kenny adds them'}`}</div>`);
}
const tb = t => `<p class="tb"><span>Tiebreaker</span>${t}</p>`;
const tiles = slots => `<div class="tiles">${slots.map(s => `<div class="${s.pts ? 'win' : ''}"><small>${SLOT_NAMES[s.slot]}</small>${logo(s.team)}<b>${s.pts == null ? esc(s.team || '') : s.pts}</b></div>`).join('')}</div>`;
const pill = (t, cls) => `<span class="pill ${cls || ''}">${t}</span>`;
const bracketRows = marks => [[1, 'Wild Card'], [2, 'Divisional'], [3, 'Champion']].map(([k, l]) => `<div class="br"><span>${l}</span><div>${marks[k].map(m => pill(logo(m.team, 'xs') + esc(m.team), m.m)).join('')}</div></div>`).join('');

// Short codes for the grid, as short as they can be without two people sharing one.
function codes(names) {
  const w = n => n.trim().split(/\s+/), lv = [n => w(n).length > 1 ? w(n)[0][0] + w(n).pop()[0] : n.slice(0, 2), n => w(n).length > 1 ? w(n)[0][0] + w(n).pop().slice(0, 2) : n.slice(0, 3), n => w(n).length > 1 ? w(n)[0].slice(0, 2) + w(n).pop()[0] : n.slice(0, 4)], out = {}, used = new Set();
  for (const f of lv) { const left = names.filter(n => !out[n]), c = left.map(f); left.forEach((n, i) => { if (!used.has(c[i]) && c.filter(x => x === c[i]).length === 1) out[n] = c[i]; }); Object.values(out).forEach(x => used.add(x)); }
  names.forEach((n, i) => { out[n] = out[n] || n[0] + (i + 1); });
  return out;
}

const V = {
  board() {
    const st = S.scored.standings, n = S.pool.entrants.length, locked = st.reduce((a, s) => a + s.locked, 0), live = st.some(s => s.live), all = S.open.has('board') || n <= 10;
    if (!n) return label('Standings') + '<div class="cd empty"><strong>No names yet</strong>Standings appear once Kenny adds everyone.</div>';
    const place = s => 1 + st.filter(x => x.total > s.total).length, tie = s => st.filter(x => x.total === s.total).length > 1;
    const row = s => { const on = S.open.has('s' + s.name), p = place(s); return `<div class="cd ${S.mine && s.name === S.mine.name ? 'me' : ''}"><button class="rw" data-open="${esc('s' + s.name)}" aria-expanded="${on}"><span class="rk r${p}">${tie(s) ? 'T' : ''}${p}</span><span class="nm">${esc(s.name)}${s.live ? `<small class="gold">${fmt(s.live)} still in play</small>` : ''}</span><span class="pts">${fmt(s.total)}</span><span class="chev" aria-hidden="true"></span></button>${on ? `<div class="split">${[['Free', s.free], ['Fantasy', s.fantasy], ["Pick 'Em", s.pickem], ['Bracket', s.bracket], ['Auction', s.auction], ['In play', s.live]].map(([l, v]) => `<div><small>${l}</small><b>${v ? fmt(v) : '–'}</b></div>`).join('')}</div>` : ''}</div>`; };
    const me = S.mine && st.find(s => s.name === S.mine.name);
    return (me ? label('You') + row(me) : '') + label('Standings', `${fmt(Math.round(locked * 100) / 100)} of 100 squares won`) + st.slice(0, all ? n : 10).map(row).join('') + (n > 10 ? more('board', n) : '')
      + `<p class="foot">Everyone starts with 1 free square. Tap a name to see where their squares came from.${live ? ' Squares in play can still change.' : ''}</p>`;
  },
  fantasy() {
    const c = S.scored.by['F' + S.round];
    return roundNav() + gamesHtml(S.round) + contest('F', c, S.round, r => ({extra:tiles(c.state === 'pre' ? r.slots.map(s => ({...s, pts:null})) : r.slots) + tb(`${r.tb == null ? 'None' : r.tb + ' points'}${c.state !== 'pre' && r.off != null ? `, off by ${fmt(r.off)}` : ''}`)})) + scoringLog(c);
  },
  pickem() {
    const c = S.scored.by['P' + S.round], best = c.allDone && c.best > -1e9 ? Object.keys(c.margins).filter(t => c.margins[t] === c.best) : [];
    return roundNav() + gamesHtml(S.round) + (c.provisional ? `<div class="note warn">Games are over, but squares stay provisional until every spread is in. Kenny still needs to enter ${S.round === 3 ? 'the first-half spreads' : 'a spread ESPN is missing'}.</div>` : '')
      + contest('P', c, S.round, r => ({body:`<div class="pills">${r.list.map(p => pill(`<b>${p.worth}</b>${esc(p.team)}${p.half ? ' 1H' : ''}`, `${p.res} ${p.res && !p.settled ? 'lean' : ''}`)).join('')}</div>`, extra:tb(r.tbTeam ? `${esc(teamName(r.tbTeam))} by ${r.tbPts}${r.off != null ? `, off by ${fmt(r.off)}` : ''}` : 'None')}))
      + `<p class="foot">${best.length ? `${best.map(teamName).join(' and ')} beat the spread by the most, ${fmt(c.best)}. ` : ''}Green covered, red didn't, blue is a push. A dashed outline means the game is still going.</p>`;
  },
  bracket() {
    const c = S.scored.by['B' + S.conf];
    return seg([['NFC', 'NFC'], ['AFC', 'AFC']], S.conf, 'conf') + contest('B', c, 1, r => ({extra:bracketRows(r.marks) + tb(`${r.tb == null ? 'None' : r.tb + ' points'}${r.off != null ? `, off by ${r.off}` : ''}`) + (c.state === 'live' ? `<p class="tb"><span>Most they can finish with</span>${r.max} points</p>` : '')}))
      + `<p class="foot">Wild Card winners are worth 1 point, Divisional winners 2 and the champion 3.${c.titleTotal != null ? ` The ${S.conf} title game had ${c.titleTotal} points.` : ''}</p>`;
  },
  grid() {
    const sb = superBowl(S.pool, S.games, S.scored), g = sb.game, gr = sb.grid, set = gr.cells && gr.afc && gr.nfc, own = o => Array.isArray(o) ? o : o ? [o] : [];
    const at = (r, c) => own((gr.cells[r] || [])[c]), win = {}, code = codes(S.pool.entrants);
    sb.hits.forEach(h => { if (h.done) own(h.owner).forEach((n, _, a) => { win[n] = (win[n] || 0) + h.amt / a.length; }); });
    const cls = (r, c) => { const h = sb.hits.filter(x => x.row === r && x.col === c); return (h.some(x => x.done) ? 'hit' : h.length ? 'hot' : at(r, c).includes(S.me) ? 'mine' : '') + (S.cell === `${r},${c}` ? ' sel' : ''); };
    const sup = S.games.filter(x => x.round === 4), [sr, sc] = (S.cell || '').split(',').map(Number), side = conf => g ? teamName(confOf(g.home) === conf ? g.home : g.away) : conf;
    return label('Super Bowl', '') + sup.map(gameCard).join('')
      + label('Payouts') + `<div class="two">${sb.pots.map(p => { const h = sb.hits.find(x => x.key === p.key); return `<div class="cd stat"><span>${p.label}</span><b>${usd(p.amt)}</b><span>${h ? `${h.done ? 'Won by' : 'Right now'}: ${esc(own(h.owner).join(' and ') || 'grid not set')}` : p.key === 'q4' && !S.scored.auction ? 'plus the winning bid' : 'Not decided'}</span></div>`; }).join('')}</div>`
      + label('Grid', set ? 'Tap a square' : '') + (set ? `<div class="cd g10"><div class="axis">${esc(side('NFC'))} →</div><table class="grid10"><thead><tr><th></th>${gr.nfc.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${gr.afc.map((d, r) => `<tr><th>${d}</th>${gr.nfc.map((_, c) => `<td><button class="${cls(r, c)}" data-cell="${r},${c}" aria-label="${esc(at(r, c).join(' and '))}">${at(r, c).map(n => esc(code[n] || n.slice(0, 2))).join('<br>') || '–'}</button></td>`).join('')}</tr>`).join('')}</tbody></table><div class="axis">${esc(side('AFC'))} ↓ down the side</div>
      <p class="picked" aria-live="polite">${S.cell ? `<strong>${esc(at(sr, sc).join(' and ') || 'Nobody')}</strong> wins if the last digits are ${esc(side('AFC'))} ${gr.afc[sr]}, ${esc(side('NFC'))} ${gr.nfc[sc]}` : 'Tap any square to see whose it is'}</p>
      <label>Highlight<select id="me"><option value="">Nobody</option>${S.pool.entrants.map(n => `<option ${n === S.me ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>` : '<div class="cd empty"><strong>Not drawn yet</strong>Kenny draws the grid after the 100th square auction. The last digit of each team\'s score picks the winning square.</div>')
      + (Object.keys(win).length ? label('Winnings') + `<div class="cd list">${Object.entries(win).sort((a, b) => b[1] - a[1]).map(([n, v]) => `<div><span>${esc(n)}</span><b>${usd(v)}</b></div>`).join('')}</div>` : '');
  },
  make() { return makeHtml(); },
  rules() { return RULES(); },
  commish() { return commishHtml(); },
};

function scoringLog(c) {
  const plays = c.games.flatMap(g => (g.credits || []).filter(x => x.slot !== 'none').map(x => ({...x, g})));
  if (!plays.length) return '';
  const bad = c.games.filter(g => g.failed || g.behind || (g.unknown || []).length || (g.odd || []).length);
  return (bad.length ? `<div class="note warn">Kenny should double-check: ${bad.map(g => `${gameKey(g)} (${g.failed ? "ESPN's play list didn't load" : g.unknown.length ? 'no position found for ' + esc(g.unknown.join(', ')) : g.behind ? "ESPN's play list is behind the score" : 'unusual play: ' + esc(g.odd.join('; '))})`).join('; ')}</div>` : '')
  + `<details class="cd log"><summary>How each point was scored<span class="chev" aria-hidden="true"></span></summary>${plays.map(p => `<div>${logo(p.team, 'sm')}<span><strong>${p.slot === 'K' ? 'Kicker' : p.slot === 'DST' ? 'Def/ST' : esc(p.slot)}</strong> ${esc(p.text)}</span><b>${p.pts}</b></div>`).join('')}</details>`;
}

const RULES = () => `${label("How it works")}<div class="cd txt">
  <p>Three contests hand out squares on a 100-square Super Bowl grid. All money in the pool, plus the winning auction bid, goes to the winners.</p>
  <div class="wrap"><table style="margin-top:12px"><thead><tr><th>Where squares come from</th><th class="n">Squares</th><th>Split</th></tr></thead><tbody>
  <tr><td>Free square for every entrant</td><td class="n">27</td><td>1 each, 27 entrants max</td></tr><tr><td>Fantasy</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Bracket</td><td class="n">24</td><td>8 / 3 / 1 in each conference</td></tr><tr><td>Pick 'em</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Auction</td><td class="n">1</td><td>Highest bid</td></tr></tbody></table></div></div>
  ${label("Key dates", "Pacific time")}<div class="cd txt"><ul><li><strong>Buy-in to Kenny by Venmo:</strong> ${esc(S.pool.dates.buyin)}</li>${[1, 2, 3].map(r => `<li><strong>Week ${r} picks${r === 1 ? ' and full bracket' : ''}:</strong> ${pt(S.pool.deadlines[r], {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'})}, or first kickoff if that's sooner</li>`).join('')}<li><strong>100th square auction:</strong> ${esc(S.pool.dates.auction)}</li></ul></div>
  ${label("Sending picks")}<div class="cd txt"><ul><li>Press Make picks at the top. The first time, choose your name and set a 4-number PIN.</li><li>Each week opens by itself once the matchups are set. Picks that break a rule are stopped before they go anywhere.</li><li>Kenny approves each entry. You can change yours until the week locks, and the new version needs approval again.</li><li>Nobody else sees your picks until the week locks. Kenny can see them, so he puts his own in first.</li></ul></div>
  ${label("Fantasy")}<div class="cd txt"><ul><li>Each week pick NFL teams, not players, for QB, RB1, RB2, WR1, WR2, TE, Kicker and Defense/Special Teams.</li><li>Weeks 1 and 2: eight different teams. Week 3: two spots from each of the four teams, and never the same team at both RBs or both WRs.</li><li>You get the points that position puts on the scoreboard, whoever is playing it. Rushing touchdowns are 6. Passing touchdowns are 6 for the thrower and 6 for the receiver.</li><li>Kickers get field goals and extra points. Defense/Special Teams gets touchdowns and safeties only. Yards, catches, sacks and turnovers count for nothing.</li><li>Tiebreaker: closest to your roster's actual total, over or under.</li></ul></div>
  ${label("Bracket")}<div class="cd txt"><ul><li>Before week 1, pick each conference's three Wild Card winners (1 point each), two Divisional winners (2 each) and champion (3).</li><li>Each pick has to come from teams you already advanced, plus the #1 seed from the Divisional round on. A bye earns nothing.</li><li>The NFC and AFC are separate contests. Brackets lock at the first kickoff.</li><li>Tiebreaker: closest to the total points in that conference's title game.</li></ul></div>
  ${label("Pick 'em")}<div class="cd txt"><ul><li>Pick every game against the spread, ranked by confidence. Week 1 is worth 6 down to 1, weeks 2 and 3 are worth 4 down to 1.</li><li>Week 3 has two picks per game: first half and final score.</li><li>Only the closing spread at kickoff counts, whatever it was when you picked. The site uses ESPN's automatically. Kenny enters the first-half spreads, and can replace any spread with Yahoo's.</li><li>Tiebreakers: which team beats the final-score spread by the most, then by how many points.</li></ul></div>
  ${label("Auction and payouts")}<div class="cd txt"><ul><li>The 100th square goes to the highest sealed bid, placed under Make picks. Earliest bid wins a tie. Pay within 24 hours or it goes to the runner-up.</li><li>1st quarter ${usd(250)}, halftime ${usd(700)}, 3rd quarter ${usd(250)}, end of game ${usd(1500)} plus the whole winning bid.</li></ul></div>
  ${label("How the site scores it")}<div class="cd txt"><ul><li>Two-point conversions: 2 for the scorer's position, and on a pass 2 for the thrower's too.</li><li>A pick that lands exactly on the spread (a push) earns 0.</li><li>Fullbacks count as running backs.</li><li>A kick or punt return touchdown belongs to Defense/Special Teams, even if a receiver ran it back.</li><li>An offensive player who recovers his own team's fumble for a touchdown scores for his position.</li><li>If squares can't be split evenly after a tie, each person gets the same number of whole squares and the leftovers are co-owned.</li><li>The second pick 'em tiebreaker compares your number with how the team you named actually did.</li></ul></div>`;

// Remember what had focus, since drawing the page again replaces it.
const focusKey = a => a.id ? '#' + a.id : Object.entries(a.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(v)}"]`).join('');
function render() {
  const bar = $('#tabs'), n = S.token && S.admin ? queue().length : 0, view = $('#view'), a = document.activeElement, f = a && view.contains(a) ? focusKey(a) : '';
  const h = [...TABS, ...(S.token ? [['commish', 'Kenny' + (n ? `<span class="count">${n}</span>` : '')]] : [])].map(([id, l]) => `<button class="tab" role="tab" data-tab="${id}">${l}</button>`).join('');
  if (bar._h !== h) { bar._h = h; bar.innerHTML = h; }
  document.body.dataset.at = S.tab;
  [...bar.children].forEach(b => {
    const on = b.dataset.tab === S.tab;
    if (on && b.getAttribute('aria-selected') !== 'true') bar.scrollLeft = b.offsetLeft - bar.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
    b.setAttribute('aria-selected', on);
  });
  view.innerHTML = (S.error ? `<div class="note bad">${esc(S.error)}</div>` : '') + V[S.tab]();
  if (f && view.querySelector(f)) view.querySelector(f).focus({preventScroll:true});
  renderDue();
}
function go(tab) {
  if (S.tab !== 'make') S.prev = S.tab;
  S.tab = tab; $('#menu').hidden = true; history.replaceState(null, '', location.pathname + location.search + '#' + tab); render(); window.scrollTo(0, 0); if (tab === 'commish') pull();
}
function leaveMake() { if (S.proxy) { S.proxy = false; S.draft = S.mk = S.step = null; S.tried = false; } }

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) { if (!e.target.closest('#menu')) $('#menu').hidden = true; return; }
  const D = b.dataset;
  if (b.id === 'menu-btn') { $('#menu').hidden = !$('#menu').hidden; b.setAttribute('aria-expanded', !$('#menu').hidden); return; }
  $('#menu').hidden = true;
  if (b.id === 'make-btn') { const back = S.tab === 'make', to = S.proxy ? 'commish' : S.prev; leaveMake(); if (!back) { const i = dueInfo(); S.mk = i && !isDemo() ? i.r : S.mk; S.draft = S.step = null; } return go(back ? to : 'make'); }
  if (D.tab) { leaveMake(); return go(D.tab); }
  if (D.round) { S.round = +D.round; return render(); }
  if (D.conf) { S.conf = D.conf; return render(); }
  if (D.cell) { S.cell = S.cell === D.cell ? null : D.cell; return render(); }
  if (D.open) { S.open.has(D.open) ? S.open.delete(D.open) : S.open.add(D.open); return render(); }
});
// Swipe sideways to move between the contests.
let touch = null;
document.addEventListener('touchstart', e => { const t = e.touches[0]; touch = e.touches.length === 1 && e.target.closest('#view') && !e.target.closest('input,select,textarea') ? [t.clientX, t.clientY] : null; }, {passive:true});
document.addEventListener('touchend', e => {
  const i = TABS.findIndex(t => t[0] === S.tab); if (!touch || i < 0) return;
  const t = e.changedTouches[0], dx = t.clientX - touch[0], dy = t.clientY - touch[1], to = TABS[i + (dx < 0 ? 1 : -1)]; touch = null;
  if (to && Math.abs(dx) > 70 && Math.abs(dy) < 40) go(to[0]);
}, {passive:true});
document.addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (t.id === 'me') { S.me = t.value; store.set('rsrm-me', S.me); return render(); }
});

async function loadPool() {
  if (isDemo()) { if (!Demo.base) S.pool = Demo.base = await getJSON('data/demo.json'); return; }
  if (!BACKEND_URL) { S.pool = await getJSON('data/pool.json?t=' + Date.now()); return; }
  try { S.pool = (await api('state')).pool; store.set('rsrm-last', S.pool); }
  catch (e) { S.pool = S.pool || store.get('rsrm-last'); if (!S.pool) throw e; }       // show the last copy if the backend is down
}
// After sending or approving something, pull the pool again without reloading scores.
async function reloadPool() { if (isDemo()) S.pool = (await api('state')).pool; else await loadPool(); S.scored = scoreAll(S.pool, S.games); render(); }
let timer;
async function refresh() {
  clearTimeout(timer);
  const first = !S.pool;
  try {
    await loadPool();
    S.games = Demo.games = await loadGames(S.pool);
    if (!Object.keys(S.seeds).length) S.seeds = Demo.seeds = await loadTopSeeds(S.pool, S.games).catch(() => ({}));
    if (isDemo()) S.pool = (await api('state')).pool;
    S.error = '';
    await sync();
    if (!S.proxy) await loadMine();
    $('#updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  } catch (err) {
    console.error(err);
    S.error = S.pool ? "Couldn't reach ESPN for scores. Trying again shortly; what's below may be out of date." : "Couldn't load the pool. Refresh to try again.";
    $('#updated').textContent = 'Update failed';
  }
  if (S.pool) {
    S.scored = scoreAll(S.pool, S.games);
    if (first) { S.round = liveRound(); const h = location.hash.slice(1); if (h === 'commish' && !S.token) $('#pencil').click(); else if (V[h]) S.tab = h; }
    const typing = !first && (S.tab === 'make' || S.tab === 'commish');
    if (!typing) { const y = scrollY; render(); if (!first) scrollTo(0, y); }
  } else $('#view').innerHTML = `<div class="note bad">${esc(S.error)}</div>`;
  renderDue();
  const live = S.games.some(g => g.state === 'in');
  $('#live').hidden = !live;
  timer = setTimeout(refresh, live ? 60000 : 300000);
}
$('#demo').hidden = !isDemo();
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S.pool && V[h] && h !== S.tab) go(h); });
