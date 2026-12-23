// RSRM Playoff Pool: rules, scoring and ESPN data. No page code in here.
'use strict';

const TEAMS = {
  ARI:['Cardinals','NFC'],ATL:['Falcons','NFC'],BAL:['Ravens','AFC'],BUF:['Bills','AFC'],CAR:['Panthers','NFC'],CHI:['Bears','NFC'],
  CIN:['Bengals','AFC'],CLE:['Browns','AFC'],DAL:['Cowboys','NFC'],DEN:['Broncos','AFC'],DET:['Lions','NFC'],GB:['Packers','NFC'],
  HOU:['Texans','AFC'],IND:['Colts','AFC'],JAX:['Jaguars','AFC'],KC:['Chiefs','AFC'],LAC:['Chargers','AFC'],LAR:['Rams','NFC'],
  LV:['Raiders','AFC'],MIA:['Dolphins','AFC'],MIN:['Vikings','NFC'],NE:['Patriots','AFC'],NO:['Saints','NFC'],NYG:['Giants','NFC'],
  NYJ:['Jets','AFC'],PHI:['Eagles','NFC'],PIT:['Steelers','AFC'],SEA:['Seahawks','NFC'],SF:['49ers','NFC'],TB:['Buccaneers','NFC'],
  TEN:['Titans','AFC'],WSH:['Commanders','NFC'],
};
const SLOTS = ['QB','RB1','RB2','WR1','WR2','TE','K','DST'];
const SLOT_NAMES = {QB:'QB',RB1:'RB1',RB2:'RB2',WR1:'WR1',WR2:'WR2',TE:'TE',K:'Kicker',DST:'Def/ST'};
const slotGroup = s => s.replace(/\d$/, '');
const ROUNDS = {
  1:{name:'Wild Card', games:6}, 2:{name:'Divisional', games:4}, 3:{name:'Conf. Championships', games:2}, 4:{name:'Super Bowl', games:1},
};
const WEEK_PLACES = [5,2,1];
const BRACKET_PLACES = [8,3,1];
const PAYOUTS = [
  {key:'q1', label:'1st Quarter', amt:250}, {key:'q2', label:'Halftime', amt:700},
  {key:'q3', label:'3rd Quarter', amt:250}, {key:'q4', label:'End of Game', amt:1500},
];
const teamName = t => TEAMS[t] ? TEAMS[t][0] : (t || 'TBD');
const confOf = t => TEAMS[t] ? TEAMS[t][1] : null;
const gameKey = g => `${g.away}@${g.home}`;

