/* ============================================================
   PiBoard - server/aircraft.js (1.188.0)

   AVIONS : PLUSIEURS RESEAUX A LA FOIS. Les tuiles Avions en vue et
   Carte meteo & avions n'interrogeaient qu'un reseau ADS-B (adsb.lol OU
   adsb.fi). Chaque reseau a ses propres recepteurs : un avion absent de
   l'un est souvent vu par un autre. Le serveur interroge maintenant tous
   les reseaux coches et FUSIONNE les avions par leur code ICAO (hex),
   identifiant unique de l'appareil : la position la plus recente gagne,
   les champs manquants (immatriculation, type, drapeau militaire...)
   sont completes par les autres reseaux, et chaque avion garde la liste
   des reseaux qui l'ont vu. Un reseau en panne n'empeche pas les autres.

   Reseaux :
     adsblol, adsbfi, airplaneslive, adsbone : gratuits, sans cle, format
       ADS-B Exchange v2 (tableau `ac`), 1 requete/s ;
     flyitaly : gratuit avec une cle (courriel), en-tete X-Api-Key, rayon
       en km (500 max) ;
     opensky : reseau distinct, a la demande (bouton), anonyme
       (400 credits/jour, positions a 10 s) ou avec identifiants client
       OAuth2 gratuits (4000/jour) ; format « state vectors » converti ;
     local : votre propre recepteur (readsb / dump1090 : aircraft.json).

   Le serveur fait aussi office de proxy (ces reseaux n'envoient pas les
   en-tetes CORS) et de cache : un meme reseau n'est jamais interroge
   plus d'une fois par periode, meme avec plusieurs tuiles.

   AIRCRAFT: SEVERAL NETWORKS AT ONCE. The server queries every ticked
   network and MERGES aircraft by ICAO hex: the most recent position
   wins, missing fields are filled from the others, each aircraft keeps
   the list of networks that saw it. A failing network does not stop the
   others. The server also proxies (no CORS) and caches.
   ============================================================ */
"use strict";

const NM_KM = 1.852;
const UA = "PiBoard (+https://github.com/jihemezes/piboard)";

/* Reseaux ; `min` = intervalle minimal entre deux requetes reelles (ms).
   Networks; `min` = minimum interval between two real requests (ms). */
const NETWORKS = {
  adsblol: { label: "adsb.lol", site: "https://adsb.lol", min: 5000,
    url: (q) => `https://api.adsb.lol/v2/point/${q.lat}/${q.lon}/${q.nm}` },
  adsbfi: { label: "adsb.fi", site: "https://adsb.fi", min: 5000,
    // v3 : l'ancien v2/lat/... renvoie un autre format (voir planes/widget.js).
    url: (q) => `https://opendata.adsb.fi/api/v3/lat/${q.lat}/lon/${q.lon}/dist/${q.nm}` },
  airplaneslive: { label: "airplanes.live", site: "https://airplanes.live", min: 5000,
    url: (q) => `https://api.airplanes.live/v2/point/${q.lat}/${q.lon}/${q.nm}` },
  adsbone: { label: "ADSB One", site: "https://adsb.one", min: 5000,
    url: (q) => `https://api.adsb.one/v2/point/${q.lat}/${q.lon}/${q.nm}` },
  flyitaly: { label: "FlyItalyADSB", site: "https://flyitalyadsb.com", min: 5000, needsKey: true,
    url: (q) => `https://api.flyitalyadsb.com/v2/lat/${q.lat}/lon/${q.lon}/dist/${Math.min(500, Math.round(q.nm * NM_KM))}` },
  opensky: { label: "OpenSky", site: "https://opensky-network.org", min: 240000, minAuth: 60000 },
  local: { label: "local", site: "", min: 2000 }
};
const FREE = ["adsblol", "adsbfi", "airplaneslive", "adsbone"];

/* ---------- Conversions pures / pure conversions ---------- */

