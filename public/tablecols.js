/* ============================================================
   PiBoard - public/tablecols.js (1.187.0)

   CLASSEMENTS SUR PLUSIEURS COLONNES. Un tableau de pilotes (essais,
   qualifications, grille, course, championnats) est haut et etroit :
   dans une carte large, il obligeait a faire defiler alors que la moitie
   de la largeur restait vide. Quand la place le permet, le tableau est
   coupe en 2 ou 3 colonnes LUES DE HAUT EN BAS (P1-P11 a gauche, P12-P22
   a droite), chacune avec son en-tete, sans rien retirer des lignes.

   Regles :
     - on ne coupe que si le tableau DEBORDE en hauteur : un classement
       qui tient reste d'un seul tenant ;
     - largeur minimale d'une colonne = le tableau sans les noms longs
       (code, numero, temps, ecarts, pneus...) + une place pour le nom ;
     - au plus 3 colonnes ;
     - s'il deborde encore de peu, les lignes se resserrent (`ptc-tight`)
       plutot que d'afficher un ascenseur ;
     - `data-ptc-cuts="10,15"` trace un trait apres ces positions
       (eliminations Q1/Q2), dans n'importe quelle colonne.

   Utilise par la grille interne (innergrid.js, avant la mise a
   l'echelle du texte) et par les tuiles F1 / MotoGP en carte unique.
   La decision est une fonction pure (`plan`), testable sans navigateur.

   STANDINGS ON SEVERAL COLUMNS. When a driver table overflows its card
   and the card is wide enough, it is split into 2 or 3 columns read top
   to bottom, each with its header, keeping every cell. If it still
   overflows slightly, rows are tightened instead of scrolling.
   ============================================================ */
(function () {
  "use strict";

  const MAX_COLS = 3;
  const GAP = 14;         // px entre deux colonnes / between columns
  const NAME_MIN = 70;    // px gardes pour le nom / kept for the name
  const TIGHT_RATIO = 0.18; // debordement resorbe en resserrant / absorbed by tightening

  /* Decision pure / pure decision.
     avail : largeur disponible ; colMin : largeur minimale d'une colonne ;
     rowsH : hauteur du corps du tableau ; overflow : ce qui depasse en
     hauteur avec une seule colonne ; rows : nombre de lignes.
     Renvoie { cols, tight }. */
  function plan(o) {
    const rows = Math.max(0, o.rows | 0);
    const overflow = Math.max(0, Number(o.overflow) || 0);
    const rowsH = Math.max(1, Number(o.rowsH) || 1);
    if (overflow <= 1 || rows < 2) return { cols: 1, tight: false };
    const byWidth = Math.max(1, Math.min(MAX_COLS, Math.floor((o.avail + GAP) / (o.colMin + GAP))));
    // Hauteur visible pour les lignes / height left for the rows.
    const room = rowsH - overflow;
    let need = room > 0 ? Math.ceil(rowsH / room) : MAX_COLS;
    need = Math.max(1, Math.min(MAX_COLS, need, rows));
    const cols = Math.min(byWidth, need);
    if (cols === 1) return { cols: 1, tight: overflow <= rowsH * TIGHT_RATIO };
    // Reste a deborder une fois coupe ? Est-ce qu'en resserrant on tient ?
    const perCol = Math.ceil(rows / cols);
    const left = perCol * (rowsH / rows) - room;
    return { cols, tight: left > 1 && left <= (perCol * rowsH / rows) * TIGHT_RATIO };
  }

  // Lignes par colonne, de haut en bas / rows per column, top to bottom.
  function chunks(n, cols) {
    const per = Math.ceil(n / cols);
    const out = [];
    for (let i = 0; i < n; i += per) out.push([i, Math.min(n, i + per)]);
    return out;
  }

  const originals = new WeakMap(); // wrap -> table d'origine / original table

  function restore(scroller) {
    for (const wrap of Array.from(scroller.querySelectorAll(".ptc-wrap"))) {
      const t = originals.get(wrap);
      if (t) wrap.replaceWith(t); else wrap.remove();
    }
    for (const t of Array.from(scroller.querySelectorAll("table[data-ptc]"))) t.classList.remove("ptc-tight");
  }

  function markCuts(table) {
    const cuts = String(table.getAttribute("data-ptc-cuts") || "").split(",").map(Number).filter((n) => n > 0);
    const rows = table.tBodies[0] ? Array.from(table.tBodies[0].rows) : [];
    rows.forEach((r, i) => r.classList.toggle("ptc-cut", cuts.includes(i)));
  }

  function measureColMin(table) {
    table.classList.add("ptc-measure");
    const w = table.getBoundingClientRect().width;
    table.classList.remove("ptc-measure");
    return w + NAME_MIN;
  }

  function split(table, cols, tight) {
    const body = table.tBodies[0];
    const rows = Array.from(body.rows);
    const wrap = document.createElement("div");
    wrap.className = "ptc-wrap";
    wrap.style.setProperty("--ptc-cols", String(cols));
    for (const [a, b] of chunks(rows.length, cols)) {
      const t = table.cloneNode(false);
      t.removeAttribute("data-ptc");
      t.classList.add("ptc-part");
      if (tight) t.classList.add("ptc-tight");
      if (table.tHead) t.appendChild(table.tHead.cloneNode(true));
      const tb = document.createElement("tbody");
      for (let i = a; i < b; i++) tb.appendChild(rows[i].cloneNode(true));
      t.appendChild(tb);
      wrap.appendChild(t);
    }
    table.replaceWith(wrap);
    originals.set(wrap, table);
  }

  /* Met en page tous les tableaux `data-ptc` de `scroller` (l'element qui
     defile : corps du bloc, ou la tuile en carte unique).
     Lays out every `data-ptc` table inside the scrolling element. */
  function fit(scroller) {
    if (!scroller || !scroller.querySelectorAll) return;
    restore(scroller);
    for (const table of Array.from(scroller.querySelectorAll("table[data-ptc]"))) {
      markCuts(table);
      const body = table.tBodies[0];
      if (!body || body.rows.length < 2) continue;
      const overflow = scroller.scrollHeight - scroller.clientHeight;
      if (overflow <= 1) continue;
      const avail = table.parentElement ? table.parentElement.clientWidth : 0;
      if (!avail) continue;
      const p = plan({
        avail, colMin: measureColMin(table), rowsH: body.getBoundingClientRect().height,
        overflow, rows: body.rows.length
      });
      if (p.cols > 1) split(table, p.cols, p.tight);
      else if (p.tight) table.classList.add("ptc-tight");
    }
  }

  /* Pour une tuile en carte unique : refaire la mise en page quand la
     tuile change de taille. Renvoie une fonction d'arret.
     For a single-card tile: refit on resize. Returns a stop function. */
  function watch(scroller, onResize) {
    if (typeof ResizeObserver !== "function" || !scroller) return () => {};
    let pending = false;
    let last = "";
    const ro = new ResizeObserver(() => {
      const key = scroller.clientWidth + "x" + scroller.clientHeight;
      if (key === last || pending) return;
      last = key;
      pending = true;
      requestAnimationFrame(() => { pending = false; if (onResize) onResize(); else fit(scroller); });
    });
    ro.observe(scroller);
    return () => ro.disconnect();
  }

  window.PiBoardTableCols = { fit, watch, plan, chunks, MAX_COLS };
})();
