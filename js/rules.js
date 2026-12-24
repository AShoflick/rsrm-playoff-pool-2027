// RSRM Playoff Pool: rules, legality checks and scoring. No page or network code,
// because the backend runs this same file.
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
// A line is {fav:'BUF', pts:3.5}; pts 0 is a pick'em. ESPN's full-game line is used automatically.
// A line the commissioner enters wins over it. ESPN has no first-half lines, so week 3's are always entered.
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
  const missing = rg.filter(g => !lineFor(g, pool) || (round === 3 && !lineFor(g, pool, true)));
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
function checkBracket(conf, b, topSeed, games) {
  const e = [], wc = b.wc || [], div = b.div || [];
  if (wc.length !== 3) e.push(`${conf} bracket: pick 3 Wild Card winners (${wc.length} so far)`);
  if (div.length !== 2) e.push(`${conf} bracket: pick 2 Divisional winners (${div.length} so far)`);
  if (new Set(wc).size < wc.length || new Set(div).size < div.length) e.push(`${conf} bracket: the same team is picked twice in one round`);
  games.filter(g => g.round === 1 && g.away && wc.includes(g.away) && wc.includes(g.home)).forEach(g => e.push(`${conf} bracket: ${teamName(g.away)} and ${teamName(g.home)} play each other, so only one can win`));
  if (topSeed && wc.includes(topSeed)) e.push(`${conf} bracket: ${topSeed} has the bye, so it can't win a Wild Card game`);
  if (topSeed) div.forEach(t => { if (!wc.includes(t) && t !== topSeed) e.push(`${conf} bracket: ${t} must be the #1 seed or one of your Wild Card winners`); });
  if (!b.champ) e.push(`${conf} bracket: pick a champion`);
  else if (!div.includes(b.champ)) e.push(`${conf} bracket: your champion must be one of your Divisional winners`);
  if (b.total == null) e.push(`${conf} bracket: add your title-game total points`);
  [...wc, ...div, b.champ].filter(Boolean).forEach(t => { if (confOf(t) !== conf) e.push(`${conf} bracket: ${t} isn't an ${conf} team`); });
  const field = games.filter(g => g.round === 1 && g.away && g.home).flatMap(g => [g.away, g.home]);
  if (field.length) wc.forEach(t => { if (!field.includes(t) && t !== topSeed) e.push(`${conf} bracket: ${t} isn't in the Wild Card round`); });
  return e;
}
function checkEntry(round, p, b, games, topSeeds) {
  const playing = games.filter(g => g.round === round && g.away && g.home).flatMap(g => [g.away, g.home]);
  const e = [...checkFantasy(round, p.fantasy || {}, playing)];
  if (p.fantasyTotal == null) e.push('Fantasy: add your tiebreaker (total points your roster will score)');
  e.push(...checkPickem(round, p.pickem, games));
  if (!p.tbTeam) e.push("Pick 'em: add the tiebreaker team");
  if (p.tbPts == null) e.push("Pick 'em: add the tiebreaker points");
  if (round === 1) for (const c of ['NFC', 'AFC']) e.push(...checkBracket(c, (b || {})[c] || {}, (topSeeds || {})[c], games));
  return e;
}

// Rebuilds an entry from scratch so nothing unexpected is ever stored.
function cleanEntry(round, p, b) {
  p = p || {}; b = b || {};
  const team = t => typeof t === 'string' && Object.keys(TEAMS).includes(t) ? t : null;
  const num = (v, max, step) => typeof v === 'number' && isFinite(v) && v >= 0 && v <= max && Number.isInteger(v / step) ? v : null;
  const list = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []);
  const f = p.fantasy || {}, picks = {fantasy:{}, fantasyTotal:num(p.fantasyTotal, 999, 1),
    pickem:list(p.pickem, 7).map(t => { const [x, h] = String(t || '').split(':'); return team(x) && (!h || (round === 3 && h === '1H')) ? x + (h ? ':1H' : '') : null; }),
    tbTeam:team(p.tbTeam), tbPts:num(p.tbPts, 99, 0.5)};
  SLOTS.forEach(s => { if (team(f[s])) picks.fantasy[s] = f[s]; });
  if (round !== 1) return {picks, bracket:null};
  const bracket = {};
  for (const c of ['NFC', 'AFC']) {
    const x = b[c] || {};
    bracket[c] = {wc:list(x.wc, 4).map(team).filter(Boolean), div:list(x.div, 3).map(team).filter(Boolean), champ:team(x.champ), total:num(x.total, 999, 1)};
  }
  return {picks, bracket};
}

// ── Reading ESPN's schedule (used by the page and the backend) ───────────────
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/';
const STANDINGS = 'https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=';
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
// #1 seeds: the two teams with a bye. Only trusted once all six Wild Card matchups are set.
function seedsFrom(standings, games) {
  const wc = games.filter(g => g.round === 1 && g.away && g.home), out = {}, playing = new Set(wc.flatMap(g => [g.away, g.home]));
  if (wc.length < 6) return out;
  standings.children.forEach(c => {
    const e = c.standings.entries.find(x => x.stats.some(s => s.name === 'playoffSeed' && +s.value === 1));
    if (e && !playing.has(e.team.abbreviation)) out[c.abbreviation] = e.team.abbreviation;
  });
  return out;
}

// ── When a week is open ──────────────────────────────────────────────────────
// waiting: matchups not set. open: taking picks, from the moment they are. closed: Kenny paused it. locked: too late, picks go public.
// Locks at the due date or first kickoff, whichever is first. A due date more than
// four days before kickoff can't be real (no matchups yet), so then only kickoff counts.
function lockTime(cfg, round, games) {
  const ks = games.filter(g => g.round === round).map(g => +new Date(g.kickoff)), due = +new Date(cfg.deadlines[round]);
  const first = ks.length ? Math.min(...ks) : due;
  return due < first && first - due < 4 * 864e5 ? due : first;
}
function weekStatus(cfg, round, games, now, noLock) {
  const rg = games.filter(g => g.round === round && g.away && g.home);
  if (rg.length < ROUNDS[round].games) return {state:'waiting', lockAt:null};
  const lockAt = lockTime(cfg, round, rg);
  if (!noLock && now >= lockAt) return {state:'locked', lockAt};
  return {state:(cfg.closed || {})[round] ? 'closed' : 'open', lockAt};
}
