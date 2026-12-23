// RSRM Playoff Pool: the public page.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd = n => '$' + (Math.round(n * 100) / 100).toLocaleString();
const fmt = n => Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
const TABS = [['board','🏆 Squares'],['fantasy','🏈 Fantasy'],['bracket','🗂 Bracket'],['pickem',"🎯 Pick 'Em"],['grid','🔢 Super Bowl Grid'],['make','✏️ Make Picks'],['rules','📖 Rules']];
const S = {tab:'board', round:1, pool:null, games:[], seeds:{}, scored:null, me:store.get('rsrm-me') || '', error:''};

const liveRound = () => {
  for (const r of [1, 2, 3]) { const g = S.games.filter(x => x.round === r); if (g.length < ROUNDS[r].games || g.some(x => !x.done)) return r; }
  return 3;
};
const pt = (d, o) => new Date(d).toLocaleString('en-US', {timeZone:'America/Los_Angeles', ...o});
const when = g => g.timeSet && g.away ? pt(g.kickoff, {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT'
  : new Date(g.kickoff).toLocaleDateString('en-US', {timeZone:'America/New_York', weekday:'short', month:'short', day:'numeric'}) + ', time TBD';
const lineTxt = l => !l ? 'Line not posted' : (l.pts === 0 ? 'Even' : `${l.fav} -${l.pts}`) + (l.official ? ' (Yahoo close)' : ' (ESPN, unofficial)');
const deadline = r => {
  const d = new Date(S.pool.deadlines[r]), ks = S.games.filter(g => g.round === r && g.away && g.timeSet).map(g => new Date(g.kickoff));
  return ks.length ? new Date(Math.min(d, ...ks)) : d;
};
const dl = r => pt(deadline(r), {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT';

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
const noPicks = r => `<div class="empty">No picks posted yet. Kenny posts everyone's picks after the deadline: ${dl(r)}.</div>`;

const V = {
  board() {
    const sc = S.scored, st = sc.standings, n = S.pool.entrants.length;
    const locked = st.reduce((a, s) => a + s.locked, 0), live = st.some(s => s.live), top = st[0];
    const r = liveRound(), tied = top && st.filter(s => s.total === top.total).length;
    return `<div class="stats">
      <div class="stat"><span>Leader</span><b style="color:var(--gold)">${!top ? 'TBD' : tied > 1 ? `${tied} tied` : esc(top.name)}</b><span>${top ? fmt(top.total) + ' squares' : 'No entrants yet'}</span></div>
      <div class="stat"><span>Entrants</span><b>${n} of 27</b><span>${n < 27 ? `${27 - n} spots open` : 'Full'}</span></div>
      <div class="stat"><span>Squares locked in</span><b>${fmt(Math.round(locked * 100) / 100)} of 100</b><span>${live ? 'more in play now' : 'free, earned and auction'}</span></div>
      <div class="stat"><span>${new Date() < deadline(r) ? `Week ${r} picks due` : `Week ${r}`}</span><b style="font-size:21px">${new Date() < deadline(r) ? pt(deadline(r), {weekday:'short', month:'short', day:'numeric', hour:'numeric'}) : 'Picks locked'}</b><span>${ROUNDS[r].name}, Pacific time</span></div>
    </div>
    <div class="card"><div class="card-h"><h2>Squares standings</h2><span class="sub">Everyone starts with 1 free square</span></div>
    ${n ? `<div class="wrap"><table><thead><tr><th class="name">Name</th><th class="n">Squares</th><th class="n">Free</th><th class="n">Fantasy</th><th class="n">Bracket</th><th class="n">Pick 'Em</th><th class="n">Auction</th><th class="n">In play</th></tr></thead><tbody>${st.map(s => {
      const c = v => `<td class="n">${v ? fmt(v) : '<span class="muted">–</span>'}</td>`;
      return `<tr><td class="name">${esc(s.name)}</td><td class="n big">${fmt(s.total)}</td>${c(s.free)}${c(s.fantasy)}${c(s.bracket)}${c(s.pickem)}${c(s.auction)}<td class="n">${s.live ? `<span class="sq live">${fmt(s.live)}</span>` : '<span class="muted">–</span>'}</td></tr>`;
    }).join('')}</tbody></table></div>` : '<div class="empty">Entrants will appear here once Kenny posts the list.</div>'}</div>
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
    return roundNav() + gamesHtml(S.round) + (c.provisional ? '<div class="note warn">Games are over, but squares stay provisional until Kenny enters every closing Yahoo line.</div>' : '')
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
};

function scoringLog(c) {
  const plays = c.games.flatMap(g => (g.credits || []).filter(x => x.slot !== 'none').map(x => ({...x, g})));
  if (!plays.length) return '';
  const bad = c.games.filter(g => g.failed || g.behind || (g.unknown || []).length || (g.odd || []).length);
  return (bad.length ? `<div class="note warn">Kenny should double-check: ${bad.map(g => `${gameKey(g)} (${g.failed ? "ESPN's play list didn't load" : g.unknown.length ? 'no position found for ' + esc(g.unknown.join(', ')) : g.behind ? "ESPN's play list is behind the score" : 'unusual play: ' + esc(g.odd.join('; '))})`).join('; ')}</div>` : '')
  + `<details class="card"><summary class="card-h" style="cursor:pointer"><h2>How each point was scored</h2></summary><div class="wrap"><table><thead><tr><th>Team</th><th>Spot</th><th class="n">Pts</th><th>Play</th></tr></thead><tbody>${plays.map(p => `<tr><td>${esc(p.team)}</td><td>${p.slot === 'K' ? 'Kicker' : p.slot === 'DST' ? 'Def/ST' : esc(p.slot)}</td><td class="n">${p.pts}</td><td style="white-space:normal">${esc(p.text)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

// ── Make Picks: builds a text to send Kenny. Nothing is submitted from here. ──
const dkey = () => `rsrm-draft-${isDemo() ? 'demo' : S.pool.season}-${S.mk}`;
const draft = () => S.draft || (S.draft = store.get(dkey()) || {name:S.me, fantasy:{}, side:{}, rank:{}, bracket:{NFC:{wc:[], div:[]}, AFC:{wc:[], div:[]}}});
const slotsOf = r => { const gs = S.games.filter(g => g.round === r && g.away && g.home); return r === 3 ? gs.flatMap(g => [{g, h:''}, {g, h:':1H'}]) : gs.map(g => ({g, h:''})); };
function draftEntry() {
  const d = draft(), sl = slotsOf(S.mk), n = sl.length, list = Array(n).fill(null);
  sl.forEach(({g, h}) => { const k = gameKey(g) + h; if (d.side[k] && d.rank[k]) list[n - d.rank[k]] = d.side[k] + h; });
  return {fantasy:d.fantasy, fantasyTotal:d.ft === '' || d.ft == null ? null : +d.ft, pickem:list, tbTeam:d.tbTeam || null, tbPts:d.tbPts === '' || d.tbPts == null ? null : +d.tbPts};
}
function draftBracket() { const b = draft().bracket, o = {}; for (const c of ['NFC', 'AFC']) o[c] = {...b[c], total:b[c].total === '' || b[c].total == null ? null : +b[c].total}; return o; }
function makeHtml() {
  S.mk = S.mk || (isDemo() ? 1 : liveRound());
  const r = S.mk, d = draft(), sl = slotsOf(r), n = sl.length, teams = [...new Set(sl.flatMap(x => [x.g.away, x.g.home]))].sort();
  const head = `<div class="sub-nav">${[1, 2, 3].map(x => `<button class="chip" data-mk="${x}" aria-pressed="${r === x}">Week ${x}: ${ROUNDS[x].name}</button>`).join('')}</div>
  <div class="note"><strong>This page doesn't submit anything.</strong> It checks your picks and writes the text for you to send Kenny. Wait until he texts everyone that picks are open. Week ${r} is due ${dl(r)}.</div>`;
  if (sl.length < ROUNDS[r].games * (r === 3 ? 2 : 1)) return head + `<div class="card"><div class="empty">Matchups for this round aren't set yet. The form opens here as soon as they are.</div></div>`;
  const opts = (cur, block) => `<option value="">Choose…</option>${teams.map(t => `<option value="${t}" ${cur === t ? 'selected' : ''} ${block(t) && cur !== t ? 'disabled' : ''}>${teamName(t)}</option>`).join('')}`;
  const used = t => SLOTS.filter(s => d.fantasy[s] === t).length;
  const block = s => t => used(t) >= (r === 3 ? 2 : 1) || (r === 3 && /^(RB|WR)/.test(s) && d.fantasy[slotGroup(s) + (s.endsWith('1') ? '2' : '1')] === t);
  const issues = [...(d.name ? [] : ['Add your name']), ...checkEntry(r, draftEntry(), draftBracket(), S.games, S.seeds)];
  const text = issues.length ? '' : picksToText(r, d.name, draftEntry(), draftBracket());
  const names = S.pool.entrants;
  return head + `<div class="card"><div class="card-b"><label style="max-width:280px">Your name${names.length ? `<select data-f="name"><option value="">Choose…</option>${names.map(x => `<option ${x === d.name ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<input data-f="name" value="${esc(d.name)}" autocomplete="name">`}</label></div></div>
  <div class="card"><div class="card-h"><h2>1. Fantasy roster</h2><span class="sub">${r === 3 ? 'Two spots from each team; RBs and WRs from different teams' : '8 different teams'}</span></div><div class="card-b"><div class="form">${SLOTS.map(s => `<label>${SLOT_NAMES[s]}<select data-slot="${s}">${opts(d.fantasy[s], block(s))}</select></label>`).join('')}<label>Tiebreaker: total points your roster scores<input type="number" inputmode="numeric" min="0" step="1" data-f="ft" value="${esc(d.ft)}"></label></div></div></div>
  <div class="card"><div class="card-h"><h2>2. Pick 'em against the spread</h2><span class="sub">Most confident pick gets ${n} points</span></div><div class="card-b">${sl.map(({g, h}) => {
    const k = gameKey(g) + h, l = lineFor(g, S.pool, !!h);
    const b = t => `<button class="chip" data-side="${k}" data-team="${t}" aria-pressed="${d.side[k] === t}">${esc(teamName(t))}</button>`;
    return `<div class="pick"><div class="cap">${h ? 'FIRST HALF: ' : r === 3 ? 'FINAL SCORE: ' : ''}${esc(lineTxt(l))} · ${when(g)}</div>${b(g.away)}${b(g.home)}<label>Points<select data-rank="${k}"><option value="">–</option>${Array.from({length:n}, (_, i) => n - i).map(v => `<option ${+d.rank[k] === v ? 'selected' : ''} ${Object.entries(d.rank).some(([q, w]) => q !== k && +w === v) ? 'disabled' : ''}>${v}</option>`).join('')}</select></label></div>`;
  }).join('')}<div class="form" style="margin-top:12px"><label>Tiebreaker: team that beats the spread by the most<select data-f="tbTeam">${opts(d.tbTeam, () => false)}</select></label><label>…and by how many points<input type="number" inputmode="decimal" min="0" step="0.5" data-f="tbPts" value="${esc(d.tbPts)}"></label></div>
  <p class="sub" style="margin-top:10px">Lines move. Only the closing Yahoo line at kickoff counts, whatever it says here.</p></div></div>
  ${r === 1 ? ['NFC', 'AFC'].map((c, i) => {
    const b = d.bracket[c], seed = S.seeds[c], ct = teams.filter(t => confOf(t) === c);
    const chips = (k, list, on, max) => `<div class="row">${list.map(t => `<button class="chip" data-br="${c}|${k}|${t}" aria-pressed="${on(t)}" ${!on(t) && max ? 'disabled' : ''}>${esc(teamName(t))}</button>`).join('') || '<span class="muted">Fill in the step above first</span>'}</div>`;
    const pool2 = [...(seed && b.wc.length ? [seed] : []), ...b.wc];
    return `<div class="card"><div class="card-h"><h2>${i + 3}. ${c} bracket</h2><span class="sub">Locked for the whole playoffs</span></div><div class="card-b"><h3 style="margin-top:0">Three Wild Card winners (1 point each)</h3>${chips('wc', ct, t => b.wc.includes(t), b.wc.length >= 3)}<h3>Two Divisional winners (2 points each)</h3>${chips('div', pool2, t => b.div.includes(t), b.div.length >= 2)}<h3>${c} champion (3 points)</h3>${chips('champ', b.div, t => b.champ === t, false)}<label style="max-width:280px;margin-top:14px">Tiebreaker: total points in the ${c} title game<input type="number" inputmode="numeric" min="0" step="1" data-br-total="${c}" value="${esc(b.total)}"></label></div></div>`;
  }).join('') : ''}
  <div class="card"><div class="card-h"><h2>Send it to Kenny</h2></div><div class="card-b">${issues.length ? `<p>Still to do:</p><ul>${issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>All picks check out. Text this to Kenny exactly as it is.</p><div class="row"><a class="btn go" href="sms:?&body=${encodeURIComponent(text)}">Open in Messages</a><button class="btn" id="copy">Copy text</button></div><pre id="out">${esc(text)}</pre>`}</div></div>`;
}

const RULES = () => `<div class="card"><div class="card-h"><h2>How it works</h2></div><div class="card-b">
  <p>Three contests hand out squares on a 100-square Super Bowl grid. All money in the pool, plus the winning auction bid, goes to the winners.</p>
  <div class="wrap"><table style="margin-top:12px"><thead><tr><th>Where squares come from</th><th class="n">Squares</th><th>Split</th></tr></thead><tbody>
  <tr><td>Free square for every entrant</td><td class="n">27</td><td>1 each, 27 entrants max</td></tr><tr><td>Fantasy</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Bracket</td><td class="n">24</td><td>8 / 3 / 1 in each conference</td></tr><tr><td>Pick 'em</td><td class="n">24</td><td>5 / 2 / 1 each week, 3 weeks</td></tr><tr><td>Auction</td><td class="n">1</td><td>Highest bid</td></tr></tbody></table></div></div></div>
  <div class="card"><div class="card-h"><h2>Key dates</h2><span class="sub">Pacific time</span></div><div class="card-b"><div class="note warn">These follow the NFL's published schedule, which runs a week later than the dates on the original rules sheet. Kenny's texts are the final word.</div><ul>
  ${S.pool.keyDates.map(([a, b]) => `<li><strong>${esc(a)}:</strong> ${esc(b)}</li>`).join('')}</ul></div></div>
  <div class="card"><div class="card-h"><h2>Fantasy</h2></div><div class="card-b"><ul><li>Each week pick NFL teams, not players, for QB, RB1, RB2, WR1, WR2, TE, Kicker and Defense/Special Teams.</li><li>Weeks 1 and 2: eight different teams. Week 3: two spots from each of the four teams, and never the same team at both RBs or both WRs.</li><li>You get the points that position puts on the scoreboard, whoever is playing it. Rushing touchdowns are 6. Passing touchdowns are 6 for the thrower and 6 for the receiver.</li><li>Kickers get field goals and extra points. Defense/Special Teams gets touchdowns and safeties only. Yards, catches, sacks and turnovers count for nothing.</li><li>Tiebreaker: closest to your roster's actual total, over or under.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Bracket</h2></div><div class="card-b"><ul><li>Before week 1, pick each conference's three Wild Card winners (1 point each), two Divisional winners (2 each) and champion (3).</li><li>Each pick has to come from teams you already advanced, plus the #1 seed from the Divisional round on. A bye earns nothing.</li><li>The NFC and AFC are separate contests. Brackets lock at the first kickoff.</li><li>Tiebreaker: closest to the total points in that conference's title game.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Pick 'em</h2></div><div class="card-b"><ul><li>Pick every game against the spread, ranked by confidence. Week 1 is worth 6 down to 1, weeks 2 and 3 are worth 4 down to 1.</li><li>Week 3 has two picks per game: first half and final score.</li><li>Only Yahoo's closing spread at kickoff counts.</li><li>Tiebreakers: which team beats the final-score spread by the most, then by how many points.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>Auction and payouts</h2></div><div class="card-b"><ul><li>The 100th square goes to the highest bid texted privately to Kenny. Earliest bid wins a tie. Pay within 24 hours or it goes to the runner-up.</li><li>1st quarter ${usd(250)}, halftime ${usd(700)}, 3rd quarter ${usd(250)}, end of game ${usd(1500)} plus the whole winning bid.</li></ul></div></div>
  <div class="card"><div class="card-h"><h2>How the site scores it</h2></div><div class="card-b"><p>The rules don't cover these cases, so the site makes a choice. Kenny can overrule any of them.</p><ul><li>Two-point conversions: 2 for the scorer's position, and on a pass 2 for the thrower's too.</li><li>A pick that lands exactly on the spread (a push) earns 0.</li><li>Fullbacks count as running backs.</li><li>A kick or punt return touchdown belongs to Defense/Special Teams, even if a receiver ran it back.</li><li>An offensive player who recovers his own team's fumble for a touchdown scores for his position.</li><li>If squares can't be split evenly after a tie, each person gets the same number of whole squares and the leftovers are co-owned.</li><li>The second pick 'em tiebreaker compares your number with how the team you named actually did.</li></ul></div></div>`;

function render() {
  const bar = $('#tabs');
  if (!bar.children.length) bar.innerHTML = TABS.map(([id, l]) => `<button class="tab" role="tab" data-tab="${id}">${l}</button>`).join('');
  [...bar.children].forEach(b => {
    const on = b.dataset.tab === S.tab;
    if (on && b.getAttribute('aria-selected') !== 'true') bar.scrollLeft = b.offsetLeft - bar.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
    b.setAttribute('aria-selected', on);
  });
  $('#view').innerHTML = (S.error ? `<div class="note bad">${esc(S.error)}</div>` : '') + V[S.tab]();
}
function go(tab) { S.tab = tab; history.replaceState(null, '', location.pathname + location.search + '#' + tab); render(); window.scrollTo(0, 0); }

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const D = b.dataset;
  if (D.tab) return go(D.tab);
  if (D.round) { S.round = +D.round; return render(); }
  if (D.mk) { S.mk = +D.mk; S.draft = null; return render(); }
  if (b.id === 'copy') { try { await navigator.clipboard.writeText($('#out').textContent); b.textContent = 'Copied'; } catch { getSelection().selectAllChildren($('#out')); b.textContent = 'Selected, now copy it'; } return; }
  const d = S.pool && draft();
  if (D.side) d.side[D.side] = D.team;
  else if (D.br) {
    const [c, k, t] = D.br.split('|'), x = d.bracket[c], flip = a => a.includes(t) ? a.filter(y => y !== t) : [...a, t];
    if (k === 'champ') x.champ = x.champ === t ? null : t; else x[k] = flip(x[k]);
    x.div = x.div.filter(y => x.wc.includes(y) || y === S.seeds[c]);      // dropping a team drops it from later rounds
    if (!x.div.includes(x.champ)) x.champ = null;
  } else return;
  store.set(dkey(), d); render();
});
document.addEventListener('change', e => {
  const t = e.target, D = t.dataset;
  if (t.id === 'me') { S.me = t.value; store.set('rsrm-me', S.me); return render(); }
  if (S.tab !== 'make') return;
  const d = draft();
  if (D.f) d[D.f] = t.value; else if (D.slot) d.fantasy[D.slot] = t.value; else if (D.rank) d.rank[D.rank] = t.value; else if (D.brTotal) d.bracket[D.brTotal].total = t.value; else return;
  if (D.f === 'name') { S.me = t.value; store.set('rsrm-me', S.me); }
  store.set(dkey(), d); render();
});

let timer;
async function refresh() {
  clearTimeout(timer);
  const first = !S.pool;
  try {
    S.pool = await loadPool();
    S.games = await loadGames(S.pool);
    if (!Object.keys(S.seeds).length) S.seeds = await loadTopSeeds(S.pool, S.games).catch(() => ({}));
    S.error = '';
    $('#updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  } catch (err) {
    console.error(err);
    S.error = S.pool ? "Couldn't reach ESPN for scores. Trying again shortly; what's below may be out of date." : "Couldn't load the pool. Refresh to try again.";
    $('#updated').textContent = 'Update failed';
  }
  if (S.pool) {
    S.scored = scoreAll(S.pool, S.games);
    if (first) { S.round = liveRound(); const h = location.hash.slice(1); if (V[h]) S.tab = h; }
    const typing = !first && S.tab === 'make';
    if (!typing) { const y = scrollY; render(); if (!first) scrollTo(0, y); }
  } else $('#view').innerHTML = `<div class="note bad">${esc(S.error)}</div>`;
  const live = S.games.some(g => g.state === 'in');
  $('#live').hidden = !live;
  timer = setTimeout(refresh, live ? 60000 : 300000);
}
$('#demo').hidden = !isDemo();
refresh();
