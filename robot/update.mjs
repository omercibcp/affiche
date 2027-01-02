/* Affiche: the daily robot.
   Reads what is on the platforms in France, what is coming, and Netflix's own Top 10, then writes a ready-made website to dist/.
   Needs TMDB_KEY. OMDB_KEY is optional and adds Rotten Tomatoes and IMDb scores.
   If something looks wrong it stops, and the site keeps yesterday's version. */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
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
const memo = async (name, d) => { try { return JSON.parse(await fs.readFile(path.join(root, '.cache', name), 'utf8')); } catch { return d; } };
const remember = async (name, v) => { await fs.mkdir(path.join(root, '.cache'), { recursive: true }); await fs.writeFile(path.join(root, '.cache', name), JSON.stringify(v)); };
const IDS = 'affiche.live.ids', kept = new Map([[IDS, JSON.stringify(await memo('ids.json', {}))]]); // a title keeps its id from day to day
const win = { fetch: (...a) => fetch(...a), localStorage: { get length() { return kept.size; }, key: i => [...kept.keys()][i] ?? null, getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); } } };
new Function('window', await fs.readFile(path.join(app, 'types.js'), 'utf8'))(win); // names the small themes (space, heists, whodunits) from TMDB's keywords
new Function('window', await fs.readFile(path.join(app, 'live.js'), 'utf8'))(win);
const Live = win.Live;
const tidyText = s => (s || '').replace(/(\d)[\u2013\u2014](\d)/g, '$1-$2').replace(/\s*[\u2013\u2014]\s*/g, ', '); // no long dashes
const calm = s => s.length > 12 && /\s/.test(s) && s === s.toUpperCase() && /[A-Z]{4}/.test(s) ? s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (Of|The|And|In|To|A|An|On|For|At|By) /g, x => x.toLowerCase()).replace(/ (Of|The|And|In|To|A|An|On|For|At|By) /g, x => x.toLowerCase()) : s; // A TITLE THAT SHOUTS
Live.configure({ key, region: 'FR', language: 'en-GB', pages: 3, timeout: 20000, ...(process.env.TMDB_BASE ? { base: process.env.TMDB_BASE, retryBase: 20 } : {}) });
const ok = await Live.test(); if (!ok.ok) throw new Error(ok.message);

async function pool(items, size, work) { let i = 0, bad = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const x = items[i++]; try { await work(x); } catch (e) { bad++; if (bad < 4) say('  skipped:', x.title, '-', e.message); } } })); return bad; }

// 1. What is on the platforms
const SMALL = ['Crunchyroll', 'MUBI', 'TF1+', 'M6+'], missing = () => Live.status().warnings.some(w => (/did not load: (.*)\.$/.exec(w)?.[1].split(', ') || []).some(p => p !== 'Trending' && !SMALL.includes(p))); let all = await Live.load({ force: true });
for (let go = 1; go < 3 && missing(); go++) { await new Promise(r => setTimeout(r, +process.env.WAIT || 60000)); all = await Live.load({ force: true }); }
if (missing()) throw new Error(`${Live.status().warnings.join(' ')} Nothing was changed.`); // half a list is worse than yesterday's
let T = all.filter(t => t.img?.poster && !(t.tmdb.votes > 40 && t.tmdb.score < 5.6));
const found = [...T];
say(`${T.length} titles found. ${Live.status().warnings.join(' ')}`);

