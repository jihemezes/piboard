/* Tuile Carte meteo & avions (1.185.0) : alerte pluie (fonction pure),
   filtres d'avions, couleur militaire, et comportement de la tuile avec
   des tuiles Radar / Avions factices (boutons de couches par de vrais
   evenements pointerup, verrou, enregistrement des reglages, nettoyage). */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM } = require("jsdom");

const dom = new JSDOM("<!doctype html><html><body><div id=\"tile\"></div></body></html>", { pretendToBeVisual: true });
const { window } = dom;
global.window = window; global.document = window.document;
const classes = {};
window.PiBoard = { registerWidget: (id, cls) => { classes[id] = cls; } };
global.PiBoard = window.PiBoard;
for (const id of ["planes", "skymap"]) {
  window.eval(fs.readFileSync(path.join(__dirname, "..", "public", "widgets", id, "widget.js"), "utf8"));
}
const Skymap = classes.skymap;
const Planes = classes.planes;
assert.ok(Skymap && Planes);

console.log("== Alerte pluie ==");
const now = 1_800_000_000;
const q = (offsets, mm) => ({ minutely_15: { time: offsets.map((o) => now + o * 60), precipitation: mm } });
const RA = Skymap._rainAlert;
let a = RA(q([-15, 0, 15, 30, 45], [0, 0, 0, 1.24, 2]), now + 60, 60, 0.2);
assert.strictEqual(a.state, "soon"); assert.strictEqual(a.at, now + 30 * 60); assert.strictEqual(a.mm, 1.2);
assert.strictEqual(a.total, 3.2, "cumul sur l'horizon");
a = RA(q([-15, 0, 15], [3, 0.5, 0]), now + 60, 60, 0.2);
assert.strictEqual(a.state, "now", "le quart d'heure en cours est pluvieux (le precedent, termine, est ignore)");
a = RA(q([0, 15, 90], [0.1, 0, 5]), now + 60, 60, 0.2);
assert.strictEqual(a.state, "none", "bruine sous le seuil et pluie au-dela de l'horizon ignorees");
assert.strictEqual(RA(q([0, 90], [0, 5]), now, 120, 0.2).state, "soon", "horizon allonge : la pluie lointaine est signalee");
assert.strictEqual(RA({}, now, 60, 0.2).state, "unknown");
console.log("  OK");

console.log("== Filtres d'avions ==");
const tp = Planes._toPlane;
const list = [
  tp({ hex: "a", lat: 43, lon: 1, alt_baro: 35000, category: "a3" }),
  tp({ hex: "b", lat: 43, lon: 1, alt_baro: 1500, category: "A7" }),
  tp({ hex: "c", lat: 43, lon: 1, alt_baro: 8000, dbFlags: 1 }),
  tp({ hex: "d", lat: 43, lon: 1, alt_baro: "ground" }),
  tp({ hex: "e", lat: 43, lon: 1 })
];
assert.strictEqual(list[1].category, "A7"); assert.strictEqual(list[2].military, true); assert.strictEqual(list[0].military, false);
const F = (s) => Planes._filterPlanes(list, s).map((p) => p.hex).join("");
assert.strictEqual(F({}), "abcde", "sans filtre : tout");
assert.strictEqual(F({ hideGround: true }), "abce");
assert.strictEqual(F({ planeAltMin: 2000 }), "ac", "minimum : altitude inconnue et sol ecartes");
assert.strictEqual(F({ planeAltMax: 10000 }), "bcde", "maximum : croisiere ecartee, altitude inconnue gardee");
assert.strictEqual(F({ planeKind: "military" }), "c");
assert.strictEqual(F({ planeKind: "civil" }), "abde");
assert.strictEqual(F({ planeKind: "helicopter" }), "b");
assert.strictEqual(F({ planeKind: "nohelicopter" }), "acde");
assert.strictEqual(Planes._planeColor(list[2]), "#B06CFF", "militaire en violet");
assert.strictEqual(Planes._planeColor(Object.assign({}, list[2], { emergency: true })), "#E5384B", "l'urgence l'emporte");
console.log("  OK");

console.log("== Tuile ==");
const HANDLERS = ["dragging", "touchZoom", "doubleClickZoom", "scrollWheelZoom", "boxZoom", "keyboard"];
function fakeMap() {
  const m = { view: { lat: 43.6, lng: 1.44, z: 6 }, listeners: {} };
  HANDLERS.forEach((h) => { m[h] = { on: true, enable() { this.on = true; }, disable() { this.on = false; } }; });
  m.getCenter = () => ({ lat: m.view.lat, lng: m.view.lng });
  m.getZoom = () => m.view.z;
  m.setView = (c, z) => { m.view = { lat: c[0], lng: c[1], z }; };
  m.on = (ev, fn) => { m.listeners[ev] = fn; };
  m.container = window.document.createElement("div");
  m.getContainer = () => m.container;
  return m;
}
const log = [];
class FakeRadar {
  constructor(ctx) { this.ctx = ctx; log.push("radar:new"); }
  async init() {
    this.ctx.el.innerHTML = '<div class="pw-radar"></div>';
    this.map = fakeMap(); this.coords = { lat: 43.6, lon: 1.44 };
    this.attribution = { added: [], addAttribution(x) { this.added.push(x); } };
  }
  onSettingsChanged(s) { this.ctx.settings = s; log.push("radar:settings:" + (s.showRain !== false) + "/" + (s.showWind === true)); }
  onLangChanged() {}
  destroy() { log.push("radar:destroy"); }
}
class FakePlanes {
  constructor(ctx) { this.ctx = ctx; log.push("planes:new:" + ctx.settings.refresh); }
  async attach(map, coords, countEl, attribution) { this.map = map; this.attribution = attribution; countEl.textContent = "3 avions"; log.push("planes:attach"); }
  onSettingsChanged(s) { this.ctx.settings = s; log.push("planes:settings"); }
  onLangChanged() {}
  destroy() { log.push("planes:destroy"); }
}
FakePlanes._sourceCredit = { adsblol: "adsb.lol", adsbfi: "adsb.fi" };
window.PiBoard.loadWidget = (id) => Promise.resolve(id === "radar" ? FakeRadar : id === "planes" ? FakePlanes : null);
const live = () => { const t0 = Math.floor(Date.now() / 1000 / 900) * 900; return { minutely_15: { time: [t0, t0 + 900, t0 + 1800], precipitation: [0, 0, 2] } }; };
window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(live()) });
global.fetch = window.fetch;
const press = (b) => b.dispatchEvent(new window.Event("pointerup", { bubbles: true, cancelable: true }));

