// Sketches live in the link, not on a server. Everything after the "#" describes one:
//
//   #t=rudy&l=3&s=4&c=<code>   a Rudy puzzle: level 3, speed 4
//   #t=p5&s=4&c=<code>         a p5 playground
//   #gist=<user>/<id>          start a p5 playground from a GitHub gist
//   #5                         (home page) offer the puzzles starting at level 5
//
// <code> is "1" + base64url(deflate(code)), or "0" + base64url(code) in a browser
// without CompressionStream. The page never sends the "#" part anywhere, so whoever
// has the link has the sketch.
//
// The browser's localStorage keeps two conveniences on top of that: the code written
// for each puzzle level (so "go back" and "Advance" restore it), and the last link
// worked on (so the home page can offer to continue).

import starters from './starters';

const LEVELS_KEY = 'rudy.levels';
const LAST_KEY = 'rudy.last';

// ---------- packing code into a link ----------

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function pipe(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function packCode(code) {
  const raw = new TextEncoder().encode(code);
  const plain = '0' + toBase64Url(raw);
  if (typeof CompressionStream === 'undefined') {
    return plain;
  }
  try {
    const packed = '1' + toBase64Url(await pipe(raw, new CompressionStream('deflate-raw')));
    return packed.length < plain.length ? packed : plain;
  } catch (err) {
    return plain;
  }
}

async function unpackCode(str) {
  const bytes = fromBase64Url(str.slice(1));
  if (str[0] === '0') {
    return new TextDecoder().decode(bytes);
  }
  if (str[0] === '1') {
    return new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw')));
  }
  throw new Error('This link was made by a newer version of Rudy.');
}

// ---------- reading and writing links ----------

// What does this address ask for?
//   {kind: 'sketch', ...}, {kind: 'gist', gist}, or {kind: 'home', level}
function parseLocation(loc = window.location) {
  // the server-era "?cloneGist=user/id" links keep working
  const query = new URLSearchParams(loc.search);
  if (query.has('cloneGist')) {
    return { kind: 'gist', gist: query.get('cloneGist') };
  }
  const hash = (loc.hash || '').replace(/^#/, '');
  const params = new URLSearchParams(hash);
  if (params.has('gist')) {
    return { kind: 'gist', gist: params.get('gist') };
  }
  if (params.has('c')) {
    return { kind: 'sketch', type: params.get('t'), level: params.get('l'), speed: params.get('s'), packed: params.get('c') };
  }
  const level = Number(hash || 1);
  return { kind: 'home', level: isNaN(level) || level < 1 ? 1 : level };
}

function cleanExtra(type, level, speed) {
  const extra = { type: type === 'p5' ? 'p5' : 'rudy' };
  if (extra.type === 'rudy') {
    const n = Number(level);
    extra.level = isNaN(n) || n < 1 ? 1 : Math.floor(n);
  }
  const s = Number(speed);
  if (speed !== null && speed !== undefined && speed !== '' && !isNaN(s)) {
    extra.executionSpeed = Math.min(10, Math.max(0, s));
  }
  return withNeighbors(extra);
}

// The toolbar shows "go back" / "Advance" when a neighbouring level has saved code,
// the way it used to when a sketch had been cloned from / to another one.
function withNeighbors(extra) {
  const out = Object.assign({}, extra);
  delete out.clonedFrom;
  delete out.clonedTo;
  if (out.type === 'rudy') {
    const levels = readLevels();
    if (levels[out.level - 1] !== undefined) {
      out.clonedFrom = out.level - 1;
    }
    if (levels[out.level + 1] !== undefined) {
      out.clonedTo = out.level + 1;
    }
  }
  return out;
}

async function sketchFromLocation(loc = window.location) {
  const where = parseLocation(loc);
  if (where.kind !== 'sketch') {
    throw new Error('No sketch in this link.');
  }
  let code;
  try {
    code = await unpackCode(where.packed);
  } catch (err) {
    throw new Error('This link looks damaged, so the sketch in it could not be opened.');
  }
  return { code, extra: cleanExtra(where.type, where.level, where.speed) };
}

async function hashFor(sketch) {
  const extra = sketch.extra || {};
  const parts = ['t=' + (extra.type === 'p5' ? 'p5' : 'rudy')];
  if (extra.type !== 'p5') {
    parts.push('l=' + (Number(extra.level) || 1));
  }
  if (extra.executionSpeed !== undefined && extra.executionSpeed !== null) {
    parts.push('s=' + Number(extra.executionSpeed));
  }
  parts.push('c=' + await packCode(sketch.code));
  return '#' + parts.join('&');
}

// ---------- the browser's own notes ----------

function readJson(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch (err) {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // private browsing, storage full, etc.: links still work without it
  }
}

function readLevels() {
  const levels = readJson(LEVELS_KEY, {});
  return levels && typeof levels === 'object' ? levels : {};
}

function rememberLevel(level, code) {
  const levels = readLevels();
  levels[level] = code;
  writeJson(LEVELS_KEY, levels);
}

function lastLink() {
  const last = readJson(LAST_KEY, null);
  return typeof last === 'string' && /^#t=/.test(last) ? last : null;
}

// ---------- what the app calls ----------

function newSketch(extra) {
  const type = extra && extra.type === 'p5' ? 'p5' : 'rudy';
  return { code: starters[type], extra: cleanExtra(type, extra && extra.level, extra && extra.executionSpeed) };
}

// Moving to another level: use the code already written for it, or carry the
// current code along (which is what cloning a sketch to the next level did).
function levelSketch(level, currentCode, executionSpeed) {
  const saved = readLevels()[level];
  if (saved === undefined) {
    // note it right away, so the level left behind offers "Advance" back to this one
    rememberLevel(level, currentCode);
  }
  return { code: saved !== undefined ? saved : currentCode, extra: cleanExtra('rudy', level, executionSpeed) };
}

// Put the sketch in the address bar (without adding a history entry) and note it.
// With updateUrl false only the browser's notes are updated; that is for when the
// address bar already shows a different sketch (the visitor pressed Back).
async function save(sketch, updateUrl = true) {
  const hash = await hashFor(sketch);
  if (updateUrl) {
    window.history.replaceState(window.history.state, '', window.location.pathname + hash);
  }
  if (sketch.extra && sketch.extra.type !== 'p5') {
    rememberLevel(Number(sketch.extra.level) || 1, sketch.code);
  }
  writeJson(LAST_KEY, hash);
  return hash;
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Error ${res.status}`);
  }
  return res;
}

// gist is "<user>/<id>", as in https://gist.github.com/<user>/<id>
async function gistSketch(gist, executionSpeed) {
  const name = decodeURIComponent(String(gist || '')).replace(/^\/+|\/+$/g, '');
  if (!/^[\w.-]+\/[0-9a-f]+$/i.test(name)) {
    throw new Error('That does not look like a gist (expected user/id).');
  }
  let code;
  try {
    code = await (await fetchText(`https://gist.githubusercontent.com/${name}/raw`)).text();
  } catch (err) {
    // second route: the GitHub API (limited to 60 requests an hour per visitor)
    try {
      const json = await (await fetchText(`https://api.github.com/gists/${name.split('/')[1]}`)).json();
      code = Object.values(json.files)[0].content;
    } catch (err2) {
      throw new Error('Could not load that gist.');
    }
  }
  return { code, extra: cleanExtra('p5', null, executionSpeed) };
}

const store = { parseLocation, sketchFromLocation, hashFor, newSketch, levelSketch, gistSketch, save, lastLink, withNeighbors };

export default store;
export { packCode, unpackCode };
