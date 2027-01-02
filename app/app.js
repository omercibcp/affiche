/* Affiche. One code base, two places to run:
   - hosted: cannot load anything from other sites, so it uses data.js and its own stand-in covers;
   - on your own computer or phone: with a TMDB key, live.js brings official posters, trailers and today's titles. */
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (a, x, b) => Math.max(a, Math.min(b, x));
const raw = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch {} } };
/* Several people can use one browser. Each profile has its own lists, filters and wall; the first one keeps the plain names it always had. */
const MINE = ['wall.pins', 'wall.nope', 'wall.later', 'wall.waiting', 'affiche.kept', 'affiche.seen', 'affiche.filters', 'affiche.decide', 'affiche.asked', 'affiche.mode', 'affiche.zoom', 'affiche.plezy', 'affiche.lang', 'affiche.type', 'affiche.shown', 'affiche.sync', 'affiche.lock', 'affiche.any', 'affiche.hand', 'affiche.passed', 'affiche.ext'];
const readWho = () => { const w = raw.get('affiche.who'), list = (Array.isArray(w?.list) ? w.list : []).filter(p => typeof p?.id === 'string' && /^[a-z0-9]{1,12}$/.test(p.id)).map(p => ({ id: p.id, name: String(p.name || '').slice(0, 24), face: clamp(0, Math.round(+p.face) || 0, 40), uid: /^[a-z0-9]{4,16}$/.test(p.uid) ? p.uid : undefined })); if (!list.length) list.push({ id: 'me', name: '', face: 0 }); return { now: list.some(p => p.id === w?.now) ? w.now : list[0].id, list }; };
let WHO = readWho(); try { const mine = sessionStorage.getItem('affiche.here'); if (WHO.list.some(p => p.id === mine)) WHO.now = mine; else if (WHO.list.length === 1 && !raw.get(WHO.now === 'me' ? 'affiche.lock' : `p.${WHO.now}.affiche.lock`)) sessionStorage.setItem('affiche.here', WHO.now); } catch {} // each tab stays with its own person
const saveWho = (edit = l => l) => { WHO = { now: WHO.now, list: edit(readWho().list) }; raw.set('affiche.who', WHO); }; // always change the newest list: another tab may have added someone
const me = () => WHO.list.find(p => p.id === WHO.now) || WHO.list[0], slot = (k, id = WHO.now) => id === 'me' || !MINE.includes(k) ? k : `p.${id}.${k}`;
const store = { get(k, d = null) { k = slot(k); try { const v = JSON.parse(localStorage.getItem(k)); return v == null || (d !== null && (typeof v !== typeof d || Array.isArray(v) !== Array.isArray(d))) ? d : v; } catch { return d; } }, set(k, v) { raw.set(slot(k), v); } };
const slug = s => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const LOC = window.LANG?.loc || 'en-GB', STORY = window.STORIES || null; // dates, titles and stories follow the language of the profile
const ANDROID = /Android/.test(navigator.userAgent) && !/AfficheApp/.test(navigator.userAgent); // Android, but not already in the app
const HOSTED = !!window.claude || /claude/.test(location.hostname);
const LITE = /AfficheTV|AFT|Silk|SMART-TV|Tizen|Web0S/i.test(navigator.userAgent) || (navigator.deviceMemory && navigator.deviceMemory <= 1);
if (LITE) document.body.classList.add('lite');
const CALM = !LITE && /Android/.test(navigator.userAgent); // phones and tablets: same look, without the effects that cost the most
if (CALM) document.body.classList.add('calm');
const glide = () => LITE || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth';
const wall = $('#wall'), field = $('#field'), page = $('#page'), sheet = $('#sheet');

/* ---------- catalogue ---------- */
const DAY = 864e5, TODAY = new Date();
let T = [], L = [], by = new Map(), live = false, saved = []; // L: the library, good titles from any year, on a platform or not
// // saved: the snapshot, plus a copy of what was enjoyed
const PLATS = ['Netflix', 'Prime Video', 'Disney+', 'HBO Max', 'Apple TV', 'Paramount+', 'Canal+', 'Arte', 'Crunchyroll', 'MUBI', 'TF1+', 'M6+'];
const EXTRA = new Set(['Crunchyroll', 'MUBI', 'TF1+', 'M6+']); // smaller ones: only shown to people who tick them
const SHORT = { 'Prime Video': 'Prime', 'HBO Max': 'HBO', 'Apple TV': 'Apple' };
const since = t => (t.added || '') > (t.released || '') ? t.added : t.released || ''; // released, or joined a platform
const ages = new Map(), ageOf = d => { let a = ages.get(d); if (a === undefined) ages.set(d, a = (TODAY - new Date(d + 'T12:00')) / DAY); return a; };
const age = t => since(t) ? ageOf(since(t)) : 9999;
const isNew = t => age(t) < 62 && age(t) > -1;
const best = t => Math.min(99, ...(t.ranks || []).map(r => r.pos));
const fair = t => (t.tmdb.score * t.tmdb.votes + 6.4 * 120) / (t.tmdb.votes + 120); // a 9.0 from ten people is not a 9.0
const weak = t => t.rt != null ? t.rt < 60 : t.imdb != null ? t.imdb < 6.2 : t.tmdb ? t.tmdb.votes > 7 && t.tmdb.score < 6 : false;
const quality = t => t.rt ?? (t.imdb != null ? t.imdb * 10 + 8 : t.tmdb ? fair(t) * 10 + 4 : 66);
/* Heat: high in a Top 10, recently arrived, well reviewed. Lower is hotter. */
const REACH = { 'Netflix': 0, 'Prime Video': .6, 'Disney+': 1, 'HBO Max': 1.2, 'Apple TV': 2, 'Paramount+': 2.6, 'Canal+': 2.6, 'Arte': 4 }; // more people have the first ones
const heat = t => Math.min(best(t), 26) + Math.min(5, ...t.platforms.map(p => REACH[p] ?? 3)) - (isNew(t) ? 5 : 0) - (quality(t) - 70) / 14;
const today36 = Math.floor(Date.now() / 864e5), luck = t => { let h = today36 * 7919; for (const c of t.key || t.title) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return (h % 1000) / 1000 * 5 - 2.5; }; // the wall is dealt a little differently every day
const byHeat = items => { const h = new Map(items.map(t => [t, heat(t) - pull(t) + luck(t)])); return [...items].sort((a, b) => h.get(a) - h.get(b)); };
function mix(items) { // keep the order, but never let one platform run three in a row
  const rest = [...items], out = [];
  while (rest.length) { const a = out.at(-1)?.platforms[0], b = out.at(-2)?.platforms[0]; let i = a && a === b ? rest.findIndex(t => t.platforms[0] !== a) : 0; out.push(rest.splice(Math.max(0, i), 1)[0]); }
  return out;
}
const fill = t => { t.id = String(t.id || slug(t.title)).replace(/[^\w-]/g, ''); for (const k of ['rt', 'imdb']) if (t[k] != null) { t[k] = +t[k]; if (!(t[k] >= 0)) t[k] = null; } t.genres ||= []; t.moods ||= []; t.platforms ||= []; t.ranks ||= []; t.links ||= {}; if (t.own) { const x = STORY?.[(t.type === 'film' ? 'f' : 's') + t.tmdb?.id]; if (x && !t.title_en) { t.title_en = t.title; if (x[0]) t.title = x[0]; if (x[1]) t.synopsis = x[1]; } t.key = t.own; return t; } if (STORY && !t.title_en && t.tmdb?.id) { const x = STORY[(t.type === 'film' ? 'f' : 's') + t.tmdb.id]; if (x) { t.tags ||= window.Taste?.tagsOf(t); t.title_en = t.title; if (x[0]) t.title = x[0]; if (x[1]) t.synopsis = x[1]; } } const own = slug(t.title_en || t.title); if (t.date) { t.key = t.season > 1 ? own + '-s' + t.season : own; return t; } const k = own, base = t.id.replace(/-((\d{4}|undated)(-(film|series))?|(film|series)-\d+)$/, ''), bare = x => x.replace(/-/g, ''); t.key = !k || (t.live && base !== t.id && bare(base) === bare(k)) ? t.id : k; return t; }; // the key always comes from the English title; live.js gives a second title of the same name its own id
/* What is coming. On its day a title moves by itself from the calendar to the wall, so even a saved copy of this page keeps up. */
const COMINGS = typeof COMING === 'undefined' ? [] : COMING;
let U = [], soon = COMINGS; const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysTo = date => Math.round((new Date(date + 'T12:00') - new Date(ymd(new Date()) + 'T12:00')) / DAY);
function arrivals(items) {
  const out = [...items], here = new Map(items.map(t => [slug(t.title) + t.type, t])); U = [];
  for (const c of soon) {
    if (daysTo(c.date) > 0) { U.push(fill({ ...c })); continue; }
    const old = here.get(slug(c.title) + c.type), { date, id, note, ...rest } = c;
    if (old) { old.released = date; if (c.season) old.season = c.season; if (!(old.platforms || []).includes(c.platforms[0])) old.platforms = [...(old.platforms || []), c.platforms[0]]; } else out.push({ ...rest, id: id.replace(/^next-/, ''), released: date });
  }
  U.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); return out;
}
function catalogue(items, isLive) { T = arrivals(items).map(fill); live = isLive; const shownNow = sheet.open && by.get(sheet.dataset.id); saved = [...Object.values(kept), ...DATA].map(fill); by = new Map([...saved, ...(shownNow ? [shownNow] : []), ...L, ...S, ...U, ...T].map(t => [t.id, t])); if (!isLive) Covers.spread?.(mix(T.filter(t => !t.img).sort((a, b) => heat(a) - heat(b)))); }
/* The library comes a moment after the page. A title that is also on the wall stays the wall's; two different ones with the same name get their year as well. */
const script = src => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.append(e); });
const stock = () => stock.p ||= (HOSTED || !INFO.auto ? Promise.reject(0) : Promise.all([script('library.js'), window.LANG && window.LANG.code !== 'en' ? script(`lang/${window.LANG.code}.library.js`).catch(() => {}) : 0])).then(() => {
  const here = new Set(T.map(t => t.type + t.tmdb?.id)), name = t => slug(t.title_en || t.title), names = {}; for (const t of [...T, ...LIBRARY]) names[name(t)] = (names[name(t)] || 0) + 1;
  L = LIBRARY.filter(t => !here.has(t.type + t.tmdb?.id)).map(t => { const k = name(t); t.own = !k ? t.id : names[k] > 1 ? `${k}-${t.year || t.type}` : k; t.lib = true; return fill(t); }); for (const t of L) if (!by.has(t.id)) by.set(t.id, t); taste.cache = null; return L;
}).catch(() => L);
const S = STARTERS.map(t => fill({ ...t, id: 'start-' + slug(t.title), starter: true, rt: null, imdb: null }));