// ── Fantasy: turn ESPN scoring plays into points per team + position ─────────
// Rulings baked in here are listed on the Rules tab under "How the site scores it".
function parsePlays(plays, away, home) {
  let pa = 0, ph = 0;
  const credits = [], odd = [];
  for (const p of plays) {
    const da = p.a - pa, dh = p.h - ph; pa = p.a; ph = p.h;
    const text = (p.text || '').trim(), type = p.type || '';
    const gainer = dh > da ? home : away;
    const add = (team, pts, slot, who, rule) => credits.push({team, pts, slot, who, rule, text});

    if (/safety/i.test(text) || /safety/i.test(type) || /defensive pat|defensive (two|2)-?p/i.test(text)) {
      add(gainer, 2, 'DST');
      if (Math.max(da, dh) !== 2) odd.push(text);
      continue;
    }
    const team = p.team;
    const gain = team === home ? dh : da, oppGain = team === home ? da : dh;
    const opp = team === home ? away : home;

    if (/field goal/i.test(text) && !/block|return/i.test(text)) {
      add(team, 3, 'K');
      if (gain !== 3) odd.push(text);
      continue;
    }

    // Touchdown
    let m, real = 6;
    const main = text.replace(/\s*\([^()]*\)\s*$/, '');
    const conv = (text.match(/\(([^()]*)\)\s*$/) || [])[1] || '';
    if ((m = main.match(/^(.+?) (?:-?\d+) Yd pass from (.+)$/i))) {
      add(team, 6, null, m[1], 'offense'); add(team, 6, null, m[2], 'offense');
    } else if ((m = main.match(/^(.+?) (?:-?\d+) Yd (?:Rush|Run)$/i))) {
      add(team, 6, null, m[1], 'offense');
    } else if (/fumble/i.test(main + type) && !/kick|punt/i.test(main + type) &&
               (m = main.match(/^(?:.*Fumble )?(.+?) (?:(?:-?\d+) Yd )?Fumble (?:Recovery|Return)/i))) {
      add(team, 6, null, m[1], 'fumble');       // offense recovering its own fumble scores for that position
    } else {
      add(team, 6, 'DST');                      // interception, kick/punt return, blocked kick
    }
    if (/two-point|2-?pt/i.test(conv) && !/failed/i.test(conv)) {
      real += 2;
      if ((m = conv.match(/^(.+?) Pass to (.+?) for /i))) {
        add(team, 2, null, m[2], 'offense'); add(team, 2, null, m[1], 'offense');
      } else if ((m = conv.match(/^(.+?) (?:Run|Rush) for /i))) add(team, 2, null, m[1], 'offense');
    } else if ((/kick\s*$/i.test(conv) && !/block|fail|miss/i.test(conv)) || (!conv && gain === 7)) {
      add(team, 1, 'K'); real += 1;
    }
    if (oppGain === 2) add(opp, 2, 'DST');      // failed two-point try run back
    if (gain !== real) odd.push(text);
  }
  return {credits, odd};
}

const normName = n => n.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '');
function findAthlete(name, athletes, team) {
  const n = normName(name);
  const mine = athletes.filter(a => !team || !a.team || a.team === team);
  let hit = mine.filter(a => normName(a.name) === n);
  if (!hit.length) {                            // e.g. "Kenneth Gainwell" vs "Kenny Gainwell"
    const w = s => s.replace(/\b(Jr|Sr|II|III|IV|V)\b\.?/g, '').trim().split(/\s+/);
    const last = normName(w(name).slice(-1)[0]), ini = name[0].toLowerCase();
    hit = mine.filter(a => normName(w(a.name).slice(-1)[0]) === last && a.name[0].toLowerCase() === ini);
  }
  return hit.length === 1 ? hit[0] : null;
}
const POS_GROUP = {QB:'QB',RB:'RB',FB:'RB',HB:'RB',WR:'WR',TE:'TE'};

// Give each credit its slot once positions are known. posOf(name, team) -> ESPN position or null.
function assignSlots(credits, posOf) {
  const unknown = [];
  for (const c of credits) {
    if (c.slot) continue;
    const pos = posOf(c.who, c.team), g = POS_GROUP[pos];
    if (g) c.slot = g;
    else if (c.rule === 'fumble' && pos) c.slot = 'DST';
    else if (!pos) { c.slot = '?'; unknown.push(c); }
    else c.slot = 'none';                       // lineman or defender on offense: no fantasy slot
  }
  return unknown;
}

// ── Lines ────────────────────────────────────────────────────────────────────
// A line is {fav:'BUF', pts:3.5}; pts 0 is a pick'em. Yahoo lines come from pool.json.
function parseEspnLine(details) {
  if (!details) return null;
  if (/^(even|pk|pick)/i.test(details)) return {fav:null, pts:0};
  const m = details.match(/^([A-Z]{2,3})\s*-(\d+(?:\.\d+)?)$/);
  return m ? {fav:m[1], pts:+m[2]} : null;
}
function lineFor(g, pool, half) {
  const o = (pool.lines && pool.lines[gameKey(g)]) || {};
  const y = half ? o.half : o.full;
  if (y && y.pts != null) return {...y, official:true};
  if (!half && g.espnLine) return {...g.espnLine, official:false};
  return null;
}
const sum = a => a.reduce((x, y) => x + y, 0);
const halfDone = g => g.done || g.period >= 3 || g.halftime;
// Points a team beat the spread by. Positive covers, 0 is a push.
function coverMargin(g, team, line, half) {
  if (!g || !line || g.state === 'pre') return null;
  const a = half ? sum(g.aq.slice(0, 2)) : g.as, h = half ? sum(g.hq.slice(0, 2)) : g.hs;
  const diff = team === g.home ? h - a : a - h;
  return diff + (line.pts === 0 ? 0 : line.fav === team ? -line.pts : line.pts);
}

