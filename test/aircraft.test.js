/* Avions sur plusieurs reseaux (1.188.0) : conversion OpenSky, fusion par
   code ICAO, service avec faux reseaux (panne d'un reseau, cle manquante,
   cache, limite 429, mode econome, jeton OAuth2 OpenSky, recepteur local),
   route HTTP reelle, et reglages cote tuile. Hors ligne. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const A = require("../server/aircraft");

console.log("== Conversions ==");
const sv = ["3c6444", "DLH9LF  ", "Germany", 1000, 1001, 1.44, 43.6, 3048, false, 200, 90, 5, null, 3100, "7700", false, 0, 8];
const r = A.fromOpenSky(sv, 1010);
assert.deepStrictEqual(
  { hex: r.hex, flight: r.flight, lat: r.lat, lon: r.lon, alt: r.alt_baro, seen: r.seen_pos, squawk: r.squawk, cat: r.category },
  { hex: "3c6444", flight: "DLH9LF", lat: 43.6, lon: 1.44, alt: 10000, seen: 10, squawk: "7700", cat: "A7" });
assert.strictEqual(Math.round(r.gs), 389, "m/s -> noeuds");
assert.strictEqual(A.fromOpenSky(["x", "", "", 1, 1, 1, 1, null, true], 2).alt_baro, "ground");
assert.strictEqual(A.fromOpenSky(["x", "", "", 1, 1, null, null], 2), null, "sans position : ignore");
const b = A.bbox(43.6, 1.44, 60);
assert.ok(Math.abs(b.lamax - b.lamin - 2) < 1e-9 && b.lomax - b.lomin > 2, "rectangle : 1 deg de lat par 60 nm, plus large en longitude");

const m = A.merge([
  { id: "adsblol", ac: [{ hex: "abc", lat: 1, lon: 1, seen_pos: 5, flight: "AFR1" }, { hex: "def", lat: 2, lon: 2 }] },
  { id: "adsbfi", ac: [{ hex: "ABC", lat: 1.1, lon: 1.1, seen_pos: 1, r: "F-GKXA", dbFlags: 1 }, { hex: "~ghi", lat: 3, lon: 3 }] }
]);
const abc = m.find((x) => x.hex === "abc");
assert.strictEqual(m.length, 3, "un avion vu deux fois n'apparait qu'une fois");
assert.strictEqual(abc.lat, 1.1, "la position la plus recente gagne");
assert.strictEqual(abc.flight, "AFR1", "champ garde de la premiere source");
assert.strictEqual(abc.r, "F-GKXA", "champ manquant complete");
assert.strictEqual(abc.dbFlags, 1, "drapeau militaire cumule");
assert.deepStrictEqual(abc.sources, ["adsblol", "adsbfi"], "provenance");
assert.ok(m.some((x) => x.hex === "ghi"), "hex « ~ » (non ICAO) normalise");
console.log("  OK");

console.log("== Service ==");
function fakeNet() {
  const calls = [];
  let t = 1_000_000;
  const behaviour = {};
  const fetch = async (url, opts) => {
    calls.push({ url, opts });
    const host = new URL(url).host;
    const b = behaviour[host];
    if (b === "down") throw new Error("ECONNREFUSED");
    if (b === 429) return { ok: false, status: 429, headers: { get: (h) => (h === "x-rate-limit-retry-after-seconds" ? "300" : null) } };
    if (host === "auth.opensky-network.org") return { ok: true, json: async () => ({ access_token: "TOK", expires_in: 1800 }) };
    if (host === "opensky-network.org") return { ok: true, json: async () => ({ time: 50, states: [["ffe001", "OS1", "", 49, 50, 1.5, 43.5, 1000, false, 100, 0, 0, null, null, null, false, 0, 0]] }) };
    if (host === "192.168.1.20") return { ok: true, json: async () => ({ aircraft: [{ hex: "loc001", lat: 43.6, lon: 1.4, seen_pos: 0 }] }) };
    const tag = host.replace(/\W/g, "");
    return { ok: true, json: async () => ({ ac: [{ hex: "aaa111", lat: 43, lon: 1, seen_pos: 3 }, { hex: tag + "1", lat: 43.2, lon: 1.2 }] }) };
  };
  return { calls, behaviour, fetch, now: () => t, advance: (ms) => { t += ms; } };
}
(async () => {
  const f = fakeNet();
  const secrets = { "tile1::flyitalyKey": "KEY", "tile1::openskySecret": "SEC" };
  const svc = A.createAircraftService({ fetch: f.fetch, now: f.now, getSecret: (t, k) => secrets[t + "::" + k] || null });
  const q = { lat: 43.6, lon: 1.44, nm: 50, tile: "tile1" };

  let out = await svc.query(Object.assign({}, q, { nets: A.FREE }));
  assert.strictEqual(f.calls.length, 4, "4 reseaux interroges");
  assert.ok(f.calls.every((c) => /PiBoard/.test(c.opts.headers["User-Agent"])));
  assert.ok(f.calls.some((c) => c.url.startsWith("https://api.airplanes.live/v2/point/43.6/1.44/50")));
  assert.strictEqual(out.ac.filter((a) => a.hex === "aaa111").length, 1, "fusion");
  assert.strictEqual(out.ac.find((a) => a.hex === "aaa111").sources.length, 4);
  assert.ok(Object.values(out.nets).every((n) => n.ok && n.count === 2));

  // Cache : nouvelle requete moins de 5 s apres -> aucun appel.
  f.advance(2000);
  await svc.query(Object.assign({}, q, { nets: A.FREE }));
  assert.strictEqual(f.calls.length, 4, "cache respecte la limite d'une requete par seconde");

  // Un reseau en panne n'empeche pas les autres.
  f.advance(6000); f.calls.length = 0;
  f.behaviour["api.adsb.one"] = "down";
  out = await svc.query(Object.assign({}, q, { nets: A.FREE }));
  assert.strictEqual(out.nets.adsbone.ok, false); assert.strictEqual(out.nets.adsbone.code, "down");
  assert.ok(out.nets.adsblol.ok && out.ac.length >= 4, "les autres reseaux repondent");
  assert.strictEqual(out.nets.adsbone.count, 2, "derniere reponse recente gardee en secours");

  // 429 : limite, pas de nouvel appel avant la fin du delai.
  f.advance(6000); f.calls.length = 0;
  f.behaviour["api.adsb.lol"] = 429;
  out = await svc.query(Object.assign({}, q, { nets: ["adsblol"] }));
  assert.strictEqual(out.nets.adsblol.code, "limited");
  f.advance(10000); f.calls.length = 0;
  await svc.query(Object.assign({}, q, { nets: ["adsblol"] }));
  assert.strictEqual(f.calls.length, 0, "reseau limite laisse tranquille (Retry-After)");

  // FlyItalyADSB : cle du coffre dans X-Api-Key, rayon en km ; sans cle -> nokey.
  f.calls.length = 0;
  out = await svc.query(Object.assign({}, q, { nets: ["flyitaly"] }));
  assert.strictEqual(f.calls[0].opts.headers["X-Api-Key"], "KEY");
  assert.ok(/\/dist\/93$/.test(f.calls[0].url), "50 nm = 93 km");
  out = await svc.query(Object.assign({}, q, { tile: "autre", nets: ["flyitaly"] }));
  assert.strictEqual(out.nets.flyitaly.code, "nokey");

  // OpenSky anonyme : rectangle, conversion ; pas plus d'une requete / 4 min.
  f.calls.length = 0;
  out = await svc.query(Object.assign({}, q, { nets: [], opensky: true }));
  assert.ok(f.calls[0].url.startsWith("https://opensky-network.org/api/states/all?extended=1&lamin="));
  assert.ok(!f.calls[0].opts.headers.Authorization, "anonyme");
  assert.deepStrictEqual(out.ac.map((a) => a.hex), ["ffe001"]);
  f.advance(60000); f.calls.length = 0;
  await svc.query(Object.assign({}, q, { nets: [], opensky: true }));
  assert.strictEqual(f.calls.length, 0, "anonyme : 4 min entre deux requetes (400 credits/jour)");
  // Avec identifiants : jeton OAuth2, puis une requete par minute.
  f.advance(1000); f.calls.length = 0;
  await svc.query(Object.assign({}, q, { nets: [], opensky: true, openskyId: "me-api-client" }));
  assert.strictEqual(f.calls[0].url.split("/")[2], "auth.opensky-network.org");
  assert.ok(/client_secret=SEC/.test(f.calls[0].opts.body));
  assert.strictEqual(f.calls[1].opts.headers.Authorization, "Bearer TOK");

  // Recepteur local (aircraft.json de readsb).
  out = await svc.query(Object.assign({}, q, { nets: [], localUrl: "http://192.168.1.20/tar1090/data/aircraft.json" }));
  assert.deepStrictEqual(out.ac.map((a) => a.hex), ["loc001"]);
  assert.ok(out.nets.local.ok);

  // Mode econome : un seul vrai appel par requete, a tour de role.
  const g = fakeNet();
  const eco = A.createAircraftService({ fetch: g.fetch, now: g.now });
  await eco.query(Object.assign({}, q, { nets: ["adsbfi", "airplaneslive", "adsbone"], economy: true }));
  assert.strictEqual(g.calls.length, 3, "premier appel : rien en cache, tous interroges");
  const hosts = [];
  for (let i = 0; i < 3; i++) {
    g.advance(20000); g.calls.length = 0;
    const o = await eco.query(Object.assign({}, q, { nets: ["adsbfi", "airplaneslive", "adsbone"], economy: true }));
    assert.strictEqual(g.calls.length, 1, "un seul reseau par rafraichissement");
    hosts.push(new URL(g.calls[0].url).host);
    assert.strictEqual(o.ac.find((a) => a.hex === "aaa111").sources.length, 3, "les autres viennent du cache");
  }
  assert.strictEqual(new Set(hosts).size, 3, "a tour de role");

  console.log("  OK");

  console.log("== Route HTTP ==");
  process.env.PIBOARD_DATA = fs.mkdtempSync(path.join(require("os").tmpdir(), "pb-air-"));
  const realFetch = global.fetch;
  global.fetch = f.fetch;
  const { app } = require("../server/index.js");
  const srv = await new Promise((res) => { const s = app.listen(0, "127.0.0.1", () => res(s)); });
  const port = srv.address().port;
  f.behaviour = {};
  try {
    const resp = await realFetch(`http://127.0.0.1:${port}/api/aircraft?lat=44&lon=2&nm=30&nets=adsbfi,airplaneslive`);
    const j = await resp.json();
    assert.strictEqual(resp.status, 200);
    assert.ok(j.nets.adsbfi && j.nets.airplaneslive && Array.isArray(j.ac));
    const bad = await realFetch(`http://127.0.0.1:${port}/api/aircraft?lat=abc&lon=2`);
    assert.strictEqual(bad.status, 400);
  } finally {
    srv.close();
    global.fetch = realFetch;
  }
  console.log("  OK");

  console.log("== Tuile ==");
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only" });
  let Planes = null;
  dom.window.PiBoard = { registerWidget: (id, k) => { if (id === "planes") Planes = k; } };
  dom.window.eval(fs.readFileSync(path.join(__dirname, "..", "public", "widgets", "planes", "widget.js"), "utf8"));
  assert.strictEqual(JSON.stringify(Planes._selectedNets({})), JSON.stringify(["adsblol", "adsbfi", "airplaneslive", "adsbone"]), "4 reseaux sans cle par defaut");
  assert.strictEqual(JSON.stringify(Planes._selectedNets({ netAdsbfi: false, netFlyitaly: true })), JSON.stringify(["adsblol", "airplaneslive", "adsbone", "flyitaly"]));
  assert.ok(Planes._creditFor({ openskyOn: true }).includes("OpenSky"));
  assert.ok(!Planes._creditFor({}).includes("OpenSky"));
  assert.strictEqual(Planes._toPlane({ hex: "a", lat: 1, lon: 1, sources: ["adsbfi"] }).sources.join(), "adsbfi");
  console.log("  OK");
  console.log("aircraft.test.js : OK");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