/* ---------- covers ---------- */
const look = t => Covers.art(t);
/* A big picture gets the file that fits the screen: posters exist up to 780 wide, landscape ones up to 1280, above that there is the original. */
const large = (u, px, poster) => { if (!u) return u; const w = px * (window.devicePixelRatio || 1); return u.replace(/\/t\/p\/w\d+\//, `/t/p/${LITE || CALM ? poster ? 'w780' : 'w1280' : w <= (poster ? 826 : 800) ? 'w780' : w <= 1340 && !poster ? 'w1280' : 'original'}/`); };
const sized = (u, w) => u && u.replace(/\/t\/p\/w\d+\//, `/t/p/w${w}/`);
/* A small cover asks for a small file: at least one picture dot for every dot on the screen, and never a bigger file than before. Phones and TVs keep one size. */
const FINE = !LITE && !CALM, fits = (sizes, w, h, k) => { const need = Math.max(w, h * k) * devicePixelRatio / 1.06; return sizes.find(s => s >= need) || sizes.at(-1); };
const isWide = (t, w, h, o = {}) => mode === 'shuffle' && !o.on && w > h * 1.04 && (!t.img || !!t.img.backdrop);
const dots = (t, w, h, o = {}) => !FINE ? 0 : mode === 'slats' ? o.on && t.img?.backdrop ? 500 : fits([500, 780], w, o.on && o.ah || h, 2 / 3) : isWide(t, w, h, o) ? 185 : fits(innerWidth * devicePixelRatio > 2200 ? [185, 342, 500] : [185, 342], o.on ? w * o.art : w, h, 2 / 3);
const wideDots = (w, h) => FINE ? fits([300, 780], w, h, 16 / 9) : 0;
function finer(i, px) { // the cover grew: the sharper file takes over when it is ready
  if (!px || !i || !(px > (+i.dataset.px || +/\/t\/p\/w(\d+)\//.exec(i.src)?.[1] || 1e9))) return; i.dataset.px = px; const n = new Image(); n.src = sized(i.src, px); n.decode().then(() => { if (i.isConnected && +i.dataset.px === px) i.src = n.src; }, () => {});
}
/* The title as its own official logo, sized so that wide and tall ones weigh the same. No logo: lettering in the style of the film. */
const logoWidth = (t, k) => Math.round(k * Math.sqrt(clamp(.5, t.img.logoR || 2.6, 9)));
const whole = s => esc(s).replace(/(\p{L})-(?=\p{L})/gu, '$1-\u2060'); // never break a title after a hyphen
const named = t => `<div class="tl plain"><b style="font-size:${clamp(5.4, 62 / Math.sqrt(t.title.length + 14) , 11)}cqw">${whole(t.title)}</b></div>`; // no logo exists: one quiet house style
const titled = t => t.img?.logo ? `<div class="tl" style="width:${Math.min(66, logoWidth(t, 23))}cqw"><img class="${t.img.logoDark ? 'inv' : ''}" src="${esc(sized(t.img.logo, 300))}" alt="" loading="lazy" decoding="async" data-l="${esc(t.id)}"></div>` : named(t);
const heading = (t, attr = '') => t.img?.logo ? `<h2 class="tlh"${attr}><span class="sr">${esc(t.title)}</span><img class="${t.img.logoDark ? 'inv' : ''}" style="aspect-ratio:${t.img.logoR || 'auto'};width:min(100%,${logoWidth(t, 11)}rem)" src="${esc(sized(t.img.logo, 500))}" alt="" data-h="${esc(t.title)}"></h2>` : `<h2${attr}>${esc(t.title)}</h2>`;
const cover = (t, shape, use, px) => {
  const auto = use === 'auto' && FINE; if (use === 'auto') use = ''; const I = t.img, small = use === 'hero' ? I?.backdrop : use === 'sheet' ? I?.poster : '', img = shape !== 'portrait' ? (use === 'hero' && large(I?.backdrop, px || innerWidth * .8)) || (px ? sized(I?.backdrop, px) : I?.backdrop) || I?.poster : use === 'sheet' ? large(I?.clean || I?.poster, innerWidth > 760 ? Math.max(innerWidth * .42, innerHeight / 1.5) : innerWidth, true) : use === 'slats' ? LITE ? sized(I?.clean || I?.poster, 500) : sized(I?.clean, px || 780) || sized(I?.backdrop, 1280) || sized(I?.poster, px || 780) : px ? sized(I?.poster, px) : use && !LITE && innerWidth * devicePixelRatio > 2200 ? sized(I?.poster, 500) : I?.poster; // a tall slice needs a big picture, best without lettering
  return `<div class="cov${img ? ' photo' : ''}"${img && small && !(use === 'sheet' && I.clean) ? ` style="background:center/cover url('${esc(small)}')"` : ''}>${img ? `<img${auto && /\/t\/p\/w/.test(img) ? ` loading="lazy" sizes="auto, 400px" srcset="${(shape === 'portrait' ? [185, 342] : [300, 780]).map(w => `${esc(sized(img, w))} ${w}w`).join(', ')}"` : ''} src="${esc(img)}" alt="" loading="lazy" decoding="async" data-t="${esc(t.id)}" data-s="${shape}">${shape !== 'portrait' && t.img.backdrop ? titled(t) : ''}` : look(t).svg + Covers.letter(t, shape)}</div>`;
};
document.addEventListener('error', e => { const i = e.target, d = i.dataset || {}; if (d.l && by.get(d.l)) i.parentNode.outerHTML = named(by.get(d.l)); else if (d.h) i.replaceWith(d.h); }, true);
document.addEventListener('error', e => { const i = e.target; if (i.dataset?.p) { i.parentNode?.classList.remove('logo'); i.replaceWith(SHORT[i.dataset.p] || i.dataset.p); } }, true);
document.addEventListener('error', e => { const i = e.target, t = i.dataset?.t && by.get(i.dataset.t), c = t && i.closest('.cov'); if (c) c.outerHTML = cover({ ...t, img: null }, i.dataset.s); }, true); // no picture (offline, blocked): draw one
const tint = t => { const k = t.img ? null : look(t); return `--d:${t.img ? '#101010' : k.pal[3]};--e:${t.img ? '#fff' : k.glow};--n:${t.title.length}`; };
/* The light of a title: its poster, blurred until only the colours are left, and one clear tone of it for small text. */
const small = t => sized(t?.img?.poster || t?.img?.backdrop, 92);
const veil = (t, u) => t.img && !LITE && !CALM ? `<i class="veil" style="background-image:url('${esc(u ? sized(u, 92) : small(t))}')"></i>` : t.img ? '<i class="veil plain"></i>' : '';
const tones = new Map();
function toneOf(t) {
  if (!t?.img) return Promise.resolve(null); if (tones.has(t.id)) return tones.get(t.id);
  const p = (async () => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.src = sized(small(t), 154); /* its own size: the copy behind the text was fetched without permission to be read */ await i.decode(); const c = document.createElement('canvas'); c.width = 20; c.height = 30; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 20, 30);
    const d = x.getImageData(0, 0, 20, 30).data, bins = {}; for (let k = 0; k < d.length; k += 4) { const [r, g, b] = [d[k] / 255, d[k + 1] / 255, d[k + 2] / 255], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx - mn; if (s < .12 || mx < .2) continue; const h = ((mx === r ? (g - b) / s : mx === g ? 2 + (b - r) / s : 4 + (r - g) / s) * 60 + 360) % 360, n = Math.round(h / 24) % 15, w = s * s * mx; (bins[n] ||= [0, 0, 0]); bins[n][0] += w; bins[n][1] += Math.cos(h * Math.PI / 180) * w; bins[n][2] += Math.sin(h * Math.PI / 180) * w; }
    const top = Object.values(bins).sort((a, b) => b[0] - a[0])[0]; if (!top || top[0] < 1.6) return null; // a black and white poster stays white
    return Math.round((Math.atan2(top[2], top[1]) * 180 / Math.PI + 360) % 360);
  })().catch(() => { tones.delete(t.id); return null; }); tones.set(t.id, p); return p;
}
const amber = (el, h) => { if (h >= 40 && h <= 82) { el.style.setProperty('--turn', '-20deg'); el.style.setProperty('--lum', '.4'); } }; // dimmed yellow turns khaki, so it leans towards bronze
const dye = (el, t) => toneOf(t).then(h => { if (h != null && el?.isConnected && (!el.dataset.id || el.dataset.id === t.id)) { amber(el, h); el.style.setProperty('--e', `oklch(.86 .13 ${hueOk(h)})`); el.style.setProperty('--deep', `oklch(.3 .09 ${hueOk(h)})`); } });
const hueOk = h => Math.round(h < 60 ? 29 + h * 1.35 : h < 120 ? 110 + (h - 60) * .55 : h < 180 ? 143 + (h - 120) * .87 : h < 240 ? 195 + (h - 180) * 1.15 : h < 300 ? 264 + (h - 240) * 1.07 : 328 + (h - 300) * 1.02) % 360; // the same colour on the even-lightness wheel
/* The same light behind the whole page, faint. It follows the title you are on. */
let glowT = 0, glowId = '';
function glow(t) {
  if (LITE) return; clearTimeout(glowT); glowT = setTimeout(() => {
    const id = t?.img ? t.id : ''; if (id === glowId) return; glowId = id; const box = $('#glow'), old = [...box.children]; old.forEach(o => { o.classList.remove('in'); setTimeout(() => o.remove(), 900); }); if (!id) return;
    const i = document.createElement('canvas'), m = new Image(); i.width = 64; i.height = 36; box.append(i); m.crossOrigin = 'anonymous'; m.src = sized(small(t), 154); // painted once, tiny, then stretched: a live blur this large is slow
    Promise.all([m.decode(), toneOf(t)]).then(([, h]) => {
      if (glowId !== id) return i.remove(); const a = document.createElement('canvas'); a.width = 6; a.height = 4; const x = a.getContext('2d'), warm = h >= 40 && h <= 82 && h != null; x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, m.height * .2, m.width, m.height * .5, 0, 0, 6, 4);
      const d = x.getImageData(0, 0, 6, 4), p = d.data; for (let k = 0; k < p.length; k += 4) { const g = .3 * p[k] + .59 * p[k + 1] + .11 * p[k + 2]; for (let c = 0; c < 3; c++) p[k + c] = (g + (p[k + c] - g) * 1.8) * (warm ? [.38, .27, .3][c] : .42); }
      x.putImageData(d, 0, 0); const y = i.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(a, .5, .5, 5, 3, 0, 0, 64, 36); void i.offsetWidth; i.classList.add('in');
    }).catch(() => i.remove());
  }, 90);
}
const writers = {}, dayText = (d, o) => { const k = JSON.stringify(o); return (writers[k] ||= new Intl.DateTimeFormat(LOC, o)).format(new Date(d + 'T12:00')); }; // making a date writer is slow, using one is not
const longDate = d => dayText(d, { weekday: 'long', day: 'numeric', month: 'long' });
const arrives = t => { const n = daysTo(t.date); return n > 30 ? `Arrives ${dayText(t.date, { day: 'numeric', month: 'long' })}` : n > 1 ? `Arrives in ${n} days` : n === 1 ? 'Arrives tomorrow' : n === 0 ? 'Out today' : 'Out now'; };
const tight = s => String(s || '').replace(/ /g, '\u00a0');
const facts = t => t.date ? [t.type === 'film' ? older(t) ? `Film, ${t.year}` : 'New film' : t.season > 1 ? `Series, season ${t.season}` : 'New series', t.note].filter(Boolean).join('. ') : [t.type === 'film' ? 'Film' : 'Series', t.type === 'film' || !(t.season > 1) ? t.year : `${t.year ? tight(`since ${t.year}`) + ', ' : ''}${tight(`season ${t.season}`)}`, tight(t.runtime)].filter(Boolean).join(', ');
const scores = t => [t.rt != null && `<span><b>${t.rt}%</b>Rotten Tomatoes</span>`, t.imdb != null && `<span><b>${t.imdb.toFixed(1)}</b>IMDb</span>`, t.tmdb?.score > 0 && `<span><b>${t.tmdb.score.toFixed(1)}</b>TMDB</span>`].filter(Boolean).join('') || '<span>No rating found yet</span>';
const home = t => t.platforms.find(p => F.plats.includes(p)) || t.platforms.find(p => !EXTRA.has(p)) || t.platforms[0] || ''; // a platform you have comes first
const places = t => [home(t), ...t.platforms.filter(p => p !== home(t))];
const chip = t => t.rt != null ? t.rt + '%' : t.imdb != null ? t.imdb.toFixed(1) : t.tmdb?.score > 0 ? t.tmdb.score.toFixed(1) : '';
const rankLine = t => { const mine = r => F.plats.includes(r.platform), r = [...t.ranks].sort((a, b) => mine(b) - mine(a) || a.pos - b.pos)[0]; return r && !/TMDB/.test(r.source) ? `No. ${r.pos}${r.list === 'film' ? ' film' : r.list === 'series' ? ' series' : ''} on ${r.platform}` : ''; };
/* Where it is: the platform's own logo as a thin white mark. Without pictures (the hosted page), its name in letters. */
let LOGOS = (typeof META === 'undefined' ? {} : META).logos || {};
const HASLOGO = Object.keys(LOGOS).length > 0; // one style for all: a white mark, or the name in white
const mark = p => p === 'Arte' && LOGOS[p] ? '<b class="lt">arte</b>' : HASLOGO && /^(TF1|M6)\+$/.test(p) ? `<b class="lt sm">${p}</b>` : LOGOS[p] ? `<img class="lg" src="${esc(LOGOS[p])}" alt="" data-p="${esc(p)}" decoding="async">` : HASLOGO ? `<b class="lt sm">${esc(p)}</b>` : esc(SHORT[p] || p);
const justOut = t => isNew(t) ? t.live && t.type === 'series' && t.season > 1 ? `Season ${t.season} is out` : t.live && !t.added ? 'Just released' : `New on ${t.platforms[0]}` : '';
const line = t => t.date ? arrives(t) : rankLine(t) || t.why || justOut(t);
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle class="ic-off" cx="12" cy="12" r="3"/><circle class="ic-on" cx="12" cy="12" r="3.500" fill="currentColor"/></svg>';
const eye = (t, tab = 0) => `<button class="enj see" data-seen="${t.id}" tabindex="${tab}" aria-pressed="${isSeen(t)}" aria-label="I have already seen ${esc(t.title)}" title="Already seen"${liked(t) && !anew(t) ? ' hidden' : ''}>${EYE}<span>Seen it</span></button>`;
const NO = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.500"/><path d="M6 18L18 6"/></svg>';
const CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path class="ic-off" d="M6.500 3.750h11v16.500L12 16.200l-5.500 4.050Z"/><path class="ic-on" fill="currentColor" d="M6.500 3.750h11v16.500L12 16.200l-5.500 4.050Z"/></svg>';
const clip = (t, tab = 0) => `<button class="enj sav" data-later="${t.id}" tabindex="${tab}" aria-pressed="${t.key in later}" aria-label="Watch ${esc(t.title)} later" title="Watch later"${liked(t) ? ' hidden' : ''}>${CLIP}<span>Watch later</span></button>`;
const marks = (t, tab = 0) => `<div class="duo">${clip(t, tab)}${eye(t, tab)}${heart(t, tab)}</div>`;
/* Every "watch later" control on the page says the same thing: an icon on a cover, words on a button. */
const showLater = (k, on, hide) => $$('[data-later]').forEach(b => { if (by.get(b.dataset.later)?.key !== k) return; b.setAttribute('aria-pressed', on); if (hide !== undefined) b.hidden = hide; if (!b.classList.contains('enj')) $('span', b).textContent = on ? 'In Watch later' : 'Watch later'; });
const heart = (t, tab = 0) => `<button class="enj" data-enj="${t.id}" tabindex="${tab}" aria-pressed="${liked(t)}" aria-label="I enjoyed ${esc(t.title)}" title="I enjoyed this">${BRAND.icon}<span>${liked(t) ? 'Enjoyed' : 'I enjoyed this'}</span></button>`;

/* ---------- "I enjoyed this": teaches the taste. Never a rating, and it never moves a poster. ---------- */
let likes = store.get('wall.pins', {}), nope = store.get('wall.nope', {}), later = store.get('wall.later', {}), waiting = store.get('wall.waiting', {}), cloud = null, kept = store.get('affiche.kept', {}), seen = store.get('affiche.seen', {});
for (const k in kept) if (typeof kept[k]?.title !== 'string') delete kept[k];
const liked = t => t.key in likes;
/* Seen it: neither good nor bad. The title goes to the back of the wall and is no longer suggested. A new season makes a series count as unseen again. */
const isSeen = t => { const v = seen[t.key]; return !!v && !(t.season > (v[1] || 1)); };
const anew = t => liked(t) && t.season > 1 && isNew(t) && Date.parse(since(t)) > likes[t.key]; // a season that came out after you said so
const known = t => isSeen(t) || (liked(t) && !anew(t));
const stateOf = t => { const k = t.key, s = seen[k] ? { seen: seen[k][0], season: seen[k][1] } : {}; return k in likes ? { kind: 'pin', at: likes[k], title: t.title, ...s } : k in later ? { kind: 'later', at: later[k], title: t.title, ...s } : k in nope ? { kind: 'no', at: nope[k], title: t.title } : seen[k] ? { kind: 'seen', at: seen[k][0], title: t.title, ...s } : 0; };
const tidy = k => { if (k in likes || k in later || k in seen) return; delete kept[k]; store.set('affiche.kept', kept); };
const watched = () => all().filter(t => isSeen(t) && !liked(t)).sort((a, b) => seen[b.key][0] - seen[a.key][0]);
const all = () => { const have = new Set(T.map(t => t.key)), extra = [...L, ...saved, ...U].filter(t => (known(t) || t.key in later) && !have.has(t.key) && have.add(t.key)); return [...T, ...extra, ...S.filter(s => !have.has(s.key))]; };
const favs = () => all().filter(liked).sort((a, b) => likes[b.key] - likes[a.key]);
const keep = () => { store.set('wall.pins', likes); store.set('wall.nope', nope); store.set('wall.later', later); store.set('affiche.seen', seen); store.set('wall.waiting', waiting); saveSoon(); };
const copyOf = t => { if (t.starter || (!live && !INFO.auto && T.includes(t))) return; kept[t.key] = Object.fromEntries(['id', 'title', 'title_fr', 'type', 'year', 'season', 'platforms', 'genres', 'moods', 'runtime', 'minutes', 'synopsis', 'rt', 'imdb', 'img', 'tmdb', 'live', 'date', 'note', 'kids', 'rel', 'tags', 'director', 'creators', 'cast', 'own', 'lib'].map(x => [x, x === 'title' ? t.title_en || t.title : t[x]])); saved = [fill({ ...kept[t.key] }), ...saved]; store.set('affiche.kept', kept); }; // a title can leave the lists, what you enjoyed or saved must not
const laters = () => all().filter(t => t.key in later).sort((a, b) => (a.date && daysTo(a.date) > 0 ? 1 : 0) - (b.date && daysTo(b.date) > 0 ? 1 : 0) || later[b.key] - later[a.key]); // what you can watch tonight comes first
const endsAt = t => t.minutes ? new Date(Date.now() + t.minutes * 6e4).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' }) : ''; // the clock matters at the end of the day
async function flush() { if (!cloud) return; for (const [k, v] of Object.entries(waiting)) try { v ? await cloud.set(k, v) : await cloud.del(k); if (waiting[k] === v) delete waiting[k]; keep(); } catch { return; } }
const sayEl = $('#say'); let sayT; const say = m => { const s = sayEl, d = scope(); if (s.parentNode !== d) d.append(s); s.textContent = m; s.classList.add('up'); clearTimeout(sayT); sayT = setTimeout(() => s.classList.remove('up'), 2600); };
function enjoy(id, from) {
  const t = by.get(id); if (!t) return; const k = t.key, on = !liked(t), y = from?.getBoundingClientRect().top;
  if (on) { copyOf(t); likes[k] = Date.now(); delete nope[k]; delete later[k]; } else { delete likes[k]; tidy(k); }
  waiting[k] = stateOf(t); markTiles(k); $$('[data-seen]').forEach(b => { if (by.get(b.dataset.seen)?.key === k) b.hidden = on; }); keep(); flush(); taste.cache = null;
  $$(`[data-enj]`).forEach(b => { if (by.get(b.dataset.enj)?.key !== k) return; b.setAttribute('aria-pressed', on); const s = $('span', b); if (s) s.textContent = on ? 'Enjoyed' : 'I enjoyed this'; b.classList.remove('just'); if (on) { void b.offsetWidth; b.classList.add('just'); } });
  if (on) cheer(); showLater(k, false, on);
  const l = leans(2); say(on && view === 'enjoyed' && favs().length === ENOUGH ? 'That makes five. Your card is at the top.' : on ? `Noted.${l.length ? ` More ${l.join(' and ')} on your wall and in Lists.` : ''}` : `${t.title} is no longer a favourite.`);
  if (view === 'enjoyed') { const r = $('[data-row=mine]'); if (r && !r.contains(from)) r.outerHTML = mineRow(); drawTaste(); if ($('#lead')) $('#lead').textContent = leadText(); if (from?.isConnected) page.scrollTop += from.getBoundingClientRect().top - y; } // the cover you pressed stays under your finger
  if (view === 'lists') { const r = $('[data-row=you]'); if (r && !r.contains(from)) r.outerHTML = youRow(); drawLater(); }
  if (view === 'decide') tonightAfter(t, on);
}
const laterRow = () => row('Watch later', laters(), { id: 'later', why: t => t.date ? arrives(t) : '' }) || '<section data-row="later" hidden></section>';
const drawLater = () => { const r = $('[data-row=later]'); if (r && !r.contains(document.activeElement)) { const a = openPan?.isConnected ? openPan : null, y = a?.getBoundingClientRect().top; r.outerHTML = laterRow(); if (a) page.scrollTop += a.getBoundingClientRect().top - y; } }; // what you are looking at stays put
function saveLater(id) {
  const t = by.get(id); if (!t) return; const k = t.key, on = !(k in later);
  if (on) { later[k] = Date.now(); delete nope[k]; copyOf(t); } else { delete later[k]; tidy(k); }
  waiting[k] = stateOf(t); markTiles(k); keep(); flush(); taste.cache = null;
  showLater(k, on);
  say(on ? t.date && daysTo(t.date) > 0 ? `In Watch later. ${arrives(t)}.` : 'In Watch later, at the top of Lists.' : `${t.title} is out of Watch later.`); if (view === 'lists') drawLater(); if (view === 'coming') $$('.soon').forEach(c => { if (by.get(c.dataset.id)?.key === k) c.classList.toggle('kept', on); });
}
const laterBtn = t => `<button class="btn two act" data-later="${t.id}" aria-pressed="${t.key in later}"${liked(t) ? ' hidden' : ''}>${CLIP}<span>${t.key in later ? 'In Watch later' : 'Watch later'}</span></button>`;
function markSeen(id, from) {
  const t = by.get(id); if (!t) return; const k = t.key, on = !isSeen(t);
  if (on) { seen[k] = [Date.now(), t.season || 1]; delete nope[k]; delete later[k]; copyOf(t); } else { delete seen[k]; tidy(k); }
  waiting[k] = stateOf(t); markTiles(k); keep(); flush(); taste.cache = null; if (on && current?.id === id) current = null;
  $$('[data-seen]').forEach(b => { if (by.get(b.dataset.seen)?.key !== k) return; b.setAttribute('aria-pressed', on); });
  if (on) showLater(k, false);
  say(on ? `Seen. ${t.title} moves to the back and is no longer suggested.` : `${t.title} counts as new to you again.`);
  if (view === 'decide') tonightAfter(t, on); if (view === 'lists') drawLater(); if (view === 'enjoyed') { const r = $('[data-row=seen]'); if (r && !r.contains(from)) r.outerHTML = seenRow(); }
}
const tonightAfter = (t, on) => { if (on && $('.night', page) && fiveNow.list.some(x => x.t === t)) setTimeout(() => { if (view === 'decide' && $(`.pk[data-id="${t.id}"]`, page)) passOn(t.id); }, 900); }; // you know it already, so another one takes its place
const seenRow = () => row('Already seen', watched(), { id: 'seen', note: 'No longer suggested' }) || '<section data-row="seen" hidden></section>';
function notForMe(id) { const t = by.get(id); if (!t) return sheet.close(); const k = t.key; nope[k] = Date.now(); delete likes[k]; delete later[k]; delete seen[k]; waiting[k] = { kind: 'no', at: nope[k], title: t.title }; keep(); flush(); taste.cache = null; if (current?.id === id) { current = null; if (view === 'decide') next('Hidden. Here is another one.'); } sheet.close(); say(`${t.title} is hidden. You can bring it back in Enjoyed.`); refresh(); }

/* Each favourite adds weight to its genres and moods. Newer ones count a little more, rare genres say more than common ones, hidden titles count against. */
function taste() {
  if (taste.cache) return taste.cache;
  const w = {}, f = favs(); let sum = 0;
  const add = (t, v) => { t.genres.forEach(g => w['g' + g] = (w['g' + g] || 0) + v); t.moods.forEach(m => w['m' + m] = (w['m' + m] || 0) + v); w['t' + t.type] = (w['t' + t.type] || 0) + v; };
  f.forEach((t, k) => { const v = .96 ** k; sum += v; add(t, v); });
  T.filter(t => t.key in nope).forEach(t => add(t, -.35));
  const want = laters().slice(0, 40), ext = store.get('affiche.ext', {}), outside = Object.keys(ext).length; if (!f.length) want.forEach(t => add(t, .5));
  const pool = all(), rare = {}; pool.forEach(t => t.genres.forEach(g => rare[g] = (rare[g] || 0) + 1)); for (const g in rare) rare[g] = Math.log(1 + pool.length / rare[g]);
  const no = [...T, ...L].filter(t => t.key in nope).slice(0, 30), M = window.Picks.model({ loved: f.slice(0, 60).map((t, k) => [t, Math.max(.6, .985 ** k)]), wanted: want.map(t => [t, .5]), no, outside: ext, history: Object.keys(seen).length }, [...T, ...L]);
  return taste.cache = { w, sum: sum || (f.length ? 1 : want.length * .5) || 1, n: f.length || (want.length > 2 || outside > 4 ? 1 : 0), rare, f, M, old: f.length > 2 && f.filter(t => t.year < 2000).length > f.length / 2 };
}
/* How far your favourites move a title up or down the wall: a little after one, fully from three on. What is popular still counts. */
const pull = t => { const p = taste(); if (!p.n) return 0; if (!p.fits) { p.fits = new Map(T.map(x => [x, fit(x)])); const v = [...p.fits.values()], m = v.reduce((a, x) => a + x, 0) / v.length; p.mid = m; p.dev = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / v.length) || 1; } return clamp(-1, ((p.fits.get(t) ?? p.mid) - p.mid) / p.dev, 2.4) * 9 * Math.min(1, (p.n + 1) / 4); };
/* TMDB knows what people who liked one title also liked. That says more than a shared genre. */
const related = (a, b) => a !== b && a.type === b.type && !!(a.rel?.includes(b.tmdb?.id) || b.rel?.includes(a.tmdb?.id));
const fit = t => taste().M.score(t).like;
const fitness = t => (anew(t) ? 1.5 : 0) + taste().M.value(t) * 1.5 + (isNew(t) ? .15 : 0) + (best(t) <= 10 ? .1 : 0);
const grown = t => !t.kids || favs().some(x => x.kids);
function forYou(items, n = 14) { if (!taste().n) return []; return taste().M.spread(items.filter(t => !known(t) && grown(t)), n, { bonus: t => (anew(t) ? 1 : 0) + era(t) * .16 }); }
const leans = n => { const { w, rare } = taste(); return Object.entries(w).filter(([k, v]) => k[0] === 'g' && v > 0).map(([k, v]) => [k.slice(1).toLowerCase(), v * (rare[k.slice(1)] || 1)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); };
const because = (t, said) => { if (anew(t)) return `Season ${t.season} is out, and you enjoyed it`; // only when it is a real reason: people who liked that also liked this, or two genres in common that say something
  const r = taste().M.why(t, said); return !r ? '' : r.l ? r.n.maker && t.type === 'film' && t.director ? `From ${t.director}, like ${r.t.title}` : `Because you enjoyed ${r.t.title}` : `Close to ${r.t.title}, in your Watch later`;
};
const kinship = (a, b) => a.genres.filter(g => b.genres.includes(g)).length * 2 / Math.sqrt(a.genres.length * b.genres.length || 1) + a.moods.filter(g => b.moods.includes(g)).length * .9 + (a.type === b.type ? .3 : 0) + (related(a, b) ? 2 : 0);

/* ---------- filters ---------- */
const inMood = (t, m) => m === 'any' || (m === 'Missed' ? !recent(t) && !isNew(t) && best(t) > 10 && quality(t) >= 78 && !(t.tmdb?.votes > 4000) : t.moods.includes(m));
let F = { type: 'all', mood: 'any', plats: [], good: true, fresh: true, ...store.get('affiche.filters', {}) }; if (!Array.isArray(F.plats)) F.plats = [];
const pool = ask => T.filter(t => (ask || ((F.type === 'all' || t.type === F.type) && inMood(t, F.mood))) && t.platforms.some(p => F.plats.length ? F.plats.includes(p) : !EXTRA.has(p)) && (!F.good || !weak(t)) && !(t.key in nope));
/* Suggestions are not tied to a platform, unless you chose some and want to stay on them. */
const anywhere = () => store.get('affiche.any') ?? (!F.plats.length || !!store.get('affiche.plezy'));
const shelf = ask => { const any = anywhere(), ok = t => (ask || ((F.type === 'all' || t.type === F.type) && inMood(t, F.mood))) && !(t.type === 'film' && t.minutes && t.minutes < 45) && !weak(t) && !(t.key in nope); return [...(any && F.plats.length ? T.filter(ok) : pool(ask)), ...L.filter(t => ok(t) && (any || t.platforms.some(p => F.plats.includes(p))))]; };
function drawFilters() {
  const n = pool().length, here = PLATS.filter(p => F.plats.includes(p) || T.some(t => t.platforms.includes(p)));
  $('#filt').innerHTML = `<div class="panel" style="min-height:100%"><button class="close" data-x>Done</button><h2>Filters</h2>
    <fieldset class="q"><legend>Show</legend><div class="opts">${[['all', 'Everything'], ['film', 'Films'], ['series', 'Series']].map(([k, l]) => `<button data-type="${k}" aria-pressed="${F.type === k}">${l}</button>`).join('')}</div></fieldset>
    <fieldset class="q"><legend>In the mood for</legend><div class="opts">${MOODS.map(([v, l]) => `<button data-mood="${v}" aria-pressed="${F.mood === v}">${v === 'any' ? 'Anything' : l}</button>`).join('')}</div></fieldset>
    <fieldset class="q"><legend>My platforms</legend><div class="opts">${here.map(p => `<button data-plat="${esc(p)}" aria-pressed="${F.plats.includes(p)}">${esc(p)}</button>`).join('')}</div><p style="color:#bdbdbd;margin-top:8px;font-size:15px">${F.plats.length ? 'Only these are shown.' : 'None selected, so you see all the big ones. Crunchyroll, MUBI, TF1+ and M6+ appear once you select them.'}</p></fieldset>
    <button class="sw" role="switch" id="fGood" aria-checked="${F.good}"><i></i><span>Skip weak titles<small>Leaves out what critics or viewers scored low.</small></span></button>
    <button class="sw" role="switch" id="fFresh" aria-checked="${!F.fresh}"><i></i><span>Older films in Coming<small>Also lists older films about to join a platform.</small></span></button>
    <div class="shows"><button class="btn" data-x${n ? '' : ' disabled'}><span role="status">${n ? `Show ${n} title${n === 1 ? '' : 's'}` : 'Nothing fits'}</span></button>${F.type !== 'all' || F.mood !== 'any' || F.plats.length ? '<button class="btn two" data-all>Clear</button>' : ''}</div></div>`;
  const c = (F.type !== 'all') + (F.mood !== 'any') + F.plats.length; $('#nFilt').hidden = !c; $('#nFilt').textContent = c;
}
$('#filt').onclick = e => {
  const b = e.target.closest('button'); if (e.target.id === 'filt' || (b && 'x' in b.dataset)) return $('#filt').close(); if (!b) return; const y = $('#filt').scrollTop;
  if ('all' in b.dataset) { Object.assign(F, { type: 'all', mood: 'any', plats: [] }); store.set('affiche.filters', F); saveSoon(); drawFilters(); $('[data-type]', $('#filt')).focus({ preventScroll: true }); restart(); refresh(); source(); return; }
  if (b.dataset.type) F.type = b.dataset.type; else if (b.dataset.mood) F.mood = b.dataset.mood; else if (b.dataset.plat) F.plats = F.plats.includes(b.dataset.plat) ? F.plats.filter(p => p !== b.dataset.plat) : [...F.plats, b.dataset.plat]; else if (b.id === 'fGood') F.good = !F.good; else if (b.id === 'fFresh') F.fresh = !F.fresh; else return;
  store.set('affiche.filters', F); saveSoon(); const sel = b.id ? '#' + b.id : b.dataset.type ? `[data-type="${b.dataset.type}"]` : b.dataset.mood ? `[data-mood="${b.dataset.mood}"]` : `[data-plat="${b.dataset.plat}"]`; drawFilters(); $(sel, $('#filt'))?.focus({ preventScroll: true }); $('#filt').scrollTop = y; restart(); refresh(); source();
};
$('#bFilt').onclick = () => { drawFilters(); $('#filt').showModal(); $('[data-type][aria-pressed=true]', $('#filt')).focus({ preventScroll: true }); };

/* First visit: one question, asked once. The answer is the platform filter. */
if (F.plats.length) store.set('affiche.asked', 1);
function drawAsk() {
  const a = $('#ask'); a.hidden = !(view === 'wall' || view === 'decide' && !current) || !!store.get('affiche.asked') || !T.length; if (a.hidden) return;
  a.innerHTML = `<b>All your platforms on one wall<small>Which ones do you have?</small></b><div class="opts">${PLATS.filter(p => T.some(t => t.platforms.includes(p))).map(p => `<button data-have="${esc(p)}" aria-pressed="${F.plats.includes(p)}">${esc(p)}</button>`).join('')}</div>${view === 'wall' ? `<button class="btn" data-done>${F.plats.length ? `Show my ${pool().length}` : 'Show everything'}</button>` : ''}`;
}
$('#ask').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if ('done' in b.dataset) { store.set('affiche.asked', 1); drawAsk(); els[focus] ? enter() : $('#none button')?.focus(); return; }
  const p = b.dataset.have; F.plats = F.plats.includes(p) ? F.plats.filter(x => x !== p) : [...F.plats, p];
  store.set('affiche.filters', F); saveSoon(); restart(); drawFilters(); drawAsk(); $(`[data-have="${p}"]`).focus({ preventScroll: true }); refresh(); source();
};

/* ---------- wall ---------- */
const MODES = { shuffle: ['Shuffle', 'Scroll for more. Pause on a poster and similar titles slide in next to it.'], orbit: ['Orbit', 'Drag, scroll or use the arrows. It never ends.'], slats: ['Slats', 'Scroll or use the arrows to run along the titles.'] };
let mode = store.get('affiche.mode', 'shuffle'); if (!MODES[mode]) mode = 'shuffle';
let view = 'wall', secs = [], spot = {}, list = [], focus = null, settled = false, pos = {}, cam = { x: 0, y: 0 }, dwell = 0, busy = 0, els = {};
const restart = () => { focus = null; wall.scrollTop = 0; };
$('#modes').innerHTML = Object.entries(MODES).map(([k, v]) => `<button data-m="${k}" aria-pressed="false">${v[0]}</button>`).join('');
/* The wall is mostly what came out lately: five recent titles, then one older one that many people are watching. */
const recent = t => t.live && since(t) ? age(t) < 400 && (t.type === 'film' || t.year >= TODAY.getFullYear() - 7) : (t.year || 0) >= TODAY.getFullYear() - 1 || (t.type === 'series' && age(t) < 400);
const era = t => taste().old ? t.year < 2000 ? .6 : .1 : recent(t) ? .6 : (t.year || 0) >= TODAY.getFullYear() - 5 ? .2 : -.2; // suggestions lean towards now, unless most of your favourites are old
function lately(items) { const a = mix(items.filter(recent)), b = mix(items.filter(t => !recent(t))), out = []; while (a.length || b.length) { out.push(...a.splice(0, taste().old ? 1 : 5)); if (b.length) out.push(b.shift()); if (!a.length) out.push(...b.splice(0)); } return out; }
const tile = (t, w, h, o) => `<div class="tile" data-id="${t.id}" style="${tint(t)}"><div class="art">${cover(t, 'portrait', mode, w ? dots(t, w, h, o) : 0)}</div><span class="spine">${esc(t.title)}</span><span class="badge${HASLOGO ? ' logo' : ''}${t.img || look(t).pos === 'bottom' ? ' up' : ''}" aria-hidden="true">${mark(home(t))}</span>
    <button class="hit" tabindex="-1" aria-label="${esc(t.title)}, ${esc(facts(t))}, on ${esc(t.platforms.join(' and '))}"></button>${known(t) || t.key in later ? marks(t, -1) : ''}</div>`;
const reason = t => (taste().n && !known(t) && because(t)) || line(t);
const story = t => `<div class="ctx"><h2>${whole(t.title)}</h2>${reason(t) ? `<p class="why">${esc(reason(t))}</p>` : ''}<p class="syn">${esc(t.synopsis)}</p><p class="meta">${t.platforms.length < 2 && line(t).endsWith('on ' + t.platforms[0]) ? '' : `<b>${esc(places(t).slice(0, 2).join(', '))}${t.platforms.length > 2 ? ` +${t.platforms.length - 2}` : ''}</b><br>`}${esc(facts(t).replace(/since\u00a0\d+, /, ''))}${t.genres.length ? `. ${esc(t.genres.slice(0, 2).join(', '))}` : ''}</p><div class="score">${scores(t)}</div><p class="cue">Trailer and details ›</p></div>`;
const dress = (e, t) => { if (!$('.ctx', e)) { $('.hit', e).insertAdjacentHTML('beforebegin', story(t)); $('.ctx', e).offsetWidth; } if (!$('.duo', e)) e.insertAdjacentHTML('beforeend', marks(t, -1)); }; // before the cover opens
const markTiles = k => { for (const i in els) { const e = els[i], t = by.get(e.dataset.id); if (t?.key === k && !$('.duo', e)) e.insertAdjacentHTML('beforeend', marks(t, -1)); } };
const endless = () => mode === 'orbit';
/* One wall that keeps going. Shuffle is a stack of mosaics without a seam, Slats one long strip. Only the covers near the window exist as elements. */
const chunks = (items, per) => { const n = Math.max(1, Math.round(items.length / per)); return Array.from({ length: n }, (_, i) => items.slice(Math.round(i * items.length / n), Math.round((i + 1) * items.length / n))); };
/* Zoom: five sizes of cover, from a bird's-eye view to a few large posters. The open card keeps its reading size. */
const SIZES = [.58, .76, 1, 1.32, 1.75]; let size = clamp(0, Math.round(store.get('affiche.zoom', 2)), 4); const Z = () => SIZES[size], perSec = () => Math.round((wall.clientWidth < 700 ? 24 : 36) / (Z() < 1 ? Z() ** 1.8 : Z() ** 1.7));
function zoom(d, quiet) {
  const to = d ? clamp(0, size + d, 4) : 2; if (to === size) return false; const wr = wall.getBoundingClientRect(), tall = wall.classList.contains('tall');
  const mid = mode === 'shuffle' && wall.scrollTop > 40 ? Object.keys(pos).filter(k => !pos[k].hide).map(k => [k, Math.max(Math.abs(pos[k].cy - wall.scrollTop - wr.height / 2) / pos[k].h, Math.abs(pos[k].cx - wr.width / 2) / pos[k].w)]).sort((a, b) => a[1] - b[1])[0]?.[0] : null; // what is in the middle stays in the middle
  size = to; store.set('affiche.zoom', size); drawZoom(); if (view !== 'wall' || !list.length) return true; cancelAnimationFrame(glideT); clearTimeout(settleT); wall.classList.remove('drag'); settled = false;
  if (mode === 'shuffle') { secs = chunks(list, perSec()).map(items => ({ items })); if (mid) focus = mid; shuffle(); if (mid) { const q = pos[mid]; if (q) wall.scrollTop = Math.max(0, q.cy - wall.clientHeight / 2); shuffle(); } busy = performance.now() + 420; } else { layout(); if (tall) { const q = pos[focus]; if (q) wall.scrollTop = Math.max(0, q.cy - wall.clientHeight / 2); layout(); } }
  if (!quiet) say(['Smallest covers', 'Small covers', 'Normal size', 'Large covers', 'Largest covers'][size]); return true;
}
function drawZoom() { const [a, b] = $$('#zoom button'); a.disabled = size === 0; b.disabled = size === 4; $('#zoom').title = ''; }
let wallSign = '';
function buildWall(keepFocus) {
  const P = byHeat(pool()), per = mode === 'shuffle' ? perSec() : wall.clientWidth < 700 ? 24 : 36;
  list = [...lately(P.filter(t => !known(t))), ...lately(P.filter(known))]; // what you have seen comes last
  if (mode === 'slats') list = chunks(list, per).flatMap(c => c.sort((a, b) => PLATS.indexOf(home(a)) - PLATS.indexOf(home(b)) || heat(a) - heat(b)));
  secs = mode === 'shuffle' && list.length ? chunks(list, per).map(items => ({ items })) : [];
  const sign = [mode, size, wall.clientWidth < 700, WHO.now, list.map(t => t.id + (known(t) ? 1 : 0) + (t.key in later ? 1 : 0)).join()].join('|'); if (keepFocus && sign === wallSign && list.length && els[focus]) return layout(); wallSign = sign;
  if (!keepFocus || !list.some(t => t.id === focus)) focus = list[0]?.id ?? null;
  field.innerHTML = ''; els = {}; pos = {}; spot = {}; settled = false; world = null; cells = {};
  const none = $('#none'); none.hidden = !!list.length; if (!list.length) none.innerHTML = '<p>Nothing fits these filters.</p><button class="btn" data-reset>Show everything</button>';
  layout();
}
/* Puts up the covers in `want` (id: arguments for put) and takes the others down. New ones start where they would have been a moment ago. */
function hang(want, from) {
  for (const k in els) if (!want[k]) { if (els[k].contains(document.activeElement)) wall.focus({ preventScroll: true }); els[k].remove(); delete els[k]; delete pos[k]; }
  const fresh = Object.keys(want).filter(k => !els[k]);
  if (fresh.length) {
    const box = document.createElement('div'); box.innerHTML = fresh.map(k => tile(by.get(k), want[k][2], want[k][3], want[k][4])).join(''); const made = [...box.children]; made.forEach((e, i) => { e.style.transition = 'none'; els[fresh[i]] = e; field.append(e); });
    fresh.forEach(k => { const a = want[k], d = from?.(k) || [0, 0]; put(k, a[0] + d[0], a[1] + d[1], a[2], a[3], a[4]); }); void field.offsetWidth; made.forEach(e => e.style.transition = '');
  }
  for (const k in want) {
    put(k, ...want[k]); if (mode !== 'shuffle') continue; const [, , w, h, o] = want[k], e = els[k], t = by.get(k), wide = isWide(t, w, h, o); e.classList.toggle('wide', wide);
    if (wide && !$('.wd', e)) $('.art', e).insertAdjacentHTML('beforeend', `<div class="wd">${cover(t, 'landscape', '', wideDots(w, h))}</div>`); else if (wide) finer($('.wd .cov>img', e), wideDots(w, h));
  }
}
const fitKey = e => document.fonts.status + !!$('.tlh img', e) + !!$('.ctx h2', e);
function put(id, x, y, w, h, o = {}) {
  const e = els[id], s = e.style, tf = `translate(${Math.round(x)}px,${Math.round(y)}px) scale(${o.scale ?? 1})`, sig = `${w}|${h}|${o.z}|${o.hide}|${o.on}|${o.far}|${o.art}|${o.ah}`;
  if (e.sig === sig && (!o.on || o.still || e.fit === fitKey(e))) { if (o.on && !o.still) glow(by.get(id)); if (e.tf !== tf) s.transform = e.tf = tf; pos[id] = { cx: x + w / 2, cy: y + h / 2, w, h, hide: !!o.hide }; return; } // only moved, or not even that
  e.sig = sig; e.tf = tf; const art = $('.art', e), T0 = by.get(e.dataset.id); if (o.on) dress(e, T0);
  finer($('.cov>img', art), dots(T0, w, h, o)); s.width = w + 'px'; s.height = h + 'px'; s.transform = tf; s.zIndex = o.z ?? 1; s.opacity = o.hide ? 0 : 1; s.visibility = o.hide ? 'hidden' : '';
  e.classList.toggle('on', !!o.on); e.classList.toggle('far', !!o.far); $('.hit', e).tabIndex = o.on ? 0 : -1; $$('.enj', e).forEach(b => b.tabIndex = o.on ? 0 : -1);
  if (o.on && o.ah && by.get(id).img?.logo && !$('.ctx .tlh', e)) { $('.ctx h2', e).outerHTML = heading(by.get(id)); }
  if (o.on) { const t = by.get(id); if (!$('.veil', e)) { art.insertAdjacentHTML('beforebegin', veil(t)); dye(e, t); } glow(t); }
  art.style.width = o.on && !o.ah ? o.art * 100 + '%' : '100%'; if (o.ah) s.setProperty('--ah', o.ah + 'px');
  if (o.on) { // show as much synopsis as fits, never a cut score
    window.LANG?.now?.($('.ctx', e));
    const cw = o.ah ? Math.max(420, w * .55) : w * (1 - o.art), box = getComputedStyle($('.ctx', e)), room = h - (o.ah || 0) - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom); s.setProperty('--cw', cw + 'px'); s.setProperty('--tw', w + 'px'); // measured at its final width, not while it is still opening
    let n = 9; s.setProperty('--lines', n); const tap = matchMedia('(hover:none)').matches;
    const cue = $('.cue', e), kids = [...$('.ctx', e).children], gap = parseFloat(box.rowGap) || 7, tall = () => kids.reduce((a, c) => a + (c.offsetHeight ? c.offsetHeight + gap : 0), -gap);
    const h2 = $('h2', e); h2.style.fontSize = ''; e.classList.remove('tiny'); cue.hidden = !tap; while (n > 3 && tall() > room) s.setProperty('--lines', --n); let fs = tall() > room ? parseFloat(getComputedStyle(h2).fontSize) : 0; while (fs > 20 && tall() > room) h2.style.fontSize = (fs -= 2) + 'px'; while (n > 1 && tall() > room) s.setProperty('--lines', --n); if (tall() > room) e.classList.add('tiny'); cue.hidden = false; cue.hidden = tall() > room; e.fit = fitKey(e);
  }
  pos[id] = { cx: x + w / 2, cy: y + h / 2, w, h, hide: !!o.hide };
}
function layout() { if (view !== 'wall' || !list.length || !wall.clientWidth) return; wall.className = mode; ({ shuffle, orbit, slats })[mode](); busy = performance.now() + 420; }

/* Shuffle: gapless mosaics, one under the other. Big titles take four cells, the focused one opens in place, and after a pause its closest relatives move next to it. */
function mosaic(sec, f, W, H) {
  const items = sec.items, n = items.length, big = n > 14 && W >= 700 ? Math.min(4, Math.round(n / 9)) : 0, z = Z(), least = n + big * 3, bigs = big && !f ? big + 2 : big; // without an open card, two more big ones take its place
  const wide = c => z < 1 ? clamp(4, Math.ceil(470 / (W / c)), Math.max(4, c - 2)) : c >= 6 ? 4 : z > 1 && c > 3 ? 3 : c, deep = (c, ch) => z < 1 ? Math.max(2, Math.ceil(310 / ch)) : ch * 2 > wall.clientHeight ? 1 : 2; // cells taken by the open card
  let bst = null, total = least + 7;
  for (let c = z > 1 ? 3 : 5; c <= 18 / Math.min(1, z); c++) { const cw = W / c; if (cw < 100 * Math.min(1, z)) break; total = least + (z === 1 ? 7 : wide(c) * deep(c, cw * 1.5) - 1); for (const k of [Math.round, Math.ceil]) { const rows = Math.max(2, k(H / (cw * 1.5))), r = H / rows / cw, cap = c * rows; if (r < (k === Math.ceil ? 1.28 : 1.2) || r > 1.75 || cap < total - 1) continue; const sc = Math.abs(cap - total) + Math.abs(r - 1.5) * 8; if (!bst || sc < bst.sc) bst = { c, rows, sc, fits: true }; } }
  if (!bst) { const c = W < 700 ? [6, 5, 4, 3, 2][size] : clamp(3, Math.floor(W / 122 / z), Math.round(14 / Math.min(1, z))); total = least + (z === 1 ? 7 : Math.min(c, wide(c)) * deep(c, W / c * 1.5) - 1); bst = { c, rows: Math.max(2, Math.ceil(total / c)), fits: false }; }
  const { c, rows, fits } = bst, cw = W / c, ch = fits ? H / rows : cw * 1.5, key = [c, rows, n].join(), occ = [], cell = {}, prev = sec.key === key ? sec.cell : null;
  const free = (x, y, w, h) => { if (x < 0 || y < 0 || x + w > c || y + h > rows) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ[j * c + i]) return false; return true; };
  const take = (t, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) occ[j * c + i] = 1; cell[t.id] = { x, y, w, h }; };
  const near = (px, py, w, h) => { let b = null; for (let y = 0; y < rows; y++) for (let x = 0; x < c; x++) if (free(x, y, w, h)) { const d = (x + w / 2 - px) ** 2 + ((y + h / 2 - py) * 1.5) ** 2; if (!b || d < b.d) b = { x, y, d }; } return b; };
  let fx = 0, fy = 0, kin = new Set(), rest = items.filter(t => t !== f).map(t => ({ t, s: f ? kinship(f, t) : 0, b: items.indexOf(t) < bigs }));
  if (f) {
    const fw = W < 700 && c < 6 ? c : z === 1 && c >= 12 && cw < 120 && c * rows - least > 8 ? 5 : Math.min(c, wide(c)), fh = Math.min(rows, deep(c, ch)), was = prev?.[f.id]; let y = was ? was.y : fits && rows > 3 ? 1 : 0;
    if (was && was.h < fh && y && sec.top + (y + fh) * ch > wall.scrollTop + wall.clientHeight) y--; // near the lower edge it opens upwards
    take(f, was ? clamp(0, clamp(was.x + was.w - fw, was.x - 1, was.x), c - fw) : c >= 9 ? Math.floor((c - fw) / 2) : 0, clamp(0, y, rows - fh), fw, fh);
    const A = cell[f.id]; fx = A.x + A.w / 2; fy = A.y + A.h / 2; kin = new Set([...rest].sort((a, b) => b.s - a.s).slice(0, 9).filter(o => o.s >= 1).map(o => o.t.id));
  }
  const pull = f && settled;
  rest.sort((a, b) => b.b - a.b || (pull ? kin.has(b.t.id) - kin.has(a.t.id) || b.s - a.s : 0));
  rest.forEach((o, k) => { const q = prev?.[o.t.id], [px, py] = pull && kin.has(o.t.id) ? [fx, fy] : q ? [q.x + q.w / 2, q.y + q.h / 2] : [((k * 7) % c) + .5, ((k * 3) % rows) + .5]; let w = o.b ? 2 : 1, p = near(px, py, w, w); if (!p && w === 2) p = near(px, py, w = 1, 1); if (p) take(o.t, p.x, p.y, w, w); });
  const most = z > 1 ? 9 : 3;
  for (const grow of [most, 4, 6]) for (let y = 0; y < rows; y++) for (let x = 0; x < c; x++) if (!occ[y * c + x]) { // no holes: a neighbour grows into the gap, a little more if nobody else can
    const E = Object.entries(cell).filter(([i]) => i !== f?.id), o = E.find(([, q]) => q.h === 1 && q.y === y && (q.x + q.w === x || q.x === x + 1) && q.w < grow) || E.find(([, q]) => q.w === 1 && q.x === x && (q.y + q.h === y || q.y === y + 1) && q.h < (z > 1 ? grow : grow > 5 ? 3 : 2));
    if (o) { const q = o[1]; if (q.h === 1 && q.y === y) { if (q.x === x + 1) q.x = x; q.w++; } else { if (q.y === y + 1) q.y = y; q.h++; } occ[y * c + x] = 1; }
    else if (grow !== most) for (const [, q] of E) { const s = [[q.x + q.w, q.y, 1, q.h], [q.x - 1, q.y, 1, q.h], [q.x, q.y + q.h, q.w, 1], [q.x, q.y - 1, q.w, 1]].find(([a, b, w, h], k) => x >= a && x < a + w && y >= b && y < b + h && (k < 2 ? q.w < 4 : q.h < (grow > 5 ? 3 : 2)) && free(a, b, w, h)); if (!s) continue; const [a, b, w, h] = s; for (let j = b; j < b + h; j++) for (let i = a; i < a + w; i++) occ[j * c + i] = 1; if (w === 1 && a !== q.x || h !== 1) { q.x = Math.min(q.x, a); q.w++; } else { q.y = Math.min(q.y, b); q.h++; } break; }
  }
  Object.assign(sec, { key, cell, kin, cw, ch, c, open: f?.id || null, W, H, height: Math.max(...Object.values(cell).map(q => q.y + q.h)) * ch });
}
const holder = () => secs.find(s => s.items.some(t => t.id === focus));
function shuffle() {
  const W = wall.clientWidth, H = wall.clientHeight, S = Math.round(secs.length > 1 ? H * .93 : H), of = holder(); let y = 0; // the next mosaic already shows at the bottom
  for (const s of secs) { s.top = y; if (!s.cell || s === of || s.open || s.W !== W || s.H !== S) mosaic(s, s === of ? by.get(focus) : null, W, S); y += s.height; }
  field.style.height = y + 'px'; hangNear();
}
let early = FINE; // at the start the covers on the screen come first
function hangNear(still) {
  const y = wall.scrollTop, H = wall.clientHeight, g = 6, of = holder(), want = {};
  for (const s of secs) if (s === of || (s.top < y + H * (CALM ? 1.6 : 2) && s.top + s.height > y - H * (CALM ? .6 : 1))) for (const t of s.items) { const q = s.cell[t.id]; if (!q || (early && s !== of && s.top + q.y * s.ch > y + H)) continue; const on = t.id === focus; want[t.id] = [q.x * s.cw + g / 2, s.top + q.y * s.ch + g / 2, q.w * s.cw - g, q.h * s.ch - g, { on, still, art: s.c >= 12 && Z() === 1 && s.cw < 120 ? clamp(.32, q.h * s.ch * .667 / (q.w * s.cw), .42) : s.c >= 6 ? .42 : .4, z: on ? 5 : s === of && s.kin.has(t.id) ? 3 : 1, far: settled && !on && !(s === of && s.kin.has(t.id)) }]; }
  hang(want);
}
/* The open card must be whole on the screen. */
function reveal() { const q = pos[focus]; if (!q) return; const top = q.cy - q.h / 2 - 3, low = q.cy + q.h / 2 + 3 - wall.clientHeight; if (wall.scrollTop > top + 1 || wall.scrollTop < low - 1) wall.scrollTo({ top: wall.scrollTop > top ? top : low, behavior: glide() }); }
let scrollT = 0; wall.addEventListener('scroll', () => { if (view !== 'wall' || mode === 'orbit') return; busy = Math.max(busy, performance.now() + 160); if (!scrollT) scrollT = requestAnimationFrame(() => { scrollT = 0; if (view !== 'wall') return; if (mode === 'shuffle') hangNear(true); else if (mode === 'slats' && wall.classList.contains('tall')) slats(); }); }, { passive: true });
/* Orbit: a world without an edge. The biggest titles are in the middle; when they have all gone by, the same world starts again further out.
   Only the covers near the window exist as elements, so it stays light however far you go. */
