// Commissioner tools. Everything here is a draft in this browser until it is
// committed to data/pool.json on GitHub, so GitHub sign-in is the only lock needed.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY = 'rsrm-commish' + (isDemo() ? '-demo' : '');
let live, P, games = [], seeds = {}, scored, msg = '', parsed = [];

const repo = () => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  return m ? `https://github.com/${m[1]}/${location.pathname.split('/')[1]}` : null;
};
const output = () => JSON.stringify(P, null, 1) + '\n';
const dirty = () => JSON.stringify(P) !== JSON.stringify(live);
const save = m => { msg = m || ''; store.set(KEY, {base:JSON.stringify(live), pool:P}); scored = scoreAll(P, games); render(); };

// Unbiased random numbers from the browser's crypto source.
function rnd(n) { const a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const rounds = r => games.filter(g => g.round === r && g.away && g.home);
const early = r => new Date() < new Date(P.deadlines[r]) && !rounds(r).some(g => g.state !== 'pre');

function step(n, title, sub, body) { return `<div class="card"><div class="card-h"><h2>${n}. ${title}</h2><span class="sub" id="sub${n}">${sub || ''}</span></div><div class="card-b">${body}</div></div>`; }

function render() {
  const url = repo(), got = r => Object.keys(P.picks[r] || {}).length;
  const missing = r => P.entrants.filter(n => !(P.picks[r] || {})[n]);
  const lineRow = (g, half) => {
    const k = gameKey(g), l = ((P.lines[k] || {})[half ? 'half' : 'full']) || {}, id = `${k}|${half ? 'half' : 'full'}`;
    return `<div class="pick"><div class="cap">${esc(teamName(g.away))} at ${esc(teamName(g.home))}${half ? ', first half' : g.round === 3 ? ', final score' : ''}${!half && g.espnLine ? ` · ESPN has ${g.espnLine.pts ? g.espnLine.fav + ' -' + g.espnLine.pts : 'even'}` : ''}</div><label>Favorite<select data-fav="${id}"><option value="">–</option>${[g.away, g.home].map(t => `<option value="${t}" ${l.fav === t ? 'selected' : ''}>${teamName(t)}</option>`).join('')}</select></label><label>Favored by (0 if even)<input type="number" step="0.5" min="0" data-pts="${id}" value="${l.pts == null ? '' : l.pts}"></label><span></span></div>`;
  };
  const tokens = gridTokens(P, scored), done = scored.comps.every(c => c.state === 'final');
  const lineRounds = [1, 2, 3].filter(r => rounds(r).length);
  const unknown = games.flatMap(g => (g.unknown || []).map(n => [n, gameKey(g)]));
  $('#view').innerHTML = `
  <div class="note">Paste texts and enter results here, then publish in step 6. Until then, changes stay in this browser and nobody else sees them.</div>
  ${msg ? `<div class="note warn" role="status">${esc(msg)}</div>` : ''}
  ${step(1, 'Entrants', `${P.entrants.length} of 27`, `<label>One name per line<textarea id="ents">${esc(P.entrants.join('\n'))}</textarea></label><div class="row"><button class="btn" data-act="ents">Save entrants</button></div>`)}
  ${step(2, 'Picks', [1, 2, 3].map(r => `Week ${r}: ${got(r)}`).join(' · '), `<label>Paste one or more pick texts, exactly as sent<textarea id="paste" placeholder="RSRM PICKS - WEEK 1 (Wild Card)&#10;Name: …"></textarea></label><div class="row"><button class="btn" data-act="read">Check picks</button></div>
    ${parsed.map((x, i) => `<div class="note ${x.errs.length ? 'bad' : ''}" style="margin:12px 0 0"><strong>${esc(x.name || 'No name')}, week ${x.round}</strong>${x.replaces ? ' (replaces picks already saved)' : ''}${x.errs.length ? `<ul style="padding-left:18px">${x.errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ': all good'}<div class="row"><button class="btn" data-act="keep" data-i="${i}" ${P.entrants.includes(x.name) ? '' : 'disabled'}>${x.errs.length ? 'Save anyway' : 'Save'}</button></div></div>`).join('')}
    ${[1, 2, 3].filter(got).map(r => `<p style="margin-top:12px"><strong>Week ${r}:</strong> ${missing(r).length ? 'still waiting on ' + esc(missing(r).join(', ')) : 'everyone is in'}</p>`).join('')}`)}
  ${step(3, 'Closing Yahoo lines', 'Enter at each kickoff', lineRounds.length ? lineRounds.map(r => `<h3>Week ${r}: ${ROUNDS[r].name}</h3>${rounds(r).map(g => lineRow(g, false) + (r === 3 ? lineRow(g, true) : '')).join('')}`).join('') : '<p class="muted">Matchups aren\'t set yet.</p>')}
  ${step(4, '100th square auction', '', `<div class="form"><label>Winner<select id="aw"><option value="">Not decided</option>${P.entrants.map(n => `<option ${P.auction && P.auction.winner === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label><label>Winning bid ($)<input id="aa" type="number" min="0" step="1" value="${P.auction ? P.auction.amount : ''}"></label></div><div class="row"><button class="btn" data-act="auction">Save auction</button></div>`)}
  ${step(5, 'Super Bowl grid draw', P.grid ? 'Drawn' : 'Not drawn', `<p>${tokens.length} of 100 squares are spoken for.${done ? '' : ' Some contests aren\'t final yet.'}${scored.auction ? '' : ' The auction isn\'t entered yet.'}</p><p class="muted">The draw puts every square in a random spot, then draws the numbers 0 to 9 for each side. If you draw by hand instead, edit the grid in pool.json.</p><div class="row"><button class="btn" data-act="draw" ${tokens.length === 100 && done && scored.auction ? '' : 'disabled'}>${P.grid ? 'Redraw everything' : 'Draw the grid'}</button></div>`)}
  ${unknown.length ? step('!', 'Positions ESPN didn\'t supply', '', unknown.map(([n, g]) => `<label style="max-width:300px">${esc(n)} (${g})<select data-pos="${esc(n)}"><option value="">Choose…</option>${['QB', 'RB', 'WR', 'TE', 'OL'].map(p => `<option>${p}</option>`).join('')}</select></label>`).join('')) : ''}
  ${step(6, 'Publish', dirty() ? 'Unpublished changes' : 'Matches the live site', `${[1, 2, 3].some(r => got(r) && early(r)) ? '<div class="note bad">You have picks for a week that hasn\'t locked. The repo is public, so publishing now lets everyone see them. Wait for the deadline.</div>' : ''}<ol style="padding-left:18px"><li>Copy the updated file.</li><li>Open it on GitHub, select everything, and paste over it.</li><li>Press "Commit changes". The site updates within a couple of minutes.</li></ol><div class="row"><button class="btn go" data-act="copy">Copy updated file</button>${url ? `<a class="btn" target="_blank" rel="noopener" href="${url}/edit/main/data/pool.json">Open on GitHub</a>` : ''}<button class="btn" data-act="reset" ${dirty() ? '' : 'disabled'}>Discard my changes</button></div>`)}`;
}

const ACT = {
  ents() {
    const list = [...new Set($('#ents').value.split('\n').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean))];
    if (list.length > 27) return save(`That's ${list.length} names. The pool is capped at 27, so nothing was saved.`);
    const gone = P.entrants.filter(n => !list.includes(n) && ([1, 2, 3].some(r => (P.picks[r] || {})[n]) || P.brackets[n]));
    if (gone.length && !confirm(`${gone.join(', ')} already sent picks. Remove them and their picks?`)) return;
    gone.forEach(n => { [1, 2, 3].forEach(r => { if (P.picks[r]) delete P.picks[r][n]; }); delete P.brackets[n]; });
    P.entrants = list; save('Entrants saved.');
  },
  read() {
    parsed = textToPicks($('#paste').value).map(x => {
      if (!ROUNDS[x.round] || x.round > 3) return {...x, errs:['Week must be 1, 2 or 3']};
      const hit = P.entrants.find(n => n.toLowerCase() === x.name.toLowerCase());
      if (hit) x.name = hit;
      const errs = [...(hit ? [] : [`"${x.name}" isn't on the entrant list. Add them in step 1 or fix the name.`]), ...checkEntry(x.round, x.picks, x.bracket, games, seeds), ...x.bad.map(b => `Couldn't read this line: "${b}"`)];
      return {...x, errs, replaces:!!(P.picks[x.round] || {})[x.name]};
    });
    const raw = $('#paste').value;
    save(parsed.length ? '' : 'No picks found. Each text needs its first line, "RSRM PICKS - WEEK 1".');
    if (!parsed.length) $('#paste').value = raw;
  },
  keep(b) {
    const x = parsed[+b.dataset.i];
    x.picks.pickem = Array.from(x.picks.pickem, v => v || null);
    (P.picks[x.round] = P.picks[x.round] || {})[x.name] = x.picks;
    if (x.round === 1) P.brackets[x.name] = x.bracket;
    parsed.splice(+b.dataset.i, 1); save(`Saved ${x.name}, week ${x.round}.`);
  },
  auction() {
    const winner = $('#aw').value, amount = +$('#aa').value;
    if (winner && !(amount > 0)) return save('Enter the winning bid.');
    P.auction = winner ? {winner, amount} : null; save('Auction saved.');
  },
  draw() {
    if (P.grid && !confirm('A grid is already drawn. Replace it with a new random draw?')) return;
    const t = shuffle(gridTokens(P, scored)), d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    P.grid = {cells:d.map(r => t.slice(r * 10, r * 10 + 10)), afc:shuffle(d), nfc:shuffle(d), drawn:new Date().toISOString()};
    save('Grid drawn. Publish it to make it official.');
  },
  async copy(b) {
    try { await navigator.clipboard.writeText(output()); b.textContent = 'Copied'; }
    catch { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([output()], {type:'application/json'})); a.download = 'pool.json'; a.click(); b.textContent = 'Downloaded instead'; }
  },
  reset() { if (confirm('Discard every unpublished change in this browser?')) { P = JSON.parse(JSON.stringify(live)); parsed = []; save('Back to what is on the live site.'); } },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b); });
