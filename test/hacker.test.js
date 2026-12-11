/* Tuile Ecran de hacker, version composee (1.190.0) : rien de reel n'est
   lu ni affiche ; chaque composant se cree anime ou statique ; cadences
   moderees ; composition en mode edition (ajout, doublons legerement
   differents, deplacement sur la grille 48 avec ou sans aimant,
   chevauchement, ordre d'empilement, toujours au premier plan, reglages
   d'un composant, dispositions) ; reprise des tuiles 1.189 ; messages
   minutes et alerte rouge ; hacker typer ; economie. */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM, VirtualConsole } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "public", "widgets", "hacker", "widget.js"), "utf8");

console.log("== Rien de reel ==");
const CODE_PART = SRC.slice(SRC.indexOf("Partie 3/4"));
const TILE_PART = SRC.slice(SRC.indexOf("Partie 4/4"));
assert.ok(CODE_PART.length > 20000 && TILE_PART.length > 10000);
// Code des composants et de la tuile : aucune lecture de la machine. Les
// commandes imitees ne sont que du texte entre guillemets ; on retire les
// chaines avant de chercher. Strings removed before searching.
const codeOnly = CODE_PART.replace(/`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
for (const bad of [/\bfetch\(/, /XMLHttpRequest/, /navigator\.(userAgent|platform|hardware|deviceMemory|connection)/, /location\.(host|href)/, /localStorage/, /require\(/, /RTCPeerConnection/, /WebSocket/]) {
  assert.ok(!bad.test(codeOnly), "aucun acces a la machine ni au reseau : " + bad);
}
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "public", "widgets", "hacker", "manifest.json"), "utf8"));
assert.strictEqual(MANIFEST.settings.find((s) => s.key === "sound").default, false, "sons coupes par defaut");
assert.ok(!MANIFEST.settings.some((s) => s.key === "content"), "plus de mode automatique");
assert.deepStrictEqual(MANIFEST.settings.find((s) => s.key === "background").options.map((o) => o.value), ["matrix", "hex", "circuit", "stars", "worldmap", "gradient", "black"], "Matrix n'est qu'un fond parmi d'autres");
console.log("  OK");

const dom = new JSDOM("<!doctype html><html><body></body></html>", { runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
const { window } = dom;
const classes = {};
window.PiBoard = { registerWidget: (id, k) => { classes[id] = k; } };
window.matchMedia = () => ({ matches: false });
window.eval(SRC);
const Hacker = classes.hacker;
const K = window.PiBoardHackerComponents;
const C = window.PiBoardHackerCorpus;
const doc = window.document;

console.log("== Composants ==");
const types = Object.keys(K.TYPES);
assert.ok(types.length >= 29, "au moins 29 composants : " + types.length);
for (const id of ["wireshark", "nmap", "metasploit", "hashcat", "bloodhound", "kerberos", "burp", "siem", "ids", "shodan", "aircrack", "htop", "sdr", "topology", "cve", "globe", "clocks", "countdown", "tcpdump"]) {
  assert.ok(K.TYPES[id], "outil cyber imite : " + id);
}
const pal = Hacker._palettes.green;
function sized(el, w, h) {
  Object.defineProperty(el, "clientWidth", { configurable: true, get: () => w });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => h });
}
for (const id of types) {
  const T = K.TYPES[id];
  assert.ok(T.cat && K.CATS.includes(T.cat) && T.w >= 4 && T.h >= 4, id + " : famille et taille");
  for (const mode of ["anim", "static"]) {
    const o = {};
    for (const d of T.opts || []) o[d.k] = d.def;
    const pane = T.make({ mode, speed: "normal", o, pal });
    sized(pane.el, 400, 300);
    for (let i = 0; i < 30; i++) pane.step(200);
    if (pane.el.tagName === "PRE" || pane.el.classList.contains("phk-html")) {
      assert.ok(pane.el.textContent.length > 0, `${id} (${mode}) affiche quelque chose`);
    }
    if (mode === "static" && !pane.el.classList.contains("phk-canvas") && id !== "clocks" && id !== "countdown") {
      const before = pane.el.innerHTML;
      for (let i = 0; i < 50; i++) pane.step(500);
      assert.strictEqual(pane.el.innerHTML, before, id + " : statique = fige");
    }
  }
  if (T.title) assert.ok(String(T.title({ o: {} })).length > 0, id + " : titre");
}
// Cadence moderee : un terminal « Vif » tape au plus ~30 caracteres/s.
{
  const pane = K.TYPES.terminal.make({ mode: "anim", speed: "fast", o: { shell: "bash" }, pal });
  sized(pane.el, 400, 3000);
  const len0 = pane.el.textContent.length;
  for (let i = 0; i < 10; i++) pane.step(100); // 1 s
  assert.ok(pane.el.textContent.length - len0 <= 40, "frappe moderee : " + (pane.el.textContent.length - len0) + " car./s");
  const s = K.TYPES.siem.make({ mode: "anim", speed: "fast", o: { minSev: "low" }, pal });
  sized(s.el, 400, 3000);
  const l0 = s.el.textContent.split("\n").length;
  for (let i = 0; i < 20; i++) s.step(500); // 10 s
  const added = s.el.textContent.split("\n").length - l0;
  assert.ok(added > 0 && added <= 20, "flux SIEM « Vif » : au plus ~2 lignes/s (" + added + " en 10 s)");
}
// Options : un filtre est respecte / an option is honoured.
{
  const p = K.TYPES.siem.make({ mode: "static", speed: "normal", o: { minSev: "critical" }, pal });
  sized(p.el, 400, 3000); p.step(16);
  assert.ok(!/LOW|MEDIUM|HIGH /.test(p.el.textContent.replace(/Severity/, "")), "criticite minimale respectee");
  const w = K.TYPES.wireshark.make({ mode: "static", speed: "normal", o: { proto: "dns" }, pal });
  sized(w.el, 400, 3000); w.step(16);
  assert.ok(/DNS/.test(w.el.textContent) && !/TLSv1\.3|SMB2|KRB5/.test(w.el.textContent), "filtre de protocole");
  const a = K.TYPES.ascii.make({ mode: "anim", speed: "normal", o: { text: "piboard" }, pal });
  assert.ok(a.el.textContent.includes("\u2588"), "texte ASCII art");
}
// Adresses toujours fictives / always fictitious addresses
const RESERVED = /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$|^10\.\d+\.\d+\.\d+$|^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/;
for (let i = 0; i < 300; i++) assert.ok(RESERVED.test(C.ip()));
console.log("  OK");

console.log("== Geometrie ==");
const N = Hacker._normalize([{ type: "terminal", x: 46, y: -3, w: 10, h: 2, z: 9 }, { type: "inconnu" }, { type: "code", x: 0, y: 0, w: 60, h: 60, z: 2 }]);
assert.strictEqual(N.length, 2, "type inconnu ecarte");
assert.deepStrictEqual([N[0].x, N[0].y, N[0].w, N[0].h], [38, 0, 10, 4], "reste dans la grille 48, taille minimale 4");
assert.deepStrictEqual([N[1].w, N[1].h], [48, 48]);
assert.deepStrictEqual(N.map((c) => c.z), [2, 1], "ordre d'empilement compacte");
const R = Hacker._restack([{ id: "a", z: 1 }, { id: "b", z: 2 }, { id: "c", z: 3 }], "a", "front");
assert.deepStrictEqual(R.map((c) => c.z), [3, 1, 2]);
assert.notDeepStrictEqual(Hacker._variant(1), Hacker._variant(6), "deux graines, deux rendus");
assert.strictEqual(Hacker._fromHex("#ff8800").fg, "#ff8800");
assert.strictEqual(Hacker._legacy({ content: "radar" })[0].type, "radar", "reprise 1.189 : contenu unique");
assert.ok(Hacker._legacy({}).length >= 5, "reprise 1.189 : melange -> disposition « film »");
console.log("  OK");

function make(settings) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  sized(el, 960, 600);
  const saved = [];
  const ctx = {
    el, settings: Object.assign({ palette: "green", background: "matrix", messages: true, messageEvery: "5", messageDuration: "3", sound: false, typerButton: true }, settings),
    i18n: { t: (k) => k }, updateSettings: (p) => { saved.push(JSON.parse(JSON.stringify(p))); ctx.settings = Object.assign({}, ctx.settings, p); w.ctx.settings = ctx.settings; }
  };
  const w = new Hacker(ctx);
  w.init();
  w.stop();
  const desk = el.querySelector(".phk-desk");
  desk.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 480 });
  return { w, el, saved, desk };
}
const setEditing = (on) => doc.dispatchEvent(new window.CustomEvent("piboard:editing", { detail: { editing: on } }));
const click = (b) => b.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const ptr = (el, type, x, y) => (el === window ? window : el).dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));

(async () => {
  console.log("== Composition ==");
  {
    const { w, el, saved } = make({ components: [] });
    assert.strictEqual(el.querySelectorAll(".phk-win").length, 0, "composition vide respectee");
    assert.ok(!el.querySelector(".phk-toolbar"), "pas d'outils hors edition");
    setEditing(true);
    const bar = el.querySelector(".phk-toolbar");
    assert.ok(bar, "barre d'outils en edition");
    // Ajouter deux fois le meme composant / add the same component twice
    for (let i = 0; i < 2; i++) {
      click(bar.querySelector('[data-a="add"]'));
      const pick = doc.querySelector('.phk-picker .phk-pick[data-type="wireshark"]');
      assert.ok(pick, "fenetre d'ajout par familles");
      assert.ok(doc.querySelectorAll(".phk-picker h4").length === 5);
      click(pick);
    }
    const wins = el.querySelectorAll(".phk-win");
    assert.strictEqual(wins.length, 2);
    const comps = w.ctx.settings.components;
    assert.notStrictEqual(comps[0].seed, comps[1].seed, "chaque exemplaire a sa graine");
    assert.ok(saved.length >= 2 && saved[saved.length - 1].components.length === 2, "composition enregistree");
    // Les gestes d'edition ne remontent pas a la tuile (Gridstack).
    let leaked = 0;
    el.addEventListener("pointerdown", () => leaked++);
    // Deplacement : 20 px = 1 case (960/48) ; aimant -> cases entieres.
    const c0 = comps[0];
    const bar0 = el.querySelector(`.phk-win[data-id="${c0.id}"] .phk-bar`);
    const x0 = c0.x, y0 = c0.y;
    ptr(bar0, "pointerdown", 100, 100);
    ptr(window, "pointermove", 100 + 20 * 5 + 7, 100 + 10 * 3);
    ptr(window, "pointerup", 0, 0);
    assert.strictEqual(leaked, 0, "geste arrete avant la tuile");
    assert.deepStrictEqual([c0.x, c0.y], [x0 + 5, y0 + 3], "deplacement aimante a la grille 48");
    // Sans aimant : quarts de case / without snap: quarter cells.
    const snap = el.querySelector('.phk-toolbar [data-a="snap"]');
    snap.checked = false; snap.dispatchEvent(new window.Event("change", { bubbles: true }));
    ptr(bar0, "pointerdown", 0, 0); ptr(window, "pointermove", 25, 0); ptr(window, "pointerup", 0, 0);
    assert.strictEqual(c0.x, x0 + 5 + 1.25, "placement libre au quart de case");
    // Chevauchement autorise : poser le 2e sur le 1er / overlap allowed.
    const c1 = comps[1];
    const bar1 = el.querySelector(`.phk-win[data-id="${c1.id}"] .phk-bar`);
    const dx = (c0.x - c1.x) * 20, dy = (c0.y - c1.y) * 10;
    ptr(bar1, "pointerdown", 0, 0); ptr(window, "pointermove", dx, dy); ptr(window, "pointerup", 0, 0);
    assert.deepStrictEqual([c1.x, c1.y], [c0.x, c0.y], "un composant peut en recouvrir un autre");
    // Redimensionner / resize
    const rz = el.querySelector(`.phk-win[data-id="${c1.id}"] .phk-resize`);
    const w0 = c1.w;
    ptr(rz, "pointerdown", 0, 0); ptr(window, "pointermove", 80, 0); ptr(window, "pointerup", 0, 0);
    assert.strictEqual(c1.w, w0 + 4);
    // Ordre d'empilement / stacking
    const zOf = (c) => Number(el.querySelector(`.phk-win[data-id="${c.id}"]`).style.zIndex);
    click(el.querySelector(`.phk-win[data-id="${c0.id}"] [data-a="front"]`));
    assert.ok(zOf(c0) > zOf(c1), "premier plan");
    click(el.querySelector(`.phk-win[data-id="${c0.id}"] [data-a="back"]`));
    assert.ok(zOf(c0) < zOf(c1), "arriere-plan");
    // Dupliquer : leger decalage, autre graine / duplicate
    click(el.querySelector(`.phk-win[data-id="${c1.id}"] [data-a="dup"]`));
    const comps2 = w.ctx.settings.components;
    assert.strictEqual(comps2.length, 3);
    const dup = comps2[2];
    assert.strictEqual(dup.type, "wireshark");
    assert.ok(dup.x === Math.min(48 - dup.w, c1.x + 2) && dup.seed !== c1.seed);
    // Reglages d'un composant / component settings
    click(el.querySelector(`.phk-win[data-id="${dup.id}"] [data-a="settings"]`));
    const p = doc.querySelector(".phk-csettings");
    assert.ok(p, "fenetre de reglages du composant");
    p.querySelector('[data-k="title"]').value = "CAPTURE DMZ";
    p.querySelector('[data-k="mode"]').value = "static";
    p.querySelector('[data-k="speed"]').value = "slow";
    p.querySelector('[data-k="colorSel"]').value = "custom";
    p.querySelector('[data-k="customColor"]').value = "#ff8800";
    p.querySelector('[data-k="top"]').checked = true;
    p.querySelector('[data-k="o.proto"]').value = "krb";
    click(p.querySelector(".phk-ok"));
    const d2 = w.ctx.settings.components.find((x) => x.id === dup.id);
    assert.deepStrictEqual([d2.title, d2.mode, d2.speed, d2.color, d2.top, d2.o.proto], ["CAPTURE DMZ", "static", "slow", "#ff8800", true, "krb"]);
    const dw = el.querySelector(`.phk-win[data-id="${dup.id}"]`);
    assert.strictEqual(dw.querySelector(".phk-title").textContent, "CAPTURE DMZ");
    assert.strictEqual(dw.style.getPropertyValue("--phk-fg"), "#ff8800", "couleur propre au composant");
    assert.ok(Number(dw.style.zIndex) >= 1000, "toujours au premier plan");
    click(el.querySelector(`.phk-win[data-id="${c0.id}"] [data-a="front"]`));
    assert.ok(Number(dw.style.zIndex) > zOf(c0), "jamais recouvert, meme par un composant mis au premier plan");
    assert.ok(saved[saved.length - 1].components.find((x) => x.id === dup.id).top === true, "enregistre");
    // Retirer / remove
    click(el.querySelector(`.phk-win[data-id="${c1.id}"] [data-a="del"]`));
    assert.strictEqual(el.querySelectorAll(".phk-win").length, 2);
    // Dispositions : deux touches pour remplacer / presets: two taps
    click(el.querySelector('.phk-toolbar [data-a="presets"]'));
    const soc = doc.querySelector('.phk-presets .phk-pick[data-p="soc"]');
    click(soc);
    assert.strictEqual(el.querySelectorAll(".phk-win").length, 2, "premiere touche : confirmation demandee");
    click(soc);
    assert.strictEqual(el.querySelectorAll(".phk-win").length, Hacker._presets.soc.length, "composition remplacee");
    setEditing(false);
    assert.ok(!el.querySelector(".phk-toolbar") && !el.querySelector(".pw-hacker.phk-editing"), "hors edition : rien ne bouge");
    w.destroy();
    assert.strictEqual(el.innerHTML, "");
  }
  // Reprise d'une tuile 1.189 / 1.189 tile
  {
    const { w, el } = make({ content: "code" });
    assert.strictEqual(el.querySelectorAll(".phk-win").length, 1);
    assert.ok(el.querySelector(".phk-code"));
    w.destroy();
  }
  // Fonds / backgrounds
  for (const bg of ["matrix", "hex", "circuit", "stars", "worldmap"]) {
    const { w, el } = make({ components: [], background: bg });
    assert.ok(el.querySelector(".phk-backdrop canvas"), "fond " + bg);
    w.destroy();
  }
  {
    const { w, el } = make({ components: [], background: "gradient" });
    assert.ok(el.querySelector(".pw-hacker.phk-bg-gradient") && !el.querySelector(".phk-backdrop canvas"));
    w.destroy();
  }
  console.log("  OK");

  console.log("== Messages minutes ==");
  {
    const { w, el } = make({ components: Hacker._presets.single ? undefined : [], messageEvery: "1", messageDuration: "2", msg_granted: false, msg_root: false, msg_upload: false, msg_decrypted: false, msg_firewall: false, customMessages: "" });
    const banner = el.querySelector(".phk-banner");
    let shown = 0;
    for (let i = 0; i < 160; i++) { w.tick(500); if (!banner.hidden) shown++; } // 80 s
    assert.ok(shown > 0, "un message dans la minute et demie");
    assert.ok(el.querySelector(".pw-hacker").classList.contains("phk-alarm") || /\u2588/.test(banner.textContent), "messages d'alarme seulement -> alerte rouge");
    w.destroy();
  }
  {
    const { w, el } = make({ messages: false, messageEvery: "1" });
    for (let i = 0; i < 400; i++) w.tick(500);
    assert.ok(el.querySelector(".phk-banner").hidden, "messages coupes");
    w.destroy();
  }
  {
    const { w } = make({ components: [], customMessages: "Mission accomplie, Bonne annee" });
    const list = w.messagesList();
    assert.ok(list.includes("MISSION ACCOMPLIE") && list.includes("BONNE ANNEE") && list.includes("ACCESS GRANTED"));
    w.destroy();
  }
  console.log("  OK");

  console.log("== Hacker typer ==");
  {
    const { w, el } = make({ components: [] });
    click(el.querySelector(".phk-typer-btn"));
    const ov = doc.querySelector(".phk-typer");
    assert.ok(ov);
    const key = (k) => doc.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const before = ov.querySelector(".phk-typer-text").textContent.length;
    for (let i = 0; i < 20; i++) key("a");
    assert.ok(ov.querySelector(".phk-typer-text").textContent.length > before + 40);
    key("Alt"); key("Alt"); key("Alt");
    assert.ok(!ov.querySelector(".phk-banner").hidden);
    key("Escape");
    assert.ok(!doc.querySelector(".phk-typer"));
    w.destroy();
  }
  console.log("  OK");

  console.log("== Economie ==");
  {
    let raf = 0;
    window.requestAnimationFrame = () => ++raf;
    window.cancelAnimationFrame = () => {};
    const { w } = make({});
    w.start();
    assert.ok(w.raf);
    Object.defineProperty(doc, "hidden", { configurable: true, get: () => true });
    doc.dispatchEvent(new window.Event("visibilitychange"));
    assert.strictEqual(w.raf, 0, "arret quand l'onglet est cache");
    Object.defineProperty(doc, "hidden", { configurable: true, get: () => false });
    doc.dispatchEvent(new window.Event("visibilitychange"));
    assert.ok(w.raf);
    w.destroy();
    assert.strictEqual(w.raf, 0);
  }
  console.log("  OK");
  console.log("hacker.test.js : OK");
})().catch((e) => { console.error(e); process.exit(1); });

// 1.190.1 -- regression: en edition PiBoard rend .tile-body inerte ; la tuile
// doit rendre ses composants et sa barre sensibles au pointeur, et ne pas
// ouvrir ses reglages a chaque appui.
{
  const fs = require("fs"), path = require("path");
  const css = fs.readFileSync(path.join(__dirname, "../public/widgets/hacker/widget.css"), "utf8");
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/widgets/hacker/manifest.json"), "utf8"));
  const ok = (c, m) => { if (!c) { console.error("  FAIL " + m); process.exitCode = 1; } else console.log("  OK   " + m); };
  console.log("== 1.190.1 : edition utilisable sous body.editing ==");
  ok(/body\.editing[^{]*\.phk-win[^{]*\{[^}]*pointer-events:\s*auto/.test(css), "composants sensibles au pointeur en edition");
  ok(/body\.editing[^{]*\.phk-toolbar[^{]*\{[^}]*pointer-events:\s*auto/.test(css) || /\.phk-toolbar,[\s\S]{0,200}pointer-events:\s*auto/.test(css), "barre de composition sensible au pointeur");
  ok(man.editTapOpensSettings === false, "un appui en edition n'ouvre pas les reglages");
  const C = global.window && global.window.PiBoardHackerCorpus;
  if (C && C.CODE) {
    ok(C.CODE.filter((x) => x.lang === "powershell").length <= 1, "PowerShell minoritaire dans le code");
    ok(new Set(C.CODE.map((x) => x.lang)).size >= 10, "au moins 10 langages de code");
  }
}