let world = null, cells = {}, here = [0, 0], glideT = 0, settleT = 0;
const cellAt = (q, r, w, h) => [q * w * 1.05, (r + q / 2) * h * 1.035];
function makeWorld() {
  const N = list.length, key = list.map(t => t.id).join(); if (world?.key === key) return world;
  let b = 1, far = -1; // the step from row to row that keeps two copies of one title furthest apart
  for (let s = 1; s < Math.max(2, N); s++) { let near = 1e9; for (let r = 0; r <= 26 && near > far; r++) for (const base of [0, 1, -1]) { let q = -((r * s) % N) + base * N; if (q < -N / 2 - 1) q += N; if (!r && !q) continue; const [x, y] = cellAt(q, r, 1, 1.5); near = Math.min(near, x * x + y * y); } if (near > far) { far = near; b = s; } }
  const mod = (q, r) => (((q + r * b) % N) + N) % N, rank = new Map(), home = [];
  for (let k = 0; rank.size < N && k < 400; k++) { let q = 0, r = -k; const ring = k ? [] : [[0, 0]]; for (const [dq, dr] of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) for (let s = 0; s < k; s++) { ring.push([q, r]); q += dq; r += dr; }
    for (const c of ring) { const m = mod(...c); if (!rank.has(m)) { rank.set(m, home.length); home.push(c); } } }
  return world = { key, at: (q, r) => list[rank.get(mod(q, r))], home };
}
function orbit(free) {
  const W = wall.clientWidth, H = wall.clientHeight, w0 = clamp(112, Math.min(W / 7, H / 3.1), 270), w = w0 * Z(), h = w * 1.5, cw0 = Math.max(w0, w * .8), card = [Math.min(W - 24, Math.max(cw0 * 2.7, 480), Math.max(680, w * 2.1)), Math.min(Math.max(cw0 * 1.5 * 1.15, 300), H - 24)], M = makeWorld();
  if (M.at(...here)?.id !== focus) { const k = Object.keys(cells).find(k => cells[k].t.id === focus); here = k ? cells[k].c : M.home[Math.max(0, list.findIndex(t => t.id === focus))]; }
  const old = { ...cam }, f = cellAt(...here, w, h); if (!free) { cam.x = f[0]; cam.y = f[1]; }
  const m = CALM ? [1, .7] : [.8, 1], reachX = W / 2 / m[0] + w * m[1], reachY = H / 2 / m[0] + h * m[1], q0 = Math.floor((cam.x - reachX) / (w * 1.05)), q1 = Math.ceil((cam.x + reachX) / (w * 1.05)), want = [];
  for (let q = q0; q <= q1; q++) { const a = Math.floor((cam.y - reachY) / (h * 1.035) - q / 2), z = Math.ceil((cam.y + reachY) / (h * 1.035) - q / 2); for (let r = a; r <= z; r++) { const [x, y] = cellAt(q, r, w, h), vx = x - cam.x, vy = y - cam.y; want.push({ c: [q, r], vx, vy, d: Math.hypot(vx / w, vy / h) }); } }
  want.sort((a, b) => a.d - b.d); const next = {}, fresh = [];
  const place = (key, o, dx = 0, dy = 0) => {
    const { vx, vy, d } = o, on = !free && key === focus && d < .01; if (on) return put(key, W / 2 - card[0] / 2, H / 2 - card[1] / 2, card[0], card[1], { on: 1, art: card[0] < 440 ? .4 : .46, z: 60 });
    const sq = 1 - Math.min(.05, d * .01); // the open poster lies on top of its neighbours, so nothing is left empty
    put(key, W / 2 + (vx + dx) * sq - w / 2, H / 2 + (vy + dy) * sq - h / 2, w, h, { scale: clamp(.93, 1.02 - d * .016, 1), z: 40 - Math.min(30, Math.round(d * 4)), far: !free && d > .01 });
  };
  for (const o of want) { const t = M.at(...o.c); if (!t) continue; let key = t.id; if (next[key]) key += '@' + o.c; if (next[key]) continue; next[key] = { ...o, t }; if (!els[key]) fresh.push(key); }
  for (const k in els) if (!next[k]) { if (els[k].contains(document.activeElement)) wall.focus({ preventScroll: true }); els[k].remove(); delete els[k]; delete pos[k]; }
  if (fresh.length) { // new covers start where they would have been a moment ago, so they slide in with the rest
    const box = document.createElement('div'); box.innerHTML = fresh.map(k => tile(next[k].t, w, h)).join(''); const made = [...box.children]; made.forEach((e, i) => { e.style.transition = 'none'; els[fresh[i]] = e; field.append(e); });
    if (!free) { fresh.forEach(k => place(k, { ...next[k], d: Math.max(.02, next[k].d) }, cam.x - old.x, cam.y - old.y)); void field.offsetWidth; } else fresh.forEach(k => place(k, next[k]));
    void field.offsetWidth; made.forEach(e => e.style.transition = '');
  }
  cells = next; for (const k in next) place(k, next[k]);
}
/* Let go and it keeps gliding for a moment, then the poster nearest the middle opens. */
function coast(vx, vy) {
  cancelAnimationFrame(glideT); wall.classList.add('drag'); let last = performance.now();
  const step = now => { const dt = Math.min(40, now - last); last = now; cam.x += vx * dt; cam.y += vy * dt; const k = Math.exp(-dt / 260); vx *= k; vy *= k; orbit(true); if (Math.hypot(vx, vy) > .06 && mode === 'orbit' && view === 'wall') glideT = requestAnimationFrame(step); else settle(); };
  glideT = requestAnimationFrame(step);
}
function settle() { cancelAnimationFrame(glideT); clearTimeout(settleT); wall.classList.remove('drag'); if (mode !== 'orbit' || view !== 'wall') return; void field.offsetWidth; const k = Object.keys(cells).reduce((a, b) => !a || cells[b].d < cells[a].d ? b : a, null); if (!k) return; here = cells[k].c; focus = cells[k].t.id; layout(); }
/* Slats: one long strip of full-height slices. On a phone the slices lie flat. */
function slats() {
  const W = wall.clientWidth, H = wall.clientHeight, tall = W < 640, g = 4; low = !tall && H < 460; wall.classList.toggle('tall', tall); wall.classList.toggle('low', low); wall.classList.toggle('fit', !tall);
  const L = list, k = L.findIndex(t => t.id === focus), F = L[k], s = tall ? Math.round(68 * Math.max(.66, Z())) : Math.max(38, clamp(56, W / 20, 104) * Z()), open = tall ? 330 : clamp(420, H * 1.12, W - s * 4);
  let at = 0; const xs = L.map((t, j) => { const o = at; at += (j === k ? open : s) + g + (L[j + 1] && home(L[j + 1]) !== home(t) ? 14 : 0); return o; }), off = tall ? 0 : at <= W ? (W - at) / 2 : clamp(W - at, W / 2 - xs[k] - open / 2, 0);
  field.style.height = tall ? at + 'px' : '100%';
  const a = tall ? wall.scrollTop - H : -off - W * .6, b = tall ? wall.scrollTop + H * 2 : -off + W * 1.6, want = {}, old = spot, now = {};
  L.forEach((t, j) => { const size = j === k ? open : s; now[t.id] = xs[j] + off; if (j !== k && (xs[j] > b || xs[j] + size < a)) return; want[t.id] = tall ? [0, xs[j], W, size, { on: j === k, art: .42 }] : [xs[j] + off, 0, size, H, { on: j === k, art: .42, ah: j === k && !low ? Math.max(H * .5, H - 400) : 0, z: j === k ? 5 : 1 }]; });
  hang(want, id => tall || old[id] === undefined ? null : [clamp(-W, old[id] - now[id], W), 0]); spot = now;
  if (F?.img?.backdrop && !$('.bd', els[F.id])) $('.art', els[F.id]).insertAdjacentHTML('beforeend', `<img class="bd" src="${esc(large(F.img.backdrop, open))}" alt="" decoding="async" onerror="this.remove()">`);
}
function setFocus(id, byKey) {
  if (!id || (id === focus && !byKey)) return;
  early = false; focus = id; settled = false; $('#hint').textContent = MODES[mode][1]; layout();
  if (byKey) $('.hit', els[id]).focus({ preventScroll: true }); if (mode === 'shuffle' || wall.classList.contains('tall')) reveal();
  clearTimeout(dwell); if (mode === 'shuffle') dwell = setTimeout(() => { if (view !== 'wall' || mode !== 'shuffle' || !els[focus]) return; settled = true; layout(); $('#hint').textContent = `Brighter posters are closest to ${by.get(focus).title}.`; }, 1500);
}
let hoverT = 0, moved = false, down = null, wheelAt = 0, spun = 0, swipe = null, at0 = [0, 0];
wall.addEventListener('pointermove', e => {
  if (down) { const dx = e.clientX - down.x, dy = e.clientY - down.y; if (!moved && Math.hypot(dx, dy) < 7) return; if (!moved) { moved = true; wall.classList.add('drag'); try { wall.setPointerCapture(e.pointerId); } catch {} } const now = performance.now(), gap = Math.max(8, now - down.t); down.vx = .7 * (down.lx - e.clientX) / gap + .3 * down.vx; down.vy = .7 * (down.ly - e.clientY) / gap + .3 * down.vy; down.lx = e.clientX; down.ly = e.clientY; down.t = now; cam.x = down.cx - dx; cam.y = down.cy - dy; if (!down.raf) down.raf = requestAnimationFrame(() => { if (down) { down.raf = 0; orbit(true); } }); return; }
  if (swipe && Math.abs(e.clientX - swipe) > 64) { moved = true; along(swipe > e.clientX ? 1 : -1); swipe = e.clientX; return; }
  if (e.pointerType !== 'mouse' || mode === 'orbit' || (e.clientX === at0[0] && e.clientY === at0[1])) return; at0 = [e.clientX, e.clientY]; // a scrolling wall under a still mouse opens nothing
  const t = e.target.closest('.tile'); clearTimeout(hoverT);
  if (t && t.dataset.id !== focus) hoverT = setTimeout(() => { if (performance.now() > busy) setFocus(t.dataset.id); else hoverT = setTimeout(() => t.matches(':hover') && setFocus(t.dataset.id), 300); }, 130);
});
wall.addEventListener('pointerleave', () => clearTimeout(hoverT));
wall.addEventListener('pointerdown', e => { moved = false; swipe = mode === 'slats' && e.pointerType !== 'mouse' && !wall.classList.contains('tall') ? e.clientX : null; if (mode === 'orbit' && list.length && e.button === 0 && !e.target.closest('.enj')) { cancelAnimationFrame(glideT); clearTimeout(settleT); down = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, t: performance.now(), raf: 0 }; } });
const up = () => { swipe = null; if (!down) return; const d = down; down = null; if (!moved) { if (wall.classList.contains('drag')) settle(); return; } const still = performance.now() - d.t > 90, v = Math.hypot(d.vx, d.vy), cap = v > 3 ? 3 / v : 1; !still && v > .12 && !matchMedia('(prefers-reduced-motion:reduce)').matches ? coast(d.vx * cap, d.vy * cap) : (orbit(true), settle()); };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
wall.addEventListener('click', e => {
  if (moved) { moved = false; return; }
  const h = e.target.closest('[data-enj]'); if (h) return enjoy(h.dataset.enj, h); const w = e.target.closest('[data-seen]'); if (w) return markSeen(w.dataset.seen, w); const l = e.target.closest('[data-later]'); if (l) return saveLater(l.dataset.later);
  if (e.target.closest('[data-reset]')) return resetFilters();
  const t = e.target.closest('.tile'); if (!t) return; clearTimeout(hoverT); if (endless()) { const k = Object.keys(els).find(k => els[k] === t); if (k && cells[k] && cells[k].d > .01) { here = cells[k].c; focus = null; return setFocus(cells[k].t.id, true); } } t.dataset.id === focus ? openSheet(focus) : setFocus(t.dataset.id, true);
});
wall.addEventListener('wheel', e => { if (e.ctrlKey || mode === 'shuffle' || wall.classList.contains('tall')) return; e.preventDefault(); if (endless()) { cancelAnimationFrame(glideT); wall.classList.add('drag'); const u = e.deltaMode ? 32 : 1; cam.x += (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * u; cam.y += (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * u; orbit(true); clearTimeout(settleT); settleT = setTimeout(settle, 190); return; } spun += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 32 : 1); const n = clamp(-6, Math.trunc(spun / 60), 6); if (!n || performance.now() < wheelAt) return; wheelAt = performance.now() + 110; spun = 0; along(n); }, { passive: false });
function along(n, byKey) { const i = list.findIndex(t => t.id === focus), j = clamp(0, i + n, list.length - 1); if (i === j) return false; at0 = [-1, -1]; clearTimeout(hoverT); setFocus(list[j].id, byKey); busy = performance.now() + 700; return true; }
/* Scrolled away from the open card: go on from what is on screen. */
function jump() {
  const p = pos[focus]; if (mode !== 'shuffle' || !p || (p.cy + p.h / 2 > wall.scrollTop + 40 && p.cy - p.h / 2 < wall.scrollTop + wall.clientHeight - 40)) return false;
  const x = wall.clientWidth / 2, y = wall.scrollTop + wall.clientHeight / 2, far = k => Math.hypot(pos[k].cx - x, pos[k].cy - y); setFocus(Object.keys(pos).reduce((a, k) => !a || far(k) < far(a) ? k : a, null), true); return true;
}
const enter = () => { if (!history.state?.wall) past('push', { wall: 1 }); if (!jump()) $('.hit', els[focus]).focus({ preventScroll: true }); };
function stepWall(dx, dy) {
  if (mode === 'slats') { const n = wall.classList.contains('tall') ? dy : dx; return n ? along(n, true) : false; }
  const p = pos[focus]; if (!p) return false; let b = null;
  if (jump()) return true;
  if (endless()) { const o = cells[focus]; if (!o) return false; for (const k in cells) { if (k === focus) continue; const c = cells[k], vx = c.vx - o.vx, vy = c.vy - o.vy, along = vx * dx + vy * dy; if (along < 20) continue; const s = along + (Math.abs(vx * dy) + Math.abs(vy * dx)) * 1.4; if (!b || s < b.s) b = { s, c }; } if (b) { here = b.c.c; focus = null; setFocus(b.c.t.id, true); } return !!b; }
  for (const t of list) { const q = pos[t.id]; if (t.id === focus || !q || q.hide) continue; const vx = q.cx - p.cx, vy = q.cy - p.cy, along = vx * dx + vy * dy; if (along < (dx ? p.w : p.h) / 2) continue; // must be past the edge of the open card
    const s = along + (Math.abs(vx * dy) + Math.abs(vy * dx)) * 2.2; if (!b || s < b.s) b = { s, id: t.id }; }
  if (b) setFocus(b.id, true); return !!b;
}
$('#pickMe').onclick = () => { current = null; setView('decide'); };
$('#zoom').onclick = e => { const b = e.target.closest('button'); if (b) zoom(+b.dataset.z); }; drawZoom();
let nudge = 0, nudgeT = 0; wall.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); clearTimeout(nudgeT); nudgeT = setTimeout(() => nudge = 0, 250); nudge += e.deltaY * (e.deltaMode ? 32 : 1); if (Math.abs(nudge) > 45) { zoom(nudge < 0 ? 1 : -1, true); nudge = 0; } }, { passive: false }); // Ctrl and the wheel, or a pinch on a touchpad
let pinch = 0; const span = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); wall.addEventListener('touchstart', e => { pinch = e.touches.length === 2 ? span(e) : 0; }, { passive: true });
wall.addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const k = span(e) / pinch; if (k > 1.28 || k < .78) { zoom(k > 1 ? 1 : -1, true); pinch = span(e); } }, { passive: false });
$('#modes').onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); };
function setMode(m) { cancelAnimationFrame(glideT); clearTimeout(settleT); wall.classList.remove('drag'); mode = m; store.set('affiche.mode', m); $$('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('#hint').textContent = MODES[m][1]; if (view === 'wall') { buildWall(true); const q = pos[focus]; wall.scrollTop = q && (m === 'shuffle' || wall.classList.contains('tall')) && q.cy + q.h / 2 > wall.clientHeight ? q.cy - wall.clientHeight / 2 : 0; layout(); } }

/* ---------- rows of landscape covers ---------- */
const panel = (t, why, n, on) => { const at = on || home(t);
  const p = `<div class="pan" data-id="${t.id}" style="${tint(t)}"><div class="art">${cover(t, 'landscape')}</div>${t.starter ? '' : `<div class="chips">${chip(t) ? `<span>${chip(t)}</span>` : ''}${at ? `<span${HASLOGO ? ' class="logo"' : ''}>${HASLOGO ? mark(at) : esc(at)}${!on && t.platforms.length > 1 ? ` +${t.platforms.length - 1}` : ''}</span>` : t.year ? `<span>${t.year}</span>` : ''}</div><div class="more"><b>${whole(t.title)}</b>${why || line(t) ? `<span class="why">${esc(why || line(t))}</span>` : ''}<p class="syn">${esc(t.synopsis)}</p><small>${esc(t.genres.slice(0, 2).join(', '))}. ${esc(facts(t))}</small></div>`}<button class="hit"${t.starter ? ` data-enj="${t.id}" aria-pressed="${liked(t)}"` : ''} aria-label="${n ? n + '. ' : ''}${esc(t.title)}, ${esc(facts(t))}${t.platforms.length ? `, on ${esc(t.platforms.join(' and '))}` : ''}${t.starter ? '. I enjoyed this' : ''}"></button>${t.starter ? heart(t, -1) : marks(t)}</div>`;
  return n ? `<div class="ranked"><i aria-hidden="true">${n}</i>${p}</div>` : p;
};
/* Every row has a page of its own: press its title, or the last card, and the whole list opens as a grid. */
const FULL = new Map(); let grid = null; // grid: the list that is open now
const row = (name, items, o = {}) => {
  if (!items.length) return ''; const full = items.full || o.full || items, more = full.length - items.length; FULL.set(name, { name, items: full, o });
  return `<section class="row ${o.cls || ''}" ${o.id ? `data-row="${o.id}"` : ''}><div class="hd"><h2><button class="ttl" data-all="${esc(name)}"${LITE ? ' tabindex="-1"' : ''} title="See the whole list">${esc(name)}</button></h2>${o.note ? `<p>${esc(o.note)}</p>` : ''}</div><div class="rail">${items.map(t => panel(t, o.why?.(t), o.num?.(t), o.on)).join('')}${more > 0 || items.length > 6 ? `<div class="endc"><button class="hit" data-all="${esc(name)}"><b>See all</b><span>${full.length}</span></button></div>` : ''}</div><button class="arr p" tabindex="-1" aria-label="Back" disabled>‹</button><button class="arr n" tabindex="-1" aria-label="More">›</button></section>`;
};
const themed = id => shelf().filter(t => Taste.tagsOf(t).includes(id)), genred = g => shelf().filter(t => t.genres.includes(g)), byFit = l => { const f = new Map(l.map(t => [t, fitness(t) + era(t) * .3])); return [...l].sort((a, b) => f.get(b) - f.get(a)); };
const listOf = key => key[0] === '#' ? (t => t && { name: t.name, items: byFit(themed(t.id)), o: { note: t.group } })(window.Taste?.THEMES.find(t => '#' + t.id === key)) : key.startsWith('g:') ? { name: key.slice(2), items: byFit(genred(key.slice(2))), o: {} } : FULL.get(key);
function openAll(key) {
  const l = listOf(key); if (!l) return; grid = { key, back: page.scrollTop, sort: '', type: '' }; past('push', { grid: 1 }, '#' + view); openPan = null; drawGrid(); page.scrollTop = 0; $('.allb', page)?.focus({ preventScroll: true });
}
function drawGrid() {
  const l = listOf(grid.key); pourNo++; glow(null); if (!l) { grid = null; return refresh(); }
  const kinds = new Set(l.items.map(t => t.type)).size > 1, own = ['later', 'mine', 'seen'].includes(l.o.id), items = l.items.filter(t => !grid.type || t.type === grid.type), sorted = grid.sort === 'new' ? [...items].sort((a, b) => (since(b) || String(b.year || '')) > (since(a) || String(a.year || '')) ? 1 : -1) : grid.sort === 'best' ? [...items].sort((a, b) => quality(b) - quality(a)) : items;
  const chips = (k, o) => `<div class="opts" role="group">${o.map(([v, n]) => `<button data-${k}="${v}" aria-pressed="${grid[k] === v}">${n}</button>`).join('')}</div>`, cards = x => x.map(t => panel(t, l.o.why?.(t), null, l.o.on)).join('');
  page.innerHTML = `<section class="all"><div class="lead"><button class="btn two allb" data-allback>Back</button><h2>${esc(l.name)}</h2><p>${sorted.length} title${sorted.length === 1 ? '' : 's'}${l.o.note ? `. ${esc(l.o.note)}` : ''}</p>${l.items.length > 5 ? `<div class="sorts">${l.o.num ? '' : chips('sort', [['', own ? 'Last added' : 'Suggested'], ['new', 'Newest'], ['best', 'Best rated']])}${kinds ? chips('type', [['', 'All'], ['film', 'Films'], ['series', 'Series']]) : ''}</div>` : ''}</div><div class="grid${l.o.num ? ' ranks' : ''}">${cards(sorted.slice(0, 40))}</div></section>`;
  if (l.o.num) $$('.grid .pan', page).forEach((p, i) => p.insertAdjacentHTML('beforeend', `<i class="rk" aria-hidden="true">${l.o.num(sorted[i])}</i>`));
  let n = 40; const no = pourNo, more = () => { if (no !== pourNo || n >= sorted.length) return; $('.grid', page)?.insertAdjacentHTML('beforeend', cards(sorted.slice(n, n += 40))); setTimeout(more, 90); }; setTimeout(more, 120); // the first screens at once, the rest right behind
}
const closeAll = () => { const y = grid.back; grid = null; restoring = true; refresh(); restoring = false; page.scrollTop = y; requestAnimationFrame(() => { page.scrollTop = y; }); }; let restoring = false;
let heroId = null;
const youRow = () => taste().n ? row('For you', (l => Object.assign(l.filter(t => t.id !== heroId).slice(0, 18), { full: l }))(forYou(shelf(), 120)), { id: 'you', why: (said => t => because(t, said))({}) }) || '<section data-row="you"></section>' : row('For you', ['film', 'series'].map(k => S.filter(t => t.type === k)).reduce((a, b) => a.flatMap((t, i) => [t, b[i]]).filter(Boolean)).slice(0, 14), { id: 'you', cls: 'teach', note: 'Select a few you enjoyed, and this row starts to fit you' });
const mineRow = () => row('Your favourites', favs(), { id: 'mine' }) || '<section data-row="mine"></section>';
const drawTaste = () => { const box = $('#taste'); if (box) drawType(box); };
const NAME = { film: 'Top films on ', series: 'Top series on ', all: 'Top on ' };
const tops = (p, P) => ['all', 'film', 'series'].map(l => { const at = t => t.ranks.find(r => r.platform === p && r.list === l && r.pos <= 10 && !/TMDB/.test(r.source)); return { l, at, x: P.filter(at).sort((a, b) => at(a).pos - at(b).pos) }; }).filter(o => o.x.length > 3);
// A phone gets the first rows at once and the others a moment later, so the page opens without waiting for all of them.
let pourNo = 0;
function pour(html) {
  const no = ++pourNo; if (restoring || (!CALM && page.dataset.view === 'lists')) { page.innerHTML = html; return; } const parts = html.split(/(?=<section class="row)/); page.innerHTML = parts.splice(0, 5).join('');
  const more = () => { if (no !== pourNo || view !== 'lists' || !parts.length) return; page.insertAdjacentHTML('beforeend', parts.splice(0, CALM ? 4 : 5).join('')); setTimeout(more, CALM ? 60 : 24); }; setTimeout(more, CALM ? 260 : 90);
}
function drawLists() {
  const R = pool(), P = R.filter(t => !known(t)), warm = new Map(R.map(t => [t, heat(t) - pull(t)])), hot = (a, b) => (warm.get(a) ?? heat(a)) - (warm.get(b) ?? heat(b)), newest = (a, b) => { const x = since(a), y = since(b); return y < x ? -1 : y > x ? 1 : 0; }, h = (forYou(P, 5)[0] || mix([...(P.length ? P : R)].sort(hot))[0]);
  if (!h) { page.innerHTML = '<div class="lead"><h2>Nothing fits</h2><p>These filters leave no titles.</p><p style="margin-top:16px"><button class="btn" data-reset>Show everything</button></p></div>'; return; }
  const used = PLATS.filter(p => F.plats.length ? F.plats.includes(p) : !EXTRA.has(p)), count = new Map([[h, 2]]); heroId = h.id;
  const note = x => { x.forEach(t => count.set(t, (count.get(t) || 0) + 1)); return x; }, few = (items, n = 18, least = 3) => { const x = items.filter(t => (count.get(t) || 0) < 2); if (x.length < least) return []; const out = note([...x.filter(t => !count.has(t)), ...x.filter(t => count.has(t))].slice(0, n)); out.full = items; return out; }, // what you have not met higher up comes first
    own = (items, n) => used.length < 3 ? Object.assign(note(items.slice(0, 40)), { full: items }) : items.filter(t => !count.has(t)).length < 4 ? [] : few(items, n), w = taste().n ? taste().w : {}; note([h]); if (taste().n) note(forYou(R.filter(t => t !== h)));
  const flow = items => lately([...items].sort(hot)), ranked = used.map(p => [p, tops(p, R)]), shown = p => new Set(ranked.find(x => x[0] === p)[1].flatMap(o => o.x));
  pour(`<section class="hero" data-id="${h.id}" style="${tint(h)}">${veil(h)}${cover(h, 'landscape', 'hero', innerWidth > 700 ? Math.max(innerWidth * .66, innerHeight * .79, 534) : innerWidth * .8)}<div class="in">${heading(h)}<p class="why">${esc((taste().n && because(h)) || line(h))}</p><p class="syn">${esc(h.synopsis)}</p><div class="acts"><button class="btn" data-open="${h.id}">See details</button><button class="btn two" data-go="decide">Pick something for me</button></div></div></section>`
    + laterRow() + (taste().n ? youRow() : '') + row('Films just added', few(P.filter(t => t.type === 'film' && isNew(t)).sort(newest), 18, 1), { note: 'Arrived in the last two months' }) + row('Series just added', few(P.filter(t => t.type === 'series' && isNew(t)).sort(newest), 18, 1), { note: 'New ones and new seasons' }) + (taste().n ? '' : youRow())
    + ranked.map(([p, tp]) => tp.map(o => row(`${NAME[o.l]}${p} in France`, note(o.x), { note: `Ranking by ${o.at(o.x[0]).source}${F.good && T.some(t => o.at(t) && weak(t)) ? ', weak titles skipped' : ''}`, num: t => o.at(t).pos, on: p })).join('')).join('')
    + row('Films under 1h45', few(flow(P.filter(t => t.type === 'film' && !t.kids && t.minutes && t.minutes <= 105))))
    + row('Done in a weekend', few(flow(P.filter(t => t.type === 'series' && !t.kids && !(t.season > 1) && t.minutes && !(t.next && daysTo(t.next) >= 0) && parseInt(t.runtime) > 1 && /episode/.test(t.runtime) && parseInt(t.runtime) * t.minutes <= 480))), { note: 'One season, eight hours or less' })
    + [['Laugh', 'When you need a laugh'], ['Edge of your seat', 'Edge of your seat'], ['Easy watch', 'Easy to watch'], ['Feel something', 'Feel something'], ['Make me think', 'Something to think about'], ['Family', 'For the whole family']].sort((a, b) => (w['m' + b[0]] || 0) - (w['m' + a[0]] || 0)).map(([m, n]) => row(n, few(flow(P.filter(t => t.moods.includes(m) && (m === 'Family' || !t.kids)))))).join('')
    + row('Critics loved these', few(P.filter(t => t.rt >= 92).sort((a, b) => b.rt + era(b) * 8 - a.rt - era(a) * 8)), { note: '92% or more on Rotten Tomatoes' })
    + row('You may have missed', few(P.filter(t => best(t) > 10 && !recent(t) && t.year <= TODAY.getFullYear() - 3 && quality(t) >= 84).sort((a, b) => quality(b) + pull(b) - quality(a) - pull(a))), { note: 'Older, excellent, and not in any Top 10' })
    + ranked.map(([p, tp]) => { const s = shown(p); return row(tp.length ? `More on ${p}` : `On ${p}`, own(flow(P.filter(t => t.platforms.includes(p) && !s.has(t))), 16), { on: p }); }).join(''));
  if (!$('.hero', page)) return; dye($('.hero'), h); glow(h);
}
/* ---------- coming: a calendar, day by day ---------- */
const older = t => t.type === 'film' && t.year && t.year < +t.date.slice(0, 4) - 1; // a film that has already been out for a while
const nextUp = all => U.filter(t => (all || !F.fresh || !older(t)) && (F.type === 'all' || t.type === F.type) && (F.mood === 'any' || t.moods.includes(F.mood)) && (!F.plats.length || t.platforms.some(p => F.plats.includes(p))) && !(t.key in nope));
const back = t => t.season > 1 && slug(t.title) in likes;
function drawComing() {
  glow(null);
  const L = nextUp(), rest = nextUp(true).filter(older).length, days = [...new Set(L.map(t => t.date))], D0 = new Date(), fmt = dayText;
  if (!L.length) { page.innerHTML = `<div class="lead"><h2>Coming soon</h2><p>${U.length ? 'Nothing announced fits your filters.' : 'No dates yet. They arrive with the next update.'}</p>${U.length ? '<p style="margin-top:16px"><button class="btn" data-reset>Show everything</button></p>' : ''}</div>`; return; }
  const strip = []; for (let i = 1; i <= 35; i++) strip.push(ymd(new Date(D0.getFullYear(), D0.getMonth(), D0.getDate() + i)));
  const far = [...new Set(days.filter(d => d > strip.at(-1)).map(d => d.slice(0, 7)))]; let month = '';
  const chips = strip.map(d => { const n = L.filter(t => t.date === d).length, m = d.slice(0, 7) !== month ? fmt(d, { month: 'short' }) : ''; month = d.slice(0, 7); return `<button data-day="${d}" ${n ? '' : 'disabled'} aria-label="${longDate(d)}, ${n} title${n === 1 ? '' : 's'}"><small>${m || fmt(d, { weekday: 'short' })}</small><b>${+d.slice(8)}</b><i>${n ? '<u></u>'.repeat(Math.min(n, 3)) : ''}</i></button>`; }).join('') + far.map(m => `<button data-day="${days.find(d => d > strip.at(-1) && d.startsWith(m))}" class="mon"><b>${fmt(m + '-01', { month: 'long' })}</b></button>`).join('');
  page.innerHTML = `<div class="lead soonest"><h2>Coming soon</h2><p>What reaches ${F.plats.length ? 'your platforms' : 'the platforms'} in France, day by day. Save what you want to see, and it waits in Watch later.</p>${rest ? `<div class="opts" role="group" aria-label="Which arrivals"><button data-fresh="1" aria-pressed="${F.fresh}">New releases</button><button data-fresh="0" aria-pressed="${!F.fresh}">Older films too</button></div>` : ''}</div><div class="strip" role="group" aria-label="Go to a day">${chips}</div>`
    + '<div class="days">' + days.map(d => { const n = daysTo(d); return `<section class="day" id="d${d}"><h3><b>${+d.slice(8)}</b><span>${fmt(d, { month: 'long' })}</span><span>${n === 1 ? 'Tomorrow' : fmt(d, { weekday: 'long' })}</span></h3><div class="soons">${L.filter(t => t.date === d).map((t, i, a) => `<div class="soon${t.key in later ? ' kept' : ''}${i < a.length - 1 ? ' on-goes' : ''}" data-id="${t.id}" style="${tint(t)}">${i ? `<div class="when-day also" aria-hidden="true">${fmt(d, { day: 'numeric', month: 'long' })}</div>` : `<div class="when-day" aria-hidden="true"><b>${+d.slice(8)}</b><span>${n === 1 ? 'Tomorrow' : fmt(d, { weekday: 'long' })}<br>${fmt(d, { month: 'long' })}</span></div>`}<div class="art">${cover(t, 'landscape', 'auto')}</div><div class="chips">${t.platforms.map(p => `<span${HASLOGO ? ' class="logo"' : ''}>${HASLOGO ? mark(p) : esc(p)}</span>`).join('')}</div><button class="hit" data-open="${t.id}" aria-label="${esc(t.title)}, ${esc(facts(t))}, on ${esc(t.platforms.join(' and '))}, ${longDate(d)}"></button><p><b>${esc(t.title)}</b><span>${esc(facts(t))}</span>${back(t) ? '<em>Back, and you enjoyed it</em>' : ''}</p>${clip(t, -1)}</div>`).join('')}</div></section>`; }).join('') + '</div>'
    + `<p class="lead fine">Dates announced for France${INFO.auto ? '' : `, read ${esc(INFO.checked || '')}`}. Platforms sometimes move them.</p>`;
}
const leadText = () => { const n = favs().length; return n > 2 ? 'This shapes your For you list. Nothing here is a rating.' : `Choose three or more you loved${n ? `, ${3 - n} to go` : ''}. Your For you list then starts to fit you.`; };
/* ---- which viewer are you: sixteen cards, and the one that fits your favourites turns over ---- */
const ENOUGH = 5; let casting = null, turning = 0, playing = null; // the two files are only fetched on this page
const cast = () => casting ||= Promise.all(['types.js', 'tarot.js'].map(f => new Promise((ok, no) => { const e = document.createElement('script'); e.src = f; e.onload = ok; e.onerror = no; document.head.append(e); }))).catch(e => { casting = null; throw e; });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// What someone's marks say, and which type they are. A new type has to win clearly, so that one more film does not flip it back and forth.
function castOf() {
  const mine = favs(), r = Taste.sort(mine, all()), old = store.get('affiche.type', {}), top = r.marks[0], held = r.marks.find(m => m.id === old.id);
  const id = held && held.s > -.1 && top.s < held.s + .35 ? held.id : top.id, second = r.marks.find(m => m.id !== id);
  return { ...r, mine, id, second: second.s > r.marks[0].s * .45 ? second.id : null, shown: !!old.id, before: old.id && old.id !== id ? old.id : null, was: old.id && old.id !== id ? old.id : old.was, order: r.marks.filter(m => m.id !== id).map(m => m.id) };
}
const typeFit = id => t => { const w = Taste.typeById[id].w; return [...(t.genres || []).map(g => 'g' + g), ...(t.moods || []).map(m => 'm' + m), ...Taste.tagsOf(t).map(x => '#' + x)].reduce((a, k) => a + (w[k] || 0), 0); };
const dealt = id => { const f = typeFit(id), kids = id === 'kid' || favs().some(t => t.kids), from = shelf().filter(t => !known(t) && (kids || !t.kids)).map(t => [f(t), t]), good = from.filter(x => x[0] >= .9); return (good.length > 5 ? good : from.filter(x => x[0] >= .5)).map(([v, t]) => [v + fitness(t), t]).sort((a, b) => b[0] - a[0]).slice(0, 16).map(x => x[1]); };
const starsOf = c => { const w = Taste.typeById[c.id].w, fit = t => (t.genres || []).reduce((a, g) => a + (w['g' + g] || 0), 0) + (t.moods || []).reduce((a, m) => a + (w['m' + m] || 0), 0) + Taste.tagsOf(t).reduce((a, x) => a + (w['#' + x] || 0), 0); return [...c.mine].filter(t => t.title.length < 27).sort((a, b) => fit(b) - fit(a)).slice(0, 4).map(t => t.title); };
const habits = m => {
  const n = m.length, s = m.filter(t => t.type === 'series').length, out = [], old = m.filter(t => t.year && t.year < 1995).length, now = m.filter(t => t.year >= TODAY.getFullYear() - 2).length, rt = m.filter(t => t.rt).map(t => t.rt), avg = rt.reduce((a, b) => a + b, 0) / rt.length, long = m.filter(t => t.type === 'film' && t.minutes).map(t => t.minutes), len = long.reduce((a, b) => a + b, 0) / long.length;
  if (s / n >= .65) out.push(`You are in it for the long run: ${s} of your ${n} are series.`); else if (s / n <= .3) out.push(`You like a story that ends the same night: ${n - s} of your ${n} are films.`); else out.push(`You split your evenings: ${plural(n - s, 'film')}, ${s} series.`);
  if (old / n >= .25) out.push(`${old} came out before 1995.`); else if (now / n >= .5) out.push(`${now} came out in the last two years.`);
  return out.slice(0, 3).join(' ');
};
const threeOf = l => `<span class="stills">${l.slice(0, 4).map(t => `<i>${cover(t, 'portrait')}</i>`).join('')}</span>`;
function insideOf(c, n) {
  const clues = c.patterns.filter(p => p.s > 0).slice(0, 8), G = c.genres.slice(0, 10).sort((a, b) => b.count - a.count), most = Math.max(...G.map(g => g.count)), have = new Set(c.every.map(p => p.id));
  const near = G.slice(0, 5).map(g => g.name), doors = Taste.THEMES.filter(t => !have.has(t.id) && near.includes(t.group)).map(t => [t, themed(t.id).filter(x => !known(x))]).filter(x => x[1].length > 3).sort((a, b) => near.indexOf(a[0].group) - near.indexOf(b[0].group) || b[1].length - a[1].length); // kinds you have not touched, inside genres you love
  const turn = {}, open = doors.map(x => [(turn[x[0].group] = (turn[x[0].group] || 0) + 1), x]).sort((a, b) => a[0] - b[0]).slice(0, 8).map(x => x[1]);
  return numbersOf(c.mine)
    + (clues.length ? `<section class="clues"><h3>What gave you away</h3><p class="soft">Press one to see everything like it.</p><ul>${clues.map(p => `<li><button data-all="#${p.id}">${threeOf(p.titles)}<strong>${esc(p.name)}</strong><span>${p.count} of your ${n}</span></button></li>`).join('')}</ul></section>` : '')
    + `<section class="mix"><h3>Your genres, and what you like inside them</h3><ul>${G.map(g => `<li><button class="gn" data-all="g:${esc(g.name)}">${esc(g.name)}</button><i style="--w:${(g.count / most).toFixed(2)}"></i><b>${g.count}</b><div class="subs">${g.subs.map(x => `<button data-all="#${x.id}">${esc(x.name)}${x.count > 1 ? `<u>${x.count}</u>` : ''}</button>`).join('')}</div></li>`).join('')}</ul></section>`
    + (open.length > 2 ? `<section class="clues doors"><h3>Doors you have not opened</h3><p class="soft">Inside genres you love, but missing from your favourites.</p><ul>${open.map(([t, l]) => `<li><button data-all="#${t.id}">${threeOf(byFit(l).slice(0, 4))}<strong>${esc(t.name)}</strong><span>${l.length} to see</span></button></li>`).join('')}</ul></section>` : '');
}
/* Four facts about your favourites, in large type. */
function numbersOf(m) {
  const n = m.length, top = f => { const c = {}; m.forEach(t => [].concat(f(t) ?? []).forEach(k => { c[k] = (c[k] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]; }, out = [];
  const d = top(t => t.year ? Math.floor(t.year / 10) * 10 : null), long = m.filter(t => t.type === 'film' && t.minutes), len = Math.round(long.reduce((a, t) => a + t.minutes, 0) / long.length), rt = m.filter(t => t.rt), p = top(t => t.director || t.creators), at = top(t => t.platforms.filter(x => PLATS.includes(x))), one = top(t => (t.cast || []).slice(0, 5).map(c => c.name || c));
  if (d && d[1] > 1) out.push([`${d[0]}s`, `Your decade: ${d[1]} of your ${n}`]); if (long.length > 2) out.push([`${Math.floor(len / 60)}h${String(len % 60).padStart(2, '0')}`, 'How long your films last, on average']);
  if (rt.length > 3) out.push([`${Math.round(rt.reduce((a, t) => a + t.rt, 0) / rt.length)}%`, 'What critics think of your taste']); if (p && p[1] > 1) out.push([p[0], `Behind ${p[1]} of your favourites`]); if (one && one[1] > 1 && one[0] !== p?.[0]) out.push([one[0], `In ${one[1]} of your favourites`]);
  if (at && at[1] > 2 && out.length < 4) out.push([at[0], `Has ${at[1]} of your ${n}`]); return out.length > 1 ? `<section class="nums"><ul>${out.slice(0, 4).map(([a, b]) => `<li><strong${a.length > 8 ? ' class="long"' : ''}>${esc(a)}</strong><span>${esc(b)}</span></li>`).join('')}</ul></section>` : '';
}
const faceOf = id => (faceOf[id] ||= 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 520" width="600" height="1040">${window.AFFICHE_TEXT?.cards?.[id] ? TAROT[id].replace(/<!--n-->[^]*<!--\/n-->/, AFFICHE_TEXT.cards[id]) : TAROT[id]}</svg>`));
const cardOf = (id, cls = '') => `<div class="card ${cls}"><img src="${faceOf(id)}" alt="${id === 'back' ? '' : `Tarot card: ${esc(Taste.typeById[id].name)}${/turned/.test(cls) ? ', upside down' : ''}`}">${/live/.test(cls) ? '<i class="foil"></i>' : ''}</div>`;
function drawType(box) {
  if (!window.Taste || !window.TAROT) { box.innerHTML = ''; return cast().then(() => { if (box.isConnected) drawType(box); }, () => { box.innerHTML = '<p class="oops">Your card could not be loaded. Open this page again when you are online.</p>'; }); }
  const mirror = box.closest('.mirror'), c = castOf(), n = c.mine.length, left = ENOUGH - n; mirror.classList.add('typed'); mirror.classList.toggle('known', left <= 0);
  if (left > 0) { playing = null; box.innerHTML = `<div class="who">${cardOf('back')}<div class="tx"><h2>${left === ENOUGH ? 'Which one are you?' : left === 1 ? 'One more' : `${left} more to go`}</h2><p class="big">There are ${Taste.TYPES.length} cards, one for each kind of viewer. Mark five films or series you enjoyed, and yours turns over.</p><p class="seats" role="img" aria-label="${n} of ${ENOUGH}">${Array.from({ length: ENOUGH }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</p><p class="acts"><button class="btn" data-mark>Choose titles</button></p></div></div>`; return; }
  const t = Taste.typeById[c.id], two = Taste.typeById[c.second || c.order[0]], far = Taste.typeById[[c.far, ...c.order.slice().reverse()].find(x => x !== c.id && x !== two.id)], stars = starsOf(c), fresh = !c.shown || c.before, mid = turning === c.id; // a new card, or one that is turning right now
  box.innerHTML = `<div class="who${fresh || mid ? ' covered' : ''}">${fresh || mid ? `<div class="turner"><div>${cardOf(c.before || 'back')}${cardOf(c.id, 'front')}</div></div>` : cardOf(c.id, 'live')}<div class="tx"><h2 tabindex="-1">${esc(t.name)}</h2><p class="big">${esc(t.you)}</p><p>${stars.length > 1 ? `You owe it to <strong>${esc(stars.slice(0, -1).join(', '))}</strong> and <strong>${esc(stars[stars.length - 1])}</strong>.` : ''} ${esc(habits(c.mine))}</p>${c.was && c.was !== c.id && Taste.typeById[c.was] ? `<p class="soft">Before that, you were ${esc(Taste.typeById[c.was].name)}.</p>` : ''}</div></div>`
    + handOf(c)
    + `<section class="spread"><div>${cardOf(two.id)}<div><h3>Close to you, ${esc(two.name)}</h3><p>${esc(two.also)}</p></div></div><div>${cardOf(far.id, 'turned')}<div><h3>Far from you, ${esc(far.name)}</h3><p>${esc(far.not)}</p></div></div></section>` + insideOf(c, n);
  $$('.hand .rail', box).forEach(ends); if (fresh || mid) turnOver(box, c);
}
/* What a card deals: titles you can watch now. Yours comes first, and pressing another one shows what that one would give you. */
function handOf(c) {
  if (!Taste.typeById[playing]) playing = null; const id = playing || c.id, t = Taste.typeById[id], mine = id === c.id, list = dealt(id);
  return `<section class="hand">${row(mine ? 'Your card deals' : `${t.name} deals`, list, { note: mine ? 'Picked for you' : t.line }) || `<h2>${esc(t.name)}</h2><p class="soft">Nothing for this card with your filters.</p>`}<h3>Not tonight? Play another card</h3><ul class="deck">${[c.id, ...c.order].map(x => `<li><button data-play="${x}" aria-pressed="${x === id}" aria-label="${esc(Taste.typeById[x].name)}. ${esc(Taste.typeById[x].line)}">${cardOf(x)}</button></li>`).join('')}</ul></section>`;
}
function play(id) {
  const old = $('.hand', page); if (!old) return; const x = $('.deck', old).scrollLeft, top = $('.deck', old).getBoundingClientRect().top; playing = id; old.outerHTML = handOf(castOf()); const now = $('.hand', page), deck = $('.deck', now);
  deck.scrollLeft = x; $$('.rail', now).forEach(ends); page.scrollTop += deck.getBoundingClientRect().top - top; $(`[data-play="${id}"]`, now)?.focus({ preventScroll: true });
  const r = $('.row', now)?.getBoundingClientRect(); if (r && r.top < page.getBoundingClientRect().top) page.scrollBy({ top: r.top - page.getBoundingClientRect().top - 12, behavior: glide() }); if (!still()) $('.rail', now)?.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.75,.2,1)' });
}
function turnOver(box, c) {
  const w = $('.who', box), flip = $('.turner', w), keepIt = () => store.set('affiche.type', { id: c.id, was: c.was }), done = () => { turning = 0; if (w.isConnected) { w.classList.remove('covered'); flip.outerHTML = cardOf(c.id, 'live'); } };
  if (still()) { keepIt(); return done(); }
  const see = new IntersectionObserver(([x]) => { if (x.intersectionRatio < .55 || !w.isConnected) { if (!w.isConnected) see.disconnect(); return; } see.disconnect(); turning = c.id; keepIt(); setTimeout(() => flip.classList.add('over'), 350); setTimeout(() => w.classList.remove('covered'), 1000); setTimeout(done, 1500); }, { root: page, threshold: [.55, .8] }); see.observe(flip); // it waits until you can see it
}
page.addEventListener('pointermove', e => { const k = e.target.closest?.('.card.live'); if (!k || LITE || e.pointerType === 'touch' || still()) return; const r = k.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; k.style.cssText = `--rx:${((.5 - y) * 14).toFixed(1)}deg;--ry:${((x - .5) * 18).toFixed(1)}deg;--mx:${(x * 100).toFixed(0)}%;--my:${(y * 100).toFixed(0)}%`; });
page.addEventListener('pointerout', e => { const k = e.target.closest?.('.card.live'); if (k && !k.contains(e.relatedTarget)) k.style.cssText = ''; });
function drawEnjoyed() {
  const hidden = T.filter(t => t.key in nope), n = favs().length; glow(favs()[0]);
  page.innerHTML = `<div class="mirror"><div class="lead"><h2>What you enjoyed</h2><p id="lead">${leadText()}</p><p class="acts"><button class="btn two" data-bring>Bring your lists</button></p></div><section id="taste" aria-label="Your taste"></section></div>${mineRow()}${seenRow()}${row('Films you may already love', S.filter(t => t.type === 'film'), { cls: 'taste', note: 'Select the ones you enjoyed' })}${row('Series you may already love', S.filter(t => t.type === 'series'), { cls: 'taste' })}${hidden.length ? `<div class="lead"><p>${hidden.length} hidden: ${esc(hidden.map(t => t.title).join(', '))}.</p><p style="margin-top:12px"><button class="btn two" data-unhide>Bring them back</button></p></div>` : ''}`;
  drawTaste();
}
let openPan = null, panT = 0, wasOpen = null, mouse = {};
page.addEventListener('pointermove', e => { mouse = { x: e.clientX, y: e.clientY }; });
function openIn(p) {
  if (p === openPan) return; openPan?.classList.remove('open'); openPan = p; if (!p || !by.get(p.dataset.id) || by.get(p.dataset.id).starter) return; p.classList.add('open'); { const t = by.get(p.dataset.id); if (!$('.veil', p)) { p.insertAdjacentHTML('afterbegin', veil(t)); dye(p, t); } glow(t); }
  setTimeout(() => { if (openPan !== p || !p.isConnected || !p.closest('.rail')) return; const r = p.closest('.rail'), a = p.getBoundingClientRect(), b = r.getBoundingClientRect(), over = a.right - b.right + 16, under = a.left - b.left - 16; if (over > 0) r.scrollBy({ left: Math.min(over, under), behavior: glide() }); else if (under < 0) r.scrollBy({ left: under, behavior: glide() }); }, LITE ? 0 : 430);
}
const ends = r => { const [p, n] = $$('.arr', r.parentNode); if (p) { p.disabled = r.scrollLeft < 8; n.disabled = r.scrollLeft + r.clientWidth > r.scrollWidth - 8; } };
page.addEventListener('scroll', e => { if (e.target.classList?.contains('rail')) ends(e.target); else if (e.target === page) $('header').classList.toggle('over', page.scrollTop > 24); }, true);
page.addEventListener('pointerover', e => { const r = e.target.closest('.row')?.querySelector('.rail'); if (r) ends(r); if (e.pointerType !== 'mouse' || (e.clientX === mouse.x && e.clientY === mouse.y)) return; mouse = { x: e.clientX, y: e.clientY }; clearTimeout(panT); const p = e.target.closest('.pan'); if (p) panT = setTimeout(() => openIn(p), 220); });
page.addEventListener('pointerleave', () => clearTimeout(panT));
for (const type of ['pointerover', 'focusin']) page.addEventListener(type, e => { const c = e.target.closest('.soon'); if (c) glow(by.get(c.dataset.id)); });
page.addEventListener('pointerdown', () => { wasOpen = openPan; });
page.addEventListener('focusin', e => { const p = e.target.closest('.pan'); if (p) openIn(p); });
page.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.all) return openAll(d.all); if ('allback' in d) return history.state?.grid ? history.back() : closeAll();
  if (grid && ('sort' in d || 'type' in d)) { grid['sort' in d ? 'sort' : 'type'] = d.sort ?? d.type; const k = 'sort' in d ? 'sort' : 'type'; drawGrid(); return $(`[data-${k}="${grid[k]}"]`, page)?.focus({ preventScroll: true }); }
  if (d.enj) return enjoy(d.enj, b); if (d.seen) return markSeen(d.seen, b);
  if (d.go) return setView(d.go); if (d.open) return openSheet(d.open); if ('reset' in d) return resetFilters();
  if ('mark' in d) return $('.row.taste', page).scrollIntoView({ behavior: glide() }); if (d.play) return play(d.play);
  if ('unhide' in d) { for (const k in nope) waiting[k] = 0; nope = {}; keep(); flush(); taste.cache = null; return hold(drawEnjoyed); }
  if (b.classList.contains('arr')) { const r = $('.rail', b.parentNode); return r.scrollBy({ left: r.clientWidth * .8 * (b.classList.contains('n') ? 1 : -1), behavior: glide() }); }
  if (b.classList.contains('hit')) { const p = b.closest('[data-id]'), t = by.get(p.dataset.id); if (t.starter) return enjoy(t.id, b); return e.detail === 0 || wasOpen === p || !p.classList.contains('pan') ? openSheet(t.id) : openIn(p); }
  if (d.pass) return passOn(d.pass); if ('deal' in d) { const o = passed(), last = fiveNow.list; last.forEach(x => { o[x.t.key] = today36; }); store.set('affiche.passed', o); fan(true); if (fiveNow.list.length < 5 && Object.keys(o).length > last.length) { store.set('affiche.passed', Object.fromEntries(last.map(x => [x.t.key, today36]))); fan(true); } page.scrollTop = 0; return; } /* after the last one, they come round again */ if ('bring' in d) { bringing = null; return openWho('lists'); }
  if (d.any) { store.set('affiche.any', d.any === '1'); saveSoon(); tonight.clear(); $$('[data-any]').forEach(x => x.setAttribute('aria-pressed', x === b)); return fan(); }
  if (d.q) { tonight.clear(); D[d.q] = d.a; D.day = today36; store.set('affiche.decide', D); $$(`[data-q="${d.q}"]`).forEach(x => x.setAttribute('aria-pressed', x === b)); return fan(); }
  if (d.day) { const s = $('#d' + d.day), x = s && !s.getClientRects().length ? $('.soon', s) : s; if (x) { const st = $('.strip', page), to = n => { page.scrollTop += x.getBoundingClientRect().top - st.getBoundingClientRect().bottom; if (n) requestAnimationFrame(() => to(n - 1)); }; if (page.scrollTop < st.offsetTop) page.scrollTop = st.offsetTop; to(3); $('.hit', x)?.focus({ preventScroll: true }); } return; }
  if (d.fresh) { F.fresh = d.fresh === '1'; store.set('affiche.filters', F); saveSoon(); drawFilters(); refresh(); $(`[data-fresh="${d.fresh}"]`, page)?.focus({ preventScroll: true }); return; }
  if (d.later) return saveLater(d.later); if ('pick' in d) return decide();
  if (d.why) { const t = by.get(current?.id); if (!t) return; if (d.why === 'seen') markSeen(t.id); if (d.why === 'long') cap = t.minutes - 10; if (d.why === 'mood') off.push(t); return decide({ long: 'Shorter than the last one.', mood: 'Something different.' }[d.why]); }
  if ('duo' in d) return drawDuo(); if (d.out) return strike(b); if ('again' in d) cap = 0, off = [], tonight.clear(); if ('again' in d) return history.state?.pick ? history.back() : hold(() => drawDecide(true));
});

/* ---------- decide: one good answer instead of a hundred covers ---------- */
const ANY = { mood: 'any', time: 'any', type: 'any' }, said0 = store.get('affiche.decide', {}); // answers are for one evening: tomorrow starts open again
let D = { ...ANY, ...(said0.day === today36 ? said0 : {}) }, shown = store.get('affiche.shown', []), current = null, cap = 0, off = [];
const MOODS = [['any', 'Surprise me'], ['Easy watch', 'Easy watch'], ['Laugh', 'A laugh'], ['Edge of your seat', 'Edge of my seat'], ['Feel something', 'Feel something'], ['Make me think', 'Make me think'], ['Epic', 'Something big'], ['Family', 'With the kids']];
MOODS.push(['Missed', 'Something I missed']);
const TIMES = [['any', 'Any length'], ['60', 'Under an hour'], ['90', 'About 90 minutes'], ['110', 'Under two hours'], ['long', 'All evening']];
const inTime = t => D.time === 'any' || (D.time === 'long' ? t.type === 'series' || !t.minutes || t.minutes >= 110 : t.type === 'series' ? !t.minutes || t.minutes <= +D.time : t.minutes ? t.minutes <= +D.time + 10 && (D.time !== '90' || t.minutes >= 60) : false);
const tonight = new Set(); // what Decide has already offered since you gave these answers
/* Tonight: five picks, each there for a reason of its own. They stay the same all day, so you can come back to them, and change tomorrow. */
const passed = () => { const o = store.get('affiche.passed', {}), now = today36; for (const k in o) if (now - o[k] > 9) delete o[k]; return o; };
const ROLE = {
  best: ['Your best match'], more: ['Also for you'],
  list: ['From your Watch later', t => t.key in later],
  fresh: ['New', t => (t.year || 0) >= TODAY.getFullYear() - 1 && (isNew(t) || recent(t)) && (t.rt != null || (t.tmdb?.votes || 0) > 40)],
  gem: ['Hidden gem', t => window.Picks.merit(t) > .5 && (t.tmdb?.votes || 0) < (t.type === 'series' ? 900 : 3000) && best(t) > 10 && (t.year || 0) < TODAY.getFullYear() - 1 && (t.year >= 1965 || taste().old)],
  short: ['Under 1h45', t => t.type === 'film' && t.minutes && t.minutes <= 105],
  old: ['A classic', t => t.year && t.year < 2000 && window.Picks.merit(t) > .6],
  leap: ['Something different', (t, p) => window.Picks.merit(t) > .62 && p.main.size && !t.genres.some(g => p.main.has(g))]
};
function dealFive(from, have = [], only) {
  const M = taste().M, gone = passed(), dealt = store.get('affiche.dealt', {}), main = new Set(Object.entries(taste().w).filter(([k, v]) => k[0] === 'g' && v > 0 && k !== 'gDrama').sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k.slice(1)));
  const worth = new Map(from.filter(t => !(t.key in gone)).map(t => [t, M.value(t) + (anew(t) ? .8 : 0) + era(t) * .12 + (t.key in later ? .12 : 0) + luck(t) * .035 - (today36 - (dealt[t.key] ?? -99) < 6 && dealt[t.key] !== today36 ? .5 : 0)]));
  const out = [...have], take = role => { const ok = ROLE[role][1]; let top = null, ts = -1e9; for (const [t, v] of worth) { if ((ok && !ok(t, { main })) || out.some(x => x.t === t)) continue; const s = v - Math.max(0, ...out.map(x => M.near(x.t, t).s)) * .42; if (s > ts) { ts = s; top = t; } } if (top) out.push({ t: top, role }); return !!top; };
  if (only) return take(only) || take('more') ? out.at(-1) : null;
  for (const role of ['best', 'list', 'fresh', 'gem', ...(D.mood === 'any' && D.time === 'any' ? [['old', 'short', 'leap'][today36 % 3]] : [])]) if (out.length < 5 && !out.some(x => x.role === role)) take(role);
  while (out.length < 5 && take('more')); return out;
}
const fiveNow = { at: '', list: [] };
function five(redo) {
  const [c] = candidates(true), sign = [today36, JSON.stringify(D), anywhere() ? 1 : 0, F.good ? 1 : 0].join('|'), old = redo ? null : fiveNow.at === sign ? fiveNow.list.map(x => [x.t.id, x.role]) : (h => h?.s === sign ? h.l : null)(store.get('affiche.hand', {})), ok = new Set(c);
  let have = (old || []).map(([id, role]) => ({ t: by.get(id), role })).filter(x => x.t && ok.has(x.t) && ROLE[x.role]); if (have.length < 5) have = dealFive(c, have);
  fiveNow.at = sign; fiveNow.list = have; store.set('affiche.hand', { s: sign, l: have.map(x => [x.t.id, x.role]) }); const d = store.get('affiche.dealt', {}); for (const k in d) if (today36 - d[k] > 8) delete d[k]; have.forEach(x => { d[x.t.key] = today36; }); store.set('affiche.dealt', d); return [have, c.length];
}
const handCard = ({ t, role }, said) => { const why = taste().n ? because(t, said) : ''; return `<article class="pk" data-id="${t.id}" style="${tint(t)}"><div class="art">${cover(t, 'portrait', 'hand')}<button class="hit" data-open="${t.id}" aria-label="${esc(ROLE[role][0])}: ${esc(t.title)}, ${esc(facts(t))}"></button>${marks(t)}</div><p class="role">${ROLE[role][0]}</p><h3>${whole(t.title)}</h3><p class="why">${esc(why || t.genres.slice(0, 2).join(', '))}</p><p class="meta">${esc([t.year, t.type === 'series' ? t.season > 1 ? `${t.season} seasons` : 'Series' : tight(t.runtime), chip(t)].filter(Boolean).join(', '))}</p><button class="pass" data-pass="${t.id}">Not tonight</button></article>`; };
function fan(redo) { // the five, redrawn every time an answer changes
  const f = $('#fan'); if (!f) return; if (!stock.done) { f.innerHTML = '<article class="pk wait" aria-hidden="true"><div class="art"></div></article>'.repeat(5); return; } // the library is a blink away, and some of today's five live in it
  const [have, n] = five(redo), said = {}; glow(have[0]?.t); f.innerHTML = have.map(x => handCard(x, said)).join('') || '<p class="soft">Nothing fits all of that. Change an answer.</p>'; $('#fit').textContent = !n ? 'No titles left. Check your filters.' : n === 1 ? '1 title fits' : `${n} titles fit`;
}
function passOn(id) { // not tonight: another one takes its place, in the same role if possible
  const i = fiveNow.list.findIndex(x => x.t.id === id); if (i < 0) return; const { t, role } = fiveNow.list[i], o = passed(); o[t.key] = today36; store.set('affiche.passed', o);
  const x = dealFive(candidates(true)[0], fiveNow.list.filter((_, k) => k !== i), role); if (x) { const d = store.get('affiche.dealt', {}); d[x.t.key] = today36; store.set('affiche.dealt', d); }
  const old = $(`.pk[data-id="${id}"]`, page); if (!x) { fiveNow.list.splice(i, 1); return old?.remove(); } fiveNow.list = [...fiveNow.list.slice(0, i), x, ...fiveNow.list.slice(i + 1)]; store.set('affiche.hand', { s: fiveNow.at, l: fiveNow.list.map(y => [y.t.id, y.role]) });
  old.outerHTML = handCard(x, {}); const now = $(`.pk[data-id="${x.t.id}"]`, page); if (!still()) now.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.75,.2,1)' }); $('.pass', now)?.focus({ preventScroll: true });
}
function drawDecide(ask) {
  if (current && !ask) return showPick();
  glow(null); current = null; drawAsk(); const q = (k, name, o) => `<fieldset class="q"><legend>${name}</legend><div class="opts">${o.map(([v, l]) => `<button data-q="${k}" data-a="${v}" aria-pressed="${D[k] === v}">${l}</button>`).join('')}</div></fieldset>`, n = taste().n;
  page.innerHTML = `<div class="night"><div class="lead"><h2>Tonight</h2><p>${n ? 'Five picks for you. They change every day.' : 'Five good ones to start with. Say what you enjoyed, and they become yours.'}</p><div class="acts"><button class="btn two" data-deal>Five others</button><button class="btn two" data-bring>Bring your lists</button></div></div><div class="hand5" id="fan" aria-live="polite"></div>
  <div class="dec"><h3>Narrow it down</h3>${q('mood', 'What do you feel like?', MOODS)}${q('time', 'How long have you got?', TIMES)}${q('type', 'Film or series?', [['any', 'Either'], ['film', 'Film'], ['series', 'Series']])}${F.plats.length ? `<fieldset class="q"><legend>From where?</legend><div class="opts"><button data-any="1" aria-pressed="${anywhere()}">Anywhere</button><button data-any="0" aria-pressed="${!anywhere()}">My platforms</button></div></fieldset>` : ''}<div class="end"><button class="go" data-pick>Just pick one</button><button class="btn two" data-duo>Two of you?</button><span id="fit" role="status"></span></div></div></div>`; fan();
  if (!stock.done) stock().then(() => { if (!stock.done) { stock.done = 1; fiveNow.at = ''; if (view === 'decide' && $('.night')) fan(); } });
}
const shownToTwo = new Set();
function drawDuo() {
  const all = candidates(true)[0]; if (all.filter(t => !shownToTwo.has(t.id)).length < 5) shownToTwo.clear();
  const luck = new Map(all.map(t => [t, fitness(t) + era(t) * .4 + Math.random() * .7 - (shownToTwo.has(t.id) ? 9 : 0)])), c = [...all].sort((a, b) => luck.get(b) - luck.get(a)), five = [];
  while (five.length < 5 && c.length) { const i = c.findIndex(t => five.every(x => kinship(x, t) < 2.4)); five.push(c.splice(Math.max(0, i), 1)[0]); }
  if (five.length < 3) return say('Only a few titles fit. Change an answer first.'); if (five.length === 4) five.pop(); five.forEach(t => shownToTwo.add(t.id));
  store.set('affiche.asked', 1); drawAsk(); $('#ask').hidden = true; page.scrollTop = 0;
  page.innerHTML = `<div class="duo5"><h2>Take turns</h2><p id="turn" role="status">First person: tap the one you would rather not watch.</p><div class="five">${five.map(t => `<button data-out="${t.id}" aria-label="Take away ${esc(t.title)}, ${esc(facts(t))}"><span style="${tint(t)}">${cover(t, 'portrait')}</span><b>${esc(t.title)}</b><small>${esc([t.minutes && `${t.minutes} min${t.type === 'series' ? ' episodes' : ''}`, chip(t), home(t)].filter(Boolean).join(', '))}</small></button>`).join('')}</div><p class="quiet">${all.length > 5 ? '<button data-duo>Five others</button>' : ''}<button data-again>Change our answers</button></p></div>`;
  $('[data-out]', page).focus({ preventScroll: true });
}
function strike(b) {
  const next = b.nextElementSibling || b.previousElementSibling; b.remove(); const left = $$('[data-out]', page);
  if (left.length === 1) { current = { id: left[0].dataset.out, loose: 'The one you both kept.' }; shown.push(current.id); tonight.add(current.id); return showPick(true); }
  $('#turn').textContent = `${left.length % 2 ? 'First' : 'Second'} person: ${left.length === 2 ? 'last one, take one away.' : 'your turn.'}`; next?.focus({ preventScroll: true });
}
function candidates(peek) {
  let P = shelf(true).filter(t => !known(t) && (!t.kids || D.mood === 'Family')); if (cap) { const x = P.filter(t => t.minutes && t.minutes < cap); if (x.length) P = x; }
  const kind = t => D.type === 'any' || t.type === D.type, mood = t => inMood(t, D.mood), goal = D.time === 'long' ? 110 : +D.time, gap = t => Math.abs(t.minutes - goal), exact = P.filter(t => mood(t) && kind(t) && inTime(t));
  const steps = [[exact, ''], // from what you asked for to the nearest thing to it
    [goal ? P.filter(t => mood(t) && kind(t) && t.minutes && !inTime(t)).sort((a, b) => gap(a) - gap(b)).filter((t, i, l) => i < 5 && gap(t) <= gap(l[0]) + 20) : [], exact.length ? 'That was all that fits. This one comes close.' : 'Nothing of that length fits. This one comes closest.'],
    [P.filter(t => kind(t) && inTime(t) && !mood(t)), exact.length ? 'That was all that fits. This one is a different mood.' : 'Nothing in that mood fits, so here is a different one.'],
    [goal ? P.filter(t => kind(t) && t.minutes).sort((a, b) => gap(a) - gap(b)).slice(0, 12) : P.filter(kind), 'Nothing fits all of that, so this is our best guess.'], [P, 'Nothing fits all of that, so this is our best guess.']].filter(x => x[0].length);
  if (peek || !steps.length) return steps[0] || [[], ''];
  for (const [c, loose] of steps) for (const old of [t => shown.includes(t.id) || tonight.has(t.id), t => tonight.has(t.id)]) { const left = c.filter(t => !old(t)); if (left.length) return [left, loose]; }
  tonight.clear(); return steps[0];
}
function next(note = '') { // chooses the next title, without showing it yet
  const [c, loose] = candidates(); if (!c.length) return null;
  const s = c.map(t => [Math.exp((fitness(t) * 1.3 + era(t) * .4 + (t.key in later ? .5 : 0) - off.reduce((a, o) => a + kinship(o, t) * .3, 0)) * 1.6), t]).sort((a, b) => b[0] - a[0]).slice(0, 14); let r = Math.random() * s.reduce((a, x) => a + x[0], 0), t = s[0][1]; for (const [w, x] of s) if ((r -= w) <= 0) { t = x; break; }
  shown.push(t.id); tonight.add(t.id); store.set('affiche.shown', shown.slice(-40)); current = { id: t.id, loose: loose || note }; return t;
}
function decide(note = '') {
  store.set('affiche.asked', 1); const t = next(note); if (!t) return say('No titles to choose from. Check your filters.');
  if (!history.state?.pick) past('push', { pick: 1 }, '#decide'); const again = view === 'decide' && !!$('.pick'); drawAsk();
  if (again || LITE || matchMedia('(prefers-reduced-motion:reduce)').matches) return showPick(true);
  const reel = [...pool()].sort(() => Math.random() - .5).slice(0, 9); reel.push(t); page.scrollTop = 0; page.focus({ preventScroll: true }); page.innerHTML = `<div class="spin" aria-hidden="true"><div class="reel" style="${tint(t)}"></div></div>`; let i = 0;
  const tick = () => { const box = $('.reel'); if (!box || view !== 'decide') return; const x = reel[i++]; box.style.cssText = tint(x); box.innerHTML = cover(x, 'portrait'); setTimeout(i < reel.length ? tick : () => view === 'decide' && current && box.isConnected && showPick(true), i < reel.length ? 55 + i * 17 : 420); }; tick();
}
const startLine = t => `${t.type === 'series' ? `Episodes last about ${t.minutes} minutes. Start now and the first ends` : 'Start now and it ends'} around <b>${endsAt(t)}</b>`;
function showPick(fresh) {
  const t = by.get(current.id); if (!t) return drawDecide(true);
  const why = [t.key in later && 'It is in your Watch later', taste().n && because(t), rankLine(t), t.rt >= 80 && `${t.rt}% of critics on Rotten Tomatoes liked it`, t.rt == null && t.imdb >= 7.4 && `${t.imdb} on IMDb`, !anew(t) && justOut(t)].filter(Boolean).slice(0, 3); if (!why.length && t.tmdb?.score >= 7 && t.tmdb.votes > 100) why.push(`Viewers give it ${t.tmdb.score.toFixed(1)} out of 10 on TMDB`);
  page.innerHTML = `<section class="pick" style="${tint(t)}">${veil(t)}${cover(t, 'landscape', 'hero')}<div class="in">${current.loose ? `<p>${current.loose}</p>` : ''}${t.img?.logo ? heading(t, ' id="pk"') : `<h2 id="pk"${t.title.length > 26 ? ' class="long"' : ''}>${esc(t.title)}</h2>`}<p>${esc(facts(t))}${t.platforms.length ? `, on ${esc(t.platforms.join(' or '))}` : ''}. ${esc(t.genres.slice(0, 2).join(', '))}</p><p class="syn">${esc(t.synopsis)}</p>${endsAt(t) ? `<p class="ends">${startLine(t)}</p>` : ''}<div class="because">${why.map(w => `<span>${esc(w)}</span>`).join('')}</div><div class="acts">${watch(t)}<button class="btn two" data-pick aria-describedby="pk">Something else</button><button class="btn two" data-open="${t.id}">Trailer and details</button>${laterBtn(t)}</div><p class="quiet not"><span>Not this one?</span><button data-why="seen">Seen it</button>${t.minutes && candidates(true)[0].some(x => x.minutes && x.minutes < t.minutes - 10) ? '<button data-why="long">Too long</button>' : ''}<button data-why="mood">Not this kind</button><button data-again>Change my answers</button></p></div></section>`;
  dye($('.pick'), t); glow(t); page.scrollTop = 0; if (fresh) $('[data-pick]', page).focus({ preventScroll: true });
}

/* ---------- where to press play ---------- */
const WATCH = { 'Netflix': q => `https://www.netflix.com/search?q=${q}`, 'Prime Video': q => `https://www.primevideo.com/search?phrase=${q}` };
const watch = t => { const p = home(t), q = encodeURIComponent(t.title_fr || t.title); return `<a class="btn" href="${esc(WATCH[p] ? WATCH[p](q) : t.providers?.link || `https://www.justwatch.com/fr/recherche?q=${q}`)}" target="_blank" rel="noopener">${p ? `${WATCH[p] ? 'Watch' : 'Find it'} on ${esc(p)}` : 'Where to watch'}</a>`; };

/* ---------- details ---------- */
const still = () => LITE || matchMedia('(prefers-reduced-motion:reduce)').matches;
const coverRect = id => { const h = $$(`.tile[data-id="${id}"] .cov,.pan[data-id="${id}"] .cov,.soon[data-id="${id}"] .cov,.like [data-open="${id}"]`, scope()).find(x => x.getClientRects().length); return h?.getBoundingClientRect(); };
function grow(a) { // the picture starts where the cover was and settles into place
  const art = $('.art', sheet), b = art?.getBoundingClientRect(); if (!a?.width || !b?.width || a.bottom < 0 || a.top > innerHeight) return; const s = Math.max(a.width / b.width, a.height / b.height), o = { duration: 460, easing: 'cubic-bezier(.2,.75,.2,1)' };
  art.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${s})`, borderRadius: '8px' }, { transform: 'none', borderRadius: 0 }], o);
  for (const x of $$('.halo,.txt', sheet)) x.animate([{ opacity: 0 }, { opacity: 0, offset: x.className === 'txt' ? .35 : 0 }, { opacity: 1 }], o);
}
const trail = []; sheet.addEventListener('close', () => { trail.length = 0; });
async function openSheet(id) {
  const t = by.get(id); if (!t) return; if (sheet.open && sheet.dataset.id !== id) trail.push([sheet.dataset.id, sheet.scrollTop]); const from = still() ? null : coverRect(id); drawSheet(t); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; $('.acts .btn', sheet)?.focus({ preventScroll: true }); if (from) grow(from);
  if (live && window.Live && !t.detailed) try { await Live.details(t); t.detailed = true; if (sheet.open && sheet.dataset.id === id) { const y = sheet.scrollTop, all = () => $$('button,a', sheet), n = all().indexOf(document.activeElement); drawSheet(t); if (n >= 0) (all()[n] || all()[0]).focus({ preventScroll: true }); sheet.scrollTop = y; } } catch {}
}
function drawSheet(t) {
  const ahead = !!t.date && daysTo(t.date) > 0;
  const q = encodeURIComponent(t.title), L = t.links || {}, yt = (/^https?:/i.test(L.trailer || '') && L.trailer) || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${t.title} ${t.year || ''} ${t.type === 'series' ? 'series ' : ''}official trailer`)}`;
  const links = [['Letterboxd', t.type === 'film' && (L.letterboxd || `https://letterboxd.com/search/films/${q}/`)], ['Trakt', L.trakt || `https://trakt.tv/search?query=${q}`], ['Rotten Tomatoes', L.rt || `https://www.rottentomatoes.com/search?search=${q}`], ['IMDb', L.imdb || `https://www.imdb.com/find/?q=${q}&s=tt`], ['JustWatch', t.providers?.link || `https://www.justwatch.com/fr/recherche?q=${encodeURIComponent(t.title_fr || t.title)}`]].filter(x => /^https?:/i.test(x[1]));
  const M = taste().M, like = shelf(true).filter(x => x !== t && x.key !== t.key && !known(x)).map(x => [M.near(t, x).s + window.Picks.merit(x) * .22, x]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(x => x[1]);
  const dl = [['On', t.platforms.length > 1 && t.platforms.join(', ')], ['Ranking', t.ranks.filter(r => !/TMDB/.test(r.source)).sort((a, b) => a.pos - b.pos).slice(0, 2).map(r => `Number ${r.pos} on ${r.platform}${r.source === r.platform ? '' : ` (${r.source})`}`).join('; ')], [t.live ? 'Released' : 'Arrived', t.released && new Date(t.released + 'T12:00').toLocaleDateString(LOC, { day: 'numeric', month: 'long', year: 'numeric' })], ['Genre', t.genres.join(', ')], ['Next episode', t.next && daysTo(t.next) >= 0 && longDate(t.next)], ['In French', t.title_fr], ['Directed by', t.director], ['Created by', Array.isArray(t.creators) ? t.creators.join(', ') : t.creators], ['With', t.cast?.slice?.(0, 4).map(c => c.name || c).join(', ')]].filter(x => x[1]);
  sheet.dataset.id = t.id; sheet.style.cssText = tint(t); const lamp = t.img?.clean || ''; sheet.setAttribute('aria-label', t.title);
  sheet.innerHTML = `<div class="halo">${veil(t, lamp)}</div><button class="close" data-x>Back</button><div class="in"><div class="art">${cover(t, 'portrait', 'sheet')}</div><div class="txt">${heading(t)}<p>${esc(facts(t))}</p>${(taste().n && because(t)) || line(t) ? `<p class="why">${esc((taste().n && !liked(t) && because(t)) || line(t))}</p>` : ''}<p class="syn">${esc(t.synopsis)}</p>${ahead ? `<p class="ends">On ${esc(t.platforms.join(' and '))} <b>${longDate(t.date)}</b></p>` : `<div class="big">${scores(t)}</div>`}${!ahead && endsAt(t) ? `<p class="ends">${startLine(t)}</p>` : ''}
    <div class="acts">${ahead ? laterBtn(t).replace('btn two act', 'btn act') : watch(t)}<a class="btn two" href="${esc(yt)}" target="_blank" rel="noopener" data-yt="${esc(t.trailerKey || '')}">Watch the trailer</a>${store.get('affiche.plezy') ? `<button class="btn two" data-copy="plezy">Find in Plezy</button>${t.tmdb?.id && !ahead && !WINDOWS ? `<a class="btn two" href="plezy://play?type=${t.type === 'film' ? 'movie' : 'show'}&amp;tmdb=${+t.tmdb.id}">Play in Plezy</a>` : ''}` : ''}</div><div class="trio">${ahead ? '' : laterBtn(t)}${ahead ? '' : `<button class="btn two act" data-seen="${t.id}" aria-pressed="${isSeen(t)}"${liked(t) ? ' hidden' : ''}>${EYE}<span>Already seen</span></button>`}${ahead && !(t.year && t.year < TODAY.getFullYear() && !(t.season > 1)) ? '' : `<button class="btn two act" data-enj="${t.id}" aria-pressed="${liked(t)}">${BRAND.icon}<span>${liked(t) ? 'Enjoyed' : 'I enjoyed this'}</span></button>`}<button class="btn two act" data-no>${NO}<span>Not for me</span></button></div>
    <dl>${dl.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>${live ? '<p style="color:#bdbdbd;font-size:14px">Streaming availability by JustWatch.</p>' : ''}<div class="feet"><p>${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="display:inline-block;padding:9px 18px 9px 0">${n}</a>`).join('')}</p><p class="quiet">${store.get('affiche.plezy') ? '' : '<button data-copy>Copy title</button>'}</p></div>
    ${like.length ? `<h3 style="font-size:20px;margin-top:6px">In the same spirit</h3><div class="like">${like.map(x => `<div style="${tint(x)}">${cover(x, 'portrait', 'auto')}<button class="hit" data-open="${x.id}" aria-label="${esc(x.title)}"></button></div>`).join('')}</div>` : ''}</div></div>`;
  dye(sheet, t);
}
/* Plezy: on Windows its links do not work yet, so a small helper opens it and types the title into its search. If nothing answers, say so. */
const WINDOWS = /Windows/.test(navigator.userAgent);
const toApp = code => ANDROID && /^[\w.=-]{8,60000}$/.test(code || '') ? `intent://open?take=${code}#Intent;scheme=affiche;package=io.github.omercibcp.affiche;end` : ''; // hands a profile from the phone's browser to the Affiche app
function callPlezy(url) {
  let left = false; const gone = () => { left = true; }; addEventListener('blur', gone, { once: true }); const a = document.createElement('a'); a.href = url; a.click();
  setTimeout(() => { removeEventListener('blur', gone); if (left || document.hidden || !document.hasFocus()) return; say(WINDOWS ? 'Title copied, but Plezy did not open. It needs the small Affiche helper for Windows.' : 'Title copied. Open Plezy and paste it in the search.'); }, 1800);
}
sheet.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset;
  if ('x' in d) return trail.length ? history.back() : sheet.close(); if (d.open) return openSheet(d.open); if (d.enj) return enjoy(d.enj, null); if (d.seen) return markSeen(d.seen, null); if (d.later) return saveLater(d.later); if ('no' in d) return notForMe(sheet.dataset.id);
  if ('copy' in d) { const t = by.get(sheet.dataset.id); const plezy = d.copy === 'plezy', done = () => { say(plezy ? 'Title copied. Opening Plezy.' : 'Title copied.'); if (plezy) callPlezy(WINDOWS ? `affiche-plezy:find?q=${encodeURIComponent(t.title)}` : 'plezy://open'); }, old = () => { const i = document.createElement('textarea'); i.value = t.title; sheet.append(i); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} i.remove(); b.focus(); ok ? done() : say('Copying is blocked here.'); }; navigator.clipboard ? navigator.clipboard.writeText(t.title).then(done, old) : old(); return; } // a phone on http has no clipboard object
  if (d.yt && !HOSTED && !/AFT|Silk|SMART-TV|Tizen|Web0S/i.test(navigator.userAgent) && location.protocol.startsWith('http')) { e.preventDefault(); playTrailer(d.yt); }
});
$$('dialog').forEach(d => d.addEventListener('close', () => { if (d.contains(sayEl)) scope().append(sayEl); }));
sheet.addEventListener('close', () => { if (view === 'wall' && focus && els[focus]) $('.hit', els[focus]).focus({ preventScroll: true }); });
/* The trailer plays in the middle of a darkened page, like a small cinema. The cross, a click beside the picture, Escape or Back brings the page back. */
const film = $('#film');
function playTrailer(key) {
  const t = by.get(sheet.dataset.id); film.setAttribute('aria-label', `Trailer of ${t?.title || 'this title'}`); film.style.cssText = sheet.style.cssText;
  film.innerHTML = `<div class="screen"><button class="cross" aria-label="Close the trailer" title="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 5.500l13 13M18.500 5.500l-13 13"/></svg></button><iframe class="player" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?autoplay=1&rel=0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen title="Trailer"></iframe></div>`;
  film.showModal(); $('.cross', film).focus({ preventScroll: true });
}
film.addEventListener('click', e => { if (e.target === film || e.target.closest('.cross')) film.close(); });
film.addEventListener('close', () => { film.innerHTML = ''; }); // the sound stops with it