// ── Ranking and squares ──────────────────────────────────────────────────────
// Rows still level after tiebreakers pool the squares for the places they cover.
// Each gets as many whole squares as divide evenly; leftovers are co-owned.
function rankAndAward(rows, places, cmp) {
  rows.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  const tokens = [];
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && cmp(rows[i], rows[j]) === 0) j++;
    const pot = sum(places.slice(i, j)), n = j - i, group = rows.slice(i, j);
    group.forEach(r => { r.rank = i + 1; r.tied = n > 1; r.squares = pot / n; });
    const each = Math.floor(pot / n);
    group.forEach(r => { for (let k = 0; k < each; k++) tokens.push(r.name); });
    for (let k = 0; k < pot - each * n; k++) tokens.push(group.map(r => r.name));
    i = j;
  }
  return tokens;
}
const stateOf = (games, need) => {
  const started = games.some(g => g.state !== 'pre');
  return !started ? 'pre' : games.length >= need && games.every(g => g.done) ? 'final' : 'live';
};
const closer = (a, b) => (a == null ? 1e9 : a) - (b == null ? 1e9 : b);

function scoreFantasy(round, pool, games) {
  const rg = games.filter(g => g.round === round && g.away && g.home);
  const pts = {};
  rg.forEach(g => (g.credits || []).forEach(c => { const k = c.team + ':' + c.slot; pts[k] = (pts[k] || 0) + c.pts; }));
  const picks = (pool.picks || {})[round] || {};
  const rows = Object.entries(picks).filter(([, p]) => p.fantasy).map(([name, p]) => {
    const slots = SLOTS.map(s => ({slot:s, team:p.fantasy[s], pts:pts[p.fantasy[s] + ':' + slotGroup(s)] || 0}));
    const total = sum(slots.map(s => s.pts));
    return {name, slots, total, tb:p.fantasyTotal, off:p.fantasyTotal == null ? null : Math.abs(p.fantasyTotal - total)};
  });
  const state = stateOf(rg, ROUNDS[round].games);
  const tokens = rankAndAward(rows, WEEK_PLACES, (a, b) => b.total - a.total || closer(a.off, b.off));
  return {id:'F' + round, kind:'fantasy', round, label:`Fantasy: ${ROUNDS[round].name}`, state, rows, tokens, pts, games:rg};
}

