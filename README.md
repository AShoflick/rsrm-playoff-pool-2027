# 2027 RSRM Playoff Pool

Live standings, picks and Super Bowl squares for the 27-person RSRM pool. It is a plain static site on GitHub Pages: no server, no build step, no accounts. Scores come from ESPN's public feed in each visitor's browser.

- **Pool:** `index.html`
- **Demo:** `index.html?demo`, last season's real games with made-up entrants
- **Commissioner tools:** `commish.html`

## Running the pool

Everything Kenny controls lives in `data/pool.json`. The commissioner page edits a private draft, then you paste it over that file on GitHub and commit. Only people with write access to this repo can publish.

| When | What to do |
|---|---|
| Now | Add the entrants |
| Each week | People build picks on the Make Picks tab and text them to Kenny. Paste the texts into the commissioner page. |
| After the deadline | Publish the picks. **Not before: this repo is public.** |
| Each kickoff | Enter Yahoo's closing line. In week 3, enter first-half lines too. |
| After the title games | Enter the auction result, draw the grid, publish |

Fantasy, bracket, pick 'em, tiebreakers, squares and quarter payouts then score themselves.

## Fixing something by hand

- `positions`: `{"Player Name": "RB"}` overrides ESPN's position.
- `topSeeds`: `{"AFC": "BUF", "NFC": "SF"}` overrides the detected #1 seeds.
- `lines`: `{"BUF@JAX": {"full": {"fav": "BUF", "pts": 1.5}}}`, plus `half` in week 3. Away team first.
- `grid`: `cells[row][column]`, with `afc` numbering the rows and `nfc` the columns. A shared square is a list of names.

Scoring choices the written rules leave open are listed on the Rules tab.

To run it locally: `python -m http.server` in this folder.
