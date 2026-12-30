// Covers: original stand-in posters for Affiche. Plain browser JavaScript, one global, no remote files.
//   Covers.art(t)            -> { svg, pal:[top,bottom,middle,dark,light], glow, font, pos, comp }
//   Covers.letter(t, shape)  -> the title set on the cover; shape is "portrait" or "landscape"
//   Covers.fonts, Covers.fontsHref
// Everything is chosen from t.id, t.genres, t.setting and t.moods, so a title always gets the same cover.
// The parent of the svg and of the lettering needs container-type:size and a position.
(function (root) {
  'use strict';

  /* ---------- small tools ---------- */
  const n1 = v => +(+v).toFixed(1);
  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return (h ^ h >>> 16) >>> 0; };
  const unit = s => hash(s) / 4294967296;
  const rng = seed => { let s = seed % 2147483646 + 1; for (let i = 0; i < 3; i++) s = s * 16807 % 2147483647; return () => (s = s * 16807 % 2147483647) / 2147483647; };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

  /* ---------- drawing ---------- */
  const C = (x, y, r, f, m = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${f}"${m}/>`;
  const R = (x, y, w, h, f, m = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${f}"${m}/>`;
  const P = (d, f, m = '') => `<path d="${d}" fill="${f}"${m}/>`;
  const S = (d, c, w, m = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${m}/>`;
  const O = (x, y, r, c, w, m = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="none" stroke="${c}" stroke-width="${n1(w)}"${m}/>`;
  const E = (x, y, a, b, f, m = '') => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}"${m}/>`;
  const T = (tr, s) => `<g transform="${tr}">${s}</g>`;
  const B = (y, h, f, m = '') => R(-250, y, 700, h, f, m);                     // a band across the whole cover
  const L = (n, s) => `<g class="l${n}">${s}</g>`;
  const op = v => ` opacity="${v}"`;
  const cap = ' stroke-linecap="round"', join = ' stroke-linejoin="round"', WHITE = '#fffaf0';
  const fig = (x, y, h, f) => { const k = h / 100, q = v => n1(v * k); return C(x, y - 91 * k, 9 * k, f) + P(`M${n1(x - 9 * k)} ${n1(y - 80 * k)}q${q(9)} ${q(-4)} ${q(18)} 0l${q(5)} ${q(46)}h${q(-4)}l${q(-1)} ${q(34)}h${q(-7)}l${q(-2)} ${q(-30)}l${q(-2)} ${q(30)}h${q(-7)}l${q(-1)} ${q(-34)}h${q(-4)}z`, f); };
  const pine = (x, y, h, f) => { const q = v => n1(v * h); return P(`M${x} ${n1(y - h)}l${q(.2)} ${q(.42)}h${q(-.07)}l${q(.15)} ${q(.46)}h${q(-.56)}l${q(.15)} ${q(-.46)}h${q(-.07)}zM${n1(x - h * .03)} ${n1(y - h * .14)}h${q(.06)}v${q(.14)}h${q(-.06)}z`, f); };

  /* ---------- palettes: f field, s second tone, k accent, d dark, l light ---------- */
  const PAL = [
    ['bone', 'L', '#e8e0d0', '#c8baa2', '#8f2b22', '#26120f', '#f7f1e6', 'Drama Period History Horror War Biopic'],
    ['blueprint', 'L', '#dfe1dc', '#a8b5ba', '#264a7d', '#12202c', '#f7f6f0', 'Documentary Sport Drama Political Biopic Family'],
    ['chalk', 'L', '#dcdecd', '#9dab90', '#2b5a41', '#14231b', '#f4f3e6', 'Family Adventure Documentary Animation Comedy'],
    ['clay', 'L', '#dcc8b4', '#bb9178', '#ad4329', '#211713', '#f6ecdf', 'Western Adventure Period Drama Romance'],
    ['fog', 'L', '#d3d6d5', '#a2a9a8', '#d23f2c', '#181b1d', '#f4f5f3', 'Thriller Crime Heist Action Sci-fi Satire Comedy'],
    ['butter', 'L', '#ead7a0', '#cda960', '#6b2a4c', '#291423', '#fbf3d9', 'Comedy Romance Family Music Animation Satire'],
    ['shell', 'L', '#e6cdc3', '#c99c91', '#7a1e32', '#2a0f16', '#fbefe9', 'Romance Comedy Period Music Drama'],
    ['mustard', 'M', '#c58f2c', '#9d6c1b', '#f6e6c0', '#1b150f', '#f9eed2', 'Comedy Heist Western Music Crime Satire'],
    ['brick', 'M', '#a23d2b', '#77291d', '#f0c79c', '#1f0c09', '#f9e7d2', 'Crime Action War Western Satire Sport Heist'],
    ['petrol', 'M', '#1f5a5f', '#154449', '#e6b97a', '#071a1d', '#f1e9d8', 'Mystery Adventure Thriller Fantasy Drama Heist'],
    ['sage', 'M', '#8c9c83', '#6b7c64', '#f1e8d2', '#182018', '#f6f2e4', 'Family Drama Period Romance Documentary'],
    ['dusk', 'M', '#7893a5', '#587387', '#f3d6af', '#101d28', '#f4f0e6', 'Drama Family Sport Romance Biopic Animation'],
    ['terracotta', 'M', '#c0674a', '#974931', '#f6ddc2', '#25100b', '#faecdb', 'Adventure Comedy Romance Western Family'],
    ['lilac', 'M', '#a59db0', '#7f768d', '#f2e5da', '#1d1826', '#f7f2ee', 'Music Fantasy Satire Romance Mystery'],
    ['oxblood', 'M', '#6b1e2a', '#4d141f', '#e9b8a0', '#19060a', '#f6e4da', 'Period History Crime Horror Romance Political'],
    ['olive', 'M', '#67683b', '#4b4c28', '#eadfb2', '#15160a', '#f3edd4', 'War History Documentary Political Adventure Biopic'],
    ['navy', 'D', '#111b2c', '#263753', '#dfa14a', '#070c16', '#f0e7d2', 'Thriller Mystery Drama Crime Biopic Political'],
    ['ink', 'D', '#151412', '#38342f', '#e6dccb', '#080706', '#f3ede1', 'Horror Drama Documentary Crime Biopic War'],
    ['ember', 'D', '#171213', '#402224', '#cc3b2d', '#090506', '#f1e7dd', 'Horror Action Thriller Crime Political'],
    ['pine', 'D', '#11241e', '#24473c', '#cdd6a4', '#07110e', '#eff1de', 'Horror Fantasy Mystery Adventure Sport'],
    ['aubergine', 'D', '#251629', '#492b4e', '#de907e', '#0f0711', '#f5e4dc', 'Music Fantasy Romance Comedy Satire'],
    ['ice', 'D', '#0e232a', '#20464f', '#a8d0d0', '#050f12', '#e8f2ef', 'Sci-fi Thriller Documentary Mystery Adventure'],
    ['espresso', 'D', '#251812', '#4c3022', '#de7934', '#0f0906', '#f6e6d4', 'Western Heist Action War Comedy Adventure'],
    ['slate', 'D', '#272c34', '#474f5b', '#e2d05c', '#0f1216', '#f2f1e5', 'Sci-fi Heist Action Sport Satire Animation'],
  ].map(([name, tone, f, s, k, d, l, tags]) => ({ name, tone, f, s, k, d, l, tags, i: tone === 'L' ? d : l, p: tone === 'L' ? l : d, w: tone === 'L' ? WHITE : l, g: mix(f, s, tone === 'D' ? .3 : .22) }));

  /* ---------- compositions ----------
     key, kind, tags, setting words, where the title sits, colours under the title (portrait), the same in landscape,
     landscape move [x, y, scale, centre x, centre y, turn], drawing, tones allowed */
  const G = 'graphic', Z = 'scene', COMPS = [];
  const side = (cy, z = .6, x = 40) => [x, 150 - cy, z, 100, cy, 0], lift = (gy, z = 1, x = 0) => [x, 156 - gy, z, 100, gy, 0];
  const add = (key, kind, tags, words, pos, on, lon, land, draw, tones = 'LMD') => COMPS.push({ key, kind, tags, words: new RegExp(`\\b(?:${words.source})s?\\b`), pos, on: on.split(''), lon: lon.split(''), land, draw, tones });

  add('key', G, 'Mystery Heist Thriller Crime', /key|lock|secret|hotel|mansion|estate/, 'bottom', 'f', 'f', side(118), ({ s, k }) => {
    const key = c => P('M100 32a37 37 0 0111 72.3V212H93l-4-4V104.3A37 37 0 01100 32zM100 51a18 18 0 100 36 18 18 0 000-36z', c, ' fill-rule="evenodd"') + R(110, 160, 24, 13, c) + R(110, 184, 34, 16, c);
    return L(1, T('translate(12 9)', key(s))) + L(3, key(k));
  });
  add('match', G, 'Thriller Drama Horror Crime Romance', /fire|flame|burn|ash|smoke/, 'bottom', 'f', 'f', side(118), ({ s, k, i, f }) =>
    L(1, C(100, 78, 66, mix(f, s, .75))) + L(2, P('M100 14C128 50 131 62 131 76A31 31 0 0169 76C69 60 88 48 100 14Z', k) + P('M100 52C114 70 115 78 115 84A15 15 0 0185 84C85 76 94 68 100 52Z', mix(k, f, .72))) + L(3, R(96, 92, 8, 122, i) + P('M100 80a8 9 0 018 9v14h-16V89a8 9 0 018-9z', mix(k, '#000000', .55))));
  add('chair', G, 'Drama Comedy Biopic Satire Mystery', /room|office|house|home|interview|empty|school|class/, 'bottom', 's', 'fs', [46, 30, .64, 100, 120, 0], ({ f, s, k, i, d }) =>
    B(178, 260, s) + L(1, P('M4 20L70 37V124L4 111Z', mix(f, k, .85)) + P('M35 28l4 1v90l-4-1zM4 64l66 14v4L4 68z', f)) + L(2, P('M80 204L128 204L196 238H132Z', d, op(.28))) + L(3, S('M86 62V206M130 146V206M86 146H132', i, 7) + P('M83 60h7l4 4v66l-4 3h-7zM83 138h52v10H83z', i)));
  add('door', G, 'Horror Mystery Thriller Sci-fi Fantasy Drama', /door|house|apartment|building|basement|corridor|asylum|motel|doors|hospital|bedroom|cell|prison/, 'top', 'f', 'f', [44, -36, .58, 100, 186, 0], ({ f, s, k, d }) =>
    B(236, 200, mix(f, d, .3)) + L(1, R(70, 104, 60, 132, k) + P('M70 236H130L210 330H-10Z', k, op(.32))) + L(2, P('M130 104L166 90V254L130 236Z', s) + C(159, 176, 3, k)) + L(3, fig(96, 240, 78, d) + P('M88 240h16l14 80H70z', d, op(.45))), 'MD');
  add('scallops', G, 'Adventure Drama Family Romance Fantasy', /sea|ocean|coast|island|boat|ship|harbou?r|beach|water/, 'top', 'f', 'f', [90, -36, .66, 100, 206, 0], ({ f, s, k, i, p }) => {
    const row = (y, o) => [[40, i], [29, s], [18, i], [8, k]].map(([r, c]) => P(rep(5, j => `M${j * 80 - 60 + o - r + 40} ${y}a${r} ${r} 0 01${r * 2} 0z`), c)).join('');
    return L(1, P('M96 146V92l32 48zM92 146V104l-22 38z', k) + P('M62 148h76l-12 16H74z', p === f ? s : mix(i, p, .2))) + L(2, row(190, 0) + row(216, 40)) + L(3, row(242, 0) + row(268, 40) + row(294, 0) + R(-60, 294, 400, 160, i));
  });
  add('racket', G, 'Sport Biopic Comedy Romance Drama', /tennis|racket|court|club/, 'bottom', 'f', 'f', side(118), ({ f, s, k, i }) =>
    L(1, C(146, 158, 26, s)) + L(2, T('rotate(28 100 110)', E(100, 76, 42, 54, mix(f, s, .5)) + `<clipPath id="~a">${E(100, 76, 40, 52, i)}</clipPath><g clip-path="url(#~a)">${S(rep(7, j => `M${70 + j * 10} 20V130`) + rep(9, j => `M60 ${24 + j * 12}H140`), i, 1.6, op(.75))}</g>` + E(100, 76, 42, 54, 'none', ` stroke="${i}" stroke-width="7"`) + S('M80 122L97 156M120 122L103 156', i, 6) + R(94, 150, 12, 62, i))) + L(3, C(139, 150, 19, k) + S('M124 139q15 9 11 29M154 161q-15-9-11-29', f, 2.4)));
  add('train', G, 'Adventure Mystery War Drama Thriller Action', /train|rail|station|metro|subway/, 'bottom', 'd', 'fs', [44, 26, .68, 100, 120, 0], ({ f, s, k, d, i, w, tone }) => {
    const body = tone === 'D' ? mix(s, k, .3) : k;
    return L(1, P('M-250 214L100 150L450 214Z', mix(f, s, .5)) + B(208, 200, d)) + L(2, P('M48 214V74Q48 28 100 28T152 74V214Z', body) + P('M60 112V80Q60 44 100 44T140 80V112Z', d) + R(98, 42, 4, 72, body) + R(48, 128, 104, 7, tone === 'D' ? k : f)) + L(3, [70, 130].map(x => C(x, 162, 14, d) + C(x, 162, 9.5, tone === 'D' ? k : w)).join('') + P('M56 190H144L156 220H44Z', d) + S('M76 300L92 222M124 300L108 222', mix(d, tone === 'L' ? f : i, .3), 3));
  });
  add('phases', G, 'Sci-fi Fantasy Horror Documentary Mystery', /moon|night|space|planet|sky|lunar/, 'bottom', 'f', 'f', [50, 46, .46, 100, 104, -90], ({ f, s, k }) =>
    L(1, S('M100 -60V330', s, 1.5)) + L(2, [26, 78, 130, 182].map(v => C(100, v, 22, mix(f, s, .8))).join('')) + L(3, P('M100 4a22 22 0 010 44a31 31 0 000-44zM100 56a22 22 0 010 44zM100 160a22 22 0 000 44z', k) + C(100, 130, 22, k)));
  add('eclipse', G, 'Sci-fi Horror Fantasy Thriller Documentary', /space|planet|moon|sun|desert|alien|cosmic|eclipse/, 'bottom', 'f', 'f', side(116, .64, 52), ({ f, g, s, k }, r) => {
    const a = r() > .5 ? 1 : -1;
    return L(1, O(100, 116, 88, s, 1.4) + O(100, 116, 104, s, .8)) + L(2, C(100, 116, 70, k)) + L(3, C(100 + 15 * a, 106, 63, mix(f, g, .4)));
  }, 'MD');
  add('steps', G, 'Drama Satire Political Biopic Thriller Comedy', /stairs?|office|city|parliament|palace|company|school|wall street/, 'bottom', 'd', 'f', [62, 60, .62, 100, 90, 0], ({ s, k, d }) => {
    const st = (dx, dy, c) => P('M-250 340V' + (252 + dy) + rep(14, j => `H${-90 + j * 32 + dx}v-24`) + 'H460V340Z', c);
    return L(1, C(56, 66, 34, k)) + L(2, st(-14, -22, s)) + L(3, st(0, 0, d) + fig(118, 108, 56, k));
  });
  add('rings', G, 'Sci-fi Thriller Mystery Horror Action', /tunnel|vault|space|bunker|time|underground|loop|underground|silo|concrete/, 'bottom', 'f', 'f', side(116, .6), ({ f, s, k, i, p }) =>
    L(1, C(100, 116, 98, s) + C(100, 116, 82, f)) + L(2, C(100, 116, 66, s) + C(100, 116, 50, f)) + L(3, C(100, 116, 34, k) + fig(100, 148, 46, contrast(k, i) > 2.5 ? i : p)));
  add('quarters', G, 'Comedy Music Animation Documentary Satire Biopic', /studio|art|design|city|school|game/, 'bottom', 'f', 'f', [54, 46, .56, 100, 104, 0], ({ s, k, i }, r) => {
    let out = '', near = ''; const c = [s, k, i], u = 50;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const q = Math.floor(r() * 4), m = r(), a = x * u, b = y * u + 4, col = c[Math.floor(r() * 3)], [px, py] = [[a, b], [a + u, b], [a + u, b + u], [a, b + u]][q], d = [[u, 0, 0, u], [0, u, -u, 0], [-u, 0, 0, -u], [0, -u, u, 0]][q];
      const sh = m < .62 ? P(`M${px} ${py}l${d[0]} ${d[1]}A${u} ${u} 0 01${px + d[2]} ${py + d[3]}z`, col) : m < .8 ? C(a + 25, b + 25, 25, col) : R(a, b, u, u, col);
      if ((x + y) % 2) near += sh; else out += sh;
    }
    return L(1, out) + L(2, near);
  });
  add('beams', G, 'Action Sport Heist Music Documentary Thriller', /race|car|speed|track|motor|chase|stadium|racetrack|circuit|formula|neon|jets?|airport|fighter/, 'bottom', 'f', 'f', [72, 28, .74, 100, 122, 0], ({ s, k, i }, r) => {
    const b = [s, i, k, s, i, s], x = b.map(() => r() * 70);
    return T('rotate(-32 100 110)', b.map((c, j) => L(j % 3 + 1, R(20 + x[j] - (j === 2 ? 60 : 0), 24 + j * 30, 330, j === 2 ? 30 : 16, c))).join(''));
  });
  add('dot', G, 'Comedy Documentary Drama Biopic Satire Music Thriller', /studio|office|minimal/, 'type', 'f', 'f', [36, -36, .8, 134, 226, 0], ({ k, s }) => L(1, C(100, 232, 74, s)) + L(3, C(142, 220, 42, k)));
  add('bar', G, 'Crime Political Documentary Drama Satire Thriller Biopic', /court|prison|newsroom|government|press/, 'type', 'f', 'f', [60, -58, 1, 100, 222, 0], ({ k, s, i }) => L(1, R(20, 196, 124, 26, s)) + L(2, R(66, 222, 434, 26, i)) + L(3, R(-300, 248, 420, 26, k)));
  add('corner', G, 'Comedy Romance Music Animation Family Heist', /summer|city|party|dance|studio/, 'type', 'f', 'f', [6, -88, .74, 200, 300, 0], ({ k, s, i }) => L(1, C(200, 300, 140, s)) + L(2, C(200, 300, 94, k)) + L(3, C(200, 300, 48, i)));
  add('split', G, 'Thriller Mystery Drama Biopic Satire Sci-fi Romance', /twins?|double|mirror|identity|two/, 'bottom', 's', 'fs', [42, 34, .62, 100, 116, 0], ({ f, s, k }) =>
    P('M-300 360V273.5L500-54V360Z', s) + L(2, `<clipPath id="~a"><path d="M-300 -60V273.5L500-54V-60Z"/></clipPath><clipPath id="~b"><path d="M-300 420V273.5L500-54V420Z"/></clipPath>` + C(100, 112, 62, k, ' clip-path="url(#~a)"') + C(100, 112, 62, f, ' clip-path="url(#~b)"')));
  add('phone', G, 'Crime Thriller Horror Comedy Mystery Drama', /phone|call|office|radio|telephone|newsroom|call centre|switchboard|studio|desks?/, 'bottom', 'f', 'f', side(118, .62), ({ s, k, i }) =>
    L(1, B(-300, 428, s)) + L(2, S('M107 -100V6' + rep(9, () => 'q-14 4 0 8') + 'V88', i, 3)) + L(3, T('rotate(8 100 132)', P('M88 74h34q8 0 8 8v20q0 6-6 6h-12q-6 28 0 56h12q6 0 6 6v20q0 8-8 8H98q-14-10-16-54q0-52 6-70z', k))));
  add('glass', G, 'Comedy Romance Satire Music Heist', /bar|party|club|wedding|hotel|restaurant|casino|paris|wine|resort/, 'bottom', 's', 'fs', side(120, .62, 46), ({ s, k, i }) =>
    L(1, B(150, 300, s)) + L(2, P('M58 62H142L100 116Z', k)) + L(3, S('M40 42H160L100 118ZM100 116V204M66 206H134', i, 6, join + cap) + S('M150 20L96 92', i, 3, cap) + C(106, 78, 11, i) + C(111, 73, 3, k)));
  add('cut', G, 'Thriller Horror Drama Action Crime Sci-fi', /war|broken|split|family|murder|fight/, 'bottom', 'f', 'f', side(114, .62, 47), ({ s, k }) =>
    `<clipPath id="~a"><path d="M-60 204L260 24V-60H-60Z"/></clipPath><clipPath id="~b"><path d="M-60 204L260 24V360H-60Z"/></clipPath>` + L(1, C(100, 114, 88, s, op(.55))) + L(2, T('translate(-13 -3)', C(100, 114, 70, k, ' clip-path="url(#~a)"'))) + L(3, T('translate(13 5)', C(100, 114, 70, k, ' clip-path="url(#~b)"'))));
  add('blade', G, 'Horror Thriller Crime Mystery Satire', /kitchen|murder|killer|island|knife|slasher|chef/, 'bottom', 'fs', 'fs', side(114, .62), ({ s, k, i, f }) =>
    L(1, R(-350, -200, 434, 900, s)) + L(3, P('M84 12Q124 50 122 142H84Z', i) + P('M84 12L96 142H84Z', mix(i, f, .3)) + R(84, 142, 38, 6, mix(i, f, .5)) + P('M88 148h26v58q0 8-8 8H96q-8 0-8-8z', k) + C(101, 166, 2.6, f) + C(101, 190, 2.6, f)));
  add('eye', G, 'Thriller Horror Sci-fi Mystery Political Documentary', /surveillance|spy|ai|technology|asylum|cult|future|lab/, 'bottom', 'f', 'f', side(112, .62), ({ s, k, d, l }) =>
    L(1, S('M-20 108Q100 -46 220 108M-20 108Q100 262 220 108', s, 12)) + L(2, P('M12 110Q100 6 188 110Q100 214 12 110Z', l) + C(100, 110, 42, k === l ? s : k)) + L(3, C(100, 110, 21, d) + C(112, 97, 7, l)));
  add('lens', G, 'Romance Drama Comedy Music Family Biopic', /couple|love|paris|wedding|two|friends|summer/, 'bottom', 'f', 'f', side(114, .64), ({ s, k, i }, r) => {
    const v = r() > .5, a = v ? [100, 82] : [72, 114], b = v ? [100, 148] : [128, 114];
    return L(1, C(...a, 54, s)) + L(2, C(...b, 54, k)) + L(3, P(v ? 'M57.3 115A54 54 0 01142.7 115A54 54 0 0157.3 115Z' : 'M100 67.8A54 54 0 01100 160.2A54 54 0 01100 67.8Z', i));
  });
  add('letter', G, 'Romance Period Mystery Drama Biopic History', /letter|post|village|mail|england|country|regency|manor|country house|meadow|georgian|victorian/, 'bottom', 'f', 'f', side(118, .62, 49), ({ s, k, d, w, tone }) =>
    L(1, T('rotate(-9 100 118) translate(8 9)', R(30, 66, 140, 102, s))) + L(3, T('rotate(-9 100 118)', R(30, 66, 140, 102, w) + P('M30 168L88 112H112L170 168Z', mix(w, s, .28)) + P('M30 66H170L108 124Q100 131 92 124Z', mix(w, s, .5)) + C(100, 122, 15, tone === 'L' ? k : mix(d, '#a32a20', .8)) + O(100, 122, 8, w, 1.5, op(.6)))));
  add('lamp', G, 'Crime Thriller Drama Political Mystery Heist', /interrogation|police|basement|office|table|poker|room|bunker|interview|study|den|courtroom|jail/, 'bottom', 'd', 'f', [48, 24, .62, 100, 140, 0], ({ s, k, d }) =>
    L(1, P('M78 62H122L176 206H24Z', k)) + L(2, S('M100 -120V40', mix(s, k, .3), 2.5) + P('M88 38h24l22 26H66z', s)) + L(3, P('M46 168h108l8 10H38z', d) + R(54, 176, 7, 34, d) + R(139, 176, 7, 34, d) + B(206, 220, d) + R(92, 160, 20, 9, d)), 'MD');
  add('crown', G, 'History Period Political Fantasy Satire Biopic', /palace|royal|castle|kingdom|court|throne|empire|queen|king|throne|princess|prince|royals|emperor/, 'bottom', 'f', 'f', side(118, .62, 49), ({ s, k, i }) => {
    const cr = (c, b) => P('M46 158L32 78L72 116L100 58L128 116L168 78L154 158Z', c) + [[32, 72], [100, 50], [168, 72]].map(([x, y]) => C(x, y, 8, c)).join('') + R(44, 166, 112, 15, b);
    return T('rotate(-10 100 118)', L(1, T('translate(9 10)', cr(s, s))) + L(3, cr(k, i)));
  });
  add('mic', G, 'Music Comedy Biopic Documentary Satire', /stage|concert|radio|club|studio|band|tour|stand-up|festival|tv|television|boulevard|talk show/, 'bottom', 'f', 'f', side(116, .62), ({ f, s, k, i }) =>
    L(1, C(100, 80, 70, s)) + L(2, S('M100 132V212M64 84V96a36 36 0 0072 0V84M76 212H124', i, 6, cap)) + L(3, R(74, 22, 52, 98, k, ' rx="26"') + S('M74 52H126M74 66H126M74 80H126', f, 4) + R(96, 22, 8, 98, k)));
  add('vinyl', G, 'Music Biopic Documentary Romance Comedy', /record|studio|band|concert|music|club|radio|jazz/, 'bottom', 'f', 'f', side(116, .64), ({ f, s, k, d, l }) =>
    L(1, R(8, 44, 144, 144, k) + P('M8 116A72 72 0 0180 44V188A72 72 0 018 116Z', s)) + L(3, C(118, 116, 70, d) + [60, 52, 44, 36].map(q => O(118, 116, q, mix(d, l, .22), .9)).join('') + C(118, 116, 25, l) + C(118, 116, 4, d)));
  add('court', G, 'Sport Documentary Biopic Drama Comedy', /court|basketball|football|pitch|stadium|gym|team|soccer|boxing|training|locker room|league/, 'bottom', 'f', 'f', [57, 38, .58, 100, 112, 0], ({ f, s, k, i }) =>
    L(1, R(-6, 14, 212, 194, s) + R(68, 14, 64, 84, f)) + L(2, S('M-6 14H206V208H-6ZM68 14V98H132V14M68 98a32 32 0 0064 0M22 14V60a78 78 0 00156 0V14M68 208a32 32 0 0164 0', i, 3.4)) + L(3, C(122, 133, 15, mix(s, '#000000', .45), op(.5)) + C(118, 128, 15, k)));
  add('pawn', G, 'Political Satire Drama Crime Thriller Biopic', /chess|politics|political|government|palace|power|parliament|company|office/, 'bottom', 's', 'fs', [46, 26, .64, 100, 124, 0], ({ s, k, d }) =>
    B(192, 240, s) + L(1, P('M112 208L190 74L178 58L196 60L198 42L212 54L226 40L228 58L246 54L236 72L140 208Z', d, op(.32))) + L(3, C(92, 74, 25, k) + P('M70 98h44v8H70zM78 106h28q2 42 20 70H58q18-28 20-70zM52 180h80q6 0 6 6v22H46v-22q0-6 6-6z', k)));
  add('facade', G, 'Drama Mystery Comedy Thriller Documentary Crime', /apartment|building|tower|block|city|flat|new york|suburb|towers?|suburb|flats|estate/, 'bottom', 'f', 'f', [54, 40, .52, 100, 110, 0], ({ s, k, d }, r) => {
    const lit = 6 + Math.floor(r() * 3) + 5 * Math.floor(r() * 2), x = 10 + lit % 5 * 38, y = 8 + Math.floor(lit / 5) * 34;
    return L(2, rep(30, j => j === lit ? '' : R(10 + j % 5 * 38, 8 + Math.floor(j / 5) * 34, 28, 24, s))) + L(3, R(x, y, 28, 24, k) + C(x + 14, y + 12, 4.5, d) + P(`M${x + 5} ${y + 24}q0-7 9-7t9 7z`, d));
  }, 'MD');
  add('maze', G, 'Mystery Thriller Sci-fi Political Adventure Animation', /maze|labyrinth|prison|puzzle|game|bureau|ministry|escape/, 'bottom', 'f', 'f', side(114, .62), ({ s, k, i }, r) =>
    L(2, [88, 72, 56, 40, 24].map((h, j) => { const g = 11, q = Math.floor(r() * 4), o = (r() - .5) * h; return T(`rotate(${q * 90} 100 114)`, S(`M${n1(100 + o + g)} ${114 - h}H${100 + h}V${114 + h}H${100 - h}V${114 - h}H${n1(100 + o - g)}`, j % 2 ? s : i, 6)); }).join('')) + L(3, C(100, 114, 9, k)));
  add('print', G, 'Crime Mystery Documentary Thriller', /police|detective|murder|crime|investigation|evidence|prison/, 'bottom', 'f', 'f', side(114, .62), ({ s, k, i }, r) =>
    L(2, rep(8, j => { const rx = 7 + j * 9, ry = 13 + j * 11.5; return S(`M${100 - rx} ${n1(134 + r() * 50)}V120A${rx} ${ry} 0 01${100 + rx} 120V${n1(134 + r() * 50)}`, j === 3 ? k : j > 5 ? s : i, 5, cap + ` stroke-dasharray="${Math.round(60 + r() * 90)} ${9 + Math.round(r() * 5)}"`); })) + L(3, S('M100 122V176', k, 5, cap)));
  add('clock', G, 'Thriller Action Heist Sci-fi Mystery', /time|hour|clock|night|bank|day|loop/, 'bottom', 'f', 'f', side(114, .62, 47), ({ f, s, k, i, tone }) => {
    const c = tone === 'M' ? s : k;
    return L(1, C(108, 122, 82, s)) + L(2, C(100, 114, 82, i) + rep(12, j => T(`rotate(${j * 30} 100 114)`, R(98, 38, 4, j % 3 ? 7 : 14, f)))) + L(3, S('M100 114L72 78', f, 9, cap) + S('M100 114L124 58', f, 5, cap) + S('M92 134L128 50', c, 2.5, cap) + C(100, 114, 7, c));
  });
  add('dominoes', G, 'Thriller Drama Satire Political Comedy Heist', /family|office|company|bank|collapse|business|politics/, 'bottom', 'd', 'f', [52, 22, .62, 100, 160, 0], ({ s, k, d, l, tone }) =>
    L(1, B(208, 200, d)) + L(2, [66, 58, 48, 37, 25, 12].map((v, j) => { const x = [8, 32, 56, 82, 108, 134][j]; return T(`rotate(${v} ${x + 13} 208)`, R(x, 92, 13, 116, mix(s, tone === 'L' ? d : l, j * .13))); }).join('')) + L(3, R(168, 92, 13, 116, k)));
  add('swallows', G, 'Romance Drama Period Family Documentary Biopic', /bird|countryside|garden|sky|spring|farm|village|field|meadow|fields?|park|bench|countryside|hills/, 'bottom', 'f', 'f', side(112, .6, 50), ({ s, k }) => {
    const b = (x, y, z, a, c) => T(`translate(${x} ${y}) rotate(${a}) scale(${z})`, P('M0-8C-16-34-52-50-92-46C-58-34-34-14-22 8C-10 20-8 44-20 78C-4 56 0 40 2 24C6 40 14 54 32 72C18 40 14 20 20 8C36-12 62-28 98-34C58-44 20-34 0-8Z', c));
    return L(1, b(158, 34, .28, 18, s) + b(32, 40, .2, -10, s)) + L(3, b(100, 118, .9, -16, k));
  });
  add('tulip', G, 'Romance Family Period Comedy Drama Animation', /garden|flower|spring|village|farm|countryside|house|gardens?|meadow|park/, 'bottom', 'f', 'f', side(118, .62), ({ f, s, k, i }) =>
    L(2, R(97, 90, 6, 126, i) + P('M100 196Q100 140 150 132Q152 186 100 196Z', s) + P('M100 214Q98 166 52 156Q52 206 100 214Z', i)) + L(3, P('M66 34L84 62L100 26L116 62L134 34V78A34 34 0 0166 78Z', k)));
  add('orbit', G, 'Sci-fi Documentary Animation Adventure', /space|planet|orbit|astronaut|galaxy|station|star|mars|alien|worlds?|planets/, 'bottom', 'f', 'f', side(114, .62, 48), ({ f, s, k, i }) =>
    T('rotate(-24 100 114)', L(1, E(100, 114, 98, 30, 'none', ` stroke="${i}" stroke-width="2"`)) + L(2, C(100, 114, 46, k) + P('M100 68a46 46 0 010 92a62 62 0 000-92z', mix(k, f, .35))) + L(3, S('M2 114a98 30 0 00196 0', i, 5) + C(38, 137, 8, i))) + L(1, C(160, 36, 9, s) + C(34, 186, 5, s)));
  add('signal', G, 'Sci-fi Documentary Thriller Political Mystery', /radio|signal|tower|remote|antenna|war|antarctic|arctic|island/, 'bottom', 'd', 'fs', [38, 0, .76, 100, 156, 0], ({ f, s, k, i, d }) =>
    L(1, [116, 92, 68, 44].map((q, j) => C(100, 88, q, mix(f, s, .25 + j * .25))).join('')) + L(3, C(100, 88, 9, k) + S('M100 92L78 214M100 92L122 214M92 136H108M86 172H114M92 136L114 172M108 136L86 172M86 172L120 208M114 172L80 208', i, 3.4) + B(208, 220, d)));
  add('sand', G, 'Thriller Drama Fantasy Adventure Sci-fi History', /time|desert|ancient|pharaoh|egypt|tomb/, 'bottom', 'f', 'f', side(114, .64), ({ s, k, i }) =>
    T('translate(0 -9)', L(1, P('M52 28H148Q148 84 108 114Q148 144 148 200H52Q52 144 92 114Q52 84 52 28Z', s)) + L(2, P('M66 66H134Q124 92 104 108V166Q132 176 138 196H62Q68 176 96 166V108Q76 92 66 66Z', k)) + L(3, R(42, 16, 116, 13, i) + R(42, 199, 116, 13, i))));
  add('sword', G, 'Fantasy History Action War Adventure Period', /castle|kingdom|medieval|samurai|battle|empire|viking|rome|knight|dragon|swords?|warriors?|viking|norse|samurai|feudal|elven/, 'bottom', 'fs', 'f', [44, 32, .56, 100, 118, 0], ({ f, s, k, i }) =>
    L(1, R(100, -300, 500, 1000, s)) + L(3, P('M100 76H111V196L100 216Z', mix(i, f, .35)) + P('M100 76H89V196L100 216Z', i) + P('M58 66Q100 78 142 66V78Q100 88 58 78Z', k) + R(95, 26, 10, 44, k) + C(100, 20, 11, k)));
  add('parasol', G, 'Comedy Romance Family Animation Music', /beach|holiday|summer|resort|rain|street|paris|coast/, 'bottom', 'f', 'f', side(114, .66), ({ f, s, k, w, i, tone }) => {
    const q = Math.PI / 4, at = (r, a) => `${n1(100 + r * Math.cos(a))} ${n1(114 + r * Math.sin(a))}`;
    return L(1, C(114, 130, 74, mix(f, '#000000', .22))) + L(3, rep(8, j => P(`M100 114L${at(80, q * j + .2)}Q${at(74, q * (j + .5) + .2)} ${at(80, q * (j + 1) + .2)}Z`, j % 2 ? w : tone === 'M' ? s : k)) + C(100, 114, 5, i));
  });
  add('cases', G, 'Comedy Adventure Family Drama Romance Heist', /travel|hotel|airport|road|trip|holiday|train|journey/, 'bottom', 's', 'fs', [52, 20, .62, 100, 130, 0], ({ f, s, k, i, d }) => {
    const c = (x, y, w, h, a, b) => R(x, y, w, h, a, ' rx="6"') + R(x + 16, y, 7, h, b) + R(x + w - 23, y, 7, h, b) + S(`M${x + w / 2 - 14} ${y}v-8h28v8`, a, 5, join);
    return B(200, 220, s) + L(1, c(30, 150, 140, 56, i, mix(i, f, .4))) + L(2, c(44, 94, 112, 48, k, mix(k, d, .3))) + L(3, c(62, 48, 80, 38, mix(s, d, .55), k));
  });
  add('ladder', G, 'Fantasy Family Animation Sci-fi Comedy Drama', /moon|dreams?|sky|child|children|imaginary|magic|roof/, 'bottom', 'f', 'f', [40, 30, .6, 100, 120, 0], ({ k, i }) =>
    L(1, [[142, 34, 1.8], [40, 60, 2.2], [160, 130, 2], [56, 148, 1.6], [26, 20, 1.5]].map(a => C(...a, k)).join('')) + L(2, P('M100 14a44 44 0 1040 62a36 36 0 01-40-62z', k)) + L(3, S('M91 92L86 212M112 92L117 212' + rep(8, j => `M${n1(90 - j * .5)} ${104 + j * 14}H${n1(113 + j * .5)}`), i, 3.4)), 'MD');
  add('dice', G, 'Heist Comedy Crime Action Drama', /casino|vegas|gambling|game|poker|bank|macau/, 'bottom', 'f', 'f', side(114, .66), ({ s, k, i, f }) => {
    const die = (x, y, a, c, dots, dc) => T(`translate(${x} ${y}) rotate(${a})`, R(-38, -38, 76, 76, c, ' rx="11"') + dots.map(([u, v]) => C(u * 19, v * 19, 7, dc)).join(''));
    return L(1, T('translate(8 9)', die(72, 78, -16, s, []) + die(130, 150, 14, s, []))) + L(2, die(72, 78, -16, i, [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], f)) + L(3, die(130, 150, 14, k, [[-1, -1], [1, 1]], f));
  });
  add('gem', G, 'Heist Crime Comedy Adventure Action', /jewel|museum|diamond|bank|robbery|heist|luxury|vault|louvre/, 'bottom', 'f', 'f', side(114, .62, 45), ({ f, k, l }) =>
    L(3, P('M52 40H148L186 88L100 200L14 88Z', k) + P('M52 40L68 88H14Z', mix(k, f, .28)) + P('M52 40H148L132 88H68Z', mix(k, l, .5)) + P('M148 40L186 88H132Z', mix(k, f, .45)) + P('M68 88H132L100 200Z', mix(k, f, .15)) + P('M132 88H186L100 200Z', mix(k, f, .55))));

  /* ---------- scenes ---------- */
  add('lighthouse', Z, 'Mystery Horror Drama Adventure Thriller', /lighthouse|coast|island|sea|storm|cliff|shore|foggy|harbour|seaside/, 'bottom', 'd', 'fs', [44, 22, .62, 100, 130, 0], ({ s, k, d, w, tone }) =>
    L(1, P('M108 62L500 -30V126Z', k, op(.85)) + P('M108 62L-300 10V96Z', k, op(.22)) + B(172, 60, s)) + L(2, P('M94 78H122L130 206H86Z', w) + P('M92.5 104H123.5L126 132H90.5ZM88.5 158H127.5L129.5 184H87Z', tone === 'L' ? k : mix(d, s, .5))) + L(3, P('M96 50h24v28H96zM92 76h32v5H92zM98 50q10-16 20 0z', d) + R(102, 55, 12, 17, k) + P('M-250 240L40 206L70 192H146L172 212L450 236V460H-250Z', d)));
  add('streetlamp', Z, 'Crime Mystery Thriller Drama Horror Romance', /street|night|city|alley|rain|town|noir/, 'bottom', 'd', 'd', lift(206, .9), ({ s, k, d }) =>
    L(1, R(-250, 20, 270, 200, s) + R(176, -20, 270, 240, s)) + L(2, P('M118 36L58 199H190Z', k, op(.3)) + B(195, 230, d) + E(122, 202, 70, 8, k)) + L(3, S('M118 202V24', d, 4) + P('M106 24h24l-5 14h-14z', d) + R(111, 30, 14, 9, k) + fig(84, 204, 66, d)), 'MD');
  add('lake', Z, 'Drama Mystery Thriller Documentary Family Horror', /lake|mountain|river|fjord|nordic|norway|canada|alps|riverside|marsh|swamp|valley|wetlands|loch/, 'top', 'f', 'fs', [58, 0, .92, 100, 170, 0], ({ f, s, k, i, d }) => {
    const m = 'M-250 170L-120 122L-40 150L52 96L96 134L132 112L196 156L260 126L450 170Z';
    return L(1, P(m, s) + `<g transform="matrix(1 0 0 -1 0 340)"${op(.45)}>${P(m, s)}</g>`) + L(2, P('M-250 170L-90 146L20 166L80 170L150 158L240 148L450 170L240 192L150 182L80 170L20 174L-90 194Z', mix(s, d, .08))) + L(3, S('M40 204H76M116 226H176M66 250H98', mix(f, i, .35), 1.5) + P('M88 186h34l-6 8H94z', k) + C(104, 176, 3.6, k) + P('M99 188q0-9 5-9t5 9z', k));
  });
  add('arches', Z, 'Period History Drama Fantasy Political Biopic', /palace|castle|church|monastery|rome|venice|hall|manor|court|cathedral|museum|corridors?|crypt|cathedral|study|abbey|temple|convent|school/, 'bottom', 'd', 'd', lift(204, .5, 20), ({ s, k, d }) => {
    const a = (w, y, h, c) => P(`M${100 - w} ${y}V${h + w}A${w} ${w} 0 01${100 + w} ${h + w}V${y}Z`, c);
    return B(-100, 600, d) + L(1, a(96, 230, -30, mix(d, s, .5)) + a(78, 224, -6, s)) + L(2, a(60, 218, 20, mix(s, k, .3)) + a(43, 212, 48, mix(s, k, .62))) + L(3, a(27, 206, 78, k) + P('M73 206H127L137 214H63Z', k, op(.3)) + fig(100, 208, 56, d));
  }, 'MD');
  add('blinds', Z, 'Crime Thriller Mystery Political Drama', /office|detective|city|night|newsroom|noir|apartment|police|newspaper|precinct|station house|study/, 'bottom', 'd', 'd', [44, 44, .56, 100, 104, 0], ({ s, k, d }) =>
    B(-100, 300, mix(d, s, .35)) + B(200, 260, d) + L(1, R(24, 16, 152, 176, k)) + L(2, C(100, 92, 23, d) + P('M54 192q0-50 36-60h20q36 10 36 60zM76 82q24-34 48 0l10 4H66z', d)) + L(3, rep(13, j => R(18, 12 + j * 14.5, 164, 5.5, d)) + R(18, 8, 164, 6, d) + R(20, 190, 160, 8, d)), 'MD');
  add('table', Z, 'Drama Comedy Romance Satire Family Period', /dinner|restaurant|kitchen|family|table|house|wedding|estate|dining|bistro|cafe|café|household/, 'bottom', 'd', 'd', lift(206, .55, 20), ({ f, k, d, w }) =>
    L(1, P('M100 70L-10 206H210Z', mix(f, k, .3)) + S('M100 -120V50', d, 2) + P('M76 70a24 24 0 0148 0z', k)) + B(206, 220, d) + L(2, C(38, 118, 11, d) + P('M24 206V148q0-16 14-16t16 16l10 14v4H48v40z', d) + C(162, 118, 11, d) + P('M176 206V148q0-16-14-16t-16 16l-10 14v4h16v40z', d)) + L(3, P('M56 156h88v6h-2l-4 20-9-8-9 8-9-8-9 8-9-8-9 8-9-8-9 8-8-20h-2z', w) + R(97, 176, 6, 30, w) + R(84, 144, 3, 12, w) + R(113, 144, 3, 12, w) + C(85.5, 142, 3.5, k) + C(114.5, 142, 3.5, k)));
  add('trunks', Z, 'Horror Mystery Fantasy Family Adventure Thriller', /forest|woods?|woodland|jungle|tree|cabin|wild|camp|trees|wilderness|oaks|woodland|misty/, 'bottom', 'd', 'd', lift(208, .9), ({ f, s, k, d }, r) =>
    L(1, rep(17, j => R(-140 + j * 28 + r() * 10, -100, 5 + r() * 5, 330, mix(f, s, .6)))) + L(2, C(104, 170, 40, k, op(.22)) + C(104, 170, 24, k, op(.35)) + rep(10, j => R(-150 + j * 48 + r() * 14 + (j === 5 ? 14 : 0), -100, 11 + r() * 5, 330, mix(s, d, .45))) + fig(96, 212, 52, d) + C(107, 188, 4.5, k)) + L(3, P('M-14 340L-4-100H12L20 340ZM176 340L180-100H198L206 340ZM-120 340L-108-100H-84L-76 340ZM280 340L284-100H310L322 340Z', d) + P('M-250 214Q100 196 450 214V460H-250Z', d)));
  add('snow', Z, 'Drama Thriller Family Mystery Horror Romance', /snow|cabin|winter|mountain|ice|arctic|antarctic|alaska|christmas|ski|snowy|snowbound|icy|frozen|wintry|soviet/, 'bottom', 'l', 'l', lift(186, .95), ({ f, s, k, d, l, tone }) => {
    const w = l, sky = tone === 'L' ? s : f;
    return B(-100, 420, sky) + L(1, P('M-250 176L-60 140L40 166L150 128L270 160L450 132V300H-250Z', mix(sky, w, .32))) + L(2, pine(34, 186, 74, d) + pine(12, 190, 54, d) + pine(172, 184, 88, d) + P('M-250 196Q40 150 200 182T450 176V460H-250Z', w)) + L(3, P('M78 178V152L103 130L128 152V178Z', d) + P('M72 154L103 126L134 154L130 158L103 134L76 158Z', w) + R(118, 128, 6, 14, d) + R(96, 156, 14, 13, mix(k, '#f4b84e', tone === 'L' ? .9 : .4)) + P('M98 178L70 226Q58 250 96 300H110Q76 248 86 224L108 178Z', mix(w, sky, .16)));
  });
  add('dune', Z, 'Adventure Sci-fi Western History War Drama', /desert|dune|sand|arabia|sahara|egypt|planet|sands|outback/, 'top', 'f', 'fs', [52, -14, 1, 100, 190, 0], ({ f, s, d }) =>
    L(1, P('M-250 176Q-60 138 60 164T450 150V460H-250Z', mix(f, s, .5))) + L(2, P('M-250 236Q-40 230 72 138Q92 196 60 236T40 460H-250Z', s) + P('M72 138Q120 178 214 194T450 214V460H40Q50 270 74 226T72 138Z', mix(s, d, .62))) + L(3, fig(33, 176, 20, d) + P('M33 176l26 7-1 2-26-7z', d, op(.5))));
  add('canyon', Z, 'Crime Action Drama Comedy Thriller Biopic', /new york|manhattan|city|skyscraper|tokyo|wall street|downtown|chicago|skyline|boulevard|streets/, 'bottom', 'd', 's', [44, 10, .7, 100, 120, 0, "s"], ({ s, k, d }) => {
    const w = (x0, x1, a, b) => S(rep(6, i => { const t = (i + 1) / 7, x = n1(x0 + (x1 - x0) * t); return `M${x} ${n1(a[0] + (b[0] - a[0]) * t)}L${x} ${n1(a[1] + (b[1] - a[1]) * t)}`; }), mix(s, k, .5), 2, ' stroke-dasharray="7 6"');
    return P('M-300-250H500V500H-300Z', k) + L(1, P('M-300-250H500L132 74H72Z', mix(s, d, .3)) + P('M-300 520V-250L72 60V152Z', s) + w(-60, 72, [-60, 260], [60, 152])) + L(2, P('M500 520V-250L132 74V146Z', mix(s, d, .5)) + w(260, 132, [-60, 270], [74, 146])) + L(3, P('M-300 520L72 152L104 132L132 146L500 520Z', d) + P('M101 90l5 12 15 9v3l-15-3-1 9 5 4v2l-9-2-9 2v-2l5-4-1-9-15 3v-3l15-9z', d));
  }, 'MD');
  add('rooftop', Z, 'Drama Crime Romance Comedy Music', /roof|new york|brooklyn|city|neighbou?rhood|town|paris|rooftops?|streets?|boston|neighbourhood/, 'bottom', 'd', 'd', lift(206, .5, 30), ({ s, k, d }) =>
    L(1, C(58, 84, 32, k) + P('M-250 180H-10V150H16V166H52V136H76V160H120V146H150V172H190V152H450V240H-250Z', s)) + L(2, P('M96 96L126 68L156 96ZM100 98H152V150H100Z', d) + S('M104 150V206M148 150V206M104 152L148 204M148 152L104 204', d, 3.5)) + L(3, P('M-250 204H40V190H66V204H450V460H-250Z', d) + S('M28 206V158M18 166H38M20 174H36', d, 2)));
  add('serpentine', Z, 'Comedy Adventure Drama Family Romance Documentary', /roads?|trip|countryside|hills|drive|highway|italy|scotland|ireland|winding|hills|motorway|truck|bus/, 'top', 'f', 'd', [16, -36, .9, 100, 200, 0], ({ s, d, w }) =>
    L(1, P('M-250 170Q-40 96 90 146T450 120V460H-250Z', s)) + L(2, P('M-250 220Q20 140 210 168T450 160V460H-250Z', mix(s, d, .5)) + P('M112 146Q150 152 128 162T106 182L114 184Q132 172 150 163T116 145Z', w)) + L(3, P('M-250 300Q60 176 450 216V460H-250Z', d) + P('M112 206Q176 216 142 238T40 300V460H130V320Q120 280 172 244T118 204.5Z', w)));
  add('curtain', Z, 'Comedy Music Biopic Drama Satire Romance', /theat(re|er)|stage|opera|broadway|show|concert|cabaret|circus|ballet|musical|showbiz|dance|ballroom|red-curtained/, 'bottom', 'd', 'd', lift(206, .9), ({ f, s, k, d, l, tone }) => {
    const c = tone === 'L' ? k : tone === 'D' ? mix(s, k, .25) : f; let a = '', b = '';
    for (let j = 0; j < 9; j++) { const x = -168 + j * 28, o = -j * 1.8; a += `M${x}-100h28L${n1(x + 28 + o)} 210H${n1(x + o)}Z`; b += `M${x + 16}-100h12L${n1(x + 28 + o)} 210H${n1(x + 14 + o)}Z`; }
    const half = P(a, c) + P(b, mix(c, d, .45));
    return B(-100, 320, d) + L(1, P('M100-60L62 212H138Z', l, op(.9))) + L(2, half + T('translate(200 0) scale(-1 1)', half)) + L(3, B(198, 230, d) + E(100, 203, 46, 6, l) + fig(100, 205, 64, d));
  });
  add('diver', Z, 'Adventure Documentary Horror Sci-fi Thriller Drama', /ocean|underwater|sea|submarine|deep|dive|reef|lake|deep-sea|reef|underwater|whale|pacific/, 'bottom', 'd', 'sd', [46, 26, .62, 100, 120, 0], ({ f, s, k, d, l }) =>
    L(1, rep(6, j => { const y = 28 + j * 36; return P(`M-250 ${y}Q-160 ${y - 12}-75 ${y}T100 ${y}T275 ${y}T450 ${y}V500H-250Z`, mix(mix(f, s, .3), d, j / 5)); })) + L(2, S('M100-80V112', l, 1.3) + O(120, 82, 3, l, 1.2) + O(125, 66, 4.5, l, 1.2) + O(118, 46, 2.5, l, 1.2)) + L(3, C(100, 122, 13, k) + C(100, 122, 7, d) + P('M85 136h30l6 26-8 2-3-10v14l2 28h-10l-2-22-2 22h-10l2-28v-14l-3 10-8-2z', k)), 'MD');
  add('limb', Z, 'Sci-fi Documentary Adventure Drama', /space|orbit|astronaut|planet|mars|galaxy|spaceship|station|moon|spacecraft|rocket|stars/, 'bottom', 's', 's', lift(184, .6, 20), ({ f, s, k, l }, r) =>
    L(1, rep(26, () => C(-60 + r() * 320, -30 + r() * 210, .5 + r() * 1.1, l, op(n1(.35 + r() * .6))))) + L(2, C(100, 698, 520, k) + C(103, 703, 520, s)) + L(3, T('rotate(18 104 104)', P('M92 74q12-18 24 0v46H92z', l) + P('M104 62q8 4 12 12v46h-12z', mix(l, f, .35)) + R(60, 92, 28, 20, k) + R(120, 92, 28, 20, k) + R(86, 100, 36, 3, l) + P('M94 120h20l6 10H88z', mix(l, f, .5)))), 'D');
  add('crag', Z, 'Fantasy History Period Horror Adventure Mystery', /castle|kingdom|medieval|fortress|scotland|dragon|tower|manor|towers|mountains|fortress|norse|mythical/, 'bottom', 'd', 'fs', [44, 30, .62, 100, 120, 0], ({ f, s, k, d }) =>
    L(1, C(140, 74, 24, k) + P('M-250 170L-60 120L30 156L170 116L300 158L450 128V300H-250Z', mix(f, s, .55))) + L(2, P('M-250 208L20 190L48 158L62 132H140L156 160L186 196L450 206V300H-250Z', s) + P('M66 134V84h5v-7h6v7h7V60h-3L93 34l12 26h-3v30h10v-8h6v8h8V72h-3l9-20 9 20h-3v62Z', d) + R(90, 66, 5, 10, k) + R(128, 80, 4, 8, k) + P('M95 134v-14a7 7 0 0114 0v14z', k)) + L(3, P('M-250 226Q-20 190 100 212T450 214V460H-250Z', d)));
  add('bridge', Z, 'Adventure Action Fantasy Family Thriller', /jungle|canyon|mountain|bridge|cliff|expedition|island|ravine|gorge|valley|jungle|waterfall|temple/, 'top', 'f', 'd', [0, -40, .8, 100, 180, 0, "d"], ({ s, k, d }) =>
    L(1, C(100, 170, 62, k) + P('M-250 340L-40 220L60 262L150 230L300 268L450 220V460H-250Z', s)) + L(2, S('M20 150Q100 196 180 150M20 168Q100 218 180 168', d, 2.2) + S(rep(11, j => { const x = 30 + j * 14, u = (x - 20) / 160; return `M${x} ${n1(150 + 92 * u * (1 - u))}V${n1(168 + 100 * u * (1 - u))}`; }), d, 1.4) + fig(104, 194, 34, d)) + L(3, P('M-250 130L10 140L34 152L26 200L42 250L30 460H-250ZM450 130L196 138L166 152L176 206L160 256L172 460H450Z', d)));
  add('pool', Z, 'Comedy Drama Romance Satire Mystery Sport', /pool|villa|resort|hollywood|california|los angeles|hotel|summer|swim|villa|mansion|florida|miami/, 'bottom', 'f', 'f', [40, 34, .62, 100, 116, 0], ({ s, k, i, w, d }) =>
    L(1, R(24, 14, 152, 188, w, ' rx="8"') + R(32, 22, 136, 172, s, ' rx="4"')) + L(2, S(rep(5, j => `M46 ${48 + j * 34}q9-8 18 0t18 0M118 ${60 + j * 30}q9-8 18 0t18 0`), w, 2.2, op(.55) + cap) + S('M142 8V48M158 8V48M142 28H158M142 40H158', i, 3, cap)) + L(3, T('translate(94 118) rotate(24)', P('M-13-32h26q7 0 7 7v50q0 7-7 7h-26q-7 0-7-7v-50q0-7 7-7z', k) + C(0, -20, 7, d) + P('M-7-11h14l8 20-4 2-6-12v14l3 28h-6l-2-22-2 22h-6l3-28V-1l-6 12-4-2z', d))));
  add('station', Z, 'Crime Drama Thriller Western Mystery Comedy', /gas|petrol|highway|motel|small town|road|texas|roadside|diner|america|highway|bar|dive bar|small-town|montana|oklahoma|savannah/, 'bottom', 'd', 'd', lift(206, .5, 20), ({ s, k, d, l }) =>
    L(1, P('M10 106H190L230 206H-30Z', k, op(.45)) + P('M-250 190L-30 176H-10V206H-250ZM450 186L230 180V206H450Z', s)) + L(2, R(70, 146, 92, 60, s) + R(80, 156, 34, 32, k) + R(124, 156, 24, 50, d)) + L(3, P('M-8 88H208V106H-8Z', l) + R(-8, 101, 216, 5, k) + R(22, 104, 7, 102, d) + R(172, 104, 7, 102, d) + R(44, 164, 18, 44, d) + R(47, 168, 12, 10, k) + B(206, 220, d) + S('M184 90V50', d, 3.5) + C(184, 52, 13, k)), 'MD');
  add('spiral', Z, 'Thriller Mystery Horror Drama Crime Period', /stairs?|hotel|apartment|tower|building|asylum|mansion|manor|spiral|corridors?|cell|hospital|psychiatric/, 'bottom', 'f', 'f', side(112, .6, 53), ({ s, k, d }) => {
    const seg = (r0, r1, n, o, a, b) => rep(n, j => { const q = Math.PI * 2 / n, u = q * j + o, v = u + q + .02, p = (r, t) => `${n1(100 + r * Math.cos(t))} ${n1(112 + r * Math.sin(t))}`; return P(`M${p(r1, u)}A${r1} ${r1} 0 01${p(r1, v)}L${p(r0, v)}L${p(r0, u)}Z`, mix(a, b, j / (n - 1))); });
    return L(1, C(100, 112, 96, d) + seg(66, 94, 22, .3, d, s)) + L(2, C(100, 112, 63, d) + seg(38, 60, 16, 1.4, d, mix(s, k, .4))) + L(3, C(100, 112, 35, d) + seg(18, 32, 11, 2.6, d, k) + C(100, 112, 15, k));
  }, 'MD');
  add('sail', Z, 'Romance Drama Adventure Documentary Family Biopic', /sea|sail|boat|coast|greek|mediterranean|harbou?r|ocean|riviera|island|seaside|marina|harbour|deck|ferry|ship/, 'bottom', 's', 'fs', [52, 10, .68, 100, 150, 0], ({ f, s, k, w, d }) =>
    L(1, C(142, 60, 22, k)) + B(158, 300, s) + L(2, S('M116 176H184M124 190H164M132 204H172', k, 2, cap + op(.7)) + B(156, 3, mix(s, f, .5))) + L(3, P('M92 158V52L38 158Z', w) + P('M97 158V70Q138 116 136 158Z', mix(w, s, .3)) + P('M30 164H146L130 184H50Z', d)));
  add('roofs', Z, 'Family Comedy Drama Mystery Period Animation', /village|town|suburb|neighbou?rhood|street|paris|england|houses|village|suburban|main street|backyard|christmas/, 'top', 'f', 'd', [44, -78, .9, 100, 214, 0, "d"], ({ s, k, d }) => {
    const h = (x, y, w, c, e = '') => P(`M${x} ${y}l${w / 2}${-w * .52}l${w / 2} ${w * .52}V460H${x}ZM${n1(x + w * .66)} ${n1(y - w * .5)}h7v22h-7z`, c) + e;
    return L(1, [-150, -84, -20, 46, 110, 176, 240, 306].map((x, j) => h(x, 158 + j % 3 * 8, 62, s)).join('')) + L(2, [-120, -48, 16, 92, 160, 236].map((x, j) => h(x, 204 + j % 2 * 9, 72, mix(s, d, .5), j === 3 ? R(x - 1, 214, 18, 22, k) + R(x + 7, 214, 2, 22, d) + R(x - 1, 224, 18, 2, d) : '')).join('')) + L(3, [-170, -80, -28, 62, 130, 226].map((x, j) => h(x, 262 + j % 2 * 10, 88, d)).join(''));
  });
  add('floodlight', Z, 'Sport Biopic Drama Documentary', /stadium|football|pitch|soccer|match|team|rugby|field|baseball|circuit|racetrack|arena|floodlights|ring|boxing|formula/, 'bottom', 'd', 'd', lift(202, .35, 20), ({ s, k, d }) =>
    L(1, P('M36 44L-60 210H150ZM164 44L50 210H260Z', k, op(.2)) + P('M-250 150Q100 118 450 150V210H-250Z', s)) + L(2, [36, 164].map(x => R(x - 26, 22, 52, 30, d) + rep(8, j => C(x - 18 + j % 4 * 12, 30 + Math.floor(j / 4) * 14, 4.2, k)) + R(x - 2, 50, 4, 100, d)).join('')) + L(3, B(194, 230, d) + E(100, 202, 60, 7, 'none', ` stroke="${k}" stroke-width="2"`) + fig(100, 204, 70, d) + C(121, 200, 4.5, k)), 'MD');
  add('umbrellas', Z, 'Mystery Drama Romance Comedy Crime Period', /rain|london|street|crowd|funeral|city|tokyo|seoul|rainy|rain-soaked|wet|foggy/, 'bottom', 'd', 'd', [0, -36, .86, 100, 180, 0, "d"], ({ f, s, k, d }) => {
    const u = (x, y) => `<use href="#~u" x="${x}" y="${y}"/>`, row = (y, o, c) => `<g fill="${c}">${rep(9, j => u(-120 + j * 58 + o, y + j % 2 * 5))}</g>`;
    return `<defs><path id="~u" d="M-34 0a34 32 0 0168 0q-5.7-6-11.3 0q-5.7-6-11.4 0q-5.7-6-11.3 0q-5.7-6-11.3 0q-5.7-6-11.3 0q-5.7-6-11.4 0zM-1-38h2v8h-2z"/></defs>` + L(1, row(108, 14, mix(f, s, .8))) + L(2, row(138, -14, mix(s, d, .3)) + `<g fill="${k}">${u(100, 158)}</g>`) + L(3, row(184, 28, mix(s, d, .65)) + row(218, 0, d) + B(214, 240, d));
  });
  add('summit', Z, 'Adventure Documentary Biopic Drama Sport Epic', /mountain|climb|everest|alps|himalaya|summit|snow|expedition|himalayan?|ridge|peaks?|icy|glacier/, 'bottom', 's', 's', lift(214, .38, 30), ({ f, s, k, d, w, tone }) =>
    L(2, P('M100 40L-100 236H100L88 178L112 128L92 96Z', w) + P('M100 40L300 236H96L88 178L112 128L92 96Z', mix(s, d, .5))) + L(3, B(214, 240, s) + S('M100 42V18', tone === 'L' ? d : w, 2) + P('M101 18l20 6-20 7z', tone === 'M' ? d : k) + P('M-250 232L-40 196L40 214H170L260 200L450 226V460H-250Z', s)));
  add('viaduct', Z, 'Adventure Mystery Period Family Drama', /train|bridge|countryside|scotland|valley|railway|europe|steam|railway/, 'bottom', 'd', 'd', lift(210, .5, 20), ({ f, s, k, d }) =>
    L(1, P('M-250 150Q-80 84 60 128T450 96V300H-250Z', mix(f, s, .55))) + L(2, P('M-250 112H450V230H-250Z' + rep(9, j => `M${-190 + j * 66} 230V152a24 24 0 0148 0V230Z`), s, ' fill-rule="evenodd"')) + L(3, P('M-250 88H138Q160 90 166 112H-250Z', d) + rep(11, j => R(-200 + j * 30, 94, 19, 8, k)) + P('M-250 214Q0 184 140 208T450 200V460H-250Z', d)));
  add('dollhouse', Z, 'Comedy Family Drama Mystery Animation Satire', /house|home|family|suburb|mansion|apartment|sitcom|estate|suburban|mansion|bedroom/, 'bottom', 'd', 'f', [55, 36, .56, 100, 115, 0], ({ s, k, d, tone }) => {
    const a = tone === 'L' ? '#fbf3e0' : k, b = mix(s, a, .5);
    return L(1, P('M20 84L100 22L180 84Z', d) + R(140, 26, 14, 40, d)) + L(2, R(28, 80, 144, 132, d) + R(36, 88, 62, 54, a) + R(104, 88, 60, 54, s) + R(36, 150, 40, 56, s) + R(82, 150, 82, 56, b) + P('M84 72a16 16 0 0132 0z', a)) + L(3, fig(56, 142, 42, d) + R(70, 122, 24, 20, d) + S('M134 88V102', k, 2) + P('M126 102h16l4 8h-24z', k) + P('M112 142v-14h6v6h34v8z', d) + P('M36 206v-10h9v-10h9v-10h9v-10h13v40z', d) + P('M96 206v-20q0-6 6-6h36q6 0 6 6v20h-6v-8h-36v8z', d) + S('M154 206V172', d, 2) + P('M147 174l4-12h6l4 12z', d) + B(210, 220, d));
  });
  add('sofa', Z, 'Comedy Family Romance Drama Animation', /living room|sofa|couch|apartment|flat|home|tv|sitcom|roommates|bedroom|sitting room|suburban|house/, 'bottom', 's', 'fs', [54, 6, .64, 100, 160, 0], ({ f, s, k, d, i, tone }) => {
    const m = tone === 'M', back = mix(k, d, m ? .72 : .25), front = mix(k, d, m ? .82 : .42);
    return L(1, P('M144 62H176L226 208H94Z', mix(f, tone === 'L' ? WHITE : k, .32)) + R(30, 48, 58, 44, i) + R(35, 53, 48, 34, mix(f, k, .7)) + C(59, 74, 8, i)) + B(196, 260, s) + L(2, S('M160 60V202M146 204H174', d, 3.5, cap) + P('M148 38h24l10 28h-44z', k)) + L(3, P('M34 130q0-12 12-12h84q12 0 12 12v30H34z', back) + P('M20 156q0-9 9-9t9 9v14h100v-14q0-9 9-9t9 9v40H20z', front) + R(28, 196, 6, 10, d) + R(142, 196, 6, 10, d));
  });
  add('balloon', Z, 'Family Adventure Animation Fantasy Comedy', /sky|balloon|journey|magic|magical|child|children|world|adventure/, 'bottom', 's', 'fs', [42, 14, .62, 100, 130, 0], ({ f, s, k, d, w, tone }) => {
    const z = tone === 'M' ? mix(s, d, .3) : k;
    return L(1, P('M24 52h34q8 0 8 7t-8 7H14q-8 0-8-7t8-7zM150 106h36q7 0 7 6t-7 6h-44q-7 0-7-6t7-6z', mix(f, w, .5))) + L(2, C(100, 84, 62, z) + P('M41 104Q56 134 88 154H112Q144 134 159 104Z', z) + P('M100 22C74 44 76 128 94 154H106C124 128 126 44 100 22Z', w) + P('M100 22C50 34 48 100 72 142L62 132Q40 108 38 84Q40 28 100 22ZM100 22C150 34 152 100 128 142L138 132Q160 108 162 84Q160 28 100 22Z', w, op(.35))) + L(3, S('M88 154L92 172M112 154L108 172', d, 1.6) + R(90, 171, 20, 15, d, ' rx="2"') + P('M-250 226Q-60 186 90 212T450 196V460H-250Z', s));
  });
  add('lances', Z, 'War History Action Fantasy Period Epic', /war|battle|army|rome|samurai|medieval|empire|viking|kingdom|troops|trenches|warriors?|armies|front|soldiers|battlefields?|ancient/, 'bottom', 'd', 'd', lift(208, .46), ({ s, k, d }, r) =>
    L(1, C(100, 120, 58, k)) + L(2, S(rep(24, j => `M${n1(-150 + j * 21 + r() * 8)} 220l${n1(r() * 8 - 4)} ${n1(-90 - r() * 50)}`), mix(s, d, .4), 1.8)) + L(3, S(rep(9, j => `M${-108 + j * 52} 220V${70 + j % 3 * 17}`), d, 2.8) + P(rep(9, j => `M${-108 + j * 52} ${74 + j % 3 * 17}h24l-7 9 7 9h-24z`), d) + rep(27, j => C(-120 + j * 17, 205 - j % 3 * 2, 6, d)) + P('M-250 212Q100 204 450 212V460H-250Z', d)));
  add('palms', Z, 'Comedy Crime Satire Drama Music Romance', /los angeles|hollywood|california|miami|florida|beach|hawaii|tropical|palm|vice|florida|caribbean|marina|sunny|boulevard|bali|thailand/, 'bottom', 'd', 'd', lift(208, .42, 20), ({ s, k, d }) => {
    const fr = (x, y, z) => T(`translate(${x} ${y}) scale(${z})`, P('M0 0Q-20-26-46-8Q-24-10-6 2Q-34 0-40 28Q-24 8-2 5Q-14 20-8 40Q0 22 2 5Q18 12 26 36Q30 10 4 3Q26-8 46 12Q38-20 4-1Q14-22 34-26Q8-32 0 0Z', d));
    return L(1, B(60, 26, k, op(.35)) + B(98, 30, k, op(.6)) + B(140, 80, k)) + L(2, P('M-250 208V186H10V172H60V186H120V178H196V190H450V208Z', mix(s, d, .5))) + L(3, S('M98 214Q104 120 97 52M150 214Q148 150 154 104M36 214Q40 160 34 128', d, 3.6) + fr(97, 52, 1) + fr(154, 104, .72) + fr(34, 128, .6) + B(206, 220, d));
  });
  add('mesa', Z, 'Western Adventure Crime Drama Action', /western|texas|ranch|frontier|desert|mexico|arizona|cowboy|prairie|prairie|oklahoma|new mexico|canyon|outback|plains|dusty/, 'top', 'f', 'd', [24, -48, .9, 100, 200, 0, "d"], ({ s, k, d }) =>
    L(1, P('M-250 196H-60L-46 150H-6L2 164H30L40 196H108L118 128H176L190 170H214L226 196H450V460H-250Z', s)) + L(2, P('M-250 214L-90 204H450V460H-250Z', mix(s, k, .45)) + P('M100 206L-120 460H300Z', mix(s, d, .7))) + L(3, S('M52 250V110M30 122H74M96 226V152M83 159H109M118 214V176M110 180H126', d, 3.2) + S('M-60 104Q0 140 32 120Q70 158 85 158Q104 178 111 179M72 120Q96 156 107 158Q118 178 125 179', d, 1) + P('M-250 262Q60 236 450 258V460H-250Z', d)));

  /* ---------- fonts ---------- */
  // ADV: advance widths of the characters 32 to 126, one letter each, in steps of .017 em. They let a title be fitted exactly.
  const ADV = { anton: "11=D?bB055>8161;A7AAAAAAAA22666@V@@?A<;@A1??;OA@?A@?;??M@><6;6?96@A@A@4AA23@2PAAAA8?5A?L>?:708@", krona: "7<K^^^c<FFKF<F<PYFUUYUYPYY<<OFOU{YYYYTT^^77TPc^^Y^Y^TYUmTUU<P<TSATUOUUAUT77P7qUTUUAPAUO^KTKK7KT", jost: "58BKHZP688FK716GJAJHMIKGHK6;IHIHQOKMOGDSR67MCXRTHVJHDMObLJH9D9AC:CHAHE8GE43E3TEFHH<>6EBPCBB;8;E", bodoni: "2:@IF_V39:HC493CJAGEICGCGG34DDDF_SMNQIHQS=DQIYRQLQPGMOSeSPH8B8DDAFICIC<IH77J9XHEIIA>9HETFG@717L", instrument: "-19I<FF177>C0=03?2;9;:;9=;00CCC6J>@@C>;BD22A<KCC?CB;?C>JD@=737=:8;>7>84;?10>0M?;>=663>;G:;8626C", cinzel: "239EDOS/<<:@1:1=J;HEHDIDGI11@@@?^NKQTIGUV::PH\\VWJWOEKTN]NMJ<=<DACIGLOECNP88KDVQQFQJBGMIWJIG:3:A", bricolage: "15:IJ^P.77>C0929K9HGIHJBJJ31CCC<_MLLMIGNN5:LA\\RNJNLJFOL^NJE797FC4FJEJF;GI44G4\\IGJJ>D;IFWFGC848C", courier: "GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG", caprasimo: "26=GGSW1AAGG545?GGGGGGGGGG55AGA@RTNNSLJRS<HTIWTQLQQIMTSaRQLA?AAAAEIBJC<FK89O9\\KGKJC@?KH^GHBAAAK", londrina: "/0:K>GE.669>/B/<B9A@?AA?@B009?9>E=@@@@A@A3?>?AA@AAB@>A=?==?6<6=J2??=?>:?>0/=0L>>??9>:>=L<>>6/6E", slab: "578OLXT/99<E2:2<OBJHLJLJML22AAAIgSQNSMIQU<KUJg[ROSSKQQRjSQL7<7<G;HJEJF:JL86K8aLIJJBB>LJ\\IIE525H" };
  // fb and adj: a local font scaled to the same width, used when Google Fonts cannot load, so nothing overflows.
  const FONT = {
    anton: { fam: 'Anton', g: 'Anton', fb: 'Arial', upper: true, lh: 1.06, wt: 400, max: 34 },
    krona: { fam: 'Krona One', g: 'Krona+One', fb: 'Arial', upper: true, lh: 1.08, wt: 400, max: 17 },
    jost: { fam: 'Jost', g: 'Jost:wght@700', fb: 'Arial', upper: true, lh: .94, wt: 700, max: 23, ls: -.01 },
    bodoni: { fam: 'Bodoni Moda', g: 'Bodoni+Moda:wght@700', fb: 'Georgia', upper: false, lh: .98, wt: 700, max: 25, ls: -.01 },
    instrument: { fam: 'Instrument Serif', g: 'Instrument+Serif', fb: 'Times New Roman', upper: false, lh: .9, wt: 400, max: 34, ls: -.012 },
    cinzel: { fam: 'Cinzel', g: 'Cinzel:wght@700', fb: 'Times New Roman', upper: true, lh: .98, wt: 700, max: 21 },
    bricolage: { fam: 'Bricolage Grotesque', g: 'Bricolage+Grotesque:opsz,wght@96,800', fb: 'Arial', upper: false, lh: .9, wt: 800, max: 28, ls: -.025 },
    courier: { fam: 'Courier Prime', g: 'Courier+Prime:wght@700', fb: 'Courier New', upper: false, lh: .98, wt: 700, max: 20, ls: -.03 },
    caprasimo: { fam: 'Caprasimo', g: 'Caprasimo', fb: 'Georgia', upper: false, lh: .94, wt: 400, max: 25, ls: -.01 },
    londrina: { fam: 'Londrina Solid', g: 'Londrina+Solid:wght@900', fb: 'Arial', upper: true, lh: .9, wt: 900, max: 33 },
    slab: { fam: 'Alfa Slab One', g: 'Alfa+Slab+One', fb: 'Georgia', upper: true, lh: 1, wt: 400, max: 20 },
  };
  const ADJ = {anton: 67, krona: 128, jost: 96, bodoni: 99, instrument: 82, cinzel: 106, bricolage: 103, courier: 102, caprasimo: 102, londrina: 65, slab: 97};
  const FOR = {
    Action: 'anton krona slab', Adventure: 'londrina slab cinzel anton', Animation: 'londrina caprasimo bricolage', Biopic: 'instrument bodoni bricolage', Comedy: 'caprasimo bricolage londrina', Crime: 'courier anton bricolage', Documentary: 'courier jost instrument', Drama: 'instrument bodoni', Family: 'londrina caprasimo', Fantasy: 'cinzel instrument', Heist: 'jost anton krona', Horror: 'instrument courier anton', History: 'cinzel slab instrument', Music: 'caprasimo krona bodoni', Mystery: 'instrument courier jost', Period: 'bodoni instrument cinzel', Political: 'jost anton courier', Romance: 'bodoni caprasimo', Satire: 'bricolage bodoni jost', 'Sci-fi': 'krona jost', Sport: 'anton bricolage krona', Thriller: 'anton krona courier', War: 'slab anton cinzel', Western: 'slab caprasimo',
  };
  const plain = c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '')[0] || c;
  const width = (key, s) => { const f = FONT[key], a = ADV[key]; let w = 0; for (const ch of f.upper ? s.toUpperCase() : s) { const c = plain(ch).charCodeAt(0); w += (c > 31 && c < 127 ? (a.charCodeAt(c - 32) - 35) * .017 : c === 8217 || c === 8216 ? .3 : 1) + (f.ls || 0); } return w; };
  const SAMPLE = 'The quiet hour before midnight', fonts = {};
  for (const k in FONT) {
    const f = FONT[k];
    fonts[k] = { css: `"${f.fam}","cv ${f.fam}",${f.fb === 'Arial' ? 'sans-serif' : f.fb === 'Courier New' ? 'monospace' : 'serif'}`, scale: +(f.max / 28).toFixed(2), width: +(width(k, SAMPLE) / SAMPLE.length).toFixed(3), upper: f.upper, weight: f.wt, google: f.g };
  }
  const fontsHref = 'https://fonts.googleapis.com/css2?' + Object.values(FONT).map(f => 'family=' + f.g).join('&') + '&display=swap';

  /* ---------- choosing ---------- */
  const has = (tags, g) => (' ' + tags + ' ').includes(' ' + g + ' ');
  const LIGHT = { Comedy: .16, Romance: .14, Family: .16, Animation: .16, Documentary: .06, Period: .06, Sport: .04, Horror: -.24, Thriller: -.14, Crime: -.1, 'Sci-fi': -.16, Mystery: -.12, War: -.06 };
  const pick = (list, score) => { let b = null, v = -1e9; for (const x of list) { const s = score(x); if (s > v) { v = s; b = x; } } return b; };
  // These show one particular thing, so they are held back when the setting is about something else.
  const LITERAL = new Set('racket train scallops glass blade crown mic vinyl court pawn signal sword parasol cases dice gem lighthouse lake snow dune curtain diver limb crag bridge pool station sail floodlight umbrellas summit viaduct lances palms mesa orbit table balloon'.split(' '));
  const cache = new Map(); let uid = 0;
  const idOf = t => String(t.id || t.title || '');

  // The titles people meet first get a drawing chosen by hand, so no two on the first wall look alike.
  const HAND = { 'top-gun-maverick': 'canyon', 'the-further-mis-adventures-of-cliff-booth': 'palms', 'once-upon-a-time-in-hollywood': 'curtain', 'the-bear': 'table', 'the-lowdown': 'letter', 'f1': 'serpentine', 'the-lord-of-the-rings-the-rings-of-power': 'sword', 'the-hunting-wives': 'mesa', 'ray-gunn': 'beams', 'only-murders-in-the-building': 'facade', 'home-alone': 'dollhouse' };
  function choose(t, used = () => 0) {
    const id = idOf(t), genres = t.genres || [], moods = t.moods || [], words = (t.setting || '').toLowerCase(), named = String(t.title || '').toLowerCase();
    const shift = genres.reduce((a, g) => a + (LIGHT[g] || 0), 0) / Math.max(1, genres.length) + (moods.includes('Laugh') || moods.includes('Family') ? .05 : 0);
    const u = unit(id + '|tone') + shift, tone = u < .37 ? 'D' : u < .69 ? 'M' : 'L';
    const comp = COMPS.find(c => c.key === HAND[id]) || pick(COMPS, c => (genres.length ? genres.reduce((a, g, j) => a + (has(c.tags, g) ? 1 - j * .15 : 0), 0) / Math.sqrt(genres.length) : 0) + (c.words.test(words) ? 1.7 : words && LITERAL.has(c.key) ? -.75 : 0) + (c.words.test(named) ? .5 : 0) + (c.tones.includes(tone) ? 0 : -1.2) + (moods.includes('Epic') && has(c.tags, 'Epic') ? .4 : 0) + unit(id + '|' + c.key) * 1.9 - used(c.key) * .5);
    const tn = comp.tones.includes(tone) ? tone : comp.tones.slice(-1);
    const pal = pick(PAL.filter(p => p.tone === tn), p => genres.reduce((a, g) => a + (has(p.tags, g) ? .55 : 0), 0) + unit(id + '|' + p.name) * 1.5 - used(p.name) * .16);
    const longest = Math.max(1, ...String(t.title || '').split(/\s+/).map(w => w.length));
    const like = genres.length ? genres.map(g => FOR[g] || '').join(' ').split(' ') : Object.keys(FONT);
    const font = pick(Object.keys(FONT), k => like.reduce((a, x) => a + (x === k ? .5 : 0), 0) / Math.sqrt(Math.max(1, genres.length)) + unit(id + '|font|' + k) - Math.max(0, longest * (fonts[k].width + (FONT[k].upper ? .12 : 0)) - 7) * .5);
    return { comp, pal, font, seed: hash(id + '|draw') };
  }

  const FLIP = new Set('key chair racket beams crown vinyl streetlamp lake snow sail station crag cut split letter blade glass rooftop viaduct mesa palms pawn ladder orbit sofa match phone dot pool dollhouse floodlight balloon'.split(' '));
  // Optional: call once with the whole list. Titles still get a fitting cover, but no composition or palette is used much more than the others.
  function spread(list) {
    const used = {}, n = k => used[k] || 0, inc = k => used[k] = n(k) + 1;
    for (const t of [...list].sort((a, b) => idOf(a) < idOf(b) ? -1 : 1)) { if (cache.has(idOf(t))) { inc(cache.get(idOf(t)).comp); continue; } const c = choose(t, n); inc(c.comp.key); inc(c.pal.name); cache.set(idOf(t), build(c, idOf(t))); }
  }

  function build({ comp, pal: p, font, seed }, id) {
    const [x, y, z, ox, oy, turn, veil] = comp.land;
    const ink = (keys, salt) => {
      const worst = c => Math.min(...keys.map(k => contrast(c, p[k])));
      if (worst(p.k) >= 4.6 && unit(id + salt) < .45) return p.k;
      return worst(p.l) >= worst(p.d) ? p.l : p.d;
    };
    const svg = `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="~g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${p.f}"/><stop offset="1" stop-color="${p.g}"/></linearGradient></defs><rect x="-80" y="-80" width="360" height="460" fill="url(#~g)"/><g class="cvs" style="--x:${x}px;--y:${y}px;--z:${z};--r:${turn}deg;transform-origin:${ox}px ${oy}px">${FLIP.has(comp.key) && unit(id + '|flip') < .5 ? T('matrix(-1 0 0 1 200 0)', comp.draw(p, rng(seed))) : comp.draw(p, rng(seed))}</g></svg>`;
    return { svg, pal: [p.f, p.g, p.s, p.d, p.l], glow: contrast(p.k, p.d) >= 4.5 ? p.k : p.l, font, pos: comp.pos === 'type' ? 'top' : comp.pos, comp: comp.key, kind: comp.kind, palette: p.name, zone: comp.pos, ink: ink(comp.on, '|ink'), inkWide: ink(comp.lon, '|ink'), aside: x >= 34, veil: veil && p[veil] };
  }
  function base(t) { const id = idOf(t); if (!cache.has(id)) cache.set(id, build(choose(t), id)); return cache.get(id); }
  function art(t) { const b = base(t), n = 'cv' + (++uid).toString(36) + '-'; return { ...b, svg: b.svg.replace(/~(?=[a-z])/g, n) }; }

  /* ---------- lettering ---------- */
  // Finds the line breaks that allow the largest type in a w by h box (both in % of the cover's width). Words are never split.
  function fit(key, text, w, h, max) {
    const f = FONT[key], words = text.split(/\s+/).filter(Boolean), sp = width(key, ' '), ww = words.map(x => width(key, x)), N = words.length;
    let best = null;
    for (let n = 1; n <= Math.min(N, 8); n++) {
      const memo = {}, go = (i, k) => { // the smallest possible widest line for the words from i on, set on k lines
        const id = i + ',' + k; if (memo[id]) return memo[id];
        let b = [1e9, []], s = -sp;
        if (k === 1) { for (let j = i; j < N; j++) s += ww[j] + sp; return memo[id] = [s, [N]]; }
        for (let j = i; j <= N - k; j++) { s += ww[j] + sp; if (s >= b[0]) break; const [r, e] = go(j + 1, k - 1), m = Math.max(s, r); if (m < b[0]) b = [m, [j + 1, ...e]]; }
        return memo[id] = b;
      };
      const [wide, ends] = go(0, n), tall = n * f.lh, size = Math.min(max, w / Math.max(wide, .1), h / tall), score = size * (1 - n * .012);
      if (!best || score > best.score) { let a = 0; best = { size, score, tall, lines: ends.map(e => { const l = words.slice(a, e).join(' '); a = e; return l; }) }; }
    }
    return best;
  }
  const lines = r => r.lines.map(l => `<span>${esc(l)} </span>`).join('');
  function letter(t, shape = 'portrait') {
    const b = base(t), f = FONT[b.font], wide = shape === 'landscape', photo = !!(t.img && (t.img.backdrop || t.img.poster)), type = b.zone === 'type' && !photo;
    const title = String(t.title || '').trim() || ' ', half = b.aside || type;
    // the box for the type, in % of the cover's width, for a 2:3 or a 16:9 cover
    const W = (wide ? (photo ? 68 : type ? 56 : half ? 45.5 : 80) : 88) * .985, H = wide ? (photo ? 21 : half ? 42 : 18.5) : type ? 88 : title.length > 34 ? 40 : 36;
    const max = f.max * (wide ? .46 : 1) * (type ? 1.25 : 1);
    let r = fit(b.font, title, W, H, max), html = lines(r);
    const cut = title.match(/^(.{3,}?)\s*:\s+(.{3,})$/);
    if (cut) { // "Main title: second title" becomes two sizes when the small part stays readable
      const a = fit(b.font, cut[1], W, H * .56, max), c = fit(b.font, cut[2], W, Math.max(5, (H - a.size * a.tall) * .84 - 1), a.size * .6);
      if (a.size > r.size * 1.12 && c.size > r.size * .62) { html = lines(a) + `<span style="font-size:${n1(c.size / a.size * 100)}%;margin-top:.3em;line-height:${n1(f.lh * 10 + .6) / 10}">${lines(c)}</span>`; r = a; }
    }
    const tall = wide ? 16 / 9 : 2 / 3, pos = wide && !type ? 'bottom' : b.pos;
    return `<div class="cvl ${pos}${photo ? ' photo' : wide && b.veil ? ' veil' : ''}" aria-hidden="true" style="${b.veil ? `--cv:${b.veil};` : ''}color:${photo ? '#fff' : wide ? b.inkWide : b.ink};font-family:${esc(fonts[b.font].css)};font-weight:${f.wt};line-height:${f.lh};letter-spacing:${f.ls || 0}em;${f.upper ? 'text-transform:uppercase;' : ''}font-size:min(${r.size.toFixed(2)}cqw,${(r.size * tall).toFixed(2)}cqh)">${html}</div>`;
  }

  /* ---------- the few styles the covers need ---------- */
  const LOCAL = { Arial: ['Arial Bold', 'Arial-BoldMT', 'Helvetica Bold', 'Liberation Sans Bold', 'Roboto Bold', 'Arial'], Georgia: ['Georgia Bold', 'Georgia-Bold', 'Times New Roman Bold', 'Liberation Serif Bold', 'Noto Serif Bold', 'Georgia'], 'Times New Roman': ['Times New Roman', 'Times', 'Liberation Serif', 'Noto Serif'], 'Courier New': ['Courier New Bold', 'CourierNewPS-BoldMT', 'Liberation Mono Bold', 'Courier New'] };
  const css = Object.entries(FONT).map(([k, f]) => `@font-face{font-family:"cv ${f.fam}";src:${LOCAL[f.fb].map(x => `local("${x}")`).join(',')};size-adjust:${ADJ[k]}%}`).join('')
    + '.cvs{transition:none!important}.cvl{position:absolute;inset:auto 0 0;z-index:1;margin:0;padding:0 6cqw min(6cqw,4.5cqh);text-align:left;white-space:nowrap;pointer-events:none;font-synthesis:none}'
    + '.cvl.top{inset:0 0 auto;padding:min(6cqw,4.5cqh) 6cqw 0}.cvl span{display:block}'
    + '@container (min-aspect-ratio:21/20){.cvs{transform:translate(var(--x),var(--y)) scale(var(--z)) rotate(var(--r))}.cvl,.cvl.top{padding:min(4cqw,7cqh) 4cqw}}'
    + '.cvl.photo{text-shadow:0 0 .5em rgba(0,0,0,.35)}.cvl.veil::before{content:"";position:absolute;z-index:-1;inset:-12cqh 0 0;background:linear-gradient(transparent,var(--cv) 62%);opacity:.9}.cvl.photo::before{content:"";position:absolute;z-index:-1;inset:-22cqh 0 0;background:linear-gradient(transparent,rgba(0,0,0,.28) 45%,rgba(0,0,0,.74))}.cvl.photo>span{position:relative}';
  if (typeof document !== 'undefined' && document.head && !document.getElementById('cv-css')) { const s = document.createElement('style'); s.id = 'cv-css'; s.textContent = css; document.head.append(s); }

  root.Covers = {
    art, letter, spread, fonts, fontsHref, css, comps: COMPS.map(c => c.key), palettes: PAL.map(p => p.name),
    force(t, comp, palette) { // for contact sheets only: choose the composition or the palette by hand
      const id = idOf(t), c = choose(t); if (comp) c.comp = COMPS.find(x => x.key === comp);
      const ok = PAL.filter(p => c.comp.tones.includes(p.tone)); c.pal = palette ? PAL.find(p => p.name === palette) : ok.includes(c.pal) ? c.pal : ok[c.seed % ok.length];
      cache.set(id, build(c, id));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