/* Back closes what is open, then leaves the posters, then returns to the page before. */
let undo = 0;
function past(how, state, url) { try { history[how + 'State'](state, '', url); } catch {} }
$$('dialog').forEach(d => {
  const show = d.showModal.bind(d); d.showModal = () => { show(); past('push', { dialog: d.id }); };
  d.addEventListener('close', () => { if (d.dataset.pop) delete d.dataset.pop; else if (history.state?.dialog) { undo++; history.back(); } });
});
addEventListener('popstate', () => { if (undo) { undo--; return; } const d = scope();
  if (d === sheet && trail.length) { const [id, y] = trail.pop(); past('push', { dialog: 'sheet' }); drawSheet(by.get(id)); sheet.scrollTop = y; return; }
  if (d === who && !['pick', 'take'].includes(who.dataset.at) && !$('.going', who)) { draft = null; past('push', { dialog: 'who' }); return openWho('pick'); }
  if (d === document.body && grid && !history.state?.grid) return closeAll();
  if (d === document.body && view === 'decide' && current && !history.state?.pick) return drawDecide(true); if (d !== document.body) { d.dataset.pop = 1; d.close(); } else if (view === 'wall' ? document.activeElement?.closest?.('.tile') : location.hash === '#' + view && page.contains(document.activeElement)) { page.scrollTop = 0; $('nav [aria-current]').focus({ preventScroll: true }); } });

