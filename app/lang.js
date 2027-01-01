// The language of the page. English is written in the page itself; the others are a word list (lang/fr.js) and, on the live site, the titles and stories (lang/fr.stories.js).
// It works on what is on the page: every new piece of text is looked up in the list before it is drawn. What is not in the list stays as it is.
(function (root) {
  'use strict';
  const ALL = { en: ['English', 'en-GB'], fr: ['Français', 'fr-FR'], es: ['Español', 'es-ES'], de: ['Deutsch', 'de-DE'] };
  let code = 'en'; const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const w = get('affiche.who'); let id = null; try { id = sessionStorage.getItem('affiche.here'); } catch {} if (!w?.list?.some?.(p => p?.id === id)) id = w?.now || 'me';
  const mine = get(id === 'me' ? 'affiche.lang' : `p.${id}.affiche.lang`); if (ALL[mine]) code = mine;
  root.LANG = { code, loc: ALL[code][1], all: Object.entries(ALL).map(([c, x]) => [c, x[0]]), tr: s => s, missing: new Set() };
  if (code === 'en') return;
  const D = document; D.documentElement.lang = code; D.write(`<script src="lang/${code}.js"><\/script>` + (/\.stories/.test(D.currentScript?.dataset.with || '') ? `<script src="lang/${code}.stories.js"><\/script>` : ''));
  const seen = new Map(), SKIP = /^(SCRIPT|STYLE|TEXTAREA|CODE)$/, ATTR = ['aria-label', 'title', 'placeholder', 'alt'], PASS = /^[\d\s.,:%+()\u00a0\u202f-]*$|^\d+h( \d+m?)?$|^\d+ ?m(in)?$/;
  const names = (o, n, f) => Array.from({ length: n }, (_, i) => new Intl.DateTimeFormat(ALL[code][1], o).format(f(i))), esc = x => x.replace(/[.]/g, '\\.');
  const DATE = new RegExp('^(?:' + [...names({ weekday: 'long' }, 7, i => new Date(2026, 0, 4 + i)), ...names({ weekday: 'short' }, 7, i => new Date(2026, 0, 4 + i)), ...names({ month: 'long' }, 12, i => new Date(2026, i, 5)), ...names({ month: 'short' }, 12, i => new Date(2026, i, 5)), ...names({ month: 'short', day: 'numeric' }, 12, i => new Date(2026, i, 5)).map(x => x.replace(/^5\\.? (de )?/, '')), 'de', 'um', '\\d+'].map(x => esc(x)).sort((a, b) => b.length - a.length).join('|') + '|[\\s.,:])+$', 'i');
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const day = s => { const m = /^(\d{1,2}) ([A-Z][a-z]+)(?: (\d{4}))?$/.exec(s), i = m ? MON.indexOf(m[2]) : -1; return i < 0 ? null : new Intl.DateTimeFormat(ALL[code][1], { day: 'numeric', month: 'long', ...(m[3] && { year: 'numeric' }) }).format(new Date(m[3] || 2026, i, m[1])).replace(/^1 (?=\p{L})/u, code === 'fr' ? '1er ' : '1 '); }; // a date that the page brings in English
  const words = () => root.AFFICHE_TEXT || (root.AFFICHE_TEXT = { x: {}, p: [], names: [] });
  function core(s) { // one piece: in the list, a pattern, a number or a name that stays
    const W = words(), x = W.x[s]; if (x !== undefined) return x; if (PASS.test(s) || W.names.includes(s) || DATE.test(s)) return s; const d = day(s); if (d) return d;
    for (const [re, to] of W.p) { const m = re.exec(s); if (m) return typeof to === 'function' ? to(...m.slice(1)) : soft(to.replace(/\$(\d)/g, (_, n) => sub(m[n] ?? ''))); } return null;
  }
  const soft = s => code === 'fr' ? s.replace(/\bde (?=[aeiouéèêâœ]|hor|his)/g, 'd’') : s; // plus d’action
  const sub = v => { const r = v && !/^[\d.,]+$/.test(v) ? tr1(v) : null; if (r !== null) return r; const C = v[0]?.toUpperCase() + v.slice(1), W = words(); return C !== v && W.x[C] ? (code === 'de' ? W.x[C] : W.x[C].toLowerCase()) : v; }; // a name inside a sentence: a genre, a card, a date
  const memo = new Map(), one = s => { if (memo.size > 9000) memo.clear(); let r = memo.get(s); if (r === undefined) memo.set(s, r = tr1(s)); return r; };
  // two pieces at a time, the longest known one first, so that a sentence with a comma in it is found whole
  const cut = (s, sep) => { for (let i = s.lastIndexOf(sep); i > 0; i = s.lastIndexOf(sep, i - 1)) { const a = core(s.slice(0, i)) ?? (sep === '. ' ? core(s.slice(0, i) + '.')?.replace(/\.$/, '') : null) ?? null; if (a === null) continue; const b = one(s.slice(i + sep.length)); if (b !== null) return a + sep + b; } return null; };
  function tr1(s) { let r = core(s); if (r !== null) return r; if (s.length > 1 && /[.:]$/.test(s) && (r = core(s.slice(0, -1))) !== null) return r + s.slice(-1); for (const sep of ['. ', ', ', '; ', ': ']) { r = cut(s, sep); if (r !== null) return r; } return null; }
  // a label that starts with the title of a film: the title stays, the rest is translated
  const label = s => { for (const sep of [', ', '. ']) for (let i = s.indexOf(sep); i > 0; i = s.indexOf(sep, i + 1)) { const b = one(s.slice(i + 2)); if (b !== null && b !== s.slice(i + 2)) { return s.slice(0, i) + sep + b; } } return null; };
  function tr(s, at) {
    const m = /^((?:[.,;:](?=\s))?\s*)([\s\S]*?)(\s*)$/.exec(s), t = m[2].replace(/\s+/g, c => c.includes('\u00a0') ? '\u00a0' : ' '); if (!t || !/\p{L}/u.test(t)) return s; let r = seen.get(t);
    if (r === undefined) { r = tr1(t); if (r === null && t.includes('\u00a0')) r = tr1(t.replace(/\u00a0/g, ' ')); if (r === null && at) r = label(t); if (r === null) { root.LANG.missing.add(t); r = t; } if (seen.size > 6000) seen.clear(); seen.set(t, r); } return r === t ? s : m[1] + r + m[3];
  }
  root.LANG.tr = tr; const done = new WeakMap();
  const text = n => { const v = n.data; if (done.get(n) === v || SKIP.test(n.parentNode?.nodeName) || n.parentNode?.closest?.('.cov,.syn')) return; const r = tr(v); done.set(n, r); if (r !== v) n.data = r; };
  const attrs = e => { for (const a of ATTR) { const v = e.getAttribute(a); if (v) { const r = tr(v, true); if (r !== v) { seen.set(r, r); e.setAttribute(a, r); } } } };
  function walk(n) { if (n.nodeType === 3) return text(n); if (n.nodeType !== 1 || SKIP.test(n.nodeName)) return; attrs(n); const t = D.createTreeWalker(n, 5); while (t.nextNode()) { const x = t.currentNode; if (x.nodeType === 3) text(x); else if (x.hasAttributes()) attrs(x); } }
  root.LANG.now = walk; // translate this part at once, before it is measured
  new MutationObserver(list => { for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attrs(m.target); } }).observe(D.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
})(window);