document.addEventListener('change', e => {
  const D = e.target.dataset, id = D.fav || D.pts;
  if (D.pos && e.target.value) { P.positions[D.pos] = e.target.value; return save('Saved. Points update once published.'); }
  if (!id) return;
  const [k, h] = id.split('|'), fav = $(`[data-fav="${id}"]`).value, v = $(`[data-pts="${id}"]`).value;
  P.lines[k] = P.lines[k] || {};
  if (v !== '' && (fav || +v === 0)) P.lines[k][h] = {fav:+v === 0 ? null : fav, pts:+v}; else delete P.lines[k][h];
  if (!Object.keys(P.lines[k]).length) delete P.lines[k];
  store.set(KEY, {base:JSON.stringify(live), pool:P}); scored = scoreAll(P, games);
  $('#sub6').textContent = dirty() ? 'Unpublished changes' : 'Matches the live site';     // no full redraw, so typing isn't interrupted
  $('[data-act=reset]').disabled = !dirty();
});

(async () => {
  try {
    live = await loadPool();
    P = JSON.parse(JSON.stringify(live));
    const s = store.get(KEY);
    if (s && s.pool.season === live.season && JSON.stringify(s.pool) !== JSON.stringify(live)) {
      if (s.base === JSON.stringify(live)) { P = s.pool; msg = 'Picked up your unpublished changes from last time.'; }
      else if (confirm('The live site changed since your last draft here. Keep your draft? It would overwrite the newer version when you publish. Cancel loads the live version.')) P = s.pool;
    }
    games = await loadGames(P).catch(() => { msg = "Couldn't reach ESPN, so matchups and scores are missing. Reload to try again."; return []; });
    seeds = await loadTopSeeds(P, games).catch(() => ({}));
    scored = scoreAll(P, games);
    $('#updated').textContent = '';
    render();
  } catch (e) { console.error(e); $('#view').innerHTML = '<div class="note bad">Couldn\'t load data/pool.json. Check the last edit on GitHub for a typo.</div>'; }
})();
