# Static Rudy (the `static` branch)

An experiment: Rudy with no server. The app is a plain static site, and a sketch
lives entirely in its link.

## Links

Everything after the `#` describes a sketch; none of it is sent to a server.

    …/#t=rudy&l=3&s=4&c=<code>    a Rudy puzzle: level 3, speed 4
    …/#t=p5&s=4&c=<code>          a p5 playground
    …/#gist=<user>/<id>           start a p5 playground from a GitHub gist
    …/?cloneGist=<user>/<id>      the same; the old form still works
    …/#5                          home page, offering the puzzles from level 5

`<code>` is the sketch, compressed and base64url-encoded (see `src/store.js`).
The link in the address bar is rewritten a couple of seconds after each edit, so
copying the address at any time shares the sketch as it stands.

## What the browser remembers

`localStorage` holds the code written for each puzzle level, which is what lets
"go back" and "Advance" restore it, and the last link worked on, which the home
page offers as "Continue where you left off". Nothing else is stored anywhere.

## What changed from `master`

- `src/store.js` (new): reads and writes links, browser storage, gist fetching.
- `src/starters.js` (new): the starter code that `server/code/` used to supply.
- `src/rudy.js`: the four `/api/…` calls and the `/edit/<id>` paths are replaced
  by calls into `store.js`. The editor, interpreter and views are untouched.
- `package.json`: `"homepage": "."`, so the build works from any folder.

Gone with the server: sketch ids, the per-run version history, the save/error
logs, and cloning by sketch id. `server/` is still in the tree but unused here.

## Building

    npm install
    npm run build      # static files in build/

Pushing to this branch runs `.github/workflows/static-preview.yml`, which builds
and publishes to the `gh-pages` branch. With Pages set to serve that branch, the
preview is at https://zamfi.github.io/rudy-dot/.