/* ---------- search ---------- */
const plain = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let findT = 0;
const MEANS = { funny: 'comedy', laugh: 'laugh', scary: 'horror', romantic: 'romance', kids: 'family', children: 'family', sad: 'drama', cartoon: 'animation', scifi: 'sci fi', show: 'series', movie: 'film', movies: 'film', films: 'film', shows: 'series' };
$('#bFind').onclick = () => { $('#find').innerHTML = `<button class="close" data-x>Close</button><div class="top"><label class="sr" for="q">Search titles, genres or moods</label><input id="q" type="search" placeholder="Title, person, genre or mood" autocomplete="off" spellcheck="false"></div><p class="note" role="status" id="qn"></p><div class="res" id="qr"></div>`; $('#find').showModal(); $('#q').focus(); results(''); };
const HAY = new WeakMap(); // the words of a title, made plain once
function results(q) {
  const bare = s => plain(s).replace(/['\u2019]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), said = bare(q).split(' ').filter(Boolean), more = said.filter(x => !/^(the|a|an|of|and|le|la|les|un|une)$/.test(x)), w = (more.length ? more : said).map(x => MEANS[x] || x), from = (s, x) => (' ' + s).includes(' ' + x);
  const words = t => { const a = bare([t.title, t.title_en, t.title_fr].join(' ')), b = bare([...t.genres, ...t.moods, ...t.platforms, t.year, t.type, t.director, ...[].concat(t.creators || []), ...(t.cast || []).map(c => c.name || c), ...(t.tags || [])].join(' ')), c = bare(t.synopsis); if (!live) HAY.set(t, [a, b, c]); return [a, b, c]; }, hit = t => { const [a, b, c] = HAY.get(t) || words(t); return w.reduce((s, x) => s < 0 ? s : a.startsWith(x) || a.startsWith('the ' + x) ? s + 6 : from(a, x) ? s + 4 : from(b, x) ? s + 3 : x.length > 3 && a.includes(x) ? s + 2 : x.length > 3 && from(c, x) ? s + 1 : -99, 0); };
  const r = w.length ? [...T, ...U, ...L].map(t => [hit(t), t]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || heat(a[1]) - heat(b[1])).map(x => x[1]) : mix(pool().sort((a, b) => heat(a) - heat(b))).slice(0, 18);
  const show = x => { const none = w.length && !x.length; $('#qn').textContent = none ? 'Nothing here with that name. Popular right now:' : w.length ? x.length > 40 ? `${x.length} found, here are the closest 40` : `${x.length} found` : 'Popular right now'; if (none) x = mix(pool().sort((a, b) => heat(a) - heat(b))).slice(0, 18); const box = $('#qr'), sign = x.slice(0, 40).map(t => t.id).join(); if (box.sign === sign && box.firstChild) return; box.sign = sign; box.innerHTML = x.slice(0, 40).map(t => `<div style="${tint(t)}">${cover(t, 'portrait')}<button class="hit" data-open="${t.id}" aria-label="${esc(t.title)}, ${esc(facts(t))}${t.date ? ', ' + arrives(t) : ''}"></button>${t.date ? `<span class="when">${arrives(t)}</span>` : ''}<p class="cap" aria-hidden="true"><b>${esc(t.title)}</b><span>${esc([t.type === 'film' ? 'Film' : 'Series', t.year, chip(t), home(t)].filter(Boolean).join(', '))}</span></p></div>`).join(''); };
  show(r); clearTimeout(findT);
  if (live && window.Live && q.trim().length > 1) findT = setTimeout(async () => { try { const x = (await Live.search(q)).map(fill).filter(t => !r.some(y => y.key === t.key)); x.forEach(t => by.has(t.id) || by.set(t.id, t)); if ($('#q')?.value === q) { const id = document.activeElement?.closest('#qr') && document.activeElement.dataset.open; show([...r, ...x]); if (id) $$('#qr [data-open]').find(b => b.dataset.open === id)?.focus({ preventScroll: true }); } } catch {} }, 350);
}
$('#find').addEventListener('input', e => results(e.target.value));
$('#find').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) $('#find').close(); else if (b.dataset.open) openSheet(b.dataset.open); });

