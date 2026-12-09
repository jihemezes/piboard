/* Tuile Ecran de hacker (1.189.0) : rien de reel n'est lu ni affiche,
   adresses dans les plages reservees, police ASCII, contenus, fenetres
   qui s'ouvrent et se ferment, gros messages, hacker typer au clavier
   (Alt x3, Verr. Maj x3, Echap), arret hors ecran, nettoyage. */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM, VirtualConsole } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "public", "widgets", "hacker", "widget.js"), "utf8");

console.log("== Rien de reel ==");
// Aucune lecture de la machine : ni requete, ni API systeme, ni stockage,
// dans le code de la tuile (le corpus, lui, n'est que du texte affiche,
// qui peut citer « fetch( » dans un faux programme).
// No machine reads in the tile's code (the corpus is displayed text only).
const CODE_PART = SRC.slice(SRC.indexOf("Partie 3/3"));
assert.ok(CODE_PART.length > 10000);
for (const bad of [/fetch\(/, /XMLHttpRequest/, /navigator\.(userAgent|platform|hardware|deviceMemory|connection)/, /location\.(host|href)/, /localStorage/, /\/api\//, /os\.hostname/, /RTCPeerConnection/]) {
  assert.ok(!bad.test(CODE_PART), "le widget ne doit pas contenir " + bad);
}
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "public", "widgets", "hacker", "manifest.json"), "utf8"));
assert.deepStrictEqual(MANIFEST.settings.map((s) => s.key), ["content", "palette", "intensity", "banners", "sound", "typerButton"]);
assert.strictEqual(MANIFEST.settings.find((s) => s.key === "sound").default, false, "sons coupes par defaut");
console.log("  OK");

const dom = new JSDOM("<!doctype html><html><body><div id=\"t\" style=\"width:800px;height:500px\"></div></body></html>", { runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: new VirtualConsole() }); // canvas absent de jsdom : ignore
const { window } = dom;
const classes = {};
window.PiBoard = { registerWidget: (id, k) => { classes[id] = k; } };
window.matchMedia = () => ({ matches: false });
window.eval(SRC);
const Hacker = classes.hacker;
const C = window.PiBoardHackerCorpus;
const F = window.PiBoardBlockFont;

console.log("== Corpus et police ==");
const RESERVED = /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$|^10\.\d+\.\d+\.\d+$|^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/;
for (let i = 0; i < 500; i++) assert.ok(RESERVED.test(C.ip()), "adresse fictive (RFC 5737 ou privee)");
for (let i = 0; i < 300; i++) {
  const t = C.pick(C.TERMINAL)();
  assert.ok(t.prompt && t.cmd && Array.isArray(t.out));
  const all = t.cmd + "\n" + t.out.join("\n");
  for (const m of all.match(/\b\d{1,3}(\.\d{1,3}){3}\b/g) || []) assert.ok(RESERVED.test(m) || m === "127.0.0.1", "IP fictive dans le terminal : " + m);
  for (const d of all.match(/\b[a-z0-9-]+\.(com|fr|net|org)\b/g) || []) assert.ok(/nmap\.org/.test(d), "domaine reel inattendu : " + d);
}
const rows = F.render("ACCESS GRANTED");
assert.strictEqual(rows.length, 5);
assert.ok(rows[2].includes("█"));
assert.ok(C.typerText().length > 3000, "texte du hacker typer assez long");
console.log("  OK");

function make(settings) {
  const el = window.document.createElement("div");
  window.document.body.appendChild(el);
  Object.defineProperty(el, "clientWidth", { get: () => 800 });
  const w = new Hacker({ el, settings: Object.assign({ content: "mix", palette: "green", intensity: "normal", banners: true, sound: false, typerButton: true }, settings), i18n: { t: (k) => k } });
  w.init();
  w.stop(); // on pilote le temps a la main / we drive time by hand
  return { w, el };
}

