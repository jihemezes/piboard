/* Classements sur plusieurs colonnes (1.187.0) : decision pure, puis
   decoupage reel d'un tableau dans jsdom (les mesures, absentes de
   jsdom, sont simulees), traits Q1/Q2, retour a une colonne, branchement
   dans la grille interne et dans les tuiles F1 / MotoGP. */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM } = require("jsdom");
const PUB = path.join(__dirname, "..", "public");

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const { window } = dom;
global.window = window; global.document = window.document;
window.eval(fs.readFileSync(path.join(PUB, "tablecols.js"), "utf8"));
const TC = window.PiBoardTableCols;

console.log("== Decision ==");
const P = TC.plan;
assert.deepStrictEqual(P({ avail: 900, colMin: 250, rowsH: 400, overflow: 0, rows: 20 }), { cols: 1, tight: false }, "tout tient : une seule colonne, meme large");
assert.strictEqual(P({ avail: 900, colMin: 250, rowsH: 440, overflow: 220, rows: 22 }).cols, 2, "deborde de moitie : 2 colonnes");
assert.strictEqual(P({ avail: 900, colMin: 250, rowsH: 660, overflow: 440, rows: 22 }).cols, 3, "deborde des deux tiers : 3 colonnes");
assert.strictEqual(P({ avail: 2000, colMin: 250, rowsH: 2000, overflow: 1900, rows: 22 }).cols, TC.MAX_COLS, "jamais plus de 3");
assert.strictEqual(P({ avail: 400, colMin: 250, rowsH: 440, overflow: 220, rows: 22 }).cols, 1, "trop etroit : une colonne");
assert.deepStrictEqual(P({ avail: 400, colMin: 250, rowsH: 440, overflow: 40, rows: 22 }), { cols: 1, tight: true }, "debordement leger : lignes resserrees");
assert.deepStrictEqual(TC.chunks(22, 2), [[0, 11], [11, 22]], "de haut en bas : P1-P11 puis P12-P22");
assert.deepStrictEqual(TC.chunks(20, 3), [[0, 7], [7, 14], [14, 20]]);
console.log("  OK");

console.log("== Decoupage ==");
function makeCard(n, cuts) {
  const scroller = document.createElement("div");
  const card = document.createElement("section");
  const rows = Array.from({ length: n }, (_, i) => `<tr${i === 3 ? ' class="pwf1-fav"' : ""}><td>${i + 1}</td><td><span class="pwf1-name">Pilote ${i + 1}</span></td><td>1:2${i}</td></tr>`).join("");
  card.innerHTML = `<table class="pwf1-table" data-ptc${cuts ? ` data-ptc-cuts="${cuts}"` : ""}><thead><tr><th></th><th>Pilote</th><th>Temps</th></tr></thead><tbody>${rows}</tbody></table><div class="foot">credit</div>`;
  scroller.appendChild(card);
  document.body.appendChild(scroller);
  const geo = { scrollH: 600, clientH: 300, width: 700, tableW: 200, bodyH: 550 };
  Object.defineProperty(scroller, "scrollHeight", { get: () => geo.scrollH });
  Object.defineProperty(scroller, "clientHeight", { get: () => geo.clientH });
  Object.defineProperty(card, "clientWidth", { get: () => geo.width });
  const t = card.querySelector("table");
  t.getBoundingClientRect = () => ({ width: t.classList.contains("ptc-measure") ? geo.tableW : geo.width });
  t.tBodies[0].getBoundingClientRect = () => ({ height: geo.bodyH });
  return { scroller, card, geo };
}
let { scroller, card, geo } = makeCard(22, "10,15");
TC.fit(scroller);
let parts = card.querySelectorAll(".ptc-wrap > table.ptc-part");
assert.strictEqual(parts.length, 2, "deux colonnes (largeur 700 / colonne mini 270, besoin 3)");
assert.strictEqual(card.querySelector(".ptc-wrap").style.getPropertyValue("--ptc-cols"), "2");
assert.deepStrictEqual(Array.from(parts).map((p) => p.tBodies[0].rows.length), [11, 11]);
assert.ok(parts[1].tHead && parts[1].tHead.textContent.includes("Temps"), "chaque colonne a son en-tete");
assert.strictEqual(parts[1].tBodies[0].rows[0].cells[0].textContent, "12", "colonne 2 commence a P12");
assert.ok(parts[0].tBodies[0].rows[10].classList.contains("ptc-cut"), "trait avant P11 (apres P10)");
assert.ok(parts[1].tBodies[0].rows[4].classList.contains("ptc-cut"), "trait avant P16 (apres P15), dans la 2e colonne");
assert.ok(parts[0].tBodies[0].rows[3].classList.contains("pwf1-fav"), "favori conserve");
assert.ok(parts[0].classList.contains("pwf1-table") && !parts[0].hasAttribute("data-ptc"));
assert.ok(card.querySelector(".foot"), "le reste de la carte est intact");

// La tuile s'agrandit : retour a une colonne, tableau d'origine rendu.
geo.scrollH = 300;
TC.fit(scroller);
assert.ok(!card.querySelector(".ptc-wrap"), "plus de debordement : une colonne");
assert.strictEqual(card.querySelectorAll("table[data-ptc] tbody tr").length, 22);

// Large tuile, gros debordement : 3 colonnes.
geo.scrollH = 900; geo.width = 1000;
TC.fit(scroller);
assert.strictEqual(card.querySelectorAll(".ptc-part").length, 3);

// Etroite avec leger debordement : lignes resserrees, pas de decoupe.
geo.width = 300; geo.scrollH = 340;
TC.fit(scroller);
assert.ok(!card.querySelector(".ptc-wrap") && card.querySelector("table[data-ptc]").classList.contains("ptc-tight"));
console.log("  OK");

console.log("== Branchements ==");
const ig = fs.readFileSync(path.join(PUB, "innergrid.js"), "utf8");
assert.ok(/PiBoardTableCols\.fit\(body\)/.test(ig), "grille interne : colonnes avant la mise a l'echelle");
const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
assert.ok(html.indexOf("tablecols.js") > -1 && html.indexOf("tablecols.js") < html.indexOf("innergrid.js") && html.includes("tablecols.css"));
const f1 = fs.readFileSync(path.join(PUB, "widgets", "f1", "widget.js"), "utf8");
const mgp = fs.readFileSync(path.join(PUB, "widgets", "motogp", "widget.js"), "utf8");
assert.strictEqual((f1.match(/data-ptc[\s$>]/g) || []).length, 4, "F1 : seances, pilotes, constructeurs, resultats");
assert.strictEqual((mgp.match(/data-ptc[\s$>]/g) || []).length, 4, "MotoGP : seances, pilotes, equipes, resultats");
assert.ok(/data-ptc-cuts="10,15"/.test(f1) && /practice: "10", grid: "12"/.test(mgp));
console.log("  OK");
console.log("tableCols.test.js : OK");