function scorePickem(round, pool, games) {
  const rg = games.filter(g => g.round === round && g.away && g.home);
  const n = round === 3 ? rg.length * 2 : rg.length;
  const picks = (pool.picks || {})[round] || {};
  let state = stateOf(rg, ROUNDS[round].games);
  const missing = rg.filter(g => !(lineFor(g, pool) || {}).official || (round === 3 && !lineFor(g, pool, true)));
  const provisional = state === 'final' && missing.length > 0;
  if (provisional) state = 'live';
  const allDone = rg.length >= ROUNDS[round].games && rg.every(g => g.done);
  const margins = {};
  rg.forEach(g => [g.away, g.home].forEach(t => { margins[t] = coverMargin(g, t, lineFor(g, pool)); }));
  const best = Math.max(...Object.values(margins).filter(v => v != null));
  const rows = Object.entries(picks).filter(([, p]) => p.pickem).map(([name, p]) => {
    const list = p.pickem.map((tok, i) => {
      if (!tok) return {team:'-', worth:0, margin:null, settled:false, res:'', pts:0};   // pick never sent
      const [team, h] = tok.split(':'), half = h === '1H';
      const g = rg.find(x => x.away === team || x.home === team);
      const worth = (ROUNDS[round].games * (round === 3 ? 2 : 1)) - i;
      const mar = g ? coverMargin(g, team, lineFor(g, pool, half), half) : null;
      const settled = g && mar != null && (half ? halfDone(g) : g.done);
      const res = mar == null ? '' : mar > 0 ? 'win' : mar < 0 ? 'loss' : 'push';
      return {team, half, worth, margin:mar, settled:!!settled, res, pts:settled && res === 'win' ? worth : 0};
    });
    const tbMargin = allDone && p.tbTeam ? margins[p.tbTeam] : null;
    return {name, list, total:sum(list.map(x => x.pts)), tbTeam:p.tbTeam, tbPts:p.tbPts,
      tbHit:allDone && tbMargin != null && tbMargin === best ? 1 : 0,
      off:tbMargin != null && p.tbPts != null ? Math.abs(p.tbPts - tbMargin) : null};
  });
  const tokens = rankAndAward(rows, WEEK_PLACES, (a, b) => b.total - a.total || b.tbHit - a.tbHit || closer(a.off, b.off));
  return {id:'P' + round, kind:'pickem', round, label:`Pick 'Em: ${ROUNDS[round].name}`, state, provisional, rows, tokens, games:rg, n, margins, best, allDone};
}

function scoreBracket(conf, pool, games) {
  const cg = games.filter(g => g.round <= 3 && confOf(g.away) === conf);
  const won = r => cg.filter(g => g.round === r && g.done).map(g => g.as > g.hs ? g.away : g.home);
  const out = new Set(cg.filter(g => g.done).map(g => g.as > g.hs ? g.home : g.away));
  const w = {1:won(1), 2:won(2), 3:won(3)};
  const title = cg.find(g => g.round === 3 && g.done);
  const total = title ? title.as + title.hs : null;
  const mark = (t, r) => w[r].includes(t) ? 'win' : out.has(t) ? 'loss' : '';
  const rows = Object.entries(pool.brackets || {}).filter(([, b]) => b[conf]).map(([name, all]) => {
    const b = all[conf], picks = {1:b.wc || [], 2:b.div || [], 3:b.champ ? [b.champ] : []};
    let pts = 0, max = 0;
    const marks = {};
    for (const r of [1, 2, 3]) marks[r] = picks[r].map(t => {
      const m = mark(t, r); if (m === 'win') pts += r; if (m !== 'loss') max += r; return {team:t, m};
    });
    return {name, marks, total:pts, max, tb:b.total, off:total != null && b.total != null ? Math.abs(b.total - total) : null};
  });
  const wc = cg.filter(g => g.round === 1);
  const state = title ? 'final' : wc.some(g => g.state !== 'pre') ? 'live' : 'pre';
  const tokens = rankAndAward(rows, BRACKET_PLACES, (a, b) => b.total - a.total || closer(a.off, b.off));
  return {id:'B' + conf, kind:'bracket', conf, label:`${conf} Bracket`, state, rows, tokens, titleTotal:total};
}

function scoreAll(pool, games) {
  const comps = [];
  for (const r of [1, 2, 3]) comps.push(scoreFantasy(r, pool, games), scorePickem(r, pool, games));
  comps.push(scoreBracket('NFC', pool, games), scoreBracket('AFC', pool, games));
  const by = Object.fromEntries(comps.map(c => [c.id, c]));
  const auction = pool.auction && pool.auction.winner ? pool.auction : null;
  const standings = (pool.entrants || []).map(name => {
    const s = {name, free:1, fantasy:0, bracket:0, pickem:0, auction:auction && auction.winner === name ? 1 : 0, live:0};
    for (const c of comps) {
      if (c.state === 'pre') continue;
      const row = c.rows.find(r => r.name === name); if (!row) continue;
      if (c.state === 'final') s[c.kind] += row.squares; else s.live += row.squares;
    }
    s.locked = s.free + s.fantasy + s.bracket + s.pickem + s.auction;
    s.total = s.locked + s.live;
    return s;
  }).sort((a, b) => b.total - a.total || b.locked - a.locked || a.name.localeCompare(b.name));
  return {comps, by, standings, auction};
}