(async () => {
  const el = window.document.getElementById("tile");
  const saved = [];
  const w = new Skymap({
    el, settings: { city: "Toulouse", zoom: 6, planeRefresh: 30 },
    i18n: { t: (k) => k }, api: {}, updateSettings: (p) => saved.push(p)
  });
  await w.init();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(log.slice(0, 3), ["radar:new", "planes:new:30", "planes:attach"], "radar d'abord, puis avions poses sur sa carte (frequence propre)");
  assert.strictEqual(w.planes.map, w.radar.map, "une seule carte");
  assert.strictEqual(w.planes.attribution, w.radar.attribution, "les avions gerent leur credit dans l'attribution du radar");
  assert.strictEqual(el.querySelector(".psk-count").textContent, "3 avions");
  assert.ok(!el.querySelector(".psk-planes-panel").hidden);

  const btn = (k) => el.querySelector(".psk-layer-" + k);
  assert.ok(btn("rain").classList.contains("psk-on") && btn("plane").classList.contains("psk-on"));
  assert.ok(!btn("wind").classList.contains("psk-on"), "vent coupe par defaut");

  // Alerte : pluie dans 15 min.
  const alert = el.querySelector(".psk-alert");
  assert.ok(!alert.hidden && alert.textContent.includes("skymap.alert.soon"), "bandeau d'alerte affiche");

  log.length = 0;
  press(btn("wind"));
  assert.deepStrictEqual(saved.pop(), { showWind: true }, "couche vent memorisee");
  assert.ok(btn("wind").classList.contains("psk-on"));
  assert.ok(log.includes("radar:settings:true/true"), "le radar recoit le vent");

  // Bouton OpenSky (1.188.0) : interroge OpenSky a la demande.
  const osky = el.querySelector(".psk-osky");
  assert.ok(osky && !osky.classList.contains("psk-on"), "OpenSky eteint par defaut");
  log.length = 0;
  press(osky);
  assert.deepStrictEqual(saved.pop(), { openskyOn: true });
  assert.ok(osky.classList.contains("psk-on") && log.includes("planes:settings"), "transmis aux avions");
  assert.strictEqual(w.planes.ctx.settings.openskyOn, true);
  press(osky); saved.pop();

  log.length = 0;
  press(btn("plane"));
  assert.deepStrictEqual(saved.pop(), { showPlanes: false });
  assert.ok(log.includes("planes:destroy") && !w.planes, "avions retires");
  assert.ok(el.querySelector(".psk-planes-panel").hidden);
  assert.ok(osky.hidden, "bouton OpenSky masque avec les avions");

  press(btn("rain"));
  assert.deepStrictEqual(saved.pop(), { showRain: false });
  assert.strictEqual(w.radar.ctx.settings.showRain, false, "pluie coupee dans le radar, carte conservee");

  // Verrou
  const map = w.map;
  press(el.querySelector(".psk-vlock"));
  assert.ok(HANDLERS.every((h) => !map[h].on), "verrou : tous les gestes coupes");
  assert.strictEqual(map.container.style.touchAction, "none", "balayage de page preserve");
  const last = saved.pop();
  assert.strictEqual(last.mapLocked, true); assert.ok(JSON.parse(last.homeView).city === "Toulouse", "vue d'origine memorisee");
  assert.ok(el.querySelector(".pw-skymap").classList.contains("psk-locked"));
  press(el.querySelector(".psk-vlock"));
  assert.ok(HANDLERS.every((h) => map[h].on), "deverrouillee");

  // Boutons de couches masquables
  w.onSettingsChanged(Object.assign({}, w.ctx.settings, { layerButtons: false }));
  assert.ok(el.querySelector(".psk-layers").hidden);

  // Changement de ville : tout est reconstruit proprement.
  log.length = 0;
  w.onSettingsChanged(Object.assign({}, w.ctx.settings, { city: "Pau", showPlanes: true }));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(log[0] === "radar:destroy" && log.includes("radar:new") && log.includes("planes:attach"), "reconstruction");

  log.length = 0;
  w.destroy();
  assert.deepStrictEqual(log, ["planes:destroy", "radar:destroy"], "nettoyage : avions puis radar");
  console.log("  OK");
  console.log("skymap.test.js : OK");
})().catch((e) => { console.error(e); process.exit(1); });