/* OpenSky « state vector » -> enregistrement ADS-B Exchange v2.
   Index : 0 icao24, 1 callsign, 3 time_position, 4 last_contact, 5 lon,
   6 lat, 7 baro_altitude (m), 8 on_ground, 9 velocity (m/s), 10 true_track,
   11 vertical_rate (m/s), 13 geo_altitude, 14 squawk, 17 category
   (8 = giravion -> A7). */
const OS_CATEGORY = { 2: "A1", 3: "A2", 4: "A3", 5: "A4", 6: "A5", 7: "A6", 8: "A7", 9: "B1", 10: "B2", 11: "B4", 12: "B6", 14: "B7" };
function fromOpenSky(sv, nowSec) {
  if (!Array.isArray(sv) || sv[5] == null || sv[6] == null) return null;
  const altM = sv[7] != null ? sv[7] : sv[13];
  const rec = {
    hex: String(sv[0] || "").toLowerCase(),
    lat: Number(sv[6]), lon: Number(sv[5]),
    alt_baro: sv[8] ? "ground" : (altM != null ? Math.round(altM * 3.28084) : undefined),
    seen_pos: sv[3] != null ? Math.max(0, nowSec - sv[3]) : undefined
  };
  const cs = sv[1] ? String(sv[1]).trim() : "";
  if (cs) rec.flight = cs;
  if (sv[9] != null) rec.gs = Math.round(sv[9] * 1.943844 * 10) / 10;
  if (sv[10] != null) rec.track = sv[10];
  if (sv[11] != null) rec.baro_rate = Math.round(sv[11] * 196.85);
  if (sv[14]) rec.squawk = String(sv[14]);
  if (OS_CATEGORY[sv[17]]) rec.category = OS_CATEGORY[sv[17]];
  return rec;
}

// Rectangle autour du cercle / bounding box around the circle.
function bbox(lat, lon, nm) {
  const dLat = nm / 60;
  const dLon = nm / (60 * Math.max(0.1, Math.cos(lat * Math.PI / 180)));
  return { lamin: lat - dLat, lamax: lat + dLat, lomin: lon - dLon, lomax: lon + dLon };
}

// Age de la position en secondes (plus petit = plus recent).
function age(r) {
  const v = r.seen_pos != null ? Number(r.seen_pos) : r.seen != null ? Number(r.seen) : NaN;
  return Number.isFinite(v) ? v : 999;
}

/* Fusion par hex. lists : [{ id, ac: [...] }]. La position (et ce qui
   va avec : altitude, cap, vitesse) vient de l'enregistrement le plus
   recent ; les autres champs absents sont completes ; `sources` liste
   les reseaux, dans l'ordre de `lists`.
   Merge by hex: the freshest record gives the position; other missing
   fields are filled in; `sources` lists the networks. */
const POSITION_FIELDS = ["lat", "lon", "alt_baro", "alt_geom", "gs", "track", "baro_rate", "geom_rate", "seen_pos", "seen"];
function merge(lists) {
  const map = new Map();
  for (const l of lists) {
    for (const r of l.ac || []) {
      if (!r || !r.hex) continue;
      const hex = String(r.hex).toLowerCase().replace(/^~/, "");
      const cur = map.get(hex);
      if (!cur) {
        map.set(hex, Object.assign({}, r, { hex, sources: [l.id] }));
        continue;
      }
      if (!cur.sources.includes(l.id)) cur.sources.push(l.id);
      const fresher = age(r) < age(cur);
      for (const k of Object.keys(r)) {
        if (k === "hex" || k === "sources") continue;
        const missing = cur[k] === undefined || cur[k] === null || cur[k] === "";
        if (POSITION_FIELDS.includes(k) ? fresher || missing : missing) cur[k] = r[k];
      }
      // Drapeaux de base (militaire...) : on cumule / database flags: OR.
      if (r.dbFlags) cur.dbFlags = (Number(cur.dbFlags) || 0) | Number(r.dbFlags);
    }
  }
  return Array.from(map.values());
}

