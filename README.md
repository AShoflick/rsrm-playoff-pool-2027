# 2027 RSRM Playoff Pool

The whole pool in one web app: picks, approvals, live scoring, the auction and the Super Bowl squares.

- **Pool:** https://ashoflick.github.io/rsrm-playoff-pool-2027/
- **Demo:** add `?demo`. Last season's real scores with made-up entrants. Everything works, and nothing leaves your browser. Commissioner password: `demo`.

## How it fits together

| Piece | Where | What it does |
|---|---|---|
| The app | GitHub Pages (this repo) | Everything people see |
| The backend | Google Apps Script | Checks the password and PINs, enforces every rule, keeps picks private until a week locks |
| The data | A private Google Sheet | Entries, settings and a log of every change |
| Scores | ESPN's public feed | Live scoring in each visitor's browser |

ESPN refuses requests from Google's servers, so the backend gets matchups and kickoff times from the commissioner's browser whenever they're signed in.

`js/rules.js` holds the rules and runs in both places, so the app and the backend always agree.

## Connecting the backend (once)

1. Create a blank Google Sheet, then choose Extensions > Apps Script. Paste all of `server/Code.gs` over what's there.
2. In Project Settings, turn on "Show appsscript.json", then paste `server/appsscript.json` over that file. It limits the script to this one Sheet.
3. Still in Project Settings, add a script property named `COMMISH_PASSWORD` with the commissioner password. **Never put the password in this repo: it's public.**
4. In the editor, choose `setup` and press Run, then approve Google's permission screen.
5. Deploy > New deployment > Web app. Execute as **Me**, access **Anyone**.
6. Put the web app's URL in `js/config.js`, run the build and commit.

More than one commissioner: share the password. To give someone the backend too, share the Sheet with them as an editor.

Whoever owns that Google account can open the Sheet, and so can see picks early.

Run `python server/build.py` before every commit. If `js/rules.js`, `server/backend.js` or `data/pool.json` changed, also paste the new `Code.gs` into Apps Script and use Deploy > Manage deployments > Edit > New version. The URL stays the same.

## Running the pool

Open the menu at the top right, press Kenny's tools and sign in.

1. **People:** add the names, track buy-ins, reset forgotten PINs.
2. **Weeks and dates:** set the due dates. Weeks open once the matchups are set and lock by themselves; a commissioner has to open the site once after each round so the backend gets the new matchups.
3. **Approvals:** approve entries, send them back with a note, or enter picks for someone.
4. **Spreads:** full-game lines come from ESPN by themselves. Enter only the two first-half lines in week 3, or a line you want to replace.
5. **Auction and grid:** open bidding, award the square, draw the grid.
