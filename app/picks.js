/* How Affiche chooses. Every title is compared with each thing you enjoyed, and the few closest ones decide, so loving both
   Arrival and The Hangover gives you more of each instead of something in the middle.
   What counts, strongest first: people who liked that also liked this (TMDB), the same small themes, the same makers, the same genres, the same time. */
(function (root) {
  'use strict';
  const tagsOf = t => t.tags || (root.Taste ? root.Taste.tagsOf(t) : []), id = t => (t.tmdb && t.tmdb.id) || 0, makers = t => [].concat(t.director ? String(t.director).split(', ') : [], t.creators || []), faces = t => (t.cast || []).slice(0, 4).map(c => c.name || c);
  const merit = t => { const v = t.tmdb ? t.tmdb.votes || 0 : 0, s = t.tmdb && t.tmdb.score > 0 ? (t.tmdb.score * v + 6.4 * 120) / (v + 120) : 0, parts = []; if (s) parts.push((s - 6.4) / 1.9); if (t.rt != null) parts.push((t.rt - 62) / 33); if (t.imdb != null) parts.push((t.imdb - 6.6) / 1.9); return parts.length ? Math.max(-1, Math.min(1.1, parts.reduce((a, b) => a + b, 0) / parts.length)) : 0; }; // 0 is fine, 1 is superb
  const DULL = new Set(['Drama', 'Action', 'Adventure', 'Comedy', 'Family']);

  /* Well known counts for a title up to a point. Past it you have most likely seen it already, and the other films of a saga you loved even more so. */
  const fame = (t, shy = 1) => { const v = (t.tmdb && t.tmdb.votes || 0) * (t.type === 'series' ? 2.2 : 1); return Math.min(1, Math.log10(v + 1) / 3.7) * .6 - (v > 9000 ? Math.min(1, Math.log10(v / 9000) / .55) * .6 * shy : 0); };
  const stem = t => plain((t.title_en || t.title).replace(/^(The|A|An) /, '').split(/: | - | & the /)[0].replace(/\b(vol\.?|part|chapter|volume|season)\b.*$/i, '').replace(/\s+([0-9]+|[IVX]+)$/, '')), saga = (a, b) => { const x = stem(a), y = stem(b); if (x.length < 4 || y.length < 4) return false; if (x === y) return true; const [s, l] = x.length < y.length ? [x, y] : [y, x]; return s.length > 5 && l.startsWith(s); };
  const plain = s => String(s || '').normalize('NFD').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

  /* loved: [[title, weight]], wanted: the same for Watch later, no: hidden titles, outside: { 'f603': weight } for titles that Affiche only knows by number */
  function model({ loved = [], wanted = [], no = [], outside = {}, history = 0, now = new Date().getFullYear() }, all) {
    const N = all.length || 1, count = {}, add = (k, n = 1) => { count[k] = (count[k] || 0) + n; };
    all.forEach(t => { (t.genres || []).forEach(g => add('g' + g)); tagsOf(t).forEach(x => add('#' + x)); });
    const idf = k => Math.log(1 + N / (1 + (count[k] || 0))), traits = new Map();
    const look = t => { let o = traits.get(t); if (o) return o; const g = {}, h = {}; let gn = 0, hn = 0; (t.genres || []).forEach(x => { const v = idf('g' + x); g[x] = v; gn += v * v; }); tagsOf(t).forEach(x => { const v = idf('#' + x); h[x] = v; hn += v * v; }); o = { g, gn: Math.sqrt(gn) || 1, h, hn: Math.sqrt(hn) || 1, rel: new Map((t.rel || []).map((n, i) => [n, i])), m: new Set(makers(t)), c: new Set(faces(t)) }; traits.set(t, o); return o; };
    const cos = (a, an, b, bn) => { let s = 0; for (const k in a) if (k in b) s += a[k] * b[k]; return s / (an * bn); };
    function near(a, b) { // how close two titles are, and the best single reason
      const A = look(a), B = look(b), same = a.type === b.type; let rel = 0, co = 0;
      if (same) { const i = A.rel.get(id(b)), j = B.rel.get(id(a)); rel = (i == null ? 0 : 1 / (1 + i * .07)) + (j == null ? 0 : 1 / (1 + j * .07)); const [s, l] = A.rel.size < B.rel.size ? [A.rel, B.rel] : [B.rel, A.rel]; if (s.size > 2) { let n = 0; s.forEach((_, k) => { if (l.has(k)) n++; }); co = n / Math.sqrt(s.size * l.size); } }
      const th = cos(A.h, Math.max(A.hn, 3.2), B.h, Math.max(B.hn, 3.2)), ge = cos(A.g, A.gn, B.g, B.gn); let maker = 0, cast = 0; A.m.forEach(x => { if (B.m.has(x)) maker = 1; }); A.c.forEach(x => { if (B.c.has(x)) cast++; });
      const years = Math.exp(-Math.abs((a.year || 2010) - (b.year || 2010)) / 16);
      return { s: Math.min(rel, 1.5) * .55 + co * .6 + th * .8 + ge * .35 + maker * .6 + Math.min(cast, 2) * .25 + years * .2 + (same ? .1 : 0) + (!!a.kids !== !!b.kids ? -.5 : 0), rel, co, th, ge, maker };
    }
    const sources = [...loved.map(([t, w]) => [t, w, 1]), ...wanted.map(([t, w]) => [t, w, 0])], hate = no.filter(t => t.genres), far = Object.entries(outside).map(([k, w]) => [k[0] === 'f' ? 'film' : 'series', +k.slice(1), w]), farBy = new Map(far.map(([ty, n, w]) => [ty + n, w])), scores = new Map();
    function score(t) {
      let o = scores.get(t); if (o) return o; const S = [];
      for (const [s, w, l] of sources) { if (s === t || s.key === t.key) continue; const n = near(s, t); S.push({ t: s, v: n.s * w, n, l }); }
      let out = 0; if (far.length && t.rel) for (const n of t.rel) { const w = farBy.get(t.type + n); if (w) out += w; }
      S.sort((a, b) => b.v - a.v); const top = S.slice(0, 4), lead = top.reduce((a, x, i) => a + x.v * [.5, .25, .15, .1][i], 0), mean = S.length ? S.reduce((a, x) => a + x.v, 0) / S.length : 0, out2 = Math.min(1, out / 3) * .5;
      const cold = hate.length ? Math.max(0, ...hate.map(h => near(h, t).s)) : 0;
      o = { like: lead + mean * .45 + out2 - Math.max(0, cold - .75) * .5, top: S, merit: merit(t) }; scores.set(t, o); return o;
    }
    const shy = history > 80 ? .35 : 1, heads = loved.map(x => x[0]); // with your whole history here, nothing has to be guessed
    const guessSeen = t => shy * (heads.some(h => h.type === t.type && h.key !== t.key && (t.year || 0) < now && saga(h, t)) ? .55 : 0);
    const value = t => { const o = score(t); return o.value ??= o.like + o.merit * (sources.length || far.length ? .6 : 1) + fame(t, shy) - guessSeen(t); };
    /* The reason in words, and only a real one. */
    function why(t, said = {}) { const real = score(t).top.slice(0, 8).filter(x => x.n.rel > 0 || x.n.maker || x.n.co > .22 || x.n.th > .3 || (x.n.ge > .6 && (t.genres || []).some(g => !DULL.has(g) && (x.t.genres || []).includes(g)))).map(x => ({ ...x, v: x.v - (said[x.t.key] || 0) * .22 })).sort((a, b) => b.v - a.v)[0]; if (real) said[real.t.key] = (said[real.t.key] || 0) + 1; return real || null; }
    /* The best ones, without five of the same kind: each new pick loses points for looking like the ones before it. */
    function spread(items, n, { apart = .55, bonus } = {}) {
      const left = items.map(t => [value(t) + (bonus ? bonus(t) : 0), t]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(60, n * 5)), out = []; while (out.length < n && left.length) { let b = 0, bs = -1e9; for (let i = 0; i < left.length; i++) { const s = left[i][0] - (left[i][2] || 0); if (s > bs) { bs = s; b = i; } } const [[, t]] = left.splice(b, 1); out.push(t); left.forEach(x => { x[2] = Math.max(x[2] || 0, near(t, x[1]).s * apart) + .012 * out.length * (x[1].genres?.[0] === t.genres?.[0] ? 1 : 0); }); } return out;
    }
    return { near, score, value, why, spread, size: sources.length + far.length };
  }

  /* ---- lists from somewhere else: Letterboxd, Trakt and IMDb let everyone download their own ---- */
  function table(text) { // CSV, with quotes and line breaks inside them
    const rows = [[]]; let cell = '', q = false; text = text.replace(/^\uFEFF/, ''); for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === ',') { rows.at(-1).push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; rows.at(-1).push(cell); cell = ''; rows.push([]); } else cell += c; } rows.at(-1).push(cell);
    const head = (rows.shift() || []).map(h => h.trim().toLowerCase()); return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }
  async function unzip(buffer) { // a zip file, read by hand: only the .csv and .json files inside
    const b = new DataView(buffer), n = buffer.byteLength, out = []; let e = n - 22; while (e >= 0 && b.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
    let at = b.getUint32(e + 16, true); for (let i = b.getUint16(e + 10, true); i > 0 && b.getUint32(at, true) === 0x02014b50; i--) { const way = b.getUint16(at + 10, true), size = b.getUint32(at + 20, true), big = b.getUint32(at + 24, true), ln = b.getUint16(at + 28, true), from = b.getUint32(at + 42, true), name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, ln)); at += 46 + ln + b.getUint16(at + 30, true) + b.getUint16(at + 32, true);
      if (!/\.(csv|json)$/i.test(name) || big > 6e7 || (way && way !== 8)) continue; const start = from + 30 + b.getUint16(from + 26, true) + b.getUint16(from + 28, true), raw = new Uint8Array(buffer, start, size); out.push([name, way ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw)]); }
    return out;
  }
  const series = s => /series|show|tv|episode/i.test(s || '') && !/tv movie|tv special/i.test(s || '');
  /* One file becomes lines like { title, year, type, tmdb, imdb, kind: 'want' | 'love' | 'seen', at }. */
  function lines(name, text) {
    const file = name.split('/').pop().toLowerCase(), out = [], push = o => { if (o.title || o.tmdb || o.imdb) out.push(o); }, when = s => Date.parse(s) || 0;
    if (/\.json$/.test(file)) {
      let d; try { d = JSON.parse(text); } catch { return out; } if (!Array.isArray(d)) d = Array.isArray(d?.items) ? d.items : []; const kind = /watch-?_?list/.test(file) ? 'want' : /rating/.test(file) ? 'rate' : /favou?rite/.test(file) ? 'love' : /watched|history/.test(file) ? 'seen' : ''; if (!kind) return out;
      for (const x of d) { const m = x?.movie, s = x?.show, t = m || s; if (!t || (kind === 'rate' && (x.episode || x.season))) continue; if (kind === 'rate' && !(+x.rating)) continue; push({ title: t.title, year: +t.year || 0, type: m ? 'film' : 'series', tmdb: +t.ids?.tmdb || 0, imdb: t.ids?.imdb || '', kind: kind === 'rate' ? +x.rating >= 8 ? 'love' : 'seen' : kind, at: when(x.listed_at || x.rated_at || x.last_watched_at || x.watched_at) }); } return out;
    }
    if (/^(reviews|comments|profile|orphaned|deleted)/.test(file) || /\/(deleted|orphaned)\//.test(name)) return out; const rows = table(text), h = rows[0] || {};
    if ('const' in h && 'title' in h) { const rated = 'your rating' in h && rows.some(r => +r['your rating']) && !/watch/.test(file); for (const r of rows) { if (/game|podcast|music|episode$/i.test(r['title type'] || '')) continue; push({ title: r.title, other: r['original title'], year: +r.year || 0, type: series(r['title type']) ? 'series' : 'film', imdb: r.const, kind: rated ? +r['your rating'] >= 8 ? 'love' : 'seen' : 'want', at: when(r['date rated'] || r.created) }); } return out; }
    if ('name' in h && 'letterboxd uri' in h) { const kind = /watchlist/.test(file) ? 'want' : /likes|films/.test(name.toLowerCase()) && /likes/.test(name.toLowerCase()) ? 'love' : /rating|diary/.test(file) ? 'rate' : /watched/.test(file) ? 'seen' : ''; if (!kind) return out; for (const r of rows) push({ title: r.name, year: +r.year || 0, type: 'film', kind: kind === 'rate' ? +r.rating >= 4 ? 'love' : 'seen' : kind, at: when(r.date) }); return out; }
    if ('title' in h) for (const r of rows) push({ title: r.title, year: +(r.year || '').slice(0, 4) || 0, type: series(r.type) ? 'series' : 'film', tmdb: +(r.tmdb_id || r.tmdbid || r.tmdb) || 0, imdb: r.imdb_id || r.imdbid || r.imdb || '', kind: /watch-?_?list/.test(file) ? 'want' : +(r.rating || r.rating10) >= 8 ? 'love' : /watch-?_?list|want/.test(r.list || '') ? 'want' : 'seen', at: 0 });
    return out;
  }
  async function read(files) { const out = []; for (const f of files) { const buf = await f.arrayBuffer(), zip = new DataView(buf).byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50; for (const [n, t] of zip ? await unzip(buf) : [[f.name, new TextDecoder().decode(buf)]]) out.push(...lines(n, t)); } // one title can be in several files: loved says more than wanted, wanted more than seen
    const best = new Map(), rank = { love: 3, want: 2, seen: 1 }; for (const x of out) { const k = (x.tmdb ? x.type + x.tmdb : plain(x.title) + x.year), old = best.get(k); if (!old) best.set(k, { ...x, was: x.kind !== 'want' }); else { old.was ||= x.kind !== 'want'; old.at = Math.max(old.at, x.at); if (rank[x.kind] > rank[old.kind]) old.kind = x.kind; } } return [...best.values()].map(x => x.kind === 'want' && x.was ? { ...x, kind: 'seen' } : x); }
  root.Picks = { model, merit, fame, saga, table, unzip, lines, read, plain };
})(typeof window !== 'undefined' ? window : globalThis);
