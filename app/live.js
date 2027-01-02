/*
  Affiche: live data layer. One global, Live. No dependencies.

  TESTED AGAINST A MOCK SERVER ONLY (live/mock.js), NOT AGAINST THE REAL TMDB OR OMDb.
  Neither service could be reached from the machine this was written on, and no real key was used.
  Endpoints and parameters follow developer.themoviedb.org (read on 30 December 2026). That site does not
  show example answers without signing in, so the shape of the answers comes from general knowledge
  of the API and still has to be confirmed with a real key.

  What the data is, and is not:
  - Popularity is TMDB's own worldwide measure. It is not a platform's own Top 10, so those ranks say
    source:"TMDB popularity".
  - Dates are TMDB release dates (cinema or first broadcast), never the date of arrival on a platform.
    `released` stays null when the API gave no usable date.
  - Availability comes from JustWatch through TMDB. Discover does not tie a platform to an offer type, so a
    list says "on this platform"; Live.details() confirms that it is part of a subscription.
  - TMDB's score is in tmdb.score. `imdb` and `rt` are only ever filled by OMDb.

  The key is kept in localStorage and sent only to the API it belongs to. It is never logged and never
  appears in an error message.

  Fields added to the shared title object:
    live: true, weak, weak_reason, unrated, released_kind, is_new ("film"|"series"|"episodes"|null),
    platforms_checked, tmdb {id, score, votes}, img.poster_large, img.backdrop_large, img.logo, links.tmdb
    from details(): trailerKey, trailer, providers, certification, director, directors, creators, cast,
                    overview, imdb_id, seasons, next_episode, details_at, omdb_error
    from similar(): because {id,title}, because_all [{id,title}]

  Syntax is kept to ES2017 on purpose, for the browser of an old Fire TV stick.
*/
(function (root) {
  "use strict";

  var TMDB_BASE = "https://api.themoviedb.org/3";
  var OMDB_BASE = "https://www.omdbapi.com/";
  var IMAGE_BASE = "https://image.tmdb.org/t/p/";
  var STORE = "affiche.live.";

  var MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
  var LIST_TTL = 6 * HOUR;
  var PARTIAL_TTL = 10 * MINUTE;    // an incomplete list is retried sooner
  var DETAILS_TTL = 7 * DAY;
  var AVAILABILITY_TTL = DAY;
  var SETUP_TTL = 7 * DAY;          // image sizes and provider ids
  var HARD_LIMIT = 90 * DAY;        // older than this is deleted, never shown
  var MAX_DETAILS = 300;
  var MAX_QUERIES = 60;
  var MAX_IDS = 6000;

  var CONCURRENCY = 6;
  var MIN_GAP = 30;                 // ms between starts: at most ~33 a second, TMDB's ceiling is near 40
  var MAX_TRIES = 4;
  var MAX_WAIT = 60000;             // longer waits asked by the server are reported, not sat through
  var NEW_DAYS = 60;

  var PLATFORMS = ["Netflix", "Prime Video", "Disney+", "HBO Max", "Apple TV", "Paramount+", "Canal+", "Arte", "Crunchyroll", "MUBI", "TF1+", "M6+"];
  var FREE = ["Arte", "TF1+", "M6+"]; // paid for by adverts or by the state, not by a subscription

  var ATTRIBUTION = {
    tmdb: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
    tmdb_url: "https://www.themoviedb.org",
    tmdb_logos: "https://www.themoviedb.org/about/logos-attribution",
    justwatch: "Streaming availability data: JustWatch",
    justwatch_url: "https://www.justwatch.com",
    dates: "Dates are TMDB release dates, not the date a title arrived on a platform.",
    popularity: "Popularity is measured by TMDB. It is not the platform's own Top 10."
  };

  // ---------------------------------------------------------------- settings

  var cfg = {
    key: "", keyType: null, omdb: "", region: "FR", language: "en-GB",
    base: TMDB_BASE, omdbBase: OMDB_BASE, pages: 2, timeout: 10000, retryBase: 1000
  };
  var keyProblem = "";

  function LiveError(code, message) {
    var e = new Error(message);
    e.name = "LiveError";
    e.code = code;
    return e;
  }

  // Accepts what people really paste: spaces, line breaks, quotes, "Bearer ...", "api_key=...".
  function readKey(input) {
    var k = String(input == null ? "" : input)
      .replace(/[\s"'\u200b\u200c\u200d\ufeff]/g, "")
      .replace(/^authorization:/i, "").replace(/^bearer/i, "").replace(/^api_?key[=:]/i, "");
    if (!k) return { key: "", type: null, problem: "Paste your TMDB key first." };
    if (/^[0-9a-f]{32}$/i.test(k)) return { key: k, type: "v3", problem: "" };
    if (/^eyJ[\w-]+\.[\w-]+\.[\w-]{20,}$/.test(k)) return { key: k, type: "v4", problem: "" };
    if (/^eyJ/.test(k)) {
      return { key: "", type: null, problem: "That looks like only part of the TMDB read access token. Copy all of it and paste it again." };
    }
    if (/^[0-9a-f]+$/i.test(k)) {
      return { key: "", type: null, problem: "A TMDB API key has 32 characters and this one has " + k.length + ". Check that you copied all of it." };
    }
    return { key: "", type: null, problem: "That does not look like a TMDB key. Copy the API Key or the API Read Access Token from your TMDB settings." };
  }

  function configure(options) {
    var o = options || {}, r;
    if (o.key !== undefined) {
      r = readKey(o.key);
      cfg.key = r.key;
      cfg.keyType = r.type;
      keyProblem = r.problem;
    }
    if (o.omdb !== undefined) cfg.omdb = String(o.omdb || "").replace(/[\s"']/g, "").replace(/^api_?key=/i, "");
    if (o.region) cfg.region = String(o.region).toUpperCase();
    if (o.language) cfg.language = String(o.language);
    if (o.pages) cfg.pages = Math.max(1, Math.min(5, o.pages | 0));
    // For tests. These are never saved.
    if (o.base) cfg.base = String(o.base).replace(/\/+$/, "");
    if (o.omdbBase) cfg.omdbBase = String(o.omdbBase);
    if (o.timeout) cfg.timeout = o.timeout;
    if (o.retryBase) cfg.retryBase = o.retryBase;
    if (o.key !== undefined || o.omdb !== undefined || o.region || o.language) {
      write("config", { key: cfg.key, omdb: cfg.omdb, region: cfg.region, language: cfg.language });
    }
    return settings();
  }

  // Safe to show or log: says that there is a key, never what it is.
  function settings() {
    return {
      hasKey: !!cfg.key, keyType: cfg.keyType, hasOmdb: !!cfg.omdb,
      region: cfg.region, language: cfg.language, problem: keyProblem
    };
  }

  function forget() {
    cfg.key = ""; cfg.keyType = null; cfg.omdb = ""; keyProblem = "";
    allNames().forEach(function (n) { if (n !== "ids") drop(n); }); // ids hold no key, and keep "Enjoyed" matching
    state = freshState();
  }

  // ---------------------------------------------------------------- storage

  var memory = {};
  var disk = (function () {
    try {
      var s = root.localStorage, probe = STORE + "probe";
      s.setItem(probe, "1");
      s.removeItem(probe);
      return s;
    } catch (e) { return null; }
  })();

  function read(name) {
    try {
      var raw = disk ? disk.getItem(STORE + name) : null;
      if (raw == null) raw = memory[name];
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function write(name, value) {
    var raw = JSON.stringify(value), i;
    if (disk) {
      for (i = 0; i < 12; i++) {
        try {
          disk.setItem(STORE + name, raw);
          delete memory[name];
          return;
        } catch (e) {
          if (!evict("d.", 0.5) && !evict("q.", 0)) break; // storage full: oldest details go first
        }
      }
      try { disk.removeItem(STORE + name); } catch (e2) { /* nothing left to do */ }
    }
    memory[name] = raw;
  }

  function drop(name) {
    delete memory[name];
    try { if (disk) disk.removeItem(STORE + name); } catch (e) { /* ignore */ }
  }

  function allNames() {
    var out = Object.keys(memory), i, k;
    if (disk) {
      for (i = 0; i < disk.length; i++) {
        k = disk.key(i);
        if (k && k.indexOf(STORE) === 0) out.push(k.slice(STORE.length));
      }
    }
    return out;
  }

  // Keeps the newest entries of one family (a share if below 1, otherwise a number). Returns how many went.
  function evict(prefix, keep) {
    var list = allNames().filter(function (n) { return n.indexOf(prefix) === 0; });
    if (keep >= 1 && list.length <= keep) return 0;
    list = list.map(function (n) { var v = read(n); return { n: n, at: v && v.at || 0 }; })
      .sort(function (a, b) { return b.at - a.at; });
    var gone = list.slice(keep < 1 ? Math.floor(list.length * keep) : keep);
    gone.forEach(function (x) { drop(x.n); });
    return gone.length;
  }

  function saveEntry(name, data, extra) {
    write(name, Object.assign({ at: Date.now(), data: data }, extra || {}));
  }

  function loadEntry(name) {
    var v = read(name);
    if (!v || !v.at) return null;
    if (Date.now() - v.at > HARD_LIMIT) { drop(name); return null; }
    return v;
  }

  // Everything that changes the answer is part of the name, except the key itself.
  function scope() {
    return cfg.region + "." + cfg.language + (cfg.base === TMDB_BASE ? "" : ".test");
  }

  function ageText(at) {
    var ms = Date.now() - at;
    function n(v, unit) { return v + " " + unit + (v === 1 ? "" : "s") + " ago"; }
    if (!(ms >= MINUTE)) return "just now";
    if (ms < HOUR) return n(Math.floor(ms / MINUTE), "minute");
    if (ms < 2 * DAY) return n(Math.floor(ms / HOUR), "hour");
    return n(Math.floor(ms / DAY), "day");
  }

  // ---------------------------------------------------------------- requests

  var waiting = [], running = 0, pausedUntil = 0, lastStart = 0, shared = {};

  function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  function pump() {
    while (running < CONCURRENCY && waiting.length) {
      running++;
      perform(waiting.shift());
    }
  }

  function perform(job) {
    attempt(job).then(job.ok, job.fail).then(function () { running--; pump(); });
  }

  // Two callers that ask for the same thing at the same time share one request.
  function request(service, path, params, urgent) {
    var id = service + path + "?" + query(params) + (service === "tmdb" ? cfg.key : cfg.omdb);
    if (shared[id]) return shared[id];
    var p = new Promise(function (ok, fail) {
      var job = { service: service, path: path, params: params, ok: ok, fail: fail };
      if (urgent) waiting.unshift(job); else waiting.push(job);
    });
    shared[id] = p;
    function done() { delete shared[id]; }
    p.then(done, done);
    pump();
    return p;
  }

  function tmdb(path, params, urgent) {
    if (!cfg.key) return Promise.reject(LiveError("no_key", keyProblem || "Add your free TMDB key to see live titles."));
    return request("tmdb", path, params || {}, urgent);
  }

  function query(params) {
    return Object.keys(params || {}).filter(function (k) { return params[k] !== undefined && params[k] !== null && params[k] !== ""; })
      .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
  }

  async function attempt(job) {
    var tries = 0, r, wait, slot;
    for (;;) {
      tries++;
      while (pausedUntil > Date.now()) await sleep(pausedUntil - Date.now());
      slot = Math.max(Date.now(), lastStart + MIN_GAP);
      lastStart = slot;
      if (slot > Date.now()) await sleep(slot - Date.now());

      r = await once(job);
      if (r.data) return r.data;
      if (!r.retry || tries >= (r.retry === "rate" ? MAX_TRIES : 3)) throw r.error;

      wait = cfg.retryBase * Math.pow(2, tries - 1) * (1 + Math.random() * 0.25);
      if (r.retry === "rate") {
        // A browser hides Retry-After from another site's page unless that site exposes it; then our own delay applies.
        if (r.after != null) wait = r.after + Math.random() * 100;
        if (wait > MAX_WAIT) {
          throw LiveError("rate", nameOf(job) + " asks to wait " + Math.ceil(wait / MINUTE) + " minutes before trying again.");
        }
        pausedUntil = Math.max(pausedUntil, Date.now() + wait); // every request waits, not only this one
      } else {
        await sleep(wait);
      }
    }
  }

  function nameOf(job) { return job.service === "tmdb" ? "TMDB" : "OMDb"; }
  function noNetwork() { return !!root.navigator && root.navigator.onLine === false; }

  async function once(job) {
    var who = nameOf(job), url, headers = { Accept: "application/json" }, params = Object.assign({}, job.params);
    if (noNetwork()) return { error: LiveError("offline", "You are offline.") };
    if (job.service === "tmdb") {
      if (cfg.keyType === "v4") headers.Authorization = "Bearer " + cfg.key; else params.api_key = cfg.key;
      url = cfg.base + job.path + "?" + query(params);
    } else {
      params.apikey = cfg.omdb;
      url = cfg.omdbBase + "?" + query(params);
    }

    var control = typeof AbortController === "function" ? new AbortController() : null;
    var timedOut = false, timer, status, after, body;
    var clock = new Promise(function (ok, fail) {
      timer = setTimeout(function () { timedOut = true; fail(new Error("timeout")); if (control) control.abort(); }, cfg.timeout);
    });
    try {
      // no-store: with a v3 key the address holds the key, so it must not reach the browser's own cache.
      var res = await Promise.race([fetch(url, {
        headers: headers, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
        signal: control ? control.signal : undefined
      }), clock]);
      status = res.status;
      after = retryAfter(res.headers.get("Retry-After"));
      body = await Promise.race([res.text(), clock]);
    } catch (e) {
      if (timedOut) return { retry: "net", error: LiveError("timeout", who + " took too long to answer. Try again in a moment.") };
      if (noNetwork()) return { error: LiveError("offline", "You are offline.") };
      return { retry: "net", error: LiveError("unreachable", "Could not reach " + who + ". Check your internet connection, and any ad blocker.") };
    } finally { clearTimeout(timer); }

    var data = null;
    try { data = JSON.parse(body); } catch (e2) { /* handled below */ }

    if (status === 429) return { retry: "rate", after: after, error: LiveError("rate", who + " is receiving too many requests. Wait a minute, then try again.") };
    if (status === 401) return { error: job.service === "tmdb" ? refused(data) : omdbRefused(data) };
    if (status === 404) return { error: LiveError("not_found", who + " does not have this title.") };
    if (status >= 500) return { retry: "net", error: LiveError("server", who + " has a problem at the moment. Try again later.") };
    if (status < 200 || status >= 300) return { error: LiveError("request", who + " did not accept this request (code " + status + ").") };
    if (!data || typeof data !== "object") {
      return { error: LiveError("bad_reply", "The answer was not from " + who + ". If you are on public Wi-Fi, open its sign-in page first.") };
    }
    return { data: data };
  }

  function retryAfter(value) {
    if (!value) return null;
    if (/^\s*\d+\s*$/.test(value)) return parseInt(value, 10) * 1000;
    var at = Date.parse(value);
    return isNaN(at) ? null : Math.max(0, at - Date.now());
  }

  function refused(data) { // status codes: developer.themoviedb.org/docs/errors
    var code = data && data.status_code;
    if (code === 10) return LiveError("bad_key", "TMDB has suspended this key. Look at the API page in your TMDB settings.");
    if (code === 31 || code === 32) return LiveError("bad_key", "TMDB has not opened this account yet. Check your email for its confirmation message.");
    return LiveError("bad_key", "That key was refused by TMDB. Check that you copied all of it.");
  }

  function omdbRefused(data) {
    if (/limit/i.test(data && data.Error || "")) return LiveError("omdb_limit", "Today's OMDb requests are used up. Rotten Tomatoes scores come back tomorrow.");
    return LiveError("omdb_key", "That key was refused by OMDb. Check that you copied all of it, and that you opened the link in its email.");
  }

  // ---------------------------------------------------------------- setup: image sizes and provider ids

  var images = null;

  async function setupImages() {
    var name = "images" + (cfg.base === TMDB_BASE ? "" : ".test"), hit, c;
    if (images && images.name === name) return images;
    hit = loadEntry(name);
    if (hit && Date.now() - hit.at < SETUP_TTL) { images = hit.data; return images; }
    try {
      c = (await tmdb("/configuration", {})).images || {};
      images = {
        name: name, base: c.secure_base_url || IMAGE_BASE,
        poster: c.poster_sizes || [], backdrop: c.backdrop_sizes || [], logo: c.logo_sizes || []
      };
      saveEntry(name, images);
    } catch (e) {
      if (e.code === "bad_key" || e.code === "no_key" || !hit) throw e;
      images = hit.data;
    }
    return images;
  }

  function image(kind, size, path) {
    if (!path) return null;
    var sizes = images && images[kind] || [];
    if (sizes.length && sizes.indexOf(size) < 0) size = "original";
    return (images && images.base || IMAGE_BASE) + size + path;
  }

  function plain(s) {
    s = String(s || "");
    if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return s.toLowerCase().replace(/\+/g, " plus ").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  }

  // Subscriptions only. "Amazon Video", "Canal VOD", "Netflix Kids" and the "... Amazon Channel" resales do not match.
  var TIER = "( (basic|essential|standard|premium))?( with ads)?$";
  var PATTERNS = {
    "Netflix": new RegExp("^netflix" + TIER),
    "Prime Video": new RegExp("^(amazon )?prime video" + TIER),
    "Disney+": new RegExp("^disney plus" + TIER),
    "HBO Max": new RegExp("^(hbo max|max)" + TIER),
    "Apple TV": /^apple tv plus$/,
    "Paramount+": new RegExp("^paramount plus" + TIER),
    "Canal+": /^(my ?)?canal plus$/,
    "Arte": /^arte( tv)?$/,
    "Crunchyroll": /^crunchyroll$/,
    "MUBI": /^mubi$/,
    "TF1+": /^tf1( plus)?$/,
    "M6+": /^(6play|m6 plus)$/
  };

  // "Apple TV" was the name of Apple's shop and is now also the name of the subscription. Discover mixes in
  // rentals, so a bare "Apple TV" counts only if the shop is listed under its own name, or it is not the shop's id.
  function platformOf(provider, bareApple) {
    var n = plain(provider && provider.provider_name), i;
    for (i = 0; i < PLATFORMS.length; i++) if (PATTERNS[PLATFORMS[i]].test(n)) return PLATFORMS[i];
    if (n === "apple tv" && (bareApple || (provider.provider_id && provider.provider_id !== 2))) return "Apple TV";
    return null;
  }

  function matchProviders(list) {
    var out = {}, bare = list.some(function (p) { return plain(p.provider_name) === "apple tv store"; });
    list.forEach(function (p) {
      var platform = platformOf(p, bare);
      if (!platform) return;
      out[platform] = out[platform] || [];
      if (out[platform].indexOf(p.provider_id) < 0) out[platform].push(p.provider_id);
    });
    return out;
  }

  async function setupProviders() {
    var name = "providers." + scope(), hit = loadEntry(name), lists, found;
    if (hit && Date.now() - hit.at < SETUP_TTL) return hit.data;
    try {
      lists = await Promise.all(["movie", "tv"].map(function (k) {
        return tmdb("/watch/providers/" + k, { watch_region: cfg.region, language: cfg.language });
      }));
      found = matchProviders((lists[0].results || []).concat(lists[1].results || []));
      if (!Object.keys(found).length) throw LiveError("no_providers", "TMDB lists none of these platforms for " + cfg.region + ".");
      saveEntry(name, found);
      return found;
    } catch (e) {
      if (hit && e.code !== "bad_key" && e.code !== "no_key") return hit.data;
      throw e;
    }
  }

  // ---------------------------------------------------------------- TMDB item to title object

  var GENRES = {
    28: ["Action"], 12: ["Adventure"], 16: ["Animation"], 35: ["Comedy"], 80: ["Crime"], 99: ["Documentary"],
    18: ["Drama"], 10751: ["Family"], 14: ["Fantasy"], 36: ["History"], 27: ["Horror"], 10402: ["Music"],
    9648: ["Mystery"], 10749: ["Romance"], 878: ["Sci-fi"], 53: ["Thriller"], 10752: ["War"], 37: ["Western"],
    10759: ["Action", "Adventure"], 10762: ["Family"], 10765: ["Sci-fi", "Fantasy"], 10768: ["War", "Political"]
  };
  var NOT_FICTION = [10763, 10764, 10766, 10767]; // news, reality, soap, talk: not what this app suggests
  // Exact TMDB keywords for the genres that TMDB itself does not have. Read by details().
  var KEYWORDS = {
    "biography": "Biopic", "heist": "Heist", "satire": "Satire", "political satire": "Satire", "sports": "Sport",
    "period drama": "Period", "politics": "Political", "political thriller": "Political"
  };

  function genresOf(list, keywords) {
    var out = [], late = [];
    function add(to, g) { if (out.indexOf(g) < 0 && late.indexOf(g) < 0) to.push(g); }
    (keywords || []).forEach(function (k) { var g = KEYWORDS[String(k).toLowerCase()]; if (g) add(out, g); });
    var said = " " + (keywords || []).join(" ").toLowerCase() + " ", magic = /magic|wizard|witch|dragon|sword|fairy|vampire|demon|mytholog|supernatural/.test(said), science = /space|alien|robot|future|science fiction|time travel|dystopia|artificial intelligence|android|spaceship/.test(said);
    (list || []).forEach(function (id) {
      if (id === 10765 && magic !== science) return add(out, magic ? "Fantasy" : "Sci-fi"); // TMDB has one genre for both
      (GENRES[id] || []).forEach(function (g) { add(g === "Drama" ? late : out, g); }); // "Drama" says least, so it goes last
    });
    return out.concat(late).slice(0, 3);
  }

  function forKids(ids) { return ids.indexOf(10762) >= 0 || (ids.indexOf(16) >= 0 && ids.indexOf(10751) >= 0); }

  function moodsOf(genres, type, minutes) {
    function has() { for (var i = 0; i < arguments.length; i++) if (genres.indexOf(arguments[i]) >= 0) return true; return false; }
    var out = [], dark = has("Crime", "Thriller", "Horror", "Mystery", "War");
    function add(m) { if (out.length < 2 && out.indexOf(m) < 0) out.push(m); }
    var brief = minutes ? (type === "film" ? minutes <= 105 : minutes <= 45) : false;
    var lengthy = !!minutes && type === "film" && minutes >= 150;
    if (has("Family")) add("Family");
    if (lengthy && has("Action", "Adventure", "Fantasy", "Sci-fi", "War", "History", "Western")) add("Epic");
    if (has("Comedy", "Satire")) add("Laugh");
    if (!dark && has("Comedy", "Romance", "Animation", "Family") && (brief || (!minutes && !has("Drama")))) add("Easy watch");
    if (has("Thriller", "Horror", "Heist") || (has("Crime") && has("Mystery", "Action"))) add("Edge of your seat");
    if (has("Adventure", "Fantasy", "War") || (has("Sci-fi", "Action") && !out.length)) add("Epic");
    if (has("Documentary", "History", "Political", "Biopic")) add("Make me think");
    if (has("Drama", "Romance", "Music", "Sport", "Period")) add("Feel something");
    if (has("Crime")) add("Edge of your seat");
    if (!out.length && genres.length) add("Easy watch");
    return out;
  }

  // Weak titles are marked, never removed. A brand new title with few votes is "unrated", not weak.
  function judge(score, votes, date) {
    var recent = !!date && Date.now() - Date.parse(date) < NEW_DAYS * DAY;
    var r = { weak: false, weak_reason: null, unrated: false };
    if (votes >= 20 && score < 6) { r.weak = true; r.weak_reason = "low score"; }
    else if (votes < 30 && recent) r.unrated = true;
    else if (votes < 30) { r.weak = true; r.weak_reason = "few votes"; }
    return r;
  }

  function shorten(text, max) {
    var words = String(text || "").trim().split(/\s+/), cut, end;
    if (words.length <= max) return words.join(" ");
    cut = words.slice(0, max).join(" ");
    end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    if (end > cut.length * 0.4) return cut.slice(0, end + 1);
    return cut.replace(/[\s,;:.-]+$/, "") + "\u2026";
  }

  // The same title keeps the same id for ever, so what was enjoyed is found again.
  var ids = null, taken = null, idsChanged = false;

  function slugFor(key, title, year, type) {
    if (!ids) {
      ids = read("ids") || {};
      taken = {};
      Object.keys(ids).forEach(function (k) { taken[ids[k]] = k; });
    }
    if (ids[key]) return ids[key];
    var base = plain(String(title).replace(/[&+]/g, " ")).replace(/ /g, "-").slice(0, 60).replace(/-+$/, "") || key;
    var tries = [base, base + "-" + (year || "undated"), base + "-" + (year || "undated") + "-" + type, base + "-" + key], i = 0;
    while (i < 3 && taken[tries[i]]) i++;
    ids[key] = tries[i];
    taken[tries[i]] = key;
    idsChanged = true;
    return tries[i];
  }

  function saveIds() {
    if (!idsChanged) return;
    var keys = Object.keys(ids);
    if (keys.length > MAX_IDS) keys.slice(0, keys.length - MAX_IDS).forEach(function (k) { delete taken[ids[k]]; delete ids[k]; });
    write("ids", ids);
    idsChanged = false;
  }

  function isDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d : null; }
  function day(ms) {
    var d = new Date(ms);
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function lang() { return cfg.language.split("-")[0].toLowerCase(); }
  function keyOf(t) { return t && t.tmdb && t.tmdb.id ? t.type + "-" + t.tmdb.id : null; }
  function kind(type) { return type === "film" ? "movie" : "tv"; }
  function isPoor(item) { return (item.genre_ids || []).some(function (g) { return NOT_FICTION.indexOf(g) >= 0; }); }

  // Links that only need the TMDB id.
  function linksFor(type, id) {
    return {
      trailer: null, rt: null, imdb: null,
      letterboxd: type === "film" ? "https://letterboxd.com/tmdb/" + id : null,
      trakt: "https://trakt.tv/search/tmdb/" + id + "?id_type=" + (type === "film" ? "movie" : "show"),
      tmdb: "https://www.themoviedb.org/" + kind(type) + "/" + id
    };
  }

  function makeTitle(item, type) {
    var film = type === "film";
    var title = (film ? item.title : item.name) || (film ? item.original_title : item.original_name);
    if (!item.id || !title) return null;
    var original = film ? item.original_title : item.original_name;
    var date = isDate(film ? item.release_date : item.first_air_date);
    var old = date ? Date.now() - Date.parse(date) : -1, recent = old >= 0 && old <= (NEW_DAYS + 1) * DAY;
    var year = date ? +date.slice(0, 4) : null;
    var genres = genresOf(item.genre_ids), votes = item.vote_count || 0, score = Math.round((item.vote_average || 0) * 10) / 10;
    var links = linksFor(type, item.id), poster = item.poster_path, back = item.backdrop_path;
    return Object.assign({
      id: slugFor(type + "-" + item.id, title, year, type),
      title: title,
      title_fr: item.original_language === "fr" && original && original !== title ? original : null,
      type: type, year: year, season: null, platforms: [], platforms_checked: false,
      // For a series the list only gives the date of the very first episode: right for a new series, wrong for an old one.
      released: film || recent ? date : null,
      released_kind: "TMDB release date",
      is_new: recent ? type : null,
      genres: genres, moods: moodsOf(genres, type, null), runtime: null, minutes: null,
      synopsis: shorten(item.overview, 60),
      why: null, kids: forKids(item.genre_ids || []),
      rt: null, imdb: null, ranks: [], setting: "",
      links: links,
      img: poster || back ? {
        poster: image("poster", "w342", poster), poster_large: image("poster", "w500", poster),
        backdrop: image("backdrop", "w780", back), backdrop_large: image("backdrop", "w1280", back), logo: null
      } : null,
      tmdb: { id: item.id, score: score, votes: votes },
      live: true, sources: [links.tmdb], checked: day(Date.now())
    }, judge(score, votes, date));
  }

  // Saved lists leave out everything that can be worked out again, which makes them about half the size.
  function slim(t) {
    var c = Object.assign({}, t);
    ["links", "sources", "live", "released_kind", "setting", "rt", "imdb", "runtime", "minutes"].forEach(function (k) { delete c[k]; });
    if (t.img) c.img = [t.img.poster, t.img.backdrop];
    Object.keys(c).forEach(function (k) { if (c[k] === null || c[k] === false) delete c[k]; });
    return c;
  }

  function full(c) {
    var t = Object.assign({
      title_fr: null, year: null, season: null, platforms_checked: false, released: null, released_kind: "TMDB release date",
      is_new: null, runtime: null, minutes: null, why: null, rt: null, imdb: null, setting: "", img: null,
      weak: false, weak_reason: null, unrated: false, live: true, kids: false
    }, c);
    t.links = linksFor(t.type, t.tmdb.id);
    t.sources = [t.links.tmdb];
    if (c.img) {
      t.img = {
        poster: c.img[0], poster_large: c.img[0] && c.img[0].replace("/w342/", "/w500/"),
        backdrop: c.img[1], backdrop_large: c.img[1] && c.img[1].replace("/w780/", "/w1280/"), logo: null
      };
    }
    return t;
  }

  // ---------------------------------------------------------------- load

  function freshState() { return { fetchedAt: 0, source: null, offline: false, refreshing: false, message: "", warnings: [] }; }
  var state = freshState(), refresh = null, watchers = [];

  function status() {
    return Object.assign({}, settings(), state, { warnings: state.warnings.slice(), age: state.fetchedAt ? ageText(state.fetchedAt) : null });
  }

  // Answers at once from the saved list if there is one. An old list is renewed behind the scenes and given to onUpdate.
  async function load(options) {
    var o = options || {}, hit = loadEntry("list." + scope()), age;
    if (hit && !o.force) {
      age = Date.now() - hit.at;
      state.fetchedAt = hit.at; state.source = "cache"; state.warnings = hit.warnings || [];
      state.offline = noNetwork(); state.message = "";
      if (state.offline) state.message = "You are offline. Showing the list saved " + ageText(hit.at) + ".";
      if (age >= 0 && age < (hit.partial ? PARTIAL_TTL : LIST_TTL)) return hit.data.map(full);
      if (!cfg.key) { state.message = "Showing the list saved " + ageText(hit.at) + ". Add your TMDB key to renew it."; return hit.data.map(full); }
      renew(o.onProgress).then(function (list) { if (o.onUpdate) o.onUpdate(list, status()); },
        function (e) { fallBack(hit, e); if (o.onError) o.onError(e, status()); });
      return hit.data.map(full);
    }
    try {
      return await renew(o.onProgress);
    } catch (e) {
      if (!hit) { state.message = e.message; throw e; }
      fallBack(hit, e);
      return hit.data.map(full);
    }
  }

  function fallBack(hit, e) {
    state.fetchedAt = hit.at; state.source = "cache";
    state.offline = e.code === "offline" || e.code === "unreachable" || e.code === "timeout";
    state.message = e.message + " Showing the list saved " + ageText(hit.at) + ".";
  }

  function renew(onProgress) {
    if (onProgress) watchers.push(onProgress);
    if (refresh) return refresh;
    state.refreshing = true;
    refresh = fetchLists(function (p) {
      watchers.forEach(function (f) { try { f(p); } catch (e) { /* the page's own problem */ } });
    });
    function done() { refresh = null; watchers = []; state.refreshing = false; }
    refresh.then(done, done);
    return refresh;
  }

  async function fetchLists(progress) {
    var store = "list." + scope(), region = cfg.region, language = cfg.language, pages = cfg.pages;
    progress({ done: 0, total: 0, label: "Connecting to TMDB" });
    await setupImages();
    var providers = await setupProviders();
    var today = day(Date.now()), since = day(Date.now() - NEW_DAYS * DAY);
    var warnings = [], jobs = [];

    PLATFORMS.forEach(function (platform) {
      if (!providers[platform]) { if (PLATFORMS.indexOf(platform) < 8) warnings.push(platform + " is not in TMDB's list for " + region + "."); return; }
      var common = {
        language: language, sort_by: "popularity.desc", include_adult: "false",
        watch_region: region, with_watch_providers: providers[platform].join("|"),
        // Arte is free to watch, so its titles are not "flatrate".
        with_watch_monetization_types: FREE.indexOf(platform) >= 0 ? "flatrate|free|ads" : "flatrate"
      };
      var tv = Object.assign({ without_genres: NOT_FICTION.join(",") }, common), p;
      function job(type, group, extra, page) {
        jobs.push({
          platform: platform, type: type, group: group,
          path: "/discover/" + kind(type), params: Object.assign({}, type === "film" ? common : tv, extra, { page: page })
        });
      }
      for (p = 1; p <= pages; p++) { job("film", "popular", {}, p); job("series", "popular", {}, p); }
      job("film", "new", { "primary_release_date.gte": since, "primary_release_date.lte": today }, 1);
      job("series", "new", { "first_air_date.gte": since, "first_air_date.lte": today }, 1);
      job("series", "episodes", { "air_date.gte": since, "air_date.lte": today }, 1); // new episodes of an older series
    });
    ["film", "series"].forEach(function (type) {
      jobs.push({ platform: null, type: type, group: "trending", path: "/trending/" + kind(type) + "/week", params: { language: language } });
    });

    var done = 0, failed = [], fatal = null;
    await Promise.all(jobs.map(function (j) {
      return tmdb(j.path, j.params).then(function (r) { j.results = r.results || []; }, function (e) {
        if (e.code === "bad_key" || e.code === "no_key") fatal = e;
        failed.push({ job: j, error: e });
      }).then(function () {
        done++;
        progress({ done: done, total: jobs.length, label: j.platform || "Trending this week" });
      });
    }));
    if (fatal) throw fatal;
    if (failed.length > jobs.length / 2) throw failed[0].error;
    if (failed.length) {
      var missing = [];
      failed.forEach(function (f) { var n = f.job.platform || "Trending"; if (missing.indexOf(n) < 0) missing.push(n); });
      warnings.push("Some lists did not load: " + missing.join(", ") + ".");
    }

    var pool = {}, heat = {}, seen = {}, shown = {};
    jobs.forEach(function (j) { // the pages of one platform are in order, so the position simply counts up
      if (!j.results || !j.platform) return;
      var where = j.platform + j.type;
      j.results.forEach(function (item) {
        if (isPoor(item)) return;
        var k = j.type + "-" + item.id, t = pool[k];
        if (!t) {
          t = makeTitle(item, j.type);
          if (!t) return;
          pool[k] = t;
          heat[k] = item.popularity || 0;
        }
        if (t.platforms.indexOf(j.platform) < 0) t.platforms.push(j.platform);
        if (j.group === "popular" && !seen[where + k]) {
          seen[where + k] = true;
          shown[where] = (shown[where] || 0) + 1;
          t.ranks.push({ platform: j.platform, list: j.type, pos: shown[where], source: "TMDB popularity" });
        }
        if (j.group === "episodes" && !t.is_new) t.is_new = "episodes";
      });
    });
    // Trending names no platform. It only adds a rank to titles already known to be on one.
    jobs.forEach(function (j) {
      if (j.group !== "trending" || !j.results) return;
      j.results.forEach(function (item, i) {
        var t = pool[j.type + "-" + item.id];
        if (t) t.ranks.push({ platform: "All", list: j.type, pos: i + 1, source: "TMDB trending this week" });
      });
    });

    function best(t) { return t.ranks.reduce(function (m, r) { return Math.min(m, r.pos); }, 999); }
    var list = Object.keys(pool).map(function (k) {
      pool[k].platforms.sort(byPlatform);
      return { t: pool[k], b: best(pool[k]), h: heat[k] };
    }).sort(function (a, b) { return a.b - b.b || b.h - a.h; }).map(function (x) { return x.t; });

    saveIds();
    saveEntry(store, list.map(slim), { partial: failed.length > 0, warnings: warnings });
    state.fetchedAt = Date.now(); state.source = "network"; state.offline = false; state.message = ""; state.warnings = warnings;
    return list;
  }

  function byPlatform(a, b) { return PLATFORMS.indexOf(a) - PLATFORMS.indexOf(b); }

  // ---------------------------------------------------------------- details

  function same(a, b) { return !!a && plain(a) === plain(b); }

  // Titles from the snapshot have no TMDB id: found by IMDb id, else by exact title and year.
  async function identify(t) {
    if (t.tmdb && t.tmdb.id) return t.tmdb.id;
    var film = t.type === "film", m = /(tt\d{6,})/.exec(t.links && t.links.imdb || ""), r, hit, params;
    if (m) {
      r = await tmdb("/find/" + m[1], { external_source: "imdb_id", language: cfg.language }, true);
      hit = ((film ? r.movie_results : r.tv_results) || [])[0];
    }
    if (!hit) {
      params = { query: t.title, language: cfg.language, include_adult: "false" };
      if (t.year) params[film ? "primary_release_year" : "first_air_date_year"] = t.year;
      r = await tmdb("/search/" + kind(t.type), params, true);
      hit = (r.results || []).filter(function (x) {
        return [x.title, x.name, x.original_title, x.original_name].some(function (n) { return same(n, t.title) || (t.title_fr && same(n, t.title_fr)); });
      })[0];
    }
    if (!hit) throw LiveError("not_found", "TMDB does not have this title.");
    t.tmdb = { id: hit.id, score: Math.round((hit.vote_average || 0) * 10) / 10, votes: hit.vote_count || 0 };
    return hit.id;
  }

  // Changes t itself, and returns it.
  async function details(t, options) {
    var o = options || {}, id, name, hit;
    id = await identify(t);
    name = "d." + scope() + "." + t.type + "-" + id;
    hit = loadEntry(name);
    if (hit && !o.force) {
      apply(t, hit.data);
      t.details_at = hit.at;
      if (Date.now() - hit.at < DETAILS_TTL) {
        if (cfg.omdb && !hit.data.omdb_done && hit.data.imdb_id) { // the OMDb key was added later, or failed last time
          await addScores(hit.data);
          write(name, hit);
          apply(t, hit.data);
        }
        return t;
      }
      if (cfg.key) {
        fetchDetails(t.type, id, name).then(function (p) { apply(t, p); t.details_at = Date.now(); if (o.onUpdate) o.onUpdate(t); },
          function () { /* the saved version stays */ });
      }
      return t;
    }
    try {
      apply(t, await fetchDetails(t.type, id, name));
      t.details_at = Date.now();
    } catch (e) {
      if (!hit) throw e;
      apply(t, hit.data);
      t.details_at = hit.at;
    }
    return t;
  }

  async function fetchDetails(type, id, name) {
    var film = type === "film", more, trailer, patch;
    var langs = [lang(), "en", "fr"].filter(function (x, i, a) { return a.indexOf(x) === i; });
    await setupImages();
    var d = await tmdb("/" + kind(type) + "/" + id, {
      language: cfg.language,
      append_to_response: ["videos", "external_ids", "images", "watch/providers", "credits", "translations", "keywords", "recommendations",
        film ? "release_dates" : "content_ratings"].join(","),
      include_image_language: langs.concat("null").join(","),
      include_video_language: langs.join(",") // documented for series only; for films the second request below makes up for it
    }, true);
    trailer = pickTrailer(d.videos && d.videos.results, langs);
    if (!trailer && cfg.language !== "en-US") {
      try {
        more = await tmdb("/" + kind(type) + "/" + id + "/videos", { language: "en-US" }, true);
        trailer = pickTrailer(more.results, langs);
      } catch (e) { /* no trailer is not a failure */ }
    }
    patch = readDetails(d, type, trailer);
    if (cfg.omdb && patch.imdb_id) await addScores(patch);
    evict("d.", MAX_DETAILS - 1);
    saveEntry(name, patch);
    return patch;
  }

  // Order: a language the viewer reads, a trailer before a teaser, official before not, the viewer's language, the newest.
  function pickTrailer(list, langs) {
    var good = (list || []).filter(function (v) {
      return v && v.site === "YouTube" && /^[\w-]{6,20}$/.test(v.key || "") && (v.type === "Trailer" || v.type === "Teaser");
    }).map(function (v) {
      var r = langs.indexOf(v.iso_639_1);
      return { v: v, foreign: r < 0 ? 1 : 0, teaser: v.type === "Trailer" ? 0 : 1, fan: v.official ? 0 : 1, lang: r < 0 ? 9 : r, at: v.published_at || "" };
    }).sort(function (a, b) {
      return a.foreign - b.foreign || a.teaser - b.teaser || a.fan - b.fan || a.lang - b.lang || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
    });
    if (!good.length) return null;
    var x = good[0].v;
    return { key: x.key, name: x.name || "Trailer", language: x.iso_639_1 || null, official: !!x.official, type: x.type };
  }

  function readProviders(all) {
    var here = all && all.results && all.results[cfg.region], platforms = [];
    function names(k) {
      return (here && here[k] || []).map(function (p) { return p.provider_name; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
    }
    function add(k, only) {
      (here && here[k] || []).forEach(function (p) {
        var n = platformOf(p, k === "flatrate"); // a subscription offer cannot come from Apple's shop
        if (n && (!only || n === only) && platforms.indexOf(n) < 0) platforms.push(n);
      });
    }
    add("flatrate"); FREE.forEach(function (p) { add("free", p); add("ads", p); });
    return {
      platforms: platforms.sort(byPlatform),
      offers: {
        region: cfg.region, link: here && here.link || null, // the page to send people to: TMDB asks for this, it holds the real links
        subscription: names("flatrate"), free: names("free"), ads: names("ads"), rent: names("rent"), buy: names("buy"),
        attribution: ATTRIBUTION.justwatch
      }
    };
  }

  function certificateOf(d, type) {
    var block = type === "film" ? d.release_dates : d.content_ratings, order = [3, 2, 4, 1, 5, 6], best;
    var here = (block && block.results || []).filter(function (r) { return r.iso_3166_1 === cfg.region; })[0];
    if (!here) return null;
    if (type !== "film") return here.rating || null;
    best = (here.release_dates || []).filter(function (r) { return r.certification; })
      .sort(function (a, b) { return order.indexOf(a.type) - order.indexOf(b.type); })[0];
    return best ? best.certification : null;
  }

  function names(list) { return list.map(function (x) { return x.name; }).filter(Boolean); }

  // The best liked poster without any lettering.
  function textless(posters) {
    var x = (posters || []).filter(function (i) { return !i.iso_639_1; }).sort(function (a, b) { return (b.vote_average || 0) - (a.vote_average || 0) || (b.vote_count || 0) - (a.vote_count || 0); })[0];
    return x ? x.file_path : null;
  }

  function readDetails(d, type, trailer) {
    var film = type === "film", today = day(Date.now()), p = {}, title = film ? d.title : d.name;
    var translations = d.translations && d.translations.translations || [];
    function translated(language, country, field) {
      var hits = translations.filter(function (x) { return x.iso_639_1 === language && x.data && x.data[field]; });
      var hit = hits.filter(function (x) { return x.iso_3166_1 === country; })[0] || hits[0];
      return hit ? hit.data[field] : "";
    }
    function named(language, country) { // a title only counts in the country itself: Quebec has its own, and an empty one means that the original title is used
      var hit = translations.filter(function (x) { return x.iso_639_1 === language && x.iso_3166_1 === country; })[0]; return hit && hit.data && hit.data[film ? "title" : "name"] || "";
    }
    p.tongue = d.original_language || null;
    var fr = named("fr", "FR") ||
      (d.original_language === "fr" ? (film ? d.original_title : d.original_name) : "");
    p.title_fr = fr && fr !== title ? fr : null;
    p.overview = d.overview || translated(lang(), "", "overview") || translated("en", "US", "overview") || "";
    p.local = {}; // the title and the story in the other languages of the page
    [["fr", "FR"], ["es", "ES"], ["de", "DE"]].forEach(function (l) { var n = named(l[0], l[1]) || (d.original_language === l[0] ? (film ? d.original_title : d.original_name) : ""), o = translated(l[0], l[1], "overview"); if ((n && n !== title) || o) p.local[l[0]] = [n && n !== title ? n : 0, shorten(o, 48) || 0]; });
    p.score = Math.round((d.vote_average || 0) * 10) / 10;
    p.votes = d.vote_count || 0;

    if (film) {
      p.minutes = d.runtime || null;
      p.runtime = d.runtime ? (d.runtime >= 60 ? Math.floor(d.runtime / 60) + "h" + (d.runtime % 60 ? " " + d.runtime % 60 + "m" : "") : d.runtime + "m") : null;
      p.season = null;
      p.released = p.date = isDate(d.release_date);
    } else {
      var aired = (d.seasons || []).filter(function (s) { return s.season_number > 0 && s.air_date && s.air_date <= today; })
        .sort(function (a, b) { return b.season_number - a.season_number; });
      var last = d.last_episode_to_air, current = aired[0];
      if (last && last.season_number > 0) current = aired.filter(function (s) { return s.season_number === last.season_number; })[0] || current;
      p.season = current ? current.season_number : null;
      p.released = current ? isDate(current.air_date) : null;
      p.runtime = current && current.episode_count ? current.episode_count + (current.episode_count === 1 ? " episode" : " episodes") : null;
      p.minutes = (d.episode_run_time || [])[0] || (last && last.runtime) || null;
      p.date = isDate(d.first_air_date);
      p.seasons = d.number_of_seasons || null;
      p.next_episode = d.next_episode_to_air ? isDate(d.next_episode_to_air.air_date) : null;
    }
    p.year = p.date ? +p.date.slice(0, 4) : null;

    p.genres = genresOf((d.genres || []).map(function (g) { return g.id; }), names(d.keywords && (d.keywords.keywords || d.keywords.results) || []));
    p.moods = moodsOf(p.genres, type, p.minutes);
    if (window.Taste) p.tags = window.Taste.tags(names(d.keywords && (d.keywords.keywords || d.keywords.results) || []), d.overview, p.genres); // small themes, for the viewer types
    p.kids = forKids((d.genres || []).map(function (g) { return g.id; }));
    p.rel = (d.recommendations && d.recommendations.results || []).slice(0, 20).map(function (x) { return x.id; }); // people who liked this also liked

    p.trailer = trailer;
    p.trailerKey = trailer ? trailer.key : null;
    p.imdb_id = d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || null;
    p.certification = certificateOf(d, type);
    var crew = d.credits && d.credits.crew || [], cast = d.credits && d.credits.cast || [];
    p.directors = film ? names(crew.filter(function (c) { return c.job === "Director"; })).slice(0, 3) : [];
    p.director = p.directors.join(", ") || null;
    p.creators = film ? [] : names(d.created_by || []).slice(0, 3);
    p.cast = cast.slice(0, 6).map(function (c) { return { name: c.name, character: c.character || null }; });

    if (d["watch/providers"]) {
      var w = readProviders(d["watch/providers"]);
      p.providers = w.offers;
      p.platforms = w.platforms;
    }

    var logos = d.images && d.images.logos || [], logo = null;
    [lang(), "en", null, "fr"].forEach(function (x) { if (!logo) logo = logos.filter(function (i) { return (i.iso_639_1 || null) === x; })[0]; });
    p.img = {
      poster: image("poster", "w342", d.poster_path), poster_large: image("poster", "w500", d.poster_path),
      backdrop: image("backdrop", "w780", d.backdrop_path), backdrop_large: image("backdrop", "w1280", d.backdrop_path),
      clean: image("poster", "w780", textless(d.images && d.images.posters)),
      logo: logo ? image("logo", "w500", logo.file_path.replace(/\.svg$/i, ".png")) : null, // TMDB also serves its svg logos as png
      logoR: logo ? logo.aspect_ratio || (logo.width && logo.height ? logo.width / logo.height : null) : null
    };
    return p;
  }

  // Fills a title in place. On snapshot titles, what is already there (own synopsis, scores, arrival date) is kept.
  function apply(t, p) {
    var id = t.tmdb.id, l = linksFor(t.type, id), links = t.links = t.links || {};
    if (p.local) t.local = p.local;
    ["runtime", "minutes", "season", "title_fr", "year"].forEach(function (k) { if (p[k] != null && (t.live || t[k] == null)) t[k] = p[k]; });
    ["trailer", "providers", "certification", "director", "directors", "creators", "cast", "overview", "imdb_id", "seasons", "next_episode", "kids", "rel", "tags", "tongue"].forEach(function (k) {
      if (p[k] !== undefined) t[k] = p[k];
    });
    if (p.trailerKey || !t.trailerKey) t.trailerKey = p.trailerKey;
    if (!t.synopsis) t.synopsis = shorten(p.overview, 60);
    if (t.live) {
      t.released = p.released;
      if (p.genres.length) { t.genres = p.genres; t.moods = p.moods; }
      Object.assign(t, judge(p.score, p.votes, p.date));
    } else {
      if (!t.genres || !t.genres.length) t.genres = p.genres;
      if (!t.moods || !t.moods.length) t.moods = p.moods;
    }
    t.tmdb = { id: id, score: p.score, votes: p.votes };
    if (p.platforms) {
      // An empty answer does not erase what a list said; platforms_checked:false tells the page that it is unconfirmed.
      t.platforms_checked = p.platforms.length > 0 || !(t.platforms && t.platforms.length);
      if (p.platforms.length || !t.platforms) t.platforms = p.platforms.slice();
    }
    if (p.img.poster || p.img.backdrop || p.img.logo) {
      t.img = t.img || { poster: null, poster_large: null, backdrop: null, backdrop_large: null, logo: null };
      Object.keys(p.img).forEach(function (k) { if (p.img[k]) t.img[k] = p.img[k]; });
    }
    if (p.trailerKey) links.trailer = "https://www.youtube.com/watch?v=" + p.trailerKey;
    if (p.imdb_id) links.imdb = "https://www.imdb.com/title/" + p.imdb_id;
    links.letterboxd = links.letterboxd || l.letterboxd;
    links.trakt = links.trakt || l.trakt;
    links.tmdb = l.tmdb;
    if (p.rt != null) t.rt = p.rt;
    if (p.imdb != null) t.imdb = p.imdb;
    t.omdb_error = p.omdb_error || null;
    return t;
  }

  // OMDb only adds scores. When it fails, the title is still complete without them.
  async function addScores(p) {
    try {
      var d = await request("omdb", "", { i: p.imdb_id }, true), hit;
      if (d.Response === "False") {
        if (/key|limit/i.test(d.Error || "")) throw omdbRefused(d);
        p.omdb_done = true; // OMDb simply does not know this title
        return;
      }
      hit = (d.Ratings || []).filter(function (r) { return r.Source === "Rotten Tomatoes"; })[0];
      p.rt = hit && /^\d+%$/.test(hit.Value) ? parseInt(hit.Value, 10) : null;
      p.imdb = /^\d+(\.\d+)?$/.test(d.imdbRating || "") ? parseFloat(d.imdbRating) : null;
      p.omdb_done = true;
      delete p.omdb_error;
    } catch (e) { p.omdb_error = e.message; }
  }

  // ---------------------------------------------------------------- search and similar

  // Saved answer if fresh; otherwise ask, and fall back on an old saved answer when the network fails.
  async function remembered(name, make) {
    var store = "q." + scope() + "." + name, hit = loadEntry(store), list;
    if (hit && Date.now() - hit.at < LIST_TTL) return hit.data.map(full);
    try {
      list = await make();
    } catch (e) {
      if (hit) return hit.data.map(full);
      throw e;
    }
    evict("q.", MAX_QUERIES - 1);
    saveIds();
    saveEntry(store, list.map(slim));
    return list;
  }

  // Search and recommendations do not say where a title can be watched. Platforms come from the saved list,
  // then from TMDB for the first `max` titles: one request each.
  async function addPlatforms(titles, max) {
    var known = {}, list = loadEntry("list." + scope()), book = read("where." + scope()) || {}, now = Date.now(), changed = false;
    (list ? list.data : []).forEach(function (t) { known[keyOf(t)] = t.platforms; });
    await Promise.all(titles.map(function (t, i) {
      var k = keyOf(t), saved = book[k];
      if (known[k]) t.platforms = known[k].slice();
      if (saved && now - saved[0] < AVAILABILITY_TTL) { t.platforms = saved[1].slice(); t.platforms_checked = true; return null; }
      if (i >= max) return null;
      return tmdb("/" + kind(t.type) + "/" + t.tmdb.id + "/watch/providers", {}, true).then(function (r) {
        t.platforms = readProviders(r).platforms;
        t.platforms_checked = true;
        book[k] = [now, t.platforms];
        changed = true;
      }, function () { /* stays unchecked */ });
    }));
    if (changed) {
      Object.keys(book).sort(function (a, b) { return book[b][0] - book[a][0]; }).slice(800).forEach(function (k) { delete book[k]; });
      write("where." + scope(), book);
    }
    return titles;
  }

  function number(value, fallback) { return typeof value === "number" ? value : fallback; }

  // {availability: n} also asks where the first n results can be watched. Off by default, so typing stays quick.
  async function search(q, options) {
    var text = String(q || "").trim(), max = number(options && options.availability, 0);
    if (!text) return [];
    return remembered("search." + max + "." + text.toLowerCase().slice(0, 80), async function () {
      await setupImages();
      var r = await tmdb("/search/multi", { query: text, language: cfg.language, include_adult: "false", page: 1 }, true);
      return addPlatforms((r.results || []).filter(function (x) { return x.media_type === "movie" || x.media_type === "tv"; })
        .map(function (x) { return makeTitle(x, x.media_type === "movie" ? "film" : "series"); }).filter(Boolean), max);
    });
  }

  // {from: 8} enjoyed titles used, {availability: 20} titles checked for France, {limit: 60} titles returned.
  async function similar(enjoyed, options) {
    var o = options || {}, max = number(o.availability, 20), liked = (enjoyed || []).filter(Boolean), used = liked.slice(0, number(o.from, 8));
    if (!used.length) return [];
    return remembered("similar." + max + "." + liked.map(function (t) { return t.id; }).join(",").slice(0, 600), async function () {
      var found = {}, errors = [], answered = 0;
      await setupImages();
      await Promise.all(used.map(async function (t) {
        try {
          var id = await identify(t);
          var r = await tmdb("/" + kind(t.type) + "/" + id + "/recommendations", { language: cfg.language, page: 1 }, true);
          answered++;
          (r.results || []).forEach(function (item, i) {
            var k = t.type + "-" + item.id, made;
            if (isPoor(item)) return;
            if (!found[k]) {
              made = makeTitle(item, t.type);
              if (!made) return;
              found[k] = { t: made, from: [], pos: 99 };
            }
            found[k].from.push({ id: t.id, title: t.title, pos: i });
            found[k].pos = Math.min(found[k].pos, i);
          });
        } catch (e) { errors.push(e); }
      }));
      if (!answered) throw errors[0];
      liked.forEach(function (t) { var k = keyOf(t); if (k) delete found[k]; });
      return addPlatforms(Object.keys(found).map(function (k) { return found[k]; })
        .sort(function (a, b) { return (a.t.weak ? 1 : 0) - (b.t.weak ? 1 : 0) || b.from.length - a.from.length || a.pos - b.pos; })
        .slice(0, number(o.limit, 60)).map(function (x) {
          x.from.sort(function (a, b) { return a.pos - b.pos; });
          x.t.because_all = x.from.map(function (f) { return { id: f.id, title: f.title }; });
          x.t.because = x.t.because_all[0];
          return x.t;
        }), max);
    });
  }

  // ---------------------------------------------------------------- test

  // ---------------------------------------------------------------- what is coming

  // Network numbers on TMDB. Each one is checked by name before it is used, so a wrong number is dropped, not trusted.
  var NETWORKS = [["Netflix", 213, /^netflix/i], ["Prime Video", 1024, /prime|amazon/i], ["Disney+", 2739, /^disney/i], ["HBO Max", 49, /^hbo/i],
    ["HBO Max", 3186, /max/i], ["Apple TV", 2552, /^apple/i], ["Paramount+", 4330, /^paramount/i], ["Canal+", 285, /canal/i], ["Arte", 1628, /^arte/i]];
  var MARKS = NETWORKS.concat([["Crunchyroll", 1112, /^crunchyroll/i], ["TF1+", 290, /^tf1/i], ["M6+", 712, /^m6/i]]); // for their logo only
  // The digital date of a film carries a note such as "Netflix". A film without one is for sale or rent, not on a subscription.
  var NOTES = [["Netflix", /netflix/i], ["Prime Video", /prime video|amazon/i], ["Disney+", /disney/i], ["HBO Max", /hbo|\bmax\b/i], ["Apple TV", /apple/i],
    ["Paramount+", /paramount/i], ["Canal+", /canal/i], ["Arte", /\barte\b/i]];
  var WORLDWIDE = ["Netflix", "Prime Video", "Apple TV", "Disney+"]; // their own films open everywhere on the same day

  // The platforms' own logos, as TMDB keeps them. Checked by name like above; a platform without one keeps its name in letters.
  async function logos() {
    var name = "logos", hit = loadEntry(name), out = {};
    if (hit && Date.now() - hit.at < SETUP_TTL) return hit.data;
    await setupImages();
    await Promise.all(MARKS.filter(function (n) { return n[1] !== 49; }).map(function (n) { // 49 is HBO, the channel
      return tmdb("/network/" + n[1], {}).then(function (r) {
        if (n[2].test(r.name || "") && r.logo_path) out[n[0]] = image("logo", /\.svg$/i.test(r.logo_path) ? "original" : "w185", r.logo_path);
      }, function () { /* letters will do */ });
    }));
    if (Object.keys(out).length) saveEntry(name, out);
    return out;
  }

  // Pictures for a title that has no details yet.
  async function pictures(t) {
    var langs = [lang(), "en", null, "fr"], d, logo = null;
    await setupImages();
    d = await tmdb("/" + kind(t.type) + "/" + t.tmdb.id + "/images", { include_image_language: "en,null,fr" });
    langs.forEach(function (x) { if (!logo) logo = (d.logos || []).filter(function (i) { return (i.iso_639_1 || null) === x; })[0]; });
    if (!logo || !t.img) return t;
    t.img.logo = image("logo", "w500", logo.file_path.replace(/\.svg$/i, ".png"));
    t.img.logoR = logo.aspect_ratio || (logo.width && logo.height ? logo.width / logo.height : null);
    return t;
  }

  async function upcoming(options) {
    var o = options || {}, from = day(Date.now() + DAY), to = day(Date.now() + (o.days || 150) * DAY), language = cfg.language, found = {}, jobs = [];
    await setupImages();
    function keep(t, date, platform, season, note) {
      var k = t.type + "-" + t.tmdb.id, old = found[k];
      if (old && old.date <= date) { if (old.date === date && old.platforms.indexOf(platform) < 0) old.platforms.push(platform); return; }
      var c = Object.assign({}, t, { id: "next-" + slugFor(k, t.title, t.year, t.type) + (season > 1 ? "-s" + season : ""), date: date, season: season || null, platforms: [platform], ranks: [], released: null, is_new: null, note: note || null });
      found[k] = c;
    }
    var nets = (await Promise.all(NETWORKS.map(function (n) {
      return tmdb("/network/" + n[1], {}).then(function (r) { return n[2].test(r.name || "") ? n : null; }, function (e) { if (e.code === "bad_key" || e.code === "no_key") throw e; return null; });
    }))).filter(Boolean);
    nets.forEach(function (n) {
      jobs.push(tmdb("/discover/tv", { language: language, with_networks: n[1], "air_date.gte": from, "air_date.lte": to, sort_by: "popularity.desc", without_genres: NOT_FICTION.join(",") }).then(function (r) {
        return Promise.all((r.results || []).filter(function (x) { return !isPoor(x); }).slice(0, 20).map(function (item) {
          return tmdb("/tv/" + item.id, { language: language }).then(function (d) {
            var next = d.next_episode_to_air, t;
            if (!next || next.episode_number !== 1 || !isDate(next.air_date) || next.air_date < from || next.air_date > to) return; // the first episode of a season, nothing else
            t = makeTitle(Object.assign({}, item, { overview: d.overview || item.overview }), "series");
            if (t) keep(t, next.air_date, n[0], next.season_number, null);
          });
        }));
      }));
    });
    [cfg.region, "US"].forEach(function (region) {
      [1, 2, 3].forEach(function (page) {
        jobs.push(tmdb("/discover/movie", { language: language, region: region, with_release_type: "4", "release_date.gte": from, "release_date.lte": to, sort_by: "popularity.desc", include_adult: "false", page: page }).then(function (r) {
          return Promise.all((r.results || []).filter(function (x) { return !isPoor(x); }).map(function (item) {
            return tmdb("/movie/" + item.id + "/release_dates", {}).then(function (d) {
              var hit = null;
              (d.results || []).forEach(function (c) {
                if (c.iso_3166_1 !== cfg.region && c.iso_3166_1 !== "US") return;
                (c.release_dates || []).forEach(function (x) {
                  var date = String(x.release_date || "").slice(0, 10), p = x.type === 4 && NOTES.filter(function (n) { return n[1].test(x.note || ""); })[0];
                  if (!p || !isDate(date) || date < from || date > to) return;
                  if (c.iso_3166_1 !== cfg.region && WORLDWIDE.indexOf(p[0]) < 0) return;
                  if (!hit || c.iso_3166_1 === cfg.region) hit = { date: date, platform: p[0] };
                });
              });
              var t = hit && makeTitle(item, "film");
              if (t) keep(t, hit.date, hit.platform, null, null);
            });
          }));
        }));
      });
    });
    var results = await Promise.all(jobs.map(function (j) { return j.then(function () { return null; }, function (e) { return e; }); })), errors = results.filter(Boolean);
    if (errors.length > jobs.length / 2) throw errors[0];
    saveIds();
    return Object.keys(found).map(function (k) { return found[k]; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  async function test() {
    var out = { ok: false, message: "", keyType: cfg.keyType };
    if (!cfg.key) { out.message = keyProblem || "Paste your TMDB key first."; return out; }
    try {
      await tmdb("/configuration", {}, true);
      out.ok = true;
      out.message = "Connected to TMDB.";
    } catch (e) { out.message = e.message; out.code = e.code; }
    if (out.ok && cfg.omdb) {
      try {
        var d = await request("omdb", "", { i: "tt0111161" }, true);
        if (d.Response === "False") throw omdbRefused(d);
        out.omdb = { ok: true, message: "Connected to OMDb." };
      } catch (e2) {
        out.omdb = { ok: false, message: e2.message, code: e2.code };
        out.message += " " + e2.message;
      }
    }
    return out;
  }

  var kept = read("config");
  if (kept && kept.key) configure({ key: kept.key, omdb: kept.omdb || "", region: kept.region, language: kept.language });

  root.Live = {
    configure: configure, settings: settings, test: test, load: load, details: details, search: search, similar: similar, upcoming: upcoming, logos: logos, pictures: pictures,
    status: status, forget: forget, ageText: ageText, PLATFORMS: PLATFORMS.slice(), ATTRIBUTION: ATTRIBUTION,
    _: { readKey: readKey, matchProviders: matchProviders, genresOf: genresOf, moodsOf: moodsOf, pickTrailer: pickTrailer, judge: judge, shorten: shorten, retryAfter: retryAfter }
  };
})(typeof window !== "undefined" ? window : this);
