"use strict";
/* ================================================================
   THE BUILT-IN EXCHANGE RATES, used the first time the app is opened with no connection.
   After that the app keeps the newest rates it has fetched. asOf and source are for both figures.
   ================================================================ */
const BUILT_IN = {
  vndPerAud: 16870.37,          // dong for 1 Australian dollar
  vndPerMxn: 1302.16,           // dong for 1 Mexican peso
  asOf: "2026-12-30T03:00:00Z",
  source: "currencyrate.today and XE"
};

/* ===== PURE LOGIC START (no page access in this block; tested with node) ===== */
const Pure = (() => {
  const RATE_MIN = 1000, RATE_MAX = 100000, DAY = 86400000;
  const MXN_MIN = 100, MXN_MAX = 10000;          // dong for 1 Mexican peso
  const MAX_DONG_DIGITS = 12, MAX_AUD_INT_DIGITS = 7, STALE_DAYS = 3;
  const SAMPLE = {vnd: "50000", aud: "10"};

  const commas = s => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const formatInt = n => commas(String(Math.round(n)));

  /* A stored or built-in rate: {vndPerAud, asOf, source}. Returns a clean copy or null. */
  function cleanRate(r, now) {
    if (!r || typeof r !== "object") return null;
    const v = r.vndPerAud;
    if (typeof v !== "number" || !Number.isFinite(v) || v < RATE_MIN || v > RATE_MAX) return null;
    if (typeof r.asOf !== "string") return null;
    const t = Date.parse(r.asOf);
    if (!Number.isFinite(t) || t > now + DAY) return null;
    const source = typeof r.source === "string" ? r.source.slice(0, 60) : "";
    return {vndPerAud: v, asOf: new Date(t).toISOString(), source};
  }
  const okMxn = v => typeof v === "number" && Number.isFinite(v) && v >= MXN_MIN && v <= MXN_MAX;
  /* The peso part of a stored document, of the built-in rate or of the cache: {vndPerMxn, asOf, source}.
     Judged apart from the A$ figure, so that one bad number never spoils the other. Returns a clean copy or null. */
  function cleanMxn(r, now) {
    if (!r || typeof r !== "object" || !okMxn(r.vndPerMxn) || typeof r.asOf !== "string") return null;
    const t = Date.parse(r.asOf);
    if (!Number.isFinite(t) || t > now + DAY) return null;
    const source = typeof r.source === "string" ? r.source.slice(0, 60) : "";
    return {vndPerMxn: r.vndPerMxn, asOf: new Date(t).toISOString(), source};
  }
  /* The peso rate to keep in the cache after a stored document arrives: the document's if it has a good one,
     otherwise the one we already had, with its own date. */
  function keepMxn(cached, doc, now) { return cleanMxn(doc, now) || cleanMxn(cached, now); }
  /* The market peso rate in use: the newest good one of the built-in and the cached stored one. Null if neither is good. */
  function chooseMxn(builtIn, cached, now) {
    const b = cleanMxn(builtIn, now), c = cleanMxn(cached, now);
    if (!b || !c) return c || b;
    return Date.parse(c.asOf) > Date.parse(b.asOf) ? c : b;
  }
  /* The user's own rate: {vndPerAud, setAt}. */
  function cleanOwn(o, now) {
    const r = cleanRate(o && {vndPerAud: o.vndPerAud, asOf: o.setAt, source: ""}, now);
    return r ? {vndPerAud: r.vndPerAud, setAt: r.asOf} : null;
  }
  /* What the user typed in the rate box. Returns a number or null. */
  function parseRateInput(text) {
    let s = String(text == null ? "" : text).trim().replace(/[\s,]/g, "");
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");   // 16.908 written the Vietnamese way
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const v = Number(s);
    return Number.isFinite(v) && v >= RATE_MIN && v <= RATE_MAX ? v : null;
  }
  function marketRate(builtIn, stored, now) {
    const s = cleanRate(stored, now);
    return s && Date.parse(s.asOf) > Date.parse(builtIn.asOf) ? s : {...builtIn};
  }
  function chooseRate(builtIn, stored, own, now) {
    const o = cleanOwn(own, now);
    if (o) return {kind: "own", vndPerAud: o.vndPerAud, asOf: o.setAt, source: "Your own rate"};
    return {kind: "market", ...marketRate(builtIn, stored, now)};
  }

  function ageDays(asOf, now) { return Math.max(0, Math.floor((now - Date.parse(asOf)) / DAY)); }
  function shortDate(iso, now, timeZone) {
    const d = new Date(iso), opt = {day: "numeric", month: "short"};
    if (timeZone) opt.timeZone = timeZone;
    const y = z => new Intl.DateTimeFormat("en-AU", {year: "numeric", ...(timeZone ? {timeZone} : {})}).format(z);
    if (y(d) !== y(new Date(now))) opt.year = "numeric";
    return new Intl.DateTimeFormat("en-AU", opt).format(d);
  }
  /* The line on the main screen. mxn is the peso rate from chooseMxn; without one the line is about A$ alone.
     The note always carries a date or an age, never "live", and is honest about both dates: an old peso rate,
     or one more than a day apart from the A$ rate, is named. */
  function rateLine(rate, now, timeZone, mxn) {
    const main = "A$1 = " + formatInt(rate.vndPerAud) + " dong";
    const date = shortDate(rate.asOf, now, timeZone);
    const old = iso => now - Date.parse(iso) > STALE_DAYS * DAY;
    const own = rate.kind === "own", stale = !own && old(rate.asOf);
    if (!mxn) {
      if (own) return {main, note: "your own rate, set " + date, stale: false};
      return stale
        ? {main, note: "rate from " + date + ", " + ageDays(rate.asOf, now) + " days old", stale}
        : {main, note: "rate from " + date, stale};
    }
    const peso = "MX$1 = " + formatInt(mxn.vndPerMxn) + " dong";
    const mStale = old(mxn.asOf), mDate = shortDate(mxn.asOf, now, timeZone);
    const lag = Date.parse(rate.asOf) - Date.parse(mxn.asOf);          // how much older the peso rate is
    if (own) return {main, peso, stale: mStale, note: "your own A$ rate, set " + date + ", " +
      (mStale ? "peso rate is " + ageDays(mxn.asOf, now) + " days old" : "peso rate from " + mDate)};
    if (Math.abs(lag) <= DAY && stale === mStale) return stale
      ? {main, peso, stale, note: "rates from " + date + ", " + ageDays(rate.asOf, now) + " days old"}
      : {main, peso, stale, note: "rates from " + date};
    const a = stale ? "A$ rate is " + ageDays(rate.asOf, now) + " days old" : "A$ rate from " + date;
    const m = mStale ? "peso rate is " + ageDays(mxn.asOf, now) + " days old"
      : lag > DAY ? "peso rate is older, from " + mDate : "peso rate from " + mDate;
    return {main, peso, stale: stale || mStale || lag > DAY, note: a + ", " + m};
  }

  function parseEntry(entry) { const n = Number(entry); return entry && Number.isFinite(n) ? n : 0; }
  /* vndPerAud is the rate in use (market or the user's own). vndPerMxn is always the market peso rate:
     pesos come from the dong figure, so from A$ it is A$ to dong at the rate in use, then dong to pesos.
     mxn is null when there is no good peso rate. */
  function convert(entry, dir, vndPerAud, vndPerMxn) {
    const amount = parseEntry(entry);
    const r = dir === "aud" ? {aud: amount, dong: Math.round(amount * vndPerAud + 1e-6)} : {dong: amount, aud: amount / vndPerAud};
    r.mxn = okMxn(vndPerMxn) ? r.dong / vndPerMxn : null;
    return r;
  }
  /* A$ with 2 decimals. Tiny amounts say "less than". */
  function formatAud(aud) {
    if (aud > 0 && aud < 0.005) return {pre: "less than", num: "0.01"};
    const cents = Math.round(aud * 100 + 1e-7);
    const whole = Math.floor(cents / 100), c = cents % 100;
    return {pre: "", num: commas(String(whole)) + "." + (c < 10 ? "0" : "") + c};
  }
  function audText(aud) { const f = formatAud(aud); return (f.pre ? f.pre + " " : "") + "A$" + f.num; }
  /* Pesos with 2 decimals up to 99,999.99, whole pesos above that. Tiny amounts say "less than". */
  function formatMxn(mxn) {
    const f = formatAud(mxn);
    if (f.pre || Math.round(mxn * 100 + 1e-7) <= 9999999) return f;
    return {pre: "", num: formatInt(mxn)};
  }
  function mxnText(mxn) { const f = formatMxn(mxn); return (f.pre ? f.pre + " " : "") + "MX$" + f.num; }
  /* What a screen reader hears for a result from convert: both figures, units in words. */
  function spokenResult(dir, r) {
    const a = formatAud(r.aud);
    const first = dir === "aud" ? formatInt(r.dong) + " dong" : (a.pre ? a.pre + " " : "") + a.num + " Australian dollars";
    if (r.mxn == null) return first;
    const m = formatMxn(r.mxn);
    return first + ", " + (m.pre ? m.pre + " " : "") + m.num + " Mexican pesos";
  }
  /* The amount as typed, with commas. */
  function formatEntry(entry, dir) {
    if (!entry) return "0";
    if (dir !== "aud") return commas(entry);
    const i = entry.indexOf(".");
    return i < 0 ? commas(entry) : commas(entry.slice(0, i)) + entry.slice(i);
  }
  /* Which note colour suits this many dong. */
  function noteTier(dong) {
    if (!(dong > 0)) return "50";
    return dong < 14142 ? "10" : dong < 31623 ? "20" : dong < 70711 ? "50" : dong < 141421 ? "100" : dong < 316228 ? "200" : "500";
  }

  function audFromCents(cents) {
    return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
  }
  /* One key press. state = {dir, entry, fresh}; fresh means the example amount is showing. */
  function pressKey(state, key) {
    const {dir} = state;
    const base = state.fresh ? "" : state.entry;
    const set = entry => ({dir, entry, fresh: false});
    if (key === "swap") { const d = dir === "vnd" ? "aud" : "vnd"; return {dir: d, entry: SAMPLE[d], fresh: true}; }
    if (key === "clear") return set("");
    if (key === "back") return set(state.entry.slice(0, -1));
    if (/^[0-9]$/.test(key)) {
      if (dir === "vnd") {
        if (base === "" && key === "0") return set("");
        return base.length >= MAX_DONG_DIGITS ? set(base) : set(base + key);
      }
      const dot = base.indexOf(".");
      if (dot >= 0) return base.length - dot > 2 ? set(base) : set(base + key);
      if (base === "0") return set(key);
      return base.length >= MAX_AUD_INT_DIGITS ? set(base) : set(base + key);
    }
    if (key === "000") {
      if (dir !== "vnd" || base === "") return set(base);
      return base.length + 3 > MAX_DONG_DIGITS ? set(base) : set(base + "000");
    }
    if (key === ".") {
      if (dir !== "aud" || base.includes(".")) return set(base);
      return set((base || "0") + ".");
    }
    if (key.startsWith("add:")) {
      const n = Number(key.slice(4));
      if (!Number.isFinite(n) || n <= 0) return set(base);
      if (dir === "vnd") {
        const total = parseEntry(base) + n;
        return String(total).length > MAX_DONG_DIGITS ? set(base) : set(String(total));
      }
      const cents = Math.round(parseEntry(base) * 100) + n * 100;
      return String(Math.floor(cents / 100)).length > MAX_AUD_INT_DIGITS ? set(base) : set(audFromCents(cents));
    }
    return state;
  }

  /* Pasted text such as "50k", "1.500.000 đ", "A$12.50". Returns an entry or null. */
  function parsePaste(text, dir) {
    let s = String(text == null ? "" : text).trim().toLowerCase();
    if (!s || s.length > 40) return null;
    if (dir === "aud") {
      s = s.replace(/aud|a\$|\$|[\s,]/g, "");
      if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
      const cents = Math.round(Number(s) * 100 + 1e-7);
      return String(Math.floor(cents / 100)).length > MAX_AUD_INT_DIGITS ? null : audFromCents(cents);
    }
    s = s.replace(/vnd|vnđ|dong|đồng|₫|đ|\s/g, "");
    let mult = 1;
    const m = s.match(/(k|tr|m)$/);
    if (m) { mult = m[1] === "k" ? 1e3 : 1e6; s = s.slice(0, -m[1].length); }
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
    let n;
    if (mult > 1 && /^\d+[.,]\d+$/.test(s)) n = Number(s.replace(",", ".")) * mult;        // 1.5tr, 2,5k
    else if (mult === 1 && /^\d+[.,]\d{1,2}$/.test(s)) n = Number(s.replace(",", "."));     // 50000.00
    else n = Number(s.replace(/[.,]/g, "")) * mult;                                         // 1.500.000
    n = Math.round(n);
    if (!Number.isFinite(n) || n < 0 || String(n).length > MAX_DONG_DIGITS) return null;
    return n === 0 ? "" : String(n);
  }

  /* Saved state from a reload. Returns a safe state or null. */
  function cleanState(d) {
    if (!d || (d.dir !== "vnd" && d.dir !== "aud") || typeof d.entry !== "string") return null;
    const ok = d.dir === "vnd" ? /^([1-9]\d{0,11})?$/.test(d.entry) : /^(\d{1,7}(\.\d{0,2})?)?$/.test(d.entry);
    return ok ? {dir: d.dir, entry: d.entry, fresh: d.fresh === true} : null;
  }


  /* ---- rates fetched by the app ---- */
  const HOUR = 3600000, JUMP = 0.10, AGREE = 0.02, BACKUP_AFTER = 2 * DAY;
  const FAIL_WAIT = [60000, 5 * 60000, 15 * 60000, HOUR];      // pause after 1, 2, 3, 4+ failures in a row
  const SRC_FIRST = "currency-api", SRC_BACKUP = "ExchangeRate-API (backup)";
  /* A date without a time, "2026-12-29", kept as noon UTC of that day so that it shows as the same day in most time zones. */
  function noonUtc(day) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const t = Date.parse(day + "T12:00:00Z");
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day ? new Date(t).toISOString() : null;
  }
  const isDayOnly = r => !!r && r.source === SRC_FIRST && /T12:00:00\.000Z$/.test(r.asOf);
  const inverse = x => typeof x === "number" && Number.isFinite(x) && x > 0 ? 1 / x : NaN;
  /* What a source said: {aud: {vndPerAud, asOf, source} or null, mxn: {vndPerMxn, asOf, source} or null}, or null if neither
     figure is good. Each figure passes the same range and date rules as any stored rate, apart from the other. */
  function reading(vndPerAud, vndPerMxn, asOf, source, now) {
    const aud = cleanRate({vndPerAud, asOf, source}, now), mxn = cleanMxn({vndPerMxn, asOf, source}, now);
    return aud || mxn ? {aud, mxn} : null;
  }
  /* First source: {"date":"2026-12-29","vnd":{"aud":5.9e-05,"mxn":0.00076,...}}; dong for A$1 is 1 / vnd.aud. */
  function readFirst(json, now) {
    if (!json || typeof json !== "object" || !json.vnd || typeof json.vnd !== "object") return null;
    const asOf = noonUtc(json.date);
    return asOf ? reading(inverse(json.vnd.aud), inverse(json.vnd.mxn), asOf, SRC_FIRST, now) : null;
  }
  /* Backup source, base AUD: {"result":"success","time_last_update_unix":1766966551,"rates":{"VND":..,"MXN":..}};
     dong for a peso is VND / MXN. */
  function readBackup(json, now) {
    if (!json || typeof json !== "object" || json.result !== "success" || !json.rates || typeof json.rates !== "object") return null;
    const u = json.time_last_update_unix;
    if (typeof u !== "number" || !Number.isFinite(u) || u <= 0 || u > 1e11) return null;
    const vnd = json.rates.VND, mx = json.rates.MXN, num = x => typeof x === "number" && Number.isFinite(x) && x > 0;
    return reading(num(vnd) ? vnd : NaN, num(vnd) && num(mx) ? vnd / mx : NaN, new Date(u * 1000).toISOString(), SRC_BACKUP, now);
  }
  const apart = (a, b) => Math.abs(a - b) / b;
  /* One figure (key is "vndPerAud" or "vndPerMxn"). last is the last good rate, a and b are what the first source and
     the backup said (either may be null). A figure more than 10% away from the last good one counts only when the other
     source agrees with it within 2%. Of the figures that count the newest wins, and only if it is newer than the last
     good one. Returns the rate to take, or null to keep the last good one. */
  function pickNew(last, a, b, key) {
    const counts = (x, other) => !!x && (!last || apart(x[key], last[key]) <= JUMP || (!!other && apart(x[key], other[key]) <= AGREE));
    const A = counts(a, b) ? a : null, B = counts(b, a) ? b : null;
    const best = A && B ? (Date.parse(B.asOf) > Date.parse(A.asOf) ? B : A) : A || B;
    return best && (!last || Date.parse(best.asOf) > Date.parse(last.asOf)) ? best : null;
  }
  /* Is the backup needed after the first source answered with r (null if it failed)? Yes if a figure is missing,
     if its date is more than 2 days old, or if a figure jumped and needs a second opinion. */
  function needBackup(r, lastAud, lastMxn, now) {
    if (!r || !r.aud || !r.mxn) return true;
    if (now - Date.parse(r.aud.asOf) > BACKUP_AFTER) return true;
    return (!!lastAud && apart(r.aud.vndPerAud, lastAud.vndPerAud) > JUMP) || (!!lastMxn && apart(r.mxn.vndPerMxn, lastMxn.vndPerMxn) > JUMP);
  }
  /* The fetch diary: {okAt, failAt, fails, backupAt}, times in ms. */
  function cleanMeta(m) {
    const t = x => typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0;
    const o = m && typeof m === "object" ? m : {};
    return {okAt: t(o.okAt), failAt: t(o.failAt), fails: Math.min(99, Math.floor(t(o.fails))), backupAt: t(o.backupAt)};
  }
  /* When the app may look again by itself: an hour after a success, a growing pause after failures.
     A diary from the future (the clock was changed) never blocks. */
  function nextCheckAt(meta, now) {
    const m = cleanMeta(meta);
    if (m.okAt > now || m.failAt > now) return 0;
    if (m.failAt > m.okAt) return m.failAt + FAIL_WAIT[Math.min(Math.max(m.fails, 1), FAIL_WAIT.length) - 1];
    return m.okAt ? m.okAt + HOUR : 0;
  }
  const backupAllowed = (meta, now) => { const m = cleanMeta(meta); return m.backupAt > now || now - m.backupAt >= HOUR; };
  /* The plain sentence after "Check for new rates". outcome is "new", "same", "offline" or "failed". */
  function checkText(outcome, asOf, now, timeZone) {
    const d = shortDate(asOf, now, timeZone);
    if (outcome === "new") return "New rates, from " + d + ".";
    if (outcome === "same") return "Rates are from " + d + ", the newest there are.";
    if (outcome === "offline") return "No connection. Using the rates from " + d + ".";
    return "Couldn’t reach the rate service. Using the rates from " + d + ".";
  }

  /* ---- the sky colour of each note, by day and by night: the same values as --s10 to --s500 in app.css,
     for the browser's own bar (theme-color) ---- */
  const SKY = {day: {10: "#7B5408", 20: "#265BA1", 50: "#A5295F", 100: "#236835", 200: "#9C3D20", 500: "#096573"},
    night: {10: "#4E3605", 20: "#183B67", 50: "#6A1B3D", 100: "#164222", 200: "#632714", 500: "#06414A"}};
  function skyColor(note, night) { const t = night ? SKY.night : SKY.day; return t[note] || t[50]; }

  /* ---- install help. What to offer: "none", "prompt" (the browser gave us an install prompt, Android Chrome),
     "ios-safari" (tap Share, then Add to Home Screen) or "ios-other" (open in Safari first). ---- */
  function installMode(e) {
    if (!e || e.standalone || e.dismissed) return "none";
    if (e.canPrompt) return "prompt";
    const ua = String(e.ua || "");
    const ios = /iPad|iPhone|iPod/.test(ua) || (e.platform === "MacIntel" && e.touchPoints > 1);
    if (!ios) return "none";
    const safari = /Safari\//.test(ua) && /Version\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|YaBrowser|FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|WhatsApp/.test(ua);
    return safari ? "ios-safari" : "ios-other";
  }

  return {HOUR, FAIL_WAIT, SRC_FIRST, SRC_BACKUP, noonUtc, isDayOnly, readFirst, readBackup, pickNew, needBackup, cleanMeta,
    nextCheckAt, backupAllowed, checkText, SKY, skyColor, installMode,
    SAMPLE, RATE_MIN, RATE_MAX, MXN_MIN, MXN_MAX, commas, formatInt, cleanRate, cleanMxn, keepMxn, chooseMxn, cleanOwn,
    parseRateInput, marketRate, chooseRate, ageDays, shortDate, rateLine, parseEntry, convert, formatAud, audText,
    formatMxn, mxnText, spokenResult, formatEntry, noteTier, pressKey, parsePaste, cleanState};
})();
/* ===== PURE LOGIC END ===== */