// Everything that goes on the grid: a name owns a square alone, an array co-owns it.
function gridTokens(pool, scored) {
  const t = [...(pool.entrants || [])];
  scored.comps.forEach(c => { if (c.state === 'final') t.push(...c.tokens); });
  if (scored.auction) t.push(scored.auction.winner);
  return t;
}

// ── Super Bowl grid ──────────────────────────────────────────────────────────
function superBowl(pool, games, scored) {
  const g = games.find(x => x.round === 4 && x.away && x.home);
  const grid = pool.grid || {};
  const bonus = scored.auction ? +scored.auction.amount || 0 : 0;
  const pots = PAYOUTS.map(p => ({...p, amt:p.amt + (p.key === 'q4' ? bonus : 0)}));
  const res = {game:g, pots, grid, hits:[]};
  if (!g || g.state === 'pre') return res;
  const afcHome = confOf(g.home) === 'AFC';
  const A = afcHome ? g.hq : g.aq, N = afcHome ? g.aq : g.hq;
  const finals = afcHome ? [g.hs, g.as] : [g.as, g.hs];
  pots.forEach((p, i) => {
    const done = i === 3 ? g.done : g.done || g.period > i + 1 || (i === 1 && g.halftime);
    const current = !done && g.period === (i === 3 ? Math.max(4, g.period) : i + 1);
    if (!done && !current) return;
    const afc = i === 3 || current ? finals[0] : sum(A.slice(0, i + 1));
    const nfc = i === 3 || current ? finals[1] : sum(N.slice(0, i + 1));
    const hit = {...p, afc, nfc, done};
    if (grid.afc && grid.nfc && grid.cells) {
      hit.row = grid.afc.indexOf(afc % 10); hit.col = grid.nfc.indexOf(nfc % 10);
      hit.owner = (grid.cells[hit.row] || [])[hit.col];
    }
    res.hits.push(hit);
  });
  return res;
}

