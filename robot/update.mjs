/* Affiche: the daily robot.
   Reads what is on the platforms in France, what is coming, and Netflix's own Top 10, then writes a ready-made website to dist/.
   Needs TMDB_KEY. OMDB_KEY is optional and adds Rotten Tomatoes and IMDb scores.
   If something looks wrong it stops, and the site keeps yesterday's version. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), app = path.join(root, 'app'), dist = path.join(root, 'dist'), cacheFile = path.join(root, '.cache', 'scores.json');
const key = (process.env.TMDB_KEY || '').trim(), omdb = (process.env.OMDB_KEY || '').trim();
const MAX = +process.env.MAX_TITLES || 520, MIN = +process.env.MIN_TITLES || 150;
const slug = s => String(s).normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plain = s => slug(s).replace(/-/g, '');
const today = new Date(), say = (...a) => console.log(...a);
const list = async (name, variable) => new Function(`${await fs.readFile(path.join(app, name), 'utf8')}; return ${variable};`)();

await fs.rm(dist, { recursive: true, force: true });
await fs.cp(app, dist, { recursive: true, filter: f => !/\.(bat|md)$/.test(f) });
if (!key) { say('::warning::No TMDB_KEY yet, so the site shows the saved selection with drawn covers. Add the key under Settings, Secrets and variables, Actions.'); process.exit(0); }

// live.js is the same code that runs in the browser; it only needs a pretend window.
const kept = new Map(), win = { fetch: (...a) => fetch(...a), localStorage: undefined };
new Function('window', await fs.readFile(path.join(app, 'live.js'), 'utf8'))(win);
const Live = win.Live;
Live.configure({ key, region: 'FR', language: 'en-GB', pages: 3, timeout: 20000, ...(process.env.TMDB_BASE ? { base: process.env.TMDB_BASE, retryBase: 20 } : {}) });
const ok = await Live.test(); if (!ok.ok) throw new Error(ok.message);

async function pool(items, size, work) { let i = 0, bad = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const x = items[i++]; try { await work(x); } catch (e) { bad++; if (bad < 4) say('  skipped:', x.title, '-', e.message); } } })); return bad; }

// 1. What is on the platforms
let T = (await Live.load({ force: true })).filter(t => t.img?.poster && !(t.tmdb.votes > 40 && t.tmdb.score < 5.6));
say(`${T.length} titles found. ${Live.status().warnings.join(' ')}`);

// 2. Netflix's own Top 10 for France, from its public page
async function netflix(kind) {
  const url = (process.env.NETFLIX_BASE || 'https://www.netflix.com/tudum/top10/france') + (kind === 'series' ? '/tv' : '');
  const r = await fetch(url, { headers: { 'accept-language': 'en' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('answer ' + r.status);
  const html = (await r.text()).replace(/<!--.*?-->/gs, ''), names = [], word = kind === 'series' ? 'Shows' : '(?:Movies|Films)', marks = [...html.matchAll(new RegExp(`#(\\d{1,2}) in ${word}`, 'g'))];
  const text = s => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  let from = 0; for (const m of marks) { const alts = [...html.slice(from, m.index).matchAll(/\balt="([^"]{1,140})"/g)].map(x => text(x[1])).filter(Boolean); from = m.index; if (alts.length && +m[1] >= 1 && +m[1] <= 10) names[+m[1] - 1] = alts.at(-1).replace(/: (Season \d+|Limited Series|Part \d+|Volume \d+)$/i, ''); }
  if (names.filter(Boolean).length < 8) throw new Error(`only ${names.filter(Boolean).length} names could be read`);
  return [...new Set(names.filter(Boolean))];
}
let official = 0;
for (const kind of ['film', 'series']) try {
  const names = await netflix(kind); let pos = 0;
  for (const name of names) {
    pos++; const same = t => t.type === kind && [t.title, t.title_fr].some(x => x && plain(x) === plain(name));
    let t = T.find(x => same(x) && x.platforms.includes('Netflix')) || T.find(same);
    if (!t) { t = (await Live.search(name).catch(() => [])).find(same); if (t?.img?.poster) T.push(t); else { say('  not on TMDB:', name); continue; } }
    if (!t.platforms.includes('Netflix')) t.platforms.unshift('Netflix'); t.top = true; t.ranks.push({ platform: 'Netflix', list: kind, pos, source: 'Netflix' }); official++;
  }
} catch (e) { say(`::warning::Netflix's ${kind} ranking could not be read (${e.message}). Its titles are sorted by popularity today.`); }

// 3. Details: trailer, running time, cast, and whether it really is part of a subscription
const fair = t => (t.tmdb.score * t.tmdb.votes + 6.4 * 120) / (t.tmdb.votes + 120); // a 9.0 from ten people is not a 9.0
const best = t => Math.min(99, ...t.ranks.map(r => r.pos)) - (t.top ? 100 : 0) - (t.is_new ? 12 : 0) - (fair(t) - 6.4) * 4;
T = T.sort((a, b) => best(a) - best(b)).slice(0, MAX);
await pool(T, 6, async t => { const p = [...t.platforms], released = t.released; await Live.details(t); if (!t.platforms?.length && t.top) t.platforms = p; if (t.top && !t.platforms.includes('Netflix')) t.platforms.unshift('Netflix'); t.released ||= released; });
T = T.filter(t => t.platforms?.length && t.synopsis);

// 4. What is coming: TMDB's dates, plus the dates announced in France that were read by hand
let C = []; try { C = await Live.upcoming(); say(`${C.length} dates from TMDB.`); } catch (e) { say('::warning::TMDB gave no upcoming dates: ' + e.message); }
const at = today.toISOString().slice(0, 10), same = (a, b) => plain(a.title) === plain(b.title) && a.type === b.type && (a.season || 1) === (b.season || 1);
const hand = (await list('coming.js', 'COMING')).filter(c => c.date >= at);
await pool(hand, 6, async c => { // borrow the official picture
  const t = { ...c, links: {}, ranks: [], tmdb: null, season: null }; const hit = (await Live.search(c.title)).find(x => x.type === c.type && [x.title, x.title_fr].some(n => n && [c.title, c.title_fr].some(m => m && plain(m) === plain(n))) && (!c.year || !x.year || Math.abs(x.year - c.year) < 2)); if (hit) { c.img = hit.img; c.tmdb = hit.tmdb; }
});
for (const c of hand) { const i = C.findIndex(x => same(x, c)); if (i < 0) C.push(c); else C[i] = { ...C[i], ...c, img: C[i].img || c.img }; } // a date announced for France wins
C = C.filter(c => c.synopsis && c.genres?.length).sort((a, b) => a.date.localeCompare(b.date));

// 5. Scores, remembered between days so that the free OMDb allowance is enough
if (omdb) {
  let store = {}; try { store = JSON.parse(await fs.readFile(cacheFile, 'utf8')); } catch {}
  let left = 900, stop = false; const old = t => { const s = store[t.imdb_id]; return !s || Date.now() - s.at > (t.is_new ? 3 : 21) * 864e5; };
  await pool(T.filter(t => t.imdb_id && old(t)), 4, async t => {
    if (stop || left-- <= 0) return; const r = await fetch(`${process.env.OMDB_BASE || 'https://www.omdbapi.com/'}?apikey=${encodeURIComponent(omdb)}&i=${t.imdb_id}`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 401) { stop = true; say('::warning::OMDb refused the key, or today’s allowance is used up.'); return; } const d = await r.json(); if (d.Response === 'False') return;
    store[t.imdb_id] = { at: Date.now(), rt: parseInt((d.Ratings || []).find(x => x.Source === 'Rotten Tomatoes')?.Value) || null, imdb: parseFloat(d.imdbRating) || null };
  });
  for (const t of T) { const s = store[t.imdb_id]; if (s) { t.rt = s.rt; t.imdb = s.imdb; } }
  await fs.mkdir(path.dirname(cacheFile), { recursive: true }); await fs.writeFile(cacheFile, JSON.stringify(store));
}

// 6. Never replace a good day with a bad one
const on = new Set(T.flatMap(t => t.platforms)); say(`${T.length} titles on ${[...on].join(', ')}. ${official} from Netflix's own Top 10. ${C.length} coming. ${T.filter(t => t.rt != null).length} with a Rotten Tomatoes score.`);
if (T.length < MIN || on.size < 4) throw new Error(`Only ${T.length} titles on ${on.size} platforms: that cannot be right, so nothing was changed.`);

const logos = await Live.logos().catch(() => ({})); say(`Logos: ${Object.keys(logos).join(', ') || 'none, so names in letters'}.`);
const S = await list('starters.js', 'STARTERS');
await pool(S, 6, async s => { const r = (await Live.search(s.title)).find(x => x.type === s.type && Math.abs((x.year || 0) - s.year) < 2); if (r?.img) { s.img = r.img; s.tmdb = r.tmdb; } });

const slim = t => { const o = {}; for (const k of ['id', 'title', 'title_fr', 'type', 'year', 'season', 'date', 'note', 'platforms', 'released', 'genres', 'moods', 'runtime', 'minutes', 'synopsis', 'why', 'rt', 'imdb', 'ranks', 'links', 'tmdb', 'trailerKey', 'director', 'creators']) { const v = t[k]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v; }
  if (t.live) o.live = true; if (t.cast?.length) o.cast = t.cast.slice(0, 4).map(c => ({ name: c.name || c })); if (t.img) o.img = { poster: t.img.poster, backdrop: t.img.backdrop }; if (t.providers?.link) o.providers = { link: t.providers.link };
  if (t.trailerKey) o.links = { ...o.links, trailer: 'https://www.youtube.com/watch?v=' + t.trailerKey }; return o; };
const lines = (name, items) => `const ${name} = [\n${items.map(x => JSON.stringify(x).replace(/</g, '\\u003c')).join(',\n')}\n];\n`;
const nice = today.toLocaleString('en-GB', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const meta = { auto: true, logos, at: today.toISOString(), checked: nice, sources: 'TMDB, JustWatch and Netflix', ranks: official ? 'The Netflix Top 10 is Netflix’s own weekly list for France. On the other platforms, titles are sorted by popularity on TMDB.' : 'Titles are sorted by popularity on TMDB.' };
await fs.writeFile(path.join(dist, 'data.js'), `const META = ${JSON.stringify(meta)};\n` + lines('DATA', T.map(slim)));
await fs.writeFile(path.join(dist, 'coming.js'), lines('COMING', C.map(slim)));
await fs.writeFile(path.join(dist, 'starters.js'), lines('STARTERS', S));
say('Website written to dist/.');