/* ---------- profiles: who is watching ---------- */
const CAST = [['Wolf Mask', '#a8141a'], ['Glow Spirit', '#2f7fb8'], ['Red Egg', '#a8322c'], ['Iron Head', '#7a7470'], ['Black Cat', '#2f6f9e'], ['Game Buddy', '#4f9c88'], ['Starfish', '#d8605a'], ['Triangle', '#c99a22'], ['Flying Bison', '#a89878'], ['Pink Dog', '#c06a9c'], ['Blue Potion', '#2563c8'], ['Furball', '#9a5a34'], ['Seeing Hand', '#b0705c'], ['Dragon Tail', '#b23a2c'], ['Armour', '#5f7488'], ['Cursed Finger', '#6a3f58'], ['Book of the Dead', '#8c4a34'], ['Katana', '#8a7434'], ['Boot', '#8a5230'], ['Night Runner', '#8fb0bc'], ['Blue Crystals', '#3f9cc4'], ['Snack Box', '#7fa82c'], ['Ship in a Bottle', '#4a7a80'], ['Golden Pin', '#a07a34'], ['Office Award', '#b8862c'], ['Red Pill', '#c41e1e'], ['Blue Pill', '#1f5ec8'], ['Ghost Trap', '#a88c1c'], ['Searchlight', '#b09868'], ['Hoverboard', '#d0487c'], ['Red Eye', '#c81e10'], ['Spinning Top', '#80807c'], ['Red Balloon', '#cc2a24'], ['Paper Unicorn', '#8c929a'], ['Blue Box', '#2a558c'], ['The Ring', '#c08a24'], ['Volleyball', '#8c4038'], ['Red Motorbike', '#c83428'], ['Green Mask', '#54743c'], ['Pink Soap', '#d8788c'], ['Ruby Slippers', '#b01c2c']]; // pictures made by Omer, in faces/
const face = n => `<b class="face" aria-hidden="true" style="background-image:url(faces/${String(n).padStart(2, '0')}.webp)"></b>`, called = p => p.name || 'You', newId = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => (x % 36).toString(36)).join('');
const who = $('#who') ; let draft = null, taken = null;
const drawMe = () => { $('#bWho').innerHTML = face(me().face); $('#bWho').setAttribute('aria-label', `Profile: ${called(me())}. Change`); };
function openWho(screen = 'pick') { drawWho(screen); if (!who.open) who.showModal(); ($('[data-focus]', who) || $('button', who)).focus({ preventScroll: true }); }
function drawWho(screen) {
  who.dataset.at = screen; if (screen === 'pick') asking = null;
  const p = draft || me(); who.style.setProperty('--c', CAST[screen === 'take' ? taken.f : p.face][1]);
  const back = shut() ? '' : '<button class="close" data-w="x">Close</button>';
  who.innerHTML = `<div class="cast">${screen === 'pick' ? `${back}<h2>Who’s watching?</h2><div class="crew">${WHO.list.map(x => `<button data-w="as" data-id="${x.id}"${x.id === WHO.now ? ' aria-current="true" data-focus' : ''}>${face(x.face)}<span>${esc(called(x))}</span></button>`).join('')}${WHO.list.length < 8 ? '<button data-w="new" class="plus"><b aria-hidden="true">+</b><span>New profile</span></button>' : ''}</div><div class="acts">${shut() ? '' : `<button class="btn two" data-w="edit">Edit ${me().name ? esc(me().name) : 'my profile'}</button>`}${!ONLINE || shut() ? '' : window.Sync.on ? '<button class="btn two" data-w="device">Add a device</button>' : '<button class="btn two" data-w="send">Copy to another device</button>'}${ONLINE && !window.Sync.on ? '<button class="btn two" data-w="code">I have a code</button>' : ''}${!ONLINE && !shut() ? '<button class="btn two" data-w="send">Use it on another device</button>' : ''}</div><p class="small" id="when">${ONLINE && window.Sync.on ? savedAt() : 'Every profile keeps its own favourites, Watch later, seen titles and platforms. It all stays in this browser.'}</p>`
    : screen === 'edit' ? `${back}<h2>${p.fresh ? 'New profile' : 'Your profile'}</h2><div class="self"><div class="now">${face(p.face)}</div><div class="side"><label for="pn">Name</label><input class="fld" id="pn" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(p.name)}" placeholder="${CAST[p.face][0]}" data-focus><button class="sw" role="switch" data-w="plezy" aria-checked="${!!p.plezy}"><i></i><span>I use Plezy<small>Adds a Plezy button to the details of every title.</small></span></button>${p.fresh || !window.Sync?.lock ? '' : `<button class="btn two" data-w="setpin">${store.get('affiche.lock') ? 'Change the PIN' : 'Add a PIN'}</button>`}</div></div>${window.LANG ? `<fieldset class="langs"><legend>Language</legend><div class="opts">${window.LANG.all.map(([c, n]) => `<button data-w="lang" data-l="${c}" lang="${c}" aria-pressed="${c === (p.lang || 'en')}">${n}</button>`).join('')}</div></fieldset>` : ''}<fieldset class="pics"><legend>Pick your picture</legend>${CAST.map(([n], k) => `<button data-w="face" data-f="${k}" aria-pressed="${k === p.face}" aria-label="${n}">${face(k)}<span>${n}</span></button>`).join('')}</fieldset><div class="acts"><button class="btn" data-w="save">${p.fresh ? 'Create profile' : 'Save'}</button>${!p.fresh && WHO.list.length > 1 ? `<button class="btn two" data-w="${p.sure ? 'gone' : 'drop'}">${p.sure ? window.Sync?.on ? 'Yes, delete it on every device' : 'Yes, delete it with all its lists' : 'Delete this profile'}</button>` : ''}</div>`
    : SCREENS[screen] ? SCREENS[screen](back)
    : screen === 'send' ? `${back}<h2>${me().name ? `Take ${esc(me().name)} along` : 'Take your profile along'}</h2><p class="small">Scan this with the other device, or open the link there. It gets a copy of your profile: name, picture and lists. Do it again later to bring over what is new.</p><div id="qr" class="qr"></div><div class="acts"><button class="btn" data-w="copy" data-focus>Copy the link</button><a class="btn two" id="toApp" hidden>Open in the Affiche app</a><button class="btn two" data-w="pick">Back</button></div><p class="small">Anyone who has this link can make a copy of your lists, so only send it to yourself.</p>`
    : `<div class="now">${face(taken.f)}</div><h2>${WHO.list.some(x => x.uid === taken.u) ? `Update ${esc(taken.n || 'this profile')}?` : `Add ${esc(taken.n || 'this profile')} here?`}</h2><p class="small">${[[taken.l, 'favourite', 'favourites'], [taken.w, 'title to watch later', 'titles to watch later'], [taken.s, 'title already seen', 'titles already seen']].map(([o, a, b]) => { const n = Object.keys(o).length; return n ? `${n} ${n === 1 ? a : b}` : ''; }).filter(Boolean).join(', ') || 'No lists yet'}. Nothing on this device is removed.</p><div class="acts"><button class="btn" data-w="take" data-focus>${WHO.list.some(x => x.uid === taken.u) ? 'Update it' : 'Add it'}</button>${toApp(taken.code) ? `<a class="btn two" href="${esc(toApp(taken.code))}">Open in the Affiche app</a>` : ''}<button class="btn two" data-w="x">Not now</button></div>`}</div>`;
  if (screen === 'device') loadQr().then(() => { const q = window.qrcode(0, 'M'), url = `${location.origin}${location.pathname}#take=key.${window.Sync.tidy(window.Sync.code)}`, box = $('#qr'); q.addData(url); q.make(); if (box) box.innerHTML = q.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); }, () => { const box = $('#qr'); if (box) box.hidden = true; });
  if (screen === 'send') sendLink().then(async url => { who.dataset.url = url; const go = $('#toApp'), there = toApp(url.split('#take=')[1]); if (go && there) { go.href = there; go.hidden = false; } const box = $('#qr'); if (!box) return; if (url.length > 1700) { box.innerHTML = '<p>Your lists are too long for a code, so use the link.</p>'; return; } try { await loadQr(); const q = window.qrcode(0, 'L'); q.addData(url); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 3, scalable: true }); } catch { box.hidden = true; } });
}
const loadQr = () => window.qrcode ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'qr.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
const switchTo = id => { WHO.now = id; saveWho(); try { sessionStorage.setItem('affiche.here', id); } catch {} document.body.classList.add('leaving'); who.close(); setTimeout(() => location.reload(), 160); };
/* Choosing a profile: its picture comes to the middle while the wall gets ready. */
function comeIn(b, given) {
  const p = WHO.list.find(x => x.id === (given || b.dataset.id)); if (!p) return; const id = p.id, same = id === WHO.now, go = () => { if (!who.open || !$('.going', who)) return; if (same) { document.body.classList.remove('shut'); who.close(); } else switchTo(id); };
  const from = $('.face', b || who).getBoundingClientRect(); who.style.setProperty('--c', CAST[p.face][1]);
  who.innerHTML = `<div class="cast going"><div class="portrait">${face(p.face)}</div><h2>${esc(called(p))}</h2><p class="loading" role="status"><span>Loading</span><i></i></p></div>`; const box = $('.portrait', who), to = box.getBoundingClientRect(); who.scrollTop = 0;
  if (!still()) { box.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.75,.2,1)' }); }
  setTimeout(go, still() ? 250 : 650);
}
/* Lists from Trakt, Letterboxd or IMDb, read on this device. Only adds: what you already said here always wins. */
who.addEventListener('change', async e => {
  if (e.target.id !== 'lf' || !e.target.files.length) return; const files = [...e.target.files], oops = $('.oops', who), label = e.target.closest('label'); label.classList.add('busy');
  try { const [x] = await Promise.all([window.Picks.read(files), stock(), window.ATLAS_IN ? 0 : HOSTED || !INFO.auto ? 0 : script('atlas.js').then(() => { window.ATLAS_IN = 1; }, () => {})]); bringing = match(x); openWho('lists'); } catch (err) { label.classList.remove('busy'); oops.textContent = 'This file could not be read. Use it exactly as you downloaded it.'; oops.hidden = false; }
});
function match(list) {
  const P = window.Picks.plain, ids = new Map(), names = new Map(), pool = [...T, ...L, ...S, ...saved]; for (const t of pool) { const n = t.tmdb?.id && t.type + t.tmdb.id, i = /tt\d+/.exec(t.links?.imdb || '')?.[0]; if (n && !ids.has(n)) ids.set(n, t); if (i && !ids.has(i)) ids.set(i, t); for (const a of new Set([t.title, t.title_en, t.title_fr].filter(Boolean).map(a => t.type + P(a)))) names.has(a) ? names.get(a).push(t) : names.set(a, [t]); }
  const atlas = new Map(), A = typeof ATLAS === 'undefined' ? null : ATLAS; if (A) for (const [c, ty] of [['f', 'film'], ['s', 'series']]) for (const x of A[c].split(' ')) { const [n, y, i] = x.split('~'); const k = ty + n.replace(/-/g, ''); (atlas.get(k) || atlas.set(k, []).get(k)).push([+y, parseInt(i, 36)]); }
  const near = (l, y, f) => l && (y ? l.map(x => [Math.abs(f(x) - y), x]).filter(x => x[0] < 2).sort((a, b) => a[0] - b[0])[0]?.[1] : l[0]), got = { love: new Map(), want: new Map(), seen: new Map() }, ext = {};
  for (const x of list) {
    const t = (x.tmdb && ids.get(x.type + x.tmdb)) || (x.imdb && ids.get(x.imdb)) || near(names.get(x.type + P(x.title)), x.year, t => t.year || 0) || (x.other && near(names.get(x.type + P(x.other)), x.year, t => t.year || 0));
    if (t) { if (!got.love.has(t) && !got.want.has(t)) got[x.kind].set(t, x.at); continue; } const n = x.tmdb || near(atlas.get(x.type + P(x.title)), x.year, a => a[0])?.[1]; if (n && x.kind !== 'seen') ext[x.type[0] + n] = x.kind === 'love' ? 1 : .5;
  }
  const open = (m, skip) => [...m].filter(([t]) => !skip(t)), love = open(got.love, t => liked(t)), want = open(got.want, t => liked(t) || isSeen(t) || t.key in later), seenNow = open(got.seen, t => liked(t) || isSeen(t));
  return { love, want, seen: seenNow, ext, sum: { found: list.length, love: love.length, want: want.length, seen: seenNow.length, far: Object.keys(ext).length, news: love.length + want.length + seenNow.length + Object.keys(ext).filter(k => !(k in store.get('affiche.ext', {}))).length } };
}
function addLists() {
  const b = bringing; if (!b) return; const now = Date.now(), when = a => a > 1e11 && a < now ? a : now - 1e6, put = (t, copy) => { delete nope[t.key]; if (copy && !kept[t.key]) { const s = store.set; store.set = () => {}; try { copyOf(t); } finally { store.set = s; } } if (cloud) waiting[t.key] = stateOf(t); };
  for (const [t, a] of b.love) { likes[t.key] = when(a); delete later[t.key]; put(t, true); } for (const [t, a] of b.want) { later[t.key] = when(a); put(t, true); } for (const [t, a] of b.seen) { seen[t.key] = [when(a), t.season || 1]; delete later[t.key]; put(t, !t.lib); }
  const ext = { ...store.get('affiche.ext', {}), ...b.ext }; store.set('affiche.ext', clean(ext)); store.set('affiche.kept', kept); taste.cache = null; fiveNow.at = ''; store.set('affiche.hand', {}); keep(); flush(); bringing = null; stale = false; who.close(); current = null; setView('decide'); say('Your lists are in. These five are chosen with them.');
}
who.addEventListener('cancel', e => { if (shut()) e.preventDefault(); });
who.addEventListener('submit', e => { e.preventDefault(); onForm(e.target); });
who.addEventListener('close', () => { if (shut() && !document.body.classList.contains('leaving')) return openWho('pick'); if (LITE && document.activeElement === document.body) $('nav [aria-current]').focus({ preventScroll: true }); draft = null; asking = null; try { sessionStorage.setItem('affiche.here', WHO.now); } catch {} });
who.addEventListener('input', e => { if (e.target.id === 'pn' && draft) draft.name = e.target.value; });
who.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.id !== 'pn' || !draft.name.trim() || (!draft.fresh && draft.name === me().name)) return; e.preventDefault(); draft.fresh ? $('.pics [aria-pressed=true]', who).focus() : $('[data-w=save]', who).click(); });
who.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const w = b.dataset.w, again = f => { drawWho('edit'); $(f, who)?.focus({ preventScroll: true }); };
  if (w === 'x') return who.close(); if (w === 'pick') return openWho('pick'); if (w === 'send') return openWho('send');
  if (w === 'as') { const id = b.dataset.id; if (raw.get(slot('affiche.lock', id)) && !(id === WHO.now && !shut())) { asking = id; return openWho('pin'); } return comeIn(b); }
  if (w === 'lists0') { bringing = null; return openWho('lists'); } if (w === 'addlists') return addLists();
  if (SCREENS[w] && (['code', 'forgot'].includes(w) || !shut())) return openWho(w); if (w === 'out') return signOut(); if (w === 'copycode') return navigator.clipboard?.writeText(window.Sync.code).then(() => say('Code copied.'), () => say('Copying is blocked here.'));
  if (w === 'edit') { draft = { ...me(), plezy: store.get('affiche.plezy'), lang: store.get('affiche.lang') || 'en' }; return openWho('edit'); }
  if (w === 'new') { const used = WHO.list.map(p => p.face), left = CAST.map((_, k) => k).filter(k => !used.includes(k)); draft = { id: newId(6), uid: newId(10), name: '', face: left[Math.floor(Math.random() * left.length)] ?? 0, plezy: false, lang: store.get('affiche.lang') || 'en', fresh: true }; return openWho('edit'); }
  if (w === 'face') { draft.face = +b.dataset.f; return again(`[data-f="${b.dataset.f}"]`); }
  if (w === 'lang') { draft.lang = b.dataset.l; return again(`[data-l="${b.dataset.l}"]`); }
  if (w === 'plezy') { draft.plezy = !draft.plezy; return again('[data-w=plezy]'); }
  if (w === 'drop') { draft.sure = true; return again('[data-w=save]'); }
  if (w === 'gone') { const id = draft.id, p = draft; clearTimeout(saveT); if (ONLINE && window.Sync.on && p.uid && !b.dataset.done) { b.disabled = true; return window.Sync.write(p.uid, { gone: 1, items: {}, me: null, lock: null }).then(() => { b.disabled = false; b.dataset.done = 1; b.click(); }, e => { b.disabled = false; say(WHY[e.why] || WHY.failed); }); } MINE.forEach(k => raw.del(slot(k, id))); saveWho(l => l.filter(p => p.id !== id)); return switchTo(WHO.list[0].id); }
  if (w === 'save') { const p = { id: draft.id, uid: draft.uid, name: draft.name.trim() || (draft.fresh ? CAST[draft.face][0] : ''), face: draft.face }; if (!raw.set(slot('affiche.plezy', p.id), !!draft.plezy)) return say('This browser is not letting Affiche save anything. Private window, or storage full?'); const moved = (raw.get(slot('affiche.lang', p.id)) || 'en') !== draft.lang; raw.set(slot('affiche.lang', p.id), draft.lang || 'en'); if (draft.fresh) { saveWho(l => [...l, p]); return switchTo(p.id); } saveWho(l => l.map(x => x.id === p.id ? p : x)); drawMe(); saveSoon(); if (moved) return switchTo(p.id); who.close(); return say('Saved.'); }
  if (w === 'copy') { const url = who.dataset.url; if (!url) return; navigator.clipboard?.writeText(url).then(() => say('Link copied. Open it on the other device.'), () => say('Copying is blocked here.')); return; }
  if (w === 'take') return takeIn();
});
$('#bWho').onclick = () => openWho('pick');
for (const type of ['pointerover', 'focusin']) who.addEventListener(type, e => { const p = WHO.list.find(x => x.id === e.target.closest?.('.crew [data-id]')?.dataset.id); if (p) who.style.setProperty('--c', CAST[p.face][1]); });
let syncT = 0; addEventListener('storage', e => { // the same browser, another tab
  if (e.key === 'affiche.who') { WHO = { now: WHO.now, list: readWho().list }; return WHO.list.some(p => p.id === WHO.now) ? drawMe() : location.reload(); }
  if (!['wall.pins', 'wall.nope', 'wall.later', 'affiche.seen', 'affiche.kept'].some(k => slot(k) === e.key)) return;
  likes = store.get('wall.pins', {}); nope = store.get('wall.nope', {}); later = store.get('wall.later', {}); seen = store.get('affiche.seen', {}); kept = store.get('affiche.kept', {}); taste.cache = null; clearTimeout(syncT); syncT = setTimeout(renew, 300);
});
/* ---- a PIN for each profile, and saving in Affiche's own GitHub repository: one code per device brings every profile ---- */
const ONLINE = !HOSTED && !!window.Sync?.ready, shut = () => document.body.classList.contains('shut'); let asking = null, saveT = 0, saving = null, tries = 0;
const pinBox = (id, label, mode, focus) => `<label for="${id}">${label}</label><input class="fld pin" id="${id}" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="${mode}" required${focus ? ' data-focus' : ''}>`;
const codeBox = v => `<label for="cd">Code</label><input class="fld code" id="cd" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" required value="${esc(v || '')}" data-focus>`;
const formOf = (kind, inside, button, more = '') => `<form class="sign" data-form="${kind}" novalidate>${inside}<p class="oops" role="alert" hidden></p><div class="acts"><button class="btn">${button}</button>${more}</div></form>`, backTo = (w, t = 'Back') => `<button type="button" class="btn two" data-w="${w}">${t}</button>`;
let given = '', bringing = null;
const SCREENS = {
  pin: () => { const p = WHO.list.find(x => x.id === asking) || me(); who.style.setProperty('--c', CAST[p.face][1]); return `<div class="now">${face(p.face)}</div><h2>${esc(called(p))}</h2>${formOf('pin', pinBox('p1', 'Your PIN', 'off', true), 'Open', backTo('pick') + (ONLINE && window.Sync.on ? backTo('forgot', 'Forgot it?') : ''))}`; },
  forgot: () => `<div class="now">${face((WHO.list.find(x => x.id === asking) || me()).face)}</div><h2>Forgot the PIN?</h2><p class="small">Type your Affiche code, the one you use to add a device. It takes the PIN off this profile.</p>${formOf('forgot', codeBox(), 'Take the PIN off', backTo('pick'))}`,
  setpin: back => { const has = store.get('affiche.lock'); return `${back}<div class="now">${face(me().face)}</div><h2>${has ? 'Change the PIN' : `A PIN for ${esc(called(me()))}`}</h2>${formOf('setpin', (has ? pinBox('p0', 'PIN now', 'off', true) : '') + pinBox('p1', `${has ? 'New PIN' : 'PIN'}, 4 to 8 numbers`, 'off', !has), has ? 'Change it' : 'Add it', backTo('edit') + (has ? backTo('dropit', 'Take it off') : ''))}<p class="small">${window.Sync.on ? 'It is asked on every device. If you forget it, your Affiche code takes it off.' : 'It keeps other people out of your profile. Nobody can recover a forgotten PIN.'}</p>`; },
  dropit: back => `${back}<h2>Take the PIN off?</h2>${formOf('dropit', pinBox('p0', 'PIN now', 'off', true), 'Take it off', backTo('setpin'))}`,
  code: back => `${back}<h2>Use your code</h2><p class="small">Your code brings all your profiles to this device. You find it on a device that already has them: press your picture, then Add a device.</p>${formOf('code', codeBox(given), 'Bring my profiles', (given && toApp('key.' + window.Sync.tidy(given)) ? `<a class="btn two" href="${esc(toApp('key.' + window.Sync.tidy(given)))}">Open in the Affiche app</a>` : '') + backTo('pick'))}`,
  lists: back => bringing?.sum ? `${back}<h2>${bringing.sum.news ? 'Here is what I found' : bringing.sum.found ? 'Nothing new in this file' : 'No titles in this file'}</h2>${bringing.sum.news ? `<ul class="got">${[[bringing.sum.love, 'you loved', 'They shape your picks the most.'], [bringing.sum.want, 'you want to see', 'They go to Watch later, and shape your picks too.'], [bringing.sum.seen, 'you have seen', 'They are no longer suggested.']].filter(x => x[0]).map(([n, a, b]) => `<li><b>${n}</b><span>${a}<small>${b}</small></span></li>`).join('')}</ul>${bringing.sum.far ? `<p class="small">${bringing.sum.far} more are not in Affiche yet. They still help to choose.</p>` : ''}<div class="acts"><button class="btn" data-w="addlists" data-focus>Add them</button>${backTo('lists0', 'Another file')}</div><p class="small">Nothing you already marked is changed or removed.</p>` : `<p class="small">${bringing.sum.found ? 'Everything in it is already here.' : 'Use the file exactly as you downloaded it: a .zip, .csv or .json.'}</p><div class="acts">${backTo('lists0', 'Try another file')}</div>`}`
    : `${back}<h2>Bring your lists</h2><p class="small">Affiche reads what you loved, what you want to see and what you have seen. Your picks get better at once. The file stays on this device.</p><ol class="steps three"><li><b>1</b><span>Download your data. It is free.</span><div class="acts"><a class="btn two" href="https://app.trakt.tv/settings/data" target="_blank" rel="noopener">Trakt</a><a class="btn two" href="https://letterboxd.com/settings/data/" target="_blank" rel="noopener">Letterboxd</a><a class="btn two" href="https://www.imdb.com/list/watchlist" target="_blank" rel="noopener">IMDb</a></div></li><li><b>2</b><span>Choose the file here. You can take several.</span><div class="acts"><label class="btn file">Choose the file<input type="file" id="lf" accept=".zip,.csv,.json,application/zip,text/csv,application/json" multiple data-focus></label></div></li></ol><p class="oops" role="alert" hidden></p>`,
  device: back => `${back}<h2>Add a device</h2><p class="small">Scan this with the other device. Or open Affiche there, press the profile picture, then I have a code.</p><div id="qr" class="qr"></div><p class="bigcode">${esc(window.Sync.code)}</p><div class="acts"><button class="btn" data-w="copycode" data-focus>Copy the code</button>${backTo('pick')}${backTo('out', 'Stop saving on this device')}</div><p class="small">You type it once per device. Only give it to people you share Affiche with: it opens every profile.</p>`,
  setup: back => `${back}<h2>Save on all my devices</h2><ol class="steps"><li><a class="btn two" href="${window.Sync.makeKey}" target="_blank" rel="noopener">Open GitHub</a><span>Under Repository access, choose <b>Only select repositories</b>, then <b>affiche-data</b>. Press Generate token and copy it.</span></li><li>${formOf('setup', '<label for="tk">Paste it here</label><input class="fld" id="tk" type="password" autocomplete="off" spellcheck="false" required>', 'Turn it on', backTo('pick', 'Not now'))}</li></ol>`
};
const WHY = { wrong: 'That code does not work. Check it and try again.', notyet: 'Saving is not turned on yet.', already: 'Saving is already on. Use your code instead.', notkey: 'That is not a GitHub token. It starts with github_pat_', badkey: 'GitHub does not know this token. Make a new one.', wide: 'This token opens your other repositories too. Make one for affiche-data only.', noright: 'This token cannot write to affiche-data. Under Permissions, Contents must be Read and write.', slow: 'GitHub asks to slow down. Try again in a few minutes.', offline: 'No connection. Try again when you are online.', failed: 'That did not work. Try again in a moment.', out: 'The GitHub token has stopped working. Its owner has to make a new one.' };
const savedAt = () => { const a = store.get('affiche.sync', {}).ok; return a ? `Saved on all your devices. Last time ${new Date(a).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })}${Date.now() - a > DAY ? ', ' + dayText(ymd(new Date(a)), { day: 'numeric', month: 'long' }) : ''}.` : 'Your profiles are being saved for all your devices.'; };
async function setPin(pin, id = WHO.now) { const lock = pin ? await window.Sync.lock(pin) : null, p = WHO.list.find(x => x.id === id); if (ONLINE && window.Sync.on && p?.uid) await window.Sync.write(p.uid, { lock: { l: lock, m: Date.now() } }); if (lock) raw.set(slot('affiche.lock', id), lock); else raw.del(slot('affiche.lock', id)); }
async function onForm(f) {
  const kind = f.dataset.form, v = id => $('#' + id, f)?.value.trim() || '', oops = $('.oops', f), button = $('.btn', f), no = (t, id) => { oops.textContent = t; oops.hidden = false; button.disabled = false; const x = $('#' + id, f) || $('input', f); x?.focus(); if (x?.classList.contains('pin')) x.select(); };
  if (button.disabled) return; const bad = $$('.pin', f).find(x => !/^[0-9]{4,8}$/.test(x.value)); if (bad) return no('A PIN is 4 to 8 numbers.', bad.id); if ($('#cd', f) && window.Sync.tidy(v('cd')).length !== 12) return no('A code has 12 letters and numbers.', 'cd');
  oops.hidden = true; button.disabled = true;
  const right = async (id, pin) => { if (tries >= 5) await new Promise(r => setTimeout(r, Math.min(30, 2 ** (tries - 3)) * 1000)); const ok = await window.Sync.opens(raw.get(slot('affiche.lock', id)), pin); tries = ok ? 0 : tries + 1; return ok; };
  try {
    if (kind === 'pin') return await right(asking, v('p1')) ? comeIn(null, asking) : no('That is not the PIN.');
    if (kind === 'forgot') { const id = asking || WHO.now; if (!await window.Sync.same(v('cd'))) return no(WHY.wrong); await setPin(null, id); return comeIn(null, id); }
    if (kind === 'setpin' || kind === 'dropit') { if ($('#p0', f) && !await right(WHO.now, v('p0'))) return no('That is not the PIN you have now.', 'p0'); await setPin(kind === 'setpin' ? v('p1') : null); who.close(); return say(kind === 'setpin' ? 'PIN saved.' : 'PIN removed.'); }
    if (kind === 'code') { await window.Sync.join(v('cd')); given = ''; return await bring(); }
    if (kind === 'setup') { await window.Sync.setup(v('tk')); nameAll(); await saveNow(); return openWho('device'); }
  } catch (e) { if (kind === 'code' && e.why !== 'wrong' && window.Sync.on) window.Sync.leave(); no(WHY[e.why] || WHY.failed, kind === 'setpin' ? 'p1' : undefined); }
}
const unused = () => !me().name && !store.get('affiche.lock') && ![likes, later, seen, nope].some(o => Object.keys(o).length), nameAll = skip => saveWho(l => l.map(p => p.id === skip ? p : ({ ...p, name: p.name || CAST[p.face][0], uid: p.uid || newId(10) })));
/* A device that just got the code: a profile that was never used makes room, one with the same name joins its twin, and the others come along. */
async function bring() {
  const files = await window.Sync.list(), blank = Object.keys(files).length && unused() ? WHO.now : null, twins = [];
  for (const uid in files) { const d = await window.Sync.read(uid); if (d && !d.gone) twins.push([uid, window.Sync.tidy(name(d))]); }
  nameAll(blank); saveWho(l => l.map(p => { const t = p.id !== blank && !files[p.uid] && twins.find(t => t[1] && t[1] === window.Sync.tidy(p.name) && !l.some(x => x.uid === t[0])); return t ? { ...p, uid: t[0] } : p; }));
  if (blank) { WHO.now = 'none'; document.body.classList.add('shut'); } await crewIt(blank); if (!blank) await saveNow(); openWho('pick'); if (!blank) say('Your profiles are here.');
}
const about = d => { try { return JSON.parse(d.me.j); } catch { return {}; } }, name = d => String(about(d).n || '').slice(0, 24);
/* The people: whoever was added, renamed, locked or deleted on another device changes here too. */
async function crewIt(drop) {
  const known = raw.get('affiche.crew') || {}, files = await window.Sync.list(); let changed = false;
  if (WHO.list.some(p => !p.uid && p.id !== drop)) nameAll(drop);
  for (const uid in files) {
    if (known[uid] === files[uid]) continue; const d = await window.Sync.read(uid), p = WHO.list.find(x => x.uid === uid); if (!d) continue; changed = true;
    if (d.gone) { if (p) { MINE.forEach(k => raw.del(slot(k, p.id))); const here = p.id === WHO.now; saveWho(l => l.filter(x => x.id !== p.id)); if (here && !shut()) { say(`${called(p)} was deleted on another device.`); setTimeout(() => switchTo(WHO.list[0].id), 1200); known[uid] = files[uid]; raw.set('affiche.crew', known); throw Object.assign(new Error('gone'), { why: 'gone' }); } } known[uid] = files[uid]; continue; }
    const a = about(d), seenAs = { name: name(d) || CAST[clamp(0, Math.round(+a.f) || 0, CAST.length - 1)][0], face: clamp(0, Math.round(+a.f) || 0, CAST.length - 1) }; let id = p?.id;
    if (!p) { id = newId(6); const n = { id, uid, ...seenAs }; saveWho(l => [...l.filter(x => x.id !== drop), n]); raw.set(slot('affiche.asked', id), 1); raw.set(slot('affiche.plezy', id), !!a.z); if (/^(fr|es|de)$/.test(a.l)) raw.set(slot('affiche.lang', id), a.l); } else if (id !== WHO.now) saveWho(l => l.map(x => x.id === id ? { ...x, ...seenAs } : x)); // the open profile is brought up to date with its lists
    if (d.lock?.l?.print && d.lock.l.salt) raw.set(slot('affiche.lock', id), d.lock.l); else if (d.lock) raw.del(slot('affiche.lock', id)); known[uid] = files[uid];
  }
  for (const p of WHO.list) if (p.uid && !files[p.uid] && p.id !== drop) { const lock = raw.get(slot('affiche.lock', p.id)), z = raw.get(slot('affiche.plezy', p.id)); await window.Sync.write(p.uid, { me: { j: JSON.stringify({ n: p.name, f: p.face, p: p.id === WHO.now ? F.plats : raw.get(slot('affiche.filters', p.id))?.plats || [], z: z ? 1 : 0, l: raw.get(slot('affiche.lang', p.id)) || 'en' }), m: 1 }, ...(lock && { lock: { l: lock, m: Date.now() } }) }); known[p.uid] = window.Sync.version(p.uid); changed = true; }
  raw.set('affiche.crew', known); if (changed) { drawMe(); if (who.open && who.dataset.at === 'pick' && !$('.going', who)) { const at = document.activeElement?.dataset?.id; drawWho('pick'); $(`[data-id="${at}"]`, who)?.focus({ preventScroll: true }); } }
}
function signOut() { clearTimeout(saveT); window.Sync.leave(); raw.del('affiche.crew'); WHO.list.forEach(p => raw.del(slot('affiche.sync', p.id))); who.close(); say('Saved on this device only from now on.'); }
/* Every title carries the time of its last change. The newer change wins, title by title, so two devices can both be used without losing anything. */
const clean = x => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, v]) => /^[fs]\d{1,9}$/.test(k) && +v > 0).slice(0, 500).map(([k, v]) => [k, Math.min(1, +v)]));
const signOf = k => { const t = [likes[k] || '', later[k] || '', nope[k] || '', seen[k] ? seen[k].join('.') : ''].join('|'); return t === '|||' ? '' : t; }, aboutMe = () => JSON.stringify({ n: me().name, f: me().face, p: F.plats, z: store.get('affiche.plezy') ? 1 : 0, l: store.get('affiche.lang') || 'en', ...(Object.keys(store.get('affiche.ext', {})).length && { x: store.get('affiche.ext', {}) }), ...(store.get('affiche.any') != null && { a: store.get('affiche.any') ? 1 : 0 }) });
function saveSoon(wait = 4000) { if (!ONLINE || !window.Sync.on) return; clearTimeout(saveT); saveT = setTimeout(() => saveNow().catch(() => {}), wait); }
function saveNow() { return saving ||= tick().finally(() => { saving = null; }); }
async function tick(again) {
  if (!ONLINE || !window.Sync.on || WHO.now === 'none') return;
  try { await crewIt(); await syncIt(); } catch (e) { if (e.why === 'out' && !again && await window.Sync.fresh().catch(() => false)) return tick(true); if (e.why === 'out' && !tick.told) { tick.told = 1; say(WHY.out); } throw e; }
}
async function syncIt() {
  const uid = me().uid; if (!uid) return; const st = { had: {}, dirty: {}, ms: {}, ...store.get('affiche.sync', {}) }, now = Date.now();
  const mark = () => { for (const k of new Set([...Object.keys(st.had), ...[likes, later, nope, seen].flatMap(o => Object.keys(o))])) if (KEY.test(k) && signOf(k) !== (st.had[k] || '')) st.dirty[k] ||= st.on ? now : Math.max(likes[k] || 0, later[k] || 0, nope[k] || 0, seen[k]?.[0] || 0) || now; else delete st.dirty[k]; if (aboutMe() !== st.me) st.meDirty ||= st.on ? now : 1; };
  mark(); store.set('affiche.sync', st); // what is still to be saved survives closing the page
  try {
    const at = window.Sync.version(uid); let news = 0;
    if (at && at !== st.at) {
      const all = await window.Sync.read(uid) || {}, today = new Set([...DATA, ...COMINGS, ...STARTERS].map(t => t.key || slug(t.title))); mark(); // you may have pressed something meanwhile
      for (const [k, o] of Object.entries(all.items || {})) {
        if (!KEY.test(k) || !o || (st.dirty[k] && st.dirty[k] > (+o.m || 0)) || st.ms[k] > (+o.m || 0)) continue; st.ms[k] = +o.m || 0; const before = signOf(k), num = v => Number.isFinite(+v) && +v > 0 ? +v : 0, [a, b] = String(o.s || '').split('.');
        for (const [m, v] of [[likes, o.p], [later, o.w], [nope, o.x]]) if (num(v)) m[k] = num(v); else delete m[k]; if (num(a)) seen[k] = [num(a), clamp(1, num(b) || 1, 99)]; else delete seen[k];
        st.had[k] = signOf(k); delete st.dirty[k]; if (!st.had[k]) delete st.had[k]; if (signOf(k) !== before) news++;
        if (signOf(k) && !today.has(k) && !kept[k] && o.t) try { const t = unpacked(JSON.parse(o.t)); if (t) kept[k] = { ...t, key: k }; } catch {}
      }
      if (all.me?.j && !(st.meDirty > (+all.me.m || 0)) && !(st.mm > (+all.me.m || 0))) try { st.mm = +all.me.m || 0; const m = JSON.parse(all.me.j), p = { name: String(m.n || '').slice(0, 24) || me().name, face: clamp(0, Math.round(+m.f) || 0, CAST.length - 1) }; saveWho(l => l.map(x => x.id === WHO.now ? { ...x, ...p } : x)); const plats = words(m.p, PLATS); if (plats.join() !== F.plats.join()) { F.plats = plats; store.set('affiche.filters', F); drawFilters(); news++; } store.set('affiche.plezy', !!m.z); if ('a' in m) store.set('affiche.any', !!m.a); if (m.x) { store.set('affiche.ext', clean(m.x)); taste.cache = null; } if (/^(en|fr|es|de)$/.test(m.l) && m.l !== (store.get('affiche.lang') || 'en')) { store.set('affiche.lang', m.l); setTimeout(() => location.reload(), 1200); } st.me = aboutMe(); delete st.meDirty; drawMe(); } catch {}
      st.at = at; if (news) { if (!st.on) say('Your lists are here.'); taste.cache = null; saved = [...Object.values(kept), ...DATA].map(fill); saved.forEach(t => by.has(t.id) || by.set(t.id, t)); store.set('affiche.kept', kept); for (const [k, m] of [['wall.pins', likes], ['wall.nope', nope], ['wall.later', later], ['affiche.seen', seen]]) store.set(k, m); if (!(view === 'decide' && current)) renew(); }
    }
    const out = {}, sent = {}, find = new Map(all().map(t => [t.key, t]));
    for (const k of Object.keys(st.dirty)) { const [p, w, x] = [likes[k], later[k], nope[k]], t = find.get(k) || kept[k] || [...by.values()].find(t => t.key === k); sent[k] = signOf(k); out['items/' + k] = { m: st.dirty[k], ...(p && { p }), ...(w && { w }), ...(x && { x }), ...(seen[k] && { s: seen[k].join('.') }), ...(sent[k] && t && !(t.lib && !p && !w) && { t: JSON.stringify(packed(k, t)) }) }; }
    const mine = aboutMe(); if (st.meDirty) out.me = { j: mine, m: st.meDirty };
    if (Object.keys(out).length) { const now = await window.Sync.write(uid, out, st.at || ''); for (const k in sent) { st.ms[k] = out['items/' + k].m; if (sent[k]) st.had[k] = sent[k]; else delete st.had[k]; delete st.dirty[k]; } if (st.meDirty) { st.me = mine; st.mm = st.meDirty; delete st.meDirty; } st.at = now; const seenNow = raw.get('affiche.crew') || {}; if (now) seenNow[uid] = now; raw.set('affiche.crew', seenNow); } // empty when another device wrote at the same moment: look again next time
    st.on = 1; st.ok = Date.now(); store.set('affiche.sync', st); const w = $('#when'); if (w) w.textContent = savedAt(); mark(); if (Object.keys(st.dirty).length || st.meDirty) saveSoon();
  } catch (e) { store.set('affiche.sync', st); throw e; }
}
/* A profile travels inside a link, after the #, a part that browsers never send to a server. */
const packed = (k, t) => [t.title_en || t.title, t.type === 'film' ? 0 : 1, t.year, t.season || 0, t.platforms, t.genres, t.moods, t.tmdb?.id || 0, (t.img?.poster || '').split('/').pop(), (t.img?.backdrop || '').split('/').pop(), k];
const words = (a, ok) => (Array.isArray(a) ? a : []).map(String).filter(x => ok ? ok.includes(x) : x.length < 40).slice(0, 14), pic = (f, w) => /^[\w-]{8,60}\.(jpg|png)$/.test(f) ? `https://image.tmdb.org/t/p/${w}/${f}` : null;
const unpacked = a => { const title = String(a[0] || '').slice(0, 120), poster = pic(a[8], 'w342'), backdrop = pic(a[9], 'w780'); const key = KEY.test(a[10]) ? a[10] : slug(title); return title && poster && key ? { id: key, title, type: a[1] ? 'series' : 'film', year: +a[2] || null, season: +a[3] || null, platforms: words(a[4], PLATS), genres: words(a[5]), moods: words(a[6]), synopsis: '', img: { poster, backdrop }, tmdb: { id: +a[7] || 0, score: 0, votes: 0 }, live: true, own: key } : null; };
const day36 = ms => Math.max(0, Math.floor((+ms || 0) / DAY)).toString(36), KEY = /^[a-z0-9-]{1,120}$/;
async function squeeze(bytes, way, limit = Infinity) { const r = new Blob([bytes]).stream().pipeThrough(way).getReader(), out = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > limit) { r.cancel().catch(() => {}); throw 0; } out.push(value); } return new Uint8Array(await new Blob(out).arrayBuffer()); }
async function sendLink() {
  if (!me().uid) { const u = newId(10); saveWho(l => l.map(x => x.id === WHO.now && !x.uid ? { ...x, uid: u } : x)); } const p = me();
  const flat = (o, f) => Object.entries(o).filter(([k]) => KEY.test(k)).map(([k, v]) => k + '~' + f(v)).join(' '), today = new Set([...DATA, ...COMINGS].map(t => t.key || slug(t.title)));
  const when = k => Math.max(likes[k] || 0, later[k] || 0, seen[k]?.[0] || 0), gone = Object.entries(kept).filter(([k]) => !today.has(k) && KEY.test(k)).sort((a, b) => when(b[0]) - when(a[0])).slice(0, 200).map(([k, t]) => packed(k, t));
  const o = { v: 1, u: p.uid, n: p.name, f: p.face, l: flat(likes, day36), w: flat(later, day36), x: flat(nope, day36), s: flat(seen, v => day36(v[0]) + '.' + (v[1] || 1)), p: F.plats, z: store.get('affiche.plezy') ? 1 : 0, k: gone };
  const text = new TextEncoder().encode(JSON.stringify(o)); let tag = 'j', bytes = text; if (typeof CompressionStream === 'function') try { bytes = await squeeze(text, new CompressionStream('deflate-raw')); tag = 'z'; } catch {}
  let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return `${location.origin}${location.pathname}#take=${tag}${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
async function readLink(code) { // everything is checked: a link can come from anyone
  if (code.length > 60000) throw 0; const LIMIT = 1e6; const bin = Uint8Array.from(atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), o = JSON.parse(new TextDecoder().decode(code[0] === 'z' ? await squeeze(bin, new DecompressionStream('deflate-raw'), LIMIT) : bin));
  const when = s => clamp(1, parseInt(s, 36) || 1, 40000) * DAY, open = (s, f) => Object.fromEntries(String(s || '').split(' ').map(x => x.split('~')).filter(([k, v]) => KEY.test(k) && v).slice(0, 3000).map(([k, v]) => [k, f(v)]));
  if (o.v !== 1 || !/^[a-z0-9]{4,16}$/.test(o.u)) throw 0;
  return { u: o.u, n: String(o.n || '').slice(0, 24), f: clamp(0, Math.round(+o.f) || 0, 40), l: open(o.l, when), w: open(o.w, when), x: open(o.x, when), s: open(o.s, v => { const [d, n] = v.split('.'); return [when(d), clamp(1, +n || 1, 99)]; }), p: words(o.p, PLATS), z: !!o.z,
    k: (Array.isArray(o.k) ? o.k : []).slice(0, 200).filter(Array.isArray).map(unpacked).filter(Boolean) };
}
function takeIn() {
  const t = taken; let p = WHO.list.find(x => x.uid === t.u); const empty = WHO.list.length === 1 && !me().name && ![likes, later, seen, nope].some(o => Object.keys(o).length); if (!p && !empty && WHO.list.length > 7) return say('There are already eight profiles here. Delete one first.');
  if (!p && empty) p = me(); p = { ...p, id: p?.id || newId(6), uid: t.u, name: t.n, face: t.f }; saveWho(l => l.some(x => x.id === p.id) ? l.map(x => x.id === p.id ? p : x) : [...l, p]); // a browser nobody has used yet simply becomes yours
  const join = (k, more) => raw.set(slot(k, p.id), { ...(raw.get(slot(k, p.id)) || {}), ...more }); 
  const K = { l: 'wall.pins', w: 'wall.later', x: 'wall.nope', s: 'affiche.seen' }, N = Object.keys(K), has = Object.fromEntries(N.map(n => { const v = raw.get(slot(K[n], p.id)); return [n, v && typeof v === 'object' && !Array.isArray(v) ? v : {}]; })), day = v => Math.floor((Array.isArray(v) ? v[0] : v) / DAY);
  for (const k of new Set(N.flatMap(n => Object.keys(t[n])))) { // one title, one state: the newer mark wins, and on the same day the device you just came from
    const last = o => Math.max(0, ...N.filter(n => Object.hasOwn(o[n], k)).map(n => day(o[n][k]))); if (last(has) > last(t)) continue;
    for (const n of ['l', 'w', 'x']) if (!Object.hasOwn(t[n], k)) delete has[n][k]; else if (!has[n][k] || day(has[n][k]) !== day(t[n][k])) has[n][k] = t[n][k];
    if (Object.hasOwn(t.x, k)) delete has.s[k]; else if (Object.hasOwn(t.s, k)) has.s[k] = [t.s[k][0], Math.max(t.s[k][1], +has.s[k]?.[1] || 1)];
  }
  N.forEach(n => raw.set(slot(K[n], p.id), has[n])); join('affiche.kept', Object.fromEntries(t.k.map(x => [x.id, x])));
  if (t.p.length) { join('affiche.filters', { plats: t.p }); raw.set(slot('affiche.asked', p.id), 1); } raw.set(slot('affiche.plezy', p.id), t.z || !!raw.get(slot('affiche.plezy', p.id)));
  history.replaceState(null, '', location.pathname + '#wall'); switchTo(p.id);
}

/* ---------- about, data and the live version ---------- */
const INFO = typeof META === 'undefined' ? {} : META;
function source() { $('#src').innerHTML = `<span>${live ? 'Live from TMDB.' : `${pool().length} titles in France, ${INFO.auto ? 'updated' : 'checked'} ${esc(INFO.checked || '')}.${HOSTED ? ' Stand-in covers.' : ''}`} </span><button data-about>About</button>`; }
function drawAbout() {
  const c = store.get('affiche.live', {});
  $('#about').innerHTML = `<div class="panel" style="min-height:100%;width:min(640px,100%)"><button class="close" data-x>Close</button><h2>About Affiche</h2>
    <p>${INFO.auto && !live ? `This page refreshes itself twice a day, for France. Last time: ${esc(INFO.checked)}. ${esc(INFO.ranks)}` : live ? 'You are seeing live data and official posters.' : `Rankings, new arrivals and scores were read from ${esc(INFO.sources || 'public pages')} on ${esc(INFO.checked || '')}, for France. ${esc(INFO.ranks || '')}${HOSTED ? ' This page is not allowed to load pictures from other sites, so the covers are original stand-ins.' : ''}`}</p>
    ${INFO.auto ? '' : HOSTED ? '<p style="margin-top:14px">The version for your own computer shows official posters, plays trailers and refreshes itself. It needs a free TMDB key.</p>' : `<fieldset class="q" style="margin-top:24px"><legend>Official posters and live data</legend><label for="kT">Your TMDB key</label><input class="fld" id="kT" type="password" autocomplete="off" value="${esc(c.key || '')}"><label for="kO">OMDb key, for Rotten Tomatoes scores (optional)</label><input class="fld" id="kO" type="password" autocomplete="off" value="${esc(c.omdb || '')}"><div class="acts"><button class="btn" data-save>Save and load</button>${c.key ? '<button class="btn two" data-forget>Forget the keys</button>' : ''}</div><p id="kM" role="status" style="margin-top:10px"></p><p style="color:#bdbdbd;font-size:15px;margin-top:8px">The keys stay in this browser and are only sent to TMDB and OMDb.</p></fieldset>`}
    <p style="margin-top:22px;color:#bdbdbd;font-size:15px">This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability by JustWatch. Rotten Tomatoes scores for most films come from Wikidata.</p>${HOSTED ? '' : '<p style="margin-top:12px"><a href="https://www.themoviedb.org" target="_blank" rel="noopener"><img id="tmdbLogo" alt="TMDB" height="18" onerror="this.remove()" src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"></a></p>'}
    ${matchMedia('(hover:hover) and (min-width:901px)').matches ? `<h3 class="kh">Keys</h3><dl class="keys">${[['Arrows', 'Move around'], ['Enter', 'Open the title'], ['/', 'Search'], ['L', 'Watch later'], ['S', 'Already seen'], ['E', 'I enjoyed this'], ['+ and -', 'Size of the covers on the wall'], ['Esc', 'Back']].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}
    ${INFO.auto ? '' : `<h2 style="margin-top:44px">Logo</h2><p>White with one colour, no background. Press a round icon to see the logo change when you enjoyed something.</p><div class="opts" style="margin-top:16px" role="group" aria-label="Accent colour">${Object.entries(COLOURS).map(([n, c]) => `<button data-colour="${n}" aria-pressed="${getComputedStyle(document.documentElement).getPropertyValue('--on').trim() === c}"><i class="dot" style="background:${c}"></i>${n}</button>`).join('')}</div><ul class="marks">${BRANDS.map((b, i) => `<li><div class="wordm">${b.word}</div><div class="try"><button class="enj" data-try aria-pressed="false" aria-label="Try the icon">${b.icon}</button><span>${esc(b.idea)}</span></div><button class="btn ${b === BRAND ? '' : 'two'}" data-brand="${b.id}" style="align-self:flex-start">${b === BRAND ? 'In use' : 'Use this one'}</button></li>`).join('')}</ul>`}</div>`;
}
$('#src').onclick = e => { if (e.target.closest('[data-about]')) { drawAbout(); $('#about').showModal(); } };
$('#about').onclick = async e => {
  const b = e.target.closest('button'); if (e.target.id === 'about') return $('#about').close(); if (!b) return; const d = b.dataset;
  if ('x' in d) return $('#about').close();
  if ('try' in d) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.classList.toggle('just', on); return; }
  if (d.brand || d.colour) { useBrand(d.brand || BRAND.id, d.colour); saveLook(); const y = $('#about').scrollTop; drawAbout(); $(d.brand ? `[data-brand="${d.brand}"]` : `[data-colour="${d.colour}"]`, $('#about')).focus({ preventScroll: true }); $('#about').scrollTop = y; refresh(); return; }
  if ('forget' in d) { store.set('affiche.live', {}); Live.forget?.(); catalogue(DATA, false); taste.cache = null; refresh(); source(); return drawAbout(); }
  if ('save' in d) { const c = { key: $('#kT').value.trim(), omdb: $('#kO').value.trim() }, m = $('#kM'); if (!c.key) { m.textContent = 'Paste your TMDB key first.'; return; } m.textContent = 'Checking the key…'; b.disabled = true; try { Live.configure({ ...c, region: 'FR', language: 'en-GB' }); const r = await Live.test(); if (!r.ok) throw new Error(r.message); store.set('affiche.live', c); m.textContent = 'Key accepted. Loading today’s titles…'; await goLive(x => m.textContent = `Loading… ${x}`); $('#about').close(); say(`${T.length} titles loaded.`); } catch (err) { m.textContent = err.message || 'That did not work. Try again in a minute.'; } b.disabled = false; }
};
async function goLive(on) {
  const items = await Live.load({ onUpdate: x => { catalogue(x, true); taste.cache = null; renew(); source(); }, onProgress: p => on?.(typeof p === 'object' ? `${p.done ?? ''}${p.total ? ' of ' + p.total : ''}` : p) }); if (!items?.length) throw new Error('TMDB answered, but with no titles.');
  catalogue(items, true); taste.cache = null; refresh(); source();
  Live.logos?.().then(x => { LOGOS = x; refresh(); }).catch(() => {});
  Live.upcoming?.().then(x => { const k = t => slug(t.title) + t.type + (t.season || 1), had = new Set(COMINGS.map(k)); soon = [...COMINGS, ...x.filter(t => !had.has(k(t)))]; catalogue(T, true); if (view === 'coming') refresh(); }).catch(() => {});
  (async () => { for (const s of S) { if (s.img) continue; try { const r = (await Live.search(s.title)).find(x => x.type === s.type && Math.abs((x.year || 0) - s.year) < 2); if (r?.img) { s.img = r.img; s.tmdb = r.tmdb; } } catch { break; } } if (view === 'enjoyed') drawEnjoyed(); })();
}