// ── Pick checking, and the text people send Kenny ────────────────────────────
function checkFantasy(round, f, playing) {
  const e = [];
  const used = SLOTS.map(s => f[s]).filter(Boolean);
  if (used.length < 8) e.push(`Fantasy: ${8 - used.length} spot${used.length === 7 ? '' : 's'} still empty`);
  used.forEach(t => { if (playing.length && !playing.includes(t)) e.push(`Fantasy: ${t} isn't playing this round`); });
  const count = {}; used.forEach(t => { count[t] = (count[t] || 0) + 1; });
  if (round < 3) Object.entries(count).forEach(([t, n]) => { if (n > 1) e.push(`Fantasy: ${teamName(t)} used ${n} times (one spot per team)`); });
  else {
    Object.entries(count).forEach(([t, n]) => { if (n > 2) e.push(`Fantasy: ${teamName(t)} used ${n} times (exactly two spots per team)`); });
    if (used.length === 8 && Object.keys(count).length !== 4) e.push('Fantasy: take exactly two spots from each of the 4 teams');
    for (const g of ['RB', 'WR']) if (f[g + '1'] && f[g + '1'] === f[g + '2']) e.push(`Fantasy: ${g}1 and ${g}2 can't be the same team`);
  }
  return e;
}
function checkPickem(round, list, games) {
  const e = [], rg = games.filter(g => g.round === round && g.away && g.home);
  const need = ROUNDS[round].games * (round === 3 ? 2 : 1);
  const seen = {};
  (list || []).filter(Boolean).forEach(tok => {
    const [t, h] = tok.split(':'), g = rg.find(x => x.away === t || x.home === t);
    if (rg.length && !g) return e.push(`Pick 'em: ${t} isn't playing this round`);
    const k = (g ? gameKey(g) : t) + (h || '');
    if (seen[k]) e.push(`Pick 'em: two picks on the same game (${g ? gameKey(g) : t}${h ? ' ' + h : ''})`);
    seen[k] = 1;
  });
  const n = (list || []).filter(Boolean).length;
  if (n !== need) e.push(`Pick 'em: ${n} of ${need} picks made`);
  return e;
}
function checkBracket(conf, b, topSeed) {
  const e = [], wc = b.wc || [], div = b.div || [];
  if (wc.length !== 3) e.push(`${conf} bracket: pick 3 Wild Card winners (${wc.length} so far)`);
  if (div.length !== 2) e.push(`${conf} bracket: pick 2 Divisional winners (${div.length} so far)`);
  if (topSeed && wc.includes(topSeed)) e.push(`${conf} bracket: ${topSeed} has the bye, so it can't win a Wild Card game`);
  if (topSeed) div.forEach(t => { if (!wc.includes(t) && t !== topSeed) e.push(`${conf} bracket: ${t} must be the #1 seed or one of your Wild Card winners`); });
  if (!b.champ) e.push(`${conf} bracket: pick a champion`);
  else if (!div.includes(b.champ)) e.push(`${conf} bracket: your champion must be one of your Divisional winners`);
  if (b.total == null) e.push(`${conf} bracket: add your title-game total points`);
  [...wc, ...div, b.champ].filter(Boolean).forEach(t => { if (confOf(t) !== conf) e.push(`${conf} bracket: ${t} isn't an ${conf} team`); });
  return e;
}
function checkEntry(round, p, b, games, topSeeds) {
  const playing = games.filter(g => g.round === round && g.away && g.home).flatMap(g => [g.away, g.home]);
  const e = [...checkFantasy(round, p.fantasy || {}, playing)];
  if (p.fantasyTotal == null) e.push('Fantasy: add your tiebreaker (total points your roster will score)');
  e.push(...checkPickem(round, p.pickem, games));
  if (!p.tbTeam) e.push("Pick 'em: add the tiebreaker team");
  if (p.tbPts == null) e.push("Pick 'em: add the tiebreaker points");
  if (round === 1) for (const c of ['NFC', 'AFC']) e.push(...checkBracket(c, (b || {})[c] || {}, (topSeeds || {})[c]));
  return e;
}