// 2. Netflix's own Top 10 for France, from its public page
async function netflix(kind) {
  const url = (process.env.NETFLIX_BASE || 'https://www.netflix.com/tudum/top10/france') + (kind === 'series' ? '/tv' : '');
  const r = await fetch(url, { headers: { 'accept-language': 'en' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('answer ' + r.status);
  const html = (await r.text()).replace(/<!--.*?-->/gs, ''), names = [], word = kind === 'series' ? 'Shows' : '(?:Movies|Films)', marks = [...html.matchAll(new RegExp(`#(\\d{1,2}) in ${word}`, 'g'))];
  const text = s => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  let from = 0; for (const m of marks) { const alts = [...html.slice(from, m.index).matchAll(/\balt="([^"]{1,140})"/g)].map(x => text(x[1])).filter(Boolean); from = m.index; if (alts.length && +m[1] >= 1 && +m[1] <= 10) names[+m[1] - 1] = alts.at(-1).replace(/: (Season \d+|Limited Series|Part \d+|Volume \d+)$/i, ''); }
  if (names.filter(Boolean).length < 8) throw new Error(`only ${names.filter(Boolean).length} names could be read`);
  return Array.from(names, (n, i) => n && names.indexOf(n) === i ? n : null); // a gap or a second season must not move the others up
}
let official = 0;
for (const kind of ['film', 'series']) try {
  const names = await netflix(kind);
  for (const [i, name] of names.entries()) {
    if (!name) continue; const pos = i + 1, same = t => t.type === kind && [t.title, t.title_fr].some(x => x && plain(x) === plain(name));
    let t = T.find(x => same(x) && x.platforms.includes('Netflix')) || T.find(same);
    if (!t) { t = (await Live.search(name).catch(() => [])).find(same); if (t?.img?.poster) T.push(t); else { say('  not on TMDB:', name); continue; } }
    if (!t.platforms.includes('Netflix')) t.platforms.unshift('Netflix'); t.top = true; t.ranks.push({ platform: 'Netflix', list: kind, pos, source: 'Netflix' }); official++;
  }
} catch (e) { say(`::warning::Netflix's ${kind} ranking could not be read (${e.message}). Its titles are sorted by popularity today.`); }

// 3. Details: trailer, running time, cast, and whether it really is part of a subscription
const fair = t => (t.tmdb.score * t.tmdb.votes + 6.4 * 120) / (t.tmdb.votes + 120); // a 9.0 from ten people is not a 9.0
const best = t => Math.min(99, ...t.ranks.map(r => r.pos)) - (t.top ? 100 : 0) - (t.is_new ? 12 : 0) - (fair(t) - 6.4) * 4;
const big = t => t.platforms.some(p => !SMALL.includes(p)); // the small ones come on top of the list, never instead of a title on a big one
T = T.sort((a, b) => best(a) - best(b)); T = [...T.filter(big).slice(0, MAX), ...SMALL.flatMap(p => T.filter(t => !big(t) && t.platforms[0] === p).slice(0, 45))];
await pool(T, 6, async t => { const p = [...t.platforms], released = t.released; await Live.details(t); if (!t.platforms?.length && t.top) t.platforms = p; if (t.top && !t.platforms.includes('Netflix')) t.platforms.unshift('Netflix'); t.released ||= released; });
T = T.filter(t => t.platforms?.length && t.synopsis);

// When did a title join a platform? Remember what was there before; the first time, nothing counts as new.
const joinFile = path.join(root, '.cache', 'joined.json'); let joined = null; try { joined = JSON.parse(await fs.readFile(joinFile, 'utf8')); } catch {}
{ const first = !joined, day = today.toISOString().slice(0, 10); joined ||= {}; let n = 0; const start = {}; for (const [k, d] of Object.entries(joined)) { const p = k.split('@')[1]; if (!(p in start) || d < start[p]) start[p] = d; } for (const [k, d] of Object.entries(joined)) if (d === start[k.split('@')[1]]) joined[k] = '';
  for (const t of new Set([...T, ...found])) for (const p of t.platforms || []) { const k = `${t.type}-${t.tmdb.id}@${p}`; if (!(k in joined)) joined[k] = p in start ? day : ''; }
  for (const t of T) if (t.type === 'film' && t.year >= today.getFullYear() - 2) { const d = (big(t) ? t.platforms.filter(p => !SMALL.includes(p)) : t.platforms).map(p => joined[`${t.type}-${t.tmdb.id}@${p}`]).filter(Boolean).sort().at(-1); if (d && d > (t.released || '')) { t.added = d; n++; } }
  await fs.mkdir(path.dirname(joinFile), { recursive: true }); await fs.writeFile(joinFile, JSON.stringify(joined)); say(first ? 'Remembering what is on each platform from today on.' : `${n} recent films joined a platform since the first visit.`); }

// 4. What is coming: TMDB's dates, plus the dates announced in France that were read by hand
let C = []; try { C = await Live.upcoming(); say(`${C.length} dates from TMDB.`); } catch (e) { say('::warning::TMDB gave no upcoming dates: ' + e.message); }
const at = new Date(today - 21 * 864e5).toISOString().slice(0, 10), same = (a, b) => plain(a.title) === plain(b.title) && a.type === b.type && (a.season || 1) === (b.season || 1);
const hand = (await list('coming.js', 'COMING')).filter(c => c.date >= at);
await pool(hand, 6, async c => { // borrow the official picture
  const t = { ...c, links: {}, ranks: [], tmdb: null, season: null }; const hit = (await Live.search(c.title)).find(x => x.type === c.type && [x.title, x.title_fr].some(n => n && [c.title, c.title_fr].some(m => m && plain(m) === plain(n))) && (!c.year || !x.year || Math.abs(x.year - c.year) < 2)); if (hit) { c.img = hit.img; c.tmdb = hit.tmdb; }
});
for (const c of hand) { const i = C.findIndex(x => same(x, c)); if (i < 0) C.push(c); else C[i] = { ...C[i], ...c, img: C[i].img || c.img }; } // a date announced for France wins
const now = today.toISOString().slice(0, 10); // what arrived in the last three weeks stays, until the platforms' own lists have it
for (const c of await memo('coming.json', [])) if (c.date >= at && c.date <= now && !C.some(x => same(x, c))) C.push(c);
const twins = (a, b) => a.date === b.date && a.type === b.type && ((a.tmdb?.id && a.tmdb.id === b.tmdb?.id) || (a.img?.backdrop && a.img.backdrop === b.img?.backdrop) || [a.title, a.title_fr].some(x => x && [b.title, b.title_fr].some(y => y && plain(x) === plain(y))));
C = C.filter((c, i) => !C.some((x, j) => j < i && twins(x, c))).filter(c => !(c.type === 'series' && c.season > 3 && c.genres?.includes('Documentary'))); // one entry per title, no weekly magazines
C = C.filter(c => c.synopsis && c.genres?.length).sort((a, b) => a.date.localeCompare(b.date)); await remember('coming.json', C);

// 4b. The library: about two thousand films and series that are simply good, from any year, whether or not they are on a platform. Suggestions come from here.
const ask = async (where, q = {}) => { const u = new URL((process.env.TMDB_BASE || 'https://api.themoviedb.org/3') + where), bearer = key.length > 40; for (const [k, v] of Object.entries({ language: 'en-GB', include_adult: 'false', ...(bearer ? {} : { api_key: key }), ...q })) u.searchParams.set(k, v);
  for (let go = 1; ; go++) { try { const r = await fetch(u, { headers: bearer ? { authorization: 'Bearer ' + key } : {}, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); throw new Error('TMDB answered ' + r.status); } catch (e) { if (go > 3) throw e; await new Promise(r => setTimeout(r, process.env.TMDB_BASE ? 20 : go * 1500)); } } };
const FILMS = +process.env.LIB_FILMS || 1500, SERIES = +process.env.LIB_SERIES || 600, ago = n => new Date(today - n * 365 * 864e5).toISOString().slice(0, 10);
const shelves = type => { const film = type === 'film', from = film ? 'primary_release_date.gte' : 'first_air_date.gte', v = n => ({ 'vote_count.gte': n }), tongue = (l, n) => [{ with_original_language: l, ...v(n) }, 3], kind = (g, n, p = 4) => [{ with_genres: g, ...v(n) }, p];
  return film ? [[v(2500), 42], [{ ...v(350), 'vote_count.lte': 2500, 'vote_average.gte': 7.4 }, 14], [{ [from]: ago(6), ...v(400) }, 16], [{ [from]: ago(2), ...v(150) }, 8], ...['fr', 'ja', 'ko', 'it', 'es', 'de', 'sv', 'da', 'zh', 'cn', 'hi', 'pt', 'fa', 'no'].map(l => tongue(l, l === 'fr' ? 250 : 180)), kind(27, 1200, 6), kind(35, 1500, 6), kind(10749, 1000), kind(37, 300), kind(878, 1500, 5), kind(99, 120, 5), kind(10751, 1500, 5), kind(16, 800, 5), kind(53, 1500, 5), kind(14, 1500), kind(10752, 500), kind(28, 2000, 5), kind(9648, 800), kind(36, 600)]
    : [[v(600), 22], [{ [from]: ago(6), ...v(150) }, 10], [{ [from]: ago(2), ...v(60) }, 5], ...['fr', 'ja', 'ko', 'es', 'de', 'da', 'it', 'sv', 'no', 'pt'].map(l => tongue(l, 60)), kind(35, 400, 5), kind(80, 300, 5), kind(10765, 400, 5), kind(99, 80, 3), kind(16, 300, 5), kind(10759, 400), kind(9648, 250), kind(10768, 80, 2)]; };
async function gather(type, most) { // one from each shelf in turn, so that a good comedy is not pushed out by the fortieth courtroom drama
  const k = type === 'film' ? 'movie' : 'tv', rows = []; await pool(shelves(type).flatMap(([q, pages], i) => Array.from({ length: pages }, (_, n) => ({ title: k + ' shelf ' + i, i, n, q }))), 8, async x => { const r = await ask('/discover/' + k, { sort_by: 'vote_average.desc', page: x.n + 1, ...x.q }); ((rows[x.i] ||= [])[x.n] = r.results || []); });
  const lines = rows.map(r => (r || []).flat().filter(x => x?.poster_path && x.backdrop_path && x.overview && !x.genre_ids?.includes(10770) && !(x.genre_ids?.includes(10402) && x.genre_ids.includes(99) && x.vote_count < 1500) && !(type === 'series' && x.genre_ids?.some(g => [10763, 10764, 10766, 10767].includes(g))) && (x.vote_average * x.vote_count + 6.4 * 120) / (x.vote_count + 120) >= (x.genre_ids?.includes(27) || x.genre_ids?.includes(35) ? 6.5 : 6.8))), out = new Map();
  for (let i = 0; out.size < most && lines.some(l => l.length); i++) for (const l of i % 2 ? lines : [lines[0], lines[1], lines[2], ...lines]) { const x = l?.shift(); if (x && out.size < most) out.set(x.id, x); } return [...out.values()].map(x => ({ x, type }));
}
let L = []; try {
  const store = await memo('library.json', {}), wanted = [...await gather('film', FILMS), ...await gather('series', SERIES)], now = Date.now(), have = new Set(T.map(t => t.type + t.tmdb.id)), stale = [];
  for (const { x, type } of wanted) { const k = type + x.id, s = store[k]; if (!s || now - s.at > (10 + x.id % 5) * 864e5) stale.push({ k, x, type, title: x.title || x.name, fresh: !s }); }
  stale.sort((a, b) => b.fresh - a.fresh); await pool(stale.filter((s, i) => s.fresh || i < 400), 8, async ({ k, x, type, title }) => {
    const t = { id: `${slug(title)}-${type}-${x.id}`, title, type, live: true, year: +(x.release_date || x.first_air_date || '').slice(0, 4) || null, platforms: [], genres: [], moods: [], ranks: [], links: {}, tmdb: { id: x.id, score: x.vote_average, votes: x.vote_count } }; await Live.details(t); for (const n of ['details_at', 'trailer', 'offers']) delete t[n]; if (t.synopsis && t.genres.length) store[k] = { at: now, t };
  });
  const names = new Set(wanted.map(w => w.type + w.x.id)); for (const k in store) if (!names.has(k) && now - store[k].at > 60 * 864e5) delete store[k]; await remember('library.json', store);
  L = [...names].filter(k => store[k] && !have.has(k)).map(k => JSON.parse(JSON.stringify(store[k].t))); say(`Library: ${L.length} more good titles, ${stale.filter(s => s.fresh).length} of them new.`);
} catch (e) { say('::warning::The library could not be renewed: ' + e.message); L = Object.values(await memo('library.json', {})).map(s => s.t).filter(t => !T.some(x => x.type === t.type && x.tmdb.id === t.tmdb.id)); }
// The names and numbers of the best known titles, so that a list brought from somewhere else can be recognised.
let A = await memo('atlas.json', null); if (!A || Date.now() - A.at > 25 * 864e5) try {
  A = { at: Date.now(), f: [], s: [] }; for (const [k, c, pages] of [['movie', 'f', +process.env.ATLAS || 260], ['tv', 's', Math.ceil((+process.env.ATLAS || 260) / 2.6)]]) { const rows = []; await pool(Array.from({ length: pages }, (_, n) => ({ title: 'atlas', n })), 8, async ({ n }) => { rows[n] = ((await ask('/discover/' + k, { sort_by: 'vote_count.desc', page: n + 1 })).results || []).map(x => [x.id, slug(x.title || x.name), (x.release_date || x.first_air_date || '').slice(0, 4)]); }); A[c] = rows.flat().filter(x => x && x[1]); }
  await remember('atlas.json', A);
} catch (e) { say('::warning::The atlas could not be renewed: ' + e.message); A = await memo('atlas.json', { f: [], s: [] }); }
say(`Atlas: ${A.f.length} films and ${A.s.length} series.`);
// 4c. What a title is made of: all its keywords, who wrote, shot and scored it, who is in it, which studio, and forty titles that the same people liked. Only numbers, and only for choosing better.
const DEEP = await memo('deep.json', {}); try {
  const now = Date.now(), old = 30 * 864e5, want = [...T, ...L].filter(t => t.tmdb?.id).map(t => ({ title: t.title, k: (t.type === 'film' ? 'f' : 's') + t.tmdb.id, id: t.tmdb.id, film: t.type === 'film' })).filter(w => !DEEP[w.k] || now - DEEP[w.k].at > old + (w.id % 9) * 864e5), fresh = want.filter(w => !DEEP[w.k]);
  await pool([...fresh, ...want.filter(w => DEEP[w.k]).slice(0, 300)], 8, async w => {
    const where = (w.film ? '/movie/' : '/tv/') + w.id, d = await ask(where, { append_to_response: `keywords,recommendations,${w.film ? 'credits' : 'aggregate_credits'}` }), more = d.recommendations?.total_pages > 1 ? (await ask(where + '/recommendations', { page: 2 })).results || [] : [];
    const c = d.credits || d.aggregate_credits || {}, crew = (c.crew || []).filter(x => /^(Director|Screenplay|Writer|Novel|Author|Comic Book|Original Music Composer|Director of Photography|Creator)$/.test(x.job || x.jobs?.[0]?.job || '')).map(x => x.id);
    DEEP[w.k] = { at: now, l: d.original_language || '', k: (d.keywords?.keywords || d.keywords?.results || []).map(x => x.id), p: [...new Set([...(d.created_by || []).map(x => x.id), ...crew])].slice(0, 9), c: (c.cast || []).slice(0, 8).map(x => x.id), s: (d.production_companies || []).slice(0, 3).map(x => x.id), r: [...(d.recommendations?.results || []), ...more].slice(0, 40).map(x => x.id) };
  });
  await remember('deep.json', DEEP); say(`What titles are made of: ${Object.keys(DEEP).length} known, ${fresh.length} of them new.`);
} catch (e) { say('::warning::The details for choosing could not be renewed: ' + e.message); await remember('deep.json', DEEP); }

// 5. Rotten Tomatoes scores. First Wikidata, which keeps them for most films and is free to reuse; then the ones read by hand for this app; then OMDb if there is a key.
const film = t => t.imdb_id && /^tt\d+$/.test(t.imdb_id); let open = 0, byHand = 0;
const got = new Map(), oldRt = await memo('rt.json', {}), day = Math.floor(today / 864e5), ids = [...T, ...L.filter(t => oldRt[t.imdb_id] == null ? !(t.imdb_id in oldRt) || t.tmdb.id % 15 === day % 15 : t.tmdb.id % 40 === day % 40)].filter(film).map(t => t.imdb_id); // the library is asked a little at a time
for (let i = 0; i < ids.length; i += 200) for (let go = 1; go <= 3; go++) try {
  const query = `SELECT ?imdb ?score ?date WHERE { VALUES ?imdb { ${ids.slice(i, i + 200).map(x => `"${x}"`).join(' ')} } ?i wdt:P345 ?imdb; p:P444 ?s. ?s ps:P444 ?score; pq:P447 wd:Q105584. OPTIONAL { ?s pq:P585 ?date } }`;
  const r = await fetch(process.env.WIKIDATA || 'https://query.wikidata.org/sparql', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json', 'user-agent': 'Affiche/1.0 (https://github.com/' + (process.env.GITHUB_REPOSITORY || 'affiche') + ')' }, body: 'query=' + encodeURIComponent(query), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('answer ' + r.status);
  for (const x of (await r.json()).results.bindings) { const m = /^(\d{1,3})\s?%$/.exec(x.score.value), at = x.date?.value || '', old = got.get(x.imdb.value); if (m && +m[1] <= 100 && (!old || at > old.at)) got.set(x.imdb.value, { at, rt: +m[1] }); }
  break;
} catch (e) { if (go === 3) say(`::warning::Wikidata did not answer for ${Math.min(200, ids.length - i)} titles (${e.message}). Their last known score is kept.`); else await new Promise(r => setTimeout(r, +process.env.WAIT || go * 10000)); }
for (const [id, s] of got) oldRt[id] = s.rt; if (got.size) for (const id of ids) if (!(id in oldRt)) oldRt[id] = null; // asked, and nobody knows
await remember('rt.json', oldRt);
for (const t of [...T, ...L]) if (oldRt[t.imdb_id] != null) { t.rt = oldRt[t.imdb_id]; open++; }
const checked = new Map((await list('data.js', 'DATA')).map(t => [plain(t.title) + t.type, t]));
for (const t of T) { const s = checked.get(plain(t.title) + t.type); if (!s || (s.type === 'film' && Math.abs((s.year || 0) - (t.year || 0)) > 1) || (s.season || 1) !== (t.season || 1)) continue; if (t.rt == null && s.rt != null) { t.rt = s.rt; byHand++; } if (t.imdb == null && s.imdb != null) t.imdb = s.imdb; }
say(`Rotten Tomatoes: ${open} scores from Wikidata, ${byHand} read by hand.`);
// OMDb: remembered between days so that the free allowance is enough
if (omdb) {
  let store = {}; try { store = JSON.parse(await fs.readFile(cacheFile, 'utf8')); } catch {}
  let left = 900, stop = false; const old = t => { const s = store[t.imdb_id]; return !s || Date.now() - s.at > (t.is_new ? 3 : 21) * 864e5; };
  await pool(T.filter(t => t.imdb_id && old(t)), 4, async t => {
    if (stop || left-- <= 0) return; const r = await fetch(`${process.env.OMDB_BASE || 'https://www.omdbapi.com/'}?apikey=${encodeURIComponent(omdb)}&i=${t.imdb_id}`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 401) { stop = true; say('::warning::OMDb refused the key, or today’s allowance is used up.'); return; } const d = await r.json(); if (d.Response === 'False') return;
    store[t.imdb_id] = { at: Date.now(), rt: parseInt((d.Ratings || []).find(x => x.Source === 'Rotten Tomatoes')?.Value) || null, imdb: parseFloat(d.imdbRating) || null };
  });
  for (const t of T) { const s = store[t.imdb_id]; if (s) { t.rt = s.rt ?? t.rt; t.imdb = s.imdb ?? t.imdb; } }
  await fs.mkdir(path.dirname(cacheFile), { recursive: true }); await fs.writeFile(cacheFile, JSON.stringify(store));
}

for (const t of [...T, ...C, ...L]) { t.synopsis = tidyText(t.synopsis); t.title = calm(t.title); }

// 6. Never replace a good day with a bad one
const on = new Set(T.flatMap(t => t.platforms)); say(`${T.length} titles on ${[...on].join(', ')}. ${official} from Netflix's own Top 10. ${C.filter(c => c.date > now).length} coming. ${T.filter(t => t.rt != null).length} with a Rotten Tomatoes score.`);
if (T.filter(big).length < MIN || ['Netflix', 'Prime Video', 'Disney+', 'HBO Max', 'Apple TV', 'Paramount+', 'Canal+', 'Arte'].filter(p => on.has(p)).length < 4) throw new Error(`Only ${T.length} titles on ${on.size} platforms: that cannot be right, so nothing was changed.`);

// Title logos: some are black, made for white paper. Look at a small copy of each and mark the dark ones, so the page can show them in white.
function brightness(png) { // plain 8-bit PNG only; anything else returns null
  if (png.readUInt32BE(0) !== 0x89504e47) return null; let at = 8, W, H, type, bits, lace, pal = null, trns = null; const data = [];
  while (at < png.length) { const n = png.readUInt32BE(at), k = png.toString('latin1', at + 4, at + 8), d = png.subarray(at + 8, at + 8 + n); at += n + 12; if (k === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); bits = d[8]; type = d[9]; lace = d[12]; } else if (k === 'PLTE') pal = d; else if (k === 'tRNS') trns = d; else if (k === 'IDAT') data.push(d); else if (k === 'IEND') break; }
  if (bits !== 8 || lace || W * H > 4e6) return null; const c = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]; if (!c) return null;
  const raw = zlib.inflateSync(Buffer.concat(data)), row = W * c; let prev = new Uint8Array(row), p = 0, light = 0, solid = 0, red = 0, cold = 0;
  for (let y = 0; y < H; y++) { const f = raw[p++], cur = Uint8Array.from(raw.subarray(p, p + row)); p += row;
    for (let i = 0; i < row; i++) { const a = i >= c ? cur[i - c] : 0, b = prev[i], q = i >= c ? prev[i - c] : 0; let v = 0; if (f === 1) v = a; else if (f === 2) v = b; else if (f === 3) v = (a + b) >> 1; else if (f === 4) { const e = a + b - q, x = Math.abs(e - a), z = Math.abs(e - b), w = Math.abs(e - q); v = x <= z && x <= w ? a : z <= w ? b : q; } cur[i] = cur[i] + v; }
    for (let x = 0; x < W; x++) { const i = x * c; let r, g, b, al = 255; if (type === 3) { const k = cur[i]; [r, g, b] = [pal[k * 3], pal[k * 3 + 1], pal[k * 3 + 2]]; al = trns && k < trns.length ? trns[k] : 255; } else if (type === 0 || type === 4) { r = g = b = cur[i]; if (type === 4) al = cur[i + 1]; } else { r = cur[i]; g = cur[i + 1]; b = cur[i + 2]; if (type === 6) al = cur[i + 3]; } light += (.3 * r + .59 * g + .11 * b) * al; red += r * al; cold += Math.max(g, b) * al; solid += al; }
    prev = cur; }
  return { light: solid ? light / solid : 255, full: solid / (255 * W * H), cool: solid > 0 && cold > red * 1.25 };
}
const LOGO = { 'Dune film': 'text', 'Only Murders in the Building series': 'white' }; // looked at by eye: this one cannot be read, that one needs to be white
const logoFile = path.join(root, '.cache', 'title-logos.json'); let seen = {}; try { seen = JSON.parse(await fs.readFile(logoFile, 'utf8')); } catch {}
await pool(C.filter(c => c.tmdb && c.img && !c.img.logo), 6, c => Live.pictures(c));
const withLogo = [...T, ...C, ...L].filter(t => t.img?.logo);
await pool(withLogo, 10, async t => {
  const name = t.img.logo.split('/').pop(); if (!(name in seen) || (seen[name] && !('cool' in seen[name]))) { const r = await fetch(t.img.logo.replace(/\/w\d+\//, '/w92/'), { signal: AbortSignal.timeout(20000) }); if (!r.ok) { t.img.logo = null; return; } seen[name] = brightness(Buffer.from(await r.arrayBuffer())); }
  const b = seen[name]; if (b && b.full > .93) t.img.logo = null; else if (b && (b.light < 72 || (b.cool && b.light < 100))) t.img.logoDark = true; /* deep green or blue disappears on a coloured page, red does not */ const own = LOGO[`${t.title} ${t.type}`]; if (own === 'text') t.img.logo = null; else if (own === 'white') t.img.logoDark = true; // a full rectangle is a picture, not a logo
});
await fs.mkdir(path.dirname(logoFile), { recursive: true }); await fs.writeFile(logoFile, JSON.stringify(seen));
say(`Title logos: ${withLogo.filter(t => t.img.logo).length} of ${T.length + C.length + L.length}, ${withLogo.filter(t => t.img.logoDark).length} turned white.`);

const logos = await Live.logos().catch(() => ({})); say(`Logos: ${Object.keys(logos).join(', ') || 'none, so names in letters'}.`);
const slim = t => { const o = {}; for (const k of ['id', 'title', 'title_fr', 'type', 'year', 'season', 'date', 'note', 'platforms', 'released', 'genres', 'moods', 'runtime', 'minutes', 'synopsis', 'why', 'rt', 'imdb', 'ranks', 'links', 'tmdb', 'trailerKey', 'director', 'creators', 'added', 'rel', 'tags']) { const v = t[k]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v; }
  if (t.live) o.live = true; if (t.kids) o.kids = true; if (t.next_episode >= today.toISOString().slice(0, 10)) o.next = t.next_episode; if (t.cast?.length) o.cast = t.cast.slice(0, 4).map(c => ({ name: c.name || c })); if (t.img) o.img = { poster: t.img.poster, backdrop: t.img.backdrop, ...(t.img.clean ? { clean: t.img.clean } : {}), ...(t.img.logo ? { logo: t.img.logo, logoR: Math.round((t.img.logoR || 2.6) * 100) / 100, ...(t.img.logoDark ? { logoDark: true } : {}) } : {}) }; if (t.providers?.link) o.providers = { link: t.providers.link };
  if (t.trailerKey) o.links = { ...o.links, trailer: 'https://www.youtube.com/watch?v=' + t.trailerKey }; return o; };
const S = await list('starters.js', 'STARTERS');
const locals = new Map(); await pool(S, 6, async s => { const r = (await Live.search(s.title)).find(x => x.type === s.type && Math.abs((x.year || 0) - s.year) < 2); if (r?.img) { await Live.details(r).catch(() => {}); s.img = slim(r).img; s.tmdb = r.tmdb; if (r.rel?.length) s.rel = r.rel; if (r.tags?.length) s.tags = r.tags; locals.set(s, r.local); } });

{ const been = new Set([...[...T, ...C, ...S, ...L].map(t => t.tmdb?.id), ...A.f.map(x => x[0]), ...A.s.map(x => x[0]), ...Object.keys(joined).map(k => +/-(\d+)@/.exec(k)?.[1])]); for (const t of [...T, ...C, ...S, ...L]) if (t.rel?.length) { t.rel = t.rel.filter(n => been.has(n)); if (!t.rel.length) t.rel = [0]; } } // [0]: TMDB had an answer, but none of it was ever here
// What follows from the TMDB number, and the start of every picture's address, is written once, at the end of the file. The page still sees the full list.
const wide = t => { const I = 'https://image.tmdb.org/t/p/', n = t.tmdb && t.tmdb.id, f = t.type === 'film', g = t.img, k = f ? 'movie' : 'tv'; if (g) for (const [x, w] of [['poster', 'w342'], ['backdrop', 'w780'], ['clean', 'w780'], ['logo', 'w500']]) if (g[x] && g[x][0] === '/') g[x] = I + w + g[x]; if (typeof t.links === 'string') t.links = { trailer: t.trailerKey ? 'https://www.youtube.com/watch?v=' + t.trailerKey : null, rt: null, imdb: t.links ? 'https://www.imdb.com/title/' + t.links : null, letterboxd: f ? 'https://letterboxd.com/tmdb/' + n : null, trakt: 'https://trakt.tv/search/tmdb/' + n + '?id_type=' + (f ? 'movie' : 'show'), tmdb: 'https://www.themoviedb.org/' + k + '/' + n }; if (t.providers === 1) t.providers = { link: 'https://www.themoviedb.org/' + k + '/' + n + '/watch?locale=FR' }; if (t.cast) t.cast = t.cast.map(c => c.name ? c : { name: c }); return t; };
const alike = (a, b) => { const o = x => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, o(x[k])])) : Array.isArray(x) ? x.map(o) : x; return JSON.stringify(o(a)) === JSON.stringify(o(b)); };
const short = t => { const full = JSON.parse(JSON.stringify(t)), s = JSON.parse(JSON.stringify(t)), cut = (k, v) => { const old = s[k]; s[k] = v; if (!alike(wide(JSON.parse(JSON.stringify(s))), full)) s[k] = old; };
  if (s.img) cut('img', Object.fromEntries(Object.entries(s.img).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+(?=\/)/, '') : v]))); if (s.cast) cut('cast', s.cast.map(c => c.name)); if (s.links) cut('links', (s.links.imdb || '').replace(/.*\/title\//, '')); if (s.providers) cut('providers', 1); return s; }; // a shorter form is only used when it opens to exactly the same title
const lines = (name, items, small) => `const ${name} = [\n${items.map(x => JSON.stringify(small ? short(x) : x).replace(/</g, '\\u003c')).join(',\n')}\n]${small ? `.map(${wide})` : ''};\n`;
const nice = today.toLocaleString('en-GB', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const meta = { auto: true, logos, at: today.toISOString(), checked: nice, sources: 'TMDB, JustWatch, Netflix and Wikidata', ranks: official ? 'The Netflix Top 10 is Netflix’s own weekly list for France. On the other platforms, titles are sorted by popularity on TMDB.' : 'Titles are sorted by popularity on TMDB.' };
await fs.writeFile(path.join(dist, 'data.js'), `const META = ${JSON.stringify(meta)};\n` + lines('DATA', T.map(slim), true));
await fs.writeFile(path.join(dist, 'coming.js'), lines('COMING', C.map(slim), true));
await fs.writeFile(path.join(dist, 'starters.js'), lines('STARTERS', S));
await fs.writeFile(path.join(dist, 'library.js'), lines('LIBRARY', L.map(t => { const { note, added, ranks, why, ...o } = slim(t); if (o.img) delete o.img.clean; if (o.cast) o.cast = o.cast.slice(0, 3); return o; }), true));
await fs.writeFile(path.join(dist, 'atlas.js'), `const ATLAS = ${JSON.stringify({ f: A.f.map(x => `${x[1]}~${x[2]}~${x[0].toString(36)}`).join(' '), s: A.s.map(x => `${x[1]}~${x[2]}~${x[0].toString(36)}`).join(' ') })};\n`);
{ const all = [...T, ...L].filter(t => t.tmdb?.id).map(t => (t.type === 'film' ? 'f' : 's') + t.tmdb.id).filter(k => DEEP[k]), DROP = new Set([179431, 179430, 187056, 9672, 818]), rank = f => { const n = new Map(); all.forEach(k => f(DEEP[k]).forEach(x => n.set(x, (n.get(x) || 0) + 1))); return new Map([...n].filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).map(([x], i) => [x, i.toString(36)])); }; // what only one title has says nothing about another
  const K = rank(d => d.k.filter(x => !DROP.has(x))), P = rank(d => [...d.p.map(x => 'p' + x), ...d.c.map(x => 'c' + x), ...d.s.map(x => 's' + x)]), has = new Set(all), R = rank(d => d.r), code = (m, l) => l.map(x => m.get(x)).filter(x => x != null).join('.');
  await fs.writeFile(path.join(dist, 'deep.js'), `const DEEP = ${JSON.stringify(Object.fromEntries(all.map(k => { const d = DEEP[k], f = k[0]; return [k, [d.l, code(K, d.k), code(P, d.p.map(x => 'p' + x)), code(P, d.c.map(x => 'c' + x)), code(P, d.s.map(x => 's' + x)), d.r.filter(x => R.has(x) || has.has(f + x)).map(x => x.toString(36)).join('.')].join('|')]; })))};\n`); }
for (const l of ['fr', 'es', 'de']) await fs.writeFile(path.join(dist, 'lang', `${l}.library.js`), `Object.assign(window.STORIES ||= {}, ${JSON.stringify(Object.fromEntries(L.filter(t => t.local?.[l]).map(t => [(t.type === 'film' ? 'f' : 's') + t.tmdb.id, t.local[l]]))).replace(/</g, '\\u003c')});\n`);
// Titles and stories in the other languages, one file each, only fetched by someone who chose that language.
for (const l of ['fr', 'es', 'de']) {
  const o = {}; for (const t of [...T, ...C, ...S]) { const x = (t.local || locals.get(t))?.[l]; if (x && t.tmdb?.id) o[(t.type === 'film' ? 'f' : 's') + t.tmdb.id] = x; }
  await fs.writeFile(path.join(dist, 'lang', `${l}.stories.js`), `window.STORIES = ${JSON.stringify(o).replace(/</g, '\\u003c')};\n`); say(`${Object.keys(o).length} titles and stories in ${l}.`);
}
{ const p = path.join(dist, 'index.html'), x = await fs.readFile(p, 'utf8'); await fs.writeFile(p, x.replace('data-with=""', 'data-with=".stories"')); }
await remember('ids.json', JSON.parse(kept.get(IDS) || '{}'));
for (const [f, a] of [['index.html', '<script src="live.js"></script>\n'], ['sw.js', '"live.js", ']]) { const p = path.join(dist, f), x = await fs.readFile(p, 'utf8'); await fs.writeFile(p, x.replace(a, '')); } await fs.rm(path.join(dist, 'live.js'), { force: true });
// The version of the app's own files, so that every device fetches a new version whole and only when something changed.
const { createHash } = await import('node:crypto'), stamp = createHash('sha256'); for (const f of (await fs.readdir(dist, { recursive: true })).sort()) if (/\.(html|css|js|woff2|webp|svg)$/.test(f) && !/^(data|coming|starters|library|atlas|deep|sw)\.js$|\.(stories|library)\.js$/.test(f)) stamp.update(f).update(await fs.readFile(path.join(dist, f)));
const sw = await fs.readFile(path.join(dist, 'sw.js'), 'utf8'); await fs.writeFile(path.join(dist, 'sw.js'), sw.replace(/affiche-shell-[\w]+/, 'affiche-shell-' + stamp.digest('hex').slice(0, 10)));
say('Website written to dist/.');