/* ===== RATE KEEPER START (no page access in this block: fetch, clock, storage and "online" are handed in; tested with node) =====
   Holds the last good rates, and fetches new ones.
   env = {fetch, now(), load(key), save(key, value), online(), builtIn, timeoutMs} */
function makeRateKeeper(env) {
  const KEY_STORED = "dong-aud:stored-rate", KEY_MXN = "dong-aud:stored-mxn", KEY_META = "dong-aud:fetch";
  /* the same daily data from two hosts, then a second, independent source */
  const URL_FIRST = ["https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/vnd.min.json",
    "https://latest.currency-api.pages.dev/v1/currencies/vnd.min.json"];
  const URL_BACKUP = "https://open.er-api.com/v6/latest/AUD";
  const TIMEOUT = env.timeoutMs > 0 ? env.timeoutMs : 10000, MANUAL_GAP = 60000;

  let stored = Pure.cleanRate(env.load(KEY_STORED), env.now());
  let storedMxn = Pure.cleanMxn(env.load(KEY_MXN), env.now());   // kept apart, with its own date
  let meta = Pure.cleanMeta(env.load(KEY_META));
  let busy = null;

  /* the market rates in use: the newest good ones of the built-in and the stored */
  function market() {
    const now = env.now();
    return {aud: Pure.marketRate(env.builtIn, stored, now), mxn: Pure.chooseMxn(env.builtIn, storedMxn, now)};
  }

  /* One request, given up after 10 seconds. Never cached: the first source lets browsers keep its answer for a week. */
  async function getJson(url) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) {} no(new Error("timeout")); }, TIMEOUT); });
    try {
      const res = await Promise.race([env.fetch(url, {cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: ctl ? ctl.signal : undefined}), late]);
      if (!res || !res.ok) throw new Error("http");
      return await Promise.race([res.json(), late]);
    } finally { clearTimeout(timer); }
  }

  async function run(manual) {
    const before = market();
    const done = status => ({status, asOf: market().aud.asOf});
    let now = env.now();
    if (!env.online()) return done("offline");
    if (!manual && now < Pure.nextCheckAt(meta, now)) return done("wait");
    if (manual && meta.okAt > meta.failAt && meta.okAt <= now && now - meta.okAt < MANUAL_GAP) return done("same");

    let first = null, backup = null;
    for (const url of URL_FIRST) {
      try { first = Pure.readFirst(await getJson(url), env.now()); } catch (e) { first = null; }
      if (first) break;
    }
    /* the backup limits requests: only when it is needed, and at most once an hour */
    now = env.now();
    if (Pure.needBackup(first, before.aud, before.mxn, now) && Pure.backupAllowed(meta, now)) {
      meta.backupAt = now;
      try { backup = Pure.readBackup(await getJson(URL_BACKUP), env.now()); } catch (e) { backup = null; }
    }
    now = env.now();
    if (!first && !backup) {
      meta.failAt = now; meta.fails = Math.min(99, meta.fails + 1);
      env.save(KEY_META, meta);
      return done("failed");
    }
    const a = Pure.pickNew(before.aud, first && first.aud, backup && backup.aud, "vndPerAud");
    const m = Pure.pickNew(before.mxn, first && first.mxn, backup && backup.mxn, "vndPerMxn");
    if (a) { stored = a; env.save(KEY_STORED, a); }
    if (m) { storedMxn = m; env.save(KEY_MXN, m); }
    meta.okAt = now; meta.fails = 0;
    env.save(KEY_META, meta);
    return done(a || m ? "new" : "same");
  }

  /* Look for new rates. manual = the user asked, so the hourly pause doesn't apply. Never throws.
     Resolves to {status, asOf}: "new", "same", "offline", "failed", or "wait" (too soon to look again). */
  function check(manual) {
    if (!busy) busy = run(!!manual).catch(() => ({status: "failed", asOf: market().aud.asOf})).then(r => { busy = null; return r; });
    return busy;
  }
  return {check, market, stored: () => stored, storedMxn: () => storedMxn, meta: () => ({...meta})};
}
/* ===== RATE KEEPER END ===== */