/* ---------- look ---------- */
let BRAND = BRANDS[0], cheerT;
const LOOK = 'affiche-look'; // the logo and colour you chose, kept with your favourites so every device shows them
function saveLook() { store.set('affiche.brand', BRAND.id); store.set('affiche.lookSaved', 1); waiting[LOOK] = { kind: 'look', brand: BRAND.id, colour: store.get('affiche.colour') || 'Lime', at: Date.now() }; keep(); flush(); }
function cheer() { const b = $('#brand'), c = $('.cheer', b); if (!c) return; b.classList.add('yes'); c.setAttribute('aria-pressed', 'true'); c.classList.remove('just'); void c.offsetWidth; c.classList.add('just'); clearTimeout(cheerT); cheerT = setTimeout(() => b.classList.remove('yes'), 1500); } // the logo enjoys it too
const COLOURS = { Lime: '#dcff3c', Pink: '#ff3d7f', Tangerine: '#ff6a1f', Sky: '#4cc4ff' };
function useBrand(id, colour) {
  BRAND = BRANDS.find(b => b.id === id) || BRANDS[0]; const c = COLOURS[colour] || COLOURS[store.get('affiche.colour')] || COLOURS.Lime;
  if (colour) store.set('affiche.colour', colour); document.documentElement.style.setProperty('--on', c); $('#brand').innerHTML = `${BRAND.word}<span class="enj cheer" aria-hidden="true">${BRAND.icon}</span>`;
}

