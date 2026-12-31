// Saving profiles online, in a small GitHub repository of their own. No server, no other service.
// The repository is public, but everything in it is locked: each profile is encrypted, and so is the GitHub key that lets Affiche write there.
// One code of 12 letters and numbers opens it. It is typed once on each device and never leaves it. app.js decides what to save.
(function (root) {
  'use strict';
  const AT = root.AFFICHE_SYNC || { api: 'https://api.github.com', repo: 'omercibcp/affiche-data', other: 'omercibcp/affiche' };
  const text = new TextEncoder(), hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  const to64 = b => { let s = ''; b = new Uint8Array(b); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const some = n => crypto.getRandomValues(new Uint8Array(n)), nap = ms => new Promise(r => setTimeout(r, ms));
  const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 signs, without the ones that look alike (0 O 1 I)
  const tidy = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), pretty = c => tidy(c).replace(/(.{4})(?=.)/g, '$1-');
  const fail = why => Object.assign(new Error(why), { why });

  let home = null, key = null, tag = '', files = {}; const docs = {}, past = {}; // files: which version of each profile is the newest
  try { home = JSON.parse(localStorage.getItem('affiche.home')); if (!home?.t || !home.k || !home.c) home = null; } catch {}
  const keep = h => { home = h; key = null; tag = ''; files = {}; for (const k in docs) delete docs[k]; if (h) localStorage.setItem('affiche.home', JSON.stringify(h)); else localStorage.removeItem('affiche.home'); };

  async function ask(path, { token = home?.t, accept = 'application/vnd.github+json', headers, ...o } = {}) {
    let r; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
    try { r = await fetch(AT.api + path, { ...o, headers: { accept, ...(token && { authorization: 'Bearer ' + token }), ...headers }, signal: stop.signal, cache: 'no-store' }); } catch { throw fail('offline'); } finally { clearTimeout(t); }
    if (r.ok || r.status === 304) return r;
    throw fail(r.status === 401 ? 'out' : r.status === 429 || (r.status === 403 && (r.headers.get('retry-after') || r.headers.get('x-ratelimit-remaining') === '0')) ? 'slow' : r.status === 403 ? 'noright' : r.status === 404 ? 'missing' : r.status === 409 || r.status === 422 ? 'conflict' : 'failed');
  }
  const AS = { name: 'Affiche', email: 'affiche@example.invalid' }; // these saves are not counted as work on your GitHub page
  const put = async (path, body, sha, token) => (await (await ask(`/repos/${AT.repo}/contents/${path}`, { method: 'PUT', token, body: JSON.stringify({ message: 'Save', content: to64(body), ...(sha && { sha }), author: AS, committer: AS }) })).json()).content.sha;

  /* locks */
  const flow = async (b, way) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(way)).arrayBuffer());
  const aes = k => crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const seal = async (k, o) => { let b = text.encode(JSON.stringify(o)), z = 0; if (root.CompressionStream && b.length > 400) { b = await flow(b, new CompressionStream('gzip')); z = 1; } const iv = some(12), x = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, b)), out = new Uint8Array(13 + x.length); out[0] = z; out.set(iv, 1); out.set(x, 13); return out; };
  const open = async (k, b) => { let x = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(1, 13) }, k, b.subarray(13))); if (b[0]) x = await flow(x, new DecompressionStream('gzip')); return JSON.parse(new TextDecoder().decode(x)); };
  const stretch = async (secret, salt, n, bits) => crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: n }, await crypto.subtle.importKey('raw', text.encode(secret), 'PBKDF2', false, ['deriveBits']), bits);
  const ROUNDS = 600000, fromCode = async (code, salt, n) => aes(await stretch('affiche|' + tidy(code), salt, n, 256));
  const front = async token => { try { return await (await ask(`/repos/${AT.repo}/contents/home.json`, { token })).json(); } catch (e) { if (e.why === 'missing') return null; throw e; } };
  const lift = async (f, code) => { const d = JSON.parse(new TextDecoder().decode(from64(f.content.replace(/\s/g, '')))); let o; try { o = await open(await fromCode(code, from64(d.salt), Math.min(+d.n || ROUNDS, 3e6)), from64(d.box)); } catch { throw fail('wrong'); } return { t: o.t, k: o.k, c: tidy(code) }; };
  const myKey = async () => key ||= await aes(from64(home.k));

  const read = async uid => { const sha = files[uid]; if (!sha) return null; if (docs[uid]?.sha === sha) return docs[uid].doc; const r = await ask(`/repos/${AT.repo}/git/blobs/${sha}`, { accept: 'application/vnd.github.raw+json' }); let doc; try { doc = await open(await myKey(), new Uint8Array(await r.arrayBuffer())); } catch { throw fail('failed'); } docs[uid] = { sha, doc }; return doc; };
  async function list() {
    let r; try { r = await ask(`/repos/${AT.repo}/contents/p`, { headers: tag ? { 'if-none-match': tag } : {} }); } catch (e) { if (e.why === 'missing') return files; throw e; }
    if (r.status !== 304) { tag = r.headers.get('etag') || ''; const now = {}; for (const f of await r.json()) if (/^[a-z0-9]{4,16}$/.test(f.name)) now[f.name] = past[f.name]?.has(f.sha) ? files[f.name] : f.sha; for (const u in past) if (!now[u] && files[u]) now[u] = files[u]; files = now; } // GitHub can show the version before our own last save for a moment
    return files;
  }
  /* Saves changes on top of the newest version. If another device was quicker, GitHub says so: read again and put the changes on top of that. */
  async function write(uid, changes, base) { // base: the version that the lists on this device already include
    for (let i = 0, clean = base === undefined || base === (files[uid] || ''); ; i++) {
      const old = await read(uid), doc = { v: 1, ...old, items: { ...old?.items } };
      for (const [k, v] of Object.entries(changes)) if (k.startsWith('items/')) { const id = k.slice(6), had = doc.items[id]; if (!clean && had && had.m > v.m) continue; doc.items[id] = v; } else if (!clean && v?.m && doc[k]?.m > v.m) continue; else if (v === null) delete doc[k]; else doc[k] = v;
      try { const was = files[uid], sha = await put('p/' + uid, await seal(await myKey(), doc), was); if (was) (past[uid] ||= new Set()).add(was); else past[uid] ||= new Set(); files[uid] = sha; docs[uid] = { sha, doc }; return clean ? sha : ''; }
      catch (e) { if (e.why !== 'conflict' || i > 5) throw e; clean = false; await nap(300 * 2 ** i * (.7 + Math.random() * .6)); tag = ''; delete past[uid]; await list(); }
    }
  }
  root.Sync = {
    ready: !!(AT.repo && root.crypto?.subtle), pretty, tidy,
    get on() { return !!home; }, get code() { return home ? pretty(home.c) : ''; }, version: uid => files[uid] || '', list, read, write,
    makeKey: `https://github.com/settings/personal-access-tokens/new?name=Affiche&description=${encodeURIComponent('Lets Affiche save profiles')}&target_name=${AT.repo.split('/')[0]}&expires_in=none&contents=write`,
    // Once, by the owner: a GitHub key that can write to that one repository. It is locked with a new code before it is stored.
    async setup(token) {
      token = String(token || '').trim(); if (!/^github_pat_\w{20,}$/.test(token)) throw fail('notkey');
      const f = await front(token).catch(e => { throw e.why === 'out' ? fail('badkey') : e; }); if (f && !home) throw fail('already');
      let wide = false; try { await ask(`/repos/${AT.other}/git/blobs`, { method: 'POST', token, body: JSON.stringify({ content: '', encoding: 'utf-8' }) }); wide = true; } catch (e) { if (e.why === 'offline') throw e; } if (wide) throw fail('wide'); // the key must not open anything else
      const code = home?.c || Array.from(some(12), x => LETTERS[x & 31]).join(''), k = home?.k || to64(some(32)), salt = some(16), box = await seal(await fromCode(code, salt, ROUNDS), { t: token, k });
      await put('home.json', text.encode(JSON.stringify({ v: 1, n: ROUNDS, salt: to64(salt), box: to64(box) })), f?.sha, token).catch(e => { throw ['noright', 'missing'].includes(e.why) ? fail('noright') : e; }); keep({ t: token, k, c: code });
    },
    async join(code) { if (tidy(code).length !== 12) throw fail('wrong'); const f = await front(''); if (!f) throw fail('notyet'); keep(await lift(f, code)); },
    async fresh() { if (!home) return false; const f = await front(''), h = f && await lift(f, home.c); if (!h || h.t === home.t) return false; keep(h); return true; }, // the owner made a new key: take it over
    async same(code) { return !!home && tidy(code) === home.c; },
    leave() { keep(null); },
    // A PIN: only a slow, salted fingerprint of it is kept, never the PIN.
    async lock(pin, salt = hex(some(12))) { return { salt, print: hex(await stretch(pin, text.encode(salt), 120000, 160)), n: pin.length }; },
    async opens(lock, pin) { return (await this.lock(pin, lock.salt)).print === lock.print; }
  };
})(window);