function picksToText(round, name, p, b) {
  const need = p.pickem.length;
  const L = [`RSRM PICKS - WEEK ${round} (${ROUNDS[round].name})`, `Name: ${name}`, '', 'FANTASY'];
  SLOTS.forEach(s => L.push(`${s}: ${p.fantasy[s]}`));
  L.push(`Roster total: ${p.fantasyTotal}`, '', "PICK 'EM");
  p.pickem.forEach((t, i) => L.push(`${need - i} pts: ${t.replace(':1H', ' 1H')}`));
  L.push(`Best vs spread: ${p.tbTeam} by ${p.tbPts}`);
  if (round === 1) for (const c of ['NFC', 'AFC']) {
    const x = b[c]; L.push('', `${c} BRACKET`, `Wild Card: ${x.wc.join(', ')}`, `Divisional: ${x.div.join(', ')}`, `Champion: ${x.champ}`, `Title game total: ${x.total}`);
  }
  return L.join('\n');
}
// Reads one or many pasted texts. Unreadable lines are reported, never guessed.
function textToPicks(txt) {
  const out = []; let cur = null, conf = null;
  const teams = s => (s.toUpperCase().match(/\b[A-Z]{2,3}\b/g) || []).filter(t => TEAMS[t]);
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim(); let m;
    if (!line) continue;
    if ((m = line.match(/RSRM PICKS\W+WEEK (\d)/i))) { cur = {round:+m[1], name:'', picks:{fantasy:{}, pickem:[]}, bracket:{}, bad:[]}; out.push(cur); conf = null; continue; }
    if (!cur) continue;
    if ((m = line.match(/^Name:\s*(.+)$/i))) cur.name = m[1].trim();
    else if (/^FANTASY$/i.test(line) || /^PICK\W*EM$/i.test(line)) conf = null;
    else if ((m = line.match(/^(NFC|AFC) BRACKET$/i))) { conf = m[1].toUpperCase(); cur.bracket[conf] = {}; }
    else if ((m = line.match(/^(QB|RB1|RB2|WR1|WR2|TE|K|DST):\s*(\w+)$/i)) && TEAMS[m[2].toUpperCase()]) cur.picks.fantasy[m[1].toUpperCase()] = m[2].toUpperCase();
    else if ((m = line.match(/^Roster total:\s*(\d+)$/i))) cur.picks.fantasyTotal = +m[1];
    else if ((m = line.match(/^(\d) pts?:\s*(\w+)( 1H)?$/i)) && TEAMS[m[2].toUpperCase()]) {
      const need = ROUNDS[cur.round].games * (cur.round === 3 ? 2 : 1);
      cur.picks.pickem[need - m[1]] = m[2].toUpperCase() + (m[3] ? ':1H' : '');
    }
    else if ((m = line.match(/^Best vs spread:\s*(\w+) by (-?\d+(?:\.\d+)?)$/i)) && TEAMS[m[1].toUpperCase()]) { cur.picks.tbTeam = m[1].toUpperCase(); cur.picks.tbPts = +m[2]; }
    else if (conf && (m = line.match(/^Wild Card:(.+)$/i))) cur.bracket[conf].wc = teams(m[1]);
    else if (conf && (m = line.match(/^Divisional:(.+)$/i))) cur.bracket[conf].div = teams(m[1]);
    else if (conf && (m = line.match(/^Champion:(.+)$/i))) cur.bracket[conf].champ = teams(m[1])[0];
    else if (conf && (m = line.match(/^Title game total:\s*(\d+)$/i))) cur.bracket[conf].total = +m[1];
    else cur.bad.push(line);
  }
  return out;
}

