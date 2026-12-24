// RSRM Playoff Pool: the public page.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd = n => '$' + (Math.round(n * 100) / 100).toLocaleString();
const fmt = n => Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
const TABS = [['board','🏆 Squares'],['fantasy','🏈 Fantasy'],['bracket','🗂 Bracket'],['pickem',"🎯 Pick 'Em"],['grid','🔢 Super Bowl Grid'],['make','📝 Make Picks'],['rules','📖 Rules']];
const S = {token:store.get('rsrm-commish-token' + (isDemo() ? '-demo' : '')), admin:null, tab:'board', round:1, pool:null, games:[], seeds:{}, scored:null, me:store.get('rsrm-me') || '', id:undefined, mine:null, who:'', error:''};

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
function dueHtml() {
  if (!S.pool) return '';
  const r = isDemo() ? S.mk || 1 : [1, 2, 3].find(x => wk(x).state !== 'locked' && deadline(x) > Date.now());
  const btn = l => S.tab === 'make' ? '' : `<button class="btn" data-tab="make"${r ? ` data-mk="${r}"` : ''}>${l}</button>`;
  if (!r) return S.pool.auctionOpen && !S.pool.auction ? `<div><strong>The 100th square auction is open</strong></div>${btn('Place a bid')}` : '';
  const at = isDemo() ? demoDue : +deadline(r), rough = !isDemo() && roughDue(r), left = at - Date.now(), st = wk(r).state, s = S.mine && S.mine.subs[r];
  const [cls, msg] = st === 'waiting' ? ['', 'Picks open once the matchups are set'] : st === 'closed' ? ['', 'Kenny has closed picks for now'] : !S.mine ? ['', 'Picks are open']
    : !s ? ['todo', "You haven't sent yours"] : s.pending ? ['wait', 'Yours are sent, waiting for Kenny'] : s.note ? ['todo', 'Kenny sent yours back'] : ['ok', 'Yours are approved'];
  return `<div><strong class="${left < 864e5 && cls === 'todo' ? 'soon' : ''}">Week ${r} picks due in ${leftTxt(left, rough)}</strong> <span class="sub">${isDemo() ? 'Example countdown' : rough ? dl(r)[0].toUpperCase() + dl(r).slice(1) : pt(at, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT'}</span></div><span class="tag ${cls}">${msg}</span>${st !== 'open' ? '' : cls === 'todo' || !S.mine ? btn('Make my picks') : btn('See my picks')}`;
}
function renderDue() { const h = dueHtml(), e = $('#due'); e.hidden = !h; if (e._h !== h) { e._h = h; e.innerHTML = `<div class="due-inner">${h}</div>`; } }
setInterval(renderDue, 20000);

function rank(r) { return `<span class="rank r${r.rank}">${r.tied ? 'T' : ''}${r.rank}</span>`; }
function sq(c, r) { return c.state === 'pre' || !r.squares ? '<span class="muted">–</span>' : `<span class="sq ${c.state === 'live' ? 'live' : ''}">${fmt(r.squares)}</span>`; }
const stateNote = c => ({pre:'Not started', live:'In progress', final:'Final'}[c.state]);