/* ---------- views and keys ---------- */
const VIEWS = ['wall', 'lists', 'decide', 'coming', 'enjoyed'];
function setView(v, first) {
  grid = null; view = v; openIn(null); wall.hidden = v !== 'wall'; page.hidden = v === 'wall'; page.setAttribute('aria-label', v); $('#modes').hidden = $('#zoom').hidden = v !== 'wall'; $('#hint').hidden = $('#pickMe').hidden = v !== 'wall';
  $$('nav button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (!first && location.hash.slice(1) !== v) past('push', null, '#' + v); page.scrollTop = 0; drawAsk(); refresh(); if (v === 'wall' && mode === 'shuffle' && pos[focus]) { const q = pos[focus]; if (q.cy - q.h / 2 < wall.scrollTop - 1 || q.cy + q.h / 2 > wall.scrollTop + wall.clientHeight + 1) { wall.scrollTop = q.cy - wall.clientHeight / 2; hangNear(); } }
}
const rowName = r => r && $('h2', r)?.textContent;
function hold(draw) { // a redraw must not lose the focused control, nor the place in a row
  const a = document.activeElement, inside = field.contains(a) || page.contains(a) || $('#none').contains(a), id = a?.closest?.('.tile,.pan')?.dataset.id, kind = a?.classList.contains('see') ? '.see' : a?.classList.contains('sav') ? '.sav' : a?.classList.contains('enj') ? '.enj:not(.see):not(.sav)' : '.hit', home = rowName(a?.closest?.('.row')), at = {};
  if (page.dataset.view === view) $$('.row', page).forEach(r => { const x = $('.rail', r)?.scrollLeft; if (x) at[rowName(r)] = x; });
  draw(); if (view !== 'wall') page.dataset.view = view;
  const rows = $$('.row', page); if (Object.keys(at).length) rows.forEach(r => { const x = at[rowName(r)]; if (x) $('.rail', r).scrollLeft = x; });
  if (!inside || a.isConnected || scope() !== document.body) return;
  if (view === 'wall') return (els[focus] ? $('.hit', els[focus]) : $('#none button'))?.focus({ preventScroll: true });
  const row = rows.find(r => rowName(r) === home), same = id && $$('.pan', row || page).find(x => x.dataset.id === id);
  ((same && $(kind, same)) || (row && $('.hit', row)) || $('button', page))?.focus({ preventScroll: true });
}
let stale = false;
const renew = () => { if ($$('dialog').some(d => d.open)) stale = true; else refresh(); }; // new data: now, or as soon as the open panel closes
$$('dialog').forEach(d => d.addEventListener('close', () => { if (stale && scope() === document.body) { stale = false; refresh(); } }));
function refresh() { hold(() => { openPan = null; if (view === 'wall') buildWall(true); else if (view === 'lists') drawLists(); else if (view === 'decide') drawDecide(); else if (view === 'coming') drawComing(); else drawEnjoyed(); if (grid) drawGrid(); }); }
function resetFilters() { F = { type: 'all', mood: 'any', plats: [], good: false, fresh: false }; store.set('affiche.filters', F); saveSoon(); restart(); drawFilters(); refresh(); source(); }
$('nav').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; if (b.dataset.v === 'wall' && view === 'wall') restart(); setView(b.dataset.v); };
$('#brand').onclick = () => { restart(); setView('wall'); };
const fromHash = () => { const h = location.hash.slice(1), c = /^take=key\.([A-Za-z0-9-]{12,20})$/.exec(h); if (c || h === 'setup') { try { history.replaceState(null, '', location.pathname + '#wall'); } catch {} if (ONLINE) { given = c ? window.Sync.pretty(c[1]) : ''; openWho(window.Sync.on ? h === 'setup' ? 'setup' : 'device' : c ? 'code' : 'setup'); } return 'wall'; } if (h.startsWith('take=')) { readLink(h.slice(5)).then(t => { taken = t; t.code = h.slice(5); openWho('take'); }, () => say('That profile link is not complete. Copy it again from the other device.')); try { history.replaceState(null, '', location.pathname + '#wall'); } catch {} return 'wall'; } return h === 'pins' ? 'enjoyed' : VIEWS.includes(h) ? h : 'wall'; };
addEventListener('hashchange', () => { if (fromHash() !== view) { setView(fromHash(), true); if ((document.activeElement === document.body || !document.activeElement.getClientRects().length) && scope() === document.body) $('nav [aria-current]').focus({ preventScroll: true }); } });

/* Arrow keys and TV remotes: move to the nearest control in that direction, wherever you are. */
const scope = () => (film.open ? film : sheet.open ? sheet : $$('dialog').find(d => d.open)) || document.body; // the sheet can lie on top of the search
const pointed = () => document.activeElement?.closest?.('[data-id]')?.dataset.id || (scope() !== document.body ? '' : view === 'wall' ? by.get(focus) && focus : openPan?.dataset.id);
let held = false; // a key kept down stops at the menu instead of going round
function step(dx, dy) {
  const now = document.activeElement, inWall = view === 'wall' && now?.closest?.('.tile');
  if (inWall && !now.classList.contains('enj') && (stepWall(dx, dy) || dx)) return true;
  const root = scope(), rail = now?.closest?.('.rail'), onPage = root === document.body, bar = onPage && now?.closest?.('header,footer'), day = now?.closest?.('.day');
  if (dy < 0 && bar?.tagName === 'HEADER') { if (view === 'wall' && !held) $('#modes [aria-pressed=true]').focus(); return true; } // up from the menu wraps to the bar at the bottom: in Orbit there is no other way there
  if (view === 'wall' && root === document.body && els[focus] && (now?.closest?.('.tile .enj') || (dy > 0 && now?.closest?.($('#ask').hidden ? 'header' : '#ask') && !$$('#ask button').some(x => x.getBoundingClientRect().top > now.getBoundingClientRect().bottom - 6)) || (dy < 0 && now?.closest?.('footer')))) { enter(); return true; } // the way back to the posters
  if (rail && dx && now.classList.contains('hit')) { const cell = now.closest('.ranked') || now.closest('.pan,.endc'), to = cell[dx > 0 ? 'nextElementSibling' : 'previousElementSibling']; if (to) { const h = $('.hit', to); h.focus({ preventScroll: true }); to.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: glide() }); } return true; }
  if (dx > 0 && now?.matches?.('#ask [data-have]:last-child')) { $('#ask [data-done]').focus(); return true; }
  if ($('.spin')) return true; // the reel is turning
  if (dy > 0 && root === document.body && view !== 'wall' && now?.closest?.('header')) { const first = $$('button', page).find(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length && !x.closest('.strip')); if (first) { page.scrollTop = 0; first.focus({ preventScroll: true }); (first.closest('.row') || first).scrollIntoView({ block: 'nearest', behavior: glide() }); if (!history.state?.page) past('push', { page: 1 }); return true; } }
  const a = now && now !== document.body && root.contains(now) ? now.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 }, vis = [...root.querySelectorAll('button,a[href],input')].filter(x => x !== now && !x.disabled && x.tabIndex >= 0 && x.getClientRects().length && !x.matches('.ttl') && !x.closest('[hidden]') && (root !== document.body || !x.closest('dialog')));
  const find = ok => { let b = null; for (const x of vis) { if (!ok(x)) continue; const r = x.getBoundingClientRect(); if (!r.width || (dx && a.bottom && (r.top >= a.bottom || r.bottom <= a.top))) continue; if (x.closest('.rail') && ((dy && x.classList.contains('enj')) || r.left + r.right < 0 || r.left + r.right > innerWidth * 2)) continue; const gap = dx > 0 ? r.left - a.right : dx < 0 ? a.left - r.right : dy > 0 ? r.top - a.bottom : a.top - r.bottom; if (gap < -6) continue; const side = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) + Math.abs((r.top + r.bottom - a.top - a.bottom) / 2) * .15 : Math.max(0, r.left - a.right, a.left - r.right) + Math.abs(r.left - a.left) * .15, s = Math.max(0, gap) + side * 2.4; if (!b || s < b.s) b = { s, x }; } return b; };
  const inPage = x => page.contains(x) && !(dy < 0 && day && day !== $('.day', page) && x.closest('.strip')), b = onPage && dy && page.contains(now) ? find(inPage) || find(x => !page.contains(x)) : find(() => true); // rows scrolled out of sight come before the menu
  if (dy < 0 && !onPage && root.scrollTop > 0 && (!b || b.x.classList.contains('close'))) { root.scrollTo({ top: 0, behavior: glide() }); return true; }
  if (dy < 0 && page.contains(now) && b?.x.closest('header')) { page.scrollTop = 0; $('nav [aria-current]').focus({ preventScroll: true }); return true; }
  if (dy && b && page.contains(now) && page.contains(b.x)) { const v = page.getBoundingClientRect(), t = b.x.getBoundingClientRect(), far = dy > 0 ? t.top - v.bottom : v.top - t.bottom; if (far > v.height * .4) { page.scrollBy({ top: dy * v.height * .75, behavior: glide() }); return true; } }
  if (!b) return false; b.x.focus({ preventScroll: true }); (b.x.closest('.row') || b.x).scrollIntoView({ block: b.x.closest('.row') ? 'center' : 'nearest', behavior: glide() }); return true;
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const typing = e.target.tagName === 'INPUT', m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (m) { if (typing && m[0]) return; if (view === 'wall' && scope() === document.body && !document.activeElement?.closest?.('header,footer,#ask,.tile') && focus) { e.preventDefault(); return enter(); } held = e.repeat; if (step(...m)) e.preventDefault(); return; }
  if (typing && !/^(GoBack|BrowserBack)$/.test(e.key)) return; if (film.open && !/^(GoBack|BrowserBack|Backspace)$/.test(e.key)) return;
  if (e.key === '/' && scope() === document.body) { e.preventDefault(); $('#bFind').click(); }
  else if (e.key === 'Escape' && scope() === document.body && !document.activeElement?.closest?.('header')) { e.preventDefault(); $('nav [aria-current]').focus(); }
  else if (view === 'wall' && scope() === document.body && /^[-+=0]$/.test(e.key)) { e.preventDefault(); zoom(e.key === '0' ? 0 : e.key === '-' ? -1 : 1); }
  else if (e.key === 'l' || e.key === 'L') { const id = sheet.open ? sheet.dataset.id : pointed(); if (id && !e.repeat && !by.get(id)?.starter && !liked(by.get(id))) saveLater(id); }
  else if (e.key === 's' || e.key === 'S') { const id = sheet.open ? sheet.dataset.id : pointed(); if (id && !e.repeat && !by.get(id)?.starter && !liked(by.get(id))) markSeen(id, sheet.open ? null : document.activeElement); }
  else if (e.key === 'e' || e.key === 'E') { const id = sheet.open ? sheet.dataset.id : pointed(); if (id && !e.repeat) enjoy(id, sheet.open ? null : document.activeElement); }
  else if (e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Backspace') { const d = scope(); if (d !== document.body) { e.preventDefault(); d.close(); } }
});

/* Left alone on the wall, Affiche wanders from poster to poster, like a lobby screen. Any touch stops it. */
let idleT = 0, wander = 0;
const awake = () => { clearTimeout(idleT); clearInterval(wander); wander = 0; idleT = setTimeout(() => { if (LITE || matchMedia('(prefers-reduced-motion:reduce)').matches) return; wander = setInterval(() => { if (view !== 'wall' || document.hidden || (field.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) || $$('dialog').some(d => d.open) || list.length < 4) return; const o = list.filter(t => { const q = pos[t.id]; return q && t.id !== focus && !q.hide && q.cx > 0 && q.cx < wall.clientWidth && q.cy > wall.scrollTop && q.cy < wall.scrollTop + wall.clientHeight; }); if (!o.length) return; setFocus(o[Math.floor(Math.random() * o.length)].id); }, 7000); }, 45000); };
['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(n => addEventListener(n, awake, { passive: true })); awake();

/* ---------- start ---------- */
if ([...DATA, ...COMINGS].some(t => !t.img)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = Covers.fontsHref; document.head.append(l); } // only covers drawn here need these letters
const oldLook = store.get('affiche.brand'), oldColour = store.get('affiche.colour'); if (oldLook && !store.get('affiche.lookSaved') && (oldLook !== 'front-row' || oldColour)) { useBrand(oldLook, oldColour || 'Pink'); saveLook(); } else useBrand(oldLook === 'front-row' && !oldColour && !store.get('affiche.lookSaved') ? 'seat' : oldLook);
if (INFO.auto) DATA.map(fill).forEach(t => { if ((known(t) || t.key in later) && !kept[t.key]) copyOf(t); }); // what you marked must outlive the lists
catalogue(DATA, false); drawFilters(); setMode(mode); drawMe(); { const linked = /^#(take=|setup$)/.test(location.hash), locked = !!store.get('affiche.lock'); setView(fromHash(), true); source(); let here = 1; try { here = sessionStorage.getItem('affiche.here'); } catch {} if (!here && (locked || (WHO.list.length > 1 && !linked))) { if (locked) document.body.classList.add('shut'); openWho('pick'); } if (LITE && !who.open) ($('#ask').hidden ? $('nav [aria-current]') : $('#ask [data-have]')).focus({ preventScroll: true }); }
if (ONLINE) { saveSoon(50); document.addEventListener('visibilitychange', () => document.hidden ? window.Sync.on && saveNow().catch(() => {}) : saveSoon(50)); addEventListener('online', () => saveSoon(50)); setInterval(() => { if (!document.hidden) saveSoon(0); }, 60000); }
{ const rest = () => { if (!early) return; early = false; if (view === 'wall' && mode === 'shuffle' && list.length) hangNear(true); }; Promise.all($$('.tile img', field).map(i => i.naturalWidth || new Promise(ok => { i.addEventListener('load', ok); i.addEventListener('error', ok); }))).then(rest); setTimeout(rest, 6000); ['wheel', 'pointerdown', 'keydown', 'touchstart'].forEach(n => addEventListener(n, rest, { once: true, passive: true })); }
setTimeout(() => stock().then(() => { if (!L.length) return; if (!stock.done) { stock.done = 1; fiveNow.at = ''; } if (view === 'decide' && $('.night')) fan(); else if (view === 'lists' && !grid) { const r = $('[data-row=you]'); if (r && !r.contains(document.activeElement)) r.outerHTML = youRow(); } else if (view === 'enjoyed' && !grid) drawTaste(); }), view === 'wall' ? 1500 : 60);
let lastW = 0; new ResizeObserver(() => { const w = wall.clientWidth; if (view !== 'wall' || !w) return; if ((lastW < 700) !== (w < 700) && lastW) buildWall(true); else layout(); lastW = w; }).observe(wall);
if (INFO.auto) { // left open: fetch today's titles, but never trade a working page for an error page
  let touched = Date.now(); ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(n => addEventListener(n, () => { touched = Date.now(); }, { passive: true }));
  const again = async () => { if (document.hidden || Date.now() - TODAY < 6 * 36e5 || $$('dialog').some(d => d.open)) return; try { const r = await fetch('data.js', { method: 'HEAD', cache: 'no-store' }); if (r.ok) location.reload(); } catch {} };
  document.addEventListener('visibilitychange', again); setInterval(() => { if (Date.now() - touched > 3e5) again(); }, 9e5);
}
if (!HOSTED && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const born = Date.now(), had = !!navigator.serviceWorker.controller; let used = false, late = false; ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(n => addEventListener(n, () => { used = true; }, { once: true, passive: true }));
  const newer = () => { // something newer has arrived: show it now if nobody has started, otherwise the next time you leave the page
    let again = 0; try { again = +sessionStorage.getItem('affiche.again') || 0; } catch {} if (Date.now() - again < 3e4) return; const go = () => { try { sessionStorage.setItem('affiche.again', Date.now()); } catch {} location.reload(); };
    if (!used && Date.now() - born < 9e3 && !$$('dialog').some(d => d.open)) return go(); if (late) return; late = true; let away = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 6e4 && !$$('dialog').some(d => d.open)) go(); });
  };
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'new-lists') newer(); }); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) newer(); });
  const register = () => navigator.serviceWorker.register('sw.js').catch(() => {}); if (had) register(); else { const later = () => setTimeout(register, 2500); document.readyState === 'complete' ? later() : addEventListener('load', later, { once: true }); }
}
if (!HOSTED && !INFO.auto && window.Live) { const c = store.get('affiche.live', {}); if (c.key) { Live.configure({ ...c, region: 'FR', language: 'en-GB' }); goLive().then(() => { const m = Live.status?.().message; if (m) say(m); }).catch(e => say(`${e.message || 'No connection to TMDB.'} Showing the saved selection.`)); } }

/* Hosted: what you enjoyed is kept in your own private space, so it follows you from computer to phone. */
(async () => {
  const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]); if (!db || !user || WHO.now !== 'me') return;
  const id = await user.id(); if (!id) return; const doc = k => db.doc(`data/users/${id}/${k}`);
  cloud = { set: (k, v) => doc(k).set(v), del: k => doc(k).delete() };
  db.collection('data/users/' + id).onSnapshot(s => {
    if (s.metadata?.fromCache) return; const a = {}, b = {}, c = {}, w = {}; s.docs.forEach(d => { const v = d.data(); if (v?.seen) w[d.id] = [+v.seen || 1, +v.season || 1]; if (v?.kind === 'pin') a[d.id] = +v.at || 1; else if (v?.kind === 'no') b[d.id] = +v.at || 1; else if (v?.kind === 'later') c[d.id] = +v.at || 1; });
    const look = s.docs.find(d => d.id === LOOK)?.data(); if (look && !waiting[LOOK] && (look.brand !== BRAND.id || look.colour !== store.get('affiche.colour'))) { useBrand(look.brand, look.colour); store.set('affiche.brand', BRAND.id); store.set('affiche.lookSaved', 1); renew(); if ($('#about').open) drawAbout(); }
    for (const [k, v] of Object.entries(waiting)) { if (k === LOOK) continue; delete a[k]; delete b[k]; delete c[k]; delete w[k]; if (v) { if (v.seen) w[k] = [v.seen, v.season || 1]; if (v.kind !== 'seen') (v.kind === 'no' ? b : v.kind === 'later' ? c : a)[k] = v.at ?? v; } }
    const same = (x, y) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort()); if (same(a, likes) && same(b, nope) && same(c, later) && same(w, seen)) return;
    likes = a; nope = b; later = c; seen = w; taste.cache = null; keep(); if (!(view === 'decide' && current)) renew();
  }, () => {});
  flush();
})().catch(() => {});
}