(async () => {
  console.log("== Contenus ==");
  for (const content of ["terminal", "code", "matrix", "map", "radar"]) {
    const { w, el } = make({ content });
    for (let i = 0; i < 40; i++) w.tick(100);
    assert.ok(el.querySelector(".pw-hacker .phk-full"), content + " : un panneau plein");
    if (content === "terminal") assert.ok(el.querySelector(".phk-term").innerHTML.length > 10, "le terminal tape");
    if (content === "code") assert.ok(/phk-ln/.test(el.querySelector(".phk-code").innerHTML), "le code s'ecrit");
    w.destroy();
    assert.strictEqual(el.innerHTML, "", content + " : nettoye");
  }
  // Palette : variables CSS / palette via CSS variables
  {
    const { w, el } = make({ content: "terminal", palette: "amber" });
    assert.strictEqual(el.querySelector(".pw-hacker").style.getPropertyValue("--phk-fg"), Hacker._palettes.amber.fg);
    w.destroy();
  }
  console.log("  OK");

  console.log("== Fenetres et messages ==");
  {
    const { w, el } = make({ content: "mix", intensity: "frantic" });
    for (let i = 0; i < 400; i++) w.tick(50);
    const wins = el.querySelectorAll(".phk-win:not(.phk-closing)");
    assert.ok(wins.length >= 2, "des fenetres s'ouvrent : " + wins.length);
    assert.ok(wins.length <= 8, "jamais plus que l'intensite le permet");
    assert.ok(Array.from(wins).every((x) => x.querySelector(".phk-bar .phk-title").textContent.length > 0), "chaque fenetre a un titre");
    const zs = new Set(Array.from(wins).map((x) => x.style.zIndex));
    assert.ok(zs.size >= 2, "les fenetres se chevauchent a des niveaux differents");
    // Message plein ecran a un moment / a banner at some point.
    let seen = false;
    for (let i = 0; i < 600 && !seen; i++) { w.tick(50); seen = !el.querySelector(".phk-banner").hidden; }
    assert.ok(seen, "gros message affiche");
    assert.ok(/█/.test(el.querySelector(".phk-banner pre").textContent), "en ASCII art");
    w.destroy();
    assert.strictEqual(el.querySelectorAll(".phk-win").length, 0, "plus aucune fenetre apres destruction");
  }
  {
    const { w, el } = make({ content: "mix", banners: false });
    for (let i = 0; i < 1200; i++) w.tick(50);
    assert.ok(el.querySelector(".phk-banner").hidden, "messages desactives");
    w.destroy();
  }
  {
    const { w, el } = make({ content: "banner" });
    w.tick(10);
    assert.ok(!el.querySelector(".phk-banner").hidden, "contenu « gros messages » : un message tout de suite");
    w.destroy();
  }
  console.log("  OK");

  console.log("== Hacker typer ==");
  {
    const { w, el } = make({ content: "terminal" });
    const btn = el.querySelector(".phk-typer-btn");
    assert.ok(btn, "bouton present");
    btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const ov = window.document.querySelector(".phk-typer");
    assert.ok(ov, "fenetre plein ecran ouverte");
    const text = () => ov.querySelector(".phk-typer-text").textContent;
    const before = text().length;
    const key = (k) => window.document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    // Une touche ne doit pas atteindre le reste de la page / keys don't leak.
    let leaked = 0;
    window.document.addEventListener("keydown", () => leaked++);
    for (let i = 0; i < 30; i++) key("a");
    assert.ok(text().length > before + 50, "chaque touche fait apparaitre du code");
    assert.strictEqual(leaked, 0, "les touches restent dans la fenetre");
    key("Alt"); key("Alt"); key("Alt");
    assert.ok(!ov.querySelector(".phk-banner").hidden && /█/.test(ov.querySelector(".phk-banner").textContent), "Alt x3 : ACCESS GRANTED");
    key("CapsLock"); key("CapsLock"); key("CapsLock");
    assert.ok(ov.querySelector(".phk-banner").classList.contains("phk-denied"), "Verr. Maj x3 : ACCESS DENIED");
    ov.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true }));
    key("Escape");
    assert.ok(!window.document.querySelector(".phk-typer"), "Echap ferme");
    const t1 = leaked;
    key("b");
    assert.strictEqual(leaked, t1 + 1, "ecouteur clavier retire");
    w.destroy();
  }
  {
    const { w, el } = make({ content: "terminal", typerButton: false });
    assert.ok(!el.querySelector(".phk-typer-btn"), "bouton masquable");
    w.destroy();
  }
  console.log("  OK");

  console.log("== Economie ==");
  {
    let raf = 0;
    window.requestAnimationFrame = () => ++raf;
    window.cancelAnimationFrame = () => {};
    const { w } = make({ content: "terminal" });
    w.start();
    assert.ok(w.raf, "anime quand visible");
    Object.defineProperty(window.document, "hidden", { configurable: true, get: () => true });
    window.document.dispatchEvent(new window.Event("visibilitychange"));
    assert.strictEqual(w.raf, 0, "arret quand l'onglet est cache");
    Object.defineProperty(window.document, "hidden", { configurable: true, get: () => false });
    window.document.dispatchEvent(new window.Event("visibilitychange"));
    assert.ok(w.raf, "reprise");
    w.destroy();
    assert.strictEqual(w.raf, 0);
  }
  console.log("  OK");
  console.log("hacker.test.js : OK");
})().catch((e) => { console.error(e); process.exit(1); });