/* ===== The page ===== */
if (typeof document !== "undefined") (() => {
  const $ = id => document.getElementById(id);
  const KEY_OWN = "dong-aud:own-rate", KEY_TYPED = "dong-aud:typed", KEY_INST = "dong-aud:install-hidden";
  const DONG_NOTES = [10, 20, 50, 100, 200, 500], AUD_NOTES = [5, 10, 20, 50, 100];
  const root = document.documentElement;

  const load = key => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
  const save = (key, val) => { try { val == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} };
  const isOnline = () => { try { return navigator.onLine !== false; } catch (e) { return true; } };
  const media = q => { try { return window.matchMedia(q); } catch (e) { return null; } };

  const keeper = makeRateKeeper({
    fetch: (url, opt) => window.fetch(url, opt), now: () => Date.now(), load, save, online: isOnline, builtIn: BUILT_IN
  });

  /* what was typed survives a reload, and a new version of the app taking over */
  let state = {dir: "vnd", entry: Pure.SAMPLE.vnd, fresh: true};
  try { const s = Pure.cleanState(JSON.parse(sessionStorage.getItem(KEY_TYPED))); if (s) state = s; } catch (e) {}
  const remember = () => { try { sessionStorage.setItem(KEY_TYPED, JSON.stringify({dir: state.dir, entry: state.entry, fresh: state.fresh})); } catch (e) {} };

  let ownRate = Pure.cleanOwn(load(KEY_OWN), Date.now());
  let panelOpen = false;

  const app = $("app"), bigKey = $("bigKey"), chips = $("chips");

  /* Shrink a line of text until it fits its box. */
  function fit(el, min) {
    el.style.fontSize = "";
    const room = el.clientWidth, need = el.scrollWidth;
    if (!room || need <= room) return;
    const max = parseFloat(getComputedStyle(el).fontSize) || 0;
    let size = Math.max(min, Math.floor(max * room / need));
    el.style.fontSize = size + "px";
    while (size > min && el.scrollWidth > el.clientWidth) el.style.fontSize = (--size) + "px";
  }
  function fitAll() { fit($("entry"), 16); fit($("answer"), 20); fit($("peso"), 16); }

  function buildChips() {
    const vnd = state.dir === "vnd";
    if (chips.dataset.dir === state.dir) return;
    chips.dataset.dir = state.dir;
    chips.textContent = "";
    for (const n of (vnd ? DONG_NOTES : AUD_NOTES)) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip";
      b.dataset.k = "add:" + (vnd ? n * 1000 : n);
      if (vnd) b.dataset.n = String(n); else b.dataset.a = String(n);   // note colour of the button
      b.textContent = vnd ? "+" + n + "k" : "+$" + n;
      b.setAttribute("aria-label", vnd ? "Add " + Pure.formatInt(n * 1000) + " dong" : "Add " + n + " Australian dollars");
      chips.appendChild(b);
    }
  }

  /* the browser's own bar and the phone's status bar take the sky colour of the note and of day or night */
  const darkQuery = media("(prefers-color-scheme: dark)"), themeMeta = document.querySelector('meta[name="theme-color"]');
  function isNight() {
    const t = root.dataset.theme;
    return t === "dark" || (t !== "light" && !!darkQuery && darkQuery.matches);
  }
  function paintBar(note) { if (themeMeta) themeMeta.setAttribute("content", Pure.skyColor(note, isNight())); }

  function render() {
    const now = Date.now(), vnd = state.dir === "vnd";
    const rate = Pure.chooseRate(BUILT_IN, keeper.stored(), ownRate, now);
    const mxn = Pure.chooseMxn(BUILT_IN, keeper.storedMxn(), now);
    const r = Pure.convert(state.entry, state.dir, rate.vndPerAud, mxn ? mxn.vndPerMxn : null);

    const note = Pure.noteTier(r.dong);
    app.dataset.note = root.dataset.note = note;   // the note colour drives the whole page
    paintBar(note);
    $("dirText").textContent = vnd ? (mxn ? "Dong to A$ and pesos" : "Dong to Australian dollars") : (mxn ? "A$ to dong and pesos" : "Australian dollars to dong");
    $("swap").setAttribute("aria-label", vnd ? "Swap to typing Australian dollars" : "Swap to typing dong");

    $("entryPre").textContent = vnd ? "" : "A$";
    $("entryPre").hidden = vnd;
    $("entryNum").textContent = Pure.formatEntry(state.entry, state.dir);
    $("entryNum").classList.toggle("zero", !state.entry);
    $("entryUnit").textContent = vnd ? "dong" : "";
    $("entryUnit").hidden = !vnd;
    $("sampleTag").hidden = !state.fresh;

    const f = vnd ? Pure.formatAud(r.aud) : {pre: "", num: Pure.formatInt(r.dong)};
    $("ansPre").textContent = f.pre; $("ansPre").hidden = !f.pre;
    $("ansBefore").hidden = !vnd; $("ansAfter").hidden = vnd;
    $("ansNum").textContent = f.num;
    /* second line: the same amount in pesos; left out only if there is no good peso rate at all */
    $("peso").hidden = r.mxn == null;
    if (r.mxn != null) {
      const m = Pure.formatMxn(r.mxn);
      $("mxnPre").textContent = m.pre; $("mxnPre").hidden = !m.pre;
      $("mxnNum").textContent = m.num;
    }
    $("spoken").textContent = Pure.spokenResult(state.dir, r);

    const line = Pure.rateLine(rate, now, undefined, mxn);
    $("rateMain").textContent = line.main;
    $("rateMxn").textContent = line.peso || ""; $("rateMxn").hidden = !line.peso;
    $("rateNote").textContent = line.note;
    $("offMark").hidden = isOnline();
    $("rateBtn").classList.toggle("stale", line.stale);

    bigKey.dataset.k = vnd ? "000" : ".";
    bigKey.textContent = vnd ? "000" : ".";
    bigKey.classList.toggle("point", !vnd);
    bigKey.setAttribute("aria-label", vnd ? "Add three zeros, for prices written with a k" : "Decimal point");
    $("chipsCap").textContent = vnd ? "Tap a note to add it to the total" : "Tap to add dollars to the total";
    buildChips();
    fitAll();
  }

  function flash(el) {
    if (!el) return;
    el.classList.add("hit");
    setTimeout(() => el.classList.remove("hit"), 110);
  }
  function press(key, el) {
    state = Pure.pressKey(state, key);
    remember();
    render();
    flash(el);
  }

  /* taps */
  $("keys").addEventListener("click", e => { const b = e.target.closest("button[data-k]"); if (b) press(b.dataset.k, b); });
  chips.addEventListener("click", e => { const b = e.target.closest("button[data-k]"); if (b) press(b.dataset.k, b); });
  $("swap").addEventListener("click", () => press("swap"));

  /* a real keyboard */
  document.addEventListener("keydown", e => {
    if (panelOpen) { if (e.key === "Escape") closePanel(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let k = null;
    if (/^[0-9]$/.test(e.key)) k = e.key;
    else if (e.key === "Backspace") k = "back";
    else if (e.key === "Delete" || e.key === "Escape") k = "clear";
    else if ((e.key === "." || e.key === ",") && state.dir === "aud") k = ".";
    else if ((e.key === "k" || e.key === "K") && state.dir === "vnd") k = "000";
    if (!k) return;
    e.preventDefault();
    press(k, document.querySelector('#keys [data-k="' + k + '"]'));
  });
  document.addEventListener("paste", e => {
    if (panelOpen) return;
    const text = e.clipboardData ? e.clipboardData.getData("text") : "";
    const entry = Pure.parsePaste(text, state.dir);
    if (entry == null) return;
    e.preventDefault();
    state = {dir: state.dir, entry, fresh: false};
    remember();
    render();
  });

  /* rate panel */
  const veil = $("veil"), sheet = $("sheet"), ownInput = $("ownInput"), rateErr = $("rateErr");
  /* a rate from the daily data set has a day but no time of day, so none is shown for it */
  function fullDate(r) {
    const opt = {day: "numeric", month: "short", year: "numeric"};
    if (!Pure.isDayOnly(r)) { opt.hour = "numeric"; opt.minute = "2-digit"; }
    try { return new Intl.DateTimeFormat("en-AU", opt).format(new Date(r.asOf)); }
    catch (e) { return ""; }
  }
  function exact(v) { const s = String(Math.round(v * 100) / 100).split("."); return Pure.commas(s[0]) + (s[1] ? "." + s[1] : ""); }
  function fillPanel() {
    const now = Date.now();
    const rate = Pure.chooseRate(BUILT_IN, keeper.stored(), ownRate, now);
    const market = Pure.marketRate(BUILT_IN, keeper.stored(), now);
    const mxn = Pure.chooseMxn(BUILT_IN, keeper.storedMxn(), now);
    const from = m => { const days = Pure.ageDays(m.asOf, now); return (m.source ? m.source + ", " : "") + fullDate(m) + (days > 3 ? " (" + days + " days old)" : ""); };
    const marketFrom = from(market);
    $("nowMxn").textContent = mxn ? "MX$1 = " + exact(mxn.vndPerMxn) + " dong" : "";
    $("mxnFrom").textContent = mxn ? "Market rate. " + from(mxn) : "";
    $("nowMxn").parentNode.hidden = !mxn;
    $("nowRate").textContent = "A$1 = " + exact(rate.vndPerAud) + " dong";
    if (rate.kind === "own") {
      $("nowFrom").textContent = "Your own rate, for A$ only, set " + fullDate(rate);
      $("marketLine").textContent = "Market rate: A$1 = " + exact(market.vndPerAud) + " dong. " + marketFrom;
      $("marketLine").hidden = false;
    } else {
      $("nowFrom").textContent = "Market rate. " + marketFrom;
      $("marketLine").hidden = true;
    }
    $("useMarket").hidden = rate.kind !== "own";
    ownInput.value = ownRate ? exact(ownRate.vndPerAud) : "";
    ownInput.placeholder = Pure.formatInt(market.vndPerAud);
    rateErr.textContent = "";
  }
  function refillPanel() { if (!panelOpen) return; const typed = ownInput.value, err = rateErr.textContent; fillPanel(); ownInput.value = typed; rateErr.textContent = err; }
  function openPanel() {
    fillPanel();
    $("checkMsg").textContent = "";
    showInstall();
    panelOpen = true; veil.hidden = false; app.inert = true;
    $("rateBtn").setAttribute("aria-expanded", "true");
    sheet.scrollTop = 0;
    sheet.focus();
  }
  function closePanel(back) {
    panelOpen = false; veil.hidden = true; app.inert = false;
    $("rateBtn").setAttribute("aria-expanded", "false");
    (back && !back.hidden ? back : $("rateBtn")).focus();
    render();
  }
  $("rateBtn").addEventListener("click", openPanel);
  $("sheetClose").addEventListener("click", () => closePanel());
  veil.addEventListener("click", e => { if (e.target === veil) closePanel(); });
  $("rateForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = Pure.parseRateInput(ownInput.value);
    if (v == null) {
      rateErr.textContent = "That rate doesn't look right. Type how many dong you get for A$1, between 1,000 and 100,000.";
      ownInput.focus();
      return;
    }
    ownRate = {vndPerAud: v, setAt: new Date().toISOString()};
    save(KEY_OWN, ownRate);
    closePanel();
  });
  $("useMarket").addEventListener("click", () => { ownRate = null; save(KEY_OWN, null); closePanel(); });

  /* ---- looking up rates: at opening, when the app comes back to the front, when the phone comes back online.
     The keeper decides whether it is time. Nothing here blocks the screen, and a failure shows nothing on it. ---- */
  function lookUp() {
    keeper.check(false).then(r => { if (r.status === "new") { render(); refillPanel(); } });
  }
  $("checkBtn").addEventListener("click", () => {
    const btn = $("checkBtn"), msg = $("checkMsg");
    btn.disabled = true; msg.textContent = "Checking…";
    keeper.check(true).then(r => {
      btn.disabled = false;
      render(); refillPanel();
      msg.textContent = Pure.checkText(r.status === "wait" ? "same" : r.status, r.asOf, Date.now());
    });
  });

  /* ---- install help ---- */
  let promptEvent = null, installed = false;
  const nav = window.navigator || {};
  function standalone() {
    const m = q => { const x = media(q); return !!x && x.matches; };
    return installed || nav.standalone === true || m("(display-mode: standalone)") || m("(display-mode: fullscreen)") || m("(display-mode: minimal-ui)");
  }
  function installMode() {
    return Pure.installMode({standalone: standalone(), dismissed: load(KEY_INST) === 1, canPrompt: !!promptEvent,
      ua: nav.userAgent, platform: nav.platform, touchPoints: nav.maxTouchPoints});
  }
  function showInstall() {
    const mode = installMode(), none = mode === "none";
    $("getBtn").hidden = none; $("inst").hidden = none;
    if (none) return;
    $("getBtn").setAttribute("aria-label", mode === "prompt" ? "Install this app" : "How to install this app");
    $("instGo").hidden = mode !== "prompt";
    $("instText").textContent = mode === "prompt" ? "Install it as an app. It opens from your home screen and works without a connection."
      : mode === "ios-safari" ? "Tap Share, then Add to Home Screen."
      : "To install it, open this page in Safari. There, tap Share, then Add to Home Screen.";
  }
  function askInstall() {
    const e = promptEvent;
    if (!e) return;
    promptEvent = null;                       // a prompt can be used once; the browser sends another if it may be asked again
    try { Promise.resolve(e.prompt()).catch(() => {}); } catch (err) {}
    showInstall();
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptEvent = e; showInstall(); });
  window.addEventListener("appinstalled", () => { installed = true; promptEvent = null; showInstall(); });
  $("getBtn").addEventListener("click", () => {
    if (installMode() === "prompt") { askInstall(); return; }
    openPanel();
    try { $("inst").scrollIntoView({block: "nearest"}); } catch (e) {}
  });
  $("instGo").addEventListener("click", askInstall);
  $("instHide").addEventListener("click", () => { save(KEY_INST, 1); showInstall(); sheet.focus(); });

  /* keep the fit, the rate's age, the offline mark and the bar colour right */
  window.addEventListener("resize", fitAll);
  window.addEventListener("orientationchange", fitAll);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); lookUp(); freshen(); } });
  window.addEventListener("pageshow", e => { if (e.persisted) { render(); lookUp(); } });
  window.addEventListener("online", () => { render(); lookUp(); });
  window.addEventListener("offline", render);
  if (darkQuery) { const f = () => paintBar(root.dataset.note); try { darkQuery.addEventListener("change", f); } catch (e) { try { darkQuery.addListener(f); } catch (e2) {} } }
  for (const q of ["(display-mode: standalone)"]) { const x = media(q); try { x && x.addEventListener("change", showInstall); } catch (e) {} }
  try { document.fonts && document.fonts.ready.then(fitAll); } catch (e) {}

  /* first paint with what the app already holds, then look for newer rates */
  render();
  showInstall();
  lookUp();

  /* ---- offline: the service worker keeps the app's own files. A new version is fetched in the background and
     takes over the next time the app is opened; the page is never reloaded under the user's hands. ---- */
  let swReg = null, swAsked = 0;
  function freshen() {
    const now = Date.now();
    if (!swReg || now - swAsked < Pure.HOUR) return;
    swAsked = now;
    try { Promise.resolve(swReg.update()).catch(() => {}); } catch (e) {}
  }
  if ("serviceWorker" in nav && window.isSecureContext) {
    const start = () => { try { nav.serviceWorker.register("sw.js", {scope: "./"}).then(r => { swReg = r; swAsked = Date.now(); }).catch(() => {}); } catch (e) {} };
    if (document.readyState === "complete") start(); else window.addEventListener("load", start);
  }
})();
if (typeof module !== "undefined" && module.exports) module.exports = {BUILT_IN, Pure, makeRateKeeper};