/* Mode econome : un seul reseau interroge par appel, celui dont le
   resultat est le plus ancien ; les autres resultats du cache sont
   reutilises s'ils ont moins de `maxAge`.
   Economy mode: one network per call, the stalest; others reused from
   cache when younger than maxAge. */
function pickEconomy(ids, cacheAt, now) {
  let best = null;
  for (const id of ids) {
    const t = cacheAt(id);
    if (best === null || t < best.t) best = { id, t };
  }
  return best ? best.id : null;
}

/* ---------- Requetes / requests ---------- */

function createAircraftService(deps) {
  const d = deps || {};
  const doFetch = d.fetch || ((...a) => fetch(...a));
  const getSecret = d.getSecret || (() => null);
  const now = d.now || (() => Date.now());
  const cache = new Map();    // cle -> { at, ac, error, code, ms, limitedUntil }
  const tokens = new Map();   // clientId -> { token, exp }

  async function get(url, headers, timeoutMs) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), timeoutMs || 9000) : null;
    try {
      const r = await doFetch(url, { headers: Object.assign({ "User-Agent": UA, Accept: "application/json" }, headers || {}), signal: ctl ? ctl.signal : undefined });
      if (!r.ok) {
        const e = new Error("HTTP " + r.status);
        e.status = r.status;
        const ra = r.headers && typeof r.headers.get === "function" ? Number(r.headers.get("x-rate-limit-retry-after-seconds") || r.headers.get("retry-after")) : NaN;
        if (Number.isFinite(ra)) e.retryAfter = ra;
        throw e;
      }
      return await r.json();
    } finally {
      if (tm) clearTimeout(tm);
    }
  }

  async function openskyToken(id, secret) {
    const t = tokens.get(id);
    if (t && t.exp > now() + 30000) return t.token;
    const body = new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret });
    const r = await doFetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, body: body.toString()
    });
    if (!r.ok) { const e = new Error("OpenSky auth " + r.status); e.status = r.status; e.code = "auth"; throw e; }
    const j = await r.json();
    tokens.set(id, { token: j.access_token, exp: now() + (Number(j.expires_in) || 1800) * 1000 });
    return j.access_token;
  }

  async function fetchNetwork(id, q) {
    const net = NETWORKS[id];
    if (id === "opensky") {
      const b = bbox(q.lat, q.lon, q.nm);
      const url = `https://opensky-network.org/api/states/all?extended=1&lamin=${b.lamin.toFixed(4)}&lomin=${b.lomin.toFixed(4)}&lamax=${b.lamax.toFixed(4)}&lomax=${b.lomax.toFixed(4)}`;
      const headers = {};
      if (q.openskyId && q.openskySecret) headers.Authorization = "Bearer " + await openskyToken(q.openskyId, q.openskySecret);
      const j = await get(url, headers);
      const t = Number(j && j.time) || Math.floor(now() / 1000);
      return ((j && j.states) || []).map((sv) => fromOpenSky(sv, t)).filter(Boolean);
    }
    if (id === "local") {
      const j = await get(q.localUrl, {}, 5000);
      return (j && (j.aircraft || j.ac)) || [];
    }
    const headers = {};
    if (net.needsKey) headers["X-Api-Key"] = q.flyitalyKey;
    const j = await get(net.url(q), headers);
    if (!j || !Array.isArray(j.ac)) { const e = new Error("format"); e.code = "format"; throw e; }
    return j.ac;
  }

  function cacheKey(id, q) {
    // Arrondi : deux tuiles voisines partagent la meme requete.
    return [id, q.lat.toFixed(2), q.lon.toFixed(2), q.nm, id === "local" ? q.localUrl : ""].join("|");
  }

  /* Un reseau : depuis le cache s'il est assez frais, sinon requete.
     One network: from cache when fresh enough, else a request. */
  async function one(id, q, force) {
    const net = NETWORKS[id];
    const key = cacheKey(id, q);
    const c = cache.get(key);
    const min = id === "opensky" && q.openskyId ? net.minAuth : net.min;
    const t = now();
    if (c && c.limitedUntil && t < c.limitedUntil) return Object.assign({ id, cached: true }, c, { code: "limited" });
    if (c && !force && t - c.at < min) return Object.assign({ id, cached: true }, c);
    if (c && force === "skip-if-cached") return Object.assign({ id, cached: true }, c);
    const start = t;
    try {
      const ac = await fetchNetwork(id, q);
      const rec = { at: now(), ac, error: null, code: "ok", ms: now() - start };
      cache.set(key, rec);
      return Object.assign({ id }, rec);
    } catch (e) {
      const limited = e.status === 429;
      const rec = {
        at: now(), ac: c && now() - c.at < 120000 ? c.ac : [],
        error: String(e.message || e), code: limited ? "limited" : e.code === "auth" ? "auth" : e.code === "format" ? "format" : e.status ? "http" : "down",
        ms: now() - start,
        limitedUntil: limited ? now() + Math.max(60, Number(e.retryAfter) || (id === "opensky" ? 600 : 60)) * 1000 : 0
      };
      cache.set(key, rec);
      return Object.assign({ id }, rec);
    }
  }

  /* opts : { lat, lon, nm, nets: [...], opensky: bool, tile, economy,
     localUrl }. Renvoie { ac, nets: { id: { ok, code, count, cached,
     ms, at } }, at }. */
  async function query(opts) {
    const o = opts || {};
    const q = {
      lat: Math.round(Number(o.lat) * 1e4) / 1e4, lon: Math.round(Number(o.lon) * 1e4) / 1e4,
      nm: Math.max(5, Math.min(250, Math.round(Number(o.nm) || 25))),
      localUrl: /^https?:\/\//i.test(String(o.localUrl || "")) ? String(o.localUrl) : ""
    };
    if (!Number.isFinite(q.lat) || !Number.isFinite(q.lon)) throw new Error("lat/lon");
    let ids = (Array.isArray(o.nets) ? o.nets : FREE).filter((id) => NETWORKS[id] && id !== "opensky" && id !== "local");
    const status = {};
    if (ids.includes("flyitaly")) {
      q.flyitalyKey = getSecret(o.tile, "flyitalyKey");
      if (!q.flyitalyKey) { ids = ids.filter((x) => x !== "flyitaly"); status.flyitaly = { ok: false, code: "nokey", count: 0 }; }
    }
    if (o.opensky) {
      q.openskyId = String(o.openskyId || "").trim();
      q.openskySecret = q.openskyId ? getSecret(o.tile, "openskySecret") : null;
      if (!q.openskySecret) q.openskyId = "";
      ids.push("opensky");
    }
    if (q.localUrl) ids.push("local");

    let results;
    if (o.economy && ids.length > 1) {
      const pick = pickEconomy(ids, (id) => { const c = cache.get(cacheKey(id, q)); return c ? c.at : 0; }, now());
      results = await Promise.all(ids.map((id) => one(id, q, id === pick ? false : "skip-if-cached")));
      // Les autres n'utilisent que le cache (s'il existe) / others: cache only.
    } else {
      results = await Promise.all(ids.map((id) => one(id, q, false)));
    }
    const lists = [];
    for (const r of results) {
      const fresh = now() - r.at < 180000;
      const ac = fresh ? r.ac : [];
      status[r.id] = { ok: !r.error, code: r.code, count: ac.length, cached: !!r.cached, ms: r.ms, at: r.at };
      lists.push({ id: r.id, ac });
    }
    return { ac: merge(lists), nets: status, at: now() };
  }

  return { query, _cache: cache };
}

module.exports = { NETWORKS, FREE, fromOpenSky, bbox, merge, pickEconomy, createAircraftService };
