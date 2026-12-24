// RSRM Playoff Pool: live data from ESPN.
'use strict';

// ── ESPN ─────────────────────────────────────────────────────────────────────
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
};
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
let seedRanks = {};                               // team -> 1 to 7 within its conference, for the bracket warning
async function loadTopSeeds(pool, games) {
  if (pool.topSeeds) return pool.topSeeds;
  if (games.filter(g => g.round === 1 && g.away && g.home).length < 6) return {};
  const st = await getJSON(`${STANDINGS}${pool.season}`);
  st.children.forEach(c => c.standings.entries.forEach(e => { const s = e.stats.find(x => x.name === 'playoffSeed'); if (s && +s.value <= 7) seedRanks[e.team.abbreviation] = +s.value; }));
  return seedsFrom(st, games);
}