function gamesHtml(r) {
  const gs = S.games.filter(g => g.round === r);
  return `<div class="games">${gs.map(g => {
    const row = (t, s, o) => `<div class="t ${g.done && s < o ? 'l' : ''}"><span>${esc(teamName(t))}</span><span>${g.state === 'pre' ? '' : s}</span></div>`;
    const half = r === 3 && lineFor(g, S.pool, true);
    return `<div class="game">${row(g.away, g.as, g.hs)}${row(g.home, g.hs, g.as)}<div class="m">${g.state === 'pre' ? when(g) : esc(g.detail)}</div>${r < 4 && g.away ? `<div class="m">${esc(lineTxt(lineFor(g, S.pool)))}${half ? `<br>1st half: ${esc(lineTxt(half))}` : ''}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
const roundNav = () => `<div class="sub-nav">${[1, 2, 3].map(r => `<button class="chip" data-round="${r}" aria-pressed="${S.round === r}">Week ${r}: ${ROUNDS[r].name}</button>`).join('')}</div>`;
const noPicks = r => `<div class="empty">${wk(r).state === 'locked' ? 'No approved picks for this week.' : `Everyone's picks appear here once week ${r} locks.${(S.pool.sent || {})[r] ? ` ${S.pool.sent[r].length} of ${S.pool.entrants.length} are in so far.` : ''}`}</div>`;

const V = {
  board() {
    const sc = S.scored, st = sc.standings, n = S.pool.entrants.length;
    const locked = st.reduce((a, s) => a + s.locked, 0), live = st.some(s => s.live), top = st[0];
    const r = liveRound(), tied = top && st.filter(s => s.total === top.total).length;
    return `<div class="stats">
      <div class="stat"><span>Leader</span><b style="color:var(--gold)">${!top ? 'TBD' : tied > 1 ? `${tied} tied` : esc(top.name)}</b><span>${top ? fmt(top.total) + ' squares' : 'No entrants yet'}</span></div>
      <div class="stat"><span>Entrants</span><b>${n} of 27</b><span>${n < 27 ? `${27 - n} spots open` : 'Full'}</span></div>
      <div class="stat"><span>Squares locked in</span><b>${fmt(Math.round(locked * 100) / 100)} of 100</b><span>${live ? 'more in play now' : 'free, earned and auction'}</span></div>
      <div class="stat"><span>Week ${r}, ${ROUNDS[r].name}</span><b style="font-size:21px">${{waiting:'Picks not open yet', closed:'Picks are paused', open:'Picks are open', locked:'Picks are locked'}[wk(r).state]}</b><span>${wk(r).state === 'locked' ? 'Follow along in the tabs above' : 'Due ' + dl(r)}</span></div>
    </div>
    <div class="card"><div class="card-h"><h2>Squares standings</h2><span class="sub">Everyone starts with 1 free square</span></div>
    ${n ? `<div class="wrap"><table><thead><tr><th class="name">Name</th><th class="n">Squares</th><th class="n">Free</th><th class="n">Fantasy</th><th class="n">Bracket</th><th class="n">Pick 'Em</th><th class="n">Auction</th><th class="n">In play</th></tr></thead><tbody>${st.map(s => {
      const c = v => `<td class="n">${v ? fmt(v) : '<span class="muted">–</span>'}</td>`;
      return `<tr><td class="name">${esc(s.name)}</td><td class="n big">${fmt(s.total)}</td>${c(s.free)}${c(s.fantasy)}${c(s.bracket)}${c(s.pickem)}${c(s.auction)}<td class="n">${s.live ? `<span class="sq live">${fmt(s.live)}</span>` : '<span class="muted">–</span>'}</td></tr>`;
    }).join('')}</tbody></table></div>` : '<div class="empty">Names will appear here once Kenny adds the entrants.</div>'}</div>
    <p class="sub">"In play" squares come from contests still going, and change until they finish. Decimals are squares shared after a tie.</p>`;
  },
  fantasy() {
    const c = S.scored.by['F' + S.round];
    return roundNav() + gamesHtml(S.round) + `<div class="card"><div class="card-h"><h2>Fantasy, week ${S.round}</h2><span class="sub">${stateNote(c)} · 5 / 2 / 1 squares</span></div>
    ${c.rows.length ? `<div class="wrap"><table><thead><tr><th class="name">Name</th><th class="n">Pts</th><th class="n">Squares</th>${SLOTS.map(s => `<th>${SLOT_NAMES[s]}</th>`).join('')}<th class="n">Tiebreaker</th></tr></thead><tbody>${c.rows.map(r => `<tr><td class="name">${c.state === 'pre' ? '' : rank(r)}${esc(r.name)}</td><td class="n big">${r.total}</td><td class="n">${sq(c, r)}</td>${r.slots.map(s => `<td><span class="pill ${s.pts ? 'win' : ''}">${esc(s.team || '?')}<small>${s.pts || ''}</small></span></td>`).join('')}<td class="n muted">${r.tb == null ? '–' : r.tb}${c.state !== 'pre' && r.off != null ? ` (off ${fmt(r.off)})` : ''}</td></tr>`).join('')}</tbody></table></div>` : noPicks(S.round)}</div>${scoringLog(c)}`;
  },
  pickem() {
    const c = S.scored.by['P' + S.round];
    const best = c.allDone && c.best > -1e9 ? Object.keys(c.margins).filter(t => c.margins[t] === c.best) : [];
    return roundNav() + gamesHtml(S.round) + (c.provisional ? `<div class="note warn">Games are over, but squares stay provisional until every spread is in. Kenny still needs to enter ${S.round === 3 ? 'the first-half spreads' : 'a spread ESPN is missing'}.</div>` : '')
    + `<div class="card"><div class="card-h"><h2>Pick 'em, week ${S.round}</h2><span class="sub">${c.provisional ? 'Provisional' : stateNote(c)} · 5 / 2 / 1 squares${best.length ? ` · Beat the spread most: ${best.map(teamName).join(', ')} by ${fmt(c.best)}` : ''}</span></div>
    ${c.rows.length ? `<div class="wrap"><table><thead><tr><th class="name">Name</th><th class="n">Pts</th><th class="n">Squares</th>${Array.from({length:c.n || 0}, (_, i) => `<th>${c.n - i} pt${c.n - i > 1 ? 's' : ''}</th>`).join('')}<th>Tiebreaker</th></tr></thead><tbody>${c.rows.map(r => `<tr><td class="name">${c.state === 'pre' ? '' : rank(r)}${esc(r.name)}</td><td class="n big">${r.total}</td><td class="n">${sq(c, r)}</td>${r.list.map(p => `<td><span class="pill ${p.res} ${p.res && !p.settled ? 'lean' : ''}">${esc(p.team)}${p.half ? ' 1H' : ''}</span></td>`).join('')}<td class="muted">${r.tbTeam ? `${esc(r.tbTeam)} by ${r.tbPts}` : '–'}${r.off != null ? ` (off ${fmt(r.off)})` : ''}</td></tr>`).join('')}</tbody></table></div>` : noPicks(S.round)}</div>
    <p class="sub">Green covered, red didn't, blue is a push. A dashed outline means the game is still going.</p>`;
  },
  bracket() {
    return ['NFC', 'AFC'].map(conf => {
      const c = S.scored.by['B' + conf];
      const cell = (r, k) => `<td>${r.marks[k].map(m => `<span class="pill ${m.m}">${esc(m.team)}</span>`).join('')}</td>`;
      return `<div class="card"><div class="card-h"><h2>${conf} bracket</h2><span class="sub">${stateNote(c)} · 8 / 3 / 1 squares${c.titleTotal != null ? ` · Title game total: ${c.titleTotal}` : ''}</span></div>
      ${c.rows.length ? `<div class="wrap"><table><thead><tr><th class="name">Name</th><th class="n">Pts</th><th class="n">Max</th><th class="n">Squares</th><th>Wild Card (1)</th><th>Divisional (2)</th><th>Champion (3)</th><th class="n">Tiebreaker</th></tr></thead><tbody>${c.rows.map(r => `<tr><td class="name">${c.state === 'pre' ? '' : rank(r)}${esc(r.name)}</td><td class="n big">${r.total}</td><td class="n muted">${r.max}</td><td class="n">${sq(c, r)}</td>${cell(r, 1)}${cell(r, 2)}${cell(r, 3)}<td class="n muted">${r.tb == null ? '–' : r.tb}${r.off != null ? ` (off ${r.off})` : ''}</td></tr>`).join('')}</tbody></table></div>` : noPicks(1)}</div>`;
    }).join('') + '<p class="sub">Max is the most points an entry can still finish with.</p>';
  },
  grid() {
    const sb = superBowl(S.pool, S.games, S.scored), g = sb.game, gr = sb.grid, set = gr.cells && gr.afc && gr.nfc;
    const own = o => Array.isArray(o) ? o : o ? [o] : [];
    const win = {}; sb.hits.forEach(h => { if (h.done) own(h.owner).forEach((n, _, a) => { win[n] = (win[n] || 0) + h.amt / a.length; }); });
    const cls = (r, c) => { const h = sb.hits.filter(x => x.row === r && x.col === c); return h.some(x => x.done) ? 'hit' : h.length ? 'hot' : own((gr.cells[r] || [])[c]).includes(S.me) ? 'mine' : ''; };
    return `<div class="stats">${sb.pots.map(p => { const h = sb.hits.find(x => x.key === p.key); return `<div class="stat"><span>${p.label}</span><b>${usd(p.amt)}</b><span>${h ? `${h.done ? 'Won by' : 'Right now'}: ${esc(own(h.owner).join(' / ') || 'grid not set')} (AFC ${h.afc}, NFC ${h.nfc})` : p.key === 'q4' && !S.scored.auction ? 'plus the winning auction bid' : 'Not decided'}</span></div>`; }).join('')}</div>
    <div class="card"><div class="card-h"><h2>Super Bowl grid</h2><span class="sub">${g ? `${esc(teamName(g.away))} vs ${esc(teamName(g.home))}` : S.games.filter(x => x.round === 4).map(when)[0] || ''}</span></div>
    ${set ? `<div class="card-b"><label style="max-width:240px">Highlight squares for<select id="me"><option value="">Nobody</option>${S.pool.entrants.map(n => `<option ${n === S.me ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>
    <div class="wrap card-b"><table class="grid10"><thead><tr><th style="font-size:11px">AFC ↓<br>NFC →</th>${gr.nfc.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${gr.afc.map((d, r) => `<tr><th>${d}</th>${gr.nfc.map((_, c) => `<td class="${cls(r, c)}">${own((gr.cells[r] || [])[c]).map(n => esc(n)).join(' / ') || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">The grid is drawn after the 100th-square auction closes. Match the last digit of each team\'s score to find the winning square.</div>'}</div>
    ${Object.keys(win).length ? `<div class="card"><div class="card-h"><h2>Winnings</h2></div><div class="wrap"><table><tbody>${Object.entries(win).sort((a, b) => b[1] - a[1]).map(([n, v]) => `<tr><td class="name">${esc(n)}</td><td class="big">${usd(v)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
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
  + `<details class="card"><summary class="card-h" style="cursor:pointer"><h2>How each point was scored</h2></summary><div class="wrap"><table><thead><tr><th>Team</th><th>Spot</th><th class="n">Pts</th><th>Play</th></tr></thead><tbody>${plays.map(p => `<tr><td>${esc(p.team)}</td><td>${p.slot === 'K' ? 'Kicker' : p.slot === 'DST' ? 'Def/ST' : esc(p.slot)}</td><td class="n">${p.pts}</td><td style="white-space:normal">${esc(p.text)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

const RULES = () => `<div class="card"><div class="card-h"><h2>How it works</h2></div><div class="card-b">
  <p>Three contests hand out squares on a 100-square Super Bowl grid. All money in the pool, plus the winning auction bid, goes to the winners.</p>
  <div class="wrap"><table style="margin-top:12px"><thead><tr><th>Where squares come from</th><th class="n">Squares</th><th>Split</th></tr></thead><tbody>
  <tr><td>Free square for every entrant</td><td class="n">27</td><td>1 each, 27 entrants max</td></tr><tr><td>Fantasy</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Bracket</td><td class="n">24</td><td>8 / 3 / 1 in each conference</td></tr><tr><td>Pick 'em</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Auction</td><td class="n">1</td><td>Highest bid</td></tr></tbody></table></div></div></div>
  <div class="card"><div class="card-h"><h2>Key dates</h2><span class="sub">Pacific time</span></div><div class="card-b"><ul><li><strong>Buy-in to Kenny by Venmo:</strong> ${esc(S.pool.dates.buyin)}</li>${[1, 2, 3].map(r => `<li><strong>Week ${r} picks${r === 1 ? ' and full bracket' : ''}:</strong> ${pt(S.pool.deadlines[r], {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'})}, or first kickoff if that's sooner</li>`).join('')}<li><strong>100th square auction:</strong> ${esc(S.pool.dates.auction)}</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Sending picks</h2></div><div class="card-b"><ul><li>The first time, choose your name on the Make Picks tab and set a 4-number PIN.</li><li>Each week opens by itself once the matchups are set. Picks that break a rule are stopped before they go anywhere.</li><li>Kenny approves each entry. You can change yours until the week locks, and the new version needs approval again.</li><li>Nobody else sees your picks until the week locks. Kenny can see them, so he puts his own in first.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Fantasy</h2></div><div class="card-b"><ul><li>Each week pick NFL teams, not players, for QB, RB1, RB2, WR1, WR2, TE, Kicker and Defense/Special Teams.</li><li>Weeks 1 and 2: eight different teams. Week 3: two spots from each of the four teams, and never the same team at both RBs or both WRs.</li><li>You get the points that position puts on the scoreboard, whoever is playing it. Rushing touchdowns are 6. Passing touchdowns are 6 for the thrower and 6 for the receiver.</li><li>Kickers get field goals and extra points. Defense/Special Teams gets touchdowns and safeties only. Yards, catches, sacks and turnovers count for nothing.</li><li>Tiebreaker: closest to your roster's actual total, over or under.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Bracket</h2></div><div class="card-b"><ul><li>Before week 1, pick each conference's three Wild Card winners (1 point each), two Divisional winners (2 each) and champion (3).</li><li>Each pick has to come from teams you already advanced, plus the #1 seed from the Divisional round on. A bye earns nothing.</li><li>The NFC and AFC are separate contests. Brackets lock at the first kickoff.</li><li>Tiebreaker: closest to the total points in that conference's title game.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Pick 'em</h2></div><div class="card-b"><ul><li>Pick every game against the spread, ranked by confidence. Week 1 is worth 6 down to 1, weeks 2 and 3 are worth 4 down to 1.</li><li>Week 3 has two picks per game: first half and final score.</li><li>Only the closing spread at kickoff counts, whatever it was when you picked. The site uses ESPN's automatically. Kenny enters the first-half spreads, and can replace any spread with Yahoo's.</li><li>Tiebreakers: which team beats the final-score spread by the most, then by how many points.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Auction and payouts</h2></div><div class="card-b"><ul><li>The 100th square goes to the highest sealed bid, placed on the Make Picks tab. Earliest bid wins a tie. Pay within 24 hours or it goes to the runner-up.</li><li>1st quarter ${usd(250)}, halftime ${usd(700)}, 3rd quarter ${usd(250)}, end of game ${usd(1500)} plus the whole winning bid.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>How the site scores it</h2></div><div class="card-b"><ul><li>Two-point conversions: 2 for the scorer's position, and on a pass 2 for the thrower's too.</li><li>A pick that lands exactly on the spread (a push) earns 0.</li><li>Fullbacks count as running backs.</li><li>A kick or punt return touchdown belongs to Defense/Special Teams, even if a receiver ran it back.</li><li>An offensive player who recovers his own team's fumble for a touchdown scores for his position.</li><li>If squares can't be split evenly after a tie, each person gets the same number of whole squares and the leftovers are co-owned.</li><li>The second pick 'em tiebreaker compares your number with how the team you named actually did.</li></ul></div></div>`;

function render() {
  const bar = $('#tabs'), tabs = S.token ? [...TABS, ['commish', '✏️ Commissioner']] : TABS;
  if (bar.children.length !== tabs.length) bar.innerHTML = tabs.map(([id, l]) => `<button class="tab" role="tab" data-tab="${id}">${l}</button>`).join('');
  [...bar.children].forEach(b => {
    const on = b.dataset.tab === S.tab;
    if (on && b.getAttribute('aria-selected') !== 'true') bar.scrollLeft = b.offsetLeft - bar.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
    b.setAttribute('aria-selected', on);
  });
  $('#view').innerHTML = (S.error ? `<div class="note bad">${esc(S.error)}</div>` : '') + V[S.tab]();
  renderDue();
}
function go(tab) { S.tab = tab; history.replaceState(null, '', location.pathname + location.search + '#' + tab); render(); window.scrollTo(0, 0); if (tab === 'commish') pull(); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const D = b.dataset;
  if (D.tab) { if (S.proxy) { S.proxy = false; S.draft = S.mk = null; S.tried = false; } return go(D.tab); }
  if (D.round) { S.round = +D.round; return render(); }
});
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