// ── ESPN ─────────────────────────────────────────────────────────────────────
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/';
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
};
function roundOf(ev) {
  const h = (((ev.competitions[0].notes || [])[0]) || {}).headline || '';
  return /super bowl/i.test(h) ? 4 : /wild card/i.test(h) ? 1 : /divisional/i.test(h) ? 2 : /championship/i.test(h) ? 3 : 0;
}
function toGame(ev) {
  const round = roundOf(ev); if (!round) return null;
  const c = ev.competitions[0], st = ev.status || {}, ty = st.type || {};
  const side = w => c.competitors.find(x => x.homeAway === w);
  const a = side('away'), h = side('home'), ab = x => TEAMS[x.team.abbreviation] ? x.team.abbreviation : null;
  const q = x => (x.linescores || []).map(l => +l.value || 0);
  const od = (c.odds || []).find(Boolean);
  return {id:ev.id, round, kickoff:ev.date, timeSet:c.timeValid !== false, away:ab(a), home:ab(h), as:+a.score || 0, hs:+h.score || 0, aq:q(a), hq:q(h),
    state:ty.state || 'pre', done:!!ty.completed, period:st.period || 0, halftime:ty.name === 'STATUS_HALFTIME',
    detail:ty.shortDetail || '', espnLine:od ? parseEspnLine(od.details) : null};
}
async function positionOf(id) {
  const cache = store.get('rsrm-pos') || {};
  if (cache[id]) return cache[id];
  const d = await getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}`);
  const pos = d.athlete && d.athlete.position && d.athlete.position.abbreviation;
  if (pos) { const c = store.get('rsrm-pos') || {}; c[id] = pos; store.set('rsrm-pos', c); }
  return pos || null;
}
async function rosterAthletes(team) {
  const d = await getJSON(`${ESPN}teams/${team.toLowerCase()}/roster`);
  return d.athletes.flatMap(g => g.items.map(a => ({id:a.id, name:a.displayName, team, pos:a.position && a.position.abbreviation})));
}
// Adds fantasy credits (and ESPN's closing line) to a game that has kicked off.
async function addDetail(g, overrides) {
  const key = 'rsrm-g2-' + g.id;
  let d = g.done ? store.get(key) : null;
  if (!d || d.as !== g.as || d.hs !== g.hs) {
    const s = await getJSON(`${ESPN}summary?event=${g.id}`);
    const plays = (s.scoringPlays || []).map(p => ({team:p.team && p.team.abbreviation, type:(p.type || {}).text || '', text:p.text || '', a:p.awayScore, h:p.homeScore}));
    const seen = {}, ath = [];
    ((s.boxscore || {}).players || []).forEach(t => t.statistics.forEach(x => x.athletes.forEach(({athlete:a}) => {
      if (!seen[a.id]) { seen[a.id] = 1; ath.push({id:a.id, name:a.displayName, team:t.team.abbreviation}); }
    })));
    const {credits, odd} = parsePlays(plays, g.away, g.home);
    const pos = {};
    for (const c of credits.filter(x => !x.slot)) {
      const k = c.team + '|' + c.who; if (k in pos) continue;
      let a = findAthlete(c.who, ath, c.team);
      if (!a) a = findAthlete(c.who, await rosterAthletes(c.team).catch(() => []), c.team);
      pos[k] = a ? a.pos || await positionOf(a.id).catch(() => null) : null;
    }
    const last = plays[plays.length - 1];
    const line = ((s.pickcenter || []).find(x => x.details) || {}).details;
    d = {as:g.as, hs:g.hs, credits, odd, pos, line:parseEspnLine(line), behind:last ? last.a !== g.as || last.h !== g.hs : g.as + g.hs > 0};
    if (g.done && !d.behind && Object.values(pos).every(Boolean)) store.set(key, d);
  }
  g.credits = d.credits.map(c => ({...c}));
  const pos = (who, team) => (overrides || {})[who] || d.pos[team + '|' + who];
  g.unknown = assignSlots(g.credits, pos).map(c => c.who);
  g.odd = d.odd; g.behind = d.behind;
  if (d.line) g.espnLine = d.line;
}
async function loadGames(pool) {
  const season = pool.season;
  const weeks = await Promise.all([1, 2, 3, 4, 5].map(w => getJSON(`${ESPN}scoreboard?seasontype=3&week=${w}&dates=${season}`)
    .catch(e => { if (w <= 3) throw e; return {events:[]}; })));     // the Super Bowl is week 4 or 5 depending on the season
  const seen = {}, games = [];
  weeks.forEach(d => (d.events || []).forEach(ev => { const g = toGame(ev); if (g && !seen[g.id]) { seen[g.id] = 1; games.push(g); } }));
  games.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  await Promise.all(games.filter(g => g.state !== 'pre' && g.round < 4 && g.away && g.home).map(g => addDetail(g, pool.positions).catch(e => { console.warn(e); g.failed = true; })));
  return games;
}
// #1 seeds: the two teams with a bye. Only trusted once all six Wild Card matchups are set.
async function loadTopSeeds(pool, games) {
  if (pool.topSeeds) return pool.topSeeds;
  const wc = games.filter(g => g.round === 1 && g.away && g.home);
  if (wc.length < 6) return {};
  const d = await getJSON(`https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=${pool.season}`);
  const out = {}, playing = new Set(wc.flatMap(g => [g.away, g.home]));
  d.children.forEach(c => {
    const e = c.standings.entries.find(x => x.stats.some(s => s.name === 'playoffSeed' && +s.value === 1));
    if (e && !playing.has(e.team.abbreviation)) out[c.abbreviation] = e.team.abbreviation;
  });
  return out;
}
const isDemo = () => new URLSearchParams(location.search).has('demo');
const loadPool = () => getJSON(`data/${isDemo() ? 'demo' : 'pool'}.json?t=${Date.now()}`);
