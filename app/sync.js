// Saving profiles online: a name and a PIN of digits, checked by Firebase Authentication (which slows down anyone who keeps guessing).
// Each profile has its own place in a Firebase database that only it can read and write. This file talks to Firebase; app.js decides what to save.
// The key below is not a secret: it only says which project to talk to. The PIN itself is never stored anywhere by Affiche.
(function (root) {
  'use strict';
  const AT = root.AFFICHE_SYNC || { key: '', data: '', auth: 'https://identitytoolkit.googleapis.com/v1', token: 'https://securetoken.googleapis.com/v1' };
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  const tidy = name => String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const mail = async name => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('affiche|' + tidy(name)))).slice(0, 32) + '@affiche.app'; // Firebase wants an address: this one is made from the name and no mail ever goes there
  const secret = pin => 'affiche-' + pin;
  const WORDS = { EMAIL_EXISTS: 'taken', INVALID_LOGIN_CREDENTIALS: 'wrong', INVALID_PASSWORD: 'wrong', EMAIL_NOT_FOUND: 'wrong', TOO_MANY_ATTEMPTS_TRY_LATER: 'slow', CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'old', TOKEN_EXPIRED: 'out', INVALID_REFRESH_TOKEN: 'out', USER_NOT_FOUND: 'out', USER_DISABLED: 'out' };
  const fail = why => Object.assign(new Error(why), { why });
  async function ask(url, options) {
    let r; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try { r = await fetch(url, { ...options, signal: stop.signal, cache: 'no-store' }); } catch { throw fail('offline'); } finally { clearTimeout(t); }
    const o = await r.json().catch(() => null); if (r.ok) return o;
    const m = String(o?.error?.message || o?.error || '').split(/[ :]/)[0]; throw fail(WORDS[m] || (r.status === 401 || r.status === 403 ? 'out' : 'failed'));
  }
  const post = (what, body) => ask(`${AT.auth}/accounts:${what}?key=${AT.key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const pass = r => ({ uid: r.localId, refresh: r.refreshToken, id: r.idToken, until: Date.now() + (+r.expiresIn || 3600) * 1000 - 120000 });
  const enter = async (what, name, pin) => pass(await post(what, { email: await mail(name), password: secret(pin), returnSecureToken: true }));
  const live = {}; // the short-lived passes, only in memory
  async function idOf(uid, refresh) {
    if (live[uid]?.until > Date.now()) return live[uid].id;
    const r = await ask(`${AT.token}/token?key=${AT.key}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh) });
    live[uid] = { id: r.id_token, until: Date.now() + (+r.expires_in || 3600) * 1000 - 120000 }; return r.id_token;
  }
  const place = async (s, path = '') => `${AT.data}/u/${s.uid}${path}.json?auth=${encodeURIComponent(await idOf(s.uid, s.refresh))}`;
  const keepPass = p => { live[p.uid] = { id: p.id, until: p.until }; return { uid: p.uid, refresh: p.refresh }; };
  root.Sync = {
    ready: !!(AT.key && AT.data), tidy,
    create: async (name, pin) => keepPass(await enter('signUp', name, pin)),
    signIn: async (name, pin) => keepPass(await enter('signInWithPassword', name, pin)),
    stamp: async s => ask(await place(s, '/at')),
    read: async s => ask(await place(s)),
    write: async (s, changes) => ask(await place(s), { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...changes, at: { '.sv': 'timestamp' } }) }),
    newPin: async (name, old, pin) => { const p = await enter('signInWithPassword', name, old), r = await post('update', { idToken: p.id, password: secret(pin), returnSecureToken: true }); return keepPass(pass({ ...r, localId: p.uid })); },
    erase: async (name, pin) => { const p = await enter('signInWithPassword', name, pin), s = keepPass(p); await ask(await place(s), { method: 'DELETE' }); await post('delete', { idToken: p.id }); delete live[p.uid]; },
    // The PIN on this device: only a slow, salted fingerprint of it is kept, to open the profile without a connection.
    async lock(pin, salt = hex(crypto.getRandomValues(new Uint8Array(12)))) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return { salt, print: hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 120000 }, k, 160)), n: pin.length }; },
    async opens(lock, pin) { return (await this.lock(pin, lock.salt)).print === lock.print; }
  };
})(window);
