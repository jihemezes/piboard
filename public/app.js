/* ============================================================
   PiBoard - app.js
   Version 1.190.1

   Coeur du tableau de bord :
     - grille Gridstack (12 colonnes) et persistance serveur, plus un
       tiroir lateral de tuiles independant
     - chargement dynamique des widgets (catalogue serveur)
     - languette + barre d'outils escamotable (ajout, edition, reglages,
       aide, menu de sortie : reinitialiser le tableau de bord ou
       revenir au bureau de Raspberry Pi OS)
     - mode tactile optionnel : cibles agrandies partout (boutons,
       poignees, formulaires), formulaires de configuration repartis
       automatiquement en colonnes selon la hauteur reelle des sections
       (voir layoutFormColumns())
     - economiseur d'ecran : plages horaires en noir ou en diaporama
       (reutilise directement la classe SlideshowWidget), plus un
       declenchement manuel depuis la barre d'outils
     - aide integree bilingue (voir help-content.js), navigable par
       sommaire
     - theme jour/nuit automatique (calcul solaire NOAA local)
     - synchronisation multi-clients par SSE

   Dashboard core:
     - Gridstack grid (12 columns) with server persistence, plus an
       independent side tile drawer
     - dynamic widget loading (server catalog)
     - pull tab + collapsible toolbar (add, edit, settings, help, exit
       menu: reset the dashboard or return to the Raspberry Pi OS
       desktop)
     - optional touch mode: enlarged targets everywhere (buttons,
       handles, forms), config forms automatically laid out in columns
       based on each section's real height (see layoutFormColumns())
     - screen saver: time slots in black or slideshow mode (directly
       reuses the SlideshowWidget class), plus a manual trigger from the
       toolbar
     - built-in bilingual help (see help-content.js), browsable by table
       of contents
     - automatic day/night theme (local NOAA solar calc)
     - multi-client sync through SSE
   ============================================================ */
(function () {
  "use strict";

  const i18n = window.PiBoardI18n;
  const CLIENT_ID = "c-" + Math.random().toString(36).slice(2, 10);
  const COLS = 12; // colonnes du tableau ET du tiroir : Gridstack n'a de
  // regles CSS de largeur precompilees que pour 1 et 12 colonnes ; un autre
  // nombre (ex. 6) laisse les tuiles a largeur nulle, invisibles.
  // columns for the board AND the drawer: Gridstack only ships precompiled
  // width CSS rules for 1 and 12 columns; any other count (e.g. 6) leaves
  // tiles at zero width, invisible. The drawer stays compact simply
  // because its container is narrower (50vw), not via a different column count.

  let grid = null;
  /* Trois tiroirs independants (gauche existant, haut, droite),
     decrits generiquement pour eviter de tripler chaque bout de code
     qui les manipule. "axis" determine le sens de redimensionnement
     (x = largeur/pointeur horizontal, y = hauteur/pointeur vertical).
     "layoutKey"/"sizeKey" sont le nom et la forme utilises dans le
     layout persiste cote serveur -- "drawer"/"widthPct" est conserve
     tel quel pour le tiroir gauche afin de rester compatible avec les
     layouts deja enregistres avant l'ajout des deux autres tiroirs.
     Three independent drawers (existing left, top, right), described
     generically to avoid tripling every bit of code that manipulates
     them. "axis" determines the resize direction (x = width/horizontal
     pointer, y = height/vertical pointer). "layoutKey"/"sizeKey" are
     the name and shape used in the server-persisted layout --
     "drawer"/"widthPct" is kept as-is for the left drawer to stay
     compatible with layouts already saved before the other two drawers
     were added. */
  const DRAWER_DEFS = [
    { side: "left", zone: "drawer-left", axis: "x", cssVar: "--drawer-w",
      layoutKey: "drawer", sizeKey: "widthPct", defaultSizePct: 50,
      gridId: "drawerGrid", elId: "drawer", tabId: "drawerTab", resizeId: "drawerResize", emptyId: "drawerEmpty" },
    { side: "top", zone: "drawer-top", axis: "y", cssVar: "--drawer-top-h",
      layoutKey: "drawerTop", sizeKey: "heightPct", defaultSizePct: 40,
      gridId: "drawerGridTop", elId: "drawerTop", tabId: "drawerTopTab", resizeId: "drawerTopResize", emptyId: "drawerTopEmpty" },
    { side: "right", zone: "drawer-right", axis: "x", cssVar: "--drawer-right-w",
      layoutKey: "drawerRight", sizeKey: "widthPct", defaultSizePct: 38,
      gridId: "drawerGridRight", elId: "drawerRight", tabId: "drawerRightTab", resizeId: "drawerRightResize", emptyId: "drawerRightEmpty" }
  ];
  // Bornes communes aux 3 tiroirs : jusqu'a "quasi integralement" l'ecran
  // (96%), sans jamais descendre sous une taille utilisable.
  // Bounds shared by all 3 drawers: up to "almost entirely" the screen
  // (96%), never shrinking below a usable size.
  const DRAWER_MIN_PCT = 10;
  const DRAWER_MAX_PCT = 96; // borne du redimensionnement a la souris/au doigt -- la poignee doit rester saisissable / mouse/touch resize bound -- the handle must stay reachable
  const DRAWER_SETTINGS_MAX_PCT = 100; // borne des reglages generaux -- seule voie pour atteindre 100% (poignee alors hors ecran) / general settings bound -- the only way to reach 100% (handle would then be off-screen)
  const drawers = new Map(); // side -> { def, grid, el, sizePct }
  let drawerZIndexCounter = 500;
  let settings = null;
  let catalog = [];                 // manifestes / manifests
  const widgetClasses = new Map();  // id -> classe / class
  const tiles = new Map();          // tileId -> { conf, instance, manifest }
  let editing = false;
  let saveTimer = null;
  let themeTimer = null;
  let scheduleTicker = null;        // reevalue la planification des tuiles / re-evaluates tile scheduling

  /* ---------- Registre public des widgets / public widget registry ---------- */

  window.PiBoard = {
    registerWidget(id, klass) { widgetClasses.set(id, klass); },
    /* Charge le code d'une autre tuile et rend sa classe (1.185.0) : la
       tuile Carte meteo & avions reutilise telles quelles les tuiles Radar
       meteo et Avions en vue. Resout null si la tuile est inconnue.
       Loads another tile's code and returns its class: the Weather &
       aircraft map tile reuses the Radar and Planes tiles as they are. */
    loadWidget(id) {
      return ensureWidget(id).then(() => widgetClasses.get(id) || null);
    },
    /* Ouvre la bibliotheque d'images pour une tuile. Expose ici pour que
       les widgets n'aient pas a la reimplementer : ils fournissent leur
       identifiant media, la section qui les concerne, et ce qu'il faut
       rafraichir une fois l'image copiee chez eux.
       Opens the image library for a tile. Exposed here so widgets need
       not reimplement it: they supply their media id, the section that
       concerns them, and what to refresh once the image has been copied
       into their folder. */
    openLibrary(target, section, onPicked) { openLibrary(target, section, onPicked); },
    /* Fenetre de partage commune (1.176.0). Common share window. */
    share(d, opts) { return openShareSheet(d || {}, opts || {}); },
    /* Ouvre un lien externe ; en kiosque sur le Pi, l'affiche en QR code
       (1.177.0). Opens an external link; on the kiosk Pi, shows a QR code. */
    openLink(url, title) {
      if (!url) return;
      if (isKioskScreen()) { openQr(url, title); return; }
      const w = window.open(url, "_blank", "noopener");
      if (!w && /^https?:/i.test(url) && appIntegration.desktopApp === false) openQr(url, title);
    },
    /* Notification vers le telephone, par l'adresse des reglages generaux
       (Contenus et services -> Partage). Resout false si non configuree. */
    notifyPhone(d) {
      if (!settings || !settings.shareNotifyUrl) return Promise.resolve(false);
      return sendShareToPhone(d || {}).then(() => true, () => false);
    },
    /* Ouvre les reglages generaux sur une famille (general, look, layout,
       input, saver, content, project) et, au choix, une section.
       Opens the general settings on a family and, optionally, a section. */
    openSettings(family, section) { openSettings(family, section); },
    /* Ton ("dark" / "light") de la surface ou se trouve un element :
       une page ou un volet peut avoir son propre theme. Les widgets
       l'utilisent au lieu de lire <body> directement.
       Tone of the surface an element sits on: a page or drawer may have
       its own theme. Widgets use this instead of reading <body>. */
    toneOf(el) {
      const host = el && el.closest ? el.closest("[data-tone]") : null;
      return (host && host.dataset.tone) || document.body.dataset.theme || "dark";
    },
    /* Le mode edition est-il actif ? Les tuiles a grille interne
       (Formule 1, MotoGP) n'autorisent le deplacement de leurs blocs
       qu'en edition ; elles ecoutent aussi l'evenement
       « piboard:editing » emis a chaque bascule.
       Is edit mode on? Tiles with an inner grid only let their blocks
       move while editing; they also listen to the "piboard:editing"
       event fired on every toggle. */
    isEditing() { return editing; },
    /* UNE TUILE DANS UNE TUILE (1.151.0). La tuile Formule 1 affiche le
       plan du circuit en REUTILISANT la tuile Plan du circuit telle
       quelle, plutot qu'en recopiant ses mille lignes de dessin : une
       correction du trace profite ainsi aux deux. La tuile hote fournit
       l'element et les reglages, et doit appeler `destroy()` sur
       l'instance rendue quand elle disparait.
       A TILE INSIDE A TILE (1.151.0). The Formula 1 tile shows the
       circuit map by REUSING the Circuit map tile as is, rather than
       copying its thousand lines of drawing code: a fix to the outline
       then benefits both. The host supplies the element and settings,
       and must call destroy() on the returned instance when it goes. */
    embedWidget(id, el, overrides, opts) {
      /* `opts` (1.153.0) : { instanceId, onUpdate(patch) }. Un identifiant
         STABLE donne a la tuile hebergee son propre dossier d'images
         (bloc Logo), et `onUpdate` laisse la tuile hote enregistrer ses
         reglages -- sans cela, le logo choisi serait perdu au
         rechargement. A STABLE id gives the hosted tile its own image
         folder; onUpdate lets the host save its settings. */
      const o = opts || {};
      const Klass = widgetClasses.get(id);
      const manifest = catalog.find((m) => m.id === id) || null;
      if (!Klass || !el) return null;
      const instanceRef = { inst: null };
      const embedded = {
        el,
        settings: Object.assign({}, defaultsFor(manifest), overrides || {}),
        instanceId: o.instanceId || ("embed-" + id + "-" + Math.random().toString(36).slice(2, 8)),
        manifest,
        api: widgetApi,
        assetUrl(file) {
          const bust = assetVersion ? "?v=" + encodeURIComponent(assetVersion) : "";
          return "widgets/" + (manifest ? manifest.dir : id) + "/" + String(file) + bust;
        },
        /* Une tuile hebergee n'a pas de reglages enregistres a elle : ce
           sont ceux de la tuile hote qui la pilotent.
           A hosted tile has no saved settings of its own. */
        updateSettings(patch) {
          embedded.settings = Object.assign({}, embedded.settings, patch || {});
          if (instanceRef.inst && instanceRef.inst.ctx) instanceRef.inst.ctx.settings = Object.assign({}, instanceRef.inst.ctx.settings, patch || {});
          if (typeof o.onUpdate === "function") { try { o.onUpdate(Object.assign({}, patch || {})); } catch (e) { /* noop */ } }
        },
        i18n
      };
      try {
        const instance = new Klass(embedded);
        instanceRef.inst = instance;
        Promise.resolve(instance.init()).catch((e) => console.warn("[piboard] embedded widget init failed:", id, e));
        return instance;
      } catch (e) {
        console.warn("[piboard] embedded widget failed:", id, e);
        return null;
      }
    }
  };

  /* ---------- Petites aides / small helpers ---------- */

  const $ = (id) => document.getElementById(id);

  /* Active un element de facon fiable au clic souris ET au tap tactile.
     Sur un ecran tactile, l'evenement "click" synthetise a partir d'un
     tap peut etre retarde (~300ms) ou perdu selon le contexte, ce qui
     donne l'impression de clics "aleatoires" un coup sur deux. On ecoute
     donc "pointerup" (unifie souris + doigt + stylet, emis directement
     par le geste), avec un garde-fou : ne declencher que si le geste est
     un vrai tap/clic (bouton principal ou tactile), et pas la fin d'un
     glissement. Un fallback "click" reste branche pour les rares
     environnements sans Pointer Events (tres anciens navigateurs).
     Reliably activates an element on both mouse click AND touch tap.
     On a touchscreen, the "click" synthesized from a tap can be delayed
     (~300ms) or lost depending on context, giving the impression of
     "random" clicks working every other time. So we listen to
     "pointerup" (unifies mouse + finger + stylus, emitted directly by
     the gesture), with a guard: only fire on a real tap/click (primary
     or touch), not the end of a drag. A "click" fallback stays wired for
     the rare environments without Pointer Events (very old browsers). */
  function onActivate(el, handler) {
    if (!el) return;
    let usedPointer = false;
    if (window.PointerEvent) {
      el.addEventListener("pointerup", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return; // clic droit/milieu ignore
        usedPointer = true;
        handler(e);
      });
    }
    // Fallback : si Pointer Events indisponible, ou pour tout chemin qui
    // n'emettrait qu'un click classique. Le drapeau evite le double
    // declenchement quand pointerup a deja fait le travail.
    // Fallback: if Pointer Events unavailable, or for any path emitting
    // only a classic click. The flag prevents double firing when
    // pointerup already did the job.
    el.addEventListener("click", (e) => {
      if (usedPointer) { usedPointer = false; return; }
      handler(e);
    });
  }

  async function apiGet(url) {
    const r = await fetch(url, { headers: { "x-piboard-client": CLIENT_ID } });
    if (!r.ok) throw new Error(url + " -> " + r.status);
    return r.json();
  }

  async function apiPut(url, body) {
    const r = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-piboard-client": CLIENT_ID },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error(url + " -> " + r.status);
    return r.json();
  }

  async function apiPost(url, body) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-piboard-client": CLIENT_ID },
      body: JSON.stringify(body || {})
    });
    if (!r.ok) throw new Error(url + " -> " + r.status);
    return r.json();
  }

  async function apiDelete(url) {
    const r = await fetch(url, { method: "DELETE", headers: { "x-piboard-client": CLIENT_ID } });
    if (!r.ok) throw new Error(url + " -> " + r.status);
    return r.json();
  }

  const widgetApi = {
    state: {
      get: (key) => apiGet("/api/state/" + encodeURIComponent(key)).then((d) => d.value),
      put: (key, value) => apiPut("/api/state/" + encodeURIComponent(key), { value })
    },
    proxyUrl: (url) => "/api/proxy?url=" + encodeURIComponent(url),
    /* Cle CARTO des fonds de carte, partagee par les tuiles Trafic,
       Radar et Avions. Elle vit dans les reglages GENERAUX et non dans
       chaque tuile : les trois affichent le meme fond, et la ressaisir
       trois fois n'aurait aucun sens.
       Lue a l'appel et non capturee : `settings` est remplace a chaque
       enregistrement, une capture renverrait donc l'ancienne valeur
       apres modification.
       CARTO base map key, shared by the Traffic, Radar and Planes
       tiles. It lives in the GLOBAL settings rather than in each tile:
       all three show the same base map, and re-typing it three times
       would make no sense.
       Read at call time rather than captured: `settings` is replaced on
       every save, so a capture would return the stale value after a
       change. */
    cartoKey: () => (settings && settings.cartoKey ? String(settings.cartoKey).trim() : ""),
    /* Appelle une URL de notification (webhook) via le serveur, pour eviter
       tout probleme de CORS. Utilisable avec ntfy.sh, Voice Monkey (Alexa),
       l'API SMS Free Mobile, Home Assistant, Pushover, IFTTT, etc.
       Calls a notification URL (webhook) through the server, to avoid any
       CORS issue. Works with ntfy.sh, Voice Monkey (Alexa), the Free
       Mobile SMS API, Home Assistant, Pushover, IFTTT, etc. */
    notify(url, method, body) {
      if (!url) return Promise.resolve();
      return apiPut("/api/notify", { url, method: method || "GET", body: body || "" })
        .catch((e) => console.warn("[piboard] notify failed", e));
    }
  };

  /* ============================================================
     Alerte de tableau (flash plein ecran + son), duree controlable
     et interruptible. Utilisee par le compte a rebours ; exposee via
     widgetApi pour que d'autres widgets puissent s'en servir plus tard.
     Board alert (full-screen flash + sound), controllable duration and
     stoppable. Used by the countdown; exposed via widgetApi so other
     widgets can use it later too.
     ============================================================ */
  const boardAlert = (() => {
    function tone(ctx, t, freq, dur, type) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    function bellTone(ctx, t, freq, dur) {
      // Superposition de partiels non harmoniques : timbre approximatif de cloche
      // Stacked inharmonic partials: an approximate bell timbre
      [1, 2.4, 3.8].forEach((mult, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq * mult;
        const amp = 0.22 / (i + 1);
        gain.gain.setValueAtTime(amp, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
    }

    /* Chaque son planifie UN cycle a partir de t0 et renvoie sa duree en
       secondes (silence inclus avant la repetition suivante).
       Each sound schedules ONE cycle starting at t0 and returns its
       duration in seconds (including the gap before the next repeat). */
    const SOUNDS = {
      "beep-simple": (ctx, t0) => { tone(ctx, t0, 880, 0.3, "sine"); return 0.6; },
      "beep-double": (ctx, t0) => {
        tone(ctx, t0, 988, 0.15, "sine");
        tone(ctx, t0 + 0.22, 988, 0.15, "sine");
        return 0.75;
      },
      "siren-police": (ctx, t0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        gain.gain.setValueAtTime(0.28, t0);
        osc.frequency.setValueAtTime(600, t0);
        osc.frequency.linearRampToValueAtTime(900, t0 + 0.6);
        osc.frequency.linearRampToValueAtTime(600, t0 + 1.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 1.2);
        return 1.3;
      },
      "siren-firefighter": (ctx, t0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        gain.gain.setValueAtTime(0.2, t0);
        osc.frequency.setValueAtTime(500, t0);
        osc.frequency.linearRampToValueAtTime(760, t0 + 0.3);
        osc.frequency.linearRampToValueAtTime(500, t0 + 0.6);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 0.6);
        return 0.65;
      },
      "siren-fire-alarm": (ctx, t0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.value = 970;
        for (let i = 0; i < 4; i++) {
          const s = t0 + i * 0.15;
          gain.gain.setValueAtTime(0.0001, s);
          gain.gain.exponentialRampToValueAtTime(0.26, s + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, s + 0.11);
        }
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 0.65);
        return 0.7;
      },
      "siren-submarine": (ctx, t0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        gain.gain.setValueAtTime(0.3, t0);
        osc.frequency.setValueAtTime(300, t0);
        osc.frequency.exponentialRampToValueAtTime(140, t0 + 0.8);
        gain.gain.setValueAtTime(0.3, t0 + 0.8);
        gain.gain.linearRampToValueAtTime(0.0001, t0 + 1.0);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 1.0);
        return 1.4;
      },
      "bell-train": (ctx, t0) => {
        bellTone(ctx, t0, 1300, 0.5);
        bellTone(ctx, t0 + 0.45, 1300, 0.5);
        return 1.1;
      },
      "bell-door": (ctx, t0) => {
        bellTone(ctx, t0, 1046, 0.6);
        bellTone(ctx, t0 + 0.35, 784, 0.7);
        return 1.4;
      },
      "jingle": (ctx, t0) => {
        [523, 659, 784, 1046].forEach((f, i) => tone(ctx, t0 + i * 0.14, f, 0.16, "triangle"));
        return 1.0;
      }
    };

    /* state.dismiss regroupe les gestionnaires document (voir plus bas) :
       null quand aucune alerte n'est active, pour ne jamais laisser de
       gestionnaire globaux enregistres en dehors d'une alerte en cours.
       state.dismiss groups the document-level handlers (see below):
       null when no alert is active, so no global handler ever stays
       registered outside of an ongoing alert. */
    let state = { active: false, endTimer: null, soundTimer: null, flashEl: null, hintEl: null, ctx: null, onEndCb: null, dismiss: null };

    /* Retire les gestionnaires d'arret au tap n'importe ou sur l'ecran,
       poses par start() (voir plus bas). Removes the tap-anywhere
       dismiss handlers set up by start() (see below). */
    function removeDismissHandlers() {
      if (!state.dismiss) return;
      if (state.dismiss.pointerup) document.removeEventListener("pointerup", state.dismiss.pointerup);
      document.removeEventListener("click", state.dismiss.click);
      state.dismiss = null;
    }

    function stop() {
      clearTimeout(state.endTimer);
      clearTimeout(state.soundTimer);
      if (state.flashEl && state.flashEl.parentNode) state.flashEl.remove();
      if (state.hintEl && state.hintEl.parentNode) state.hintEl.remove();
      if (state.ctx) { try { state.ctx.close(); } catch (e) { /* deja ferme */ } }
      removeDismissHandlers();
      // onEnd toujours appele a l'arret, quelle qu'en soit la cause --
      // minuterie naturelle, bouton "Arreter" dedie d'une tuile, OU
      // tap n'importe ou sur l'ecran (voir start()) : chaque widget
      // n'a besoin d'implementer sa remise a jour d'affichage QU'UNE
      // FOIS, dans onEnd, plutot que de la dupliquer dans son propre
      // bouton "Arreter". Capture avant la remise a zero de l'etat, et
      // appele apres, pour que le code de l'appelant puisse lire
      // isActive()===false en toute coherence.
      // onEnd always called on stop, whatever the cause -- natural
      // timer, a tile's own dedicated "Stop" button, OR a tap anywhere
      // on the screen (see start()): each widget only needs to
      // implement its display reset ONCE, in onEnd, rather than
      // duplicating it in its own "Stop" button. Captured before the
      // state reset, called after, so the caller's code can read
      // isActive()===false consistently.
      const onEndCb = state.onEndCb;
      state = { active: false, endTimer: null, soundTimer: null, flashEl: null, hintEl: null, ctx: null, onEndCb: null, dismiss: null };
      if (onEndCb) onEndCb();
    }

    function start({ flash, soundName, durationMs, onEnd }) {
      stop(); // une seule alerte a la fois / only one alert at a time
      const dur = Math.max(1000, Math.min(300000, durationMs || 60000));
      state.active = true;
      state.onEndCb = onEnd || null;

      if (flash) {
        const overlay = document.createElement("div");
        overlay.className = "board-flash board-flash-loop";
        document.body.appendChild(overlay);
        state.flashEl = overlay;
      }

      // Pastille discrete rappelant qu'un tap n'importe ou sur l'ecran
      // arrete l'alerte -- affichee pour toute alerte (avec ou sans
      // flash, ex. son seul), puisque ce geste marche desormais dans
      // les deux cas (voir le gestionnaire de tap plus bas).
      // Discreet chip reminding that a tap anywhere on the screen stops
      // the alert -- shown for every alert (with or without flash, e.g.
      // sound-only), since the gesture now works either way (see the
      // tap handler below).
      const hint = document.createElement("div");
      hint.className = "board-tap-hint";
      hint.textContent = i18n.t("common.tapToStopAlert");
      document.body.appendChild(hint);
      state.hintEl = hint;

      if (soundName) {
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          const ctx = new Ctx();
          state.ctx = ctx;
          const gen = SOUNDS[soundName] || SOUNDS["beep-simple"];
          const endAt = ctx.currentTime + dur / 1000;
          const scheduleNext = () => {
            if (!state.active || ctx.currentTime >= endAt) return;
            const cycleDur = gen(ctx, ctx.currentTime + 0.03);
            state.soundTimer = setTimeout(scheduleNext, Math.max(60, (cycleDur - 0.03) * 1000));
          };
          scheduleNext();
        } catch (e) { /* pas d'audio disponible / no audio available */ }
      }

      state.endTimer = setTimeout(stop, dur);

      /* Arret au tap ou au clic N'IMPORTE OU sur l'ecran, meme sans le
         flash affiche (alerte sonore seule) : phase de propagation
         normale ("bubble"), PAS de capture. Un bouton "Arreter" dedie
         d'une tuile (Compte a rebours, alarme de l'Horloge...) appelle
         deja e.stopPropagation() sur son propre clic -- l'evenement
         n'atteint alors jamais ce gestionnaire, et le bouton garde
         l'entiere maitrise de son propre arret (pas de double
         declenchement qui ferait, par exemple, repartir un minuteur a
         zero au lieu de simplement l'arreter). Partout ailleurs sur
         l'ecran -- l'overlay de flash, une autre tuile, le fond --
         l'evenement remonte normalement et arrete l'alerte ici.
         Meme convention pointerup+repli click qu'onActivate() plus
         haut, pour la meme raison (reactivite tactile).
         Stop on ANY tap or click on the screen, even without the flash
         showing (sound-only alert): normal ("bubble") propagation
         phase, NOT capture. A tile's own dedicated "Stop" button
         (Countdown, Clock alarm...) already calls e.stopPropagation()
         on its own click -- the event then never reaches this handler,
         and the button keeps full control of its own stop path (no
         double-trigger that would, e.g., restart a timer from scratch
         instead of just stopping it). Everywhere else on the screen --
         the flash overlay, another tile, the background -- the event
         bubbles normally and stops the alert here. Same pointerup+click
         fallback convention as onActivate() above, for the same reason
         (touch responsiveness). */
      const pointerupHandler = window.PointerEvent ? (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return; // clic droit/milieu ignore
        stop();
      } : null;
      const clickHandler = () => stop();
      // Enregistrement differe (tick suivant) : si jamais startAlert()
      // etait un jour appelee de facon synchrone depuis l'intérieur
      // d'un gestionnaire de clic/tap, ce meme evenement en cours de
      // propagation ne doit pas immediatement re-arreter l'alerte qui
      // vient de demarrer. Aucun des appelants actuels (minuteries)
      // n'est dans ce cas, mais autant s'en premunir a peu de frais.
      // Deferred registration (next tick): if startAlert() were ever
      // called synchronously from within a click/tap handler, that same
      // still-propagating event must not immediately stop the alert
      // that was just started. None of the current callers (timers) are
      // in that situation, but it's cheap insurance regardless.
      setTimeout(() => {
        if (!state.active) return; // deja arretee entre-temps / already stopped in the meantime
        if (pointerupHandler) document.addEventListener("pointerup", pointerupHandler);
        document.addEventListener("click", clickHandler);
        state.dismiss = { pointerup: pointerupHandler, click: clickHandler };
      }, 0);
    }

    return { start, stop, isActive: () => state.active, SOUND_NAMES: Object.keys(SOUNDS) };
  })();

  widgetApi.startAlert = boardAlert.start;
  widgetApi.stopAlert = boardAlert.stop;
  widgetApi.isAlertActive = boardAlert.isActive;
  window.PiBoard.startAlert = boardAlert.start;
  window.PiBoard.stopAlert = boardAlert.stop;

  /* ============================================================
     Clavier virtuel (ecrans tactiles) / on-screen keyboard
     Mecanisme du coeur, applicable a tout input[type=text] et
     textarea de l'application (formulaires de reglages ET edition
     directe dans un widget, ex. bloc-notes). Bascule AZERTY/QWERTY
     selon la langue de l'interface. Se positionne au-dessus OU en
     dessous du champ actif selon la place disponible, pour ne
     jamais le masquer.
     Core mechanism, applicable to any input[type=text] and textarea
     in the app (settings forms AND direct in-widget editing, e.g.
     notes). Switches AZERTY/QWERTY based on the interface language.
     Positions itself above OR below the active field depending on
     available room, so it never covers it.
     ============================================================ */
  const vkb = (() => {
    const LAYOUTS = {
      fr: {
        letters: [
          ["a", "z", "e", "r", "t", "y", "u", "i", "o", "p"],
          ["q", "s", "d", "f", "g", "h", "j", "k", "l", "m"],
          ["w", "x", "c", "v", "b", "n", "'", "-"]
        ],
        symbols: [
          ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
          ["@", "#", "&", "_", "(", ")", "€", "%", "+", "="],
          ["!", "?", ",", ".", ";", ":", "/", "\""]
        ]
      },
      en: {
        letters: [
          ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
          ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
          ["z", "x", "c", "v", "b", "n", "m", "'", "-"]
        ],
        symbols: [
          ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
          ["@", "#", "&", "_", "(", ")", "$", "%", "+", "="],
          ["!", "?", ",", ".", ";", ":", "/", "\""]
        ]
      }
    };

    let enabled = false;
    let lang = "en";
    let panel = null;
    let target = null;   // element input/textarea actif
    let shift = false;
    let page = "letters"; // "letters" | "symbols"
    let kind = "text";    // famille du champ actif / family of the active field
    let buf = "";         // saisie en cours des pavés / pad entry in progress
    let fresh = true;     // le prochain chiffre remplace la valeur / next digit replaces the value
    let origin = "";      // valeur a l'ouverture, restauree si la saisie est incomplete / value at open

    /* Famille de saisie d'un champ : "text" (clavier de lettres), ou l'un
       des pavés — "number", "time", "datetime". null : pas de clavier.
       Les flèches natives d'un champ numerique (quelques pixels) sont
       impossibles a viser au doigt : en tactile, ces champs recoivent un
       PAVE a grandes touches, plus un pave pour l'heure et la date.
       Input family of a field: "text" (letter keyboard) or one of the
       pads. The native arrows of a number field are a few pixels wide and
       cannot be hit with a finger: on touch these fields get a big-key PAD,
       and the time and date fields get one too. */
    function kindOf(el) {
      if (!el || el.readOnly || el.disabled) return null;
      if (el.tagName === "TEXTAREA") return "text";
      if (el.tagName !== "INPUT") return null;
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (t === "text" || t === "url" || t === "search" || t === "password" || t === "email" || t === "tel") return "text";
      if (t === "number") return "number";
      if (t === "time") return "time";
      if (t === "datetime-local") return "datetime";
      return null;
    }
    const isTypable = (el) => kindOf(el) !== null;

    function insertAtCursor(text) {
      if (!target) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      const before = target.value.slice(0, start);
      const after = target.value.slice(end);
      target.value = before + text + after;
      const pos = start + text.length;
      target.setSelectionRange(pos, pos);
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function backspace() {
      if (!target) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      if (start === end && start > 0) {
        target.value = target.value.slice(0, start - 1) + target.value.slice(end);
        target.setSelectionRange(start - 1, start - 1);
      } else {
        target.value = target.value.slice(0, start) + target.value.slice(end);
        target.setSelectionRange(start, start);
      }
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function keyBtn(label, cls, handler) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vkb-key" + (cls ? " " + cls : "");
      b.textContent = label;
      // pointerdown + preventDefault : le champ actif ne perd jamais le focus
      // pointerdown + preventDefault: the active field never loses focus
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); handler(); });
      return b;
    }

    /* ---------- Pavés : nombre, heure, date ---------- */
    const isFrac = (el) => { const st = el.getAttribute("step"); return st === "any" || (st != null && st !== "" && Number(st) % 1 !== 0); };
    const numAttr = (el, a) => { const v = el.getAttribute(a); return v == null || v === "" ? null : Number(v); };
    const stepOf = (el) => { const st = Number(el.getAttribute("step")); return st > 0 ? st : 1; };
    const decimals = (x) => (String(x).split(".")[1] || "").length;
    const pad2 = (n) => String(n).padStart(2, "0");

    /* Masque d'heure et de date : seuls les chiffres se saisissent, les
       separateurs se placent d'eux-memes (« 1830 » -> « 18:30 »).
       Time and date mask: only digits are typed, separators place
       themselves. */
    function maskOf() {
      if (kind === "time") return { pattern: "HH:MM", len: 4 };
      return lang === "fr" ? { pattern: "DD/MM/YYYY HH:MM", len: 12 } : { pattern: "MM/DD/YYYY HH:MM", len: 12 };
    }
    function maskText(digits) {
      const m = maskOf();
      let i = 0;
      return m.pattern.replace(/[DMYH]/g, () => (i < digits.length ? digits[i++] : "_"));
    }
    /* Valeur du champ d'apres les chiffres saisis, ou null si incomplet
       ou impossible (31/02, 25:00...). Value of the field from the typed
       digits, or null when incomplete or impossible. */
    function maskValue(digits) {
      const m = maskOf();
      if (digits.length !== m.len) return null;
      const f = { D: "", M: "", Y: "", H: "", m: "" };
      let i = 0, seenH = false;
      for (const c of m.pattern) {
        if (!/[DMYH]/.test(c)) continue;
        const d = digits[i++];
        if (c === "M" && seenH) f.m += d; else { f[c] += d; if (c === "H") seenH = true; }
      }
      const hh = Number(f.H), minutes = Number(f.m);
      if (hh > 23 || minutes > 59) return null;
      if (kind === "time") return pad2(hh) + ":" + pad2(minutes);
      const y = Number(f.Y), mo = Number(f.M), d = Number(f.D);
      const dt = new Date(y, mo - 1, d);
      if (!(y >= 1000) || dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
      return String(y).padStart(4, "0") + "-" + pad2(mo) + "-" + pad2(d) + "T" + pad2(hh) + ":" + pad2(minutes);
    }
    /* Chiffres a partir d'une valeur existante. Digits from an existing value. */
    function maskDigits(value) {
      const m = String(value || "").match(kind === "time" ? /^(\d\d):(\d\d)/ : /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
      if (!m) return "";
      if (kind === "time") return m[1] + m[2];
      const [, y, mo, d, h, mi] = m;
      return (lang === "fr" ? d + mo : mo + d) + y + h + mi;
    }

    function commitPad() {
      if (!target) return;
      let v = null;
      if (kind === "number") {
        const n = Number(buf);
        if (buf !== "" && buf !== "-" && !/[.]$/.test(buf) && Number.isFinite(n)) v = buf;
      } else v = maskValue(buf);
      if (v !== null) {
        target.value = v;
        target.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }

    function padKey(ch) {
      if (kind === "number") {
        if (fresh) { buf = ""; fresh = false; }
        if (ch === "." && (buf.includes(".") || !isFrac(target))) return;
        if (ch === "." && (buf === "" || buf === "-")) buf += "0";
        buf += ch;
      } else {
        if (fresh) { buf = ""; fresh = false; }
        if (buf.length >= maskOf().len) return;
        buf += ch;
      }
      commitPad(); render();
    }
    function padBack() {
      if (fresh) { fresh = false; buf = buf.slice(0, -1); } else buf = buf.slice(0, -1);
      commitPad(); render();
    }
    function padClear() { buf = ""; fresh = false; render(); }
    function padSign() {
      fresh = false;
      buf = buf.startsWith("-") ? buf.slice(1) : "-" + buf;
      commitPad(); render();
    }
    function padStep(dir) {
      if (kind !== "number") return;
      const st = stepOf(target), mn = numAttr(target, "min"), mx = numAttr(target, "max");
      const cur = Number(buf);
      let v = (Number.isFinite(cur) && buf !== "" && buf !== "-" ? cur : (mn != null ? mn : 0)) + dir * st;
      if (mn != null) v = Math.max(mn, v);
      if (mx != null) v = Math.min(mx, v);
      buf = String(Number(v.toFixed(Math.max(decimals(st), decimals(mn != null ? mn : 0)))));
      fresh = true;
      commitPad(); render();
    }

    /* A la fermeture : une valeur numerique hors bornes est ramenee a la
       borne, une saisie incomplete restitue la valeur d'origine.
       On close: an out-of-range number is clamped to its bound, an
       incomplete entry gives the original value back. */
    function finalizePad() {
      if (!target || kind === "text") return;
      let v;
      if (kind === "number") {
        const n = Number(buf);
        if (buf === "" || !Number.isFinite(n)) v = origin;
        else {
          const mn = numAttr(target, "min"), mx = numAttr(target, "max");
          let c = n;
          if (mn != null) c = Math.max(mn, c);
          if (mx != null) c = Math.min(mx, c);
          v = String(c);
        }
      } else {
        v = maskValue(buf);
        if (v === null) v = origin;
      }
      if (target.value !== v) target.value = v;
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function renderPad() {
      panel.innerHTML = "";
      panel.classList.add("vkb-pad");
      const label = (target.closest("label") && target.closest("label").querySelector("span")) || null;
      const head = document.createElement("div");
      head.className = "vkb-head";
      if (label && label.textContent.trim()) {
        const l = document.createElement("div");
        l.className = "vkb-label";
        l.textContent = label.textContent.trim();
        head.appendChild(l);
      }
      const line = document.createElement("div");
      line.className = "vkb-line";
      let bad = false, shown;
      if (kind === "number") {
        shown = buf === "" ? "—" : buf;
        const n = Number(buf), mn = numAttr(target, "min"), mx = numAttr(target, "max");
        bad = buf !== "" && Number.isFinite(n) && ((mn != null && n < mn) || (mx != null && n > mx));
        line.appendChild(keyBtn("−", "vkb-step", () => padStep(-1)));
        const disp = document.createElement("div");
        disp.className = "vkb-disp" + (bad ? " vkb-bad" : "");
        disp.textContent = shown;
        line.appendChild(disp);
        line.appendChild(keyBtn("+", "vkb-step", () => padStep(1)));
      } else {
        const disp = document.createElement("div");
        disp.className = "vkb-disp vkb-mask" + (buf.length === maskOf().len && maskValue(buf) === null ? " vkb-bad" : "");
        disp.textContent = maskText(buf);
        line.appendChild(disp);
      }
      head.appendChild(line);
      if (kind === "number") {
        const mn = numAttr(target, "min"), mx = numAttr(target, "max");
        if (mn != null || mx != null) {
          const r = document.createElement("div");
          r.className = "vkb-range";
          r.textContent = (mn != null ? mn : "") + " – " + (mx != null ? mx : "");
          head.appendChild(r);
        }
      }
      panel.appendChild(head);

      const row = (keys) => {
        const r = document.createElement("div");
        r.className = "vkb-row";
        keys.forEach((k) => r.appendChild(k));
        panel.appendChild(r);
      };
      const digit = (d) => keyBtn(d, "", () => padKey(d));
      const spacer = () => { const e = document.createElement("span"); e.className = "vkb-key vkb-gap"; return e; };
      const mnV = kind === "number" ? numAttr(target, "min") : null;
      const canNeg = kind === "number" && (mnV == null || mnV < 0);
      row([digit("7"), digit("8"), digit("9"), keyBtn("⌫", "vkb-wide", padBack)]);
      row([digit("4"), digit("5"), digit("6"), keyBtn(i18n.t("vkb.clear"), "vkb-wide", padClear)]);
      row([digit("1"), digit("2"), digit("3"), canNeg ? keyBtn("±", "vkb-wide", padSign) : spacer()]);
      row([digit("0"), kind === "number" && isFrac(target) ? keyBtn(".", "", () => padKey(".")) : spacer(),
        keyBtn(i18n.t("vkb.done"), "vkb-wide vkb-done", () => hide())]);
      reposition();
    }

    function render() {
      if (!panel) return;
      if (kind !== "text") return renderPad();
      panel.classList.remove("vkb-pad");
      panel.innerHTML = "";
      const layout = LAYOUTS[lang] || LAYOUTS.en;
      const rows = page === "symbols" ? layout.symbols : layout.letters;

      rows.forEach((row, i) => {
        const rowEl = document.createElement("div");
        rowEl.className = "vkb-row";
        row.forEach((ch) => {
          const label = page === "letters" && shift ? ch.toUpperCase() : ch;
          rowEl.appendChild(keyBtn(label, "", () => insertAtCursor(label)));
        });
        if (i === rows.length - 1 && page === "letters") {
          rowEl.appendChild(keyBtn("⌫", "vkb-wide", backspace));
        }
        panel.appendChild(rowEl);
      });

      const bottom = document.createElement("div");
      bottom.className = "vkb-row";
      bottom.appendChild(keyBtn(
        page === "letters" ? i18n.t("vkb.symbols") : i18n.t("vkb.letters"),
        "vkb-wide",
        () => { page = page === "letters" ? "symbols" : "letters"; render(); }
      ));
      if (page === "letters") {
        bottom.appendChild(keyBtn(i18n.t("vkb.shift"), "vkb-wide" + (shift ? " vkb-active" : ""),
          () => { shift = !shift; render(); }));
      }
      bottom.appendChild(keyBtn(i18n.t("vkb.space"), "vkb-space", () => insertAtCursor(" ")));
      if (page === "symbols") {
        bottom.appendChild(keyBtn("⌫", "vkb-wide", backspace));
      }
      bottom.appendChild(keyBtn(i18n.t("vkb.done"), "vkb-wide vkb-done", () => hide()));
      panel.appendChild(bottom);

      reposition();
    }

    /* Place le clavier au-dessus OU en dessous du champ actif, selon la
       place disponible, pour ne jamais le recouvrir.
       Places the keyboard above OR below the active field, depending on
       available room, so it never covers it. */
    function reposition() {
      if (!panel || !target) return;
      const rect = target.getBoundingClientRect();
      const kbH = panel.offsetHeight || 230;
      const margin = 10;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      let top;
      if (spaceBelow >= kbH + margin || spaceBelow >= spaceAbove) {
        top = Math.min(rect.bottom + margin, window.innerHeight - kbH - margin);
      } else {
        top = Math.max(margin, rect.top - kbH - margin);
      }
      top = Math.max(margin, Math.min(top, window.innerHeight - kbH - margin));
      panel.style.top = top + "px";
    }

    function show(el) {
      if (!enabled || !isTypable(el)) return;
      if (target && target !== el) finalizePad();
      target = el;
      kind = kindOf(el);
      shift = false;
      page = "letters";
      fresh = true;
      origin = kind === "text" ? "" : el.value;
      buf = kind === "number" ? String(el.value || "") : (kind === "text" ? "" : maskDigits(el.value));
      if (!panel) panel = $("vkb");
      panel.hidden = false;
      render();
    }

    function hide() {
      finalizePad();
      if (panel) panel.hidden = true;
      if (target && document.activeElement === target) target.blur();
      target = null;
    }

    function attach() {
      document.addEventListener("focusin", (e) => {
        if (isTypable(e.target)) show(e.target);
        else if (panel && !panel.hidden && !panel.contains(e.target)) hide();
      });
      window.addEventListener("resize", () => { if (panel && !panel.hidden) reposition(); });
    }

    return {
      attach,
      setEnabled(v) {
        enabled = v;
        // Les flèches natives des champs numeriques ne se masquent que si
        // le pave est la pour les remplacer (voir style.css).
        // Native number arrows are only hidden when the pad is there to
        // replace them.
        document.body.classList.toggle("vkb-on", !!v);
        if (!v) hide();
      },
      setLang(l) { lang = l === "fr" ? "fr" : "en"; if (panel && !panel.hidden) render(); },
      hide
    };
  })();

  /* ---------- Theme : calcul solaire NOAA simplifie ----------
     Retourne {sunrise, sunset} en heures locales decimales.
     Returns {sunrise, sunset} as local decimal hours. */
  function solarTimes(date, lat, lon) {
    const rad = Math.PI / 180;
    const day = Math.floor((date - new Date(date.getFullYear(), 0, 0)) / 86400000);
    const gamma = (2 * Math.PI / 365) * (day - 1 + (date.getHours() - 12) / 24);
    const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
      - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    const cosHa = (Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)))
      - Math.tan(lat * rad) * Math.tan(decl);
    if (cosHa > 1 || cosHa < -1) {
      // Jour ou nuit polaire / polar day or night
      return cosHa > 1 ? { sunrise: 12, sunset: 12 } : { sunrise: 0, sunset: 24 };
    }
    const ha = Math.acos(cosHa) / rad;
    const tzOffset = -date.getTimezoneOffset(); // minutes
    const sunrise = (720 - 4 * (lon + ha) - eqtime + tzOffset) / 60;
    const sunset = (720 - 4 * (lon - ha) - eqtime + tzOffset) / 60;
    return { sunrise, sunset };
  }

  /* ============================================================
     Themes de couleurs (1.111.0)
     ============================================================
     Le catalogue, les calculs et le garde-fou de lisibilite sont dans
     themes.js (module pur, teste hors ligne). Ici : l'APPLICATION des
     jetons au bon endroit.
       - theme du board : sur <body>, donc partout (tuiles, volets,
         fenetres, barre d'outils) ;
       - theme d'une page (mode tableau de bord) ou d'un volet (mode
         classique) : sur le conteneur de la page ou du volet, qui
         redefinit les variables pour ses seuls descendants ;
       - couleur personnalisee d'une tuile : inchangee, elle l'emporte
         toujours.
     Le reglage Jour / Nuit / Auto choisit la variante ; un theme a
     variante unique l'ignore.

     Colour themes. Catalogue, maths and readability guard live in
     themes.js (pure module, tested offline). Here: APPLYING the tokens
     in the right place -- board theme on <body> (everywhere), page or
     drawer theme on that container only (it redefines the variables for
     its descendants), a tile's custom colour still wins. Day / Night /
     Auto picks the variant; a single-variant theme ignores it. */
  const TH = window.PiBoardThemes;
  const DEFAULT_COLORS = {
    dark: { bg: "#0B0E14", tile: "#141926" },
    light: { bg: "#EFEDE7", tile: "#FFFFFF" }
  };
  const THEME_VAR_NAMES = Object.values(TH.CSS_VARS);
  const drawerThemes = { left: null, top: null, right: null };
  // Apercu en cours (selecteur ou editeur) : remplace temporairement le
  // theme d'une cible sans rien enregistrer.
  // Preview in progress (picker or editor): temporarily replaces a
  // target's theme without saving anything.
  let themePreview = null; // { target, theme (objet construit) | null = heriter, mode }

  function currentColors() {
    const t = TH.piboardTheme(settings.colors);
    return {
      dark: { bg: t.dark.bg, tile: t.dark.tile },
      light: { bg: t.light.bg, tile: t.light.tile }
    };
  }

  function userThemes() {
    const list = Array.isArray(settings && settings.userThemes) ? settings.userThemes : [];
    return list.map(TH.sanitizeUserTheme).filter(Boolean).map(TH.build);
  }

  function allThemes() {
    return [TH.piboardTheme(settings && settings.colors)]
      .concat(TH.builtinThemes().filter((t) => t.id !== "piboard"))
      .concat(userThemes());
  }

  function themeById(id) {
    if (!id) return null;
    return allThemes().find((t) => t.id === id) || null;
  }

  function themeName(t) {
    if (!t) return i18n.t("theme.inherit");
    return (t.name && (t.name[i18n.lang] || t.name.fr || t.name.en)) || t.id;
  }

  function resolvedMode() {
    let mode = settings.theme;
    if (mode === "auto") {
      const now = new Date();
      const { sunrise, sunset } = solarTimes(now, settings.latitude, settings.longitude);
      const h = now.getHours() + now.getMinutes() / 60;
      mode = (h >= sunrise && h < sunset) ? "light" : "dark";
    }
    return mode === "light" ? "light" : "dark";
  }

  function setThemeVars(el, theme, mode) {
    const v = TH.variant(theme, mode);
    const vars = TH.toCssVars(v, theme.style);
    for (const [k, val] of Object.entries(vars)) el.style.setProperty(k, val);
    const tone = TH.toneOf(theme, mode);
    el.dataset.tone = tone;
    el.style.colorScheme = tone;
    return tone;
  }

  function clearThemeVars(el) {
    for (const k of THEME_VAR_NAMES) el.style.removeProperty(k);
    delete el.dataset.tone;
    el.style.colorScheme = "";
    delete el.dataset.themeId;
    el.classList.remove("pb-themed");
  }

  /* Cibles : { kind: "board" } | { kind: "page", index } | { kind: "drawer", side } */
  function sameTarget(a, b) {
    return !!a && !!b && a.kind === b.kind && a.index === b.index && a.side === b.side;
  }

  function targetThemeId(target) {
    if (target.kind === "board") return settings.themeId || "piboard";
    if (target.kind === "drawer") return drawerThemes[target.side] || null;
    const p = target.index === 0 ? mainPage : pages[target.index - 1];
    return (p && p.themeId) || null;
  }

  function targetElement(target) {
    if (target.kind === "board") return document.body;
    if (target.kind === "drawer") { const d = drawers.get(target.side); return d ? d.el : null; }
    const p = pageAt(target.index);
    return p ? p.el : null;
  }

  function targetLabel(target) {
    if (target.kind === "board") return i18n.t("theme.target.board");
    if (target.kind === "drawer") return i18n.t("theme.drawerFull." + target.side);
    const p = pageAt(target.index);
    return (p && p.name) || (i18n.t("dash.page") + " " + (target.index + 1));
  }

  function allTargets() {
    const out = [{ kind: "board" }];
    for (let i = 0; i < pageCount(); i++) out.push({ kind: "page", index: i });
    for (const side of Object.keys(drawerThemes)) out.push({ kind: "drawer", side });
    return out;
  }

  /* Applique TOUS les themes : board, pages, volets. Idempotent.
     Applies ALL themes: board, pages, drawers. Idempotent. */
  function applyTheme() {
    const baseMode = resolvedMode();
    for (const target of allTargets()) {
      const el = targetElement(target);
      if (!el) continue;
      const preview = themePreview && sameTarget(themePreview.target, target) ? themePreview : null;
      const mode = preview && preview.mode ? preview.mode : baseMode;
      let theme;
      if (preview) theme = preview.theme;
      else theme = themeById(targetThemeId(target));
      if (target.kind === "board") {
        theme = theme || TH.piboardTheme(settings.colors);
        const tone = setThemeVars(el, theme, mode);
        // data-theme reste la reference historique des widgets et du CSS.
        // data-theme stays the historical reference for widgets and CSS.
        el.dataset.theme = tone;
        el.dataset.themeId = theme.id;
      } else if (theme) {
        setThemeVars(el, theme, mode);
        el.dataset.themeId = theme.id;
        el.classList.add("pb-themed");
      } else if (preview && preview.mode) {
        // Heriter, mais apercu d'une autre variante : on applique celle
        // du board dans ce mode. / Inheriting while previewing another
        // variant: apply the board's in that mode.
        setThemeVars(el, themeById(settings.themeId || "piboard") || TH.piboardTheme(settings.colors), mode);
        el.classList.add("pb-themed");
      } else {
        clearThemeVars(el);
      }
    }
    /* Les tuiles transparentes calculent leur couleur de texte d'apres le
       fond REELLEMENT visible derriere elles : tout changement de theme
       change la reponse.
       Transparent tiles compute their text colour from the background
       actually visible behind them: any theme change changes the
       answer. */
    for (const rec of tiles.values()) {
      const ts = rec.conf && rec.conf.settings;
      if (ts && (ts._transparent || ts.tileTheme)) applyTileColor(rec);
    }
    applyHelpTheme();
    window.dispatchEvent(new CustomEvent("piboard:theme"));
    clearTimeout(themeTimer);
    if (settings.theme === "auto") themeTimer = setTimeout(applyTheme, 60000);
  }

  /* ---------- Chargement des widgets / widget loading ---------- */

  /* Version de l'application, servie par /api/version et injectee dans
     l'URL des fichiers de widgets. Le serveur envoie pourtant deja
     "no-cache, must-revalidate" sur le JS et le CSS ; mais une
     revalidation suppose que le navigateur INTERROGE le serveur, ce qui
     n'arrive pas toujours dans une application Electron empaquetee, ni
     apres une mise a jour automatique ou l'ancien service worker et le
     cache disque peuvent survivre. Une URL qui CHANGE a chaque version
     ne laisse aucune place a l'ambiguite : ce n'est plus la meme
     ressource, elle est forcement rechargee.
     App version, served by /api/version and injected into widget file
     URLs. The server already sends "no-cache, must-revalidate" on JS and
     CSS; but revalidating assumes the browser ASKS the server, which does
     not always happen in a packaged Electron app, nor after an auto-update
     where the old service worker and disk cache can survive. A URL that
     CHANGES with every version leaves no room for ambiguity: it is no
     longer the same resource, so it must be reloaded. */
  let assetVersion = "";

  async function loadAssetVersion() {
    try {
      const r = await fetch("/api/version");
      assetVersion = String((await r.json()).version || "");
    } catch (e) {
      // Sans version on retombe sur le comportement precedent : pas de
      // parametre, donc le cache HTTP normal. Degradation, pas panne.
      // With no version we fall back to the previous behaviour: no
      // parameter, so plain HTTP caching. Degraded, not broken.
      assetVersion = "";
    }
  }

  /* 1.181.0 - Chargement des tuiles a la demande. Chaque tuile n'est
     chargee qu'une fois (promesse memorisee) : au demarrage, seules
     celles de la disposition (et leurs tuiles hebergees) ; les autres
     juste apres, en tache de fond, ou a la premiere utilisation.
     On-demand tile loading. Each tile loads once (memoized promise): at
     startup only those in the layout (and their hosted tiles); the
     others right after, in the background, or on first use. */
  const widgetLoads = new Map();
  function ensureWidget(id) {
    const manifest = catalog.find((m) => m.id === id);
    if (!manifest) return Promise.resolve(false);
    return loadWidgetAssets(manifest);
  }
  /* Identifiants de tuiles cites dans la disposition (toutes pages et
     tiroirs) / tile ids found anywhere in the layout (all pages, drawers) */
  function usedWidgetIds(layout) {
    const ids = new Set(["circuit", "logo", "slideshow"]); // hebergees / hosted
    const known = new Set(catalog.map((m) => m.id));
    (function walk(v) {
      if (!v || typeof v !== "object") return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (typeof v.widget === "string" && known.has(v.widget)) ids.add(v.widget);
      for (const k in v) walk(v[k]);
    })(layout);
    return ids;
  }

  function loadWidgetAssets(manifest) {
    if (widgetLoads.has(manifest.id)) return widgetLoads.get(manifest.id);
    const p = loadWidgetAssetsNow(manifest);
    widgetLoads.set(manifest.id, p);
    return p;
  }
  function loadWidgetAssetsNow(manifest) {
    return new Promise((resolve) => {
      const base = "widgets/" + manifest.dir + "/";
      const bust = assetVersion ? "?v=" + encodeURIComponent(assetVersion) : "";
      if (manifest.css !== false) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = base + "widget.css" + bust;
        document.head.appendChild(link);
      }
      const script = document.createElement("script");
      script.src = base + "widget.js" + bust;
      script.onload = () => resolve(true);
      script.onerror = () => { console.warn("[piboard] widget js failed:", manifest.id); resolve(false); };
      document.body.appendChild(script);
    });
  }

  /* ---------- Tuiles / tiles ---------- */

  /* Icone des reglages de tuile : des curseurs, PAS un engrenage.

     L'icone precedente (un cercle entoure de huit rayons droits) etait un
     engrenage simplifie, mais en supprimant les lobes elle etait devenue
     le pictogramme d'un soleil -- ce que les utilisateurs lisaient
     effectivement. Reprendre le vrai engrenage de la barre d'outils ne
     reglait pas le probleme : il est rendu a 44 px dans le dock contre
     15 px ici, et ses dents s'agglutinent a cette taille.

     Les curseurs n'ont aucun detail sous 2 px, donc restent francs en
     15 px. Bonus : deux icones distinctes separent visuellement les deux
     niveaux de reglages (engrenage = general, curseurs = cette tuile),
     confusion que le guide de demarrage rapide signale comme la plus
     frequente. La barre d'outils garde son engrenage inchange.

     Tile settings icon: sliders, NOT a gear.

     The previous icon (a circle ringed by eight straight rays) was a
     simplified gear, but dropping the lobes turned it into the pictogram
     of a sun -- which is what users actually read. Reusing the toolbar's
     real gear would not have fixed it: it renders at 44 px in the dock
     versus 15 px here, and its teeth clog together at that size.

     Sliders have no detail below 2 px, so they stay crisp at 15 px.
     Bonus: two distinct icons visually separate the two levels of
     settings (gear = global, sliders = this tile), the confusion the
     quick start guide flags as the most common one. The toolbar keeps
     its gear unchanged. */
  function tileMarkup(conf, manifest) {
    const name = i18n.fromManifest(manifest ? manifest.name : conf.widget);
    return `
      <div class="tile-head">
        <span class="tile-name">${name}</span>
        <button class="tile-btn tile-gear" title="${i18n.t("tile.settings")}">
          <svg viewBox="0 0 24 24"><path d="M3 7h11M18 7h3M3 17h5M12 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>
        </button>
        <button class="tile-btn tile-x" title="${i18n.t("tile.remove")}">
          <svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>
        </button>
      </div>
      <div class="tile-title" hidden>
        <img src="widgets/${manifest ? manifest.dir : conf.widget}/icon.svg" alt="">
        <span class="tile-title-text"></span>
      </div>
      <div class="tile-body"></div>`;
  }

  /* Barre de titre universelle : optionnelle sur chaque tuile.
     Texte = titre personnalise, sinon nom du widget (langue courante).
     Universal title bar: optional on every tile. Text = custom title,
     otherwise the widget name in the current language. */
  function applyTitleBar(rec) {
    const bar = rec.el.querySelector(".tile-title");
    if (!bar) return;
    const s = rec.conf.settings || {};
    const show = s._showTitle != null ? !!s._showTitle : !!(rec.manifest && rec.manifest.titleBar);
    bar.hidden = !show;
    bar.querySelector(".tile-title-text").textContent =
      s._title || s.title || (rec.manifest ? i18n.fromManifest(rec.manifest.name) : rec.conf.widget);
  }

  /* Couleur de tuile personnalisee : independante du theme jour/nuit et des
     couleurs globales. Vide/desactivee = couleur de tuile du theme courant.
     Custom tile color: independent from the day/night theme and global
     colors. Empty/disabled = current theme's tile color. */
  /* Luminance perceptuelle approximative d'une couleur hex (0 = noir, 1 = blanc)
     Approximate perceptual luminance of a hex color (0 = black, 1 = white) */
  function relLuminance(hex) {
    const c = (hex || "").replace("#", "");
    if (c.length !== 6) return 0.5;
    const r = parseInt(c.substr(0, 2), 16) / 255;
    const g = parseInt(c.substr(2, 2), 16) / 255;
    const b = parseInt(c.substr(4, 2), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const LIGHT_TEXT_PALETTE = { "--text": "#F3F5FA", "--muted": "#C3C9DB", "--faint": "#9AA1B8",
    "--tile-edge": "rgba(255,255,255,0.18)", "--field-bg": "rgba(255,255,255,0.08)" };
  const DARK_TEXT_PALETTE = { "--text": "#1B1F2A", "--muted": "#5B6272", "--faint": "#848CA0",
    "--tile-edge": "rgba(0,0,0,0.14)", "--field-bg": "rgba(0,0,0,0.05)" };
  const OVERRIDE_PROPS = Object.keys(LIGHT_TEXT_PALETTE);

  /* Le fond de page est-il sombre ? On lit la couleur REELLEMENT
     calculee sur le plateau plutot que la variable `--bg` : un theme
     personnalise, une couleur de page ou un mode jour/nuit peuvent
     l'avoir remplacee, et c'est la couleur affichee qui compte.
     `getComputedStyle` renvoie du "rgb(r, g, b)" : on le convertit avant
     d'en calculer la luminosite, `relLuminance` attendant du
     hexadecimal. Faute de mesure exploitable, on retombe sur le theme
     declare -- jamais sur une supposition muette.

     Is the page background dark? We read the colour ACTUALLY computed on
     the board rather than the `--bg` variable: a custom theme, a page
     colour or day/night mode may have replaced it, and it is the
     displayed colour that counts. `getComputedStyle` returns
     "rgb(r, g, b)": we convert it before computing its luminance, as
     `relLuminance` expects hexadecimal. Failing a usable measurement, we
     fall back on the declared theme -- never on a silent guess. */
  function pageIsDark(rec) {
    /* Surface REELLEMENT derriere la tuile : le conteneur theme le plus
       proche (page, volet), a defaut le board puis <body>. Depuis les
       themes par page et par volet, deux tuiles transparentes peuvent
       reposer sur des fonds opposes.
       The surface actually behind the tile: the nearest themed container
       (page, drawer), else the board then <body>. Since per-page and
       per-drawer themes, two transparent tiles may sit on opposite
       backgrounds. */
    const start = rec && rec.el ? rec.el.parentElement : ((typeof boardEl === "function" && boardEl()) || document.body);
    for (let node = start; node && node.nodeType === 1; node = node.parentElement) {
      let measured = null;
      try { measured = getComputedStyle(node).backgroundColor; } catch (e) { /* pas encore en page / not laid out yet */ }
      const rgb = String(measured || "").match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (rgb) {
        // Un fond totalement transparent ne dit rien de ce qu'on voit.
        // A fully transparent background says nothing about what is seen.
        const alpha = String(measured).match(/^rgba\([^)]*,\s*([\d.]+)\)$/);
        if (!alpha || Number(alpha[1]) > 0.1) {
          const hex = "#" + [1, 2, 3].map((i) => Number(rgb[i]).toString(16).padStart(2, "0")).join("");
          return relLuminance(hex) < 0.5;
        }
      }
      // Faute de mesure (jsdom ne resout pas var()), le ton declare du
      // conteneur theme fait foi. / Without a measurement (jsdom does not
      // resolve var()), the themed container's declared tone rules.
      if (node.dataset && node.dataset.tone) return node.dataset.tone === "dark";
      if (node === document.body) break;
    }
    return document.body.dataset.theme !== "light";
  }

  /* THEME PROPRE A UNE TUILE (1.152.0) -- reserve pour l'instant aux
     tuiles qui le declarent (`tileTheme: true` dans le manifeste :
     Formule 1, MotoGP). Le theme est pose sur le CONTENEUR de la tuile,
     avec le meme mecanisme que pour une page ou un volet : il redefinit
     les variables de couleur pour la tuile entiere -- cadre, barre de
     titre et contenu --, suit la bascule jour/nuit si le theme a deux
     variantes, et une couleur de tuile personnalisee l'emporte encore.
     A TILE'S OWN THEME (1.152.0), reserved for tiles that declare it.
     Laid on the tile's CONTAINER with the same mechanism as a page or
     drawer theme: frame, title bar and content; follows day/night when
     the theme has both variants; a custom tile colour still wins. */
  function applyTileTheme(rec, content) {
    const s = rec.conf.settings || {};
    const theme = rec.manifest && rec.manifest.tileTheme && s.tileTheme ? themeById(s.tileTheme) : null;
    if (theme) {
      setThemeVars(content, theme, resolvedMode());
      content.dataset.tileThemeId = theme.id;
      content.classList.add("pb-themed", "tile-themed");
    } else if (content.dataset.tileThemeId) {
      clearThemeVars(content);
      delete content.dataset.tileThemeId;
      content.classList.remove("tile-themed");
    }
  }

  function applyTileColor(rec) {
    const content = rec.el.querySelector(".grid-stack-item-content");
    if (!content) return;
    const s = rec.conf.settings || {};
    applyTileTheme(rec, content);
    /* Tuile transparente : elle prend le fond de la page au lieu du
       sien. Elle l'emporte sur la couleur personnalisee -- les deux sont
       contradictoires, et c'est la transparence qui a ete demandee en
       dernier dans ce cas.
       Transparent tile: it takes the page's background instead of its
       own. It wins over the custom color -- the two contradict each
       other, and transparency is what was asked for last in that case. */
    content.classList.toggle("tile-transparent", !!s._transparent);
    if (s._transparent) {
      content.style.backgroundColor = "";
      /* Le texte doit trancher sur ce que l'on VOIT reellement derriere
         la tuile, c'est-a-dire le fond de la PAGE -- et non sur la
         couleur de tuile, qui n'est plus peinte du tout.

         Sans cela, la tuile continuait d'heriter de la couleur de texte
         calculee pour son ancien fond : un texte sombre, pense pour une
         tuile claire, se retrouvait sur un fond de page sombre et
         devenait illisible. C'est exactement le meme raisonnement que
         pour une couleur de tuile personnalisee, applique a la bonne
         surface.

         The text must contrast with what is actually SEEN behind the
         tile, that is the PAGE's background -- not with the tile colour,
         which is no longer painted at all.

         Without this, the tile kept inheriting the text colour computed
         for its former background: dark text, meant for a light tile,
         ended up on a dark page background and became unreadable. This
         is exactly the same reasoning as for a custom tile colour,
         applied to the right surface. */
      const palette = pageIsDark(rec) ? LIGHT_TEXT_PALETTE : DARK_TEXT_PALETTE;
      for (const prop of OVERRIDE_PROPS) content.style.setProperty(prop, palette[prop]);
      content.style.color = palette["--text"];
      return;
    }
    if (s._customColor && s._bgColor) {
      content.style.backgroundColor = s._bgColor;
      // Le texte bascule automatiquement en clair ou en sombre selon la
      // luminosite de la couleur choisie, pour garder un contraste lisible
      // quel que soit le theme jour/nuit actif.
      // Text automatically switches to light or dark based on the chosen
      // color's luminance, to keep readable contrast regardless of the
      // active day/night theme.
      const palette = relLuminance(s._bgColor) < 0.5 ? LIGHT_TEXT_PALETTE : DARK_TEXT_PALETTE;
      for (const prop of OVERRIDE_PROPS) content.style.setProperty(prop, palette[prop]);
      // Certains elements de widget n'ecrivent pas explicitement
      // "color: var(--text)" et heritent simplement de la couleur deja
      // resolue du body : changer la variable seule ne les atteindrait pas.
      // On fixe donc aussi "color" directement, qui s'herite normalement.
      // Some widget elements don't explicitly write "color: var(--text)"
      // and just inherit the already-resolved body color: changing the
      // variable alone wouldn't reach them. So we also set "color"
      // directly, which inherits normally.
      content.style.color = palette["--text"];
    } else {
      content.style.backgroundColor = "";
      content.style.color = "";
      for (const prop of OVERRIDE_PROPS) content.style.removeProperty(prop);
      /* OVERRIDE_PROPS (texte, texte attenue, bordure, fond de champ) sont
         AUSSI des variables du theme : le nettoyage ci-dessus effacait donc
         celles que applyTileTheme() venait de poser (1.152.0). Seuls le
         fond et l'accent changeaient ; texte, bordures et cartes gardaient
         les couleurs du tableau. On repose le theme apres le nettoyage.
         OVERRIDE_PROPS (text, muted, border, field background) are ALSO
         theme variables: the cleanup above wiped the ones applyTileTheme()
         had just set (1.152.0). Only the background and accent changed;
         text, borders and cards kept the board's colours. The theme is set
         again after the cleanup. */
      applyTileTheme(rec, content);
    }
  }

  /* Taille du texte par tuile : agrandit uniformement tout le contenu du
     widget via la propriete CSS "zoom" (bien supportee par Chromium, le
     navigateur du kiosque). Les widgets a police auto-ajustee (citation,
     horloge...) se recalibrent d'eux-memes et ne changent pas ; ceux a
     tailles fixes en px (RSS, meteo...) grossissent, ce qui est le but.
     La tuile Trafic est exclue (le zoom CSS fausse les coordonnees de la
     carte Leaflet).
     Per-tile text size: uniformly enlarges the whole widget content via
     the CSS "zoom" property (well supported by Chromium, the kiosk's
     browser). Auto-fitting widgets (quote, clock...) recalibrate
     themselves and don't change; fixed-px ones (RSS, weather...) grow,
     which is the point. The Traffic tile is excluded (CSS zoom breaks
     the Leaflet map's coordinates). */
  function applyTextScale(rec) {
    const body = rec.el.querySelector(".tile-body");
    if (!body) return;
    // Trafic : le zoom CSS fausse les coordonnees de la carte Leaflet.
    // Citations : gere elle-meme l'echelle dans son propre calcul
    // d'ajustement (fit()), pour rester coherente avec son algorithme
    // qui vise deja "la plus grande taille qui tient" -- empiler un zoom
    // CSS par-dessus un dimensionnement JS deja optimise donnait des
    // interactions confuses (l'un peut annuler l'autre).
    // Traffic: CSS zoom breaks the Leaflet map's coordinates.
    // Quote: handles the scale itself within its own fit() calculation,
    // to stay consistent with its algorithm which already aims for "the
    // largest size that fits" -- stacking a CSS zoom on top of an
    // already-optimized JS sizing gave confusing interactions (one could
    // cancel out the other).
    if (rec.conf.widget === "traffic" || rec.conf.widget === "quote") {
      body.style.zoom = "";
      return;
    }
    const scale = Number((rec.conf.settings || {})._textScale) || 1;
    body.style.zoom = scale === 1 ? "" : String(scale);
  }

  /* RELIEF 3D (1.150.0). Le niveau effectif d'une tuile est celui de ses
     reglages (_depth) s'il en a un, sinon le reglage general. Le CSS ne
     lit que deux attributs de la tuile (data-depth, data-glass) et trois
     du corps de page (direction de la lumiere, soulevement) : aucune
     valeur n'est calculee ici, ce qui laisse le navigateur tout animer.
     La teinte de fond d'une tuile a couleur personnalisee est transmise
     au verre depoli, qui doit pouvoir la rendre translucide.
     3D RELIEF: a tile's effective level is its own _depth if set, else
     the general setting. CSS reads only data attributes. */
  const DEPTH_LEVELS = ["off", "light", "medium", "strong"];
  function applyTileDepth(rec) {
    const content = rec && rec.el && rec.el.querySelector(".grid-stack-item-content");
    if (!content) return;
    const s = rec.conf.settings || {};
    const general = DEPTH_LEVELS.includes(settings.tileDepth) ? settings.tileDepth : "off";
    const own = DEPTH_LEVELS.includes(s._depth) ? s._depth : "";
    const level = own || general;
    if (level === "off") delete content.dataset.depth; else content.dataset.depth = level;
    const glass = s._glass === "on" ? true : s._glass === "off" ? false : !!settings.tileGlass;
    if (glass) content.dataset.glass = "on"; else delete content.dataset.glass;
    if (glass && s._customColor && s._bgColor) content.style.setProperty("--glass-base", s._bgColor);
    else content.style.removeProperty("--glass-base");
  }

  function applyDepthSettings() {
    const b = document.body;
    b.dataset.tileLight = ["tl", "t", "tr"].includes(settings.tileLight) ? settings.tileLight : "tl";
    b.dataset.tileLift = ["both", "hover", "touch", "off"].includes(settings.tileLift) ? settings.tileLift : "both";
    tiles.forEach((rec) => applyTileDepth(rec));
  }

  /* Couleur hexadecimale actuelle d'une tuile (pour pre-remplir le selecteur)
     Current hex color of a tile (to pre-fill the color picker) */
  function currentTileColorHex(rec) {
    const s = rec.conf.settings || {};
    if (s._customColor && s._bgColor) return s._bgColor;
    const rgb = getComputedStyle(rec.el.querySelector(".grid-stack-item-content")).backgroundColor;
    const m = rgb.match(/\d+/g);
    if (!m) return "#141926";
    return "#" + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
  }

  /* Grille Gridstack cible pour une zone donnee ("board" ou
     "drawer-<side>"). Point d'entree unique reutilise par mountTile,
     removeTile, etc. -- evite de reecrire le meme aiguillage a chaque
     endroit. Target Gridstack grid for a given zone ("board" or
     "drawer-<side>"). Single entry point reused by mountTile,
     removeTile, etc. -- avoids rewriting the same lookup everywhere. */
  /* ============================================================
     MODE TABLEAU DE BORD : pages qui se remplacent en glissant
     DASHBOARD MODE: pages that replace each other by sliding
     ============================================================

     DEUX MODES D'AFFICHAGE, choisis dans les reglages generaux :

       "classic"   : le mode historique, inchange. Un seul plateau, trois
                     tiroirs escamotables, la barre d'outils en bas.
       "dashboard" : une suite de pages qui se remplacent, sans tiroirs,
                     avec un fin bandeau en bas d'ecran.

     COMMENT LES PAGES SONT RANGEES, et pourquoi ainsi. La page 1 EST le
     plateau existant (`layout.tiles`) : elle n'est pas recopiee ailleurs.
     Les pages suivantes vivent dans `layout.pages`, chacune avec ses
     propres tuiles. Consequence voulue : un tableau existant devient une
     page 1 sans aucune migration, et repasser en mode classique le
     retrouve intact. L'inverse -- inventer un tableau `pages` contenant
     AUSSI la page 1 -- aurait duplique la source de verite du plateau
     principal, avec la garantie qu'un jour les deux divergent.

     Les metadonnees de la page 1 (nom, transition) vivent dans
     `layout.mainPage`, faute de pouvoir les ranger dans `layout.tiles`
     qui est un tableau.

     TOUTES LES PAGES SONT MONTEES en meme temps, pas seulement celle
     qu'on regarde : une tuile Meteo de la page 3 doit avoir ses donnees
     a jour quand la page arrive, pas commencer a les charger a ce
     moment-la. C'est le comportement attendu d'un tableau de bord qui
     defile. En contrepartie, ajouter des pages coute des ressources --
     c'est un choix de l'utilisateur, et la planification horaire des
     tuiles reste disponible pour endormir ce qui doit l'etre.

     TWO DISPLAY MODES, chosen in the general settings:

       "classic"   : the historical mode, unchanged. One board, three
                     retractable drawers, the toolbar at the bottom.
       "dashboard" : a series of pages replacing each other, no drawers,
                     with a thin bar at the bottom of the screen.

     HOW PAGES ARE STORED, and why this way. Page 1 IS the existing board
     (`layout.tiles`): it is not copied anywhere else. Following pages
     live in `layout.pages`, each with its own tiles. Intended
     consequence: an existing board becomes page 1 with no migration at
     all, and switching back to classic mode finds it intact. The
     opposite -- inventing a `pages` array ALSO holding page 1 -- would
     have duplicated the main board's source of truth, with the guarantee
     that one day the two diverge.

     Page 1's metadata (name, transition) lives in `layout.mainPage`,
     for lack of anywhere to put it inside `layout.tiles`, which is an
     array.

     ALL PAGES ARE MOUNTED at once, not only the one being looked at: a
     Weather tile on page 3 must have fresh data when the page arrives,
     not start loading then. That is the expected behaviour of a
     dashboard that cycles. In exchange, adding pages costs resources --
     that is the user's choice, and per-tile scheduling remains available
     to put to sleep whatever should be. */

  const PAGE_DIRECTIONS = ["left", "right", "up", "down"];
  const PAGE_EFFECTS = ["push", "cover", "uncover", "fade", "none"];
  const PAGE_ANIM_MS = 520;

  /* Pages secondaires (2..N) telles qu'enregistrees. La page 1 n'y est
     pas : voir le commentaire ci-dessus.
     Secondary pages (2..N) as saved. Page 1 is not in there: see the
     comment above. */
  let pages = [];                 // [{ id, name, transition, grid, el }]
  let mainPage = { name: "", transition: { direction: "left", effect: "push" } };
  let activePageIndex = 0;        // 0 = page 1 (le plateau) / 0 = page 1 (the board)
  let pageAnimating = false;

  /* Duree propre a une page : null quand elle suit la valeur generale.
     Une duree sous le minimum est ramenee a null plutot que corrigee en
     silence -- un champ vide ou un 0 saisi par erreur veut dire "pas de
     duree propre", pas "trois secondes".
     A page's own duration: null when it follows the general value. A
     duration below the minimum falls back to null rather than being
     silently corrected -- an empty field or a 0 typed by mistake means
     "no own duration", not "three seconds". */
  function normalizeDwell(v) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 3 ? Math.round(n) : null;
  }

  /* ---------- Fond de page / page background ----------
     Une couleur unie ne suffit pas des lors qu'on compose de vraies
     pages : un fond illustre, c'est ce qui distingue un tableau de bord
     d'une grille de tuiles. Le fond est donc attache A CHAQUE PAGE, y
     compris la page 1 -- qui est aussi le plateau du mode classique, qui
     en beneficie donc sans rien demander.

     Le fichier est stocke en local, par la meme API media que la tuile
     Logo/Image : sous `data/`, jamais touche par les mises a jour et
     inclus dans les sauvegardes. Chaque page a son propre dossier, ce
     qui evite qu'en supprimer une efface le fond d'une autre.

     `dim` assombrit (ou eclaircit) le fond derriere les tuiles. Sans lui,
     une photo contrastee rend les tuiles transparentes illisibles, et
     l'on serait oblige de choisir entre un beau fond et un tableau
     lisible.

     A plain colour is not enough once one composes real pages: an
     illustrated background is what distinguishes a dashboard from a grid
     of tiles. The background is therefore attached TO EACH PAGE,
     including page 1 -- which is also the classic mode's board, and so
     benefits from it without asking.

     The file is stored locally, through the same media API as the
     Logo/Image tile: under `data/`, never touched by updates and
     included in backups. Each page has its own folder, which prevents
     deleting one from wiping another's background.

     `dim` darkens (or lightens) the background behind the tiles. Without
     it, a contrasted photo makes transparent tiles unreadable, and one
     would have to choose between a nice background and a legible
     board. */
  const BG_MODES = ["cover", "contain", "original", "stretch", "repeat"];
  const BG_POSITIONS = ["top left", "top center", "top right",
    "center left", "center center", "center right",
    "bottom left", "bottom center", "bottom right"];

  const BG_ROTATIONS = new Set([0, 90, 180, 270]);

  function normalizeBackground(b) {
    const src = b && typeof b === "object" ? b : {};
    const dim = Number(src.dim);
    const rotate = Number(src.rotate);
    return {
      image: typeof src.image === "string" ? src.image : "",
      mode: BG_MODES.includes(src.mode) ? src.mode : "cover",
      position: BG_POSITIONS.includes(src.position) ? src.position : "center center",
      // 0 = photo telle quelle ; 100 = fond uni. Entre les deux, la
      // couleur de fond du theme est melangee par-dessus.
      // 0 = photo as is; 100 = plain background. In between, the theme's
      // background colour is blended over it.
      dim: Number.isFinite(dim) ? Math.max(0, Math.min(100, Math.round(dim))) : 0,
      // Miroir et rotation : des reglages, jamais une modification du
      // fichier -- la meme image de la bibliotheque peut donc etre
      // retournee sur une page et intacte sur une autre.
      // Mirror and rotation: settings, never a change to the file --
      // the same library image can therefore be flipped on one page and
      // untouched on another.
      flipH: !!src.flipH,
      flipV: !!src.flipV,
      rotate: BG_ROTATIONS.has(rotate) ? rotate : 0
    };
  }

  /* Identifiant du dossier media d'une page. Fixe pour la page 1 : elle
     n'a pas d'identifiant propre, etant le plateau lui-meme.
     A page's media folder id. Fixed for page 1: it has no id of its own,
     being the board itself. */
  function backgroundMediaId(index) {
    const p = pageAt(index);
    return "bg-" + (p && p.index > 0 ? p.id : "main");
  }

  /* Traduit le reglage en proprietes CSS. Les cinq modes se ramenent a
     `background-size` et `background-repeat`, ce qui evite cinq chemins
     de code separes.
     Turns the setting into CSS properties. The five modes boil down to
     `background-size` and `background-repeat`, which avoids five
     separate code paths. */
  function backgroundCss(bg, url) {
    const size = { cover: "cover", contain: "contain", original: "auto",
      stretch: "100% 100%", repeat: "auto" }[bg.mode] || "cover";
    return {
      backgroundImage: url ? `url("${url}")` : "",
      backgroundSize: url ? size : "",
      backgroundRepeat: url ? (bg.mode === "repeat" ? "repeat" : "no-repeat") : "",
      backgroundPosition: url ? bg.position : "",
      // Le fond ne doit pas defiler avec les tuiles quand la page
      // deborde : il resterait a moitie hors champ.
      // The background must not scroll with the tiles when the page
      // overflows: it would end up half out of view.
      backgroundAttachment: url ? "local" : ""
    };
  }

  /* Chaine `transform` pour le miroir et la rotation du fond de page.
     Le miroir est place AVANT la rotation dans la liste CSS -- donc
     applique EN DERNIER au point, la liste se lisant de droite a
     gauche -- pour retourner le fond tel qu'il est actuellement vu a
     l'ecran, apres rotation, plutot que selon les axes d'origine du
     fichier. Chaine vide si rien n'est actif : c'est ce qui decide plus
     bas si la surcouche dediee est necessaire.
     `transform` string for the page background's mirror and rotation.
     The mirror comes BEFORE the rotation in the CSS list -- so it is
     applied LAST to the point, the list reading right to left -- to
     flip the background as currently seen on screen, after rotation,
     rather than along the file's original axes. Empty string when
     nothing is active: that is what decides below whether the dedicated
     layer is needed at all. */
  function backgroundTransform(bg) {
    const sx = bg.flipH ? -1 : 1;
    const sy = bg.flipV ? -1 : 1;
    const parts = [];
    if (sx !== 1 || sy !== 1) parts.push("scale(" + sx + ", " + sy + ")");
    if (bg.rotate) parts.push("rotate(" + bg.rotate + "deg)");
    return parts.join(" ");
  }

  function applyPageBackground(index) {
    const p = pageAt(index);
    if (!p || !p.el) return;
    const bg = normalizeBackground(p.background);
    const url = bg.image
      ? "/media/" + encodeURIComponent(backgroundMediaId(index)) + "/" + encodeURIComponent(bg.image)
      : "";
    const transform = url ? backgroundTransform(bg) : "";
    let layer = p.el.querySelector(":scope > .board-bg-layer");
    if (!transform) {
      // Chemin inchange depuis l'origine de la fonctionnalite : le fond
      // est une propriete CSS directe de .board, ce qui lui fait herite
      // gratuitement de `background-attachment: local` quand la page
      // deborde (voir backgroundCss). La surcouche dediee n'existe que
      // pour le miroir et la rotation ; sans eux, on ne paie aucun cout
      // ni risque supplementaire.
      // Path unchanged since the feature's origin: the background is a
      // direct CSS property of .board, which gets it `background-
      // attachment: local` for free when the page overflows (see
      // backgroundCss). The dedicated layer exists only for the mirror
      // and rotation; without them, no extra cost or risk is paid.
      Object.assign(p.el.style, backgroundCss(bg, url));
      if (layer) layer.remove();
    } else {
      // Miroir et/ou rotation actifs : le fond passe sur une surcouche
      // a part, pour que le `transform` ne retourne/tourne JAMAIS les
      // tuiles posees dessus. .board est deja `position: absolute;
      // overflow: hidden`, donc cette surcouche en `inset: 0` y est
      // decoupee proprement, y compris apres une rotation de 90/270
      // degres. Contrepartie acceptee : sur une page qui deborde (rare
      // en combinaison avec un fond retourne), ce fond ne defile plus
      // avec le contenu, faute du mecanisme `background-attachment:
      // local` qui ne s'applique qu'a un fond CSS direct.
      // Mirror and/or rotation active: the background moves to a
      // separate layer, so the `transform` NEVER flips/rotates the
      // tiles sitting on top. .board is already `position: absolute;
      // overflow: hidden`, so this `inset: 0` layer is cleanly clipped
      // by it, including after a 90/270 degree rotation. Accepted
      // trade-off: on an overflowing page (rare in combination with a
      // flipped background), this background no longer scrolls with the
      // content, for lack of the `background-attachment: local`
      // mechanism, which only applies to a direct CSS background.
      Object.assign(p.el.style, backgroundCss(bg, ""));
      if (!layer) {
        layer = document.createElement("div");
        layer.className = "board-bg-layer";
        p.el.insertBefore(layer, p.el.firstChild);
      }
      Object.assign(layer.style, backgroundCss(bg, url));
      layer.style.transform = transform;
    }
    p.el.classList.toggle("has-bg-image", !!url);
    // Le voile est un element a part plutot qu'un filtre : un filtre sur
    // le conteneur affecterait AUSSI les tuiles posees dessus.
    // The veil is a separate element rather than a filter: a filter on
    // the container would affect the tiles on top as well.
    let veil = p.el.querySelector(":scope > .board-bg-veil");
    if (!url || !bg.dim) {
      if (veil) veil.remove();
      return;
    }
    if (!veil) {
      veil = document.createElement("div");
      veil.className = "board-bg-veil";
      p.el.insertBefore(veil, p.el.firstChild);
    }
    veil.style.opacity = String(bg.dim / 100);
  }

  function applyAllBackgrounds() {
    for (let i = 0; i < pageCount(); i++) applyPageBackground(i);
  }

  /* Identifiant de theme d'une page ou d'un volet : null = herite du
     board. Un theme disparu (theme perso supprime) redevient null a
     l'affichage, via themeById -- l'identifiant, lui, est conserve tel
     quel pour ne rien perdre si le theme est reimporte.
     Theme id of a page or drawer: null = inherits the board's. */
  function normalizeThemeId(v) {
    const id = typeof v === "string" ? v.trim() : "";
    return /^[a-z0-9-]{1,40}$/i.test(id) ? id : null;
  }

  function normalizeTransition(t) {
    const src = t && typeof t === "object" ? t : {};
    return {
      direction: PAGE_DIRECTIONS.includes(src.direction) ? src.direction : "left",
      effect: PAGE_EFFECTS.includes(src.effect) ? src.effect : "push"
    };
  }

  function dashboardMode() {
    return !!settings && settings.displayMode === "dashboard";
  }

  function pageCount() { return 1 + pages.length; }

  /* Descripteur d'une page par son index : l'index 0 designe le plateau
     principal, dont la zone est "board" et non "page:<id>".
     Page descriptor by index: index 0 is the main board, whose zone is
     "board" and not "page:<id>". */
  function pageAt(index) {
    if (index <= 0) {
      return { index: 0, id: "main", zone: "board", el: $("board"), grid,
        name: mainPage.name, transition: mainPage.transition,
        background: mainPage.background, themeIdRaw: mainPage.themeId || null };
    }
    const p = pages[index - 1];
    /* "background" fait partie du descripteur au meme titre que le nom
       et la transition. Il manquait ici -- et LUI SEUL : la page 1,
       decrite juste au-dessus, l'avait bien. applyPageBackground() lit
       le fond a travers ce descripteur, il ne voyait donc jamais celui
       d'une page secondaire, et aucune image de fond ne s'affichait
       au-dela de la page 1, alors qu'elle etait correctement choisie,
       enregistree et rechargee.
       "background" is part of the descriptor just like the name and the
       transition. It was missing here -- and only here: page 1,
       described just above, did have it. applyPageBackground() reads the
       background through this descriptor, so it never saw a secondary
       page's one, and no background image showed beyond page 1, even
       though it was correctly picked, saved and reloaded. */
    return p ? { index, id: p.id, zone: "page:" + p.id, el: p.el, grid: p.grid,
      name: p.name, transition: p.transition, background: p.background, themeIdRaw: p.themeId || null } : null;
  }

  function currentZone() {
    if (!dashboardMode()) return null;
    const p = pageAt(activePageIndex);
    return p ? p.zone : "board";
  }

  function newPageId() {
    return "pg-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  }

  /* Conteneur DOM + grille Gridstack d'une page secondaire. Cree une
     seule fois par page, puis reutilise : reconstruire la grille a
     chaque changement de page detruirait les tuiles montees dessus.
     DOM container + Gridstack grid for a secondary page. Created once
     per page, then reused: rebuilding the grid on every page change
     would destroy the tiles mounted on it. */
  function createPageElement(page) {
    const el = document.createElement("main");
    el.className = "board board-page";
    el.id = "page-" + page.id;
    el.dataset.pageId = page.id;
    el.hidden = true;
    const gs = document.createElement("div");
    gs.className = "grid-stack";
    gs.id = "pageGrid-" + page.id;
    el.appendChild(gs);
    document.body.insertBefore(el, $("dock"));

    const pgGrid = GridStack.init({
      column: COLS,
      margin: 5,
      float: true,
      staticGrid: true,
      resizable: { handles: "e,se,s,sw,w" },
      alwaysShowResizeHandle: "mobile"
    }, "#" + gs.id);
    // Une page ajoutee PENDANT le mode edition doit naitre deverrouillee :
    // sinon elle serait la seule page figee de la session.
    // A page added WHILE in edit mode must be born unlocked: otherwise it
    // would be the only frozen page of the session.
    pgGrid.setStatic(!editing);
    pgGrid.on("change", () => { if (editing) scheduleSave(); });
    // Meme cablage que le plateau et les tiroirs, garde-fou du clic
    // compris. Same wiring as the board and the drawers, edit-click
    // guard included.
    wireEditClick(pgGrid, gs);
    page.el = el;
    page.grid = pgGrid;
    return page;
  }

  function destroyPageElement(page) {
    if (page.grid) { try { page.grid.destroy(false); } catch (e) { /* deja detruite / already destroyed */ } }
    if (page.el && page.el.parentNode) page.el.parentNode.removeChild(page.el);
    page.grid = null;
    page.el = null;
  }

  /* ---------- Changement de page / page switch ----------
     L'animation est portee par les DEUX conteneurs : la page qui part et
     celle qui arrive. Les cinq effets se ramenent a deux transformations
     et une opacite, ce qui evite cinq chemins de code separes :
       push    : les deux glissent ensemble, comme une pellicule ;
       cover   : la nouvelle glisse PAR-DESSUS l'ancienne, qui ne bouge pas ;
       uncover : la nouvelle est deja dessous, l'ancienne s'en va ;
       fade    : fondu, sans deplacement ;
       none    : remplacement immediat.
     La direction est celle du DEPLACEMENT DU REGARD : "vers la gauche"
     veut dire que la nouvelle page arrive par la droite, comme quand on
     tourne une page.

     The animation is carried by BOTH containers: the outgoing page and
     the incoming one. The five effects boil down to two transforms and
     an opacity, which avoids five separate code paths:
       push    : both slide together, like a film strip;
       cover   : the new one slides OVER the old one, which stays put;
       uncover : the new one is already underneath, the old one leaves;
       fade    : cross-fade, no movement;
       none    : immediate replacement.
     The direction is the one the EYE travels: "to the left" means the
     new page arrives from the right, like turning a page. */
  function offsetFor(direction, sign) {
    switch (direction) {
      case "right": return `translateX(${-sign * 100}%)`;
      case "up": return `translateY(${sign * 100}%)`;
      case "down": return `translateY(${-sign * 100}%)`;
      default: return `translateX(${sign * 100}%)`;   // "left"
    }
  }

  function goToPage(index, options) {
    const opts = options || {};
    if (!dashboardMode()) return;
    const total = pageCount();
    if (total < 1) return;
    // Bouclage : depuis la derniere page, "suivant" revient a la
    // premiere -- c'est ce qu'on attend d'un tableau qui defile.
    // Wrap-around: from the last page, "next" returns to the first --
    // what one expects from a cycling board.
    const target = ((index % total) + total) % total;
    if (target === activePageIndex) {
      // Rester sur place remet malgre tout le compte a zero : cliquer le
      // numero de la page affichee est une facon de dire "je la regarde".
      // Staying put still resets the count: clicking the displayed
      // page's number is a way of saying "I am looking at it".
      if (!(options && options.auto)) scheduleAutoAdvance();
      return;
    }
    if (pageAnimating) return;

    const from = pageAt(activePageIndex);
    const to = pageAt(target);
    if (!from || !to) return;

    /* La transition appliquee est celle de la page qui ARRIVE : chaque
       page decrit la facon dont elle entre, ce qui rend le reglage
       previsible quand on le modifie depuis cette page.
       The applied transition is that of the INCOMING page: each page
       describes how it enters, which makes the setting predictable when
       edited from that page. */
    const tr = normalizeTransition(to.transition);
    // Reculer inverse le sens, sinon revenir en arriere donnerait
    // l'impression d'avancer. Going back reverses the direction,
    // otherwise stepping back would feel like moving forward.
    const backwards = opts.backwards === true;
    const dir = backwards ? oppositeDirection(tr.direction) : tr.direction;

    activePageIndex = target;
    renderPageIndicator();

    if (tr.effect === "none" || opts.instant) {
      from.el.hidden = true;
      to.el.hidden = false;
      finishPageSwitch(from, to);
      return;
    }

    pageAnimating = true;
    to.el.hidden = false;
    const enterFrom = offsetFor(dir, 1);
    const leaveTo = offsetFor(dir, -1);

    // Etat de depart, sans transition : sinon le navigateur animerait
    // aussi la MISE EN PLACE. Starting state, with no transition:
    // otherwise the browser would also animate the SETUP.
    for (const el of [from.el, to.el]) el.style.transition = "none";
    from.el.style.zIndex = tr.effect === "cover" ? "1" : "2";
    to.el.style.zIndex = tr.effect === "cover" ? "2" : "1";
    to.el.style.transform = tr.effect === "fade" ? "none" : enterFrom;
    to.el.style.opacity = tr.effect === "fade" ? "0" : "1";
    from.el.style.transform = "none";
    from.el.style.opacity = "1";
    // Force le navigateur a prendre en compte l'etat de depart avant
    // d'enchainer. Forces the browser to take the starting state into
    // account before chaining. */
    void to.el.offsetWidth;

    for (const el of [from.el, to.el]) {
      el.style.transition = `transform ${PAGE_ANIM_MS}ms cubic-bezier(0.4, 0, 0.2, 1), opacity ${PAGE_ANIM_MS}ms ease`;
    }
    to.el.style.transform = "none";
    to.el.style.opacity = "1";
    if (tr.effect === "push") from.el.style.transform = leaveTo;
    else if (tr.effect === "uncover") from.el.style.transform = leaveTo;
    else if (tr.effect === "fade") from.el.style.opacity = "0";
    // "cover" : la page sortante ne bouge pas, la nouvelle passe dessus.
    // "cover": the outgoing page does not move, the new one passes over.

    setTimeout(() => {
      for (const el of [from.el, to.el]) {
        el.style.transition = "";
        el.style.transform = "";
        el.style.opacity = "";
        el.style.zIndex = "";
      }
      from.el.hidden = true;
      pageAnimating = false;
      finishPageSwitch(from, to);
    }, PAGE_ANIM_MS + 30);
  }

  function oppositeDirection(d) {
    return { left: "right", right: "left", up: "down", down: "up" }[d] || "right";
  }

  /* Apres un changement de page, les tuiles de la page arrivee doivent
     etre remesurees : celles qui se dimensionnent elles-memes (Citation,
     Texte) ont ete montees dans un conteneur masque, donc de taille
     nulle, et resteraient minuscules.
     After a page switch, the arrived page's tiles must be re-measured:
     those that size themselves (Quote, Text) were mounted in a hidden
     container, hence of zero size, and would stay tiny. */
  function finishPageSwitch(from, to) {
    scheduleAutoAdvance();
    updateCellHeight();
    window.dispatchEvent(new Event("resize"));
    document.dispatchEvent(new CustomEvent("piboard:page", { detail: { index: to.index, id: to.id } }));
  }

  function renderPageIndicator() {
    const wrap = $("dashPages");
    if (!wrap) return;
    const total = pageCount();
    wrap.innerHTML = "";
    for (let i = 0; i < total; i++) {
      const p = pageAt(i);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dash-page-dot" + (i === activePageIndex ? " active" : "");
      b.dataset.pageIndex = String(i);
      b.title = p && p.name ? p.name : i18n.t("dash.page") + " " + (i + 1);
      b.setAttribute("aria-label", b.title);
      b.innerHTML = `<span>${i + 1}</span>`;
      onActivate(b, () => goToPage(i, { backwards: i < activePageIndex }));
      wrap.appendChild(b);
    }
    // Un tableau d'une seule page n'a pas de navigation a montrer.
    // A single-page board has no navigation to show.
    wrap.hidden = total < 2;
  }

  /* ---------- Defilement automatique / automatic page cycling ----------
     Un tableau de bord mural n'a personne pour tourner les pages : sans
     ce defilement, les pages 2 et suivantes ne seraient jamais vues.

     LA DUREE EST PAR PAGE, avec une valeur generale par defaut. Une page
     dense (un tableau de valeurs) demande plus de temps de lecture
     qu'une page portant une grande horloge ; imposer la meme duree a
     toutes aurait rendu l'option inutilisable des que les pages ne se
     ressemblent pas.

     LE DEFILEMENT SE SUSPEND des qu'il generait : en mode edition (on
     deplace des tuiles, la page ne doit pas se derober), quand une
     fenetre est ouverte (reglages, aide, details d'une tuile), et
     pendant une transition. Il repart de zero apres toute navigation
     manuelle : quelqu'un qui vient de choisir une page veut la regarder,
     pas la voir disparaitre une seconde plus tard.

     A wall dashboard has nobody to turn its pages: without this cycling,
     pages 2 and beyond would never be seen.

     THE DURATION IS PER PAGE, with a general default. A dense page (a
     table of figures) needs more reading time than one carrying a large
     clock; forcing the same duration on all of them would have made the
     option unusable as soon as pages differ.

     CYCLING SUSPENDS ITSELF whenever it would get in the way: in edit
     mode (tiles are being moved, the page must not slip away), while a
     window is open (settings, help, a tile's details), and during a
     transition. It restarts from zero after any manual navigation:
     someone who just picked a page wants to look at it, not see it
     vanish a second later. */
  const AUTO_MIN_SECONDS = 3;
  const AUTO_DEFAULT_SECONDS = 30;
  let autoTimer = null;

  function autoAdvanceSeconds(index) {
    const p = pageAt(index);
    // Duree propre a la page si elle en a une, sinon la valeur generale.
    // Page's own duration if it has one, otherwise the general value.
    const own = Number(p && p.dwellSeconds);
    if (Number.isFinite(own) && own >= AUTO_MIN_SECONDS) return own;
    const global = Number(settings && settings.pageAutoSeconds);
    return Number.isFinite(global) && global >= AUTO_MIN_SECONDS ? global : AUTO_DEFAULT_SECONDS;
  }

  function autoAdvanceBlocked() {
    if (!dashboardMode()) return true;
    if (!settings || !settings.pageAutoAdvance) return true;
    if (pageCount() < 2) return true;
    if (editing || pageAnimating) return true;
    // Une fenetre ouverte veut dire que quelqu'un est en train de faire
    // quelque chose. An open window means somebody is doing something.
    if (document.querySelector(".modal:not([hidden])")) return true;
    return false;
  }

  function stopAutoAdvance() {
    clearTimeout(autoTimer);
    autoTimer = null;
  }

  /* Reprogramme le prochain passage. Appelee apres chaque changement de
     page, chaque modification de reglage et chaque ouverture/fermeture de
     fenetre -- c'est la seule fonction qui arme le minuteur, de sorte
     qu'il ne peut pas y en avoir deux en vol.
     Schedules the next advance. Called after every page change, every
     settings change and every window open/close -- it is the only
     function arming the timer, so there cannot be two in flight. */
  function scheduleAutoAdvance() {
    stopAutoAdvance();
    if (autoAdvanceBlocked()) return;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      // L'etat a pu changer pendant l'attente (edition ouverte, fenetre
      // ouverte) : on revalide au lieu d'avancer aveuglement.
      // State may have changed while waiting (edit mode, a window
      // opened): revalidate instead of advancing blindly.
      if (autoAdvanceBlocked()) { scheduleAutoAdvance(); return; }
      goToPage(activePageIndex + 1, { auto: true });
    }, autoAdvanceSeconds(activePageIndex) * 1000);
  }

  /* Toutes les grilles du tableau, quelle que soit la zone : plateau,
     tiroirs et pages. Passer par cette liste plutot que d'enumerer les
     zones a la main evite qu'une zone ajoutee plus tard soit oubliee --
     c'est exactement ce qui est arrive aux grilles de pages, restees
     verrouillees en mode edition.
     Every grid of the board, whatever the zone: board, drawers and
     pages. Going through this list rather than enumerating zones by hand
     prevents a zone added later from being forgotten -- exactly what
     happened to the page grids, which stayed locked in edit mode. */
  function allGrids() {
    const out = [grid];
    for (const d of drawers.values()) if (d.grid) out.push(d.grid);
    for (const p of pages) if (p.grid) out.push(p.grid);
    return out;
  }

  /* Garde-fou du clic d'edition, partage par TOUTES les grilles.

     Un glissement ou un redimensionnement se termine par un evenement de
     clic sur la tuile : sans ce garde-fou, redimensionner une tuile
     ouvrait sa fenetre de reglages alors que personne ne l'avait
     demandee. Le drapeau reste leve un court instant apres la
     manipulation, le temps que ce clic parasite passe.

     Il etait pose au demarrage sur une liste figee (plateau + tiroirs).
     Les grilles de PAGES, creees ensuite, en etaient donc exclues : sur
     une page, tout redimensionnement ouvrait les reglages. C'est
     desormais une fonction appliquee a chaque grille au moment ou elle
     existe -- y compris a une page creee en cours de session.

     Edit-click guard, shared by EVERY grid.

     A drag or a resize ends with a click event on the tile: without this
     guard, resizing a tile opened its settings window when nobody asked
     for it. The flag stays raised for a short while after the
     manipulation, long enough for that spurious click to go by.

     It used to be set at boot on a frozen list (board + drawers). The
     PAGE grids, created afterwards, were therefore excluded: on a page,
     every resize opened the settings. It is now a function applied to
     each grid as it comes into existence -- a page created mid-session
     included. */
  let justManipulated = false;

  function wireEditClick(g, el) {
    /* Gridstack ne garde qu'UN ecouteur par evenement (le dernier pose
       remplace le precedent) : tout ce qui doit reagir au debut et a la
       fin d'un glisser est donc reuni ici, dans un seul ecouteur.
       Gridstack keeps ONE listener per event (the last one replaces the
       previous): everything reacting to drag start/stop is gathered here. */
    g.on("dragstart", (ev, item) => { justManipulated = true; dropBarStart(item || (ev && ev.target)); });
    g.on("resizestart", () => { justManipulated = true; });
    g.on("dragstop", () => { setTimeout(() => { justManipulated = false; }, 250); dropBarStop(); });
    g.on("resizestop", () => { setTimeout(() => { justManipulated = false; }, 250); });
    if (!el) return;
    el.addEventListener("click", (e) => {
      if (!editing || justManipulated) return;
      if (e.target.closest(".tile-btn")) return;
      const item = e.target.closest(".grid-stack-item");
      if (!item || !item.dataset.tileId) return;
      /* LES TUILES A GRILLE INTERNE (Formule 1, MotoGP) ne s'ouvrent PAS
         d'un appui en edition : c'est justement le moment ou l'on touche
         leurs blocs pour les reagencer, et la fenetre de reglages venait
         se poser par-dessus au premier contact (signale en 1.151.0). Leurs
         reglages s'ouvrent par le bouton curseurs de la tuile.
         TILES WITH AN INNER GRID do NOT open on a tap while editing: that
         is precisely when their blocks are touched; their settings open
         from the tile's sliders button. */
      const rec = tiles.get(item.dataset.tileId);
      if (rec && rec.manifest && rec.manifest.editTapOpensSettings === false) return;
      openTileSettings(item.dataset.tileId);
    });
  }

  function gridForZone(zone) {
    if (!zone || zone === "board") return grid;
    if (zone.startsWith("page:")) {
      const p = pages.find((x) => x.id === zone.slice(5));
      return p && p.grid ? p.grid : grid;
    }
    const d = drawers.get(zone.replace(/^drawer-/, ""));
    return d ? d.grid : grid;
  }

  /* Cote(s) actuellement ouvert(s), dans l'ordre de leur z-index (le
     plus recemment mis au premier plan en dernier) -- sert a decider
     dans quel tiroir une nouvelle tuile doit atterrir quand plusieurs
     sont ouverts a la fois (voir addTile).
     Currently open side(s), ordered by z-index (most recently brought
     to front last) -- used to decide which drawer a new tile should
     land in when several are open at once (see addTile). */
  function openDrawerSides() {
    return Array.from(drawers.values())
      .filter((d) => d.el.classList.contains("open"))
      .sort((a, b) => (Number(a.el.style.zIndex) || 0) - (Number(b.el.style.zIndex) || 0))
      .map((d) => d.def.side);
  }

  /* Fait passer un tiroir au premier plan par rapport aux deux autres.
     Necessaire des lors que plusieurs tiroirs peuvent chacun recouvrir
     "quasi integralement" l'ecran : sans cela, ouvrir/agrandir le
     tiroir du haut par-dessus un tiroir gauche deja tres large le
     laisserait inaccessible sous ce dernier.
     Brings a drawer to the front relative to the other two. Needed
     since several drawers can each cover "almost the entire" screen:
     without this, opening/enlarging the top drawer over an already
     very wide left drawer would leave it stuck underneath it. */
  function bringDrawerToFront(side) {
    const d = drawers.get(side);
    if (!d) return;
    drawerZIndexCounter += 1;
    d.el.style.zIndex = String(drawerZIndexCounter);
  }

  /* Un seul tiroir ouvert a la fois : en ouvrir un referme les autres.
     Puisque chaque tiroir peut desormais recouvrir la quasi-totalite de
     l'ecran, en laisser plusieurs ouverts en meme temps les ferait se
     superposer integralement -- inutile d'empiler, un seul a la fois
     suffit et reste previsible.
     Only one drawer open at a time: opening one closes the others.
     Since each drawer can now cover almost the entire screen, leaving
     several open at once would have them fully overlap -- no point
     stacking, one at a time is enough and stays predictable. */
  function closeOtherDrawers(exceptSide) {
    drawers.forEach((d, side) => {
      if (side !== exceptSide) d.el.classList.remove("open");
    });
  }

  /* Applique la taille d'un tiroir (en % de l'ecran, largeur ou hauteur
     selon son axe) via sa variable CSS dediee. Bornee par defaut a
     [DRAWER_MIN_PCT, DRAWER_MAX_PCT] (redimensionnement a la
     souris/au doigt) -- voir le commentaire sur ces constantes plus
     haut. Un maxPct plus eleve peut etre fourni explicitement (voir les
     champs numeriques des reglages generaux, qui autorisent jusqu'a
     100%).
     Applies a drawer's size (as a % of the screen, width or height
     depending on its axis) through its own CSS variable. Clamped by
     default to [DRAWER_MIN_PCT, DRAWER_MAX_PCT] (mouse/touch resize) --
     see the comment on those constants above. A higher maxPct can be
     supplied explicitly (see the general settings' number fields, which
     allow up to 100%). */
  function applyDrawerSize(side, pct, maxPct) {
    const d = drawers.get(side);
    if (!d) return;
    d.sizePct = Math.max(DRAWER_MIN_PCT, Math.min(maxPct != null ? maxPct : DRAWER_MAX_PCT, Math.round(pct)));
    const unit = d.def.axis === "x" ? "vw" : "vh";
    document.documentElement.style.setProperty(d.def.cssVar, d.sizePct + unit);
  }


  async function mountTile(conf, zone) {
    zone = zone || "board";
    const targetGrid = gridForZone(zone);
    const manifest = catalog.find((m) => m.id === conf.widget);

    // Garde-fou : une tuile enregistree AVANT que son minimum de manifest
    // ne soit releve (ex. tuile Trafic sauvee en 2x2 alors que le minimum
    // est passe a 4x3) resterait sinon sous la taille minimale, car
    // Gridstack n'applique minW/minH qu'a la creation, pas retroactivement
    // aux dimensions fournies. On hisse donc conf.w/conf.h au minimum ici,
    // ce qui evite les chevauchements d'overlays sur une tuile trop petite.
    // Safety net: a tile saved BEFORE its manifest minimum was raised
    // (e.g. a Traffic tile saved at 2x2 while the minimum is now 4x3)
    // would otherwise stay below the minimum size, because Gridstack only
    // applies minW/minH at creation, not retroactively to the provided
    // dimensions. So we raise conf.w/conf.h to the minimum here, which
    // prevents overlapping overlays on a too-small tile.
    if (manifest && manifest.size) {
      if (manifest.size.minW) conf.w = Math.max(conf.w || 1, manifest.size.minW);
      if (manifest.size.minH) conf.h = Math.max(conf.h || 1, manifest.size.minH);
    }

    const el = targetGrid.addWidget({
      x: conf.x, y: conf.y, w: conf.w, h: conf.h,
      minW: manifest && manifest.size ? manifest.size.minW : 1,
      minH: manifest && manifest.size ? manifest.size.minH : 1,
      maxW: manifest && manifest.size ? manifest.size.maxW : undefined,
      maxH: manifest && manifest.size ? manifest.size.maxH : undefined,
      /* Tuile verrouillee (menu clic droit) : aucune autre tuile ne peut la
         deplacer, et elle ne se deplace ni ne se redimensionne.
         Locked tile (right-click menu): no other tile can displace it. */
      locked: !!conf.locked, noMove: !!conf.locked, noResize: !!conf.locked,
      content: tileMarkup(conf, manifest)
    });
    el.dataset.tileId = conf.id;
    if (conf.locked) el.classList.add("tile-locked");

    const record = { conf, manifest, instance: null, el, zone };
    tiles.set(conf.id, record);
    applyTitleBar(record);
    applyTileColor(record);
    applyTextScale(record);
    applyTileDepth(record);

    onActivate(el.querySelector(".tile-gear"), (e) => {
      e.stopPropagation();
      openTileSettings(conf.id);
    });
    onActivate(el.querySelector(".tile-x"), (e) => {
      e.stopPropagation();
      removeTile(conf.id);
    });

    // Demarre le widget, ou le laisse d'emblee en pause si sa
    // planification l'exclut a cet instant (voir syncTileSchedule).
    // Starts the widget, or leaves it paused from the outset if its
    // schedule excludes it right now (see syncTileSchedule).
    syncTileSchedule(record);

    // Renvoye pour permettre a l'appelant d'agir sur la tuile qui vient
    // d'etre montee (voir addTile -> scrollTileIntoView).
    // Returned so the caller can act on the tile just mounted
    // (see addTile -> scrollTileIntoView).
    return record;
  }

  /* ---------- Planification par tuile / per-tile scheduling ----------
     Une tuile hors de sa plage n'est PAS masquee (la disposition ne bouge
     jamais) : elle reste en place avec un message "En pause", et son
     widget est reellement DETRUIT. C'est le vrai interet de la
     fonctionnalite : un widget detruit arrete ses minuteries et ses
     appels reseau -- la tuile Trajet cesse par exemple de consommer le
     quota TomTom la nuit et le week-end.
     A tile outside its window is NOT hidden (the layout never moves): it
     stays in place with a "Paused" message, and its widget is actually
     DESTROYED. That's the real point of the feature: a destroyed widget
     stops its timers and network calls -- the Commute tile, for
     instance, stops eating the TomTom quota at night and on weekends. */

  // Indexees par Date.getDay() (0 = dimanche) / indexed by Date.getDay()
  // (0 = Sunday).
  const SCHED_DAY_KEYS = ["_schedSun", "_schedMon", "_schedTue", "_schedWed", "_schedThu", "_schedFri", "_schedSat"];
  // Ordre d'affichage : semaine d'abord, dimanche en dernier (usage
  // francais/europeen). Display order: week first, Sunday last
  // (French/European convention).
  const SCHED_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  function schedDayLabels() {
    const locale = i18n.t("clock.date.format");
    // 7 janvier 2024 etait un dimanche : donne les 7 noms dans l'ordre de
    // getDay(). January 7, 2024 was a Sunday: yields the 7 names in
    // getDay() order.
    return [...Array(7)].map((_, i) =>
      new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: "short" }));
  }

  function parseHHMM(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  /* Vraie si la tuile doit tourner maintenant. Sans planification active,
     toujours vraie -- une tuile existante ne change donc pas de
     comportement.
     True if the tile should be running now. With no active schedule,
     always true -- an existing tile therefore doesn't change behavior. */
  function isWithinSchedule(s, now) {
    if (!s || s._schedEnabled !== true) return true;
    const days = SCHED_DAY_KEYS.map((k) => !!s[k]);
    // Aucun jour coche = tous les jours, plutot qu'une tuile
    // definitivement en pause (qui aurait tout l'air d'un bug).
    // No day checked = every day, rather than a permanently paused tile
    // (which would look exactly like a bug).
    const anyDay = days.some(Boolean);
    const dayOk = (d) => !anyDay || days[d];

    const from = parseHHMM(s._schedFrom);
    const to = parseHHMM(s._schedTo);
    // Plage horaire incomplete ou degeneree : on ne filtre que sur les
    // jours. Incomplete or degenerate time window: filter on days only.
    if (from == null || to == null || from === to) return dayOk(now.getDay());

    const mins = now.getHours() * 60 + now.getMinutes();
    if (from < to) return dayOk(now.getDay()) && mins >= from && mins < to;

    // Plage a cheval sur minuit (ex. 22:00 -> 06:00) : le jour coche
    // designe le jour ou la plage COMMENCE, donc un samedi 2 h releve du
    // vendredi soir. Window crossing midnight (e.g. 22:00 -> 06:00): the
    // checked day refers to the day the window STARTS on, so Saturday
    // 2am belongs to Friday evening.
    if (mins >= from) return dayOk(now.getDay());
    if (mins < to) return dayOk((now.getDay() + 6) % 7);
    return false;
  }

  // Resume lisible de la plage, affiche sous le message "En pause".
  // Readable summary of the window, shown under the "Paused" message.
  function scheduleSummary(s) {
    const labels = schedDayLabels();
    const days = SCHED_DAY_KEYS.map((k) => !!s[k]);
    const chosen = SCHED_DAY_ORDER.filter((d) => days[d]);
    const dayPart = (chosen.length === 0 || chosen.length === 7)
      ? i18n.t("tile.schedule.everyDay")
      : chosen.map((d) => labels[d]).join(", ");
    const from = parseHHMM(s._schedFrom), to = parseHHMM(s._schedTo);
    const timePart = (from == null || to == null || from === to)
      ? "" : ` · ${s._schedFrom}–${s._schedTo}`;
    return dayPart + timePart;
  }

  function destroyInstance(rec) {
    if (!rec.instance) return;
    try { rec.instance.destroy && rec.instance.destroy(); } catch (e) { /* noop */ }
    rec.instance = null;
  }

  function startWidget(rec) {
    const body = rec.el.querySelector(".tile-body");
    if (!body) return;
    const Klass = widgetClasses.get(rec.conf.widget);
    if (!Klass) {
      // 1.181.0 : tuile pas encore chargee -> on la charge puis on relance.
      // Tile not loaded yet -> load it, then start again.
      if (!rec.pbLoadTried && catalog.some((m) => m.id === rec.conf.widget)) {
        rec.pbLoadTried = true;
        ensureWidget(rec.conf.widget).then(() => { if (rec.el.isConnected !== false) startWidget(rec); });
        return;
      }
      body.innerHTML = `<div class="tile-error">${i18n.t("tile.error")}</div>`;
      return;
    }
    body.classList.remove("tile-paused");
    body.innerHTML = "";
    try {
      const instance = new Klass({
        el: body,
        settings: Object.assign({}, defaultsFor(rec.manifest), rec.conf.settings || {}),
        instanceId: rec.conf.id,
        manifest: rec.manifest,
        api: widgetApi,
        /* URL d'un fichier de la tuile (donnees, module...) portant le
           numero de version, comme widget.js et widget.css. Sans lui,
           une tuile qui va chercher ses propres fichiers peut recevoir
           la version d'AVANT la mise a jour, gardee en cache par le
           kiosque -- le reste de la tuile etant, lui, a jour.
           URL of one of the tile's files (data, module...) carrying the
           version number, like widget.js and widget.css. Without it, a
           tile fetching its own files can get the version from BEFORE
           the update, kept in the kiosk's cache. */
        assetUrl(file) {
          const bust = assetVersion ? "?v=" + encodeURIComponent(assetVersion) : "";
          return "widgets/" + rec.manifest.dir + "/" + String(file) + bust;
        },
        /* Permet a une tuile d'ecrire l'un de SES PROPRES reglages, et
           qu'il soit enregistre comme n'importe quel autre. Utilise par
           la tuile Logo/Image, dont le choix du fichier se fait dans un
           gestionnaire ouvert depuis la tuile, pas dans le formulaire de
           reglages. Sans cela, le choix serait perdu au rechargement.
           Lets a tile write one of ITS OWN settings, and have it saved
           like any other. Used by the Logo/Image tile, whose file choice
           happens in a manager opened from the tile, not in the settings
           form. Without this the choice would be lost on reload. */
        updateSettings(patch) {
          if (!patch || typeof patch !== "object") return;
          rec.conf.settings = Object.assign({}, rec.conf.settings, patch);
          if (rec.instance) rec.instance.ctx.settings = Object.assign({}, rec.instance.ctx.settings, patch);
          scheduleSave();
        },
        i18n
      });
      rec.instance = instance;
      // init peut etre lent (reseau) : on ne bloque pas les autres tuiles
      // init may be slow (network): don't block the other tiles
      Promise.resolve(instance.init()).catch((e) => {
        console.error("[piboard] widget init failed:", rec.conf.widget, e);
        body.innerHTML = `<div class="tile-error">${i18n.t("tile.error")}</div>`;
      });
    } catch (e) {
      console.error("[piboard] widget init failed:", rec.conf.widget, e);
      body.innerHTML = `<div class="tile-error">${i18n.t("tile.error")}</div>`;
    }
  }

  function pauseWidget(rec) {
    destroyInstance(rec);
    const body = rec.el.querySelector(".tile-body");
    if (!body) return;
    body.classList.add("tile-paused");
    body.innerHTML = `
      <div class="tile-paused-msg">
        <div class="tile-paused-title">${i18n.t("tile.paused")}</div>
        <div class="tile-paused-hint">${escapeHtmlAttr(scheduleSummary(rec.conf.settings || {}))}</div>
      </div>`;
  }

  /* Applique la planification a une tuile. N'agit qu'aux transitions (ou
     au tout premier appel) pour ne pas relancer un widget a chaque tick.
     Applies the schedule to a tile. Only acts on transitions (or on the
     very first call) so a widget isn't restarted on every tick. */
  function syncTileSchedule(rec) {
    const paused = !isWithinSchedule(rec.conf.settings || {}, new Date());
    if (rec.paused === paused && (paused || rec.instance)) return;
    rec.paused = paused;
    if (paused) pauseWidget(rec); else startWidget(rec);
  }

  function startScheduleTicker() {
    clearInterval(scheduleTicker);
    // Toutes les 30 s : assez reactif pour une plage a la minute pres,
    // sans cout notable (une comparaison de dates par tuile).
    // Every 30s: responsive enough for a minute-accurate window, at no
    // notable cost (one date comparison per tile).
    scheduleTicker = setInterval(() => {
      for (const [, rec] of tiles) syncTileSchedule(rec);
    }, 30000);
  }

  function defaultsFor(manifest) {
    const out = {};
    if (manifest && Array.isArray(manifest.settings)) {
      for (const f of manifest.settings) out[f.key] = f.default;
    }
    return out;
  }

  function unmountAll() {
    for (const [, rec] of tiles) {
      try { rec.instance && rec.instance.destroy && rec.instance.destroy(); } catch (e) { /* noop */ }
    }
    tiles.clear();
    /* Les grilles de pages doivent etre videes elles aussi : oubliees
       ici, leurs elements survivaient au rechargement du layout et les
       tuiles s'y accumulaient en double a chaque nouveau rendu.
       The page grids must be emptied too: left out here, their items
       survived a layout reload and the tiles piled up in duplicate on
       every new render. */
    for (const g of allGrids()) g.removeAll();
  }

  /* Aligne les pages en memoire sur celles du layout : cree les
     conteneurs manquants, detruit ceux des pages disparues, et remet les
     pages dans l'ordre enregistre. Les pages deja presentes sont
     CONSERVEES telles quelles -- les recreer a chaque enregistrement
     ferait clignoter tout le tableau a chaque deplacement de tuile.
     Aligns the in-memory pages with the layout's: creates missing
     containers, destroys those of vanished pages, and puts the pages
     back in the saved order. Pages already present are KEPT as they are
     -- recreating them on every save would flash the whole board on
     every tile move. */
  function syncPages(layout) {
    const saved = Array.isArray(layout.pages) ? layout.pages : [];
    mainPage = {
      name: (layout.mainPage && typeof layout.mainPage.name === "string") ? layout.mainPage.name : "",
      transition: normalizeTransition(layout.mainPage && layout.mainPage.transition),
      dwellSeconds: normalizeDwell(layout.mainPage && layout.mainPage.dwellSeconds),
      background: normalizeBackground(layout.mainPage && layout.mainPage.background),
      themeId: normalizeThemeId(layout.mainPage && layout.mainPage.themeId)
    };
    const existing = new Map(pages.map((p) => [p.id, p]));
    const next = [];
    for (const raw of saved) {
      const id = String(raw && raw.id || "").trim() || newPageId();
      const page = existing.get(id) || createPageElement({ id });
      existing.delete(id);
      page.name = typeof raw.name === "string" ? raw.name : "";
      page.transition = normalizeTransition(raw.transition);
      page.dwellSeconds = normalizeDwell(raw.dwellSeconds);
      page.background = normalizeBackground(raw.background);
      page.themeId = normalizeThemeId(raw.themeId);
      page.tiles = Array.isArray(raw.tiles) ? raw.tiles : [];
      next.push(page);
    }
    for (const gone of existing.values()) destroyPageElement(gone);
    pages = next;
    if (activePageIndex >= pageCount()) activePageIndex = 0;
  }

  /* Bascule entre le mode classique et le mode tableau de bord. Tout
     passe par une classe sur <body> plutot que par des styles poses a la
     main : le mode change l'apparence de plusieurs elements
     (tiroirs, barre d'outils, bandeau), et une classe unique garantit
     qu'ils basculent tous ensemble, sans etat intermediaire incoherent.
     Switches between classic and dashboard mode. Everything goes through
     a class on <body> rather than hand-applied styles: the mode changes
     the appearance of several elements (drawers, toolbar, bar), and a
     single class guarantees they all switch together, with no
     inconsistent in-between state. */
  /* ---------- Defilement tactile ----------
     Sur un ecran tactile, faire defiler le contenu d'une tuile etait
     penible pour deux raisons independantes :

     - les barres de defilement font quelques pixels de large, dessinees
       pour un pointeur de souris, pas pour un doigt ;
     - poser le doigt sur le contenu et le faire glisser ne fait pas
       defiler mais SELECTIONNE DU TEXTE, ce qui n'a aucun interet ici.
       C'est le signe que la dalle remonte des evenements de souris
       plutot que de vrais evenements tactiles -- auquel cas le
       navigateur ne declenche jamais son defilement natif.

     Les deux se corrigent separement, et l'utilisateur choisit : barres
     larges, glisser pour defiler, les deux (defaut), ou rien.

     Touch scrolling. On a touchscreen, scrolling a tile's content was
     awkward for two independent reasons: scrollbars are a few pixels
     wide, drawn for a mouse pointer, not a finger; and pressing the
     content and dragging SELECTS TEXT rather than scrolling -- the sign
     that the panel reports mouse events rather than real touch events,
     in which case the browser never triggers its native scrolling. Both
     are fixed separately, and the user chooses: wide bars, drag to
     scroll, both (default), or neither. */
  function touchScrollMode() {
    if (!settings.touchMode) return "off";
    const m = settings.touchScroll || "both";
    return ["both", "drag", "bars", "off"].indexOf(m) >= 0 ? m : "both";
  }

  function applyTouchScroll() {
    const mode = touchScrollMode();
    document.body.classList.toggle("touch-scrollbars", mode === "both" || mode === "bars");
    document.body.classList.toggle("touch-drag-scroll", mode === "both" || mode === "drag");
  }

  /* Element defilant sous le doigt : le premier ancetre qui deborde
     REELLEMENT. Un conteneur qui declare overflow:auto sans depasser sa
     hauteur ne defile pas -- s'en saisir avalerait le geste sans rien
     faire bouger. Nearest scrollable element under the finger: the first
     ancestor that actually overflows. A container declaring
     overflow:auto without exceeding its height does not scroll --
     grabbing it would swallow the gesture without moving anything. */
  function scrollableUnder(node) {
    for (let el = node; el && el !== document.body; el = el.parentElement) {
      const st = getComputedStyle(el);
      const canY = /(auto|scroll)/.test(st.overflowY) && el.scrollHeight - el.clientHeight > 2;
      const canX = /(auto|scroll)/.test(st.overflowX) && el.scrollWidth - el.clientWidth > 2;
      if (canY || canX) return el;
    }
    return null;
  }

  function initTouchDragScroll() {
    let target = null;
    let startX = 0, startY = 0, startTop = 0, startLeft = 0, moved = false;

    document.addEventListener("pointerdown", (e) => {
      if (!document.body.classList.contains("touch-drag-scroll")) return;
      // Le geste ne doit pas voler les interactions ordinaires : un
      // champ, un bouton, un lien restent prioritaires.
      // The gesture must not steal ordinary interactions: a field, a
      // button, a link keep priority.
      if (e.target.closest("input, textarea, select, button, a, [contenteditable]")) return;
      // Ni le deplacement des tuiles : en mode edition, la grille a la
      // main. Nor tile dragging: in edit mode the grid comes first.
      if (e.target.closest(".grid-stack-item-content .tile-head")) return;
      const el = scrollableUnder(e.target);
      if (!el) return;
      target = el;
      startX = e.clientX; startY = e.clientY;
      startTop = el.scrollTop; startLeft = el.scrollLeft;
      moved = false;
    }, true);

    document.addEventListener("pointermove", (e) => {
      if (!target) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      moved = true;
      target.scrollTop = startTop - dy;
      target.scrollLeft = startLeft - dx;
      /* Le geste est consomme : sans cela le navigateur poursuit sa
         selection de texte par-dessus le defilement, et l'on se
         retrouve avec du contenu surligne en bleu a chaque glissement.
         The gesture is consumed: otherwise the browser carries on
         selecting text on top of the scrolling, leaving content
         highlighted in blue after every drag. */
      e.preventDefault();
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) sel.removeAllRanges();
    }, { capture: true, passive: false });

    const end = () => { target = null; moved = false; };
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
  }

  function applyDisplayMode() {
    const dash = dashboardMode();
    document.body.classList.toggle("dashboard-mode", dash);
    if (!dash) {
      // Retour au mode classique : on revient a la page 1, sinon le
      // plateau resterait masque derriere une page devenue invisible.
      // Back to classic mode: return to page 1, otherwise the board
      // would stay hidden behind a now-invisible page.
      for (const p of pages) if (p.el) p.el.hidden = true;
      $("board").hidden = false;
      activePageIndex = 0;
      stopAutoAdvance();
      applyImmersive();
      return;
    }
    // En mode tableau de bord, les tiroirs n'existent pas : on les ferme
    // pour qu'aucun ne reste ouvert par-dessus les pages.
    // In dashboard mode drawers do not exist: we close them so none
    // stays open over the pages.
    for (const d of drawers.values()) d.el.classList.remove("open");
    for (let i = 0; i < pageCount(); i++) {
      const p = pageAt(i);
      if (p && p.el) p.el.hidden = i !== activePageIndex;
    }
    renderPageIndicator();
    scheduleAutoAdvance();
    applyImmersive();
  }

  async function renderLayout(layout) {
    unmountAll();
    syncPages(layout);
    for (const g of allGrids()) g.batchUpdate();

    for (const conf of layout.tiles) await mountTile(conf, "board");
    for (const p of pages) {
      for (const conf of p.tiles || []) await mountTile(conf, "page:" + p.id);
    }
    let anyDrawerTiles = false;
    for (const d of drawers.values()) {
      const saved = layout[d.def.layoutKey] || { [d.def.sizeKey]: d.def.defaultSizePct, tiles: [] };
      applyDrawerSize(d.def.side, saved[d.def.sizeKey] || d.def.defaultSizePct);
      drawerThemes[d.def.side] = normalizeThemeId(saved.themeId);
      for (const conf of saved.tiles || []) { await mountTile(conf, d.def.zone); anyDrawerTiles = true; }
    }

    for (const g of allGrids()) g.batchUpdate(false);

    renderPageIndicator();
    applyDisplayMode();
    applyAllBackgrounds();
    applyTheme();
    $("boardEmpty").hidden = layout.tiles.length > 0;
    updateOverflow();
    for (const d of drawers.values()) {
      let count = 0;
      for (const [, r] of tiles) if (r.zone === d.def.zone) count++;
      $(d.def.emptyId).hidden = count > 0;
    }
    startScheduleTicker();
  }

  function serializeZone(sourceGrid, zone) {
    const out = [];
    for (const node of sourceGrid.engine.nodes) {
      const id = node.el && node.el.dataset.tileId;
      const rec = id && tiles.get(id);
      if (!rec || rec.zone !== zone) continue;
      out.push({
        id,
        widget: rec.conf.widget,
        x: node.x, y: node.y, w: node.w, h: node.h,
        settings: rec.conf.settings || {},
        ...(rec.conf.locked ? { locked: true } : {})
      });
    }
    return out;
  }

  function serializeLayout() {
    const out = {
      tiles: serializeZone(grid, "board"),
      mainPage: { name: mainPage.name, transition: mainPage.transition,
        dwellSeconds: mainPage.dwellSeconds != null ? mainPage.dwellSeconds : null,
        background: mainPage.background, themeId: mainPage.themeId || null },
      /* Les pages sont enregistrees meme en mode classique : basculer
         d'un mode a l'autre ne doit rien detruire, et une bascule faite
         par erreur doit pouvoir etre annulee sans perte.
         Pages are saved even in classic mode: switching from one mode to
         the other must destroy nothing, and a switch made by mistake
         must be undoable without loss. */
      pages: pages.map((p) => ({
        id: p.id,
        name: p.name || "",
        transition: p.transition,
        dwellSeconds: p.dwellSeconds != null ? p.dwellSeconds : null,
        background: p.background,
        themeId: p.themeId || null,
        tiles: p.grid ? serializeZone(p.grid, "page:" + p.id) : (p.tiles || [])
      }))
    };
    for (const d of drawers.values()) {
      out[d.def.layoutKey] = {
        [d.def.sizeKey]: d.sizePct,
        themeId: drawerThemes[d.def.side] || null,
        tiles: serializeZone(d.grid, d.def.zone)
      };
    }
    return out;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      apiPut("/api/layout", serializeLayout()).catch((e) => console.error("[piboard] save failed", e));
    }, 600);
  }

  /* Recherche d'un emplacement libre dans la zone VISIBLE de la grille
     (12 colonnes x gridRows lignes). Essaie d'abord la taille par defaut du
     widget, puis la reduit progressivement vers son minimum si necessaire,
     pour qu'une tuile ne soit jamais placee hors champ (invisible, donc
     impossible a saisir) faute de place.
     Finds a free spot within the VISIBLE grid area (12 columns x gridRows
     rows). Tries the widget's default size first, then progressively
     shrinks it toward its minimum if needed, so a tile is never placed
     off-screen (invisible, hence impossible to grab) for lack of room. */
  function shrinkPath(defaultW, defaultH, minW, minH) {
    const path = [];
    let w = defaultW, h = defaultH;
    path.push({ w, h });
    while (w > minW || h > minH) {
      if (w > minW && (h <= minH || w >= h)) w--;
      else if (h > minH) h--;
      path.push({ w, h });
    }
    return path;
  }

  function fitsAt(x, y, w, h, cols, rows, occupied) {
    if (x + w > cols || y + h > rows) return false;
    for (const n of occupied) {
      const overlap = x < n.x + n.w && x + w > n.x && y < n.y + n.h && y + h > n.y;
      if (overlap) return false;
    }
    return true;
  }

  function findPlacement(defaultW, defaultH, minW, minH, targetGrid, cols) {
    const rows = Math.max(4, settings.gridRows || 8);
    const occupied = targetGrid.engine.nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h }));
    for (const cand of shrinkPath(Math.min(defaultW, cols), defaultH, minW || 1, minH || 1)) {
      for (let y = 0; y <= rows - cand.h; y++) {
        for (let x = 0; x <= cols - cand.w; x++) {
          if (fitsAt(x, y, cand.w, cand.h, cols, rows, occupied)) {
            return { x, y, w: cand.w, h: cand.h };
          }
        }
      }
    }
    // Grille pleine meme au minimum : on laisse Gridstack se debrouiller
    // (autoPosition), quitte a deborder, plutot que de refuser l'ajout.
    // Grid fully packed even at minimum size: let Gridstack figure it out
    // (autoPosition), even if it overflows, rather than refusing to add.
    return { x: undefined, y: undefined, w: Math.min(defaultW, cols), h: defaultH };
  }

  async function addTile(widgetId) {
    // Un tiroir ouvert = la tuile y atterrit ; le tableau sinon. Si
    // plusieurs tiroirs sont ouverts a la fois, celui le plus recemment
    // mis au premier plan (voir bringDrawerToFront) l'emporte -- c'est
    // presque toujours celui que la personne regarde activement.
    // An open drawer = the tile lands there; the board otherwise. If
    // several drawers are open at once, whichever was most recently
    // brought to front (see bringDrawerToFront) wins -- that's almost
    // always the one being actively looked at.
    const openSides = openDrawerSides();
    const activeSide = openSides.length ? openSides[openSides.length - 1] : null;
    /* En mode tableau de bord, une nouvelle tuile atterrit sur la page
       AFFICHEE, pas sur le plateau principal : ajouter une tuile depuis
       la page 3 et la voir apparaitre sur la page 1 serait deroutant.
       In dashboard mode a new tile lands on the DISPLAYED page, not on
       the main board: adding a tile from page 3 and seeing it appear on
       page 1 would be baffling. */
    const zone = dashboardMode() ? currentZone() : (activeSide ? ("drawer-" + activeSide) : "board");
    const targetGrid = gridForZone(zone);
    const cols = COLS;
    const manifest = catalog.find((m) => m.id === widgetId);

    // Si ce type de widget possede des configurations enregistrees
    // (tuiles nommees supprimees precedemment), proposer de reutiliser
    // l'une d'elles plutot que de repartir de zero -- utile pour un
    // widget instancie plusieurs fois avec des reglages differents
    // (ex. deux tuiles "Page web" vers des URLs distinctes).
    // If this widget type has saved configurations (previously removed
    // named tiles), offer to reuse one instead of starting from
    // scratch -- useful for a widget instantiated several times with
    // different settings (e.g. two "Web page" tiles pointing at
    // different URLs).
    let settings = defaultsFor(manifest);
    try {
      const saved = await apiGet("/api/tile-configs/" + encodeURIComponent(widgetId));
      if (saved && saved.length) {
        const choice = await openConfigPicker(manifest, saved);
        if (choice === false) return; // annule par l'utilisateur / cancelled by the user
        if (choice) settings = Object.assign({}, defaultsFor(manifest), choice.settings);
      }
    } catch (e) {
      console.warn("[piboard] configurations enregistrees indisponibles:", e);
    }

    const size = (manifest && manifest.size) || { w: 2, h: 2 };
    const place = findPlacement(size.w, size.h, size.minW, size.minH, targetGrid, cols);
    const conf = {
      id: "t-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      widget: widgetId,
      x: place.x, y: place.y,
      w: place.w, h: place.h,
      settings
    };
    mountTile(conf, zone).then((rec) => {
      $("boardEmpty").hidden = true;
      if (activeSide) $(drawers.get(activeSide).def.emptyId).hidden = true;
      updateOverflow();
      // Tuile posee hors de la zone visible (findPlacement n'a plus
      // trouve de place, cas de repli) : on l'amene sous les yeux plutot
      // que de laisser la personne la chercher.
      // Tile placed outside the visible area (findPlacement ran out of
      // room, fallback case): bring it into view rather than leaving the
      // person to hunt for it.
      if (zone === "board" && rec && rec.el) scrollTileIntoView(rec.el);
      scheduleSave();
    });
  }

  function removeTile(tileId) {
    const rec = tiles.get(tileId);
    if (!rec) return;
    // Une tuile nommee (titre personnalise) voit sa configuration
    // conservee cote serveur sous ce nom, pour ce type de widget --
    // elle pourra etre reproposee si l'on rajoute une tuile du meme
    // type plus tard (voir addTile ci-dessus). Une tuile sans titre
    // personnalise n'a pas de nom fiable pour l'identifier : rien
    // n'est conserve dans ce cas.
    // A named tile (custom title) has its configuration kept
    // server-side under that name, for that widget type -- it can be
    // offered again if a tile of the same type is added later (see
    // addTile above). A tile without a custom title has no reliable
    // name to identify it by: nothing is kept in that case.
    const title = rec.conf.settings && String(rec.conf.settings._title || "").trim();
    if (title) {
      apiPut("/api/tile-configs/" + encodeURIComponent(rec.conf.widget), { title, settings: rec.conf.settings })
        .catch((e) => console.warn("[piboard] configuration non conservee:", e));
    }
    try { rec.instance && rec.instance.destroy && rec.instance.destroy(); } catch (e) { /* noop */ }
    // Efface aussi le secret eventuel de cette tuile : un mot de passe de
    // boite mail n'a aucune raison de survivre a la tuile qui l'utilisait.
    // Also clears this tile's secret, if any: a mailbox password has no
    // reason to outlive the tile that used it.
    fetch("/api/tile-secrets/" + encodeURIComponent(tileId), { method: "DELETE" })
      .catch((e) => console.warn("[piboard] secret non efface:", e));
    gridForZone(rec.zone).removeWidget(rec.el);
    tiles.delete(tileId);
    let boardCount = 0;
    const drawerCounts = new Map();
    for (const [, r] of tiles) {
      if (r.zone === "board") boardCount++;
      else drawerCounts.set(r.zone, (drawerCounts.get(r.zone) || 0) + 1);
    }
    $("boardEmpty").hidden = boardCount > 0;
    for (const d of drawers.values()) $(d.def.emptyId).hidden = (drawerCounts.get(d.def.zone) || 0) > 0;
    updateOverflow();
    scheduleSave();
  }

  /* ============================================================
     DEPLACER / DUPLIQUER UNE TUILE VERS UNE AUTRE PAGE (1.154.0)

     DEPLACER garde l'IDENTIFIANT de la tuile : ses reglages, ses images
     (et le logo des tuiles F1/MotoGP), ses mots de passe et sa
     disposition interne la suivent sans rien copier. On la demonte de sa
     grille et on la remonte dans l'autre, a la premiere place libre.

     DUPLIQUER donne un NOUVEL identifiant, et le serveur recopie images
     et secrets (server/tileCopy.js) : la copie et l'original sont
     independants des la creation.

     LES DESTINATIONS SUIVENT LE MODE D'AFFICHAGE : en mode tableau de
     bord, les pages (plus « Nouvelle page… ») ; en mode classique, le
     tableau et les trois tiroirs -- les tiroirs n'existent pas en mode
     tableau de bord, et les pages ne s'affichent pas en mode classique.
     Proposer une destination qu'on ne verrait pas ferait « disparaitre »
     la tuile.

     MOVE keeps the tile's ID: settings, images, secrets and inner layout
     follow without copying. DUPLICATE gets a NEW id and the server copies
     images and secrets. Destinations follow the display mode: pages in
     dashboard mode, board and drawers in classic mode -- offering one the
     user cannot see would make the tile "vanish".
     ============================================================ */
  function zoneLabel(zone) {
    if (zone === "board") return dashboardMode() ? pageLabel(0) : i18n.t("move.board");
    if (zone.startsWith("page:")) {
      const i = pages.findIndex((p) => "page:" + p.id === zone);
      return pageLabel(i + 1);
    }
    return i18n.t("move." + zone);
  }

  function pageLabel(index) {
    const p = pageAt(index);
    const n = i18n.t("dash.page") + " " + (index + 1);
    return p && p.name ? n + " · " + p.name : n;
  }

  function moveDestinations(fromZone) {
    const out = [];
    if (dashboardMode()) {
      for (let i = 0; i < pageCount(); i++) {
        const z = pageAt(i).zone;
        if (z !== fromZone) out.push({ zone: z, label: pageLabel(i) });
      }
      out.push({ zone: "new-page", label: i18n.t("move.newPage") });
    } else {
      for (const z of ["board"].concat(DRAWER_DEFS.map((d) => d.zone))) {
        if (z !== fromZone) out.push({ zone: z, label: zoneLabel(z) });
      }
    }
    return out;
  }

  /* Montre la destination : on bascule sur la page, ou on ouvre le
     tiroir. Shows the destination: switch page, or open the drawer. */
  function revealZone(zone) {
    if (zone.startsWith("drawer-")) {
      const d = drawers.get(zone.slice(7));
      if (d && !d.el.classList.contains("open")) {
        closeOtherDrawers(d.def.side);
        d.el.classList.add("open");
        bringDrawerToFront(d.def.side);
      }
      return;
    }
    if (zone === "board" && !dashboardMode()) {
      for (const d of drawers.values()) d.el.classList.remove("open");
      return;
    }
    if (dashboardMode()) {
      const idx = zone === "board" ? 0 : pages.findIndex((p) => "page:" + p.id === zone) + 1;
      if (idx >= 0) goToPage(idx);
    }
  }

  function refreshEmptyStates() {
    let boardCount = 0;
    const counts = new Map();
    for (const [, r] of tiles) {
      if (r.zone === "board") boardCount++;
      else counts.set(r.zone, (counts.get(r.zone) || 0) + 1);
    }
    $("boardEmpty").hidden = boardCount > 0;
    for (const d of drawers.values()) $(d.def.emptyId).hidden = (counts.get(d.def.zone) || 0) > 0;
    updateOverflow();
  }

  /* Coeur commun : demonter ici, remonter la-bas. `at` impose une place
     (annulation) si elle est libre ; sinon, premiere place libre.
     Shared core: unmount here, mount there. `at` forces a spot (undo) if
     free; otherwise the first free spot. */
  async function relocateTile(tileId, destZone, opts) {
    const o = opts || {};
    const rec = tiles.get(tileId);
    if (!rec) return null;
    if (destZone === "new-page") {
      addPage();
      destZone = "page:" + pages[pages.length - 1].id;
    }
    if (!o.copy && destZone === rec.zone) return null;
    const node = rec.el && rec.el.gridstackNode;
    const from = { zone: rec.zone, x: node ? node.x : rec.conf.x, y: node ? node.y : rec.conf.y,
      w: node ? node.w : rec.conf.w, h: node ? node.h : rec.conf.h };
    const target = gridForZone(destZone);
    const size = (rec.manifest && rec.manifest.size) || {};
    let place = null;
    if (o.at && fitsAt(o.at.x, o.at.y, o.at.w, o.at.h, COLS, Math.max(4, settings.gridRows || 8),
      target.engine.nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })))) place = o.at;
    if (!place) place = findPlacement(from.w, from.h, size.minW, size.minH, target, COLS);

    const conf = JSON.parse(JSON.stringify(rec.conf));
    Object.assign(conf, { x: place.x, y: place.y, w: place.w, h: place.h });
    if (o.copy) {
      delete conf.locked; // une copie n'est pas verrouillee / a copy is not locked
      conf.id = "t-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      try {
        await apiPost("/api/tiles/" + encodeURIComponent(tileId) + "/duplicate", { to: conf.id });
      } catch (e) {
        /* Images ou secrets non recopies : la copie existe quand meme,
           avec ses reglages. On le dit plutot que de renoncer.
           Images or secrets not copied: the copy still exists with its
           settings; we say so rather than give up. */
        console.warn("[piboard] duplicate files failed", e);
        showMoveToast(i18n.t("move.copyPartial"), null);
      }
      // La copie ne doit pas porter le meme titre enregistre par erreur.
    } else {
      destroyInstance(rec);
      gridForZone(rec.zone).removeWidget(rec.el);
      tiles.delete(tileId);
    }
    const mounted = await mountTile(conf, destZone);
    refreshEmptyStates();
    scheduleSave();
    revealZone(destZone);
    return { rec: mounted, from, conf };
  }

  async function moveTileTo(tileId, destZone) {
    const res = await relocateTile(tileId, destZone);
    if (!res) return;
    const back = res.from;
    showMoveToast(i18n.t("move.done").replace("{dest}", zoneLabel(res.rec ? res.rec.zone : destZone)), async () => {
      /* ANNULER remet la tuile sur sa page d'origine, A SA PLACE si elle
         est encore libre. UNDO puts the tile back, at its spot if free. */
      if (!tiles.has(tileId)) return;
      const z = back.zone === "board" || back.zone.startsWith("drawer-") || pages.some((p) => "page:" + p.id === back.zone) ? back.zone : "board";
      await relocateTile(tileId, z, { at: { x: back.x, y: back.y, w: back.w, h: back.h } });
    });
  }

  async function duplicateTileTo(tileId, destZone) {
    const res = await relocateTile(tileId, destZone, { copy: true });
    if (!res) return;
    const copyId = res.conf.id;
    showMoveToast(i18n.t("move.copied").replace("{dest}", zoneLabel(res.rec ? res.rec.zone : destZone)), () => {
      /* ANNULER une copie, c'est la supprimer -- images et secrets
         compris, comme toute tuile retiree. Undoing a copy deletes it. */
      if (tiles.has(copyId)) removeTile(copyId);
    });
  }

  /* Bandeau « Tuile deplacee vers… — Annuler », quelques secondes.
     A "Tile moved to… — Undo" strip, for a few seconds. */
  let moveToastTimer = null;
  function showMoveToast(text, onUndo) {
    let el = $("moveToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "moveToast";
      el.className = "move-toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.innerHTML = `<span class="move-toast-text"></span>`
      + (onUndo ? `<button type="button" class="btn small move-toast-undo">${escapeHtmlAttr(i18n.t("move.undo"))}</button>` : "");
    el.querySelector(".move-toast-text").textContent = text;
    el.hidden = false;
    clearTimeout(moveToastTimer);
    const hide = () => { el.hidden = true; };
    if (onUndo) {
      onActivate(el.querySelector(".move-toast-undo"), (e) => {
        e.stopPropagation();
        clearTimeout(moveToastTimer);
        hide();
        Promise.resolve(onUndo()).catch((err) => console.warn("[piboard] undo failed", err));
      });
    }
    moveToastTimer = setTimeout(hide, 8000);
  }

  /* ====================================================================
     MENU CONTEXTUEL D'UNE TUILE (clic droit) -- 1.172.0

     Hors mode tactile, un clic droit sur une tuile ouvre un menu qui agit
     sur CETTE tuile seule, sans passer par le mode edition global :
     reglages, actualiser, deplacer / redimensionner seule, plein ecran,
     verrouiller, deplacer ou dupliquer vers une page, supprimer.

     Le clic droit natif (copier / coller) reste intact sur les champs de
     saisie, les liens, le texte selectionne et les contenus integres
     (pages web, video) ; Maj + clic droit rend aussi la main au
     navigateur. Mode tactile : aucun menu.

     TILE CONTEXT MENU (right-click). Outside touch mode, a right-click on
     a tile opens a menu acting on THAT tile only, without the global edit
     mode. The native right-click (copy / paste) is left alone on inputs,
     links, selected text and embedded content; Shift + right-click also
     returns control to the browser. Touch mode: no menu.
     ==================================================================== */
  let tileCtxEl = null;
  let tileCtxDelete = false;
  let soloEdit = null;

  function closeTileCtx() {
    if (tileCtxEl) { tileCtxEl.remove(); tileCtxEl = null; }
    tileCtxDelete = false;
    document.removeEventListener("pointerdown", tileCtxOutside, true);
    document.removeEventListener("keydown", tileCtxKey, true);
    window.removeEventListener("blur", closeTileCtx);
    window.removeEventListener("resize", closeTileCtx);
  }
  function tileCtxOutside(e) { if (tileCtxEl && !tileCtxEl.contains(e.target)) closeTileCtx(); }
  function tileCtxKey(e) { if (e.key === "Escape") { e.stopPropagation(); closeTileCtx(); } }

  /* Faut-il laisser le menu natif du navigateur ? Should the native menu stay? */
  function nativeMenuWanted(e) {
    if (e.shiftKey) return true;
    const t = e.target;
    if (!t || !t.closest) return true;
    if (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], a[href], iframe, webview, video, audio, embed, object")) return true;
    try { const sel = window.getSelection && window.getSelection(); if (sel && String(sel).trim()) return true; } catch (err) { /* noop */ }
    return false;
  }

  function setTileLocked(rec, on) {
    on = !!on;
    if (on) rec.conf.locked = true; else delete rec.conf.locked;
    try { gridForZone(rec.zone).update(rec.el, { locked: on, noMove: on, noResize: on }); } catch (e) { /* noop */ }
    rec.el.classList.toggle("tile-locked", on);
    scheduleSave();
  }

  /* Deplacer / redimensionner UNE tuile : la grille est deverrouillee, mais
     toutes les autres tuiles sont figees le temps de la manipulation.
     Move / resize ONE tile: the grid is unlocked, every other tile is
     frozen meanwhile. */
  function startSoloEdit(rec) {
    if (editing || !rec || rec.conf.locked) return;
    endSoloEdit();
    const g = gridForZone(rec.zone);
    const saved = [];
    for (const n of g.engine.nodes) {
      if (n.el === rec.el) continue;
      saved.push({ el: n.el, locked: !!n.locked, noMove: !!n.noMove, noResize: !!n.noResize });
      try { g.update(n.el, { locked: true, noMove: true, noResize: true }); } catch (e) { /* noop */ }
    }
    g.setStatic(false);
    rec.el.classList.add("tile-solo");
    document.body.classList.add("tile-solo-on");
    const bar = document.createElement("div");
    bar.className = "solo-bar";
    bar.setAttribute("role", "status");
    bar.innerHTML = `<span>${escapeHtml(i18n.t("tilemenu.soloHint"))}</span><button type="button" class="btn small primary">${escapeHtml(i18n.t("tilemenu.soloDone"))}</button>`;
    document.body.appendChild(bar);
    onActivate(bar.querySelector("button"), () => endSoloEdit());
    soloEdit = { rec, g, saved, bar };
    document.addEventListener("keydown", soloKey, true);
  }
  function soloKey(e) { if (e.key === "Escape") endSoloEdit(); }
  function endSoloEdit() {
    if (!soloEdit) return;
    const { rec, g, saved, bar } = soloEdit;
    soloEdit = null;
    document.removeEventListener("keydown", soloKey, true);
    for (const s of saved) {
      try { g.update(s.el, { locked: s.locked, noMove: s.noMove, noResize: s.noResize }); } catch (e) { /* noop */ }
    }
    if (!editing) { try { g.setStatic(true); } catch (e) { /* noop */ } }
    if (rec && rec.el) rec.el.classList.remove("tile-solo");
    document.body.classList.remove("tile-solo-on");
    if (bar) bar.remove();
    scheduleSave();
  }
  document.addEventListener("piboard:editing", () => endSoloEdit());

  function toggleTileFullscreen(rec) {
    const el = rec.el;
    try {
      if (document.fullscreenElement === el) { document.exitFullscreen(); return; }
      const p = el.requestFullscreen && el.requestFullscreen();
      if (p && p.catch) p.catch((e) => console.warn("[piboard] plein ecran refuse", e));
    } catch (e) { console.warn("[piboard] plein ecran impossible", e); }
  }
  document.addEventListener("fullscreenchange", () => {
    // Les tuiles qui mesurent leur zone (cartes, graphiques) se redimensionnent.
    try { window.dispatchEvent(new Event("resize")); } catch (e) { /* noop */ }
  });

  function openTileCtx(rec, x, y) {
    closeTileCtx();
    const t = (k) => i18n.t("tilemenu." + k);
    const m = document.createElement("div");
    m.className = "tile-ctx";
    m.setAttribute("role", "menu");
    const items = [];
    const add = (id, label, fn, cls) => items.push({ id, label, fn, cls: cls || "" });
    add("settings", t("settings"), () => openTileSettings(rec.conf.id));
    if (rec.instance && typeof rec.instance.refresh === "function") {
      add("refresh", t("refresh"), () => { try { Promise.resolve(rec.instance.refresh()).catch(() => {}); } catch (e) { /* noop */ } });
    }
    if (!editing && !rec.conf.locked) add("solo", t("solo"), () => startSoloEdit(rec));
    if (document.fullscreenEnabled) {
      add("fullscreen", document.fullscreenElement === rec.el ? t("fullscreenExit") : t("fullscreen"), () => toggleTileFullscreen(rec));
    }
    add("lock", rec.conf.locked ? t("unlock") : t("lock"), () => setTileLocked(rec, !rec.conf.locked));
    const dests = moveDestinations(rec.zone);
    if (dests.length) {
      add("move", t("moveTo"), null, "has-sub");
      add("copy", t("copyTo"), null, "has-sub");
    }
    add("delete", t("delete"), null, "danger");

    const render = () => {
      m.innerHTML = "";
      for (const it of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitem");
        b.className = "tile-ctx-item " + it.cls;
        b.dataset.act = it.id;
        b.textContent = it.id === "delete" && tileCtxDelete ? t("deleteConfirm") : it.label + (it.cls === "has-sub" ? " ▸" : "");
        if (it.id === "delete" && tileCtxDelete) b.classList.add("confirm");
        b.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (it.id === "delete") {
            if (!tileCtxDelete) { tileCtxDelete = true; render(); return; }
            closeTileCtx(); removeTile(rec.conf.id); return;
          }
          if (it.id === "move" || it.id === "copy") { showDests(it.id === "copy"); return; }
          closeTileCtx();
          it.fn();
        });
        m.appendChild(b);
      }
      const first = m.querySelector("button");
      if (first) first.focus({ preventScroll: true });
    };
    const showDests = (copy) => {
      m.innerHTML = "";
      const back = document.createElement("button");
      back.type = "button"; back.className = "tile-ctx-item back"; back.textContent = "◂ " + (copy ? t("copyTo") : t("moveTo"));
      back.addEventListener("click", (ev) => { ev.stopPropagation(); render(); });
      m.appendChild(back);
      for (const d of dests) {
        const b = document.createElement("button");
        b.type = "button"; b.setAttribute("role", "menuitem"); b.className = "tile-ctx-item dest"; b.dataset.dest = d.zone;
        b.textContent = d.label;
        b.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          closeTileCtx();
          const id = rec.conf.id;
          (copy ? duplicateTileTo(id, d.zone) : moveTileTo(id, d.zone)).catch((err) => console.error("[piboard] move failed", err));
        });
        m.appendChild(b);
      }
    };
    render();
    document.body.appendChild(m);
    // Reste dans l'ecran / stays on screen
    const r = m.getBoundingClientRect();
    const W = window.innerWidth || 1024, H = window.innerHeight || 768;
    m.style.left = Math.max(4, Math.min(x, W - (r.width || 220) - 4)) + "px";
    m.style.top = Math.max(4, Math.min(y, H - (r.height || 260) - 4)) + "px";
    tileCtxEl = m;
    document.addEventListener("pointerdown", tileCtxOutside, true);
    document.addEventListener("keydown", tileCtxKey, true);
    window.addEventListener("blur", closeTileCtx);
    window.addEventListener("resize", closeTileCtx);
  }

  document.addEventListener("contextmenu", (e) => {
    if (document.body.classList.contains("touch") || document.body.classList.contains("touch-mode")) return;
    const item = e.target && e.target.closest ? e.target.closest(".grid-stack-item") : null;
    if (!item || !item.dataset || !item.dataset.tileId) { closeTileCtx(); return; }
    const rec = tiles.get(item.dataset.tileId);
    if (!rec) return;
    if (nativeMenuWanted(e)) { closeTileCtx(); return; }
    e.preventDefault();
    openTileCtx(rec, e.clientX, e.clientY);
  });

  /* Le bloc « Emplacement » de la fenetre de reglages : une liste de
     destinations et deux boutons. The "Location" block of the settings
     window. */
  function renderTileMove(rec) {
    const box = $("tileMove");
    if (!box) return;
    const dests = moveDestinations(rec.zone);
    if (!dests.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `
      <span class="tile-move-label">${escapeHtmlAttr(i18n.t("move.label"))} <b>${escapeHtmlAttr(zoneLabel(rec.zone))}</b></span>
      <select id="tileMoveDest" aria-label="${escapeHtmlAttr(i18n.t("move.dest"))}">
        ${dests.map((d) => `<option value="${escapeHtmlAttr(d.zone)}">${escapeHtmlAttr(d.label)}</option>`).join("")}
      </select>
      <button type="button" class="btn" id="tileMoveBtn">${escapeHtmlAttr(i18n.t("move.move"))}</button>
      <button type="button" class="btn" id="tileCopyBtn">${escapeHtmlAttr(i18n.t("move.copy"))}</button>`;
    const go = (copy) => {
      const dest = $("tileMoveDest").value;
      const id = rec.conf.id;
      $("tileModal").hidden = true;
      tileModalTarget = null;
      (copy ? duplicateTileTo(id, dest) : moveTileTo(id, dest)).catch((e) => console.error("[piboard] move failed", e));
    };
    onActivate($("tileMoveBtn"), () => go(false));
    onActivate($("tileCopyBtn"), () => go(true));
  }

  /* GLISSER VERS UNE AUTRE PAGE, en mode edition. Pendant qu'une tuile
     est saisie, une barre de destinations apparait en haut de l'ecran ;
     relacher la tuile sur l'une d'elles l'y envoie. Plutot que des bords
     d'ecran « chauds » : une cible nommee se vise au doigt, et l'on sait
     ou va la tuile avant de la lacher.
     DRAG TO ANOTHER PAGE, in edit mode: while a tile is held, a bar of
     destinations appears at the top; dropping the tile on one sends it
     there. Named targets rather than "hot" screen edges: they can be aimed
     at with a finger, and one knows where the tile goes before letting
     go. */
  const dropBar = { el: null, tileId: null, hover: null, x: 0, y: 0 };
  function dropBarTrack(e) {
    const t = e.touches && e.touches[0] ? e.touches[0] : e;
    if (t && typeof t.clientX === "number") { dropBar.x = t.clientX; dropBar.y = t.clientY; }
    if (!dropBar.el) return;
    let hit = null;
    for (const chip of dropBar.el.querySelectorAll(".tile-dropbar-chip")) {
      const r = chip.getBoundingClientRect();
      const inside = dropBar.x >= r.left && dropBar.x <= r.right && dropBar.y >= r.top && dropBar.y <= r.bottom;
      chip.classList.toggle("hover", inside);
      if (inside) hit = chip.dataset.zone;
    }
    dropBar.hover = hit;
  }
  function dropBarStart(el) {
    const id = el && el.dataset && el.dataset.tileId;
    const rec = id && tiles.get(id);
    if (!rec || !editing) return;
    const dests = moveDestinations(rec.zone);
    if (!dests.length) return;
    dropBar.tileId = id;
    dropBar.hover = null;
    let bar = $("tileDropBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "tileDropBar";
      bar.className = "tile-dropbar";
      document.body.appendChild(bar);
    }
    bar.innerHTML = `<span class="tile-dropbar-hint">${escapeHtmlAttr(i18n.t("move.dropHint"))}</span>`
      + dests.map((d) => `<span class="tile-dropbar-chip" data-zone="${escapeHtmlAttr(d.zone)}">${escapeHtmlAttr(d.label)}</span>`).join("");
    bar.hidden = false;
    dropBar.el = bar;
    window.addEventListener("pointermove", dropBarTrack, true);
    window.addEventListener("mousemove", dropBarTrack, true);
    window.addEventListener("touchmove", dropBarTrack, true);
  }
  function dropBarStop() {
    window.removeEventListener("pointermove", dropBarTrack, true);
    window.removeEventListener("mousemove", dropBarTrack, true);
    window.removeEventListener("touchmove", dropBarTrack, true);
    if (dropBar.el) dropBarTrack({ clientX: dropBar.x, clientY: dropBar.y });
    const id = dropBar.tileId, zone = dropBar.hover;
    if (dropBar.el) dropBar.el.hidden = true;
    dropBar.el = null; dropBar.tileId = null; dropBar.hover = null;
    /* Apres le geste : Gridstack doit d'abord finir de reposer la tuile
       dans sa grille d'origine. After the gesture: Gridstack must first
       finish settling the tile in its source grid. */
    if (id && zone) setTimeout(() => moveTileTo(id, zone).catch((e) => console.error("[piboard] move failed", e)), 0);
  }

  /* ---------- Parametres d'une tuile / tile settings ---------- */

  let tileModalTarget = null;

  /* Regroupe les champs par section logique (propriete "group" du
     manifest) et rend chaque groupe dans un encadre visuel titre. Le but
     est d'organiser les fenetres de configuration en blocs coherents
     plutot qu'une longue liste a plat, pour limiter le defilement.
     Les champs sans "group" sont rassembles dans une premiere section
     "generale" sans titre (comportement naturel des reglages de base).
     L'ordre des sections suit celui de leur premiere apparition dans le
     manifest, donc l'auteur du manifest controle l'agencement.
     Groups fields by logical section (manifest "group" property) and
     renders each group in a titled visual box. The goal is to organize
     config windows into coherent blocks rather than one long flat list,
     to limit scrolling. Fields without "group" are gathered into a first
     untitled "general" section (natural behavior for basic settings).
     Section order follows first appearance in the manifest, so the
     manifest author controls the layout. */
  /* Calcule et applique la meilleure disposition en colonnes des sections
     d'un formulaire, une fois celui-ci rendu et visible (les hauteurs
     reelles ne sont mesurables qu'a ce moment). Actif des lors que le
     reglage "multiColumnForms" est active (c'est le cas par defaut,
     independamment du mode tactile -- voir settings.multiColumnForms) ;
     sinon le formulaire reste en une colonne.

     Principe : on essaie 1, 2 puis 3 colonnes (dans la limite de ce que la
     largeur permet). Pour chaque nombre de colonnes, on range les sections
     dans l'ordre, chacune dans la colonne actuellement la moins haute
     (repartition "au plus court", type LPT) ; la hauteur du formulaire est
     alors celle de la colonne la plus haute. On retient le nombre de
     colonnes qui MINIMISE cette hauteur -- donc le defilement. A hauteur
     quasi egale, on prefere MOINS de colonnes (colonnes plus larges =
     champs plus lisibles, lignes plus longues), ce qui evite par exemple
     une 3e colonne vide quand 2 colonnes suffisent (cas RSS).

     Computes and applies the best column layout for a form's sections,
     once rendered and visible (real heights are only measurable then).
     Active whenever the "multiColumnForms" setting is on (the default,
     independently of touch mode -- see settings.multiColumnForms);
     otherwise the form stays single-column.
     Approach: try 1, 2 then 3 columns (within what width allows). For
     each count, place sections in order, each into the currently shortest
     column (shortest-first, LPT-like); the form height is then the
     tallest column's. Keep the count that MINIMIZES that height -- thus
     scrolling. At near-equal height, prefer FEWER columns (wider columns =
     more readable fields, longer lines), which avoids e.g. an empty 3rd
     column when 2 suffice (RSS case). */
  function layoutFormColumns(form, opts) {
    if (!form) return;
    const modalCardReset = form.closest(".modal-card");
    // Par defaut : pas d'info de colonnes (largeur par defaut du modal).
    // On ne la (re)pose qu'apres un calcul multi-colonnes reussi. Cela
    // evite de garder une largeur large sur un widget simple ouvert
    // ensuite. Default: no column info (modal's default width). We only
    // (re)set it after a successful multi-column layout. This avoids
    // keeping a wide width on a simple widget opened afterwards.
    if (modalCardReset) delete modalCardReset.dataset.cols;
    if (!settings.multiColumnForms) return;

    // Si le formulaire a deja ete dispose en colonnes lors d'une ouverture
    // precedente (cas du modal de reglages, dont le HTML est statique et
    // reutilise), on "aplatit" d'abord : on remet toutes les sections et
    // elements pleine largeur comme enfants directs du formulaire, dans
    // l'ordre, avant de recalculer. Sans cela, la 2e ouverture verrait des
    // .form-col au lieu des sections.
    // If the form was already laid out in columns on a previous open (the
    // settings modal case, whose HTML is static and reused), first
    // "flatten": move all sections and full-width elements back as direct
    // children of the form, in order, before recomputing. Otherwise the
    // 2nd open would see .form-col instead of the sections.
    const existingRow = form.querySelector(":scope > .form-cols-row");
    if (existingRow) {
      const restored = [];
      form.querySelectorAll(".form-col > *").forEach((el) => restored.push(el));
      const trailing = Array.from(form.children).filter((el) => el !== existingRow);
      form.innerHTML = "";
      restored.forEach((el) => form.appendChild(el));
      trailing.forEach((el) => form.appendChild(el));
    }

    // Recuperer les sections (blocs a repartir) et les elements pleine
    // largeur (actions, about) qui restent en dehors des colonnes.
    // Collect sections (blocks to distribute) and full-width elements
    // (actions, about) that stay outside the columns.
    const all = Array.from(form.children);
    const sections = all.filter((el) =>
      el.classList.contains("form-section") || el.classList.contains("form-section-plain"));
    const fullWidth = all.filter((el) =>
      el.classList.contains("form-actions") || el.classList.contains("about"));
    if (sections.length < 2) return; // rien a optimiser

    const gap = 24;
    const minCol = 300;
    const maxAvailWidth = Math.min(window.innerWidth * 0.96, 1700) - 48; // -padding
    const maxByWidth = Math.max(1, Math.floor((maxAvailWidth + gap) / (minCol + gap)));
    const maxCols = Math.min(3, maxByWidth, sections.length);

    // Elargir le modal a sa largeur MAX potentielle AVANT de mesurer les
    // hauteurs : la largeur d'une section influe sur sa hauteur (les champs
    // se reorganisent). En mesurant deja a la largeur cible, la
    // repartition calculee reste valable une fois le modal elargi. On
    // ajustera ensuite la largeur au nombre de colonnes reellement retenu.
    // Widen the modal to its MAX potential width BEFORE measuring heights:
    // a section's width affects its height (fields reflow). By measuring at
    // the target width already, the computed layout stays valid once the
    // modal is widened. We then adjust the width to the actually chosen
    // column count.
    const modalCard = form.closest(".modal-card");
    if (modalCard) modalCard.dataset.cols = String(maxCols);

    // Mesurer la hauteur de chaque section (marge verticale incluse).
    // Measure each section's height (vertical margin included).
    const heights = sections.map((el) => {
      const r = el.getBoundingClientRect();
      return r.height + 16; // + gap vertical entre sections / + vertical gap between sections
    });

    // Pour un nombre de colonnes donne, repartir et renvoyer la hauteur
    // max resultante + l'affectation.
    //
    // Important : on traite les sections par hauteur DECROISSANTE (indices
    // tries dans "order" ci-dessous), pas dans leur ordre d'apparition --
    // c'est l'algorithme classique "LPT" (Longest Processing Time first) de
    // repartition en colonnes. Sans ce tri, un gros bloc arrivant tard
    // (ex. "Ecran de veille", place apres "Ecran tactile" dans le
    // formulaire) ne pouvait rejoindre que les colonnes deja partiellement
    // remplies par les blocs precedents, forcant parfois un petit bloc
    // (ex. "Ecran tactile") a se retrouver seul dans sa propre colonne
    // alors qu'il aurait largement sa place a cote du gros bloc. Traiter
    // les gros blocs en premier laisse ensuite les petits se glisser la ou
    // il reste le plus de place, quel que soit leur ordre d'origine.
    //
    // For a given column count, distribute and return the resulting max
    // height + the assignment.
    //
    // Important: sections are processed by DECREASING height (indices
    // sorted in "order" below), not in their appearance order -- this is
    // the classic "LPT" (Longest Processing Time first) column-packing
    // algorithm. Without this sort, a large block arriving late (e.g.
    // "Screen saver", placed after "Touchscreen" in the form) could only
    // join columns already partially filled by earlier blocks, sometimes
    // forcing a small block (e.g. "Touchscreen") to end up alone in its
    // own column when it would easily fit next to the large block.
    // Processing large blocks first leaves the small ones free to slot in
    // wherever there's the most room left, regardless of their original
    // order.
    const order = heights.map((_, i) => i).sort((a, b) => heights[b] - heights[a]);

    function trial(nCols) {
      const colH = new Array(nCols).fill(0);
      const assign = new Array(nCols).fill(null).map(() => []);
      for (const i of order) {
        let min = 0;
        for (let c = 1; c < nCols; c++) if (colH[c] < colH[min]) min = c;
        assign[min].push(i);
        colH[min] += heights[i];
      }
      // Chaque colonne retrouve l'ordre d'origine des sections (l'ordre
      // d'AFFECTATION ci-dessus sert seulement a bien repartir, pas a
      // l'affichage final).
      // Each column gets sections back in their original order (the
      // ASSIGNMENT order above is only for good packing, not for final
      // display).
      assign.forEach((col) => col.sort((a, b) => a - b));
      return { height: Math.max(...colH), assign };
    }

    /* Deux politiques, selon l'appelant.

       Par defaut (fenetre de reglages d'une TUILE) : preferer MOINS de
       colonnes tant que la hauteur n'est pas nettement meilleure (marge
       de 8 %). Des colonnes plus larges restent plus lisibles, et cela
       evite une 3e colonne quasi vide sur un widget simple.

       Avec `preferMax` (fenetre de reglages GENERAUX, voir
       openSettings) : preferer AU CONTRAIRE le maximum de colonnes des
       que la hauteur ne s'en trouve pas degradee. Cette fenetre a six
       sections d'un coup, toutes consultees en survol plutot que lues en
       continu ; l'etaler sur trois colonnes supprime pratiquement tout
       defilement. Le facteur 1.0001 (au lieu de 0.92) fait gagner le
       plus grand n a hauteur egale, sans jamais retenir un decoupage qui
       rendrait le formulaire PLUS haut.

       Two policies, depending on the caller.

       By default (a TILE's settings window): prefer FEWER columns unless
       the height is clearly better (8% margin). Wider columns stay more
       readable, and this avoids a nearly empty 3rd column on a simple
       widget.

       With `preferMax` (GENERAL settings window, see openSettings):
       prefer INSTEAD the maximum number of columns as soon as the height
       is not made worse by it. That window has six sections at once, all
       scanned rather than read through; spreading it over three columns
       removes practically all scrolling. The 1.0001 factor (instead of
       0.92) lets the largest n win at equal height, without ever picking
       a split that would make the form TALLER. */
    const margin = (opts && opts.preferMax) ? 1.0001 : 0.92;
    let best = null;
    for (let n = 1; n <= maxCols; n++) {
      const t = trial(n);
      if (!best || t.height < best.height * margin) best = { n, ...t };
    }
    if (!best) return;

    // Construire les colonnes et y deplacer les sections selon best.assign.
    // Build the columns and move the sections into them per best.assign.
    const cols = [];
    for (let c = 0; c < best.n; c++) {
      const col = document.createElement("div");
      col.className = "form-col";
      best.assign[c].forEach((idx) => col.appendChild(sections[idx]));
      cols.push(col);
    }
    // Reconstruire le formulaire : d'abord une rangee de colonnes, puis
    // les elements pleine largeur (actions, about) en dessous.
    // Rebuild the form: first a row of columns, then the full-width
    // elements (actions, about) below.
    const row = document.createElement("div");
    row.className = "form-cols-row";
    cols.forEach((c) => row.appendChild(c));
    form.innerHTML = "";
    form.appendChild(row);
    fullWidth.forEach((el) => form.appendChild(el));

    // Ajuster la largeur du modal au nombre de colonnes FINALEMENT retenu
    // (best.n peut etre < maxCols, ex. RSS ou 2 colonnes suffisent alors
    // que 3 tenaient en largeur). C'est ce qui evite une fenetre trop
    // large avec une colonne vide.
    // Adjust the modal width to the FINALLY chosen column count (best.n
    // may be < maxCols, e.g. RSS where 2 columns suffice while 3 fit in
    // width). This avoids an over-wide window with an empty column.
    if (modalCard) modalCard.dataset.cols = String(best.n);
  }

  function fieldsBySection(fields, settings) {
    const sections = [];
    const byName = new Map();
    for (const f of fields) {
      const name = f.group ? i18n.fromManifest(f.group) : "";
      let sec = byName.get(name);
      if (!sec) { sec = { name, fields: [] }; byName.set(name, sec); sections.push(sec); }
      sec.fields.push(f);
    }
    /* Valeurs effectives : reglages enregistres, completes par les
       valeurs par defaut du manifeste (y compris celles des champs
       caches, qui servent a reprendre d'anciens reglages -- voir le
       champ "feedlist").
       Effective values: saved settings, completed by the manifest's
       defaults (including hidden fields', which serve to carry over
       older settings -- see the "feedlist" field). */
    const eff = {};
    for (const f of fields) eff[f.key] = f.default;
    Object.assign(eff, settings);
    return sections.map((sec) => {
      const inner = sec.fields
        .filter((f) => !f.hidden)
        .map((f) => fieldMarkup(f, settings[f.key] !== undefined ? settings[f.key] : f.default, eff))
        .join("");
      // Une section titree est un encadre ; la section generale (sans
      // titre) reste sans cadre pour ne pas alourdir les widgets simples.
      // A titled section is a boxed group; the untitled general section
      // stays frameless so simple widgets aren't made heavier.
      if (!sec.name) return `<div class="form-section form-section-plain">${inner}</div>`;
      return `<fieldset class="form-section"><legend>${sec.name}</legend>${inner}</fieldset>`;
    }).join("");
  }

  const TAGCOLOR_PALETTE = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6", "#ec4899", "#6b7280"];

  /* Teintes automatiques des flux (les trois premieres sont celles de
     l'ancienne tuile). Automatic feed hues (the first three are the old
     tile's). */
  const FEED_AUTO_COLORS = ["#3b82f6", "#f97316", "#22c55e", "#8b5cf6", "#ec4899", "#14b8a6", "#eab308", "#ef4444", "#06b6d4", "#84cc16", "#f43f5e", "#6366f1"];

  function feedRowHtml(x, i) {
    x = x || {};
    const color = /^#[0-9a-f]{6}$/i.test(String(x.color || "")) ? String(x.color).toLowerCase() : "";
    const n = Number.isInteger(x.n) && x.n >= 0 ? x.n : i;
    const dot = color || FEED_AUTO_COLORS[n % FEED_AUTO_COLORS.length];
    const t = (k) => escapeHtmlAttr(i18n.t(k));
    return `<div class="feed-row" data-n="${n}" data-color="${color}">
      <div class="feed-main">
        <input type="checkbox" class="feed-on" ${x.on === false ? "" : "checked"} title="${t("feedlist.on")}" aria-label="${t("feedlist.on")}">
        <span class="feed-dot" style="background:${dot}"></span>
        <input type="text" class="feed-label" maxlength="40" value="${escapeHtmlAttr(x.label || "")}" placeholder="${t("feedlist.name")}" autocomplete="off" spellcheck="false">
        <input type="text" class="feed-url" value="${escapeHtmlAttr(x.url || "")}" placeholder="https://\u2026/rss.xml" autocomplete="off" spellcheck="false" inputmode="url">
        <button type="button" class="feed-btn feed-more" aria-expanded="false" title="${t("feedlist.more")}">\u22EF</button>
        <button type="button" class="feed-btn feed-up" title="${t("feedlist.up")}">\u25B2</button>
        <button type="button" class="feed-btn feed-down" title="${t("feedlist.down")}">\u25BC</button>
        <button type="button" class="feed-btn feed-del" title="${t("feedlist.del")}">\u2715</button>
      </div>
      <div class="feed-adv" hidden>
        <label><span>${escapeHtml(i18n.t("feedlist.group"))}</span><input type="text" class="feed-group" maxlength="30" value="${escapeHtmlAttr(x.group || "")}" autocomplete="off"></label>
        <label><span>${escapeHtml(i18n.t("feedlist.keep"))}</span><input type="text" class="feed-keep" maxlength="120" value="${escapeHtmlAttr(x.keep || "")}" autocomplete="off"></label>
        <label><span>${escapeHtml(i18n.t("feedlist.hide"))}</span><input type="text" class="feed-hide" maxlength="120" value="${escapeHtmlAttr(x.hide || "")}" autocomplete="off"></label>
        <label class="feed-ua-row"><input type="checkbox" class="feed-ua" ${x.ua ? "checked" : ""}><span>${escapeHtml(i18n.t("feedlist.ua"))}</span><small class="field-hint">${escapeHtml(i18n.t("feedlist.uaHint"))}</small></label>
        <div class="feed-colors" role="group" aria-label="${t("feedlist.color")}">
          <span>${escapeHtml(i18n.t("feedlist.color"))}</span>
          <button type="button" class="feed-color-auto${color ? "" : " active"}">${escapeHtml(i18n.t("tagcolor.auto"))}</button>
          ${TAGCOLOR_PALETTE.map((c) => `<button type="button" class="feed-color-sw${c === color ? " active" : ""}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}
          <input type="color" class="feed-color-custom" value="${color || dot}" title="${t("tagcolor.custom")}" aria-label="${t("tagcolor.custom")}">
        </div>
      </div>
    </div>`;
  }

  function fieldMarkup(f, value, allValues) {
    const label = i18n.fromManifest(f.label);
    const v = value == null ? "" : value;
    const hint = f.hint ? `<small class="field-hint">${i18n.fromManifest(f.hint)}</small>` : "";
    switch (f.type) {
      case "select": {
        // Options avec regroupement facultatif (propriete "group" par
        // option, ex. les fuseaux horaires groupes par continent) :
        // rendu en <optgroup>, dans l'ordre de premiere apparition des
        // groupes. Une option sans "group" reste au niveau racine --
        // comportement inchange pour tous les champs select existants,
        // aucun d'eux n'utilisant cette propriete.
        // Options with optional grouping (a per-option "group" property,
        // e.g. time zones grouped by continent): rendered as
        // <optgroup>, in the groups' first-seen order. An option with no
        // "group" stays at the root level -- unchanged behavior for
        // every existing select field, none of which use this property.
        const opts = f.options || [];
        const optionHtml = (o) => `<option value="${o.value}" ${String(o.value) === String(v) ? "selected" : ""}>${i18n.fromManifest(o.label)}</option>`;
        let body = "";
        const groupOrder = [];
        const byGroup = new Map();
        for (const o of opts) {
          if (!o.group) { body += optionHtml(o); continue; }
          const gLabel = i18n.fromManifest(o.group);
          if (!byGroup.has(gLabel)) { byGroup.set(gLabel, []); groupOrder.push(gLabel); }
          byGroup.get(gLabel).push(o);
        }
        body += groupOrder.map((g) => `<optgroup label="${escapeHtmlAttr(g)}">${byGroup.get(g).map(optionHtml).join("")}</optgroup>`).join("");
        return `<label class="field"><span>${label}</span><select data-key="${f.key}">${body}</select>${hint}</label>`;
      }
      /* Type "remoteselect" : un menu deroulant dont les options ne sont
         PAS dans le manifeste mais chargees depuis le serveur.

         POURQUOI IL A FALLU UN TYPE DE PLUS. La liste des circuits vit
         dans une base distante, justement pour qu'un circuit ajoute
         n'exige pas une version de PiBoard. La figer dans le manifeste
         annulerait tout l'interet : on publierait une version pour
         ajouter une ligne a un menu. Le champ va donc chercher ses
         options a l'ouverture des reglages, et affiche la liste reelle
         du moment -- y compris les circuits arrives depuis la derniere
         mise a jour.

         La valeur ENREGISTREE est conservee meme si la liste n'a pas pu
         etre chargee : le menu affiche alors la seule valeur connue
         plutot que de retomber sur « automatique » en silence. Perdre
         un reglage parce qu'une liste n'a pas repondu serait le pire
         des comportements.

         Type "remoteselect": a dropdown whose options are NOT in the
         manifest but loaded from the server. The circuit list lives in a
         remote base precisely so that adding a circuit does not require
         a PiBoard release; freezing it in the manifest would defeat the
         whole point. The STORED value is kept even when the list could
         not be loaded -- the menu then shows that one known value rather
         than silently falling back to "automatic". */
      /* Type "themeselect" (1.152.0) : la liste des themes de PiBoard --
         theme PiBoard, themes integres et themes crees dans l'editeur --,
         precedee d'une entree vide « suivre la page ». La liste est lue a
         l'ouverture des reglages : un theme cree entre-temps y figure.
         "themeselect": PiBoard's theme list, built-in and user-made,
         after an empty "follow the page" entry. */
      case "themeselect": {
        const first = `<option value="">${i18n.fromManifest(f.emptyLabel) || i18n.t("theme.inherit")}</option>`;
        const items = allThemes().map((t) => `<option value="${escapeHtmlAttr(t.id)}" ${t.id === String(v) ? "selected" : ""}>${escapeHtmlAttr(themeName(t))}${t.dark && t.light ? " ☀︎/☾" : ""}</option>`).join("");
        return `<label class="field"><span>${label}</span><select data-key="${f.key}">${first}${items}</select>${hint}</label>`;
      }
      case "remoteselect": {
        /* `extraOptions` : des entrees fixes du manifeste, posees APRES
           l'entree vide et AVANT la liste distante (tuile Circuits :
           « Suivre le calendrier de MotoGP »). Marquees data-fixed pour
           survivre au chargement de la liste.
           `extraOptions`: fixed manifest entries, placed AFTER the empty
           entry and BEFORE the remote list. Marked data-fixed so they
           survive the list loading. */
        const extras = (Array.isArray(f.extraOptions) ? f.extraOptions : [])
          .map((o) => `<option value="${escapeHtmlAttr(String(o.value))}" data-fixed="1">${i18n.fromManifest(o.label)}</option>`)
          .join("");
        const first = (f.emptyLabel
          ? `<option value="" data-fixed="1">${i18n.fromManifest(f.emptyLabel)}</option>`
          : "") + extras;
        return `<label class="field"><span>${label}</span>`
          + `<select data-key="${f.key}" data-remote-src="${escapeHtmlAttr(f.source || "")}"`
          + ` data-remote-path="${escapeHtmlAttr(f.path || "")}" data-remote-value="${escapeHtmlAttr(String(v == null ? "" : v))}">`
          + `${first}</select>${hint}</label>`;
      }
      /* Champ "fuseau horaire" : construit sa liste d'options a la volee
         via Intl.supportedValuesOf("timeZone") -- la meme API que celle
         qui alimente deja l'affichage reel du fuseau (voir nowInZone()
         dans le widget Horloge), plutot qu'une liste figee de ~420
         entrees x4 champs embarquee dans chaque manifeste (essaye
         d'abord, ecarte : 437 Ko rien que pour ce widget). Regroupee par
         continent (optgroup, voir le cas "select" juste au-dessus).
         Repli sur une petite liste si l'API est indisponible (tres
         ancien navigateur) : mieux qu'un champ vide.
         "Time zone" field: builds its option list on the fly via
         Intl.supportedValuesOf("timeZone") -- the same API that already
         powers the actual zone display (see nowInZone() in the Clock
         widget), rather than a fixed list of ~420 entries x4 fields
         embedded in every manifest (tried first, dropped: 437 KB for
         this widget alone). Grouped by continent (optgroup, see the
         "select" case just above). Falls back to a short list if the
         API is unavailable (very old browser): better than an empty
         field. */
      case "timezone": {
        const FALLBACK_ZONES = ["UTC", "Europe/Paris", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Tokyo", "Asia/Shanghai", "Australia/Sydney"];
        let zones;
        try { zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : FALLBACK_ZONES; }
        catch (e) { zones = FALLBACK_ZONES; }
        const CONTINENT_LABELS = {
          Africa: { en: "Africa", fr: "Afrique" }, America: { en: "America", fr: "Amérique" },
          Antarctica: { en: "Antarctica", fr: "Antarctique" }, Arctic: { en: "Arctic", fr: "Arctique" },
          Asia: { en: "Asia", fr: "Asie" }, Atlantic: { en: "Atlantic", fr: "Atlantique" },
          Australia: { en: "Australia", fr: "Australie" }, Europe: { en: "Europe", fr: "Europe" },
          Indian: { en: "Indian Ocean", fr: "Océan Indien" }, Pacific: { en: "Pacific", fr: "Pacifique" },
          Etc: { en: "Other", fr: "Autre" }
        };
        const emptyLabel = f.emptyLabel || { en: "— System's own —", fr: "— Fuseau du système —" };
        /* Fuseaux dont PiBoard rattrape lui-meme le decalage parce que
           la base embarquee dans Chromium/Electron est en retard (voir
           public/tzfix.js). On les marque ICI, au moment du choix :
           l'utilisateur qui selectionne « Casablanca » voit tout de
           suite que l'heure affichee ne sera pas celle de la base, et
           n'ira pas chercher un bug ailleurs. La marque disparait
           d'elle-meme quand Electron rattrape son retard, puisque
           correctedZones() ne rend que les fuseaux REELLEMENT corriges.
           Zones whose offset PiBoard fixes itself because the database
           embedded in Chromium/Electron lags (see public/tzfix.js).
           Flagged HERE, at choosing time; the flag disappears by itself
           once Electron catches up. */
        const fixed = new Set(window.PiBoardTzFix ? window.PiBoardTzFix.correctedZones() : []);
        const fixedMark = i18n.t("tzfix.pickerMark");
        let body = `<option value="" ${v ? "" : "selected"}>${i18n.fromManifest(emptyLabel)}</option>`;
        const byGroup = new Map();
        const order = [];
        for (const z of zones) {
          const slash = z.indexOf("/");
          const continent = slash === -1 ? "Etc" : z.slice(0, slash);
          const city = (slash === -1 ? z : z.slice(slash + 1)).replace(/_/g, " ");
          const gLabel = i18n.fromManifest(CONTINENT_LABELS[continent] || { en: continent, fr: continent });
          if (!byGroup.has(gLabel)) { byGroup.set(gLabel, []); order.push(gLabel); }
          byGroup.get(gLabel).push({ value: z, city });
        }
        order.sort((a, b) => a.localeCompare(b));
        body += order.map((g) => {
          const items = [...byGroup.get(g)].sort((a, b) => a.city.localeCompare(b.city));
          const optsHtml = items.map((it) => {
            const city = it.city + (fixed.has(it.value) ? " " + fixedMark : "");
            return `<option value="${it.value}" ${String(it.value) === String(v) ? "selected" : ""}>${escapeHtmlAttr(city)}</option>`;
          }).join("");
          return `<optgroup label="${escapeHtmlAttr(g)}">${optsHtml}</optgroup>`;
        }).join("");
        return `<label class="field"><span>${label}</span><select data-key="${f.key}">${body}</select>${hint}</label>`;
      }
      /* Type "rows" : editeur de lignes repetables (nom + place +
         instrument), utilise par la tuile Bourse. Generique : les
         colonnes sont decrites dans le manifeste.

         ASTUCE QUI EVITE DE TOUCHER A LA COLLECTE : le tableau ecrit son
         contenu en JSON dans un <input type="hidden" data-key="...">.
         collectTileFormValues(), qui parcourt simplement [data-key],
         continue donc de fonctionner sans UNE SEULE modification, et le
         type reste reutilisable par d'autres widgets plus tard.

         Type "rows": repeatable row editor (name + exchange +
         instrument), used by the Stocks tile. Generic: the columns are
         described in the manifest.

         THE TRICK THAT AVOIDS TOUCHING COLLECTION: the table writes its
         contents as JSON into a <input type="hidden" data-key="...">.
         collectTileFormValues(), which simply walks [data-key], therefore
         keeps working with NOT A SINGLE change, and the type stays
         reusable by other widgets later. */
      case "rows": {
        let initial = [];
        try { initial = typeof v === "string" ? JSON.parse(v || "[]") : (Array.isArray(v) ? v : []); }
        catch (e) { initial = []; }
        let def = [];
        try { def = typeof f.default === "string" ? JSON.parse(f.default || "[]") : (Array.isArray(f.default) ? f.default : []); }
        catch (e) { def = []; }
        /* Les donnees passent par une Map cote JS, PAS par des attributs
           HTML. Meme avec un echappement correct, faire transiter du JSON
           par un attribut est fragile pour rien : ici la structure reste
           un objet JavaScript de bout en bout, sans aucun aller-retour
           par du texte a echapper puis a reparser.
           The data goes through a JS-side Map, NOT through HTML
           attributes. Even with correct escaping, routing JSON through an
           attribute is needlessly fragile: here the structure stays a
           JavaScript object end to end, with no round trip through text
           that must be escaped and then re-parsed. */
        rowsFieldData.set(f.key, { initial, def });
        return `<div class="field field-rows" data-rows-field="${f.key}" data-rows-src="${escapeHtmlAttr(f.source || "")}">
          <span>${label}</span>
          <div class="rows-body"></div>
          <div class="rows-dup" hidden>${escapeHtmlAttr(i18n.t("rows.duplicate"))}</div>
          <div class="rows-actions">
            <button type="button" class="rows-add">+ ${escapeHtmlAttr(i18n.t("rows.add"))}</button>
            <!-- Sans ce bouton, les valeurs par defaut du manifeste ne
                 s'appliquent QUE tant que le reglage n'a jamais ete
                 enregistre : une fois la liste videe, il n'existait
                 aucun moyen de la retrouver.
                 Without this button, the manifest's defaults apply ONLY
                 while the setting has never been saved: once the list
                 was emptied there was no way at all to get it back. -->
            <button type="button" class="rows-reset">${escapeHtmlAttr(i18n.t("rows.reset"))}</button>
          </div>
          <input type="hidden" data-key="${f.key}">
          ${hint}
        </div>`;
      }
      /* Type "multipick" : choix MULTIPLE dans un catalogue range par
         familles, avec recherche, plus la possibilite d'ajouter une
         entree absente du catalogue.

         POURQUOI IL A FALLU UN NOUVEAU TYPE. La tuile Statut de service
         se reglait par un textarea « Nom = adresse », une ligne par
         service. C'est parfait pour trois services qu'on connait par
         coeur, et intenable des qu'on en propose soixante : il faut
         alors connaitre l'adresse exacte de la page de statut de chaque
         fournisseur, la taper sans faute, et savoir laquelle existe. Un
         catalogue coche repond aux trois a la fois.

         MEME ASTUCE QUE LE TYPE "rows", ET POUR LA MEME RAISON : la
         liste choisie est ecrite en JSON dans un
         <input type="hidden" data-key="...">. collectTileFormValues(),
         qui parcourt simplement [data-key], continue donc de
         fonctionner sans UNE SEULE modification, et le type reste
         reutilisable par d'autres tuiles (IPTV, RSS, Programme TV ont
         le meme probleme).

         Type "multipick": MULTIPLE choice from a catalogue arranged by
         families, with search, plus the option of adding an entry the
         catalogue does not hold. WHY A NEW TYPE WAS NEEDED: a textarea
         is perfect for three services known by heart and untenable once
         sixty are offered -- one must then know each provider's exact
         status-page address, type it without error, and know which
         exists. A ticked catalogue answers all three at once. SAME TRICK
         AS "rows", for the same reason: the chosen list is written as
         JSON into a hidden input, so collectTileFormValues() keeps
         working unchanged and the type stays reusable. */
      case "multipick": {
        let initial = [];
        try { initial = typeof v === "string" ? JSON.parse(v || "[]") : (Array.isArray(v) ? v : []); }
        catch (e) { initial = []; }
        let def = [];
        try { def = typeof f.default === "string" ? JSON.parse(f.default || "[]") : (Array.isArray(f.default) ? f.default : []); }
        catch (e) { def = []; }
        multipickData.set(f.key, { initial, def, max: Number(f.max) || 25, alerts: !!f.alerts });
        return `<div class="field field-wide field-multipick" data-multipick-field="${f.key}" data-multipick-src="${escapeHtmlAttr(f.source || "")}">
          <span>${label}</span>
          <div class="mp-bar">
            <input type="search" class="mp-search" placeholder="${escapeHtmlAttr(i18n.t("mp.searchPlaceholder"))}" autocomplete="off" spellcheck="false">
            <span class="mp-count"></span>
          </div>
          <div class="mp-fams"></div>
          <div class="mp-add">
            <button type="button" class="btn small mp-add-toggle">+ ${escapeHtmlAttr(i18n.t("mp.addOther"))}</button>
            <div class="mp-add-form" hidden>
              <input type="text" class="mp-add-name" placeholder="${escapeHtmlAttr(i18n.t("mp.addName"))}" autocomplete="off">
              <input type="text" class="mp-add-url" placeholder="${escapeHtmlAttr(i18n.t("mp.addUrl"))}" autocomplete="off" spellcheck="false">
              <button type="button" class="btn small mp-add-test">${escapeHtmlAttr(i18n.t("mp.addTest"))}</button>
              <div class="mp-add-msg" hidden></div>
            </div>
          </div>
          <input type="hidden" data-key="${f.key}">
          ${hint}
        </div>`;
      }
      case "checkbox":
        return `<label class="field checkbox"><input type="checkbox" data-key="${f.key}" ${v ? "checked" : ""}><span>${label}</span></label>${hint}`;
      case "number":
        return `<label class="field"><span>${label}</span><input type="number" data-key="${f.key}" value="${v}" ${f.min != null ? `min="${f.min}"` : ""} ${f.max != null ? `max="${f.max}"` : ""} ${f.step != null ? `step="${f.step}"` : ""}>${hint}</label>`;
      case "textarea": {
        /* Bouton optionnel "parcourir" : disponible pour tout champ
           textarea declarant "browseChannels" dans le manifest (voir
           server/index.js: GET /api/tele-channels pour le premier
           usage, widget Programme TV). Generique par construction --
           un futur widget pourrait reutiliser le meme mecanisme avec
           son propre point d'entree -- mais le gestionnaire de clic
           (voir plus bas, ".field-browse-btn") lit pour l'instant des
           noms de champs specifiques au Programme TV pour construire
           la requete ; a generaliser le jour ou un second widget en a
           besoin.
           Optional "browse" button: available for any textarea field
           declaring "browseChannels" in the manifest (see
           server/index.js: GET /api/tele-channels for the first use,
           TV guide widget). Generic by construction -- a future widget
           could reuse the same mechanism with its own endpoint -- but
           the click handler (see below, ".field-browse-btn") currently
           reads TV-guide-specific field names to build the request; to
           be generalized once a second widget needs it. */
        const browse = f.browseChannels;
        const browseUi = browse
          ? `<div class="field-browse">
               <button type="button" class="btn small field-browse-btn" data-endpoint="${browse.endpoint}">${i18n.fromManifest(browse.label)}</button>
               ${browse.hint ? `<small class="field-hint">${i18n.fromManifest(browse.hint)}</small>` : ""}
               <div class="field-browse-list" hidden></div>
             </div>`
          : "";
        return `<label class="field field-wide"><span>${label}</span><textarea data-key="${f.key}" autocomplete="off" spellcheck="false">${escapeHtml(v)}</textarea>${hint}</label>${browseUi}`;
      }
      case "datetime":
        return `<label class="field"><span>${label}</span><input type="datetime-local" data-key="${f.key}" value="${v}">${hint}</label>`;
      case "color":
        return `<label class="field"><span>${label}</span><input type="color" data-key="${f.key}" value="${v || "#000000"}">${hint}</label>`;
      case "time":
        return `<label class="field"><span>${label}</span><input type="time" data-key="${f.key}" value="${v}">${hint}</label>`;
      /* Champ "folder" : un chemin sur la machine qui fait tourner
         PiBoard, avec un bouton pour le choisir dans un explorateur de
         dossiers (et en creer un au besoin). Taper le chemin a la main
         reste possible -- c'est le meme champ texte.
         "folder" field: a path on the machine running PiBoard, with a
         button to pick it in a folder browser (and create one if
         needed). Typing the path by hand still works. */
      /* Champ "discover" : une liste construite en interrogeant le
         PiBoard plutot qu'ecrite dans le manifeste -- les appareils
         presents sur le reseau ne sont connus qu'au moment ou l'on
         ouvre les reglages. Le manifeste declare "source" (la route a
         interroger) et, facultativement, "fills" : les autres champs
         du formulaire que le choix doit remplir (adresse, numero de
         serie, modele...). Generique par construction : premier usage
         par la tuile Imprimante 3D, reutilisable pour tout materiel
         qui s'annonce sur le reseau.
         "discover" field: a list built by asking the PiBoard rather
         than written in the manifest -- devices on the network are
         only known when the settings are opened. The manifest declares
         "source" and, optionally, "fills": the sibling fields the
         choice must fill in. */
      case "discover": {
        const fills = JSON.stringify(f.fills || {}).replace(/"/g, "&quot;");
        return `<div class="field field-discover" data-discover-src="${escapeHtmlAttr(f.source || "")}" data-discover-fills="${fills}">
          <span>${label}</span>
          <div class="field-discover-wrap">
            <select data-key="${f.key}" data-discover-select>
              <option value="${escapeHtmlAttr(String(v))}" selected>${v ? escapeHtmlAttr(String(v)) : i18n.t("discover.none")}</option>
            </select>
            <button type="button" class="btn small field-discover-scan">${i18n.t("discover.scan")}</button>
          </div>
          <small class="field-hint field-discover-msg"></small>
          ${hint}
        </div>`;
      }
      case "folder":
        return `<label class="field"><span>${label}</span><div class="field-folder-wrap"><input type="text" data-key="${f.key}" value="${String(v).replace(/"/g, "&quot;")}" autocomplete="off" spellcheck="false"><button type="button" class="btn small field-folder-browse" data-for="${f.key}"${f.pick === "photoslib" ? ' data-pick="photoslib"' : ""}>${i18n.t("folder.browse")}</button></div>${hint}</label>`;
      /* Champ "photoselect" : une selection de photos de la phototheque
         Photos (albums, photos cochees, photos ecartees), rangee en JSON
         dans un champ cache. Le bouton ouvre la fenetre de selection.
         "photoselect" field: a selection of Photos-library pictures
         (albums, ticked photos, left-out photos), kept as JSON in a
         hidden input. The button opens the selection window. */
      case "photoselect":
        return `<div class="field field-wide field-photoselect" data-photoselect="${f.key}">
          <span>${label}</span>
          <div class="photoselect-row">
            <button type="button" class="btn small photoselect-open">${escapeHtml(i18n.t("photoselect.open"))}</button>
            <span class="photoselect-summary field-hint">${escapeHtml(photosSelectionSummary(String(v)))}</span>
          </div>
          <input type="hidden" data-key="${f.key}" value="${escapeHtmlAttr(String(v))}">
          ${hint}
        </div>`;
      /* Champ "feedlist" : liste editable de flux (adresse, nom, couleur,
         groupe, mots a garder / masquer), utilisee par la tuile Flux RSS
         pour depasser les trois emplacements fixes d'origine. La liste
         est rangee en JSON dans un champ cache, comme "rows" : la
         collecte du formulaire n'a pas a changer.
         REPRISE : tant que la liste n'a jamais ete enregistree, elle est
         construite a partir des anciens reglages (champs caches
         `legacy` du manifeste), si bien qu'une tuile existante retrouve
         ses flux sans rien perdre.
         "feedlist" field: an editable list of feeds (address, name,
         colour, group, words to keep / hide), used by the RSS tile to go
         beyond the original three fixed slots. The list is kept as JSON
         in a hidden input, like "rows": form collection does not change.
         CARRY-OVER: as long as the list was never saved, it is built
         from the old settings (the manifest's hidden `legacy` fields), so
         an existing tile finds its feeds again without losing anything. */
      case "feedlist": {
        let list = null;
        try {
          const parsed = JSON.parse(String(v || ""));
          if (Array.isArray(parsed)) list = parsed;
        } catch (e) { list = null; }
        if (!list) {
          list = [];
          (f.legacy || []).forEach((leg, i) => {
            const url = allValues && String(allValues[leg.url] || "").trim();
            if (!url) return;
            list.push({ url, label: String(allValues[leg.label] || ""), color: String(allValues[leg.color] || ""), on: true, n: i });
          });
        }
        const max = Number(f.max) || 12;
        return `<div class="field field-wide field-feedlist" data-feedlist="${f.key}" data-max="${max}">
          <span>${label}</span>
          <div class="feed-body">${list.slice(0, max).map((x, i) => feedRowHtml(x, i)).join("")}</div>
          <div class="feed-actions">
            <button type="button" class="btn small feed-add">+ ${escapeHtml(i18n.t("feedlist.add"))}</button>
            <span class="feed-count field-hint"></span>
          </div>
          <input type="hidden" data-key="${f.key}" value="${escapeHtmlAttr(JSON.stringify(list.slice(0, max)))}">
          ${hint}
        </div>`;
      }
      /* Champ "tagcolor" : une couleur d'etiquette a choisir dans une
         palette, ou « Auto » (valeur vide : le widget choisit lui-meme),
         ou une couleur libre. La valeur est rangee dans un champ cache.
         "tagcolor" field: a tag colour picked from a palette, or "Auto"
         (empty value: the widget picks by itself), or a free colour.
         The value is kept in a hidden input. */
      case "tagcolor": {
        const cur = /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : "";
        const inPalette = TAGCOLOR_PALETTE.includes(cur);
        return `<div class="field field-wide field-tagcolor" data-tagcolor="${f.key}">
          <span>${label}</span>
          <div class="tagcolor-row" role="group" aria-label="${escapeHtmlAttr(label)}">
            <button type="button" class="tagcolor-auto${cur ? "" : " active"}" aria-pressed="${!cur}">${escapeHtml(i18n.t("tagcolor.auto"))}</button>
            ${TAGCOLOR_PALETTE.map((c) => `<button type="button" class="tagcolor-swatch${c === cur ? " active" : ""}" data-c="${c}" style="background:${c}" aria-pressed="${c === cur}" aria-label="${c}"></button>`).join("")}
            <input type="color" class="tagcolor-custom${cur && !inPalette ? " active" : ""}" value="${cur || "#3b82f6"}" title="${escapeHtmlAttr(i18n.t("tagcolor.custom"))}" aria-label="${escapeHtmlAttr(i18n.t("tagcolor.custom"))}">
          </div>
          <input type="hidden" data-key="${f.key}" value="${cur}">
          ${hint}
        </div>`;
      }
      case "password":
        return `<label class="field"><span>${label}</span><div class="field-password-wrap"><input type="password" data-key="${f.key}" value="${String(v).replace(/"/g, "&quot;")}" autocomplete="off" spellcheck="false"><button type="button" class="btn small field-password-toggle" data-i18n="field.password.show">${i18n.t("field.password.show")}</button></div>${hint}</label>`;
      /* Champ "secret" : contrairement a "password" ci-dessus, la valeur
         n'est JAMAIS conservee dans les reglages de la tuile (donc jamais
         dans layout.json, ni dans une configuration exportable). Elle est
         envoyee au coffre chiffre du serveur (voir server/tileSecrets.js)
         et n'en redescend jamais : le champ reste donc vide a la
         reouverture, avec une mention indiquant qu'un secret est deja
         enregistre. A reserver aux vrais secrets (mot de passe de boite
         mail...) -- "password" suffit pour une cle d'API qu'on accepte de
         voir figurer dans les reglages.
         "secret" field: unlike "password" above, the value is NEVER kept
         in the tile's settings (so never in layout.json, nor in an
         exportable config). It is sent to the server's encrypted vault
         (see server/tileSecrets.js) and never comes back down: the field
         is therefore empty on reopening, with a note saying a secret is
         already stored. Reserved for genuine secrets (mailbox
         password...) -- "password" is enough for an API key one accepts
         seeing in the settings. */
      case "secret":
        return `<label class="field"><span>${label}</span><div class="field-password-wrap"><input type="password" data-secret-key="${f.key}" value="" autocomplete="off" spellcheck="false" placeholder="${i18n.t("field.secret.placeholder")}"><button type="button" class="btn small field-password-toggle" data-i18n="field.password.show">${i18n.t("field.password.show")}</button></div><small class="field-hint field-secret-status" data-secret-status="${f.key}"></small>${hint}</label>`;
      /* Champ "test" : un bouton qui interroge une route du serveur avec
         les valeurs ACTUELLES du formulaire (meme non enregistrees) et
         affiche la reponse sous le bouton. Il ne porte aucune valeur :
         pas de data-key, donc rien n'est collecte ni enregistre. Le
         manifeste declare "source" (la route, en POST), "sends" (les
         champs a transmettre) et "secrets" (les champs "secret" saisis,
         transmis tels quels -- un champ laisse vide laisse le serveur
         se servir de son coffre). Premier usage : « Tester la connexion »
         de la tuile Chaines TV.
         "test" field: a button that asks a server route with the form's
         CURRENT values (even unsaved) and shows the answer below it. It
         carries no value: no data-key, so nothing is collected or saved.
         The manifest declares "source" (the POST route), "sends" (the
         fields to transmit) and "secrets" (typed "secret" fields, sent
         as they are -- an empty one lets the server use its vault). */
      case "test":
        return `<div class="field field-test" data-test-key="${f.key}" data-test-src="${escapeHtmlAttr(f.source || "")}" data-test-sends="${escapeHtmlAttr((f.sends || []).join(","))}" data-test-secrets="${escapeHtmlAttr((f.secrets || []).join(","))}">
          <button type="button" class="btn small field-test-run">${label}</button>
          <small class="field-hint field-test-msg" role="status" aria-live="polite"></small>
          ${hint}
        </div>`;
      /* Champ adresse avec suggestions cliquables (voir les gestionnaires
         delegues plus bas, ".field-address-input"/".field-address-suggest") :
         recherche Nominatim debouncee des la saisie, resultats affiches
         en liste -- cliquer une suggestion remplit le champ avec
         l'adresse complete telle que comprise. Meme principe que la
         recherche de ville des reglages generaux (voir initCitySearch()),
         plus fiable qu'une simple confirmation textuelle : plus besoin de
         taper une adresse parfaitement formee, ni de deviner si ce qui a
         ete compris correspond a ce qui etait vise.
         Address field with clickable suggestions (see the delegated
         handlers further below, ".field-address-input"/
         ".field-address-suggest"): debounced Nominatim search as you
         type, results shown as a list -- clicking a suggestion fills the
         field with the full address as understood. Same idea as the
         general settings' city search (see initCitySearch()), more
         reliable than a plain text confirmation: no need to type a
         perfectly-formed address, or guess whether what got understood
         matches what was meant. */
      case "address":
        return `<label class="field field-address-wrap"><span>${label}</span><input type="text" data-key="${f.key}" class="field-address-input" value="${String(v).replace(/"/g, "&quot;")}" autocomplete="off" spellcheck="false"><div class="field-address-suggest" hidden></div>${hint}</label>`;
      default:
        // autocomplete="off" : evite que Chromium propose une suggestion
        // au-dessus du champ, ce qui sur ecran tactile intercepte le
        // premier tap suivant (ex. sur le bouton Enregistrer) sans
        // qu'il atteigne sa cible.
        // autocomplete="off": prevents Chromium from popping up a
        // suggestion above the field, which on a touchscreen intercepts
        // the next tap (e.g. on the Save button) before it reaches its
        // target.
        return `<label class="field"><span>${label}</span><input type="text" data-key="${f.key}" value="${String(v).replace(/"/g, "&quot;")}" autocomplete="off" spellcheck="false">${hint}</label>`;
    }
  }

  /* Remet la tuile a ses reglages d'origine : ceux du manifeste, plus
     les reglages universels (titre, couleur, echelle du texte,
     transparence, planification) revenus a leur etat neutre.

     Ce qui est deliberement CONSERVE : rien d'autre. Une tuile Image
     garde son fichier -- le fichier televerse n'est pas un reglage, et le
     perdre obligerait a le rechercher ; une tuile dont les reglages
     partent en vrille doit pouvoir revenir a un etat sain sans qu'on
     ait a tout reconstruire, ce qui est justement l'usage vise apres
     s'etre perdu dans un recadrage.

     La confirmation n'est pas facultative : l'action efface un travail
     de reglage qui peut etre long, et rien ne permettrait de le
     retrouver.

     Puts the tile back to its original settings: the manifest's, plus
     the universal settings (title, colour, text scale, transparency,
     scheduling) returned to their neutral state.

     What is deliberately KEPT: nothing else. An Image tile keeps its
     file -- an uploaded file is not a setting, and losing it would mean
     hunting for it again; a tile whose settings have gone haywire must
     be able to return to a sane state without everything being rebuilt,
     which is precisely the use after getting lost in a crop.

     The confirmation is not optional: the action wipes settings work
     that can be long, and nothing would bring it back. */
  function resetTileSettings() {
    const rec = tiles.get(tileModalTarget);
    if (!rec) return;
    if (!window.confirm(i18n.t("tile.reset.confirm"))) return;

    const defaults = {};
    for (const field of (rec.manifest && rec.manifest.settings) || []) {
      if (field && field.key !== undefined) defaults[field.key] = field.default;
    }
    // Le fichier d'une tuile Image n'est pas un reglage comme un autre :
    // c'est un fichier televerse, qu'on ne veut pas avoir a rechoisir.
    // An Image tile's file is not a setting like the others: it is an
    // uploaded file, which one does not want to have to pick again.
    const kept = rec.conf.settings || {};
    if (kept.image !== undefined) defaults.image = kept.image;

    rec.conf.settings = defaults;
    if (rec.instance && rec.instance.ctx) rec.instance.ctx.settings = Object.assign({}, defaults);
    applyTitleBar(rec);
    applyTileColor(rec);
    applyTextScale(rec);
    applyTileDepth(rec);
    if (rec.instance && typeof rec.instance.onSettingsChanged === "function") {
      try { rec.instance.onSettingsChanged(defaults); } catch (e) { console.warn("[piboard] reset", e); }
    }
    syncTileSchedule(rec);
    scheduleSave();
    // Le formulaire est reconstruit pour montrer les valeurs revenues :
    // le laisser tel quel afficherait les anciennes, et l'on croirait
    // que rien ne s'est passe.
    // The form is rebuilt to show the restored values: leaving it as is
    // would display the old ones, and one would think nothing happened.
    openTileSettings(tileModalTarget);
  }

  function openTileSettings(tileId) {
    const rec = tiles.get(tileId);
    if (!rec || !rec.manifest) return;
    tileModalTarget = tileId;
    renderTileMove(rec);
    const form = $("tileForm");
    const fields = rec.manifest.settings || [];
    $("tileModalTitle").textContent = i18n.fromManifest(rec.manifest.name);
    // Le bouton n'apparait que si ce widget a effectivement une fiche :
    // proposer une aide vide serait pire que ne rien proposer.
    // The button only appears if this widget actually has a page:
    // offering empty help would be worse than offering none.
    const helpBtn = $("tileHelpBtn");
    if (helpBtn) {
      const hasHelp = !!widgetHelpSection(rec.conf.widget);
      helpBtn.hidden = !hasHelp;
      helpBtn.onclick = hasHelp ? (e) => { e.stopPropagation(); openWidgetHelp(rec.conf.widget); } : null;
    }
    const s = rec.conf.settings || {};
    const showTitleNow = s._showTitle != null ? !!s._showTitle : !!rec.manifest.titleBar;
    const textScaleNow = String(s._textScale || "1");
    const textScaleField = rec.conf.widget === "traffic" ? "" : `
      <label class="field">
        <span>${i18n.t("tile.textScale")}</span>
        <select data-key="_textScale">
          ${[["0.5", "50 %"], ["0.65", "65 %"], ["0.8", "80 %"], ["1", "100 %"], ["1.15", "115 %"],
             ["1.3", "130 %"], ["1.5", "150 %"], ["1.75", "175 %"], ["2", "200 %"]]
            .map(([v, l]) => `<option value="${v}" ${textScaleNow === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <small class="field-hint">${i18n.t("tile.textScale.hint")}</small>
      </label>`;
    const depthNow = String(s._depth || "inherit");
    const glassNow = String(s._glass || "inherit");
    const depthOpts = [["inherit", i18n.t("tile.depth.inherit")], ["off", i18n.t("depth.off")], ["light", i18n.t("depth.light")],
      ["medium", i18n.t("depth.medium")], ["strong", i18n.t("depth.strong")]];
    const glassOpts = [["inherit", i18n.t("tile.depth.inherit")], ["on", i18n.t("tile.glass.on")], ["off", i18n.t("tile.glass.off")]];
    const depthFields = `
        <label class="field">
          <span>${i18n.t("tile.depth")}</span>
          <select data-key="_depth">
            ${depthOpts.map(([v, l]) => `<option value="${v}" ${depthNow === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
          <small class="field-hint">${i18n.t("tile.depth.hint")}</small>
        </label>
        <label class="field">
          <span>${i18n.t("tile.glass")}</span>
          <select data-key="_glass">
            ${glassOpts.map(([v, l]) => `<option value="${v}" ${glassNow === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </label>`;
    const universal = `
      <fieldset class="form-section">
        <legend>${i18n.t("tile.appearance")}</legend>
        <label class="field checkbox">
          <input type="checkbox" data-key="_showTitle" ${showTitleNow ? "checked" : ""}>
          <span>${i18n.t("tile.showTitle")}</span>
        </label>
        <label class="field">
          <span>${i18n.t("tile.customTitle")}</span>
          <input type="text" data-key="_title" value="${String(s._title || "").replace(/"/g, "&quot;")}"
                 placeholder="${i18n.fromManifest(rec.manifest.name)}">
        </label>
        ${textScaleField}
        <label class="field checkbox">
          <input type="checkbox" data-key="_transparent" ${s._transparent ? "checked" : ""}>
          <span>${i18n.t("tile.transparent")}</span>
        </label>
        <small class="field-hint">${i18n.t("tile.transparent.hint")}</small>
        <label class="field checkbox">
          <input type="checkbox" data-key="_customColor" ${s._customColor ? "checked" : ""}>
          <span>${i18n.t("tile.customColor")}</span>
        </label>
        <label class="field">
          <span>${i18n.t("tile.color")}</span>
          <input type="color" data-key="_bgColor" value="${currentTileColorHex(rec)}">
        </label>
        ${depthFields}
      </fieldset>
      <fieldset class="form-section">
        <legend>${i18n.t("tile.schedule")}</legend>
        <label class="field checkbox">
          <input type="checkbox" data-key="_schedEnabled" ${s._schedEnabled ? "checked" : ""}>
          <span>${i18n.t("tile.schedule.enable")}</span>
        </label>
        <small class="field-hint">${i18n.t("tile.schedule.enable.hint")}</small>
        <div class="field">
          <span>${i18n.t("tile.schedule.days")}</span>
          <div class="sched-days">
            ${SCHED_DAY_ORDER.map((d) => `
              <label class="sched-day">
                <input type="checkbox" data-key="${SCHED_DAY_KEYS[d]}" ${s[SCHED_DAY_KEYS[d]] ? "checked" : ""}>
                <span>${schedDayLabels()[d]}</span>
              </label>`).join("")}
          </div>
          <small class="field-hint">${i18n.t("tile.schedule.days.hint")}</small>
        </div>
        <label class="field">
          <span>${i18n.t("tile.schedule.from")}</span>
          <input type="time" data-key="_schedFrom" value="${String(s._schedFrom || "")}">
        </label>
        <label class="field">
          <span>${i18n.t("tile.schedule.to")}</span>
          <input type="time" data-key="_schedTo" value="${String(s._schedTo || "")}">
          <small class="field-hint">${i18n.t("tile.schedule.time.hint")}</small>
        </label>
      </fieldset>`;
    form.innerHTML = fieldsBySection(fields, s) + universal;

    /* Une option de liste peut pre-remplir d'autres champs du formulaire
       via sa propriete "fills" du manifeste (ex. choisir un fournisseur
       de courriel renseigne le serveur IMAP et son port). Ne remplace
       que les champs concernes, et seulement au choix explicite d'une
       option -- jamais a l'ouverture, pour ne pas ecraser une
       configuration manuelle deja en place.
       A select option can pre-fill other form fields via its manifest
       "fills" property (e.g. picking a mail provider fills in the IMAP
       server and its port). Only replaces the fields concerned, and only
       on an explicit option choice -- never on opening, so an existing
       manual configuration is not overwritten. */
    fields.filter((f) => f.type === "select" && (f.options || []).some((o) => o.fills)).forEach((f) => {
      const sel = form.querySelector(`select[data-key="${f.key}"]`);
      if (!sel) return;
      sel.addEventListener("change", () => {
        const opt = (f.options || []).find((o) => String(o.value) === sel.value);
        if (!opt || !opt.fills) return;
        for (const [key, value] of Object.entries(opt.fills)) {
          const target = form.querySelector(`[data-key="${key}"]`);
          if (!target) continue;
          if (target.type === "checkbox") target.checked = !!value;
          else target.value = value;
        }
      });
    });

    // Editeurs de lignes (type "rows") : listes dependantes + saisie
    // libre. Initialises apres l'insertion du formulaire, le catalogue
    // etant charge depuis le serveur.
    // Row editors (type "rows"): dependent dropdowns + free text.
    // Initialised after the form is inserted, the catalog being fetched
    // from the server.
    form.querySelectorAll("[data-rows-field]").forEach((el) => initRowsEditor(el));
    if (window.PiBoard && window.PiBoard._feedlistRefresh) window.PiBoard._feedlistRefresh(form);

    // Selecteurs multiples (type "multipick") : catalogue range par
    // familles, charge depuis un fichier statique.
    // Multiple pickers (type "multipick"): catalogue arranged by
    // families, loaded from a static file.
    form.querySelectorAll("[data-multipick-field]").forEach((el) => initMultipick(el));

    // Menus deroulants dont les options viennent du serveur (type
    // "remoteselect").
    // Dropdowns whose options come from the server ("remoteselect").
    form.querySelectorAll("select[data-remote-src]").forEach((el) => initRemoteSelect(el));

    // Etat de chaque secret ("enregistre" / "non defini") : demande au
    // serveur, jamais devine depuis les reglages -- ils ne le contiennent
    // pas. Each secret's state ("stored" / "not set"): asked of the
    // server, never guessed from the settings -- they don't contain it.
    fields.filter((f) => f.type === "secret").forEach((f) => refreshSecretStatus(tileId, f.key));
    // Champs conditionnels, boutons de test, import d'identifiants colles.
    // Conditional fields, test buttons, import of pasted credentials.
    wireShowIf(form, fields);
    wireTestButtons(form, tileId);
    wireImportCreds(form, fields);
    $("tileSaveConfigMsg").textContent = "";
    $("tileSaveConfigMsg").classList.remove("field-hint-error");
    $("tileModal").hidden = false;
    // Apres affichage (hauteurs mesurables) : calculer la meilleure
    // disposition en colonnes. requestAnimationFrame garantit que le
    // navigateur a bien effectue la mise en page.
    // After display (heights measurable): compute the best column layout.
    // requestAnimationFrame ensures the browser has laid things out.
    requestAnimationFrame(() => layoutFormColumns(form));
  }

  /* Cache du catalogue : une seule requete par session, quel que soit le
     nombre d'ouvertures de la fenetre de reglages.
     Catalog cache: a single request per session, however many times the
     settings window is opened. */
  let rowsCatalogCache = null;

  /* Valeurs des champs "rows" en attente d'initialisation, transmises de
     fieldMarkup() a initRowsEditor() sans passer par le DOM.
     "rows" field values awaiting initialisation, handed from
     fieldMarkup() to initRowsEditor() without going through the DOM. */
  const rowsFieldData = new Map();

  /* Valeurs et options des champs "multipick", transmises de
     fieldMarkup() a initMultipick() sans passer par le DOM -- meme
     principe que pour les champs "rows" juste au-dessus.
     "multipick" field values and options, handed from fieldMarkup() to
     initMultipick() without going through the DOM. */
  const multipickData = new Map();

  /* Catalogues deja charges, par adresse. Le catalogue des services est
     un fichier statique de quelques dizaines de kilo-octets : le relire
     a chaque ouverture des reglages n'apporterait rien.
     Catalogues already loaded, by address. */
  const multipickCatalogs = new Map();

  async function loadMultipickCatalog(src) {
    if (!src) return { families: [], services: [] };
    if (multipickCatalogs.has(src)) return multipickCatalogs.get(src);
    try {
      const r = await fetch(src);
      const body = await r.json();
      /* Deux formes acceptees : la reponse de `api/service-catalog`,
         qui enveloppe le catalogue dans `{ catalog: ... }`, et le
         fichier statique `data/service-catalog.json`, qui est le
         catalogue lui-meme. Accepter les deux permet de se replier sur
         le fichier quand la route n'existe pas -- pendant une mise a
         jour partielle, par exemple.
         Two shapes accepted: the api/service-catalog answer, which
         wraps the catalogue in { catalog: ... }, and the static file,
         which is the catalogue itself. Accepting both allows falling
         back to the file when the route is absent. */
      const data = (body && body.catalog && typeof body.catalog === "object") ? body.catalog : body;
      const out = {
        families: Array.isArray(data.families) ? data.families : [],
        services: Array.isArray(data.services) ? data.services : []
      };
      if (!out.services.length) throw new Error("catalogue vide / empty catalogue");
      multipickCatalogs.set(src, out);
      return out;
    } catch (e) {
      /* Repli sur le fichier livre avec la version : mieux vaut un
         catalogue un peu ancien qu'une fenetre de reglages sans aucune
         case a cocher. Fallback to the file shipped with the version:
         a slightly old catalogue beats a settings window with no
         checkboxes at all. */
      if (src !== "data/service-catalog.json") {
        console.warn("[piboard] catalogue par la route indisponible, repli sur le fichier livre", e);
        return loadMultipickCatalog("data/service-catalog.json");
      }
      console.warn("[piboard] catalogue multipick indisponible", e);
      return { families: [], services: [] };
    }
  }

  /* ---------- Menu deroulant alimente par le serveur / server-fed dropdown ---------- */

  const remoteSelectCache = new Map();

  async function initRemoteSelect(el) {
    const src = el.dataset.remoteSrc;
    const want = el.dataset.remoteValue || "";
    if (!src) return;

    /* La valeur enregistree est posee AVANT tout appel reseau. Si le
       chargement echoue ou tarde, le champ porte deja la bonne valeur,
       et un enregistrement des reglages ne l'efface pas.
       The stored value is set BEFORE any network call: if loading fails
       or lags, the field already carries the right value and saving the
       settings does not wipe it. */
    if (want && !el.querySelector(`option[value="${CSS.escape(want)}"]`)) {
      const keep = document.createElement("option");
      keep.value = want;
      keep.textContent = want;
      el.appendChild(keep);
    }
    el.value = want;

    let list;
    try {
      if (remoteSelectCache.has(src)) {
        list = remoteSelectCache.get(src);
      } else {
        const body = await (await fetch(src)).json();
        let node = body;
        for (const step of String(el.dataset.remotePath || "").split(".").filter(Boolean)) {
          node = node && node[step];
        }
        /* Deux formes acceptees : un tableau d'objets {id, name}, et un
           dictionnaire { id: { name } } -- la base des circuits est un
           dictionnaire, pour que la recherche par identifiant soit
           immediate cote tuile.
           Two shapes accepted: an array of {id, name}, and a dictionary
           { id: { name } } -- the circuit base is a dictionary so that
           lookup by id is immediate on the tile's side. */
        if (Array.isArray(node)) {
          list = node.map((o) => ({ value: String(o.id || o.value || ""), label: String(o.name || o.label || o.id || "") }));
        } else if (node && typeof node === "object") {
          list = Object.keys(node).map((k) => ({ value: k, label: String((node[k] && node[k].name) || k) }));
        } else {
          list = [];
        }
        list.sort((a, b) => a.label.localeCompare(b.label));
        remoteSelectCache.set(src, list);
      }
    } catch (e) {
      console.warn("[piboard] liste distante indisponible pour", src, e);
      return;
    }
    if (!list.length) return;

    const current = el.value;
    const heads = Array.from(el.querySelectorAll("option[data-fixed]"));
    const head = heads.length ? null : el.querySelector('option[value=""]');
    el.innerHTML = "";
    heads.forEach((h) => el.appendChild(h));
    if (head) el.appendChild(head);
    for (const o of list) {
      if (heads.some((h) => h.value === o.value)) continue;
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      el.appendChild(opt);
    }
    /* Si la valeur enregistree ne figure plus dans la liste -- un
       circuit retire de la base -- on la garde quand meme, affichee
       telle quelle. La faire disparaitre changerait le reglage de la
       personne sans le lui dire.
       If the stored value is no longer in the list -- a circuit dropped
       from the base -- it is kept and shown as is. Making it vanish
       would change the person's setting without telling them. */
    if (current && !list.some((o) => o.value === current) && !heads.some((h) => h.value === current)) {
      const keep = document.createElement("option");
      keep.value = current;
      keep.textContent = current;
      el.appendChild(keep);
    }
    el.value = current;
  }

  /* ---------- Selecteur multiple a cases a cocher / checkbox picker ----------
     TROIS DECISIONS D'INTERFACE, chacune contre une version plus simple
     qui a ete essayee puis ecartee :

     1. LES FAMILLES SONT PLIEES PAR DEFAUT, sauf celles qui contiennent
        deja un service coche. Tout deplier donnait une liste de soixante
        lignes dans laquelle il fallait faire defiler pour retrouver ses
        propres choix -- exactement ce que le selecteur devait supprimer.

     2. LA RECHERCHE DEPLIE TOUT, le temps de la recherche. Filtrer sans
        deplier laissait des familles fermees affichant « 2 resultats »
        qu'il fallait encore ouvrir : deux gestes pour une frappe.

     3. LA CLOCHE N'EXISTE QUE SUR LES SERVICES COCHES. Surveiller vingt
        services et vouloir etre reveille pour les vingt n'arrive jamais ;
        sans ce reglage par service, l'option d'alerte devenait
        inutilisable des qu'on cochait beaucoup, et la personne la coupait
        entierement -- donc ne serait plus alertee pour les deux services
        qui comptent vraiment.

     THREE UI DECISIONS, each against a simpler version that was tried
     and dropped: families are COLLAPSED by default except those already
     holding a ticked service (expanding all gave a sixty-line list in
     which one had to scroll to find one's own choices); SEARCH EXPANDS
     everything for its duration (filtering without expanding left closed
     families announcing "2 results" that still had to be opened: two
     gestures per keystroke); and the BELL exists only on ticked services
     (wanting to be woken for all twenty never happens, and without a
     per-service setting the alert option became unusable as soon as many
     were ticked, so people switched it off entirely -- and were then not
     alerted for the two services that did matter). */
  async function initMultipick(el) {
    const hidden = el.querySelector("input[type=hidden]");
    const famsBox = el.querySelector(".mp-fams");
    const countBox = el.querySelector(".mp-count");
    const search = el.querySelector(".mp-search");

    const opts = multipickData.get(el.dataset.multipickField) || { initial: [], def: [], max: 25, alerts: false };
    let picked = Array.isArray(opts.initial) ? opts.initial.map((x) => Object.assign({}, x)) : [];
    const max = opts.max;

    /* Le champ cache est renseigne IMMEDIATEMENT, avant d'attendre le
       catalogue : enregistrer pendant ce chargement (ou alors qu'il a
       echoue) enverrait sinon une chaine vide, donc effacerait la liste
       des services surveilles. Meme piege que pour les champs "rows",
       meme parade.
       The hidden field is filled IMMEDIATELY, before awaiting the
       catalogue: saving during that load (or after it failed) would
       otherwise send an empty string and so wipe the watched services.
       Same trap as the "rows" fields, same guard. */
    hidden.value = JSON.stringify(picked);

    const cat = await loadMultipickCatalog(el.dataset.multipickSrc);
    const byId = new Map(cat.services.map((s) => [s.id, s]));

    function famLabel(fam) {
      return (fam.icon ? fam.icon + " " : "") + i18n.fromManifest(fam.label);
    }

    function isPicked(id) { return picked.some((p) => p.id === id); }
    function pickedOf(id) { return picked.find((p) => p.id === id) || null; }

    function sync() {
      hidden.value = JSON.stringify(picked);
      countBox.textContent = i18n.t("mp.count").replace("{n}", picked.length).replace("{max}", max);
      countBox.classList.toggle("mp-count-full", picked.length >= max);
    }

    /* Les services ajoutes a la main ne sont PAS perdus dans la famille
       « Mes services » du catalogue : ils y sont rajoutes a la volee,
       sinon un service coche hier mais absent du catalogue
       disparaitrait de l'ecran tout en restant surveille -- un reglage
       invisible qu'on ne peut plus decocher.
       Hand-added services are injected into the "My services" family, or
       a service ticked yesterday but absent from the catalogue would
       vanish from the screen while still being watched: an invisible
       setting that can no longer be unticked. */
    function allItems() {
      const extra = picked.filter((p) => !byId.has(p.id))
        .map((p) => ({ id: p.id, name: p.name, url: p.url, adapter: p.adapter || "auto", api: p.api || null, family: "custom", custom: true }));
      return cat.services.concat(extra);
    }

    function render() {
      const q = (search.value || "").trim().toLowerCase();
      const items = allItems();
      const families = cat.families.length
        ? cat.families.slice()
        : [{ id: "custom", icon: "➕", label: { fr: "Mes services", en: "My services" } }];
      /* Une famille citee par un service mais absente de la liste des
         familles ne doit pas faire disparaitre ce service. */
      for (const it of items) {
        if (!families.some((f) => f.id === it.family)) families.push({ id: it.family, label: { fr: it.family, en: it.family } });
      }

      famsBox.innerHTML = families.map((fam) => {
        const list = items.filter((it) => it.family === fam.id).filter((it) => {
          if (!q) return true;
          return (it.name + " " + (it.url || "") + " " + i18n.fromManifest(fam.label)).toLowerCase().indexOf(q) !== -1;
        });
        if (!list.length) return "";
        const chosen = list.filter((it) => isPicked(it.id)).length;
        const open = !!q || chosen > 0;
        const rows = list.map((it) => {
          const on = isPicked(it.id);
          const p = pickedOf(it.id);
          const full = !on && picked.length >= max;
          const bell = (opts.alerts && on)
            ? `<button type="button" class="mp-bell ${p && p.alert ? "mp-bell-on" : ""}" data-bell="${escapeHtmlAttr(it.id)}" title="${escapeHtmlAttr(i18n.t(p && p.alert ? "mp.bellOn" : "mp.bellOff"))}">${p && p.alert ? "🔔" : "🔕"}</button>`
            : "";
          return `<label class="mp-item ${full ? "mp-item-full" : ""}">
            <input type="checkbox" data-pick="${escapeHtmlAttr(it.id)}" ${on ? "checked" : ""} ${full ? "disabled" : ""}>
            <span class="mp-item-name">${escapeHtml(it.name)}</span>
            <span class="mp-item-host">${escapeHtml(hostOf(it.url))}</span>
            ${bell}
          </label>`;
        }).join("");
        return `<details class="mp-fam" ${open ? "open" : ""}>
          <summary>${escapeHtml(famLabel(fam))}<span class="mp-fam-n">${chosen ? chosen + "/" + list.length : list.length}</span></summary>
          <div class="mp-fam-body">${rows}</div>
        </details>`;
      }).join("") || `<div class="field-hint">${escapeHtml(i18n.t("mp.noCatalog"))}</div>`;

      sync();
    }

    function hostOf(url) {
      try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
    }

    famsBox.addEventListener("change", (e) => {
      const box = e.target.closest("[data-pick]");
      if (!box) return;
      const id = box.dataset.pick;
      if (box.checked) {
        if (picked.length >= max) { box.checked = false; return; }
        const src = byId.get(id);
        if (src) {
          picked.push({ id: src.id, name: src.name, url: src.url, adapter: src.adapter || "auto", api: src.api || null, family: src.family, alert: true });
        }
      } else {
        picked = picked.filter((p) => p.id !== id);
      }
      render();
    });

    famsBox.addEventListener("click", (e) => {
      const bell = e.target.closest("[data-bell]");
      if (!bell) return;
      /* Le bouton vit DANS un <label> : sans ces deux lignes, le clic
         serait aussi recu par la case a cocher du label et decocherait
         le service qu'on voulait simplement rendre silencieux.
         The button lives INSIDE a <label>: without these two lines the
         click would also reach the label's checkbox and untick the very
         service one merely wanted to silence. */
      e.preventDefault();
      e.stopPropagation();
      const p = pickedOf(bell.dataset.bell);
      if (p) p.alert = !p.alert;
      render();
    });

    search.addEventListener("input", render);

    /* ---------- Ajout d'un service hors catalogue ----------
       On SONDE l'adresse avant d'accepter. Enregistrer d'abord et
       decouvrir plus tard que le format n'est pas lisible donnerait une
       ligne grise sans explication sur la tuile ; ici la reponse arrive
       pendant qu'on est encore devant le champ, et elle nomme le format
       trouve -- ce qui dit aussi que l'adresse est la bonne.
       The address is PROBED before being accepted: saving first and
       finding out later would give an unexplained grey line on the tile,
       whereas here the answer arrives while one is still looking at the
       field, and it names the format found -- which also says the
       address is right. */
    const addToggle = el.querySelector(".mp-add-toggle");
    const addForm = el.querySelector(".mp-add-form");
    const addName = el.querySelector(".mp-add-name");
    const addUrl = el.querySelector(".mp-add-url");
    const addTest = el.querySelector(".mp-add-test");
    const addMsg = el.querySelector(".mp-add-msg");

    addToggle.addEventListener("click", () => {
      addForm.hidden = !addForm.hidden;
      if (!addForm.hidden) addUrl.focus();
    });

    addTest.addEventListener("click", async () => {
      const url = (addUrl.value || "").trim();
      if (!url) return;
      if (picked.length >= max) {
        addMsg.hidden = false;
        addMsg.className = "mp-add-msg mp-add-err";
        addMsg.textContent = i18n.t("mp.full").replace("{max}", max);
        return;
      }
      addMsg.hidden = false;
      addMsg.className = "mp-add-msg";
      addMsg.textContent = i18n.t("mp.testing");
      addTest.disabled = true;
      try {
        const r = await fetch("api/service-status/detect?url=" + encodeURIComponent(url));
        const d = await r.json();
        if (!d || !d.ok) {
          addMsg.className = "mp-add-msg mp-add-err";
          addMsg.textContent = i18n.t(d && d.error === "bad-url" ? "mp.badUrl" : "mp.notDetected");
          return;
        }
        const name = (addName.value || "").trim() || d.name || hostOf(d.url);
        picked.push({
          id: "custom:" + d.url,
          name,
          url: d.url,
          adapter: d.adapter,
          api: null,
          family: "custom",
          alert: true
        });
        addName.value = "";
        addUrl.value = "";
        addMsg.className = "mp-add-msg mp-add-ok";
        addMsg.textContent = i18n.t("mp.detected").replace("{format}", d.adapter)
          + (d.approximate ? " · " + i18n.t("mp.approximate") : "");
        render();
      } catch (e) {
        addMsg.className = "mp-add-msg mp-add-err";
        addMsg.textContent = i18n.t("mp.notDetected");
      } finally {
        addTest.disabled = false;
      }
    });

    render();
  }

  /* La source d'un champ "rows" peut etre DYNAMIQUE. Deux substitutions :
       {tileId}      -> identifiant de la tuile en cours d'edition
       {field:cle}   -> valeur courante d'un autre champ du formulaire
     C'est ce qui permet au selecteur de Home Assistant d'interroger
     l'instance de la personne (son adresse, son jeton) plutot qu'un
     catalogue fige comme celui de la tuile Bourse.
     A "rows" field's source can be DYNAMIC. Two substitutions:
       {tileId}      -> id of the tile being edited
       {field:key}   -> current value of another field in the form
     This is what lets the Home Assistant picker query the person's own
     instance (their address, their token) rather than a fixed catalog
     like the Stocks tile's. */
  function resolveRowsSource(src, form) {
    return String(src || "").replace(/\{tileId\}/g, encodeURIComponent(tileModalTarget || ""))
      .replace(/\{field:([A-Za-z0-9_]+)\}/g, (_, key) => {
        const el = form && form.querySelector(`[data-key="${key}"]`);
        return encodeURIComponent(el ? el.value : "");
      });
  }

  /* Cache par URL RESOLUE et non global : deux tuiles Home Assistant
     pointant des instances differentes ne doivent pas se partager un
     catalogue.
     Cached by RESOLVED URL rather than globally: two Home Assistant tiles
     pointing at different instances must not share a catalog. */
  async function loadRowsCatalog(src) {
    if (!src) return [];
    if (rowsCatalogCache && rowsCatalogCache.src === src) return rowsCatalogCache.data;
    try {
      const r = await fetch(src);
      const data = (await r.json()).exchanges || [];
      rowsCatalogCache = { src, data };
      return data;
    } catch (e) {
      console.warn("[piboard] catalogue indisponible", e);
      return [];
    }
  }

  async function initRowsEditor(el) {
    const hidden = el.querySelector("input[type=hidden]");
    const body = el.querySelector(".rows-body");

    const data = rowsFieldData.get(el.dataset.rowsField) || { initial: [], def: [] };
    let rows = Array.isArray(data.initial) ? data.initial.map((r) => ({ ...r })) : [];
    const defaults = Array.isArray(data.def) ? data.def : [];

    /* Le champ cache est renseigne IMMEDIATEMENT, avant d'attendre le
       catalogue : enregistrer pendant ce chargement (ou alors qu'il a
       echoue) enverrait sinon une chaine vide, donc effacerait la liste.
       The hidden field is filled IMMEDIATELY, before awaiting the
       catalog: saving during that load (or after it failed) would
       otherwise send an empty string, and so wipe the list. */
    hidden.value = JSON.stringify(rows);

    const exchanges = await loadRowsCatalog(resolveRowsSource(el.dataset.rowsSrc, el.closest(".form")));

    /* Catalogue vide alors qu'une source etait prevue : on le DIT. Sans
       ce message, la personne verrait des listes deroulantes vides sans
       savoir si son adresse est fausse, son jeton refuse, ou son service
       injoignable.
       Empty catalog although a source was expected: we SAY so. Without
       this message the person would face empty dropdowns with no way to
       tell whether their address is wrong, their token refused, or their
       service unreachable. */
    if (el.dataset.rowsSrc && !exchanges.length) {
      const warn = document.createElement("small");
      warn.className = "field-hint rows-warn";
      warn.textContent = i18n.t("rows.noCatalog");
      el.appendChild(warn);
    }

    const CUSTOM = "__custom__";

    // Source de verite unique : le tableau `rows`. Le DOM n'est qu'un
    // reflet, reconstruit a chaque changement. Plus simple a garder
    // coherent qu'une synchronisation champ par champ, et le nombre de
    // lignes reste petit.
    // Single source of truth: the `rows` array. The DOM is just a
    // reflection, rebuilt on every change. Easier to keep consistent than
    // field-by-field syncing, and the row count stays small.
    function commit() {
      // Les lignes sans instrument ne sont PAS enregistrees : une ligne
      // en cours de saisie ne doit pas produire d'entree fantome sur la
      // tuile. Elle reste visible dans le formulaire tant qu'il est
      // ouvert, elle disparait simplement a l'enregistrement.
      // Rows with no instrument are NOT saved: a row still being filled
      // in must not produce a phantom entry on the tile. It stays visible
      // in the form while it is open, it just does not survive saving.
      hidden.value = JSON.stringify(rows.filter((r) => r && r.symbol));
    }

    function labelOf(x) {
      return typeof x === "string" ? x : i18n.fromManifest(x);
    }

    function render() {
      body.innerHTML = rows.map((row, i) => {
        const ex = exchanges.find((e) => e.id === row.exchange) || exchanges[0] || { instruments: [] };
        const known = (ex.instruments || []).some((it) => it.symbol === row.symbol);
        const isCustom = row.symbol && !known;
        const exOpts = exchanges.map((e) =>
          `<option value="${escapeHtmlAttr(e.id)}" ${e.id === row.exchange ? "selected" : ""}>${escapeHtmlAttr(labelOf(e.label))}</option>`).join("");
        // Invite explicite tant qu'aucun instrument n'est choisi : sans
        // elle, le menu afficherait le premier de la liste et laisserait
        // croire qu'un choix a ete fait.
        // Explicit prompt while no instrument is chosen: without it the
        // menu would show the first of the list and suggest a choice had
        // been made.
        const placeholder = row.symbol
          ? ""
          : `<option value="" selected>${escapeHtmlAttr(i18n.t("rows.choose"))}</option>`;
        const inOpts = placeholder + (ex.instruments || []).map((it) =>
          `<option value="${escapeHtmlAttr(it.symbol)}" ${it.symbol === row.symbol ? "selected" : ""}>${escapeHtmlAttr(labelOf(it.label))}</option>`).join("")
          + `<option value="${CUSTOM}" ${isCustom ? "selected" : ""}>${escapeHtmlAttr(i18n.t("rows.custom"))}</option>`;
        return `<div class="rows-row" data-i="${i}">
          <input class="rows-name" type="text" value="${escapeHtmlAttr(row.name || "")}" placeholder="${escapeHtmlAttr(i18n.t("rows.name"))}">
          <select class="rows-ex">${exOpts}</select>
          <select class="rows-in">${inOpts}</select>
          <input class="rows-custom" type="text" value="${escapeHtmlAttr(isCustom ? row.symbol : "")}" placeholder="${escapeHtmlAttr(i18n.t("rows.symbol"))}" ${isCustom ? "" : "hidden"}>
          <button type="button" class="rows-del" aria-label="${escapeHtmlAttr(i18n.t("rows.remove"))}">&times;</button>
        </div>`;
      }).join("");
      commit();
    }

    body.addEventListener("input", (e) => {
      const rowEl = e.target.closest(".rows-row");
      if (!rowEl) return;
      const i = Number(rowEl.dataset.i);
      if (e.target.classList.contains("rows-name")) { rows[i].name = e.target.value; commit(); }
      else if (e.target.classList.contains("rows-custom")) { rows[i].symbol = e.target.value.trim(); commit(); }
    });

    body.addEventListener("change", (e) => {
      const rowEl = e.target.closest(".rows-row");
      if (!rowEl) return;
      const i = Number(rowEl.dataset.i);
      if (e.target.classList.contains("rows-ex")) {
        // Changer de place invalide l'instrument : on retombe sur le
        // premier de la nouvelle place plutot que de garder un symbole
        // qui n'y existe pas.
        // Changing exchange invalidates the instrument: we fall back to
        // the new exchange's first one rather than keeping a symbol that
        // does not exist there.
        rows[i].exchange = e.target.value;
        // On vide le symbole au lieu d'en imposer un : l'ancien
        // n'existe pas sur la nouvelle place, et en choisir un d'office
        // afficherait une valeur que la personne n'a pas demandee.
        // We clear the symbol rather than forcing one: the old one does
        // not exist on the new exchange, and picking one automatically
        // would display a value the person never asked for.
        rows[i].symbol = "";
        render();
      } else if (e.target.classList.contains("rows-in")) {
        if (e.target.value === CUSTOM) {
          rows[i].symbol = "";
          render();
          const c = body.querySelector(`.rows-row[data-i="${i}"] .rows-custom`);
          if (c) { c.hidden = false; c.focus(); }
        } else if (rows.some((r, j) => j !== i && r.symbol === e.target.value)) {
          // Ce symbole est deja dans la liste : l'accepter creerait
          // exactement le doublon qu'on cherche a eviter.
          // This symbol is already in the list: accepting it would create
          // precisely the duplicate we are trying to avoid.
          rows[i].symbol = "";
          render();
          const warn = el.querySelector(".rows-dup");
          if (warn) { warn.hidden = false; setTimeout(() => { warn.hidden = true; }, 4000); }
        } else {
          rows[i].symbol = e.target.value;
          // Un nom laisse vide reprend le libelle de l'instrument : on
          // evite une ligne sans intitule sans jamais ecraser un nom
          // choisi par la personne.
          // An empty name adopts the instrument's label: avoids an
          // unlabelled row without ever overwriting a name the person
          // chose.
          if (!rows[i].name) {
            const ex = exchanges.find((x) => x.id === rows[i].exchange);
            const it = ex && ex.instruments.find((y) => y.symbol === e.target.value);
            if (it) rows[i].name = labelOf(it.label);
          }
          render();
        }
      }
    });

    body.addEventListener("click", (e) => {
      const del = e.target.closest(".rows-del");
      if (!del) return;
      rows.splice(Number(del.closest(".rows-row").dataset.i), 1);
      render();
    });

    el.querySelector(".rows-reset").addEventListener("click", () => {
      const def = defaults;
      // Fusion et non remplacement : restaurer les indices ne doit pas
      // effacer les valeurs que la personne a ajoutees elle-meme. On
      // n'ajoute que les symboles absents.
      // Merge, not replace: restoring the indices must not wipe the
      // securities the person added themselves. We only add symbols that
      // are missing.
      const have = new Set(rows.map((r) => r.symbol));
      for (const d of def) if (!have.has(d.symbol)) rows.push({ ...d });
      render();
    });

    el.querySelector(".rows-add").addEventListener("click", () => {
      // Symbole VIDE, deliberement. Pre-remplir avec le premier
      // instrument de la premiere famille (le CAC 40) faisait apparaitre
      // un doublon sur la tuile des le clic sur "+", avant meme que la
      // personne ait choisi quoi que ce soit -- et comme le nom restait
      // vide, la ligne fautive etait difficile a reperer dans le
      // formulaire.
      // EMPTY symbol, deliberately. Pre-filling with the first instrument
      // of the first family (the CAC 40) made a duplicate appear on the
      // tile the moment "+" was clicked, before the person had chosen
      // anything -- and since the name stayed empty, the offending row was
      // hard to spot in the form.
      const ex = exchanges[0] || { id: "", instruments: [] };
      rows.push({ name: "", exchange: ex.id, symbol: "" });
      render();
    });

    render();
  }

  function collectTileFormValues() {
    const values = {};
    $("tileForm").querySelectorAll("[data-key]").forEach((input) => {
      const key = input.dataset.key;
      if (input.type === "checkbox") values[key] = input.checked;
      else if (input.type === "number") values[key] = input.value === "" ? null : Number(input.value);
      else values[key] = input.value;
    });
    return values;
  }

  /* Envoie les champs "secret" renseignes au coffre du serveur, puis vide
     le champ : la valeur ne doit ni rester a l'ecran, ni rejoindre les
     reglages de la tuile (voir le cas "secret" de fieldMarkup()). Un
     champ laisse vide ne touche a rien -- c'est ce qui permet de rouvrir
     les reglages pour changer autre chose sans effacer le mot de passe
     deja enregistre.
     Sends filled-in "secret" fields to the server's vault, then clears
     the field: the value must neither stay on screen nor join the tile's
     settings (see fieldMarkup()'s "secret" case). A field left empty
     touches nothing -- which is what lets you reopen the settings to
     change something else without wiping the already-stored password. */
  function pushTileSecrets(tileId) {
    const inputs = $("tileForm").querySelectorAll("[data-secret-key]");
    const jobs = [];
    inputs.forEach((input) => {
      if (input.value === "") return;
      const key = input.dataset.secretKey;
      jobs.push(
        apiPut(`/api/tile-secrets/${encodeURIComponent(tileId)}/${encodeURIComponent(key)}`, { value: input.value })
          .then(() => { input.value = ""; refreshSecretStatus(tileId, key); })
          .catch((e) => console.warn("[piboard] secret non enregistre:", e))
      );
    });
    return Promise.all(jobs).then(() => jobs.length);
  }

  /* Champs conditionnels : un champ du manifeste peut porter
     `showIf: { key, equals }` et ne s'affiche que lorsque le champ
     `key` vaut `equals` (liste deroulante ou case a cocher). Un champ
     masque reste dans le formulaire et sa valeur est toujours
     collectee : changer de mode ne fait donc rien perdre.
     Conditional fields: a manifest field may carry `showIf: { key,
     equals }` and only shows while the field `key` equals `equals`
     (dropdown or checkbox). A hidden field stays in the form and its
     value is still collected: switching mode loses nothing. */
  function wireShowIf(form, fields) {
    const dependents = fields.filter((f) => f.showIf && f.showIf.key);
    if (!dependents.length) return;
    const boxOf = (key) => {
      const el = form.querySelector(`[data-key="${key}"], [data-secret-key="${key}"], [data-test-key="${key}"]`);
      return el ? el.closest(".field") : null;
    };
    const apply = () => {
      dependents.forEach((f) => {
        const ctl = form.querySelector(`[data-key="${f.showIf.key}"]`);
        if (!ctl) return;
        const cur = ctl.type === "checkbox" ? String(ctl.checked) : String(ctl.value);
        const box = boxOf(f.key);
        if (box) box.hidden = String(f.showIf.equals) !== cur;
      });
    };
    new Set(dependents.map((f) => f.showIf.key)).forEach((key) => {
      const ctl = form.querySelector(`[data-key="${key}"]`);
      if (ctl) ctl.addEventListener("change", apply);
    });
    apply();
  }

  /* Boutons "test" (voir fieldMarkup()). Buttons "test". */
  function wireTestButtons(form, tileId) {
    form.querySelectorAll(".field-test").forEach((box) => {
      const btn = box.querySelector(".field-test-run");
      const msg = box.querySelector(".field-test-msg");
      btn.addEventListener("click", async () => {
        const values = {};
        (box.dataset.testSends || "").split(",").filter(Boolean).forEach((key) => {
          const el = form.querySelector(`[data-key="${key}"]`);
          if (el) values[key] = el.value;
        });
        const secrets = {};
        (box.dataset.testSecrets || "").split(",").filter(Boolean).forEach((key) => {
          const el = form.querySelector(`[data-secret-key="${key}"]`);
          if (el && el.value !== "") secrets[key] = el.value;
        });
        btn.disabled = true;
        msg.classList.remove("field-hint-error", "field-note-ok");
        msg.textContent = i18n.t("field.test.running");
        try {
          const r = await fetch(box.dataset.testSrc, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-piboard-client": CLIENT_ID },
            body: JSON.stringify({ tile: tileId, lang: i18n.lang, values, secrets })
          });
          const d = await r.json();
          if (!r.ok) throw new Error("status " + r.status);
          msg.textContent = String(d.message || "");
          msg.classList.add(d.ok ? "field-note-ok" : "field-hint-error");
        } catch (e) {
          msg.textContent = i18n.t("field.test.failed");
          msg.classList.add("field-hint-error");
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  /* Import d'identifiants colles : un champ du manifeste peut porter
     `importCreds: { server, user, secret, mode: { key, value } }`.
     Quand une adresse contenant username= et password= y est collee, le
     serveur, l'identifiant et le mot de passe sont repartis dans leurs
     champs, le mode bascule, et -- point important -- le champ d'origine
     est VIDE ou ramene au seul serveur : le mot de passe ne doit pas
     rester en clair dans les reglages, c'est tout l'objet du coffre.
     Import of pasted credentials: when an address containing username=
     and password= is pasted, server, username and password are spread
     over their fields, the mode switches and -- importantly -- the
     original field is EMPTIED or reduced to the server alone. */
  function wireImportCreds(form, fields) {
    fields.filter((f) => f.importCreds).forEach((f) => {
      const input = form.querySelector(`[data-key="${f.key}"]`);
      if (!input) return;
      const ic = f.importCreds;
      const note = document.createElement("small");
      note.className = "field-hint field-note-ok";
      note.hidden = true;
      input.closest(".field").appendChild(note);
      input.addEventListener("change", () => {
        let u;
        try { u = new URL(input.value.trim()); } catch (e) { return; }
        const user = u.searchParams.get("username");
        const pass = u.searchParams.get("password");
        if (!user || !pass) return;
        const set = (key, v) => {
          const el = form.querySelector(`[data-key="${key}"]`);
          if (el) { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }
        };
        set(ic.user, user);
        const sec = form.querySelector(`[data-secret-key="${ic.secret}"]`);
        if (sec) sec.value = pass;
        set(ic.mode.key, ic.mode.value);
        set(ic.server, u.origin);
        // Le champ d'origine ne garde ni identifiant ni mot de passe.
        // The original field keeps neither username nor password.
        if (f.key !== ic.server) input.value = "";
        note.textContent = i18n.t("field.importCreds.done");
        note.hidden = false;
      });
    });
  }

  function refreshSecretStatus(tileId, key) {
    const el = $("tileForm").querySelector(`[data-secret-status="${key}"]`);
    if (!el) return;
    fetch(`/api/tile-secrets/${encodeURIComponent(tileId)}/${encodeURIComponent(key)}`)
      .then((r) => r.json())
      .then((d) => {
        el.textContent = i18n.t(d.configured ? "field.secret.set" : "field.secret.unset");
        el.classList.toggle("field-secret-ok", !!d.configured);
      })
      .catch(() => { el.textContent = ""; });
  }

  function applyTileFormValues(rec, values) {
    rec.conf.settings = Object.assign({}, rec.conf.settings, values);
    applyTitleBar(rec);
    applyTileColor(rec);
    applyTextScale(rec);
    applyTileDepth(rec);
    scheduleSave();

    // La planification a pu changer : une tuile peut devoir passer en
    // pause (ou en sortir) immediatement, sans attendre le prochain tick.
    // Scheduling may have changed: a tile may need to pause (or resume)
    // immediately, without waiting for the next tick.
    const shouldPause = !isWithinSchedule(rec.conf.settings, new Date());
    if (shouldPause !== !!rec.paused) {
      rec.paused = shouldPause;
      if (shouldPause) pauseWidget(rec); else startWidget(rec);
      return; // le widget vient d'etre (re)cree avec les nouveaux reglages / the widget was just (re)created with the new settings
    }
    if (shouldPause) {
      pauseWidget(rec); // rafraichit le resume de la plage affiche / refreshes the displayed window summary
      return;
    }

    const merged = Object.assign({}, defaultsFor(rec.manifest), rec.conf.settings);
    if (rec.instance && rec.instance.onSettingsChanged) {
      rec.instance.onSettingsChanged(merged);
    } else {
      // Remontage complet / full remount
      destroyInstance(rec);
      startWidget(rec);
    }
  }

  function saveTileSettings() {
    const rec = tiles.get(tileModalTarget);
    if (!rec) return;
    const tileId = tileModalTarget;
    // Les secrets partent au coffre AVANT de relancer le widget : sans
    // cela, sa toute premiere requete tomberait sur un coffre encore
    // vide et afficherait une erreur d'identifiants a tort.
    // Secrets go to the vault BEFORE restarting the widget: otherwise
    // its very first request would hit a still-empty vault and wrongly
    // show a credentials error.
    pushTileSecrets(tileId).then((pushed) => {
      const values = collectTileFormValues();
      /* Un secret n'est pas dans les reglages : sans cette revision, une
         tuile ne pourrait pas savoir que son mot de passe vient de
         changer et garderait l'ancien jusqu'au prochain rechargement.
         A secret isn't in the settings: without this revision a tile
         couldn't tell its password just changed. */
      if (pushed > 0) values._secretsRev = Date.now();
      applyTileFormValues(rec, values);
    });
    $("tileModal").hidden = true;
    closeWidgetHelp(); // fenetre soeur, ne se ferme pas seule / sibling window, doesn't close on its own
    vkb.hide();
  }

  /* Enregistrement EXPLICITE d'une configuration reutilisable, sans
     attendre la suppression de la tuile (voir removeTile) -- rend la
     fonctionnalite visible et decouvrable directement dans les
     parametres de la tuile, plutot que purement implicite. Applique
     aussi les reglages courants a la tuile (comme "Enregistrer"), mais
     laisse la fenetre ouverte pour confirmer visuellement le succes.
     EXPLICIT save of a reusable configuration, without waiting for the
     tile to be removed (see removeTile) -- makes the feature visible
     and discoverable directly in the tile's settings, rather than
     purely implicit. Also applies the current settings to the tile
     (like "Save"), but leaves the window open to visually confirm
     success. */
  function saveTileConfigForReuse() {
    const rec = tiles.get(tileModalTarget);
    if (!rec) return;
    const values = collectTileFormValues();
    const title = String(values._title || "").trim();
    const msgEl = $("tileSaveConfigMsg");
    if (!title) {
      msgEl.classList.add("field-hint-error");
      msgEl.textContent = i18n.t("tile.saveConfig.needTitle");
      return;
    }
    applyTileFormValues(rec, values);
    apiPut("/api/tile-configs/" + encodeURIComponent(rec.conf.widget), { title, settings: rec.conf.settings })
      .then(() => {
        msgEl.classList.remove("field-hint-error");
        msgEl.textContent = i18n.t("tile.saveConfig.done");
      })
      .catch((e) => {
        msgEl.classList.add("field-hint-error");
        msgEl.textContent = i18n.t("tile.saveConfig.error");
        console.warn("[piboard] configuration non enregistree:", e);
      });
  }

  /* ---------- Catalogue / catalog ---------- */

  /* Familles du catalogue : regroupent les tuiles par usage plutot que
     de les presenter en une seule longue liste alphabetique. L'ordre
     des familles ET celui des tuiles a l'interieur de chacune sont
     ceux definis ici, deliberement -- pas un tri automatique : c'est
     un classement editorial (les tuiles les plus courantes d'abord au
     sein de leur famille).

     Une tuile absente de toute famille atterrit automatiquement dans
     "Divers" (voir openCatalog) : ajouter un widget sans toucher a
     cette table reste donc sans danger, il apparaitra simplement en
     fin de catalogue plutot que de disparaitre.

     Catalog families: group tiles by purpose rather than presenting
     them as one long alphabetical list. The order of the families AND
     of the tiles within each are the ones defined here, deliberately
     -- not an automatic sort: this is an editorial ordering (the most
     common tiles first within their family).

     A tile missing from every family automatically lands in
     "Miscellaneous" (see openCatalog): adding a widget without
     touching this table is therefore harmless, it will simply show up
     at the end of the catalog rather than disappearing. */
  const CATALOG_FAMILIES = [
    { key: "weather", ids: ["weather", "radar", "skymap", "airquality", "astronomy"] },
    /* La tuile Bourse rejoint Cryptos dans "Informations" : on cherche
       les deux au meme endroit. Une famille "Finance" distincte se
       defendrait, mais elle deplacerait Cryptos, dont la place ici
       resulte d'une segmentation deliberee anterieure -- ce n'est pas le
       sujet de cette correction.
       The Stocks tile joins Crypto in "Information": one looks for both
       in the same place. A separate "Finance" family would be defensible,
       but it would move Crypto, whose place here comes from an earlier
       deliberate segmentation -- not the subject of this fix. */
    { key: "info", ids: ["rss", "webview", "crypto", "stocks"] },
    { key: "commute", ids: ["traffic", "commute", "planes"] },
    /* Maison & energie : Tempo et Home Assistant parlent tous deux de ce
       qui se passe DANS le logement, ce qu'aucune famille existante ne
       couvrait.
       Home & energy: Tempo and Home Assistant both speak of what happens
       INSIDE the home, which no existing family covered. */
    { key: "home", ids: ["tempo", "homeassistant", "bambu"] },
    { key: "personal", ids: ["calendar", "mailbox", "notes"] },
    /* « Enregistrements TV » se range a cote de « Chaines TV », dont
       elle est le pendant : l'une lance l'enregistrement, l'autre le
       surveille. Elle avait ete livree sans etre classee et tombait
       donc dans « Divers », loin de la tuile avec laquelle elle
       s'utilise -- le classement par famille n'a d'interet que s'il est
       tenu a jour a chaque nouvelle tuile.
       "TV recordings" sits next to "TV channels", its counterpart: one
       starts the recording, the other watches over it. It shipped
       unclassified and therefore landed in "Miscellaneous", far from
       the tile it is used with. */
    { key: "entertainment", ids: ["teleprog", "iptv", "iptvrec", "youtube", "slideshow"] },
    { key: "sport", ids: ["f1", "motogp", "circuit", "motorsport", "sportscore", "standings"] },
    /* La tuile Quotas IA rejoint "Systeme & Reseau" : comme l'Etat
       systeme, elle surveille une consommation et un seuil, meme si la
       ressource surveillee n'est pas celle de la machine.
       The AI usage tile joins "System & Network": like System status, it
       watches a consumption against a limit, even though the resource
       watched is not the machine's own. */
    /* « Statut de service » rejoint « Systeme & Reseau », a cote de
       « Veille reseau » : les deux repondent a la meme question -- ce
       dont je depends repond-il ? -- l'une pour les machines du reseau
       local, l'autre pour les services en ligne. On les cherche au meme
       endroit le jour ou quelque chose ne marche plus.
       "Service status" joins "System & Network", next to "Network
       watch": both answer the same question -- is what I depend on
       responding? -- one for local machines, the other for online
       services. One looks for them in the same place on the day
       something stops working. */
    { key: "system", ids: ["system", "speedtest", "networkscan", "hostwatch", "servicestatus", "aiusage"] },
    /* Mise en page : les deux tuiles de STYLE, qui n'affichent aucune
       donnee et servent a composer une page (titre, logo). Les ranger
       dans "Divers" les aurait noyees parmi des tuiles d'information,
       alors qu'on les cherche au moment precis ou l'on met en forme.
       Page design: the two STYLE tiles, which display no data and serve
       to compose a page (title, logo). Filing them under
       "Miscellaneous" would have drowned them among information tiles,
       whereas one looks for them at the very moment of laying a page
       out. */
    { key: "style", ids: ["text", "image", "hacker"] },
    { key: "misc", ids: ["clock", "countdown", "quote"] }
  ];

  function openCatalog() {
    const list = $("catalogList");
    list.innerHTML = "";

    // Repartition des manifestes dans les familles, en conservant
    // l'ordre defini ci-dessus. Toute tuile non classee rejoint
    // "Divers" plutot que d'etre omise.
    // Distributes the manifests into families, preserving the order
    // defined above. Any unclassified tile joins "Miscellaneous"
    // rather than being dropped.
    const byId = new Map(catalog.map((m) => [m.id, m]));
    const placed = new Set();
    const groups = CATALOG_FAMILIES.map((fam) => {
      const items = fam.ids.map((id) => byId.get(id)).filter(Boolean);
      items.forEach((m) => placed.add(m.id));
      return { key: fam.key, items };
    });
    const orphans = catalog.filter((m) => !placed.has(m.id));
    if (orphans.length) {
      const misc = groups.find((g) => g.key === "misc");
      if (misc) misc.items.push(...orphans);
      else groups.push({ key: "misc", items: orphans });
    }

    for (const group of groups) {
      if (!group.items.length) continue;
      const header = document.createElement("h3");
      header.className = "catalog-family";
      header.textContent = i18n.t("catalog.family." + group.key);
      list.appendChild(header);

      for (const m of group.items) {
        list.appendChild(buildCatalogItem(m));
      }
    }
    $("catalogModal").hidden = false;
  }

  /* Une entree du catalogue (vignette cliquable + bouton d'information).
     Extraite de openCatalog pour que celle-ci reste lisible une fois le
     regroupement par familles ajoute.
     One catalog entry (clickable tile + info button). Extracted from
     openCatalog so it stays readable now that family grouping was
     added. */
  function buildCatalogItem(m) {
    const wrap = document.createElement("div");
    wrap.className = "catalog-item-wrap";
    const btn = document.createElement("button");
    btn.className = "catalog-item";
    // Intitule court, focalise sur la fonction premiere de la tuile
    // (voir "tagline" dans chaque manifeste) -- la description
    // complete, plus longue, reste accessible via l'icone info au
    // survol/tap plutot que d'etre affichee en permanence dans la
    // liste, ce qui produisait des paves de texte demesures.
    // Short blurb, focused on the tile's primary function (see
    // "tagline" in each manifest) -- the full, longer description
    // stays available via the info icon on hover/tap rather than
    // being permanently shown in the list, which produced oversized
    // text blocks.
    const tagline = m.tagline ? i18n.fromManifest(m.tagline) : i18n.fromManifest(m.description);
    btn.innerHTML = `
      <img src="widgets/${m.dir}/icon.svg" alt="">
      <span>
        <span class="ci-name">${i18n.fromManifest(m.name)}</span><br>
        <span class="ci-desc">${tagline}</span>
      </span>`;
    btn.addEventListener("click", () => {
      $("catalogModal").hidden = true;
      if (!editing) toggleEdit(true);
      addTile(m.id);
    });
    wrap.appendChild(btn);

    if (m.tagline) {
      // Bouton separe (pas imbrique dans btn, un <button> ne peut pas
      // en contenir un autre) positionne par-dessus, dans le coin.
      // Separate button (not nested inside btn, a <button> can't
      // contain another one) positioned on top, in the corner.
      const info = document.createElement("button");
      info.type = "button";
      info.className = "ci-info";
      info.setAttribute("aria-label", i18n.t("catalog.moreInfo"));
      info.textContent = "ⓘ";
      info.addEventListener("mouseenter", () => showCatalogTooltip(info, i18n.fromManifest(m.description)));
      info.addEventListener("mouseleave", hideCatalogTooltip);
      info.addEventListener("click", (e) => {
        e.stopPropagation();
        catalogTooltipEl && !catalogTooltipEl.hidden
          ? hideCatalogTooltip()
          : showCatalogTooltip(info, i18n.fromManifest(m.description));
      });
      wrap.appendChild(info);
    }
    return wrap;
  }

  /* Info-bulle partagee (une seule instance reutilisee, plutot qu'une par
     tuile) pour la description complete d'un widget -- positionnee en
     "fixed" a partir des coordonnees reelles du bouton info, pour ne
     jamais se faire rogner par le defilement du catalogue.
     Shared tooltip (a single reused instance, rather than one per tile)
     for a widget's full description -- "fixed" positioned from the info
     button's real coordinates, so it never gets clipped by the
     catalog's scrolling. */
  let catalogTooltipEl = null;
  function showCatalogTooltip(triggerEl, text) {
    if (!catalogTooltipEl) {
      catalogTooltipEl = document.createElement("div");
      catalogTooltipEl.className = "ci-tooltip";
      catalogTooltipEl.hidden = true;
      document.body.appendChild(catalogTooltipEl);
    }
    catalogTooltipEl.textContent = text;
    catalogTooltipEl.hidden = false;
    const r = triggerEl.getBoundingClientRect();
    // Mesure une fois affichee (dimensions encore inconnues avant) pour
    // la garder dans l'ecran, en la faisant plutot passer au-dessus si
    // elle deborderait en bas. Measured once shown (dimensions unknown
    // before that) to keep it on screen, flipping it above instead if it
    // would overflow at the bottom.
    const tw = catalogTooltipEl.offsetWidth, th = catalogTooltipEl.offsetHeight;
    let left = Math.min(Math.max(8, r.left), window.innerWidth - tw - 8);
    let top = r.bottom + 6;
    if (top + th > window.innerHeight - 8) top = r.top - th - 6;
    catalogTooltipEl.style.left = left + "px";
    catalogTooltipEl.style.top = top + "px";
  }
  function hideCatalogTooltip() {
    if (catalogTooltipEl) catalogTooltipEl.hidden = true;
  }

  /* ---------- Selecteur de configuration enregistree / saved config picker ----------
     Propose une configuration deja enregistree (tuile nommee supprimee
     precedemment) ou une configuration vierge, pour un type de widget
     donne. Retourne une Promise qui se resout en :
       - false  si l'utilisateur a ferme la fenetre sans choisir
                (annulation -- la tuile ne doit pas etre ajoutee) ;
       - null   si "Nouvelle configuration (vierge)" a ete choisi ;
       - { title, settings, savedAt } si une configuration enregistree
                a ete choisie.
     Offers an already-saved configuration (previously removed named
     tile) or a blank one, for a given widget type. Returns a Promise
     that resolves to:
       - false  if the user closed the window without choosing
                (cancelled -- the tile must not be added);
       - null   if "New (blank) configuration" was chosen;
       - { title, settings, savedAt } if a saved configuration was
                chosen. */
  function openConfigPicker(manifest, savedConfigs) {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (value) => {
        if (settled) return;
        settled = true;
        $("configPickerModal").hidden = true;
        resolve(value);
      };

      $("configPickerTitle").textContent = i18n.t("configPicker.title") + " " + i18n.fromManifest(manifest.name);

      const list = $("configPickerList");
      list.innerHTML = "";

      const blankBtn = document.createElement("button");
      blankBtn.className = "catalog-item config-picker-blank";
      blankBtn.innerHTML = `<span class="ci-name">${i18n.t("configPicker.blank")}</span>`;
      blankBtn.addEventListener("click", () => settle(null));
      list.appendChild(blankBtn);

      for (const cfg of savedConfigs) {
        const row = document.createElement("div");
        row.className = "config-picker-row";

        const btn = document.createElement("button");
        btn.className = "catalog-item";
        btn.innerHTML = `
          <span>
            <span class="ci-name">${escapeHtmlAttr(cfg.title)}</span><br>
            <span class="ci-desc">${i18n.t("configPicker.savedOn")} ${formatSavedDate(cfg.savedAt)}</span>
          </span>`;
        btn.addEventListener("click", () => settle(cfg));

        const del = document.createElement("button");
        del.type = "button";
        del.className = "cp-delete";
        del.setAttribute("aria-label", i18n.t("configPicker.delete"));
        del.textContent = "\u00d7";
        del.addEventListener("click", async (e) => {
          e.stopPropagation();
          try {
            await apiDelete("/api/tile-configs/" + encodeURIComponent(manifest.id) + "/" + encodeURIComponent(cfg.title));
            row.remove();
          } catch (err) {
            console.warn("[piboard] suppression de la configuration impossible:", err);
          }
        });

        row.appendChild(btn);
        row.appendChild(del);
        list.appendChild(row);
      }

      const modal = $("configPickerModal");
      const onBackdrop = (e) => {
        if (e.target === modal || e.target.hasAttribute("data-close")) settle(false);
      };
      modal.addEventListener("click", onBackdrop, { once: true });

      modal.hidden = false;
    });
  }

  /* Echappement pour un ATTRIBUT HTML. Les guillemets DOIVENT en faire
     partie : sans eux, la premiere `"` de la valeur ferme l'attribut et
     tout ce qui suit est perdu ou, pire, interprete comme du balisage.
     C'etait un bug latent : il ne se voyait pas tant qu'aucune valeur ne
     contenait de guillemet, puis il a vide silencieusement l'editeur de
     lignes de la tuile Bourse (le JSON en contient a chaque cle), la
     valeur relue etant tronquee a `[{`.
     Escaping for an HTML ATTRIBUTE. Quotes MUST be included: without
     them, the value's first `"` closes the attribute and everything after
     it is lost or, worse, parsed as markup. This was a latent bug: it
     stayed invisible while no value contained a quote, then it silently
     emptied the Stocks tile's row editor (JSON has one at every key), the
     value read back being truncated to `[{`. */
  /* Echappement pour du CONTENU HTML (texte entre balises). Il manquait
     jusqu'en 1.110.2 alors que la bibliotheque d'images l'appelait : la
     fenetre restait bloquee sur « Chargement... » des qu'elle avait une
     image a afficher (ReferenceError levee hors du try).
     Escaping for HTML CONTENT (text between tags). It was missing until
     1.110.2 although the image library called it: the window stayed
     stuck on "Loading..." as soon as it had an image to show
     (ReferenceError thrown outside the try). */
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function escapeHtmlAttr(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSavedDate(iso) {
    try {
      const locale = i18n.lang === "fr" ? "fr-FR" : "en-US";
      return new Date(iso).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch (e) {
      return "";
    }
  }

  /* ---------- Mode edition / edit mode ---------- */

  function toggleEdit(force) {
    editing = force != null ? force : !editing;
    // Gridstack calcule les positions de glisser-deposer par rapport au
    // haut de sa grille : entrer en edition avec le tableau defile
    // decalerait chaque prise du montant du defilement. On remonte donc
    // en haut avant d'activer les poignees.
    // Gridstack computes drag-and-drop positions relative to the top of
    // its grid: entering edit mode with the board scrolled would offset
    // every grab by the scroll amount. So we return to the top before
    // enabling the handles.
    if (editing) {
      const b = boardEl();
      if (b) b.scrollTop = 0;
    }
    document.body.classList.toggle("editing", editing);
    // Sortie d'edition : la veille peut de nouveau se declencher (1.189.0).
    // Leaving edit mode: the screen saver may trigger again.
    if (!editing) setTimeout(checkScreensaver, 0);
    /* Toutes les grilles doivent etre deverrouillees, pas seulement le
       plateau et les tiroirs. Les grilles de PAGES sont creees apres
       coup, une par page du mode tableau de bord : oubliees ici, elles
       restaient `staticGrid: true` en permanence et il devenait
       impossible de deplacer ou de redimensionner la moindre tuile sur
       une page 2 ou 3, sans le moindre message -- les poignees ne
       repondaient simplement pas.
       Every grid must be unlocked, not just the board and the drawers.
       The PAGE grids are created afterwards, one per dashboard mode
       page: left out here, they stayed `staticGrid: true` for good and
       it became impossible to move or resize any tile on a page 2 or 3,
       with no message at all -- the handles simply did not respond. */
    for (const g of allGrids()) g.setStatic(!editing);
    $("btnEdit").classList.toggle("active", editing);
    /* Les tuiles a grille interne (Formule 1, MotoGP) doivent savoir que
       l'edition commence ou finit : elles montrent alors les poignees de
       leurs blocs. Un evenement plutot qu'un appel a chaque tuile : une
       tuile ajoutee demain n'aura rien a declarer ici.
       Tiles with an inner grid must know edit mode started or ended. An
       event rather than a call per tile: a tile added tomorrow has
       nothing to register here. */
    try { document.dispatchEvent(new CustomEvent("piboard:editing", { detail: { editing } })); } catch (e) { /* noop */ }
    // Barre visible en permanence pendant l'edition ; minuterie au retour
    // Toolbar stays visible while editing; timer re-armed on exit
    showDockBar(true);
  }

  /* ---------- Dock ---------- */

  let dockTimer = null;

  function showDockBar(show) {
    $("dockBar").hidden = !show;
    $("dockTab").style.visibility = show ? "hidden" : "visible";
    clearTimeout(dockTimer);
    if (show && !editing) {
      dockTimer = setTimeout(() => showDockBar(false), 20000);
    }
  }

  /* ---------- Parametres globaux / global settings ---------- */

  let pendingCity = null; // { name, lat, lon } choisi mais pas encore enregistre

  function cityCurrentLabel() {
    const name = pendingCity ? pendingCity.name : settings.cityName;
    return name ? i18n.t("settings.city.current") + " " + name : "";
  }

  /* ---------- Integration a l'application de bureau / desktop app integration ----------
     Le tableau de bord est servi par le meme serveur Express dans les
     deux cas : rien ne distingue a priori une fenetre de l'application
     Windows d'un onglet de navigateur ouvert sur le Pi. On interroge
     donc le serveur, qui sait si un processus Electron s'est enregistre
     aupres de lui. Les reglages qui n'ont de sens que sur le bureau
     restent masques partout ailleurs.
     The dashboard is served by the same Express server in both cases:
     nothing inherently distinguishes a Windows application window from a
     browser tab opened on the Pi. We therefore ask the server, which
     knows whether an Electron process registered itself with it.
     Settings that only make sense on the desktop stay hidden everywhere
     else. */
  let appIntegration = { desktopApp: false, autoStart: { supported: false, enabled: false } };

  async function refreshAppIntegration() {
    try {
      const r = await fetch("/api/system/app-integration");
      if (!r.ok) return;
      appIntegration = await r.json();
    } catch (e) {
      // Serveur plus ancien ou route indisponible : on reste sur les
      // valeurs par defaut, la section demeure simplement masquee.
      // Older server or route unavailable: we keep the defaults, the
      // section simply stays hidden.
    }
  }

  function fillDesktopAppForm() {
    const supported = !!(appIntegration.desktopApp && appIntegration.autoStart && appIntegration.autoStart.supported);
    $("secDesktopApp").hidden = !supported;
    $("setAutoStart").checked = supported && !!appIntegration.autoStart.enabled;
    $("setImmersive").checked = !!settings.immersive;
  }

  /* ---------- Outils multimedias facultatifs / optional media tools ----------
     ffmpeg et VLC ne servent qu'a la tuile IPTV : rattraper un son
     AC3/DTS inaudible, et relayer les chaines en direct qui refusent
     une connexion directe. Ils ne sont pas installes avec PiBoard
     (plusieurs centaines de Mo pour une fonction que la plupart des
     installations n'utilisent pas), d'ou cette section qui dit ou on en
     est et propose de les ajouter apres coup.

     Le bouton n'apparait que si le serveur declare pouvoir installer
     (`canInstall` : Linux + application de bureau + requete locale).
     Partout ailleurs -- Windows, macOS, Raspberry Pi en kiosque,
     navigateur distant -- on affiche la commande a taper, qui depend du
     systeme et vient donc du serveur.

     ffmpeg and VLC only serve the IPTV tile: fixing inaudible AC3/DTS
     sound, and relaying live channels that refuse a direct connection.
     They are not installed with PiBoard (several hundred MB for a
     feature most installations do not use), hence this section saying
     where things stand and offering to add them afterwards.

     The button only appears if the server declares it can install
     (`canInstall`: Linux + desktop application + local request).
     Everywhere else -- Windows, macOS, a kiosk Raspberry Pi, a remote
     browser -- the command to type is shown, which depends on the
     system and therefore comes from the server. */
  let mediaTools = null;

  async function refreshMediaTools() {
    try {
      const r = await fetch("/api/system/media-tools");
      if (!r.ok) return;
      mediaTools = await r.json();
    } catch (e) {
      // Serveur plus ancien : la section reste sur son etat precedent.
      // Older server: the section keeps its previous state.
    }
  }

  function fillMediaToolsForm() {
    const section = $("secMediaTools");
    if (!section) return;
    if (!mediaTools) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    const lang = settings.lang === "fr" ? "fr" : "en";
    let anyMissing = false;
    [["ffmpeg", "Ffmpeg"], ["vlc", "Vlc"]].forEach(([key, suffix]) => {
      const tool = (mediaTools.tools || {})[key] || {};
      const state = $("mediaState" + suffix);
      const button = $("mediaInstall" + suffix);
      if (state) {
        state.textContent = tool.installed
          ? i18n.t("settings.media.present")
          : i18n.t("settings.media.absent");
        state.classList.toggle("ok", !!tool.installed);
      }
      if (button) button.hidden = !!tool.installed || !mediaTools.canInstall;
      if (!tool.installed) anyMissing = true;
    });
    const hint = $("mediaToolsHint");
    if (hint) {
      if (!anyMissing) {
        hint.textContent = "";
        hint.hidden = true;
        const errorBox = $("mediaToolsError");
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }
        const openLogBtn = $("mediaOpenLog");
        if (openLogBtn) openLogBtn.hidden = true;
      } else if (mediaTools.canInstall) {
        /* Deux installations tres differentes derriere le meme bouton :
           un gestionnaire de paquets qui demande un mot de passe, ou un
           simple telechargement qui n'en demande aucun. Annoncer l'un
           pour l'autre laisserait attendre une fenetre qui ne vient
           jamais -- ou inquieter pour une elevation de privileges qui
           n'a pas lieu.
           Two very different installations behind one button. */
        hint.textContent = mediaTools.installMode === "download"
          ? i18n.t("settings.media.hint.download")
          : i18n.t("settings.media.hint.button");
        hint.hidden = false;
      } else {
        /* Commande a taper : on ne montre que celles des outils
           reellement absents, pour ne pas suggerer de reinstaller ce qui
           est deja la.
           Command to type: only the genuinely missing tools are shown,
           so as not to suggest reinstalling what is already there. */
        const commands = ["ffmpeg", "vlc"]
          .filter((key) => !(((mediaTools.tools || {})[key] || {}).installed))
          .map((key) => (((mediaTools.tools || {})[key] || {}).hint || {})[lang])
          .filter(Boolean);
        hint.textContent = i18n.t("settings.media.hint.manual") + " " + commands.join("  |  ");
        hint.hidden = false;
      }
    }
  }

  async function installMediaTool(tool, button) {
    const label = button.textContent;
    const errorBox = $("mediaToolsError");
    if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }
    const openLogBtn = $("mediaOpenLog");
    if (openLogBtn) openLogBtn.hidden = true;
    button.disabled = true;
    button.textContent = i18n.t("settings.media.installing");
    let result = null;
    try {
      const r = await fetch("/api/system/media-tools/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool })
      });
      result = await r.json();
    } catch (e) {
      result = { ok: false, reason: "failed" };
    }
    button.disabled = false;
    button.textContent = label;
    await refreshMediaTools();
    fillMediaToolsForm();
    /* « ok » seul ne suffit plus (1.140.2) : si le serveur dit avoir
       installe mais que l'outil reste introuvable, c'est un echec, et il
       se dit -- c'est exactement ce silence qui masquait la panne.
       "ok" alone no longer suffices: installed-but-still-missing is a
       failure, and is reported as such. */
    if (result && result.ok && result.installed !== false) return;
    if (result && result.ok) result = { ok: false, reason: "still-missing" };
    /* Une annulation de la fenetre de mot de passe n'est pas une panne :
       on ne montre alors aucun message d'erreur, l'etat inchange suffit.
       Cancelling the password window is not a failure: no error message
       is shown then, the unchanged state says enough. */
    const reason = result && result.reason;
    if (reason === "cancelled") return;
    if (errorBox) {
      errorBox.hidden = false;
      /* Chaque motif appelle une conduite DIFFERENTE, et les confondre
         enverrait l'utilisateur sur une fausse piste : « pas encore
         publie » ne se corrige pas de son cote et ne doit pas lui faire
         verifier sa connexion, la ou un echec de telechargement, lui,
         se retente.
         Each reason calls for a DIFFERENT course of action. */
      const messages = {
        "no-auth-agent": "settings.media.error.noauth",
        "not-published": "settings.media.error.notPublished",
        "download-failed": "settings.media.error.download",
        "extract-failed": "settings.media.error.extract",
        "verify-failed": "settings.media.error.verify",
        "checksum-failed": "settings.media.error.checksum",
        "mount-failed": "settings.media.error.mount",
        "signature-failed": "settings.media.error.signature",
        "copy-failed": "settings.media.error.copy"
      };
      errorBox.textContent = i18n.t(messages[reason] || "settings.media.error");
      if (openLogBtn) openLogBtn.hidden = !(mediaTools && mediaTools.canOpenLog);
      /* Le detail technique (sortie de curl, de ditto...) reste dans la
         console et le journal du serveur, pas dans le message.
         Technical detail stays in the console and server log. */
      if (result && result.detail) console.warn("[piboard] media install", tool, reason, result.detail);
    }
  }

  /* ---------- Abonnements presse / press subscriptions (1.141.0) ----------
     Voir server/pressAccess.js. La section n'apparait que dans
     l'application de bureau, seule a posseder un navigateur integre ;
     depuis un autre appareil, la liste se lit mais ne se modifie pas.
     Pendant qu'une fenetre de connexion est ouverte, l'etat est relu
     toutes les 3 s : l'utilisateur voit la session apparaitre des qu'il
     s'est connecte, sans rouvrir les reglages.
     See server/pressAccess.js. Desktop app only; from another device the
     list is read-only. While a login window is open, the state is
     re-read every 3 s. */
  let pressData = null;
  let pressPoll = null;

  async function refreshPress() {
    try {
      const r = await fetch("/api/press", { cache: "no-store" });
      if (!r.ok) return;
      pressData = await r.json();
    } catch (e) { /* serveur plus ancien / older server */ }
  }

  function pressDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString(settings.lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function pressStateText(a) {
    if (a.lastRead && a.lastRead.full === true) {
      return { cls: "ok", text: i18n.t("press.state.confirmed").replace("{date}", pressDate(a.lastRead.at)) };
    }
    if (a.lastRead && a.lastRead.full === false && a.cookies) {
      return { cls: "warn", text: i18n.t("press.state.expired") };
    }
    if (a.cookies) {
      return { cls: "", text: i18n.t("press.state.saved") + (a.expires ? " " + i18n.t("press.state.until").replace("{date}", pressDate(a.expires)) : "") };
    }
    return { cls: "", text: i18n.t("press.state.none") };
  }

  function fillPressForm() {
    const section = $("secPress");
    if (!section) return;
    if (!pressData || !pressData.supported) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    const manage = !!pressData.canManage;
    const list = $("pressList");
    list.innerHTML = "";
    (pressData.accounts || []).forEach((a) => {
      const row = document.createElement("div");
      row.className = "press-row";
      const st = pressStateText(a);
      row.innerHTML = '<span class="press-name"></span><span class="press-domain"></span>' +
        '<span class="press-state"></span><span class="press-actions"></span>';
      row.querySelector(".press-name").textContent = a.name;
      row.querySelector(".press-domain").textContent = a.domain;
      const stateEl = row.querySelector(".press-state");
      stateEl.textContent = st.text;
      if (st.cls) stateEl.classList.add(st.cls);
      if (manage) {
        const actions = row.querySelector(".press-actions");
        const mk = (key, act) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn small";
          b.textContent = i18n.t(key);
          b.addEventListener("click", () => pressAction(a.domain, act));
          actions.appendChild(b);
        };
        mk(a.cookies ? "press.relogin" : "press.login", "login");
        if (a.cookies) mk("press.logout", "logout");
        mk("press.remove", "remove");
      }
      list.appendChild(row);
    });
    if (!(pressData.accounts || []).length) {
      const empty = document.createElement("small");
      empty.className = "field-hint";
      empty.textContent = i18n.t("press.empty");
      list.appendChild(empty);
    }
    $("pressAddRow").hidden = !manage;
    $("pressRemoteHint").hidden = manage;
    if (manage) {
      const sel = $("pressPreset");
      const current = sel.value;
      const taken = new Set((pressData.accounts || []).map((a) => a.domain));
      sel.innerHTML = "";
      (pressData.presets || []).filter((p) => !taken.has(p.domain)).forEach((p) => {
        const o = document.createElement("option");
        o.value = p.domain;
        o.textContent = p.name + " (" + p.domain + ")";
        sel.appendChild(o);
      });
      const other = document.createElement("option");
      other.value = "__other";
      other.textContent = i18n.t("press.other");
      sel.appendChild(other);
      if ([...sel.options].some((o) => o.value === current)) sel.value = current;
      $("pressCustom").hidden = sel.value !== "__other";
    }
    // Relecture tant qu'une fenetre de connexion est ouverte, et tant
    // que les reglages sont affiches. Re-read while a login window is
    // open and the settings are shown.
    clearTimeout(pressPoll);
    if (pressData.loginOpen && !$("settingsModal").hidden) {
      pressPoll = setTimeout(() => refreshPress().then(fillPressForm), 3000);
    }
  }

  function pressError(key) {
    const el = $("pressError");
    if (!el) return;
    el.hidden = !key;
    el.textContent = key ? i18n.t(key) : "";
  }

  async function pressAction(domain, act) {
    pressError(null);
    const enc = encodeURIComponent(domain);
    const req = act === "remove"
      ? { url: "/api/press/" + enc, method: "DELETE" }
      : { url: "/api/press/" + enc + "/" + act, method: "POST" };
    try {
      const r = await fetch(req.url, { method: req.method });
      if (!r.ok) pressError("press.error");
    } catch (e) {
      pressError("press.error");
    }
    await refreshPress();
    fillPressForm();
  }

  async function pressAdd() {
    pressError(null);
    const sel = $("pressPreset");
    const domain = sel.value === "__other" ? $("pressCustom").value : sel.value;
    try {
      const r = await fetch("/api/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain })
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body.ok) {
        pressError(body && body.reason === "invalid-domain" ? "press.error.domain" : "press.error");
        return;
      }
      $("pressCustom").value = "";
    } catch (e) {
      pressError("press.error");
    }
    await refreshPress();
    fillPressForm();
  }

  /* ---------- Affichage immersif / immersive display ----------
     Plein ecran veritable de l'application de bureau : ni barre de
     titre, ni barre des taches Windows. La fenetre elle-meme ne peut
     etre commandee que par le processus principal Electron, d'ou l'aller
     -retour par le serveur (meme chemin que le lancement au demarrage).

     Le mode n'est demande qu'en mode tableau de bord : en mode
     classique, la barre d'outils et les tiroirs supposent une fenetre
     ordinaire, et masquer sa barre de titre n'apporterait rien.

     L'etat REEL de la fenetre est la reponse du serveur, pas le
     souhait : si Electron n'est pas la (navigateur, Raspberry Pi), la
     classe n'est pas posee et la barre de fenetre interne n'apparait
     jamais -- il n'y a alors rien a remplacer.

     True full screen for the desktop application: no title bar, no
     Windows taskbar. The window itself can only be commanded by the
     Electron main process, hence the round trip through the server (the
     same path as launch at startup).
     The mode is only requested in dashboard mode: in classic mode the
     toolbar and drawers assume an ordinary window, and hiding its title
     bar would bring nothing.
     The window's REAL state is the server's answer, not the wish: if
     Electron is not there (browser, Raspberry Pi) the class is not set
     and the in-app window bar never appears -- there is then nothing to
     replace. */
  let immersiveApplied = null;

  async function requestImmersive(enabled) {
    if (!appIntegration.desktopApp) return false;
    try {
      const r = await fetch("/api/system/immersive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !!enabled })
      });
      if (!r.ok) return false;
      const res = await r.json();
      const on = !!(res.supported && res.enabled);
      document.body.classList.toggle("immersive", on);
      if (!on) document.body.classList.remove("win-open");
      return on;
    } catch (e) {
      // Serveur plus ancien ou route absente : on reste en fenetre
      // ordinaire, ce qui est toujours utilisable.
      // Older server or missing route: we stay in an ordinary window,
      // which is always usable.
      return false;
    }
  }

  function applyImmersive() {
    const wanted = !!(appIntegration.desktopApp && settings && settings.immersive && dashboardMode());
    // Sans ce garde-fou, chaque rendu de disposition renverrait la meme
    // demande a Electron, qui refait alors une transition de plein ecran
    // visible a l'ecran. Without this guard every layout render would
    // send the same request to Electron, which then replays a full
    // screen transition, visible on screen.
    if (immersiveApplied === wanted) return;
    immersiveApplied = wanted;
    requestImmersive(wanted);
  }

  /* Sortie manuelle par la barre de fenetre : on repasse en fenetre sans
     toucher au reglage enregistre. Le choix est delibere -- on quitte le
     plein ecran pour faire autre chose sur le PC, pas pour renoncer au
     mode immersif, qui revient au prochain demarrage.
     Manual exit through the window bar: we go back to a window without
     touching the saved setting. The choice is deliberate -- one leaves
     full screen to do something else on the PC, not to give up immersive
     mode, which comes back on the next startup. */
  async function leaveImmersive() {
    immersiveApplied = false;
    await requestImmersive(false);
  }

  /* ---------- Mise a jour automatique du serveur / server self-update ----------
     Raspberry Pi et Linux uniquement (le serveur dit s'il le supporte :
     sous Windows, c'est electron-updater qui s'en charge et la section
     reste masquee). Trois surfaces :
       - la section "Mises a jour" des reglages generaux : etat, bouton
         de verification, bouton d'installation ;
       - un bandeau discret en haut de l'ecran quand une version est
         disponible -- l'equivalent kiosque de la boite de dialogue
         Windows, refermable pour la session ("Plus tard") ;
       - une fenetre de progression, qui attend ensuite le retour du
         serveur et recharge la page toute seule.
     Le serveur pousse ses changements d'etat par SSE ("update"), ce qui
     permet a un kiosque sans clavier de se recharger de lui-meme quand
     la mise a jour a ete lancee depuis un autre appareil du reseau.

     Raspberry Pi and Linux only (the server says whether it supports
     it: on Windows electron-updater does the job and the section stays
     hidden). Three surfaces:
       - the "Updates" section of general settings: state, check button,
         install button;
       - a discreet banner at the top of the screen when a version is
         available -- the kiosk's equivalent of the Windows dialog,
         dismissable for the session ("Later");
       - a progress window, which then waits for the server to come back
         and reloads the page by itself.
     The server pushes its state changes over SSE ("update"), which lets
     a keyboard-less kiosk reload itself when the update was started from
     another device on the network. */
  let updateStatus = { supported: false, available: false, currentVersion: null, latestVersion: null, job: { phase: "idle", log: [] } };
  let updateDismissedVersion = null;   // "Plus tard" ne vaut que pour la session / "Later" only lasts the session
  let updateChecking = false;
  let updateMode = null;               // null | "confirm" | "progress" | "wait" | "error"
  let updatePollTimer = null;
  let updateWaitTimer = null;

  function tf(key, vars) {
    let text = i18n.t(key);
    for (const [k, v] of Object.entries(vars || {})) text = text.split("{" + k + "}").join(String(v));
    return text;
  }

  function updateBusy() {
    const ph = (updateStatus.job && updateStatus.job.phase) || "idle";
    return ["downloading", "extracting", "installing", "restarting"].includes(ph);
  }

  async function refreshUpdateStatus() {
    try {
      const r = await fetch("/api/update/status", { cache: "no-store" });
      if (!r.ok) return;
      updateStatus = await r.json();
    } catch (e) {
      // Serveur plus ancien : la section reste masquee / older server: section stays hidden
      return;
    }
    renderUpdateState();
  }

  function renderUpdateState() {
    const st = updateStatus;
    /* Le choix du niveau de mise a jour reste TOUJOURS visible : c'est
       un reglage de l'utilisateur, applique aussi bien par le serveur
       (Raspberry Pi / Linux) que par l'application de bureau Windows via
       electron-updater. Seuls les boutons de verification et
       d'installation, qui n'ont de sens que si le serveur gere ses
       propres mises a jour, suivent l'etat "supported".
       C'etait le defaut de la 1.85.0 : toute la section etait masquee
       des que le serveur ne se mettait pas a jour lui-meme, et le
       selecteur de canal devenait donc invisible dans l'application de
       bureau -- alors meme qu'il la concerne.
       The update level choice stays ALWAYS visible: it is a user
       setting, applied both by the server (Raspberry Pi / Linux) and by
       the Windows desktop application through electron-updater. Only the
       check and install buttons, which only make sense if the server
       handles its own updates, follow the "supported" state.
       That was 1.85.0's flaw: the whole section was hidden as soon as
       the server did not update itself, so the channel selector became
       invisible in the desktop application -- the very place it applies
       to. */
    const sup = !!st.supported;
    $("updServerControls").hidden = !sup;
    // Le bouton d'installation n'a de sens que si le serveur installe
    // lui-meme : dans l'application de bureau, c'est electron-updater qui
    // s'en charge apres sa propre boite de dialogue.
    // The install button only makes sense if the server installs by
    // itself: in the desktop application, electron-updater does it after
    // its own dialog.
    $("updApplyBtn").hidden = true;
    $("updServerHint").hidden = !sup;
    $("updDesktopHint").hidden = sup;

    /* Bandeau : uniquement hors installation, et pas apres un "Plus tard"
       sur cette meme version. Banner: only outside an install, and not
       after a "Later" on this very version. */
    const showBanner = sup && st.available && st.latestVersion !== updateDismissedVersion && !updateBusy() && updateMode === null;
    $("updateBanner").hidden = !showBanner;
    if (showBanner) {
      // Une pre-version est annoncee comme telle des le bandeau : on ne
      // decouvre pas apres coup qu'on installe une version d'essai.
      // A pre-release is announced as such from the banner on: one does
      // not find out afterwards that a trial version is being installed.
      $("updateBannerText").textContent = tf("update.available", { v: "v" + st.latestVersion })
        + (st.prerelease ? " (" + i18n.t("update.prerelease") + ")" : "");
    }

    if (!sup) return;
    let text;
    if (updateChecking) text = i18n.t("update.checking");
    else if (updateBusy()) text = i18n.t("update.inProgress");
    else if (st.available) {
      text = tf("update.available", { v: "v" + st.latestVersion })
        + (st.prerelease ? " (" + i18n.t("update.prerelease") + ")" : "");
    }
    else if (st.checkError) {
      const why = st.checkError === "no-release" ? i18n.t("update.checkFailed.noRelease") : st.checkError;
      text = tf("update.checkFailed", { e: why });
    } else if (st.checkedAt) {
      /* La version vue chez GitHub est nommee, pas seulement « a jour ».
         Deux etats etaient jusqu'ici indiscernables : PiBoard est
         reellement a jour, et GitHub ne montre pas les versions plus
         recentes (c'etait le cas des releases restees en brouillon,
         invisibles a l'API). Voir « la derniere version publiee est
         v1.94.3 » alors qu'on en attendait une plus haute designe le
         probleme du premier coup d'oeil.
         The version seen at GitHub is named, not merely "up to date".
         Two states were indistinguishable until now: PiBoard really is
         up to date, and GitHub does not show the newer versions (the
         case with releases left as drafts, invisible to the API).
         Seeing "the latest published version is v1.94.3" when a higher
         one was expected points at the problem at first glance. */
      text = st.latestVersion
        ? tf("update.upToDateAt", { v: "v" + st.latestVersion })
        : i18n.t("update.upToDate");
    }
    else text = i18n.t("update.neverChecked");
    $("updStatusText").textContent = text;

    const meta = [tf("update.installed", { v: "v" + (st.currentVersion || "?") })];
    if (st.checkedAt) {
      const d = new Date(st.checkedAt);
      meta.push(tf("update.lastCheck", { t: d.toLocaleString(i18n.lang === "fr" ? "fr-FR" : "en-GB", { dateStyle: "short", timeStyle: "short" }) }));
    }
    $("updMetaText").textContent = meta.join(" — ");

    const applyBtn = $("updApplyBtn");
    applyBtn.hidden = !(st.available && !updateBusy());
    applyBtn.textContent = tf("update.install", { v: "v" + st.latestVersion });
    $("updCheckBtn").disabled = updateChecking || updateBusy();
  }

  async function checkForUpdatesNow() {
    /* Application de bureau : le serveur ne gere pas ses mises a jour,
       c'est electron-updater qui cherche et qui affiche sa propre boite
       de dialogue. Le bouton doit donc l'appeler, sinon il ne ferait
       rien du tout la ou il est pourtant le seul chemin vers une
       verification manuelle depuis l'interface.
       Desktop application: the server does not handle its own updates,
       electron-updater does the looking and shows its own dialog. The
       button must therefore call it, otherwise it would do nothing at
       all where it is nonetheless the only path to a manual check from
       the interface. */
    if (!updateStatus.supported) {
      const btn = $("updCheckBtn");
      btn.disabled = true;
      try {
        await fetch("/api/update/check-desktop", { method: "POST" });
      } catch (e) {
        // La boite de dialogue d'electron-updater rapporte elle-meme
        // l'echec ; rien a afficher ici.
        // electron-updater's own dialog reports the failure; nothing to
        // show here.
      }
      btn.disabled = false;
      return;
    }
    if (updateChecking || updateBusy()) return;
    updateChecking = true;
    renderUpdateState();
    try {
      const r = await fetch("/api/update/check", { method: "POST" });
      if (r.ok) updateStatus = await r.json();
    } catch (e) {
      // L'etat precedent reste affiche / previous state stays shown
    }
    updateChecking = false;
    // Une verification manuelle re-propose la version, meme apres un
    // "Plus tard". A manual check offers the version again, even after a
    // "Later".
    updateDismissedVersion = null;
    renderUpdateState();
  }

  function dismissUpdateBanner() {
    updateDismissedVersion = updateStatus.latestVersion;
    $("updateBanner").hidden = true;
  }

  function setUpdateMode(mode) {
    updateMode = mode;
    const confirm = mode === "confirm";
    $("updConfirm").hidden = !confirm;
    $("updProgress").hidden = confirm;
    $("updCancelBtn").hidden = !confirm;
    $("updGoBtn").hidden = !confirm;
    $("updRetryBtn").hidden = mode !== "error";
    $("updCloseBtn").hidden = !(mode === "error" || mode === "wait-failed");
    $("updateModalClose").hidden = (mode === "progress" || mode === "wait");
  }

  function openUpdateModal() {
    const st = updateStatus;
    if (!st.available) return;
    $("updateBanner").hidden = true;
    $("updConfirmText").textContent = tf("update.confirm.text", { v: "v" + st.latestVersion, c: "v" + st.currentVersion })
      + (st.prerelease ? " " + i18n.t("update.confirm.prerelease") : "");
    $("updNotesWrap").hidden = !st.notes;
    $("updNotes").textContent = st.notes || "";
    $("updLog").textContent = "";
    $("updBarFill").style.width = "0%";
    $("updBarFill").classList.remove("indeterminate");
    setUpdateMode(updateBusy() ? "progress" : "confirm");
    $("updateModal").hidden = false;
    if (updateBusy()) startUpdatePolling();
  }

  function closeUpdateModal() {
    $("updateModal").hidden = true;
    stopUpdatePolling();
    // Un job en cours continue cote serveur ; on garde l'etat visible
    // dans les reglages et on se fie au SSE pour le recharge final.
    // A running job goes on server-side; state stays visible in settings
    // and SSE is relied upon for the final reload.
    updateMode = null;
    renderUpdateState();
  }

  async function startUpdate() {
    setUpdateMode("progress");
    $("updPhaseText").textContent = tf("update.phase.downloading", { v: "v" + updateStatus.latestVersion });
    try {
      const r = await fetch("/api/update/apply", { method: "POST" });
      const body = await r.json().catch(() => null);
      if (body && body.job) updateStatus = body;
      if (!r.ok && r.status !== 409) {
        showUpdateError((body && body.error) || ("HTTP " + r.status), false);
        return;
      }
    } catch (e) {
      showUpdateError(String(e.message || e), false);
      return;
    }
    startUpdatePolling();
  }

  function startUpdatePolling() {
    stopUpdatePolling();
    const tick = async () => {
      try {
        const r = await fetch("/api/update/status", { cache: "no-store" });
        if (r.ok) updateStatus = await r.json();
      } catch (e) {
        // Le serveur redemarre peut-etre deja / the server may already be restarting
        if (updateStatus.job && updateStatus.job.phase === "restarting") { stopUpdatePolling(); waitForServerRestart(false); return; }
      }
      renderUpdateProgress();
    };
    updatePollTimer = setInterval(tick, 700);
    tick();
  }

  function stopUpdatePolling() {
    if (updatePollTimer) clearInterval(updatePollTimer);
    updatePollTimer = null;
  }

  function renderUpdateProgress() {
    const job = updateStatus.job || {};
    const fill = $("updBarFill");
    let text = "";
    if (job.phase === "downloading") {
      text = tf("update.phase.downloading", { v: "v" + job.version });
      const p = job.progress;
      if (p && p.total) { fill.classList.remove("indeterminate"); fill.style.width = Math.min(100, Math.round(100 * p.bytes / p.total)) + "%"; }
      else fill.classList.add("indeterminate");
      if (p && p.bytes) text += " " + (p.bytes / 1048576).toFixed(1) + " Mo";
    } else if (job.phase === "extracting" || job.phase === "installing") {
      text = i18n.t("update.phase." + job.phase);
      fill.classList.add("indeterminate");
    } else if (job.phase === "restarting") {
      fill.classList.remove("indeterminate");
      fill.style.width = "100%";
      stopUpdatePolling();
      waitForServerRestart(false);
      return;
    } else if (job.phase === "error") {
      stopUpdatePolling();
      showUpdateError(job.error, !!job.rolledBack);
      return;
    }
    $("updPhaseText").textContent = text;
    $("updLog").textContent = (job.log || []).slice(-15).join("\n");
    $("updLog").scrollTop = $("updLog").scrollHeight;
  }

  function showUpdateError(message, rolledBack) {
    setUpdateMode("error");
    $("updateModal").hidden = false;
    $("updBarFill").classList.remove("indeterminate");
    $("updPhaseText").textContent = tf("update.phase.error", { e: message || "?" })
      + (rolledBack ? " " + i18n.t("update.phase.rolledBack") : "");
    $("updLog").textContent = ((updateStatus.job && updateStatus.job.log) || []).slice(-15).join("\n");
    renderUpdateState();
  }

  /* Attente du retour du serveur apres la coupure volontaire. La version
     doit CHANGER : c'est la preuve que le nouveau code tourne. Un serveur
     qui revient avec la meme version n'a pas ete redemarre (lancement a
     la main sans superviseur, par exemple) et l'utilisateur doit le
     savoir plutot que de voir la page se recharger sur l'ancien code.
     `silent` : declenche par le SSE sur un affichage qui n'a pas lance
     la mise a jour (kiosque mural) -- pas de fenetre, juste le
     rechargement final.
     Waiting for the server after its deliberate shutdown. The version
     must CHANGE: that's the proof the new code is running. A server that
     comes back with the same version was not restarted (manual launch
     without a supervisor, for instance) and the user must know rather
     than see the page reload on the old code. `silent`: triggered by SSE
     on a display that didn't start the update (wall kiosk) -- no window,
     just the final reload. */
  function waitForServerRestart(silent) {
    if (updateWaitTimer) return;
    if (!silent) {
      setUpdateMode("wait");
      $("updateModal").hidden = false;
    }
    const oldVersion = updateStatus.currentVersion;
    const target = updateStatus.job && updateStatus.job.version;
    const started = Date.now();
    let sawDown = false;
    const MAX_S = 180;
    const finish = (text) => {
      clearInterval(updateWaitTimer); updateWaitTimer = null;
      if (!silent) { setUpdateMode("wait-failed"); $("updPhaseText").textContent = text; }
    };
    updateWaitTimer = setInterval(async () => {
      const elapsed = Math.round((Date.now() - started) / 1000);
      if (!silent) $("updPhaseText").textContent = tf("update.waiting", { s: elapsed });
      let version = null;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (r.ok) version = (await r.json()).version || null;
      } catch (e) {
        sawDown = true;
      }
      if (version && version !== oldVersion) {
        clearInterval(updateWaitTimer); updateWaitTimer = null;
        if (!silent) $("updPhaseText").textContent = tf("update.reloading", { v: "v" + (target || version) });
        setTimeout(() => location.reload(), 800);
        return;
      }
      if (version && version === oldVersion && (sawDown || elapsed > 40)) {
        finish(tf("update.sameVersion", { v: "v" + version }));
        return;
      }
      if (elapsed >= MAX_S) finish(tf("update.noReturn", { s: MAX_S }));
    }, 1500);
  }

  /* ---------- Editeur de pages (reglages generaux) / pages editor ----------
     Il agit directement sur les pages en memoire, puis enregistre : les
     pages portent des tuiles montees, il n'est donc pas possible de les
     reconstruire depuis un formulaire au moment de valider sans tout
     demonter. Chaque modification est appliquee immediatement, comme le
     redimensionnement d'un tiroir.
     It acts directly on the in-memory pages, then saves: pages carry
     mounted tiles, so they cannot be rebuilt from a form at validation
     time without tearing everything down. Every change is applied
     immediately, like resizing a drawer. */
  /* Le panneau de reglages garde EXACTEMENT la meme disposition dans les
     deux modes d'affichage. Auparavant, l'editeur de pages apparaissait
     et disparaissait selon le mode : les sections suivantes se
     decalaient, et l'on croyait avoir perdu une option en changeant de
     mode. Les deux sections concernees -- tiroirs et pages -- restent
     donc toujours visibles ET modifiables ; seule une note signale
     celle qui ne s'applique pas au mode courant, et son contenu est
     grise. Rien n'est perdu : ce qu'on y regle est conserve et
     reprendra effet au changement de mode.
     The settings panel keeps EXACTLY the same layout in both display
     modes. The pages editor used to appear and disappear with the mode:
     the following sections shifted, and one believed an option had been
     lost by switching. Both sections concerned -- drawers and pages --
     therefore stay visible AND editable at all times; only a note points
     out the one that does not apply to the current mode, and its content
     is dimmed. Nothing is lost: what is set there is kept and takes
     effect again when the mode changes. */
  function applySettingsModeNotes() {
    const dash = $("setDisplayMode").value === "dashboard";
    const mark = (el, inactive) => {
      if (!el) return;
      el.classList.toggle("section-inactive", inactive);
      const note = el.querySelector(".section-note");
      if (note) note.hidden = !inactive;
    };
    mark($("secDrawers"), dash);
    // La section « Mode d'affichage » contient le selecteur lui-meme, qui
    // reste evidemment actif : seul l'editeur de pages est grise.
    // The "Display mode" section holds the selector itself, which stays
    // active of course: only the pages editor is dimmed.
    const pagesBox = $("pagesEditor");
    if (pagesBox) {
      pagesBox.classList.toggle("section-inactive", !dash);
      const note = pagesBox.parentElement && pagesBox.parentElement.querySelector(".section-note");
      if (note) note.hidden = dash;
    }
  }

  function renderPagesEditor() {
    const box = $("pagesEditor");
    const list = $("pagesList");
    if (!box || !list) return;
    applySettingsModeNotes();

    const dirLabels = PAGE_DIRECTIONS.map((d) => [d, i18n.t("page.dir." + d)]);
    const fxLabels = PAGE_EFFECTS.map((f) => [f, i18n.t("page.fx." + f)]);
    list.innerHTML = "";
    for (let i = 0; i < pageCount(); i++) {
      const p = pageAt(i);
      const row = document.createElement("div");
      row.className = "page-row" + (i === 0 ? " page-main" : "");
      row.innerHTML = `
        <span class="page-row-num page-grip" data-role="grip" ${i > 0 ? 'draggable="true"' : ""}
              title="${escapeHtmlAttr(i18n.t(i > 0 ? "settings.pages.drag" : "settings.pages.mainFixed"))}">${i > 0 ? "&#8942;&#8942; " : ""}${i + 1}</span>
        <input type="text" data-role="name" value="${escapeHtmlAttr(p.name || "")}"
               placeholder="${escapeHtmlAttr(i18n.t("dash.page") + " " + (i + 1))}">
        <select data-role="dir">
          ${dirLabels.map(([v, l]) => `<option value="${v}" ${p.transition.direction === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <select data-role="fx">
          ${fxLabels.map(([v, l]) => `<option value="${v}" ${p.transition.effect === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <input type="number" class="page-dwell" data-role="dwell" min="3" max="3600" step="1"
               value="${p.dwellSeconds != null ? p.dwellSeconds : ""}"
               placeholder="${escapeHtmlAttr(String(autoAdvanceSeconds(i)))}"
               title="${escapeHtmlAttr(i18n.t("settings.pages.dwell"))}">
        <button type="button" class="btn small page-bg${normalizeBackground(p.background).image ? " has-bg" : ""}" data-role="bg"
                title="${escapeHtmlAttr(i18n.t(normalizeBackground(p.background).image ? "pagebg.btnHas" : "pagebg.btnNone"))}">&#9635;</button>
        <button type="button" class="btn small page-theme${p.themeIdRaw ? " has-theme" : ""}" data-role="theme"
                title="${escapeHtmlAttr(i18n.t("theme.pageBtn") + " : " + themeName(themeById(p.themeIdRaw)))}">&#9680;</button>
        <span class="page-move">
          <button type="button" class="btn small" data-role="up" ${i <= 1 ? "disabled" : ""}
                  title="${escapeHtmlAttr(i18n.t("settings.pages.up"))}">&#9650;</button>
          <button type="button" class="btn small" data-role="down" ${i === 0 || i >= pageCount() - 1 ? "disabled" : ""}
                  title="${escapeHtmlAttr(i18n.t("settings.pages.down"))}">&#9660;</button>
        </span>
        <button type="button" class="btn small page-dup" data-role="dup"
                title="${escapeHtmlAttr(i18n.t("settings.pages.duplicate"))}">&#10697;</button>
        <button type="button" class="btn small page-del" data-role="del"
                title="${escapeHtmlAttr(i18n.t("settings.pages.delete"))}">&times;</button>`;
      const target = i === 0 ? mainPage : pages[i - 1];
      row.querySelector("[data-role=name]").addEventListener("input", (e) => {
        target.name = e.target.value;
        renderPageIndicator();
        scheduleSave();
      });
      row.querySelector("[data-role=dir]").addEventListener("change", (e) => {
        target.transition = normalizeTransition({ direction: e.target.value, effect: target.transition.effect });
        scheduleSave();
      });
      row.querySelector("[data-role=fx]").addEventListener("change", (e) => {
        target.transition = normalizeTransition({ direction: target.transition.direction, effect: e.target.value });
        scheduleSave();
      });
      row.querySelector("[data-role=dwell]").addEventListener("change", (e) => {
        // Champ vide = la page suit la duree generale. Empty field = the
        // page follows the general duration.
        target.dwellSeconds = normalizeDwell(e.target.value);
        e.target.value = target.dwellSeconds != null ? target.dwellSeconds : "";
        scheduleAutoAdvance();
        scheduleSave();
      });
      onActivate(row.querySelector("[data-role=bg]"), () => openPageBackground(i));
      onActivate(row.querySelector("[data-role=theme]"), () => openThemePicker({ kind: "page", index: i }));
      if (i > 0) {
        onActivate(row.querySelector("[data-role=del]"), () => deletePage(i));
        onActivate(row.querySelector("[data-role=up]"), () => movePage(i, i - 1));
        onActivate(row.querySelector("[data-role=down]"), () => movePage(i, i + 1));
        wirePageDrag(row, i);
      }
      onActivate(row.querySelector("[data-role=dup]"), () => duplicatePage(i));
      list.appendChild(row);
    }
  }

  /* ---------- Fenetre du fond de page / page background window ----------
     Chaque modification est appliquee immediatement a la page visee et
     enregistree : on voit le resultat en reglant, plutot que d'avoir a
     valider pour decouvrir ce qu'on a fait -- le defaut exact qui avait
     ete signale sur le recadrage de la tuile Image.
     Every change is applied to the target page and saved immediately: one
     sees the result while adjusting, rather than having to validate to
     discover what was done -- the exact defect that had been reported on
     the Image tile's cropping. */
  let pageBgIndex = 0;

  function pageBgTarget() {
    return pageBgIndex === 0 ? mainPage : pages[pageBgIndex - 1];
  }

  function openPageBackground(index) {
    pageBgIndex = index;
    const target = pageBgTarget();
    if (!target) return;
    target.background = normalizeBackground(target.background);
    const p = pageAt(index);
    $("pageBgFor").textContent = (p && p.name) || (i18n.t("dash.page") + " " + (index + 1));

    const posSel = $("pageBgPosition");
    posSel.innerHTML = BG_POSITIONS.map((v) =>
      `<option value="${v}">${escapeHtmlAttr(i18n.t("pagebg.pos." + v.replace(" ", "-")))}</option>`).join("");
    posSel.value = target.background.position;
    $("pageBgMode").value = target.background.mode;
    $("pageBgDim").value = String(target.background.dim);
    $("pageBgFlipH").classList.toggle("active", !!target.background.flipH);
    $("pageBgFlipV").classList.toggle("active", !!target.background.flipV);
    $("pageBgRotate").value = String(target.background.rotate);

    $("pageBgModal").hidden = false;
    refreshPageBgList();
    refreshPageBgThemeHint();
  }

  function commitPageBackground(patch) {
    const target = pageBgTarget();
    if (!target) return;
    target.background = normalizeBackground(Object.assign({}, target.background, patch));
    applyPageBackground(pageBgIndex);
    refreshPageBgList();
    refreshPageBgThemeHint();
    // La liste des pages, derriere cette fenetre, porte le marqueur
    // "cette page a un fond" : il doit suivre le changement tout de
    // suite. The pages list, behind this window, carries the "this page
    // has a background" marker: it must follow the change at once.
    renderPagesEditor();
    scheduleSave();
  }



  /* ============================================================
     Selecteur de themes et editeur (1.111.0)
     ============================================================
     Le selecteur est ancre sur le cote et laisse le tableau visible :
     un clic sur un theme l'applique AUSSITOT a la cible, pour de vrai,
     mais en simple apercu -- rien n'est enregistre avant « Appliquer »,
     et « Annuler » rend l'etat d'avant. L'editeur fonctionne de meme :
     chaque retouche se voit en direct sur la cible.

     The picker is docked on the side and keeps the board visible:
     clicking a theme applies it AT ONCE to the target, for real, but as
     a mere preview -- nothing is saved before "Apply", and "Cancel"
     restores the previous state. The editor works the same way: every
     tweak shows live on the target. */
  const themeUi = {
    target: null,          // cible en cours / current target
    selected: undefined,   // id choisi (null = heriter) / chosen id (null = inherit)
    family: "all",
    mode: null,            // variante forcee pour l'apercu / variant forced for preview
    hiddenModals: [],
    editor: null           // { id, isPiboard, isNew, draft, variant }
  };

  function hideModalsForPreview() {
    themeUi.hiddenModals = ["settingsModal", "pageBgModal"].filter((id) => $(id) && !$(id).hidden);
    for (const id of themeUi.hiddenModals) $(id).hidden = true;
  }

  function restoreHiddenModals() {
    for (const id of themeUi.hiddenModals) $(id).hidden = false;
    themeUi.hiddenModals = [];
  }

  function targetBackgroundFile(target) {
    if (!target || target.kind !== "page") return "";
    const p = target.index === 0 ? mainPage : pages[target.index - 1];
    return p ? normalizeBackground(p.background).image : "";
  }

  function openThemePicker(target) {
    themeUi.target = target;
    themeUi.selected = targetThemeId(target);
    themeUi.mode = null;
    const matching = TH.findMatching(allThemes(), targetBackgroundFile(target));
    themeUi.family = matching.length ? "match" : "all";
    hideModalsForPreview();
    $("themeModal").hidden = false;
    $("themeFor").textContent = targetLabel(target);
    renderThemePicker();
  }

  function previewTheme() {
    const theme = themeUi.selected ? themeById(themeUi.selected) : null;
    themePreview = { target: themeUi.target, theme: themeUi.target.kind === "board" ? (theme || TH.piboardTheme(settings.colors)) : theme, mode: themeUi.mode };
    applyTheme();
  }

  function closeThemePicker(apply) {
    const target = themeUi.target;
    themePreview = null;
    if (apply && target) {
      const id = themeUi.selected || null;
      if (target.kind === "board") {
        settings.themeId = id || "piboard";
        apiPut("/api/settings", { themeId: settings.themeId }).catch((e) => console.error("[piboard] theme save failed", e));
      } else if (target.kind === "drawer") {
        drawerThemes[target.side] = id;
        scheduleSave();
      } else {
        const p = target.index === 0 ? mainPage : pages[target.index - 1];
        if (p) p.themeId = id;
        scheduleSave();
      }
    }
    applyTheme();
    $("themeModal").hidden = true;
    restoreHiddenModals();
    refreshThemeButtons();
  }

  /* Vignette : un mini tableau peint avec les jetons du theme.
     Thumbnail: a mini board painted with the theme's tokens. */
  function themeSwatchHtml(theme, mode) {
    const v = TH.variant(theme, mode);
    const st = theme.style;
    const r = Math.max(0, Math.round(st.radius / 3));
    const b = st.border ? Math.max(1, Math.round(st.border / 1.5)) : 0;
    const tile = (w) => `<span class="th-sw-tile" style="flex:${w};background:${v.tile};border:${b}px solid ${v.tileEdge};border-radius:${r}px">
        <i style="background:${v.text}"></i><i style="background:${v.muted};width:55%"></i>
        <em style="background:${v.accent}"></em></span>`;
    return `<span class="th-sw" style="background:${v.bg};font-family:${escapeHtmlAttr(TH.FONTS[st.font])}">
      <span class="th-sw-row">${tile(2)}${tile(1)}</span>
      <span class="th-sw-row">${tile(1)}${tile(1)}${tile(1)}</span>
      <span class="th-sw-aa" style="color:${v.text}">Aa</span></span>`;
  }

  function renderThemePicker() {
    const target = themeUi.target;
    const mode = themeUi.mode || resolvedMode();
    const themes = allThemes();
    const matching = TH.findMatching(themes, targetBackgroundFile(target));
    const families = ["all"].concat(matching.length ? ["match"] : [], TH.FAMILIES,
      userThemes().length ? ["user"] : []);
    $("themeFamilies").innerHTML = families.map((f) =>
      `<button type="button" class="chip${f === themeUi.family ? " active" : ""}" data-family="${f}">${escapeHtml(i18n.t("theme.family." + f))}</button>`
    ).join("");
    $("themeFamilies").querySelectorAll("[data-family]").forEach((el) => onActivate(el, () => {
      themeUi.family = el.dataset.family;
      renderThemePicker();
    }));

    let list = themes;
    if (themeUi.family === "match") list = matching;
    else if (themeUi.family === "user") list = themes.filter((t) => t.user);
    else if (themeUi.family !== "all") list = themes.filter((t) => t.families.includes(themeUi.family));

    const cards = [];
    if (target.kind !== "board") {
      const inherited = themeById(settings.themeId || "piboard") || TH.piboardTheme(settings.colors);
      cards.push(`<button type="button" class="th-card th-inherit${themeUi.selected == null ? " selected" : ""}" data-id="">
        ${themeSwatchHtml(inherited, mode)}
        <span class="th-name">${escapeHtml(i18n.t("theme.inherit"))}</span>
        <span class="th-meta">${escapeHtml(themeName(inherited))}</span></button>`);
    }
    for (const t of list) {
      const both = t.dark && t.light;
      const sel = (themeUi.selected || (target.kind === "board" ? "piboard" : null)) === t.id;
      cards.push(`<button type="button" class="th-card${sel ? " selected" : ""}" data-id="${escapeHtmlAttr(t.id)}">
        ${themeSwatchHtml(t, mode)}
        <span class="th-name">${escapeHtml(themeName(t))}</span>
        <span class="th-meta">${escapeHtml(both ? i18n.t("theme.dayNight") : i18n.t(TH.toneOf(t, mode) === "dark" ? "theme.fixedDark" : "theme.fixedLight"))}${t.user ? " \u00b7 " + escapeHtml(i18n.t("theme.mine")) : ""}</span></button>`);
    }
    $("themeGrid").innerHTML = cards.join("") || `<p class="field-hint">${escapeHtml(i18n.t("theme.none"))}</p>`;
    $("themeGrid").querySelectorAll(".th-card").forEach((el) => onActivate(el, () => {
      themeUi.selected = el.dataset.id || null;
      $("themeGrid").querySelectorAll(".th-card").forEach((c) => c.classList.toggle("selected", c === el));
      previewTheme();
      updateThemePickerButtons();
    }));
    $("themeModeDark").classList.toggle("active", mode === "dark");
    $("themeModeLight").classList.toggle("active", mode === "light");
    updateThemePickerButtons();
  }

  function updateThemePickerButtons() {
    const t = themeUi.selected ? themeById(themeUi.selected) : (themeUi.target.kind === "board" ? themeById("piboard") : null);
    $("themeEdit").disabled = !t || !(t.user || t.id === "piboard");
    $("themeDuplicate").disabled = !t;
    $("themeExport").disabled = !t;
    const sel = themeUi.selected || (themeUi.target.kind === "board" ? "piboard" : null);
    $("themeCurrent").textContent = i18n.t("theme.selected") + " " + (sel ? themeName(themeById(sel)) : i18n.t("theme.inherit"));
  }

  /* ---------- Editeur / editor ---------- */

  const EDIT_KEYS = ["bg", "tile", "tileEdge", "text", "muted", "faint", "accent", "onAccent", "fieldBg", "ok", "warn", "danger"];

  function plainTheme(t) {
    return {
      id: t.id, name: Object.assign({}, t.name),
      dark: t.dark ? Object.assign({}, t.dark) : null,
      light: t.light ? Object.assign({}, t.light) : null,
      style: Object.assign({}, t.style)
    };
  }

  function newUserId() {
    return "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  function openThemeEditor(source, how) {
    // how: "edit" | "duplicate" | "new" | "import"
    let draft = plainTheme(source);
    const isPiboard = how === "edit" && source.id === "piboard";
    if (how !== "edit") {
      draft.id = newUserId();
      if (how === "duplicate") {
        draft.name = { fr: themeName(source) + " (copie)", en: (source.name.en || themeName(source)) + " (copy)" };
      }
    }
    if (!draft.dark && !draft.light) draft.dark = TH.derive({}, "dark");
    themeUi.editor = {
      id: draft.id, isPiboard, isNew: how !== "edit", draft,
      variant: (themeUi.mode || resolvedMode()) === "light" && draft.light ? "light" : (draft.dark ? "dark" : "light")
    };
    $("themeModal").hidden = true;
    $("themeEditor").hidden = false;
    renderThemeEditor();
    previewDraft();
  }

  function draftTheme() {
    const e = themeUi.editor;
    return TH.build({ id: e.draft.id, name: e.draft.name, dark: e.draft.dark, light: e.draft.light, style: e.draft.style, user: !e.isPiboard });
  }

  function previewDraft() {
    const e = themeUi.editor;
    themePreview = { target: themeUi.target, theme: draftTheme(), mode: e.variant };
    applyTheme();
    renderReadability();
  }

  function renderThemeEditor() {
    const e = themeUi.editor;
    const d = e.draft;
    $("thEdName").value = themeName(d);
    $("thEdName").disabled = e.isPiboard;
    $("thEdVarDark").classList.toggle("active", e.variant === "dark");
    $("thEdVarLight").classList.toggle("active", e.variant === "light");
    const v = d[e.variant];
    $("thEdHasVariant").checked = !!v;
    $("thEdHasVariant").disabled = e.isPiboard || (!!v && !d[e.variant === "dark" ? "light" : "dark"]);
    $("thEdColors").hidden = !v;
    if (v) {
      $("thEdColors").innerHTML = EDIT_KEYS.map((k) => `
        <label class="th-ed-color"><input type="color" data-key="${k}" value="${escapeHtmlAttr(String(v[k]).slice(0, 7))}">
        <span>${escapeHtml(i18n.t("theme.token." + k))}</span></label>`).join("");
      $("thEdColors").querySelectorAll("input[type=color]").forEach((inp) => inp.addEventListener("input", () => {
        v[inp.dataset.key] = inp.value.toUpperCase();
        if (inp.dataset.key === "accent") {
          v.onAccent = TH.onColor(v.accent);
          const oa = $("thEdColors").querySelector('[data-key="onAccent"]');
          if (oa) oa.value = v.onAccent;
        }
        delete v.overlay;
        previewDraft();
      }));
    }
    $("thEdRadius").value = d.style.radius;
    $("thEdRadiusVal").textContent = d.style.radius + " px";
    $("thEdBorder").value = d.style.border;
    $("thEdBorderVal").textContent = d.style.border + " px";
    $("thEdFont").innerHTML = TH.FONT_KEYS.map((k) =>
      `<option value="${k}" ${d.style.font === k ? "selected" : ""} style="font-family:${escapeHtmlAttr(TH.FONTS[k])}">${escapeHtml(i18n.t("theme.font." + k))}</option>`).join("");
    $("thEdDelete").hidden = e.isNew || e.isPiboard;
    $("thEdReset").hidden = !e.isPiboard;
    renderThemeSample();
    renderReadability();
  }

  /* Echantillon des deux tuiles de mise en page dans l'editeur.

     POURQUOI IL EXISTE. L'apercu en direct du theme, c'est le tableau
     lui-meme -- ce qui est excellent, sauf pour les tuiles Texte et
     Horloge : on ne les voit que si la page ouverte en porte, et leurs
     nouvelles options d'accord au theme ne se jugent qu'une fois
     cochees sur une vraie tuile. Deviner l'effet d'une couleur d'accent
     sur un grand titre avant de l'appliquer n'etait pas raisonnable.

     Il ne REJOUE PAS les widgets : ce sont deux blocs de demonstration,
     a qui l'on pose les variables du brouillon en cours d'edition. Faire
     vivre deux vrais widgets dans une fenetre de reglages aurait
     demande de les instancier, de les faire tiquer et de les detruire a
     la fermeture -- beaucoup de machinerie, et un risque de fuite, pour
     montrer une couleur.

     Sample of the two layout tiles inside the editor. The theme's live
     preview is the board itself, which is excellent except for the Text
     and Clock tiles: they only show if the open page carries them, and
     their new theme-matching options can only be judged once ticked.
     It does NOT re-run the widgets: two demonstration blocks, handed
     the draft's variables. Running two real widgets inside a settings
     window would have meant instantiating, ticking and destroying them
     -- much machinery, and a leak risk, to show a colour. */
  function renderThemeSample() {
    const host = $("thEdSample");
    if (!host) return;
    const e = themeUi.editor;
    const variant = TH.variant(draftTheme(), e.variant);
    if (!variant) { host.hidden = true; return; }
    host.hidden = false;

    const vars = TH.toCssVars(variant, draftTheme().style);
    host.style.cssText = "";
    for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);

    /* Le fond de l'horloge reprend EXACTEMENT le calcul du widget (voir
       bgColorFor dans widgets/clock/widget.js) : la couleur de tuile du
       theme, eclaircie le jour et assombrie la nuit de la meme fraction.
       Un echantillon qui ne montrerait pas la vraie teinte ne servirait
       a rien -- ou pire, induirait en erreur.
       The clock's background reuses EXACTLY the widget's calculation. */
    const clock = $("thEdSampleClock");
    if (clock) {
      const isDay = e.variant === "light";
      const rgb = hexToRgbTriplet(variant.tile);
      if (rgb) {
        const target = isDay ? 255 : 0;
        const shaded = rgb.map((c) => Math.round(c + (target - c) * 0.12));
        clock.style.backgroundColor = `rgb(${shaded.join(", ")})`;
        const lum = (0.2126 * shaded[0] + 0.7152 * shaded[1] + 0.0722 * shaded[2]) / 255;
        clock.style.color = lum < 0.5 ? "#F3F5FA" : "#1B1F2A";
      }
    }
  }

  function hexToRgbTriplet(hex) {
    const c = String(hex || "").replace("#", "");
    if (c.length !== 6) return null;
    const out = [0, 2, 4].map((i) => parseInt(c.substr(i, 2), 16));
    return out.every((n) => Number.isFinite(n)) ? out : null;
  }

  function renderReadability() {
    const e = themeUi.editor;
    if (!e) return;
    const t = draftTheme();
    const out = [];
    let blocking = false;
    for (const mode of ["dark", "light"]) {
      if (!t[mode]) continue;
      for (const is of TH.checkReadability(t[mode])) {
        if (is.level === "error") blocking = true;
        out.push(`<li class="th-issue th-${is.level}">${escapeHtml(i18n.t("theme.variant." + mode))} \u2014 ${escapeHtml(i18n.t("theme.check." + is.id))}
          <span>${is.ratio} : 1 (${escapeHtml(i18n.t("theme.check.min"))} ${is.min})</span></li>`);
      }
    }
    $("thEdChecks").innerHTML = out.length ? out.join("")
      : `<li class="th-issue th-good">${escapeHtml(i18n.t("theme.check.allGood"))}</li>`;
    $("thEdSave").disabled = blocking;
    $("thEdFix").disabled = !out.length;
    $("thEdSaveHint").hidden = !blocking;
  }

  function closeThemeEditor(saved) {
    $("themeEditor").hidden = true;
    const e = themeUi.editor;
    themeUi.editor = null;
    if (saved && e) themeUi.selected = e.isPiboard ? (themeUi.target.kind === "board" ? "piboard" : "piboard") : e.id;
    $("themeModal").hidden = false;
    renderThemePicker();
    previewTheme();
  }

  async function saveThemeEditor() {
    const e = themeUi.editor;
    const t = draftTheme();
    // Le voile est toujours recalcule : il n'est pas editable.
    // The overlay is always recomputed: it is not editable.
    const clean = (v) => { if (!v) return null; const o = Object.assign({}, v); delete o.overlay; return o; };
    if (e.isPiboard) {
      settings.colors = { dark: clean(t.dark), light: clean(t.light), style: t.style };
      await apiPut("/api/settings", { colors: settings.colors }).catch((err) => console.error("[piboard] theme save failed", err));
    } else {
      const name = String($("thEdName").value || "").trim() || i18n.t("theme.untitled");
      const entry = TH.sanitizeUserTheme({ id: e.id, name: { fr: name, en: name }, dark: clean(t.dark), light: clean(t.light), style: t.style });
      if (!entry) return;
      const list = (Array.isArray(settings.userThemes) ? settings.userThemes : []).filter((x) => x && x.id !== e.id);
      list.push(entry);
      settings.userThemes = list;
      await apiPut("/api/settings", { userThemes: list }).catch((err) => console.error("[piboard] theme save failed", err));
    }
    closeThemeEditor(true);
  }

  async function deleteUserTheme() {
    const e = themeUi.editor;
    if (!e || e.isPiboard || !window.confirm(i18n.t("theme.deleteConfirm"))) return;
    settings.userThemes = (settings.userThemes || []).filter((x) => x && x.id !== e.id);
    await apiPut("/api/settings", { userThemes: settings.userThemes }).catch(() => null);
    if (themeUi.selected === e.id) themeUi.selected = themeUi.target.kind === "board" ? "piboard" : null;
    themeUi.editor = null;
    $("themeEditor").hidden = true;
    $("themeModal").hidden = false;
    renderThemePicker();
    previewTheme();
  }

  /* Pixels d'une image, reduite a 96x96 : assez pour une palette, et
     rapide meme sur un Raspberry Pi. Remplacable par les tests (jsdom
     ne dessine pas).
     An image's pixels, shrunk to 96x96: enough for a palette, and fast
     even on a Raspberry Pi. Replaceable by tests (jsdom does not draw). */
  window.PiBoard._imagePixels = function (url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = 96; c.height = 96;
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0, 96, 96);
          resolve(g.getImageData(0, 0, 96, 96).data);
        } catch (err) { reject(err); }
      };
      img.onerror = () => reject(new Error("image"));
      img.src = url;
    });
  };

  async function themeFromImage(url, label) {
    const status = $("thEdImgStatus");
    status.hidden = false;
    status.textContent = i18n.t("theme.image.working");
    try {
      const data = await window.PiBoard._imagePixels(url);
      const made = TH.themeFromPalette(TH.extractPalette(data, 6), label);
      if (!made) throw new Error("palette");
      const e = themeUi.editor;
      e.draft.dark = made.dark;
      e.draft.light = made.light;
      if (!e.isPiboard) e.draft.name = made.name;
      e.variant = made.preferred;
      status.hidden = true;
      renderThemeEditor();
      previewDraft();
    } catch (err) {
      console.warn("[piboard] theme depuis image", err);
      status.textContent = i18n.t("theme.image.failed");
    }
  }

  function exportTheme(t) {
    const data = plainTheme(t);
    delete data.id;
    const blob = new Blob([JSON.stringify({ piboardTheme: 1, theme: data }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "piboard-theme-" + String(themeName(t)).replace(/[^\w-]+/g, "_") + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function importTheme(file) {
    try {
      const raw = JSON.parse(await file.text());
      const src = raw && raw.theme ? raw.theme : raw;
      const entry = TH.sanitizeUserTheme(Object.assign({}, src, { id: newUserId() }));
      if (!entry) throw new Error("invalid");
      openThemeEditor(TH.build(entry), "import");
    } catch (err) {
      window.alert(i18n.t("theme.importFailed"));
    }
  }

  /* Libelles des boutons de theme dans les reglages (board, pages,
     volets) : ils affichent le theme en vigueur.
     Theme button labels in the settings (board, pages, drawers). */
  function refreshThemeButtons() {
    const cur = $("setThemeName");
    if (cur) cur.textContent = themeName(themeById(settings.themeId || "piboard") || TH.piboardTheme(settings.colors));
    for (const side of Object.keys(drawerThemes)) {
      const b = document.querySelector(`[data-drawer-theme="${side}"]`);
      if (b) {
        const t = themeById(drawerThemes[side]);
        b.textContent = t ? themeName(t) : i18n.t("theme.inherit");
        b.classList.toggle("has-theme", !!t);
      }
    }
    if (!$("settingsModal").hidden || themeUi.hiddenModals.includes("settingsModal")) renderPagesEditor();
    refreshPageBgThemeHint();
  }

  /* Suggestion dans la fenetre du fond de page : un theme assorti a
     l'image choisie. Rien n'est applique d'office.
     Suggestion in the page background window: a theme matching the
     chosen image. Nothing is applied automatically. */
  function refreshPageBgThemeHint() {
    const box = $("pageBgThemeHint");
    if (!box || $("pageBgModal").hidden) return;
    const target = { kind: "page", index: pageBgIndex };
    const matches = TH.findMatching(allThemes(), targetBackgroundFile(target));
    const current = targetThemeId(target);
    const show = matches.length && !matches.some((m) => m.id === current);
    box.hidden = !show;
    if (show) $("pageBgThemeHintText").textContent = i18n.t("pagebg.themeHint") + " " + matches.map(themeName).join(", ");
  }

  function wireThemeUi() {
    onActivate($("themeClose"), () => closeThemePicker(false));
    onActivate($("themeCancel"), () => closeThemePicker(false));
    onActivate($("themeApply"), () => closeThemePicker(true));
    onActivate($("themeModeDark"), () => { themeUi.mode = "dark"; renderThemePicker(); previewTheme(); });
    onActivate($("themeModeLight"), () => { themeUi.mode = "light"; renderThemePicker(); previewTheme(); });
    const selectedTheme = () => themeById(themeUi.selected || (themeUi.target.kind === "board" ? "piboard" : "")) ;
    onActivate($("themeNew"), () => openThemeEditor(TH.build({ id: "new", n: [i18n.t("theme.untitled"), i18n.t("theme.untitled")],
      dark: TH.variant(TH.piboardTheme(settings.colors), "dark"), light: TH.variant(TH.piboardTheme(settings.colors), "light"), s: TH.DEFAULT_STYLE }), "new"));
    onActivate($("themeEdit"), () => { const t = selectedTheme(); if (t) openThemeEditor(t, "edit"); });
    onActivate($("themeDuplicate"), () => { const t = selectedTheme(); if (t) openThemeEditor(t, "duplicate"); });
    onActivate($("themeExport"), () => { const t = selectedTheme(); if (t) exportTheme(t); });
    onActivate($("themeImport"), () => $("themeImportFile").click());
    $("themeImportFile").addEventListener("change", (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (f) importTheme(f);
    });

    onActivate($("thEdClose"), () => closeThemeEditor(false));
    onActivate($("thEdCancel"), () => closeThemeEditor(false));
    onActivate($("thEdSave"), () => saveThemeEditor());
    onActivate($("thEdDelete"), () => deleteUserTheme());
    onActivate($("thEdReset"), () => {
      const e = themeUi.editor;
      if (!e || !window.confirm(i18n.t("theme.resetConfirm"))) return;
      e.draft = plainTheme(TH.piboardTheme(null));
      renderThemeEditor();
      previewDraft();
    });
    const setVariant = (m) => { themeUi.editor.variant = m; renderThemeEditor(); previewDraft(); };
    onActivate($("thEdVarDark"), () => setVariant("dark"));
    onActivate($("thEdVarLight"), () => setVariant("light"));
    $("thEdHasVariant").addEventListener("change", (ev) => {
      const e = themeUi.editor;
      const other = e.variant === "dark" ? "light" : "dark";
      if (ev.target.checked) {
        const base = e.draft[other];
        e.draft[e.variant] = base
          ? TH.derive({ bg: TH.mix(base.bg, e.variant === "dark" ? "#000000" : "#FFFFFF", 0.85),
              tile: TH.mix(base.tile, e.variant === "dark" ? "#1A1A1A" : "#FFFFFF", 0.8),
              text: e.variant === "dark" ? "#EDEFF4" : "#1B1F2A", accent: base.accent }, e.variant)
          : TH.derive({}, e.variant);
        e.draft[e.variant] = TH.autoFix(e.draft[e.variant]);
      } else if (e.draft[other]) {
        e.draft[e.variant] = null;
      }
      renderThemeEditor();
      previewDraft();
    });
    $("thEdName").addEventListener("input", (ev) => {
      const e = themeUi.editor;
      e.draft.name = { fr: ev.target.value, en: ev.target.value };
    });
    $("thEdRadius").addEventListener("input", (ev) => {
      themeUi.editor.draft.style.radius = Number(ev.target.value);
      $("thEdRadiusVal").textContent = ev.target.value + " px";
      previewDraft();
    });
    $("thEdBorder").addEventListener("input", (ev) => {
      themeUi.editor.draft.style.border = Number(ev.target.value);
      $("thEdBorderVal").textContent = ev.target.value + " px";
      previewDraft();
    });
    $("thEdFont").addEventListener("change", (ev) => {
      themeUi.editor.draft.style.font = ev.target.value;
      previewDraft();
    });
    onActivate($("thEdDerive"), () => {
      const e = themeUi.editor;
      const v = e.draft[e.variant];
      if (!v) return;
      e.draft[e.variant] = TH.derive({ bg: v.bg, tile: v.tile, text: v.text, accent: v.accent }, e.variant);
      renderThemeEditor();
      previewDraft();
    });
    onActivate($("thEdFix"), () => {
      const e = themeUi.editor;
      for (const m of ["dark", "light"]) if (e.draft[m]) e.draft[m] = TH.autoFix(TH.derive(e.draft[m], m));
      renderThemeEditor();
      previewDraft();
    });
    onActivate($("thEdFromLibrary"), () => {
      openLibrary(null, "backgrounds", (item) => themeFromImage(item.url, item.name), { pickOnly: true });
    });
    onActivate($("thEdFromFile"), () => $("thEdImageFile").click());
    $("thEdImageFile").addEventListener("change", (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      const url = URL.createObjectURL(f);
      themeFromImage(url, f.name.replace(/\.[^.]+$/, "")).finally(() => setTimeout(() => URL.revokeObjectURL(url), 2000));
    });
    onActivate($("thEdFromPage"), () => {
      const p = boardEl();
      const bgImg = p && p.style.backgroundImage;
      const m = String(bgImg || "").match(/url\("?([^")]+)"?\)/);
      if (!m) { const st = $("thEdImgStatus"); st.hidden = false; st.textContent = i18n.t("theme.image.noPageBg"); return; }
      themeFromImage(m[1], decodeURIComponent(m[1].split("/").pop()).replace(/\.[^.]+$/, ""));
    });
    onActivate($("thEdExport"), () => exportTheme(draftTheme()));

    onActivate($("setThemeChoose"), () => openThemePicker({ kind: "board" }));
    document.querySelectorAll("[data-drawer-theme]").forEach((b) =>
      onActivate(b, () => openThemePicker({ kind: "drawer", side: b.dataset.drawerTheme })));
    onActivate($("pageBgThemeHintBtn"), () => openThemePicker({ kind: "page", index: pageBgIndex }));
  }

  /* ============================================================
     Explorateur de dossiers (1.113.2)
     ============================================================
     Choisir un dossier SUR LA MACHINE QUI FAIT TOURNER PIBOARD -- pas
     sur celle qui regarde le tableau. La distinction compte des que le
     tableau est ouvert depuis un autre poste : un selecteur de fichiers
     de navigateur, lui, ne verrait que la machine locale, et ne sait de
     toute facon pas designer un dossier.
     Picking a folder ON THE MACHINE RUNNING PIBOARD -- not on the one
     looking at the board. A browser's own file picker would only see
     the local machine, and cannot designate a folder anyway. */
  const folderPicker = { onPick: null, current: "", separator: "/", kind: "folder", notice: "" };

  /* Dernier dossier utilise, par genre de choix (1.167.0) : on rouvre
     la ou l'on etait plutot qu'a la racine.
     Last folder used, per kind of choice: reopen where one was. */
  function lastFolderKey(kind) { return "piboardLastFolder-" + kind; }
  function lastFolder(kind) {
    try { return localStorage.getItem(lastFolderKey(kind)) || ""; } catch (e) { return ""; }
  }
  function rememberFolder(kind, picked) {
    let keep = String(picked || "");
    if (kind === "photoslib") keep = keep.replace(/[\\/][^\\/]+[\\/]?$/, "") || keep;
    try { if (keep) localStorage.setItem(lastFolderKey(kind), keep); } catch (e) { /* stockage indisponible */ }
  }

  /* Fenetre native (Finder / Explorateur) quand l'application de
     bureau en offre une, explorateur integre sinon (Raspberry Pi,
     navigateur, poste distant). Un seul point d'entree pour tous les
     champs "dossier" et "phototheque" : plus aucun chemin a taper.
     Native window (Finder / Explorer) when the desktop app has one,
     built-in browser otherwise. A single entry point for every folder
     and library field: no more paths to type. */
  let nativePickCache = null;
  async function nativePickAvailable() {
    if (nativePickCache === null) {
      try {
        const r = await fetch("/api/fs/native");
        nativePickCache = r.ok ? !!(await r.json()).available : false;
      } catch (e) { nativePickCache = false; }
    }
    return nativePickCache;
  }

  async function choosePath(opts) {
    const o = opts || {};
    const kind = o.kind === "photoslib" ? "photoslib" : "folder";
    const start = String(o.start || "").trim() || lastFolder(kind);
    const done = (picked) => {
      rememberFolder(kind, picked);
      if (o.onPick) o.onPick(picked);
    };
    let notice = "";
    if (await nativePickAvailable()) {
      try {
        const r = await fetch("/api/fs/native", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, start })
        });
        const data = await r.json();
        if (r.ok) { if (data.path) done(data.path); return; }
        if (data.error === "not-a-library") notice = i18n.t("folder.notLibrary");
      } catch (e) { /* on retombe sur l'explorateur integre / built-in browser fallback */ }
    }
    openFolderPicker(start, done, { kind, notice });
  }

  function openFolderPicker(startPath, onPick, opts) {
    const o = opts || {};
    folderPicker.onPick = onPick || null;
    folderPicker.kind = o.kind === "photoslib" ? "photoslib" : "folder";
    folderPicker.notice = o.notice || "";
    const lib = folderPicker.kind === "photoslib";
    $("folderModal").hidden = false;
    $("folderTitle").textContent = i18n.t(lib ? "folder.libTitle" : "folder.title");
    $("folderNewName").value = "";
    $("folderNewRow").hidden = lib;
    $("folderChoose").hidden = lib;
    $("folderHint").hidden = !lib;
    $("folderStatus").hidden = true;
    loadShortcuts();
    loadFolder(String(startPath || "").trim()).then(() => {
      if (folderPicker.notice) folderStatus(folderPicker.notice, true);
    });
  }

  function closeFolderPicker() {
    $("folderModal").hidden = true;
    folderPicker.onPick = null;
  }

  function folderStatus(text, isError) {
    const el = $("folderStatus");
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("field-hint-error", !!isError);
  }

  const SHORTCUT_ICON = { pictures: "🖼", desktop: "🖥", documents: "📄", downloads: "⬇", library: "📷" };

  /* Raccourcis : Images, Bureau, Documents... et les phototheques
     trouvees sur la machine (un clic).
     Shortcuts: Pictures, Desktop, Documents... and the libraries found
     on the machine (one click). */
  async function loadShortcuts() {
    const bar = $("folderShortcuts");
    bar.innerHTML = "";
    let data;
    try { data = await fetch("/api/fs/roots").then((r) => r.json()); } catch (e) { return; }
    folderPicker.separator = data.separator || "/";
    const lib = folderPicker.kind === "photoslib";
    const list = (data.shortcuts || []).slice().sort((x, y) => (y.kind === "library" ? 1 : 0) - (x.kind === "library" ? 1 : 0));
    bar.innerHTML = list.map((sc) => {
      const label = sc.kind === "library" ? sc.name : i18n.t("folder.sc." + sc.kind);
      return `<button type="button" class="btn small folder-chip" data-sc="${escapeHtmlAttr(sc.path)}" data-kind="${escapeHtmlAttr(sc.kind)}">${SHORTCUT_ICON[sc.kind] || "📁"} ${escapeHtml(label)}</button>`;
    }).join("");
    bar.querySelectorAll("[data-sc]").forEach((b) => onActivate(b, () => {
      if (lib && b.dataset.kind === "library") pickFolderNow(b.dataset.sc);
      else loadFolder(b.dataset.sc);
    }));
  }

  function pickFolderNow(picked) {
    const cb = folderPicker.onPick;
    closeFolderPicker();
    if (cb && picked) cb(picked);
  }

  /* Sans chemin de depart (ou avec un chemin devenu invalide), on
     propose les points de depart plutot qu'une erreur : disques,
     dossier personnel, points de montage.
     Without a starting path (or with one gone invalid), the starting
     points are offered rather than an error. */
  async function loadFolder(dir) {
    const list = $("folderList");
    const imgs = $("folderImages");
    imgs.hidden = true;
    imgs.innerHTML = "";
    list.innerHTML = `<li class="folder-msg">${escapeHtml(i18n.t("common.loading"))}</li>`;
    if (!dir) return loadRoots();
    const lib = folderPicker.kind === "photoslib";
    let data;
    try {
      const r = await fetch("/api/fs/list?path=" + encodeURIComponent(dir) + (lib ? "" : "&images=1"));
      data = await r.json();
      if (!r.ok) throw new Error(data.error || "");
    } catch (e) {
      folderStatus(i18n.t("folder.unreadable") + " " + String(e.message || e), true);
      return loadRoots();
    }
    folderPicker.current = data.path;
    $("folderPath").textContent = data.path;
    $("folderChoose").disabled = false;
    if (!data.writable && !lib) folderStatus(i18n.t("folder.readonly"), true);
    else folderStatus("");
    const rows = [];
    if (data.parent) rows.push(`<li><button type="button" class="folder-row" data-go="${escapeHtmlAttr(data.parent)}">↑ ${escapeHtml(i18n.t("folder.up"))}</button></li>`);
    for (const d of data.dirs) {
      const isLib = !!d.library;
      rows.push(`<li><button type="button" class="folder-row${isLib ? " folder-row-lib" : ""}" ${isLib && lib ? "data-pick" : "data-go"}="${escapeHtmlAttr(d.path)}">${isLib ? "📷 " : ""}${escapeHtml(d.name)}</button></li>`);
    }
    list.innerHTML = rows.join("") || `<li class="folder-msg">${escapeHtml(i18n.t("folder.empty"))}</li>`;
    list.querySelectorAll("[data-go]").forEach((b) => onActivate(b, () => loadFolder(b.dataset.go)));
    list.querySelectorAll("[data-pick]").forEach((b) => onActivate(b, () => pickFolderNow(b.dataset.pick)));
    renderFolderImages(data);
  }

  /* Apercus des images du dossier : on voit si c'est le bon avant de
     le choisir. Un format que la machine ne sait pas reduire montre un
     simple repere.
     Previews of the folder's images: one sees whether it is the right
     one before choosing it. A format the machine cannot shrink shows a
     plain marker. */
  function renderFolderImages(data) {
    const box = $("folderImages");
    const images = data.images || [];
    if (!images.length) { box.hidden = true; return; }
    const total = data.imageCount || images.length;
    box.innerHTML = `<p class="folder-images-head">${escapeHtml(i18n.t("folder.images", { n: total }))}</p><div class="folder-images-grid">` +
      images.map((im) => `<figure class="folder-img" title="${escapeHtmlAttr(im.name)}"><img loading="lazy" alt="" src="/api/fs/thumb?path=${encodeURIComponent(im.path)}"><figcaption>${escapeHtml(im.name)}</figcaption></figure>`).join("") +
      `</div>` + (total > images.length ? `<p class="folder-images-more">${escapeHtml(i18n.t("folder.imagesMore", { n: total - images.length }))}</p>` : "");
    box.querySelectorAll("img").forEach((img) => img.addEventListener("error", () => {
      const f = img.closest(".folder-img");
      if (f) f.classList.add("noprev");
    }));
    box.hidden = false;
  }

  async function loadRoots() {
    const list = $("folderList");
    try {
      const data = await fetch("/api/fs/roots").then((r) => r.json());
      folderPicker.separator = data.separator || "/";
      folderPicker.current = "";
      $("folderPath").textContent = i18n.t("folder.roots");
      $("folderChoose").disabled = true;
      list.innerHTML = (data.roots || []).map((r) =>
        `<li><button type="button" class="folder-row" data-go="${escapeHtmlAttr(r.path)}">${escapeHtml(r.name)} <small>${escapeHtml(r.path)}</small></button></li>`).join("");
      list.querySelectorAll("[data-go]").forEach((b) => onActivate(b, () => loadFolder(b.dataset.go)));
    } catch (e) {
      list.innerHTML = `<li class="folder-msg">${escapeHtml(i18n.t("folder.unreadable"))}</li>`;
    }
  }

  async function createFolder() {
    const name = String($("folderNewName").value || "").trim();
    if (!name || !folderPicker.current) return;
    try {
      const r = await fetch("/api/fs/mkdir", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent: folderPicker.current, name })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "");
      $("folderNewName").value = "";
      /* On entre dans le dossier cree : c'est presque toujours celui
         qu'on voulait choisir. We step into the folder just created. */
      loadFolder(data.path);
    } catch (e) {
      folderStatus(i18n.t("folder.createFailed") + " " + String(e.message || e), true);
    }
  }

  /* Recherche d'appareils pour les champs "discover" (voir
     fieldMarkup). Un seul gestionnaire delegue : les champs
     n'existent qu'a l'ouverture des reglages d'une tuile.
     Device search for "discover" fields: one delegated handler. */
  function wireDiscoverFields() {
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest && e.target.closest(".field-discover-scan");
      if (!btn) return;
      const field = btn.closest(".field-discover");
      const msg = field.querySelector(".field-discover-msg");
      const sel = field.querySelector("[data-discover-select]");
      const src = field.dataset.discoverSrc;
      if (!src) return;
      btn.disabled = true;
      msg.textContent = i18n.t("discover.searching");
      try {
        const res = await fetch(src, { cache: "no-store" });
        const data = await res.json();
        const list = data.printers || data.items || [];
        if (!list.length) {
          msg.textContent = data.error ? i18n.t("discover.failed") + " " + data.error : i18n.t("discover.empty");
          return;
        }
        const current = sel.value;
        sel.innerHTML = list.map((it) => {
          const value = it.serial || it.id || "";
          const text = [it.name || it.model || value, it.model && it.name ? "(" + it.model + ")" : "", it.host || ""]
            .filter(Boolean).join(" ");
          return `<option value="${escapeHtmlAttr(value)}" data-item="${escapeHtmlAttr(JSON.stringify(it))}" ${value === current ? "selected" : ""}>${escapeHtmlAttr(text)}</option>`;
        }).join("");
        msg.textContent = i18n.t("discover.found").replace("{n}", String(list.length));
        applyDiscoverChoice(field);
      } catch (err) {
        msg.textContent = i18n.t("discover.failed") + " " + (err.message || err);
      } finally {
        btn.disabled = false;
      }
    });
    document.addEventListener("change", (e) => {
      const sel = e.target.closest && e.target.closest("[data-discover-select]");
      if (sel) applyDiscoverChoice(sel.closest(".field-discover"));
    });
  }

  /* Le choix remplit les champs voisins declares dans "fills" : on evite
     ainsi de recopier a la main une adresse IP et un numero de serie
     releves sur un petit ecran.
     The choice fills the sibling fields declared in "fills". */
  function applyDiscoverChoice(field) {
    if (!field) return;
    const sel = field.querySelector("[data-discover-select]");
    const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
    if (!opt || !opt.dataset.item) return;
    let item = null;
    try { item = JSON.parse(opt.dataset.item); } catch (e) { return; }
    let fills = {};
    try { fills = JSON.parse(field.dataset.discoverFills || "{}"); } catch (e) { fills = {}; }
    const form = field.closest("form") || field.parentElement;
    for (const key of Object.keys(fills)) {
      const value = item[fills[key]];
      if (value == null || value === "") continue;
      const input = form.querySelector(`[data-key="${key}"]`);
      if (input) input.value = value;
    }
  }

  /* ---------- Participer : signaler un bug, demander une fonction ----------
     Le ticket est OUVERT PRE-REMPLI : version, plateforme, langue et un
     canevas de questions. Un rapport qui arrive avec ces elements se
     traite ; un « ca marche pas » ne se traite pas. Rien n'est envoye
     par PiBoard : la page s'ouvre, on lit, on corrige, on publie
     soi-meme.
     The ticket opens PRE-FILLED: version, platform, language and a
     short template. Nothing is sent by PiBoard: the page opens, you
     read, edit and post it yourself. */
  const REPO_URL = "https://github.com/jihemezes/piboard";
  const contributeInfo = { version: "", platform: "", desktop: false };

  function contributeContext() {
    const nav = window.navigator || {};
    const ua = String(nav.userAgent || "");
    const guess = /Windows/.test(ua) ? "Windows"
      : /Mac OS X|Macintosh/.test(ua) ? "macOS"
        : /Android/.test(ua) ? "Android"
          : /iPhone|iPad/.test(ua) ? "iOS"
            : /Linux|X11/.test(ua) ? "Linux" : "?";
    return {
      version: contributeInfo.version || "?",
      platform: contributeInfo.platform || guess,
      mode: contributeInfo.desktop ? "application de bureau / desktop application"
        : "navigateur / browser",
      browser: ua.slice(0, 160),
      screen: (window.screen ? window.screen.width + "x" + window.screen.height : "?")
        + (document.body.classList.contains("touch") || document.body.classList.contains("touch-mode")
          ? " (tactile / touch)" : ""),
      lang: i18n.lang
    };
  }

  /* Les deux canevas, dans la langue de l'interface : un rapport ecrit
     dans sa langue est un rapport qu'on ecrit vraiment.
     The two templates, in the interface language. */
  function contributeBody(kind) {
    const c = contributeContext();
    const facts = [
      "- PiBoard : v" + c.version,
      "- " + (c.lang === "fr" ? "Plateforme" : "Platform") + " : " + c.platform + " (" + c.mode + ")",
      "- " + (c.lang === "fr" ? "Écran" : "Screen") + " : " + c.screen,
      "- " + (c.lang === "fr" ? "Langue" : "Language") + " : " + c.lang,
      "- " + (c.lang === "fr" ? "Navigateur" : "Browser") + " : " + c.browser
    ].join("\n");

    if (kind === "bug") {
      return c.lang === "fr"
        ? "## Ce qui se passe\n\n\n\n## Ce que j'attendais\n\n\n\n## Comment le reproduire\n\n1. \n2. \n3. \n\n## Tuile concernée\n\n\n\n## Contexte technique\n\n" + facts
          + "\n\n<!-- Une capture d'écran aide beaucoup : glissez-la dans ce champ. -->\n"
        : "## What happens\n\n\n\n## What I expected\n\n\n\n## How to reproduce it\n\n1. \n2. \n3. \n\n## Tile concerned\n\n\n\n## Technical context\n\n" + facts
          + "\n\n<!-- A screenshot helps a lot: drop one into this field. -->\n";
    }
    return c.lang === "fr"
      ? "## Le besoin\n\n\n\n## Comment je m'en servirais\n\n\n\n## Ce que je fais aujourd'hui à la place\n\n\n\n## Contexte technique\n\n" + facts + "\n"
      : "## The need\n\n\n\n## How I would use it\n\n\n\n## What I do instead today\n\n\n\n## Technical context\n\n" + facts + "\n";
  }

  function contributeUrl(kind) {
    const c = contributeContext();
    const title = kind === "bug"
      ? (c.lang === "fr" ? "[Bug] " : "[Bug] ")
      : (c.lang === "fr" ? "[Idée] " : "[Idea] ");
    const q = new URLSearchParams({
      title: title,
      body: contributeBody(kind),
      labels: kind === "bug" ? "bug" : "enhancement"
    });
    return REPO_URL + "/issues/new?" + q.toString();
  }

  /* Ouvrir le lien : dans un onglet quand c'est possible, sinon par le
     QR code -- en kiosque sur le Pi il n'y a ni clavier ni barre
     d'adresse, et le QR est alors la SEULE voie praticable.
     Open in a tab when possible, otherwise through the QR code: on a
     kiosk Pi there is no keyboard and no address bar. */
  function openContribute(kind) {
    const url = contributeUrl(kind);
    const win = window.open(url, "_blank", "noopener");
    if (!win) openQr(url, i18n.t(kind === "bug" ? "contribute.bug" : "contribute.feature"));
  }

  /* ---------- Fenetre QR ----------
     Generique : elle affiche le lien qu'on lui donne. Le generateur
     (public/qrcode.js) est autonome, donc utilisable pour toute autre
     chose plus tard.
     Generic: it shows whatever link it is given. */
  function openQr(url, title) {
    const modal = $("qrModal");
    if (!modal) return;
    /* Au premier plan : ouverte depuis une autre fenetre (lecture d'un
       article RSS, posee plus tard sur la page au meme niveau), elle
       s'affichait DERRIERE et semblait ne rien faire (1.176.1).
       Brought to the front: opened from another window, it showed BEHIND it. */
    document.body.appendChild(modal);
    modal.classList.add("modal-front");
    $("qrTitle").textContent = title || i18n.t("qr.title");
    $("qrUrl").textContent = url;
    const box = $("qrImage");
    try {
      /* Correction haute : le code est souvent lu de biais, sur un
         ecran brillant, par un telephone tenu a la main.
         High correction: read at an angle, off a glossy screen. */
      box.innerHTML = window.PiBoardQR.toSvg(url, {
        level: "M",
        dark: getComputedStyle(document.body).getPropertyValue("--text").trim() || "#000",
        light: getComputedStyle(document.body).getPropertyValue("--tile").trim() || "#fff"
      });
      box.dataset.failed = "";
    } catch (e) {
      // Un lien trop long pour un QR : on le dit, et le lien reste copiable.
      box.innerHTML = "";
      box.dataset.failed = String(e.message || e);
      box.textContent = i18n.t("qr.tooLong");
    }
    modal.hidden = false;
  }


  /* ====================================================================
     PARTAGE D'UN CONTENU (1.176.0) -- fenetre commune aux tuiles.
     Les moyens proposes dependent de l'endroit ou tourne PiBoard :
       - app de bureau sur Mac : menu de partage du systeme (AirDrop,
         Messages, Mail, Notes...) via le serveur et Electron ;
       - navigateur qui sait partager (Safari, Edge, Chrome Windows /
         Android) : partage du navigateur (navigator.share) ;
       - partout : courriel, WhatsApp, Telegram, QR code, envoi sur le
         telephone (notification), copie du lien.
     En kiosque sur le Pi (pas de messagerie, pas de navigateur a cote),
     les liens a ouvrir s'affichent en QR code : le telephone les ouvre.
     SHARING A CONTENT, common window for tiles. What is offered depends
     on where PiBoard runs; on the kiosk Pi, links to open become QR
     codes that the phone opens.
     ==================================================================== */
  let nativeShareAvail = null;
  async function nativeShareAvailable() {
    if (nativeShareAvail !== null) return nativeShareAvail;
    try {
      const r = await fetch("/api/share/native", { cache: "no-store" });
      nativeShareAvail = r.ok ? !!(await r.json()).available : false;
    } catch (e) { nativeShareAvail = false; }
    return nativeShareAvail;
  }
  /* Kiosque : PiBoard affiche par le navigateur de la machine meme, sous
     Linux, hors application de bureau. Kiosk: Linux, same machine, no app. */
  function isKioskScreen() {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    return local && !appIntegration.desktopApp && appIntegration.platform === "linux";
  }
  function fillShareTemplate(tpl, d, encode) {
    const f = (v) => (encode ? encodeURIComponent(String(v || "")) : String(v || ""));
    return String(tpl || "").replace(/\{(title|url|source|text)\}/g, (m, k) => f(d[k]));
  }
  function sendShareToPhone(d) {
    const url = settings && settings.shareNotifyUrl ? String(settings.shareNotifyUrl).trim() : "";
    if (!url) return Promise.reject(new Error("not configured"));
    const method = settings.shareNotifyMethod === "GET" ? "GET" : "POST";
    const body = fillShareTemplate(settings.shareNotifyBody || "{title}\n{url}", d, false);
    return apiPut("/api/notify", { url: fillShareTemplate(url, d, true), method, body }).then((r) => {
      if (r && r.ok === false) throw new Error("HTTP " + (r.status || "?"));
      return r;
    });
  }
  function closeShareSheet() {
    const old = document.getElementById("shareSheet");
    if (old) old.remove();
  }
  async function copyToClipboard(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* repli */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove(); return !!ok;
    } catch (e) { return false; }
  }

  // Bouton « Envoyer un essai » des reglages : champs en cours, pas encore enregistres.
  document.addEventListener("click", async (e) => {
    const b = e.target && e.target.closest ? e.target.closest("#setShareTest") : null;
    if (!b) return;
    e.preventDefault();
    const out = $("setShareTestResult");
    const url = $("setShareNotifyUrl").value.trim();
    if (!url) { out.textContent = i18n.t("settings.share.needUrl"); return; }
    const d = { title: "PiBoard", url: "https://github.com/jihemezes/piboard", source: "PiBoard", text: i18n.t("settings.share.testText") };
    try {
      const r = await apiPut("/api/notify", {
        url: fillShareTemplate(url, d, true),
        method: $("setShareNotifyMethod").value === "GET" ? "GET" : "POST",
        body: fillShareTemplate($("setShareNotifyBody").value || "{title}\n{url}", d, false)
      });
      if (r && r.ok === false) throw new Error("HTTP " + (r.status || "?"));
      out.textContent = i18n.t("settings.share.sent");
    } catch (err) { out.textContent = i18n.t("settings.share.failed") + " " + (err.message || ""); }
  });

  /* d = { title, url, text, source }, opts = { x, y, extras: [{ id, label, icon, run }] } */
  async function openShareSheet(d, opts) {
    const o = opts || {};
    closeShareSheet();
    const t = (k) => i18n.t("share." + k);
    const full = d.text || [d.title, d.url].filter(Boolean).join("\n");
    const kiosk = isKioskScreen();
    const openLink = (url, label) => {
      if (kiosk) { closeShareSheet(); openQr(url, label); return; }
      const w = window.open(url, "_blank", "noopener");
      if (!w && !/^https?:/i.test(url)) location.href = url;
    };
    const items = [];
    if (await nativeShareAvailable()) {
      items.push({ id: "native", icon: "⤴", label: t("native"), hint: t("nativeHintMac"), run: async () => {
        await apiPost("/api/share/native", { url: d.url, text: full, x: o.x, y: o.y });
      } });
    } else if (navigator.share) {
      items.push({ id: "native", icon: "⤴", label: t("native"), hint: t("nativeHintBrowser"), run: async () => {
        try { await navigator.share({ title: d.title, text: full, url: d.url }); } catch (e) { /* annule / cancelled */ }
      } });
    }
    items.push({ id: "mail", icon: "✉", label: t("mail"), run: () => openLink("mailto:?subject=" + encodeURIComponent(d.title || "") + "&body=" + encodeURIComponent(full), t("mail")) });
    if (appIntegration.desktopApp && appIntegration.platform === "darwin") {
      items.push({ id: "sms", icon: "💬", label: t("messages"), run: () => openLink("sms:&body=" + encodeURIComponent(full), t("messages")) });
    }
    items.push({ id: "whatsapp", icon: "🟢", label: "WhatsApp", run: () => openLink("https://wa.me/?text=" + encodeURIComponent(full), "WhatsApp") });
    items.push({ id: "telegram", icon: "✈", label: "Telegram", run: () => openLink("https://t.me/share/url?url=" + encodeURIComponent(d.url || "") + "&text=" + encodeURIComponent(d.text && d.url ? full.replace(d.url, "").trim() : (d.title || "")), "Telegram") });
    if (d.url) items.push({ id: "qr", icon: "▦", label: t("qr"), run: () => { closeShareSheet(); openQr(d.url, d.title || t("qr")); } });
    const phoneReady = !!(settings && settings.shareNotifyUrl);
    items.push({ id: "phone", icon: "📱", label: t("phone"), hint: phoneReady ? "" : t("phoneSetup"), keep: true, run: async (btn) => {
      if (!phoneReady) { closeShareSheet(); window.PiBoard.openSettings && window.PiBoard.openSettings("content", "secShare"); return; }
      try { await sendShareToPhone({ title: d.title, url: d.url, source: d.source, text: full }); btn.querySelector(".share-lab").textContent = t("phoneSent"); }
      catch (e) { btn.querySelector(".share-lab").textContent = t("phoneFail"); }
    } });
    if (d.url) items.push({ id: "copy", icon: "⧉", label: t("copy"), keep: true, run: async (btn) => {
      const ok = await copyToClipboard(d.url);
      btn.querySelector(".share-lab").textContent = ok ? t("copied") : t("copyFail");
    } });
    for (const x of o.extras || []) items.push(x);

    const back = document.createElement("div");
    back.id = "shareSheet";
    back.className = "share-back";
    back.innerHTML = `<div class="share-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtmlAttr(t("title"))}">
        <div class="share-head"><b>${escapeHtml(t("title"))}</b><button type="button" class="share-x" aria-label="${escapeHtmlAttr(i18n.t("common.close"))}">✕</button></div>
        <div class="share-what">${escapeHtml(d.title || d.url || "")}${d.source ? `<span>${escapeHtml(d.source)}</span>` : ""}</div>
        <div class="share-grid">${items.map((it, i) => `<button type="button" class="share-item" data-i="${i}" data-id="${escapeHtmlAttr(it.id)}"><span class="share-ico">${escapeHtml(it.icon || "")}</span><span class="share-lab">${escapeHtml(it.label)}</span>${it.hint ? `<small>${escapeHtml(it.hint)}</small>` : ""}</button>`).join("")}</div>
      </div>`;
    document.body.appendChild(back);
    const sheet = back.querySelector(".share-sheet");
    ["pointerdown", "pointerup", "click", "contextmenu"].forEach((ty) => sheet.addEventListener(ty, (e) => e.stopPropagation()));
    back.addEventListener("click", (e) => { if (e.target === back) closeShareSheet(); });
    back.querySelector(".share-x").addEventListener("click", closeShareSheet);
    back.querySelectorAll(".share-item").forEach((b) => b.addEventListener("click", async (e) => {
      e.preventDefault();
      const it = items[Number(b.dataset.i)];
      if (!it) return;
      try { await it.run(b); } catch (err) { console.warn("[piboard] share", err); }
      if (!it.keep && document.getElementById("shareSheet") === back) closeShareSheet();
    }));
    const onKey = (e) => { if (e.key === "Escape") { closeShareSheet(); document.removeEventListener("keydown", onKey, true); } };
    document.addEventListener("keydown", onKey, true);
    const first = back.querySelector(".share-item");
    if (first) first.focus();
    return back;
  }

  /* ---------- Clone complet d'une installation ----------
     Export : les cases cochees decident de ce qui part. Import : on
     REGARDE d'abord (combien de tuiles, quelle version, quels chemins
     demandent une decision), on choisit les dossiers introuvables, puis
     on applique -- et une sauvegarde de securite est prise cote serveur
     juste avant d'ecrire.
     Export: the checkboxes decide what travels. Import: look first,
     choose the missing folders, then apply -- with a safety backup
     taken server-side just before writing. */
  let cloneFile = null;          // le fichier choisi, en attente d'application
  let cloneInfo = null;          // ce que le serveur en a dit
  const clonePathChoices = {};   // "tuile|reglage" -> dossier choisi

  function cloneOptions() {
    return {
      includeImages: $("cloneImages").checked,
      includeServiceKeys: $("cloneServiceKeys").checked,
      includePersonalSecrets: $("clonePersonal").checked,
      passphrase: $("clonePersonal").checked ? $("clonePassphrase").value : ""
    };
  }

  async function exportClone() {
    const btn = $("cloneExportBtn");
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = i18n.t("clone.working");
    try {
      const res = await fetch("/api/clone/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cloneOptions())
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const blob = await res.blob();
      const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name ? name[1] : "piboard-clone.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showBackupsMsg(i18n.t("clone.exported").replace("{size}", formatSize(blob.size)));
    } catch (e) {
      showBackupsMsg(i18n.t("clone.exportFailed") + " " + (e.message || e), true);
    } finally {
      btn.disabled = false;
      btn.textContent = was;
    }
  }

  function formatSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + " o";
    if (n < 1024 * 1024) return Math.round(n / 1024) + " Ko";
    if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " Mo";
    return (n / (1024 * 1024 * 1024)).toFixed(2) + " Go";
  }

  function showBackupsMsg(text, isError) {
    const el = $("backupsMsg");
    if (!el) return;
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle("backups-msg-error", !!isError);
  }

  /* Premier temps : on regarde sans rien ecrire. */
  async function inspectClone(file) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/clone/inspect", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
    return data;
  }

  function cloneSummaryHtml(info) {
    const c = info.counts || {};
    const m = info.manifest || {};
    const contents = m.contents || {};
    const line = (label, value) => `<div class="clone-line"><span>${escapeHtmlAttr(label)}</span><b>${escapeHtmlAttr(String(value))}</b></div>`;
    let html = '<div class="clone-summary">';
    html += line(i18n.t("clone.info.made"), new Date(m.createdAt || Date.now()).toLocaleString(i18n.lang === "fr" ? "fr-FR" : "en-GB"));
    html += line(i18n.t("clone.info.from"), (m.platform || "?") + (m.appVersion ? " · v" + m.appVersion : ""));
    html += line(i18n.t("clone.info.tiles"), (c.tiles || 0) + (c.pages ? " · " + i18n.t("clone.info.pages").replace("{n}", c.pages) : ""));
    html += line(i18n.t("clone.info.images"), contents.images ? (c.media + c.library) + " · " + formatSize(contents.mediaBytes || 0) : i18n.t("clone.info.none"));
    html += line(i18n.t("clone.info.serviceKeys"), contents.serviceKeys ? i18n.t("common.yes") : i18n.t("common.no"));
    html += line(i18n.t("clone.info.personal"), contents.personalSecrets
      ? (contents.encrypted ? i18n.t("clone.info.encrypted") : i18n.t("common.yes")) : i18n.t("common.no"));
    html += "</div>";

    if (!info.intact) html += `<p class="clone-warn">${escapeHtmlAttr(i18n.t("clone.damaged"))}</p>`;
    if (info.newer) html += `<p class="clone-warn">${escapeHtmlAttr(i18n.t("clone.newer"))}</p>`;
    if (info.needsPassphrase) {
      html += `<label class="field"><span>${escapeHtmlAttr(i18n.t("clone.passphraseAsk"))}</span>
        <input type="password" id="cloneImportPassphrase" autocomplete="off"></label>`;
    }

    /* Les chemins : ce qui a ete traduit tout seul, et ce qui attend
       une decision. C'est le coeur du « sans reconfigurer ». */
    const paths = info.paths || [];
    if (paths.length) {
      html += `<h4>${escapeHtmlAttr(i18n.t("clone.paths.title"))}</h4><div class="clone-paths">`;
      for (const p of paths) {
        const id = p.tile + "|" + p.key;
        const chosen = clonePathChoices[id] || p.to;
        html += `<div class="clone-path${p.needsChoice && !clonePathChoices[id] ? " clone-path-todo" : ""}">
          <div class="clone-path-head"><b>${escapeHtmlAttr(p.widget)}</b> · ${escapeHtmlAttr(p.key)}</div>
          <div class="clone-path-from">${escapeHtmlAttr(p.from)}</div>
          <div class="clone-path-to">${chosen
    ? "→ " + escapeHtmlAttr(chosen)
    : escapeHtmlAttr(i18n.t("clone.paths.missing"))}</div>
          <button type="button" class="btn small clone-path-pick" data-path="${escapeHtmlAttr(id)}">${escapeHtmlAttr(i18n.t("folder.browse"))}</button>
        </div>`;
      }
      html += "</div>";
    }
    return html;
  }

  function openClonePreview(file, info) {
    cloneFile = file;
    cloneInfo = info;
    for (const k of Object.keys(clonePathChoices)) delete clonePathChoices[k];
    $("cloneModalTitle").textContent = i18n.t("clone.preview.title");
    $("cloneBody").innerHTML = cloneSummaryHtml(info);
    $("cloneActions").hidden = false;
    $("cloneApplyBtn").disabled = false;
    $("cloneModal").hidden = false;
  }

  async function applyCloneNow() {
    if (!cloneFile) return;
    const btn = $("cloneApplyBtn");
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = i18n.t("clone.working");
    try {
      const form = new FormData();
      form.append("file", cloneFile);
      form.append("paths", JSON.stringify(clonePathChoices));
      const pass = $("cloneImportPassphrase");
      if (pass) form.append("passphrase", pass.value);
      const res = await fetch("/api/clone/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      $("cloneModalTitle").textContent = i18n.t("clone.report.title");
      $("cloneBody").innerHTML = cloneReportHtml(data);
      $("cloneActions").hidden = true;
    } catch (e) {
      $("cloneBody").innerHTML = `<p class="clone-warn">${escapeHtmlAttr(i18n.t("clone.importFailed") + " " + (e.message || e))}</p>`;
      btn.disabled = false;
    } finally {
      btn.textContent = was;
    }
  }

  /* Rapport d'import : ce qui a ete pose, ce qui reste a faire. Sans
     lui, un clone « reussi » peut laisser trois tuiles muettes sans
     qu'on comprenne pourquoi.
     Without this report, a "successful" clone can leave three tiles
     silent with no explanation. */
  function cloneReportHtml(data) {
    const r = data.report || {};
    const line = (label, value) => `<div class="clone-line"><span>${escapeHtmlAttr(label)}</span><b>${escapeHtmlAttr(String(value))}</b></div>`;
    let html = '<div class="clone-summary">';
    html += line(i18n.t("clone.report.config"), (r.config || []).length);
    html += line(i18n.t("clone.report.images"), (r.media || 0) + (r.library || 0));
    html += line(i18n.t("clone.report.secrets"), r.secrets || 0);
    html += line(i18n.t("clone.report.paths"), (r.paths || []).length);
    html += "</div>";

    const todo = [];
    for (const w of r.warnings || []) {
      if (w.kind === "path") todo.push(i18n.t("clone.report.pathTodo").replace("{widget}", w.widget).replace("{key}", w.key).replace("{from}", w.from));
      else if (w.kind === "passphrase") todo.push(i18n.t("clone.report.passphraseMissing"));
      else if (w.kind === "passphrase-wrong") todo.push(i18n.t("clone.report.passphraseWrong"));
      else if (w.kind === "secret") todo.push(i18n.t("clone.report.secretFailed").replace("{key}", w.key));
    }
    /* Les secrets NON emportes sont a ressaisir : c'est la premiere
       cause de tuile muette apres un clone. */
    const contents = (data.info && data.info.manifest && data.info.manifest.contents) || {};
    if (!contents.serviceKeys) todo.push(i18n.t("clone.report.noServiceKeys"));
    if (!contents.personalSecrets) todo.push(i18n.t("clone.report.noPersonal"));

    if (todo.length) {
      html += `<h4>${escapeHtmlAttr(i18n.t("clone.report.todo"))}</h4><ul class="clone-todo">`;
      for (const t of todo) html += `<li>${escapeHtmlAttr(t)}</li>`;
      html += "</ul>";
    }
    if (data.safety) html += `<p class="hint">${escapeHtmlAttr(i18n.t("clone.report.safety"))}</p>`;
    html += `<div class="form-actions"><button type="button" class="btn primary" id="cloneReloadBtn">${escapeHtmlAttr(i18n.t("clone.report.reload"))}</button></div>`;
    return html;
  }

  function wireClone() {
    const personal = $("clonePersonal");
    if (personal) {
      const sync = () => {
        $("clonePassphraseField").hidden = !personal.checked;
        $("clonePersonalWarn").hidden = !personal.checked;
      };
      personal.addEventListener("change", sync);
      sync();
    }
    const exportBtn = $("cloneExportBtn");
    if (exportBtn) onActivate(exportBtn, exportClone);

    const importBtn = $("cloneImportBtn");
    const input = $("cloneImportInput");
    if (importBtn && input) {
      onActivate(importBtn, () => input.click());
      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        showBackupsMsg(i18n.t("clone.reading"));
        try {
          openClonePreview(file, await inspectClone(file));
          showBackupsMsg("");
          $("backupsMsg").hidden = true;
        } catch (e) {
          showBackupsMsg(i18n.t("clone.importFailed") + " " + (e.message || e), true);
        }
      });
    }

    const apply = $("cloneApplyBtn");
    if (apply) onActivate(apply, applyCloneNow);

    /* Choix d'un dossier pour un chemin sans equivalent : on reutilise
       le selecteur de dossier deja present, plutot qu'un champ texte ou
       il faudrait taper un chemin a l'aveugle.
       Reuses the existing folder picker rather than a blind text box. */
    document.addEventListener("click", (e) => {
      const btn = e.target.closest && e.target.closest(".clone-path-pick");
      if (!btn) return;
      const id = btn.dataset.path;
      choosePath({ kind: "folder", onPick: (picked) => {
        clonePathChoices[id] = picked;
        if (cloneInfo) $("cloneBody").innerHTML = cloneSummaryHtml(cloneInfo);
      } });
    });
    document.addEventListener("click", (e) => {
      if (e.target && e.target.id === "cloneReloadBtn") location.reload();
    });

    wirePageTransfer();
  }

  /* ---------- Export / import d'UNE page / one page's transfer ----------
     Meme forme que le clone complet juste au-dessus -- memes cases, meme
     apercu avant ecriture, meme selecteur de dossier -- parce que c'est
     le meme geste a une autre echelle. Deux interfaces differentes pour
     deux portees du meme travail auraient oblige a reapprendre.
     The same shape as the full clone above, because it is the same
     gesture at another scale. */

  let pagexFile = null;      // fichier en attente d'import / file awaiting import
  let pagexInfo = null;      // ce que l'apercu a appris / what the preview learned
  const pagexPathChoices = {};

  function pagexOptions() {
    return {
      pageId: $("pagexPage") ? $("pagexPage").value : "",
      includeImages: $("pagexImages").checked,
      includeServiceKeys: $("pagexServiceKeys").checked,
      includePersonalSecrets: $("pagexPersonal").checked,
      passphrase: $("pagexPersonal").checked ? $("pagexPassphrase").value : ""
    };
  }

  function showPagexMsg(text, isError) {
    const el = $("pagexMsg");
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("backups-msg-error", !!isError);
  }

  /* La liste des pages vient du SERVEUR et non de l'etat du navigateur :
     c'est lui qui detient la disposition enregistree, et une page creee
     depuis un autre ecran doit figurer dans la liste.
     The page list comes from the SERVER, which holds the saved layout: a
     page created from another screen must appear in the list. */
  async function loadPagexPages(selectId) {
    const sel = $("pagexPage");
    if (!sel) return;
    try {
      const r = await fetch("/api/page/list");
      const d = await r.json();
      const pages = Array.isArray(d.pages) ? d.pages : [];
      sel.innerHTML = pages.map((p, i) => {
        const name = p.name || (p.id === "main"
          ? i18n.t("pagex.mainPage")
          : i18n.t("pagex.pageN").replace("{n}", i + 1));
        return `<option value="${escapeHtmlAttr(p.id)}">${escapeHtml(name)} · `
          + escapeHtml(i18n.t("pagex.tileCount").replace("{n}", p.tiles)) + `</option>`;
      }).join("");
      if (selectId) sel.value = selectId;
    } catch (e) {
      sel.innerHTML = "";
    }
  }

  async function exportPage() {
    const btn = $("pagexExportBtn");
    if (!btn) return;
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = i18n.t("clone.working");
    try {
      const res = await fetch("/api/page/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pagexOptions())
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const blob = await res.blob();
      const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/);
      downloadBlob(blob, name ? name[1] : "piboard-page.zip");
      showPagexMsg(i18n.t("pagex.exported").replace("{size}", formatSize(blob.size)));
    } catch (e) {
      showPagexMsg(i18n.t("pagex.exportFailed") + " " + (e.message || e), true);
    } finally {
      btn.disabled = false;
      btn.textContent = was;
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function pagexSummaryHtml(info) {
    const line = (label, value) => `<div class="clone-line"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`;
    const m = info.manifest || {};
    let html = "";

    if (!info.intact) {
      html += `<p class="clone-warn">${escapeHtml(i18n.t("pagex.damaged"))}</p>`;
    }
    if (info.newer) {
      html += `<p class="clone-warn">${escapeHtml(i18n.t("clone.newer"))}</p>`;
    }

    html += line(i18n.t("pagex.info.page"), info.page && info.page.name ? info.page.name : i18n.t("pagex.unnamed"));
    html += line(i18n.t("pagex.info.from"), (m.platform || "?") + (m.appVersion ? " · v" + m.appVersion : ""));
    html += line(i18n.t("pagex.info.tiles"), String((info.counts && info.counts.tiles) || 0));
    if (info.widgets && info.widgets.length) html += line(i18n.t("pagex.info.widgets"), info.widgets.join(", "));
    html += line(i18n.t("pagex.info.images"),
      ((info.counts && info.counts.media) || 0) + " · " + formatSize((info.counts && info.counts.mediaBytes) || 0));
    html += line(i18n.t("pagex.info.theme"), i18n.t(info.hasTheme ? "common.yes" : "common.no"));

    /* La DESTINATION, qui est le vrai choix de cette fenetre. Elle est
       posee avant les details : c'est elle qui decide si quelque chose
       sera ecrase, et c'est donc elle qu'on doit lire en premier.
       The DESTINATION is this window's real choice, and the one that
       decides whether anything gets overwritten -- so it comes first. */
    const pages = Array.isArray(info.existingPages) ? info.existingPages : [];
    const opts = pages.map((p, i) => {
      const name = p.name || (p.id === "main" ? i18n.t("pagex.mainPage") : i18n.t("pagex.pageN").replace("{n}", i + 1));
      return `<option value="${escapeHtmlAttr(p.id)}">${escapeHtml(name)} · `
        + escapeHtml(i18n.t("pagex.tileCount").replace("{n}", p.tiles)) + `</option>`;
    }).join("");
    html += `<div class="clone-section"><h4>${escapeHtml(i18n.t("pagex.dest.title"))}</h4>
      <label class="field checkbox"><input type="radio" name="pagexMode" value="new" checked>
        <span>${escapeHtml(i18n.t("pagex.dest.new"))}</span></label>
      <label class="field checkbox"><input type="radio" name="pagexMode" value="replace">
        <span>${escapeHtml(i18n.t("pagex.dest.replace"))}</span></label>
      <label class="field checkbox"><input type="radio" name="pagexMode" value="merge">
        <span>${escapeHtml(i18n.t("pagex.dest.merge"))}</span></label>
      <label class="field" id="pagexTargetField" hidden>
        <span>${escapeHtml(i18n.t("pagex.dest.which"))}</span>
        <select id="pagexTarget">${opts}</select>
      </label>
      <small class="field-hint">${escapeHtml(i18n.t("pagex.dest.hint"))}</small></div>`;

    if (info.needsPassphrase) {
      html += `<div class="clone-section"><h4>${escapeHtml(i18n.t("pagex.passphraseNeeded"))}</h4>
        <input type="password" id="pagexImportPassphrase" autocomplete="off" spellcheck="false"></div>`;
    }

    const paths = Array.isArray(info.paths) ? info.paths : [];
    if (paths.length) {
      html += `<div class="clone-section"><h4>${escapeHtml(i18n.t("pagex.paths"))}</h4>`;
      for (const p of paths) {
        const chosen = pagexPathChoices[p.tile + "." + p.key];
        const to = chosen || p.to;
        html += `<div class="clone-path"><div class="clone-path-from">${escapeHtml(p.widget || "")} · ${escapeHtml(p.from || "")}</div>`
          + (to
            ? `<div class="clone-path-to">→ ${escapeHtml(to)}</div>`
            : `<div class="clone-path-to clone-path-missing">${escapeHtml(i18n.t("pagex.pathChoose"))}</div>`)
          + `<button type="button" class="btn small pagex-path-pick" data-path="${escapeHtmlAttr(p.tile + "." + p.key)}">${escapeHtml(i18n.t("pagex.pathPick"))}</button></div>`;
      }
      html += `</div>`;
    }

    html += `<p class="field-hint">${escapeHtml(i18n.t("pagex.safety"))}</p>`;
    return html;
  }

  function openPagexPreview(file, info) {
    pagexFile = file;
    pagexInfo = info;
    for (const k of Object.keys(pagexPathChoices)) delete pagexPathChoices[k];
    $("pagexBody").innerHTML = pagexSummaryHtml(info);
    syncPagexTarget();
    $("pagexApplyBtn").disabled = !info.intact;
    $("pagexModal").hidden = false;
  }

  /* Le choix de la page de destination ne concerne QUE « remplacer » et
     « fusionner » : le laisser visible pour « nouvelle page » ferait
     croire qu'on va ecrire dans la page affichee.
     The destination page only concerns "replace" and "merge": leaving it
     visible for "new page" would suggest writing into the shown page. */
  function syncPagexTarget() {
    const mode = pagexMode();
    const field = $("pagexTargetField");
    if (field) field.hidden = mode === "new";
    const apply = $("pagexApplyBtn");
    if (apply) apply.textContent = i18n.t(mode === "new" ? "pagex.applyNew" : "pagex.apply");
  }

  function pagexMode() {
    const checked = document.querySelector('input[name="pagexMode"]:checked');
    return checked ? checked.value : "new";
  }

  async function applyPageNow() {
    if (!pagexFile) return;
    const btn = $("pagexApplyBtn");
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = i18n.t("clone.working");
    try {
      const form = new FormData();
      form.append("file", pagexFile);
      form.append("mode", pagexMode());
      const target = $("pagexTarget");
      if (target) form.append("targetPageId", target.value);
      form.append("paths", JSON.stringify(pagexPathChoices));
      const pass = $("pagexImportPassphrase");
      if (pass) form.append("passphrase", pass.value);
      const res = await fetch("/api/page/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      $("pagexBody").innerHTML = pagexReportHtml(data);
      $("pagexActions").innerHTML =
        `<button type="button" class="btn primary" id="pagexReloadBtn">${escapeHtml(i18n.t("pagex.reload"))}</button>`;
    } catch (e) {
      showPagexMsg(i18n.t("pagex.importFailed") + " " + (e.message || e), true);
      $("pagexModal").hidden = true;
    } finally {
      btn.textContent = was;
    }
  }

  function pagexReportHtml(data) {
    const r = data.report || {};
    const line = (label, value) => `<div class="clone-line"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`;
    let html = `<p>${escapeHtml(i18n.t("pagex.done"))}</p>`;
    html += line(i18n.t("pagex.info.tiles"), String(r.tiles || 0));
    html += line(i18n.t("pagex.info.images"), String(r.media || 0));
    if (r.secrets) html += line(i18n.t("clone.report.secrets"), String(r.secrets));
    if (r.themeAdded) html += line(i18n.t("pagex.info.theme"), r.themeAdded);
    for (const w of (r.warnings || [])) {
      const key = w.code === "theme-exists" ? "pagex.warn.themeExists"
        : w.code === "passphrase-missing" ? "clone.report.passphraseMissing"
          : w.code === "passphrase-wrong" ? "clone.report.passphraseWrong" : null;
      if (key) html += `<p class="clone-warn">${escapeHtml(i18n.t(key))}</p>`;
    }
    /* La sauvegarde prise avant ecriture est RAPPELEE ici, et
       telechargeable : savoir qu'un retour arriere existe au moment ou
       l'on vient d'ecraser une page vaut mieux que de le decouvrir en
       cherchant.
       The backup taken before writing is recalled here, and
       downloadable: knowing a way back exists at the moment one has just
       overwritten a page beats discovering it while searching. */
    if (data.safety) {
      html += `<p class="field-hint">${escapeHtml(i18n.t("pagex.safetyDone"))}</p>`;
      html += `<div class="backups-actions"><button type="button" class="btn small" id="pagexSafetyDl" data-id="${escapeHtmlAttr(data.safety)}">`
        + escapeHtml(i18n.t("pagex.safetyDownload")) + `</button></div>`;
    }
    return html;
  }

  function wirePageTransfer() {
    if (!$("pageTransferBox")) return;
    loadPagexPages();

    const personal = $("pagexPersonal");
    if (personal) {
      const sync = () => {
        $("pagexPassphraseField").hidden = !personal.checked;
        $("pagexPersonalWarn").hidden = !personal.checked;
      };
      personal.addEventListener("change", sync);
      sync();
    }

    const exportBtn = $("pagexExportBtn");
    if (exportBtn) onActivate(exportBtn, exportPage);

    const importBtn = $("pagexImportBtn");
    const input = $("pagexImportInput");
    if (importBtn && input) {
      onActivate(importBtn, () => input.click());
      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        showPagexMsg(i18n.t("clone.reading"));
        try {
          const info = await inspectPageFile(file);
          showPagexMsg("");
          openPagexPreview(file, info);
        } catch (e) {
          showPagexMsg(i18n.t("pagex.importFailed") + " " + (e.message || e), true);
        }
      });
    }

    const apply = $("pagexApplyBtn");
    if (apply) onActivate(apply, applyPageNow);

    document.addEventListener("change", (e) => {
      if (e.target && e.target.name === "pagexMode") syncPagexTarget();
    });
    document.addEventListener("click", (e) => {
      const pick = e.target.closest && e.target.closest(".pagex-path-pick");
      if (pick) {
        const id = pick.dataset.path;
        choosePath({ kind: "folder", onPick: (picked) => {
          pagexPathChoices[id] = picked;
          if (pagexInfo) { $("pagexBody").innerHTML = pagexSummaryHtml(pagexInfo); syncPagexTarget(); }
        } });
        return;
      }
      if (e.target && e.target.id === "pagexReloadBtn") location.reload();
      if (e.target && e.target.id === "pagexSafetyDl") {
        /* Meme route que la liste des sauvegardes : une seule facon de
           recuperer un fichier de sauvegarde, pas deux.
           The same route as the backups list: one way to fetch a
           backup file, not two. */
        window.open("/api/backups/" + encodeURIComponent(e.target.dataset.id) + "/download", "_blank");
      }
    });
  }

  async function inspectPageFile(file) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/page/inspect", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
    return data;
  }

  function wireContribute() {
    const bug = $("btnReportBug");
    const feature = $("btnRequestFeature");
    if (bug) {
      onActivate(bug, () => openContribute("bug"));
      bug.addEventListener("contextmenu", (e) => { e.preventDefault(); openQr(contributeUrl("bug"), i18n.t("contribute.bug")); });
    }
    if (feature) {
      onActivate(feature, () => openContribute("feature"));
      feature.addEventListener("contextmenu", (e) => { e.preventDefault(); openQr(contributeUrl("feature"), i18n.t("contribute.feature")); });
    }
    const qrClose = $("qrClose");
    if (qrClose) onActivate(qrClose, () => { $("qrModal").hidden = true; });
    const qrCopy = $("qrCopy");
    if (qrCopy) {
      onActivate(qrCopy, () => {
        const text = $("qrUrl").textContent;
        if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
        qrCopy.textContent = i18n.t("qr.copied");
        setTimeout(() => { qrCopy.textContent = i18n.t("qr.copy"); }, 2000);
      });
    }
  }

  function wireFolderPicker() {
    onActivate($("folderClose"), closeFolderPicker);
    onActivate($("folderCancel"), closeFolderPicker);
    onActivate($("folderRoots"), () => loadRoots());
    onActivate($("folderCreate"), () => createFolder());
    $("folderNewName").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); createFolder(); }
    });
    onActivate($("folderChoose"), () => pickFolderNow(folderPicker.current));
  }

  /* ============================================================
     Bibliotheque d'images
     ============================================================
     Une seule fenetre pour les trois usages (fond de page, tuile Logo,
     diaporama). Elle ne connait pas ses appelants : on lui passe une
     destination -- l'identifiant media de la tuile -- et ce qu'il faut
     faire une fois l'image copiee. Le serveur copie l'image de la
     bibliotheque vers le dossier de la tuile (voir server/library.js
     pour le pourquoi de la copie).

     A single window for the three uses (page background, Logo tile,
     slideshow). It does not know its callers: it is handed a
     destination -- the tile's media id -- and what to do once the image
     is copied. The server copies the library image into the tile's
     folder (see server/library.js for why a copy). */
  const libraryState = {
    items: [],
    sections: [],
    categories: [],
    target: null,     // identifiant media de destination / destination media id
    onPicked: null,   // rappel apres copie / callback after copying
    section: "backgrounds",
    manage: false,    // ouverte depuis les reglages, sans destination / opened from the settings, no destination
    selected: null,   // identifiant de l'element ouvert dans le panneau de detail / id shown in the detail panel
    showHidden: false,
    usage: null
  };

  let libraryLoadSeq = 0;

  /* Remplace {nom} dans un texte traduit. Replaces {name} in a translated text. */
  function libFmt(key, vars) {
    return i18n.t(key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  }

  function librarySectionLabel(section) {
    return i18n.t("library.section." + section);
  }

  /* `opts.pickOnly` : choisir une image SANS la copier nulle part (le
     rappel recoit { id, url, file }). Sert a tirer un theme d'un fond.
     `opts.manage` : ouverture depuis les reglages generaux (1.155.0) --
     pas de destination, un clic sur une image ouvre son panneau de detail
     (renommer, deplacer, utiliser...) au lieu de la choisir.
     `opts.pickOnly`: pick an image WITHOUT copying it anywhere (the
     callback receives { id, url, file }). Used to derive a theme from a
     background.
     `opts.manage`: opened from the general settings (1.155.0) -- no
     destination, a click on an image opens its detail panel (rename,
     move, use...) instead of picking it. */
  function openLibrary(target, section, onPicked, opts) {
    libraryState.target = target;
    libraryState.pickOnly = !!(opts && opts.pickOnly);
    libraryState.manage = !!(opts && opts.manage);
    libraryState.onPicked = onPicked || null;
    libraryState.selected = null;
    libraryState.showHidden = false;
    if (section) libraryState.section = section;
    $("libraryHidden").checked = false;
    $("libraryHiddenBox").hidden = !libraryState.manage;
    $("libraryUrlRow").hidden = true;
    $("libraryDrop").hidden = true;
    $("libraryModal").hidden = false;
    refreshLibrary();
    refreshPhotosButton();
  }

  function openLibraryManager() {
    openLibrary(null, libraryState.section || "backgrounds", null, { manage: true });
  }

  function closeLibrary() {
    $("libraryModal").hidden = true;
    $("libraryDetail").hidden = true;
    // Les reglages, derriere, affichent la place occupee : elle a pu bouger.
    // The settings behind show the space taken: it may have changed.
    refreshLibraryUsage();
  }

  function librarySetStatus(text, kind) {
    const el = $("libraryStatus");
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("library-status-err", kind === "err");
  }

  /* Place occupee : une phrase pour les reglages, une pour le pied de la
     fenetre (avec le compte de la section affichee). Un echec reste
     silencieux -- c'est une information de confort, pas une fonction.
     Space taken: one sentence for the settings, one for the window's foot
     (with the displayed section's count). A failure stays silent -- it is
     a convenience, not a feature. */
  function libraryUsageText(u, withSection) {
    if (!u || !u.user) return "";
    const parts = [u.user.count
      ? libFmt("library.usage.mine", { n: u.user.count, size: formatSize(u.user.bytes) })
      : i18n.t("library.usage.none")];
    if (withSection && u.user.sections && u.user.sections[libraryState.section]) {
      parts.push(libFmt("library.usage.section", { n: u.user.sections[libraryState.section].count, max: u.maxPerSection }));
    }
    if (u.builtin && u.builtin.count) parts.push(libFmt("library.usage.shipped", { n: u.builtin.count }));
    if (u.hidden) parts.push(libFmt("library.usage.hidden", { n: u.hidden }));
    if (u.disk && u.disk.total) parts.push(libFmt("library.usage.free", { size: formatSize(u.disk.free) }));
    return parts.join(" · ");
  }

  async function refreshLibraryUsage() {
    try {
      const r = await fetch("/api/library-usage");
      if (!r.ok) throw new Error("status " + r.status);
      libraryState.usage = await r.json();
    } catch (e) {
      return;
    }
    const inSettings = $("setLibraryUsage");
    if (inSettings) inSettings.textContent = libraryUsageText(libraryState.usage, false);
    const inWindow = $("libraryUsage");
    if (inWindow) inWindow.textContent = libraryState.manage ? libraryUsageText(libraryState.usage, true) : "";
  }

  async function refreshLibrary() {
    const grid = $("libraryGrid");
    if (!grid) return;
    grid.innerHTML = `<p class="field-hint">${i18n.t("library.loading")}</p>`;
    librarySetStatus("");
    refreshLibraryUsage();
    /* Chaque appel porte un numero : si l'utilisateur change de section
       pendant un chargement, la reponse la plus ancienne ne vient pas
       ecraser la plus recente.
       Each call carries a number: if the user switches section during a
       load, the older answer does not overwrite the newer one. */
    const seq = ++libraryLoadSeq;
    let failure = null;
    try {
      const hidden = libraryState.manage && libraryState.showHidden ? "&hidden=1" : "";
      const r = await fetch("/api/library?section=" + encodeURIComponent(libraryState.section) + hidden);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || ("status " + r.status));
      if (seq !== libraryLoadSeq) return;
      libraryState.items = Array.isArray(data.items) ? data.items : [];
      libraryState.sections = Array.isArray(data.sections) && data.sections.length ? data.sections : ["backgrounds", "logos", "photos"];
      libraryState.categories = Array.isArray(data.categories) ? data.categories : [];
    } catch (e) {
      if (seq !== libraryLoadSeq) return;
      console.warn("[piboard] bibliotheque", e);
      libraryState.items = [];
      failure = e;
    }
    /* L'affichage est lui aussi protege : une erreur ici laissait le
       message « Chargement... » en place indefiniment, sans rien dire.
       Un echec doit se VOIR, et se distinguer d'un chargement en cours.
       Rendering is guarded too: an error here used to leave the
       "Loading..." message in place forever, silently. A failure must
       SHOW, and be told apart from a load in progress. */
    try {
      renderLibraryFilters();
      if (failure) {
        grid.innerHTML = `<p class="field-hint library-status-err">${escapeHtml(i18n.t("library.loadFailed"))}</p>`;
        librarySetStatus(String(failure.message || failure), "err");
      } else {
        renderLibraryGrid();
      }
    } catch (e) {
      console.error("[piboard] affichage de la bibliotheque", e);
      grid.innerHTML = `<p class="field-hint library-status-err">${escapeHtml(i18n.t("library.loadFailed"))}</p>`;
      librarySetStatus(String(e.message || e), "err");
    }
    renderLibraryDetail();
  }

  function renderLibraryFilters() {
    const sectionSel = $("librarySection");
    const catSel = $("libraryCategory");
    if (sectionSel) {
      sectionSel.innerHTML = libraryState.sections
        .map((s) => `<option value="${s}" ${s === libraryState.section ? "selected" : ""}>${i18n.t("library.section." + s)}</option>`)
        .join("");
    }
    if (catSel) {
      const current = catSel.value;
      catSel.innerHTML = `<option value="">${i18n.t("library.category.any")}</option>` +
        libraryState.categories.map((c) => `<option value="${escapeHtmlAttr(c)}">${escapeHtml(c)}</option>`).join("");
      catSel.value = libraryState.categories.includes(current) ? current : "";
    }
  }

  function renderLibraryGrid() {
    const grid = $("libraryGrid");
    if (!grid) return;
    const cat = $("libraryCategory").value;
    const tone = $("libraryTone").value;
    const q = String($("librarySearch").value || "").trim().toLowerCase();

    const items = libraryState.items.filter((it) => {
      if (cat && it.category !== cat) return false;
      if (tone && it.tone !== tone) return false;
      if (q && !((it.name || "") + " " + (it.category || "") + " " + (it.author || "")).toLowerCase().includes(q)) return false;
      return true;
    });

    if (!items.length) {
      grid.innerHTML = `<p class="field-hint">${i18n.t("library.empty")}</p>`;
      return;
    }

    grid.innerHTML = items.map((it) => `
      <div class="library-item${it.hidden ? " library-item-hidden" : ""}${it.id === libraryState.selected ? " selected" : ""}" data-id="${escapeHtmlAttr(it.id)}">
        <img src="${escapeHtmlAttr(it.thumb || it.url)}" alt="" loading="lazy">
        <span class="library-item-name">${escapeHtml(it.name)}</span>
        <span class="library-item-meta">${escapeHtml([
          it.hidden ? i18n.t("library.hiddenTag") : "",
          it.category || "",
          it.width && it.height ? it.width + "×" + it.height : "",
          it.author ? "© " + it.author : ""
        ].filter(Boolean).join(" · "))}</span>
        ${it.hidden
          ? `<button type="button" class="library-item-del library-item-restore" data-origin="${it.origin}"
                title="${escapeHtmlAttr(i18n.t("library.restore"))}">↺</button>`
          : `<button type="button" class="library-item-del" data-origin="${it.origin}"
                title="${escapeHtmlAttr(i18n.t(it.origin === "user" ? "library.delete" : "library.hide"))}">&times;</button>`}
      </div>`).join("");

    grid.querySelectorAll(".library-item").forEach((el) => {
      onActivate(el, (e) => {
        if (e && e.target && e.target.closest(".library-item-del")) return;
        // Depuis les reglages il n'y a pas de destination : un clic
        // ouvre le panneau de detail au lieu de « choisir ».
        // From the settings there is no destination: a click opens the
        // detail panel instead of "picking".
        if (libraryState.manage) { selectLibraryItem(el.dataset.id); return; }
        pickLibraryItem(el.dataset.id);
      });
      onActivate(el.querySelector(".library-item-del"), async (e) => {
        if (e) e.stopPropagation();
        const btn = el.querySelector(".library-item-del");
        if (btn.classList.contains("library-item-restore")) { restoreLibraryItem(el.dataset.id); return; }
        deleteLibraryItem(el.dataset.id, btn.dataset.origin === "user");
      });
    });
  }

  async function deleteLibraryItem(id, isUser) {
    // Un element livre est masque, pas efface : il reviendrait a la
    // mise a jour suivante, et l'utilisateur croirait a un bug.
    // A shipped item is hidden, not erased: it would come back with
    // the next update and the user would think it a bug.
    if (!window.confirm(i18n.t(isUser ? "library.deleteConfirm" : "library.hideConfirm"))) return;
    await fetch("/api/library/" + encodeURIComponent(id), { method: "DELETE" }).catch(() => null);
    if (libraryState.selected === id && !libraryState.showHidden) libraryState.selected = null;
    refreshLibrary();
  }

  async function restoreLibraryItem(id) {
    await fetch("/api/library/" + encodeURIComponent(id) + "/restore", { method: "POST" }).catch(() => null);
    refreshLibrary();
  }

  function selectLibraryItem(id) {
    libraryState.selected = libraryState.selected === id ? null : id;
    $("libraryGrid").querySelectorAll(".library-item").forEach((el) => {
      el.classList.toggle("selected", el.dataset.id === libraryState.selected);
    });
    renderLibraryDetail();
  }

  /* Panneau de detail d'une image (fenetre ouverte depuis les reglages).
     Il agit sur UNE image a la fois : renommer, changer de section,
     l'utiliser tout de suite, la supprimer ou la masquer. Un element livre
     n'a que « utiliser » et « masquer » : sa fiche et son emplacement
     appartiennent a l'application, que la mise a jour remettrait comme
     avant.
     Detail panel of one image (window opened from the settings). It acts
     on ONE image at a time: rename, change section, use it right away,
     delete or hide it. A shipped item only has "use" and "hide": its sheet
     and location belong to the application, which an update would put
     back as they were. */
  function renderLibraryDetail() {
    const box = $("libraryDetail");
    const it = libraryState.manage ? libraryState.items.find((x) => x.id === libraryState.selected) : null;
    if (!it) {
      if (libraryState.selected && libraryState.manage) libraryState.selected = null;
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const isUser = it.origin === "user";
    const sectionOpts = libraryState.sections.filter((s) => s !== it.section)
      .map((s) => `<option value="${s}">${escapeHtml(librarySectionLabel(s))}</option>`).join("");
    const toneOpts = [["", "library.detail.toneNone"], ["light", "library.tone.light"], ["dark", "library.tone.dark"]]
      .map(([v, k]) => `<option value="${v}" ${(it.tone || "") === v ? "selected" : ""}>${escapeHtml(i18n.t(k))}</option>`).join("");
    const catList = libraryState.categories.map((c) => `<option value="${escapeHtmlAttr(c)}"></option>`).join("");

    box.innerHTML = `
      <div class="library-detail-head">
        <img src="${escapeHtmlAttr(it.thumb || it.url)}" alt="">
        <div class="library-detail-title">
          <strong>${escapeHtml(it.name)}</strong>
          <small>${escapeHtml([it.file, it.bytes ? formatSize(it.bytes) : "", it.width && it.height ? it.width + "×" + it.height : ""].filter(Boolean).join(" · "))}</small>
        </div>
        <button type="button" class="btn small" data-act="close">${escapeHtml(i18n.t("library.detail.close"))}</button>
      </div>
      <div class="library-detail-body">
        ${isUser ? `
        <div class="library-detail-row">
          <label>${escapeHtml(i18n.t("library.detail.name"))}<input type="text" data-f="name" maxlength="80" value="${escapeHtmlAttr(it.name)}"></label>
          <label>${escapeHtml(i18n.t("library.detail.category"))}<input type="text" data-f="category" maxlength="40" list="libraryCatList" value="${escapeHtmlAttr(it.category || "")}"><datalist id="libraryCatList">${catList}</datalist></label>
          <label>${escapeHtml(i18n.t("library.detail.tone"))}<select data-f="tone">${toneOpts}</select></label>
          <button type="button" class="btn small primary" data-act="save">${escapeHtml(i18n.t("library.detail.save"))}</button>
        </div>
        <div class="library-detail-row">
          <label>${escapeHtml(i18n.t("library.detail.move"))}<select data-f="section">${sectionOpts}</select></label>
          <button type="button" class="btn small" data-act="move">${escapeHtml(i18n.t("library.detail.moveGo"))}</button>
        </div>` : `<p class="field-hint">${escapeHtml(i18n.t("library.detail.shipped"))}</p>`}
        <div class="library-detail-row">
          <span class="library-detail-label">${escapeHtml(i18n.t("library.detail.use"))}</span>
          <button type="button" class="btn small" data-act="useBg">${escapeHtml(i18n.t("library.detail.useBg"))}</button>
          <button type="button" class="btn small" data-act="useSaver">${escapeHtml(i18n.t("library.detail.useSaver"))}</button>
          <span class="library-spacer"></span>
          ${it.hidden
            ? `<button type="button" class="btn small" data-act="restore">${escapeHtml(i18n.t("library.restore"))}</button>`
            : `<button type="button" class="btn small danger" data-act="delete">${escapeHtml(i18n.t(isUser ? "library.delete" : "library.hide"))}</button>`}
        </div>
      </div>`;
    box.hidden = false;

    const act = (name, fn) => {
      const b = box.querySelector(`[data-act="${name}"]`);
      if (b) onActivate(b, fn);
    };
    const val = (f) => { const el = box.querySelector(`[data-f="${f}"]`); return el ? el.value : ""; };
    act("close", () => selectLibraryItem(it.id));
    act("save", () => saveLibraryMeta(it, { name: val("name"), category: val("category"), tone: val("tone") }));
    act("move", () => moveLibraryItem(it, val("section")));
    act("useBg", () => useLibraryItemAsBackground(it));
    act("useSaver", () => useLibraryItemForScreensaver(it));
    act("delete", () => deleteLibraryItem(it.id, isUser));
    act("restore", () => restoreLibraryItem(it.id));
    box.querySelectorAll("input[data-f]").forEach((input) => {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); saveLibraryMeta(it, { name: val("name"), category: val("category"), tone: val("tone") }); }
      });
    });
  }

  async function saveLibraryMeta(it, patch) {
    try {
      const r = await fetch("/api/library/" + encodeURIComponent(it.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch)
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || ("status " + r.status));
      await refreshLibrary();
      librarySetStatus(i18n.t("library.detail.saved"));
    } catch (e) {
      console.warn("[piboard] bibliotheque : enregistrement", e);
      librarySetStatus(i18n.t("library.detail.failed"), "err");
    }
  }

  async function moveLibraryItem(it, section) {
    if (!section) return;
    try {
      const r = await fetch("/api/library/" + encodeURIComponent(it.id) + "/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section })
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || ("status " + r.status));
      // L'image quitte la section affichee : on suit l'utilisateur la ou
      // elle est allee, pour qu'il la retrouve plutot que de la perdre de
      // vue. The image leaves the displayed section: we follow the user to
      // where it went so they find it rather than lose sight of it.
      libraryState.section = section;
      libraryState.selected = out.id;
      await refreshLibrary();
      librarySetStatus(libFmt("library.detail.moved", { section: librarySectionLabel(section) }));
    } catch (e) {
      console.warn("[piboard] bibliotheque : deplacement", e);
      librarySetStatus(libraryErrorText(e, "library.detail.failed"), "err");
    }
  }

  /* « Utiliser maintenant » : meme chemin que le choix depuis une tuile
     -- l'image est COPIEE dans le dossier media de la destination (voir
     server/library.js pour le pourquoi) -- mais sans avoir a ouvrir la
     fenetre du fond de page ni celle de l'ecran de veille.
     "Use now": same path as picking from a tile -- the image is COPIED
     into the destination's media folder (see server/library.js for why)
     -- but without having to open the page background or screen saver
     windows. */
  async function copyLibraryItemTo(mediaId, id) {
    const r = await fetch("/api/media/" + encodeURIComponent(mediaId) + "/from-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || ("status " + r.status));
    return out;
  }

  async function useLibraryItemAsBackground(it) {
    try {
      librarySetStatus(i18n.t("library.copying"));
      const index = activePageIndex;
      const out = await copyLibraryItemTo(backgroundMediaId(index), it.id);
      pageBgIndex = index;
      commitPageBackground({ image: out.name });
      const p = pageAt(index);
      const label = (p && p.name) || (i18n.t("dash.page") + " " + (index + 1));
      librarySetStatus(libFmt("library.detail.usedBg", { page: label }));
    } catch (e) {
      console.warn("[piboard] bibliotheque : fond de page", e);
      librarySetStatus(i18n.t("library.copyFailed"), "err");
    }
  }

  async function useLibraryItemForScreensaver(it) {
    try {
      librarySetStatus(i18n.t("library.copying"));
      await copyLibraryItemTo(SS_MEDIA_ID, it.id);
      loadScreensaverMedia();
      librarySetStatus(i18n.t("library.detail.usedSaver"));
    } catch (e) {
      console.warn("[piboard] bibliotheque : ecran de veille", e);
      librarySetStatus(i18n.t("library.copyFailed"), "err");
    }
  }

  async function pickLibraryItem(id) {
    if (libraryState.pickOnly) {
      const it = libraryState.items.find((x) => x.id === id);
      closeLibrary();
      if (it && libraryState.onPicked) libraryState.onPicked({ id, url: it.url, file: it.file, name: it.name });
      return;
    }
    if (!libraryState.target) return;
    librarySetStatus(i18n.t("library.copying"));
    try {
      const out = await copyLibraryItemTo(libraryState.target, id);
      librarySetStatus("");
      closeLibrary();
      if (libraryState.onPicked) libraryState.onPicked(out.name);
    } catch (e) {
      console.warn("[piboard] copie depuis la bibliotheque", e);
      librarySetStatus(i18n.t("library.copyFailed"), "err");
    }
  }

  /* Traduit un message d'erreur du serveur en phrase lisible. Les codes
     du serveur sont en anglais et stables ; c'est ici qu'ils deviennent du
     texte pour l'utilisateur.
     Turns a server error message into a readable sentence. The server's
     codes are English and stable; this is where they become user text. */
  function libraryErrorText(err, fallbackKey) {
    const m = String((err && err.message) || err || "");
    const table = [
      [/not allowed/, "blocked"], [/invalid address/, "invalid"], [/host not found/, "notfound"],
      [/not an image/, "notimage"], [/too large|LIMIT_FILE_SIZE/, "toolarge"], [/timed out/, "timeout"],
      [/too many redirects/, "redirects"], [/empty file/, "empty"], [/unsupported file type/, "type"],
      [/library full/, "full"]
    ];
    for (const [re, key] of table) if (re.test(m)) return i18n.t("library.err." + key);
    const http = m.match(/^HTTP (\d+)/);
    if (http) return libFmt("library.err.http", { code: http[1] });
    return fallbackKey ? i18n.t(fallbackKey) : i18n.t("library.err.other");
  }

  /* Televersement groupe : un fichier par requete. Un fichier trop gros ou
     d'un mauvais type ne fait pas perdre les autres, et la progression se
     voit (3/12) sur un Raspberry Pi dont le disque est lent.
     Grouped upload: one file per request. A file too big or of the wrong
     type does not lose the others, and progress shows (3/12) on a
     Raspberry Pi with a slow disk. */
  async function uploadToLibrary(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const section = libraryState.section;
    let added = 0;
    const refused = [];
    for (let i = 0; i < files.length; i++) {
      librarySetStatus(libFmt("library.uploadProgress", { i: i + 1, n: files.length }));
      const form = new FormData();
      form.append("images", files[i]);
      try {
        const r = await fetch("/api/library/" + encodeURIComponent(section), { method: "POST", body: form });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || ("status " + r.status));
        added += (out.added || []).length;
        for (const rej of out.rejected || []) refused.push(rej.name);
      } catch (e) {
        console.warn("[piboard] ajout a la bibliotheque", files[i].name, e);
        refused.push(files[i].name);
      }
    }
    await refreshLibrary();
    if (!refused.length) {
      librarySetStatus(libFmt("library.uploaded", { n: added, section: librarySectionLabel(section) }));
    } else {
      const names = refused.slice(0, 3).join(", ") + (refused.length > 3 ? "…" : "");
      librarySetStatus(added
        ? libFmt("library.uploadPartial", { n: added, m: refused.length, names })
        : i18n.t("library.uploadFailed") + " " + names, "err");
    }
  }

  async function addLibraryFromUrl() {
    const input = $("libraryUrl");
    const url = String(input.value || "").trim();
    if (!url) return;
    librarySetStatus(i18n.t("library.urlAdding"));
    try {
      const r = await fetch("/api/library-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: libraryState.section, url })
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || ("status " + r.status));
      input.value = "";
      $("libraryUrlRow").hidden = true;
      await refreshLibrary();
      librarySetStatus(i18n.t("library.urlAdded"));
    } catch (e) {
      console.warn("[piboard] bibliotheque : ajout par adresse", e);
      librarySetStatus(i18n.t("library.uploadFailed") + " (" + libraryErrorText(e) + ")", "err");
    }
  }

  /* Glisser-deposer : on ne prend que les vrais fichiers (pas un texte ou
     un lien glisse depuis la page), et un compteur d'entrees evite que le
     voile clignote quand le curseur passe d'un element a l'autre.
     Drag and drop: only real files are taken (not text or a link dragged
     from the page), and an enter counter keeps the veil from flickering
     as the cursor moves from one element to another. */
  function wireLibraryDrop() {
    const card = $("libraryCard");
    const veil = $("libraryDrop");
    if (!card || !veil) return;
    let depth = 0;
    const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files"));
    const hide = () => { depth = 0; veil.hidden = true; };
    card.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      veil.querySelector("span").textContent = libFmt("library.drop", { section: librarySectionLabel(libraryState.section) });
      veil.hidden = false;
    });
    card.addEventListener("dragover", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    card.addEventListener("dragleave", (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) veil.hidden = true;
    });
    card.addEventListener("drop", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      hide();
      const files = Array.from(e.dataTransfer.files || []).filter((f) =>
        /^image\//.test(f.type || "") || /\.(jpe?g|png|gif|webp|svg)$/i.test(f.name || ""));
      if (files.length) uploadToLibrary(files);
    });
  }

  /* Catalogue en ligne : on liste ce qui est disponible, et chaque
     element se telecharge a la demande dans la bibliotheque
     personnelle. Rien n'est rapatrie automatiquement -- une connexion
     de campagne n'a pas a subir un pre-chargement decide par le
     tableau de bord.
     Online catalogue: we list what is available, and each item
     downloads on demand into the personal library. Nothing is fetched
     automatically -- a rural connection should not suffer a pre-fetch
     decided by the dashboard. */
  async function showLibraryCatalog() {
    const grid = $("libraryGrid");
    grid.innerHTML = `<p class="field-hint">${i18n.t("library.loading")}</p>`;
    let items = [];
    try {
      const r = await fetch("/api/library-catalog");
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || ("status " + r.status));
      items = (data.items || []).filter((i) => i.section === libraryState.section);
    } catch (e) {
      console.warn("[piboard] catalogue en ligne", e);
      grid.innerHTML = `<p class="field-hint">${i18n.t("library.catalogFailed")}</p>`;
      return;
    }
    if (!items.length) {
      grid.innerHTML = `<p class="field-hint">${i18n.t("library.catalogEmpty")}</p>`;
      return;
    }
    grid.innerHTML = items.map((it, i) => `
      <div class="library-item library-remote" data-idx="${i}">
        <img src="${escapeHtmlAttr(it.thumb || it.url)}" alt="" loading="lazy">
        <span class="library-item-name">${escapeHtml(it.name || it.file || "")}</span>
        <span class="library-item-meta">${escapeHtml([it.category || "", it.author ? "\u00a9 " + it.author : ""].filter(Boolean).join(" \u00b7 "))}</span>
        <button type="button" class="btn small library-get">${i18n.t("library.get")}</button>
      </div>`).join("");
    grid.querySelectorAll(".library-item").forEach((el) => {
      onActivate(el.querySelector(".library-get"), async (e) => {
        if (e) e.stopPropagation();
        librarySetStatus(i18n.t("library.downloading"));
        try {
          const r = await fetch("/api/library-catalog/fetch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entry: items[Number(el.dataset.idx)] })
          });
          const out = await r.json();
          if (!r.ok) throw new Error(out.error || ("status " + r.status));
          librarySetStatus("");
          refreshLibrary();
        } catch (err) {
          console.warn("[piboard] telechargement catalogue", err);
          librarySetStatus(i18n.t("library.downloadFailed"), "err");
        }
      });
    });
  }

  /* ============================================================
     Photos (Mac) : choisir des photos de la phototheque a importer
     ============================================================
     Une fenetre empilee au-dessus de la bibliotheque d'images. Elle ne
     modifie JAMAIS la phototheque : le serveur la lit en lecture seule
     (server/photosLibrary.js) et l'import COPIE les photos choisies dans
     une section de la bibliotheque PiBoard. Comme tous les selecteurs
     d'images passent par la bibliotheque (fonds de page, tuile Logo,
     diaporama, ecran de veille), ils en profitent tous. Le bouton
     n'apparait que sur un Mac ayant une phototheque.

     A window stacked above the image library. It NEVER modifies the
     Photos library: the server reads it read-only and the import COPIES
     the chosen photos into a section of the PiBoard library. All image
     pickers go through the library (page background, Logo tile,
     slideshow, screen saver), so they all benefit. The button only shows
     on a Mac that has a library. */
  const PHOTOS_PAGE = 120;
  const photosState = { libs: [], library: "", items: [], total: 0, missing: 0, selected: new Set(), seq: 0, albumsFor: "", importing: false,
    mode: "import", sel: null, onDone: null, albumList: [], selTotal: 0 };

  /* ---------- Mode "selection" (1.168.0) ----------
     La meme fenetre sert a CHOISIR ce que montre le diaporama ou
     l'ecran de veille, sans rien copier : albums entiers (mis a jour
     par la phototheque), photos cochees une a une, photos decochees
     dans un album. Le resultat est un petit texte JSON range dans le
     reglage ; le serveur en tire la liste (voir selectionMatcher dans
     server/photosLibrary.js).
     The same window CHOOSES what the slideshow or screen saver shows,
     copying nothing: whole albums (kept up to date by the library),
     photos ticked one by one, photos unticked inside an album. The
     result is a small JSON text kept in the setting. */
  function parsePhotosSelection(text) {
    let o = {};
    try { o = typeof text === "string" ? JSON.parse(text || "{}") : (text || {}); } catch (e) { o = {}; }
    if (!o || typeof o !== "object") o = {};
    return {
      albums: (Array.isArray(o.albums) ? o.albums : []).filter((a) => a && (a.id || a.title)).map((a) => ({ id: String(a.id || ""), title: String(a.title || "") })),
      include: new Set(Array.isArray(o.include) ? o.include.map(String) : []),
      exclude: new Set(Array.isArray(o.exclude) ? o.exclude.map(String) : [])
    };
  }
  function stringifyPhotosSelection(sel) {
    const empty = !sel.albums.length && !sel.include.size;
    if (empty) return "";
    return JSON.stringify({ albums: sel.albums, include: Array.from(sel.include), exclude: Array.from(sel.exclude) });
  }
  function photosSelectionSummary(text) {
    const sel = parsePhotosSelection(text);
    if (!sel.albums.length && !sel.include.size) return i18n.t("photoselect.none");
    const parts = [];
    if (sel.albums.length) parts.push(libFmt("photoselect.albums", { n: sel.albums.length }));
    if (sel.include.size) parts.push(libFmt("photoselect.photos", { n: sel.include.size }));
    if (sel.exclude.size) parts.push(libFmt("photoselect.excluded", { n: sel.exclude.size }));
    return parts.join(" \u00b7 ");
  }
  function toggleSelectionPhoto(it) {
    const S = photosState.sel;
    if (it.sel) {
      S.include.delete(it.id);
      if (it.cov) S.exclude.add(it.id);
      it.sel = false;
    } else {
      S.exclude.delete(it.id);
      if (!it.cov) S.include.add(it.id);
      it.sel = true;
    }
  }

  function photosKey() { return "piboardPhotosLibrary"; }

  async function refreshPhotosButton() {
    const btn = $("libraryPhotos");
    if (!btn) return;
    let ok = false;
    try {
      const r = await fetch("/api/photos/status");
      const st = await r.json();
      ok = !!(r.ok && st && st.supported);
      photosState.libs = ok ? (st.libraries || []) : [];
    } catch (e) { ok = false; }
    btn.hidden = !ok;
  }

  function photosSetStatus(text, kind) {
    const el = $("photosStatus");
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("library-status-err", kind === "err");
  }

  function photosParams(extra) {
    const p = {
      source: $("photosSource").value,
      order: $("photosOrder").value,
      orient: $("photosOrient").value,
      minWidth: $("photosSize").value,
      noScreenshots: $("photosNoShots").checked ? "1" : "0",
      limit: String(PHOTOS_PAGE)
    };
    if (p.source === "album") p.album = $("photosAlbum").value;
    if (photosState.library) p.library = photosState.library;
    for (const k of Object.keys(extra || {})) p[k] = String(extra[k]);
    return p;
  }

  function photosFetchList(extra) {
    const p = photosParams(extra);
    if (photosState.mode === "select") {
      p.selection = stringifyPhotosSelection(photosState.sel) || JSON.stringify({ albums: [], include: [], exclude: [] });
      return fetch("/api/photos/list", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p)
      });
    }
    return fetch("/api/photos/list?" + new URLSearchParams(p).toString());
  }

  function renderPhotosLibSelect() {
    const sel = $("photosLib");
    const opts = photosState.libs.map((l) => `<option value="${escapeHtmlAttr(l.path)}">${escapeHtml(l.name)}</option>`);
    opts.push(`<option value="__other__">${escapeHtml(i18n.t("photos.otherLib"))}</option>`);
    sel.innerHTML = opts.join("");
    let saved = "";
    try { saved = localStorage.getItem(photosKey()) || ""; } catch (e) { /* stockage indisponible */ }
    const known = photosState.libs.some((l) => l.path === saved);
    if (saved && !known) {
      sel.insertAdjacentHTML("afterbegin", `<option value="${escapeHtmlAttr(saved)}">${escapeHtml(saved.split("/").pop().replace(/\.photoslibrary$/i, ""))}</option>`);
    }
    sel.value = saved || (photosState.libs[0] ? photosState.libs[0].path : "__other__");
    photosState.library = sel.value === "__other__" ? "" : sel.value;
    $("photosOtherRow").hidden = !(sel.value === "__other__");
  }

  /* "Autre photothèque..." : on la designe dans le Finder (ou
     l'explorateur integre), sans taper de chemin. Si la personne
     renonce, la liste revient a son choix precedent.
     "Another library...": pointed at in the Finder (or the built-in
     browser), no path typed. If cancelled, the list goes back. */
  function pickOtherLibrary(reload) {
    let chosen = false;
    choosePath({
      kind: "photoslib",
      start: photosState.library || "",
      onPick: (picked) => {
        chosen = true;
        photosState.library = picked;
        photosState.albumsFor = "";
        try { localStorage.setItem(photosKey(), picked); } catch (e) { /* stockage indisponible */ }
        renderPhotosLibSelect();
        reload();
      }
    }).then(() => {
      /* Fenetre native annulee : la liste revient a son choix. Avec
         l'explorateur integre (ouvert), on n'y touche pas.
         Native window cancelled: the list goes back. Left alone when
         the built-in browser is open. */
      if (!chosen && $("folderModal").hidden) renderPhotosLibSelect();
    });
  }

  async function openPhotos(opts) {
    const o = opts && opts.select ? opts : null;
    photosState.mode = o ? "select" : "import";
    photosState.sel = o ? parsePhotosSelection(o.selection) : null;
    photosState.onDone = o ? o.onDone : null;
    photosState.selected = new Set();
    photosState.items = [];
    photosState.albumsFor = "";
    photosState.selTotal = 0;
    const selMode = !!o;
    $("photosCard").classList.toggle("photos-select-mode", selMode);
    $("photosTitle").textContent = i18n.t(selMode ? "photoselect.title" : "photos.title");
    $("photosAlbumsPanel").hidden = !selMode;
    $("photosIntoRow").hidden = selMode;
    $("photosImport").hidden = selMode;
    $("photosDone").hidden = !selMode;
    $("photosSelOption").hidden = !selMode;
    $("photosSelOption").disabled = !selMode;
    if (!selMode && $("photosSource").value === "selection") $("photosSource").value = "all";
    if (selMode) {
      /* On ouvre sur la selection si elle existe, sur toute la
         phototheque sinon. Opens on the selection if there is one. */
      $("photosSource").value = stringifyPhotosSelection(photosState.sel) ? "selection" : "all";
      $("photosAlbum").hidden = true;
      if (o.library) { photosState.library = o.library; try { localStorage.setItem(photosKey(), o.library); } catch (e) { /* stockage indisponible */ } }
    }
    const sec = $("photosSection");
    sec.innerHTML = (libraryState.sections && libraryState.sections.length ? libraryState.sections : ["backgrounds", "logos", "photos"])
      .map((x) => `<option value="${escapeHtmlAttr(x)}">${escapeHtml(librarySectionLabel(x))}</option>`).join("");
    sec.value = libraryState.section || "photos";
    $("photosModal").hidden = false;
    updatePhotosSelection();
    // Etat frais : la phototheque a pu apparaitre ou une autorisation etre donnee.
    // Fresh status: a library may have appeared or a permission been granted.
    try {
      const st = await fetch("/api/photos/status").then((r) => r.json());
      photosState.libs = (st && st.libraries) || [];
    } catch (e) { photosState.libs = []; }
    renderPhotosLibSelect();
    if (!photosState.libs.length && $("photosLib").value === "__other__") {
      photosSetStatus(i18n.t("photos.noLibrary"), "err");
      $("photosGrid").innerHTML = "";
      updatePhotosSelection();
      return;
    }
    loadPhotos(true);
  }

  function closePhotos() {
    $("photosModal").hidden = true;
    photosState.onDone = null;
  }

  /* "Valider" : la selection est rendue a l'appelant (le champ du
     reglage), qui l'enregistre avec le reste du formulaire.
     "Done": the selection is handed back to the caller (the setting's
     field), which saves it with the rest of the form. */
  function finishPhotosSelection() {
    const cb = photosState.onDone;
    const text = photosState.sel ? stringifyPhotosSelection(photosState.sel) : "";
    const library = photosState.library;
    closePhotos();
    if (cb) cb(text, library);
  }

  function renderAlbumsPanel() {
    const box = $("photosAlbumsList");
    if (!box) return;
    const chosen = photosState.sel ? photosState.sel.albums : [];
    const isOn = (a) => chosen.some((c) => (c.id === a.id && c.title === a.title) || (!c.id && c.title.toLowerCase() === a.title.toLowerCase()) || (c.title && c.title.toLowerCase() === a.title.toLowerCase()));
    box.innerHTML = photosState.albumList.length
      ? photosState.albumList.map((a, i) => `<label class="photos-album"><input type="checkbox" data-ai="${i}"${isOn(a) ? " checked" : ""}><span>${escapeHtml(libFmt("photos.albumItem", { title: a.title, n: a.count }))}</span></label>`).join("")
      : `<p class="field-hint">${escapeHtml(i18n.t("photoselect.noAlbums"))}</p>`;
    $("photosAlbumsCount").textContent = chosen.length ? libFmt("photoselect.albumsChosen", { n: chosen.length }) : "";
    box.querySelectorAll("input[data-ai]").forEach((cb) => cb.addEventListener("change", () => {
      const a = photosState.albumList[Number(cb.dataset.ai)];
      const S = photosState.sel;
      S.albums = S.albums.filter((c) => !((c.id === a.id && c.title === a.title) || (c.title && c.title.toLowerCase() === a.title.toLowerCase())));
      if (cb.checked) S.albums.push({ id: a.id, title: a.title });
      $("photosAlbumsCount").textContent = S.albums.length ? libFmt("photoselect.albumsChosen", { n: S.albums.length }) : "";
      loadPhotos(true);
    }));
  }

  async function loadAlbums() {
    if (photosState.albumsFor === photosState.library) return;
    const sel = $("photosAlbum");
    try {
      const r = await fetch("/api/photos/albums" + (photosState.library ? "?library=" + encodeURIComponent(photosState.library) : ""));
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || ("status " + r.status));
      sel.innerHTML = (data.albums || []).map((a) =>
        `<option value="${escapeHtmlAttr(a.title)}">${escapeHtml(libFmt("photos.albumItem", { title: a.title, n: a.count }))}</option>`).join("");
      photosState.albumList = data.albums || [];
      photosState.albumsFor = photosState.library;
    } catch (e) {
      sel.innerHTML = "";
      photosState.albumList = [];
    }
    if (photosState.mode === "select") renderAlbumsPanel();
  }

  function photoThumbHtml(it) {
    const sel = photosState.mode === "select" ? !!it.sel : photosState.selected.has(it.id);
    const fav = it.fav ? `<span class="photos-fav" title="${escapeHtmlAttr(i18n.t("photos.favTitle"))}">\u2665</span>` : "";
    return `<div class="library-item photos-item${sel ? " selected" : ""}" data-id="${escapeHtmlAttr(it.id)}" role="button" tabindex="0" aria-pressed="${sel}">
      <img src="${escapeHtmlAttr(it.thumb)}" alt="" loading="lazy">
      <span class="photos-check" aria-hidden="true">\u2713</span>${fav}
      <span class="library-item-name">${escapeHtml(it.name || "")}</span>
    </div>`;
  }

  function wirePhotosItems(root) {
    root.querySelectorAll(".photos-item").forEach((el) => {
      const toggle = () => {
        const id = el.dataset.id;
        if (photosState.mode === "select") {
          const it = photosState.items.find((x) => x.id === id);
          if (!it) return;
          toggleSelectionPhoto(it);
          el.classList.toggle("selected", !!it.sel);
          el.setAttribute("aria-pressed", String(!!it.sel));
          photosState.selTotal = Math.max(0, photosState.selTotal + (it.sel ? 1 : -1));
          updatePhotosSelection();
          return;
        }
        if (photosState.selected.has(id)) photosState.selected.delete(id); else photosState.selected.add(id);
        const on = photosState.selected.has(id);
        el.classList.toggle("selected", on);
        el.setAttribute("aria-pressed", String(on));
        updatePhotosSelection();
      };
      onActivate(el, toggle);
      el.addEventListener("keydown", (e) => {
        if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); }
      });
    });
  }

  function updatePhotosSelection() {
    if (photosState.mode === "select") {
      const t = photosState.selTotal;
      $("photosSelCount").textContent = t ? libFmt("photoselect.kept", { n: t }) : i18n.t("photoselect.noneKept");
      return;
    }
    const n = photosState.selected.size;
    $("photosSelCount").textContent = n ? libFmt("photos.selected", { n }) : "";
    const btn = $("photosImport");
    btn.disabled = !n || photosState.importing;
    btn.textContent = n ? libFmt("photos.importN", { n }) : i18n.t("photos.import");
  }

  async function loadPhotos(reset) {
    const grid = $("photosGrid");
    const seq = ++photosState.seq;
    if (reset) {
      photosState.items = [];
      grid.innerHTML = `<p class="field-hint">${i18n.t("photos.loading")}</p>`;
      $("photosMore").hidden = true;
    }
    photosSetStatus("");
    if ($("photosSource").value === "album" || photosState.mode === "select") await loadAlbums();
    if (seq !== photosState.seq) return;
    try {
      const r = await photosFetchList({ offset: photosState.items.length });
      const data = await r.json().catch(() => ({}));
      if (seq !== photosState.seq) return;
      if (!r.ok) {
        const code = String(data.error || "");
        throw Object.assign(new Error(code || ("status " + r.status)), { photosCode: code, status: r.status });
      }
      const fresh = data.items || [];
      photosState.items = photosState.items.concat(fresh);
      photosState.total = data.total || 0;
      photosState.missing = data.missing || 0;
      if (data.selTotal != null) photosState.selTotal = data.selTotal;
      if (reset) grid.innerHTML = "";
      if (!photosState.items.length) {
        grid.innerHTML = `<p class="field-hint">${i18n.t(data.albumFound === false ? "photos.noAlbum" : "photos.empty")}</p>`;
      } else {
        const holder = document.createElement("div");
        holder.innerHTML = fresh.map(photoThumbHtml).join("");
        wirePhotosItems(holder);
        while (holder.firstChild) grid.appendChild(holder.firstChild);
      }
      $("photosMore").hidden = photosState.items.length >= photosState.total;
      const parts = [];
      if (data.mode === "files") parts.push(i18n.t("photos.filesMode"));
      if (photosState.items.length) parts.push(libFmt("photos.count", { shown: photosState.items.length, total: photosState.total }));
      if (photosState.missing) parts.push(libFmt("photos.missing", { n: photosState.missing }));
      photosSetStatus(parts.join(" \u00b7 "));
    } catch (e) {
      if (seq !== photosState.seq) return;
      console.warn("[piboard] photos", e);
      grid.innerHTML = "";
      const msg = e.photosCode === "permission" ? i18n.t("photos.permission")
        : (e.photosCode === "no library" || e.status === 404) ? i18n.t("photos.noLibrary")
        : String(e.message || e);
      photosSetStatus(msg, "err");
    }
    updatePhotosSelection();
  }

  async function importPhotos() {
    const ids = Array.from(photosState.selected);
    if (!ids.length || photosState.importing) return;
    const section = $("photosSection").value;
    photosState.importing = true;
    updatePhotosSelection();
    let added = 0;
    let refused = 0;
    try {
      for (let i = 0; i < ids.length; i += 5) {
        photosSetStatus(libFmt("photos.importing", { i: Math.min(ids.length, i + 5), n: ids.length }));
        const r = await fetch("/api/photos/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ library: photosState.library, section, ids: ids.slice(i, i + 5) })
        });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || ("status " + r.status));
        added += (out.added || []).length;
        refused += (out.rejected || []).length;
      }
      photosSetStatus(refused
        ? libFmt("photos.importPartial", { n: added, m: refused })
        : libFmt("photos.imported", { n: added, section: librarySectionLabel(section) }), refused && !added ? "err" : "");
      photosState.selected = new Set();
      $("photosGrid").querySelectorAll(".photos-item.selected").forEach((el) => { el.classList.remove("selected"); el.setAttribute("aria-pressed", "false"); });
      // La bibliotheque, derriere, montre aussitot les nouvelles images.
      // The library behind shows the new images right away.
      if (section === libraryState.section) refreshLibrary(); else refreshLibraryUsage();
    } catch (e) {
      console.warn("[piboard] import photos", e);
      photosSetStatus(i18n.t("photos.importFailed") + " (" + String(e.message || e) + ")", "err");
    } finally {
      photosState.importing = false;
      updatePhotosSelection();
    }
  }

  function wirePhotos() {
    onActivate($("libraryPhotos"), () => openPhotos());
    onActivate($("photosDone"), finishPhotosSelection);
    $("setSSSource").addEventListener("change", () => {
      $("ssPhotosField").hidden = $("setSSSource").value !== "photos";
    });
    onActivate($("photosClose"), closePhotos);
    onActivate($("photosImport"), importPhotos);
    onActivate($("photosMore"), () => loadPhotos(false));
    onActivate($("photosSelNone"), () => {
      if (photosState.mode === "select") {
        photosState.sel = { albums: [], include: new Set(), exclude: new Set() };
        photosState.selTotal = 0;
        renderAlbumsPanel();
        loadPhotos(true);
        return;
      }
      photosState.selected = new Set();
      $("photosGrid").querySelectorAll(".photos-item.selected").forEach((el) => { el.classList.remove("selected"); el.setAttribute("aria-pressed", "false"); });
      updatePhotosSelection();
    });
    onActivate($("photosSelPage"), () => {
      if (photosState.mode === "select") {
        let added = 0;
        photosState.items.forEach((it) => { if (!it.sel) { toggleSelectionPhoto(it); added++; } });
        photosState.selTotal += added;
        $("photosGrid").querySelectorAll(".photos-item").forEach((el) => { el.classList.add("selected"); el.setAttribute("aria-pressed", "true"); });
        updatePhotosSelection();
        return;
      }
      photosState.items.forEach((it) => photosState.selected.add(it.id));
      $("photosGrid").querySelectorAll(".photos-item").forEach((el) => { el.classList.add("selected"); el.setAttribute("aria-pressed", "true"); });
      updatePhotosSelection();
    });
    const reload = () => loadPhotos(true);
    for (const id of ["photosOrder", "photosOrient", "photosSize", "photosNoShots", "photosAlbum"]) {
      $(id).addEventListener("change", reload);
    }
    $("photosSource").addEventListener("change", () => {
      $("photosAlbum").hidden = $("photosSource").value !== "album";
      reload();
    });
    $("photosLib").addEventListener("change", () => {
      const v = $("photosLib").value;
      $("photosOtherRow").hidden = v !== "__other__";
      if (v === "__other__") { pickOtherLibrary(reload); return; }
      photosState.library = v;
      photosState.albumsFor = "";
      try { localStorage.setItem(photosKey(), v); } catch (e) { /* stockage indisponible */ }
      reload();
    });
    onActivate($("photosOtherGo"), () => pickOtherLibrary(reload));
  }

  async function refreshPageBgList() {
    const grid = $("pageBgGrid");
    const status = $("pageBgStatus");
    const target = pageBgTarget();
    if (!grid || !target) return;
    status.hidden = true;
    const mediaId = backgroundMediaId(pageBgIndex);
    try {
      const data = await fetch("/api/media/" + encodeURIComponent(mediaId)).then((r) => r.json());
      const items = data.items || [];
      const current = target.background.image || "";
      grid.innerHTML = items.length
        ? items.map((it) => `
            <div class="page-bg-thumb${it.name === current ? " selected" : ""}" data-name="${escapeHtmlAttr(it.name)}">
              <img src="${escapeHtmlAttr(it.url)}" alt="">
              <button type="button" class="page-bg-thumb-del" title="${escapeHtmlAttr(i18n.t("pagebg.delete"))}">&times;</button>
            </div>`).join("")
        : `<p class="field-hint">${i18n.t("pagebg.empty")}</p>`;
      grid.querySelectorAll(".page-bg-thumb").forEach((el) => {
        onActivate(el, (e) => {
          if (e && e.target && e.target.closest(".page-bg-thumb-del")) return;
          commitPageBackground({ image: el.dataset.name });
        });
        onActivate(el.querySelector(".page-bg-thumb-del"), async (e) => {
          if (e) e.stopPropagation();
          await fetch("/api/media/" + encodeURIComponent(mediaId) + "/" + encodeURIComponent(el.dataset.name),
            { method: "DELETE" }).catch(() => null);
          // Le fond qui vient d'etre supprime ne doit pas rester
          // reference : la page afficherait une image introuvable.
          // The just-deleted background must not stay referenced: the
          // page would show a missing image.
          if (target.background.image === el.dataset.name) commitPageBackground({ image: "" });
          else refreshPageBgList();
        });
      });
    } catch (e) {
      status.hidden = false;
      status.textContent = i18n.t("pagebg.error");
    }
  }

  async function uploadPageBackground(fileList) {
    if (!fileList || !fileList.length) return;
    const status = $("pageBgStatus");
    status.hidden = false;
    status.textContent = i18n.t("common.loading");
    const form = new FormData();
    // Champ "photos" : c'est le nom attendu par l'API media, partagee
    // avec le Diaporama et la tuile Logo/Image.
    // Field "photos": the name the media API, shared with the Slideshow
    // and the Logo/Image tile, expects.
    for (const f of fileList) form.append("photos", f);
    try {
      const res = await fetch("/api/media/" + encodeURIComponent(backgroundMediaId(pageBgIndex)),
        { method: "POST", body: form });
      if (!res.ok) throw new Error("status " + res.status);
      status.hidden = true;
      /* Televerser une image POUR un fond de page, c'est vouloir la voir
         en fond : si la page n'en a pas encore, la derniere arrivee est
         choisie d'office. Sans cela, l'image apparaissait dans la
         pellicule sans rien changer a la page, et il fallait deviner
         qu'un clic supplementaire sur la vignette etait attendu.
         Uploading an image FOR a page background means wanting to see it
         as the background: if the page has none yet, the last one in is
         picked outright. Without this, the image appeared in the strip
         without changing anything on the page, and one had to guess that
         an extra click on the thumbnail was expected. */
      const target = pageBgTarget();
      const had = target && normalizeBackground(target.background).image;
      await refreshPageBgList();
      if (!had) {
        const data = await fetch("/api/media/" + encodeURIComponent(backgroundMediaId(pageBgIndex)))
          .then((r) => r.json()).catch(() => null);
        const items = (data && data.items) || [];
        // La liste est triee du plus ancien au plus recent : la derniere
        // entree est celle qui vient d'etre televersee.
        // The list is sorted oldest first: the last entry is the one just
        // uploaded.
        if (items.length) commitPageBackground({ image: items[items.length - 1].name });
      }
    } catch (e) {
      status.hidden = false;
      status.textContent = i18n.t("pagebg.uploadError");
    }
    $("pageBgFile").value = "";
  }

  /* ---------- Ordre des pages (1.161.0) / Page order ----------
     La page 1 (le plateau principal) reste toujours la premiere : elle
     porte les tuiles du mode classique et n'est pas dans `layout.pages`.
     Seules les pages 2 et suivantes se reordonnent, par simple
     deplacement dans le tableau `pages` -- chaque page garde son
     conteneur et ses tuiles, rien n'est recree.
     LA PAGE AFFICHEE RESTE LA MEME : on retient son identifiant avant le
     deplacement et on retrouve son nouvel index apres, sans transition,
     pour qu'aucun saut visuel ne se produise.
     Page 1 (the main board) always stays first. Only pages 2+ are
     reordered, by moving them within `pages`. The DISPLAYED PAGE STAYS
     THE SAME: its id is kept before the move and its new index found
     after, with no transition, so no visual jump happens. */
  function movePage(from, to) {
    if (from < 1 || to < 1 || from === to) return false;
    if (from > pages.length || to > pages.length) return false;
    const shown = pageAt(activePageIndex);
    const shownId = shown ? shown.id : "main";
    const [moved] = pages.splice(from - 1, 1);
    pages.splice(to - 1, 0, moved);
    let idx = 0;
    for (let i = 0; i < pageCount(); i++) {
      const d = pageAt(i);
      if (d && d.id === shownId) { idx = i; break; }
    }
    activePageIndex = idx;
    applyDisplayMode();
    renderPagesEditor();
    renderPageIndicator();
    scheduleSave();
    return true;
  }

  function wirePageDrag(row, index) {
    const grip = row.querySelector("[data-role=grip]");
    if (!grip) return;
    grip.addEventListener("dragstart", (e) => {
      row.classList.add("page-dragging");
      try {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(index));
        if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(row, 10, 10);
      } catch (err) { /* noop */ }
      pageDragFrom = index;
    });
    grip.addEventListener("dragend", () => {
      row.classList.remove("page-dragging");
      pageDragFrom = 0;
      for (const r of document.querySelectorAll("#pagesList .page-drop")) r.classList.remove("page-drop");
    });
    row.addEventListener("dragover", (e) => {
      if (!pageDragFrom || index < 1) return;
      e.preventDefault();
      row.classList.add("page-drop");
    });
    row.addEventListener("dragleave", () => row.classList.remove("page-drop"));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("page-drop");
      const from = pageDragFrom;
      pageDragFrom = 0;
      if (from >= 1 && index >= 1 && from !== index) movePage(from, index);
    });
  }
  let pageDragFrom = 0;

  /* DUPLIQUER UNE PAGE : une nouvelle page, juste apres l'originale,
     dont les tuiles sont des COPIES (memes reglages, images et secrets
     recopies par le serveur, comme pour la copie d'une tuile). La page
     affichee ne change pas.
     DUPLICATE A PAGE: a new page right after the original, with COPIES
     of its tiles. The displayed page does not change. */
  async function duplicatePage(index) {
    const src = pageAt(index);
    if (!src) return;
    const shown = pageAt(activePageIndex);
    const shownId = shown ? shown.id : "main";
    const zone = src.zone;
    const ids = Array.from(tiles.values()).filter((r) => r.zone === zone).map((r) => r.conf.id);
    const page = createPageElement({ id: newPageId() });
    const label = src.name || (i18n.t("dash.page") + " " + (index + 1));
    page.name = i18n.t("settings.pages.copyName").replace("{name}", label);
    page.transition = normalizeTransition(src.transition);
    page.dwellSeconds = normalizeDwell(src.dwellSeconds);
    page.background = normalizeBackground(src.background);
    page.themeId = normalizeThemeId(src.themeIdRaw);
    page.tiles = [];
    // Juste apres l'originale (la page 1 est devant toutes les autres).
    // Right after the original (page 1 sits before all the others).
    pages.splice(index, 0, page);
    const destZone = "page:" + page.id;
    for (const id of ids) {
      const rec = tiles.get(id);
      if (!rec) continue;
      const node = rec.el && rec.el.gridstackNode;
      const at = node ? { x: node.x, y: node.y, w: node.w, h: node.h } : undefined;
      try { await relocateTile(id, destZone, { copy: true, at }); } catch (e) { console.warn("[piboard] page duplicate failed", e); }
    }
    let idx = 0;
    for (let i = 0; i < pageCount(); i++) {
      const d = pageAt(i);
      if (d && d.id === shownId) { idx = i; break; }
    }
    activePageIndex = idx;
    applyDisplayMode();
    renderPagesEditor();
    renderPageIndicator();
    scheduleSave();
  }

  function addPage() {
    const page = createPageElement({ id: newPageId() });
    page.name = "";
    page.transition = normalizeTransition(null);
    page.dwellSeconds = null;
    page.background = normalizeBackground(null);
    page.tiles = [];
    pages.push(page);
    applyDisplayMode();
    renderPagesEditor();
    renderPageIndicator();
    scheduleSave();
  }

  /* Supprimer une page detruit AUSSI ses tuiles : elles n'existent que
     la. On demonte proprement chacune d'elles plutot que de retirer le
     conteneur, sans quoi leurs minuteries et leurs connexions
     continueraient de tourner dans le vide.
     Deleting a page ALSO destroys its tiles: they exist nowhere else. We
     unmount each of them cleanly rather than removing the container,
     otherwise their timers and connections would keep running into the
     void. */
  function deletePage(index) {
    const p = pages[index - 1];
    if (!p) return;
    const zone = "page:" + p.id;
    const count = Array.from(tiles.values()).filter((r) => r.zone === zone).length;
    const label = p.name || (i18n.t("dash.page") + " " + (index + 1));
    if (count > 0 && !window.confirm(i18n.t("settings.pages.confirmDelete").replace("{n}", count).replace("{name}", label))) return;
    for (const [id, rec] of Array.from(tiles.entries())) {
      if (rec.zone !== zone) continue;
      destroyInstance(rec);
      tiles.delete(id);
    }
    destroyPageElement(p);
    pages.splice(index - 1, 1);
    if (activePageIndex >= pageCount()) activePageIndex = 0;
    applyDisplayMode();
    renderPagesEditor();
    renderPageIndicator();
    scheduleSave();
  }

  function fillUpdatesForm() {
    renderUpdateState();
  }

  /* Changer de canal ne sert a rien tant que la verification n'a pas ete
     refaite : la version affichee viendrait encore de l'ancien canal.
     On relance donc une verification a l'enregistrement, mais SEULEMENT
     si le reglage a change -- sinon chaque enregistrement des reglages
     generaux irait solliciter GitHub sans raison.
     Switching channel is useless until the check has been re-run: the
     version shown would still come from the old channel. So we re-run a
     check on save, but ONLY if the setting changed -- otherwise every
     save of the general settings would hit GitHub for nothing. */
  function onUpdateChannelSaved(previous, next) {
    if (previous === next) return;
    updateDismissedVersion = null;
    checkForUpdatesNow();
  }

  /* ---------- Reglages en page pleine (1.156.0) / Settings as a full page ----------
     Les champs n'ont pas bouge : openSettings() les remplit et saveSettings()
     les lit exactement comme avant. Ce bloc n'ajoute que la COQUE : sept
     familles a gauche, une famille a la fois au centre, « Dans cette
     famille » a droite, un pied fixe Enregistrer / Annuler, une pastille
     « modifie » par famille, la recherche et les liens vers l'aide.

     « Modifie » = la valeur d'un controle differe de celle qu'il avait a
     l'ouverture. Chaque famille garde un instantane de ses controles ; on
     le compare a chaque saisie. Les controles marques data-live (tiroirs,
     pages, abonnements presse, photos du diaporama) s'appliquent
     IMMEDIATEMENT, sans passer par Enregistrer : ils n'ont donc rien a
     signaler comme « non enregistre ».

     The fields did not move: openSettings() fills them and saveSettings()
     reads them exactly as before. This block only adds the SHELL: seven
     families on the left, one family at a time in the centre, "In this
     family" on the right, a fixed Save / Cancel footer, a "modified"
     badge per family, search and links to the help. "Modified" = a
     control's value differs from what it had at opening. Each family keeps
     a snapshot of its controls, compared on every input. Controls marked
     data-live apply IMMEDIATELY, outside Save, so they have nothing "unsaved"
     to report. */
  const SET_FAMILIES = ["general", "look", "layout", "input", "saver", "content", "project"];
  const SET_FAMILY_STORE = "piboard.settingsFamily";
  const setUi = { open: false, family: "general", snaps: {}, query: "", wired: false };

  const setPanelOf = (fam) => $("setPanel_" + fam);
  const setSectionsOf = (fam) => Array.from(setPanelOf(fam).children).filter((el) => el.tagName === "FIELDSET");
  const setFamilyShown = (fam) => setSectionsOf(fam).some((s) => !s.hidden);
  const setFamilyName = (fam) => i18n.t("setp.fam." + fam);
  const setSectionTitle = (sec) => {
    const lg = sec.querySelector(":scope > legend");
    return lg ? lg.textContent.trim() : sec.id;
  };
  const setNorm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  function setStoredFamily() {
    try { return localStorage.getItem(SET_FAMILY_STORE) || ""; } catch (e) { return ""; }
  }

  function setSnapshot(fam) {
    const parts = [];
    setPanelOf(fam).querySelectorAll("input, select, textarea").forEach((el, i) => {
      if (el.type === "file" || el.hasAttribute("data-live") || el.closest("[data-live]")) return;
      parts.push(i + "=" + (el.type === "checkbox" || el.type === "radio" ? (el.checked ? "1" : "0") : el.value));
    });
    // La ville choisie dans la liste de suggestions ne change pas le champ
    // texte : elle vit dans pendingCity. / The city picked from the
    // suggestions does not change the text field: it lives in pendingCity.
    if (fam === "look" && pendingCity) parts.push("city=" + pendingCity.name);
    return parts.join("\u0001");
  }

  function setDirtyFamilies() {
    if (!setUi.open || $("settingsModal").hidden) return [];
    return SET_FAMILIES.filter((f) => setUi.snaps[f] !== undefined && setSnapshot(f) !== setUi.snaps[f]);
  }

  function updateSettingsDirtyUi() {
    const dirty = setDirtyFamilies();
    document.querySelectorAll("#setNav .set-fam").forEach((b) => {
      b.querySelector(".set-dirty-badge").hidden = dirty.indexOf(b.dataset.fam) < 0;
    });
    const state = $("setFootState");
    state.textContent = dirty.length
      ? i18n.t("setp.foot.dirty").replace("{names}", dirty.map(setFamilyName).join(", "))
      : "";
    state.classList.toggle("dirty", dirty.length > 0);
  }

  function renderSettingsNav() {
    const nav = $("setNav");
    nav.innerHTML = "";
    SET_FAMILIES.forEach((fam) => {
      if (!setFamilyShown(fam)) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "set-fam";
      b.dataset.fam = fam;
      b.classList.toggle("active", fam === setUi.family && !setUi.query);
      const name = document.createElement("span");
      name.className = "set-fam-name";
      /* Un nom long (« Écran de veille / Diaporama ») se coupe sur son
         « / » : le nom d'usage reste sur la première ligne, le complément
         passe dessous en plus petit, au lieu d'un retour à la ligne au
         milieu d'un mot. A long name ("Screen saver / Slideshow") splits
         at its " / ": the main name stays on the first line, the
         complement goes below, smaller, instead of wrapping mid-phrase. */
      const famParts = setFamilyName(fam).split(" / ");
      name.textContent = famParts[0];
      if (famParts.length > 1) {
        const sub = document.createElement("small");
        sub.className = "set-fam-sub";
        sub.textContent = famParts.slice(1).join(" / ");
        name.appendChild(sub);
      }
      const count = document.createElement("span");
      count.className = "set-fam-count";
      count.hidden = true;
      const badge = document.createElement("span");
      badge.className = "set-dirty-badge";
      badge.textContent = i18n.t("setp.modified");
      badge.hidden = true;
      b.append(name, count, badge);
      nav.appendChild(b);
    });
    updateSettingsDirtyUi();
    if (setUi.query) applySettingsSearch();
  }

  function renderSettingsRail() {
    const searching = !!setUi.query;
    const label = document.querySelector("#setRail .help-rail-label");
    label.dataset.i18n = searching ? "setp.rail.results" : "setp.rail.title";
    label.textContent = i18n.t(label.dataset.i18n);
    const box = $("setRailItems");
    box.innerHTML = "";
    const secs = searching
      ? SET_FAMILIES.flatMap((f) => setSectionsOf(f)).filter((s) => !s.hidden && !s.classList.contains("set-nomatch"))
      : setSectionsOf(setUi.family).filter((s) => !s.hidden);
    secs.forEach((sec) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "help-rail-item";
      b.dataset.sec = sec.id;
      b.textContent = setSectionTitle(sec);
      box.appendChild(b);
    });
    $("setRailHelp").hidden = searching;
  }

  function showSettingsFamily(fam) {
    if (SET_FAMILIES.indexOf(fam) < 0 || !setFamilyShown(fam)) fam = "general";
    setUi.family = fam;
    try { localStorage.setItem(SET_FAMILY_STORE, fam); } catch (e) { /* facultatif / optional */ }
    SET_FAMILIES.forEach((f) => { setPanelOf(f).hidden = f !== fam; });
    document.querySelectorAll("#setNav .set-fam").forEach((b) => b.classList.toggle("active", b.dataset.fam === fam));
    renderSettingsRail();
    $("setMain").scrollTop = 0;
  }

  function scrollToSettingsSection(id) {
    const sec = $(id);
    if (!sec) return;
    if (sec.scrollIntoView) sec.scrollIntoView({ block: "start", behavior: "smooth" });
    sec.classList.remove("set-flash");
    void sec.offsetWidth;
    sec.classList.add("set-flash");
    setTimeout(() => sec.classList.remove("set-flash"), 1600);
  }

  /* Recherche : tous les mots doivent se trouver dans le nom de la famille
     ou dans le texte de la section (titre, libelles, aides, options des
     listes). Les accents et la casse ne comptent pas. Une section qui
     n'existe pas dans ce contexte (hidden) n'est jamais proposee.
     Search: every word must be found in the family name or in the section
     text (title, labels, hints, list options). Accents and case do not
     count. A section that does not exist in this context (hidden) is
     never offered. */
  function applySettingsSearch() {
    const tokens = setNorm(setUi.query).split(/\s+/).filter(Boolean);
    const main = $("setMain");
    main.classList.toggle("set-searching", tokens.length > 0);
    let total = 0;
    SET_FAMILIES.forEach((fam) => {
      const famName = setNorm(setFamilyName(fam));
      let n = 0;
      setSectionsOf(fam).forEach((sec) => {
        let ok = true;
        if (tokens.length) {
          const hay = famName + " " + setNorm(sec.textContent);
          ok = !sec.hidden && tokens.every((t) => hay.indexOf(t) >= 0);
        }
        sec.classList.toggle("set-nomatch", tokens.length > 0 && !ok);
        if (ok && tokens.length) n++;
      });
      setPanelOf(fam).classList.toggle("set-nomatch", tokens.length > 0 && n === 0);
      const b = document.querySelector('#setNav .set-fam[data-fam="' + fam + '"]');
      if (b) {
        const c = b.querySelector(".set-fam-count");
        c.hidden = !tokens.length;
        c.textContent = String(n);
        b.classList.toggle("set-nomatch", tokens.length > 0 && n === 0);
        b.classList.toggle("active", tokens.length === 0 && fam === setUi.family);
      }
      total += n;
    });
    $("setEmpty").hidden = !(tokens.length && total === 0);
    // En recherche, toutes les familles sont montrees (le CSS global
    // [hidden] est « !important » : il faut retirer l'attribut).
    // While searching every family is shown (the global [hidden] rule is
    // "!important": the attribute itself must go).
    SET_FAMILIES.forEach((f) => { setPanelOf(f).hidden = tokens.length ? false : f !== setUi.family; });
    renderSettingsRail();
    main.scrollTop = 0;
  }

  /* Le « ? » d'une section ouvre l'aide a la bonne rubrique. Les titres de
     rubriques sont ecrits a l'identique dans help-content.js
     (« Reglages — <famille> »).
     A section's "?" opens the help on the right section. Section titles are
     written identically in help-content.js ("Settings — <family>"). */
  function openSettingsHelp(key) {
    const title = key === "themes"
      ? i18n.t("setp.help.themes")
      : i18n.t("setp.title") + " — " + setFamilyName(key);
    openHelp();
    const sec = (window.PIBOARD_HELP || []).find((s) => s.id === "drawer");
    if (!sec) return;
    const idx = helpRubriques(sec).rubs.findIndex((r) => r.title === title);
    showHelpSection("drawer", idx >= 0 ? idx : null);
  }

  function closeSettingsPage() {
    if (setDirtyFamilies().length && !window.confirm(i18n.t("setp.discard"))) return false;
    $("settingsModal").hidden = true;
    setUi.open = false;
    vkb.hide();
    return true;
  }

  function wireSettingsPage() {
    if (setUi.wired) return;
    setUi.wired = true;
    document.querySelectorAll("#settingsPage fieldset[data-help]").forEach((sec) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "set-help";
      b.textContent = "?";
      b.setAttribute("data-i18n-title", "setp.helpLink");
      b.title = i18n.t("setp.helpLink");
      b.addEventListener("click", () => openSettingsHelp(sec.dataset.help));
      sec.appendChild(b);
    });
    $("setNav").addEventListener("click", (e) => {
      const b = e.target.closest(".set-fam");
      if (!b) return;
      setUi.query = "";
      $("setSearch").value = "";
      applySettingsSearch();
      showSettingsFamily(b.dataset.fam);
    });
    $("setRailItems").addEventListener("click", (e) => {
      const b = e.target.closest(".help-rail-item");
      if (b) scrollToSettingsSection(b.dataset.sec);
    });
    $("setSearch").addEventListener("input", (e) => {
      setUi.query = e.target.value.trim();
      applySettingsSearch();
      if (!setUi.query) showSettingsFamily(setUi.family);
    });
    $("setRailHelp").addEventListener("click", () => openSettingsHelp(setUi.family));
    $("settingsReturn").addEventListener("click", closeSettingsPage);
    $("settingsCancel").addEventListener("click", closeSettingsPage);
    const page = $("settingsPage");
    ["input", "change"].forEach((evt) => page.addEventListener(evt, updateSettingsDirtyUi));
    // Ajout / retrait d'une plage de veille, choix d'une ville... : des
    // clics qui modifient un controle sans evenement « change ».
    // Adding / removing a screensaver slot, picking a city... clicks that
    // change a control without a "change" event.
    page.addEventListener("click", () => setTimeout(updateSettingsDirtyUi, 0));
  }

  function openSettingsPage(familyId, sectionId) {
    wireSettingsPage();
    setUi.open = true;
    setUi.query = "";
    $("setSearch").value = "";
    $("setMain").classList.remove("set-searching");
    document.querySelectorAll("#settingsPage .set-nomatch").forEach((el) => el.classList.remove("set-nomatch"));
    $("setEmpty").hidden = true;
    SET_FAMILIES.forEach((f) => { setUi.snaps[f] = setSnapshot(f); });
    let fam = familyId;
    if (SET_FAMILIES.indexOf(fam) < 0) fam = setStoredFamily();
    if (SET_FAMILIES.indexOf(fam) < 0 || !setFamilyShown(fam)) fam = "general";
    setUi.family = fam;
    renderSettingsNav();
    showSettingsFamily(fam);
    if (sectionId) requestAnimationFrame(() => scrollToSettingsSection(sectionId));
  }

  /* familyId / sectionId : ouverture directe sur une famille (et une section),
     par ex. PiBoard.openSettings("look", "secDepth"). Les gestionnaires de
     clic passent un evenement : seule une chaine compte.
     familyId / sectionId: open straight on a family (and section). Click
     handlers pass an event: only a string counts. */
  /* Port interne (1.185.0) : etat du port reellement obtenu au demarrage
     et port prefere (pris en compte au prochain demarrage).
     Internal port: the port actually obtained, and the preferred port
     (applied at the next start). */
  function readServerPortField() {
    const n = Math.round(Number($("setServerPort").value));
    return n >= 1024 && n <= 65535 ? n : (Number(settings.serverPort) || 8090);
  }

  async function refreshServerPortStatus() {
    const status = $("srvPortStatus");
    if (!status) return;
    status.textContent = "";
    $("srvPortWinnat").hidden = true;
    $("srvPortEnvHint").hidden = true;
    let info;
    try {
      const r = await fetch("/api/server-port");
      info = await r.json();
    } catch (e) {
      return;
    }
    if (!info || !info.port) return;
    if (info.fallback) {
      const codes = Array.from(new Set((info.attempts || []).map((a) => a.code))).join(", ");
      status.textContent = i18n.t("settings.serverPort.fallback")
        .replace("{preferred}", info.preferred).replace("{port}", info.port).replace("{codes}", codes);
      status.classList.add("srv-port-warn");
    } else {
      status.textContent = i18n.t("settings.serverPort.ok").replace("{port}", info.port);
      status.classList.remove("srv-port-warn");
    }
    $("srvPortEnvHint").hidden = info.source !== "env";
    // Le rappel winnat ne concerne que Windows / winnat hint: Windows only.
    $("srvPortWinnat").hidden = info.platform !== "win32";
  }

  function openSettings(familyId, sectionId) {
    $("setLang").value = settings.lang;
    $("setTheme").value = settings.theme;
    fillHelpThemeSettings();
    $("setRows").value = settings.gridRows;
    refreshLibraryUsage();
    $("setKeyboard").checked = !!settings.keyboardEnabled;
    $("setTouch").checked = !!settings.touchMode;
    $("setTouchScroll").value = settings.touchScroll || "both";
    $("setTileDepth").value = DEPTH_LEVELS.includes(settings.tileDepth) ? settings.tileDepth : "off";
    $("setTileLight").value = ["tl", "t", "tr"].includes(settings.tileLight) ? settings.tileLight : "tl";
    $("setTileLift").value = ["both", "hover", "touch", "off"].includes(settings.tileLift) ? settings.tileLift : "both";
    $("setTileGlass").checked = !!settings.tileGlass;
    $("setMultiColumnForms").checked = settings.multiColumnForms !== false;
    $("setQuickStart").checked = settings.quickStartOnLaunch !== false;
    $("setCartoKey").value = settings.cartoKey || "";
    $("setShareNotifyUrl").value = settings.shareNotifyUrl || "";
    $("setShareNotifyMethod").value = settings.shareNotifyMethod === "GET" ? "GET" : "POST";
    $("setShareNotifyBody").value = settings.shareNotifyBody != null ? settings.shareNotifyBody : "{title}\n{url}";
    $("setUpdateChannel").value = settings.updateChannel === "preview" ? "preview" : "stable";
    $("setServerPort").value = Number(settings.serverPort) || 8090;
    refreshServerPortStatus();
    $("setDisplayMode").value = settings.displayMode === "dashboard" ? "dashboard" : "classic";
    $("setPageAuto").checked = !!settings.pageAutoAdvance;
    $("setPageAutoSeconds").value = settings.pageAutoSeconds || 30;
    $("setPageGestures").checked = settings.pageGestures !== false;
    $("setPageGestureDir").value = settings.pageGestureDir === "inverted" ? "inverted" : "natural";
    renderPagesEditor();
    // Couverture des tiroirs : lue depuis leur etat reel (persiste via
    // le layout, pas les reglages generaux -- voir le commentaire sur
    // les ecouteurs "change" plus bas) plutot que dupliquee ici.
    // Drawer coverage: read from their actual state (persisted via the
    // layout, not general settings -- see the comment on the "change"
    // listeners below) rather than duplicated here.
    for (const def of DRAWER_DEFS) {
      const d = drawers.get(def.side);
      if (d) $("setDrawer" + def.side[0].toUpperCase() + def.side.slice(1) + "Pct").value = d.sizePct;
    }
    pendingCity = null;
    $("setCity").value = "";
    $("citySuggest").hidden = true;
    $("cityCurrent").textContent = cityCurrentLabel();
    const colors = currentColors();
    $("setDarkBg").value = colors.dark.bg;
    $("setDarkTile").value = colors.dark.tile;
    $("setLightBg").value = colors.light.bg;
    $("setLightTile").value = colors.light.tile;
    refreshThemeButtons();
    fillScreensaverForm();
    fillDesktopAppForm();
    fillMediaToolsForm();
    /* Relecture a chaque ouverture des reglages : l'outil a pu etre
       installe entre-temps en dehors de PiBoard (apt, logitheque). La
       fenetre s'affiche sans attendre la reponse, qui ne fait que
       rafraichir deux lignes.
       Re-read on every opening of the settings: the tool may have been
       installed meanwhile outside PiBoard (apt, software centre). The
       window shows without waiting for the answer, which only refreshes
       two lines. */
    refreshMediaTools().then(fillMediaToolsForm);
    fillPressForm();
    refreshPress().then(() => { fillPressForm(); if (setUi.open) renderSettingsNav(); });
    fillUpdatesForm();
    $("settingsModal").hidden = false;
    openSettingsPage(typeof familyId === "string" ? familyId : null, typeof sectionId === "string" ? sectionId : null);
  }

  async function saveSettings() {
    const previousChannel = settings.updateChannel === "preview" ? "preview" : "stable";
    const body = {
      lang: $("setLang").value,
      theme: $("setTheme").value,
      helpTheme: $("setHelpTheme").value === "dedicated" ? "dedicated" : "follow",
      helpThemeId: $("setHelpThemeId").value || "piboard",
      gridRows: Math.max(4, Math.min(16, Number($("setRows").value) || 8)),
      keyboardEnabled: $("setKeyboard").checked,
      touchMode: $("setTouch").checked,
      touchScroll: $("setTouchScroll").value,
      tileDepth: $("setTileDepth").value,
      tileLight: $("setTileLight").value,
      tileLift: $("setTileLift").value,
      tileGlass: $("setTileGlass").checked,
      multiColumnForms: $("setMultiColumnForms").checked,
      quickStartOnLaunch: $("setQuickStart").checked,
      cartoKey: $("setCartoKey").value.trim(),
      shareNotifyUrl: $("setShareNotifyUrl").value.trim(),
      shareNotifyMethod: $("setShareNotifyMethod").value === "GET" ? "GET" : "POST",
      shareNotifyBody: $("setShareNotifyBody").value,
      updateChannel: $("setUpdateChannel").value === "preview" ? "preview" : "stable",
      serverPort: readServerPortField(),
      displayMode: $("setDisplayMode").value === "dashboard" ? "dashboard" : "classic",
      immersive: $("setImmersive").checked,
      pageAutoAdvance: $("setPageAuto").checked,
      pageAutoSeconds: Math.max(3, Math.min(3600, Number($("setPageAutoSeconds").value) || 30)),
      pageGestures: $("setPageGestures").checked,
      pageGestureDir: $("setPageGestureDir").value === "inverted" ? "inverted" : "natural",
      /* Les quatre pastilles retouchent le theme PiBoard : on fusionne,
         pour ne pas effacer ce que l'editeur de themes y a regle.
         The four swatches tweak the PiBoard theme: merge, so as not to
         wipe what the theme editor set there. */
      colors: Object.assign({}, settings.colors, {
        dark: Object.assign({}, settings.colors && settings.colors.dark, { bg: $("setDarkBg").value, tile: $("setDarkTile").value }),
        light: Object.assign({}, settings.colors && settings.colors.light, { bg: $("setLightBg").value, tile: $("setLightTile").value })
      }),
      screensaver: collectScreensaverSettings()
    };
    if (pendingCity) {
      body.cityName = pendingCity.name;
      body.latitude = pendingCity.lat;
      body.longitude = pendingCity.lon;
    }
    /* Le lancement au demarrage de la session n'est PAS un reglage
       PiBoard : il vit dans le systeme d'exploitation, pas dans
       data/settings.json. Il est donc applique par une route dediee,
       separement, et son echec eventuel ne doit pas empecher
       l'enregistrement du reste.
       Launch at session startup is NOT a PiBoard setting: it lives in
       the operating system, not in data/settings.json. It is therefore
       applied through a dedicated route, separately, and its possible
       failure must not prevent the rest from being saved. */
    if (appIntegration.desktopApp && appIntegration.autoStart && appIntegration.autoStart.supported) {
      const wanted = $("setAutoStart").checked;
      if (wanted !== !!appIntegration.autoStart.enabled) {
        try {
          const r = await fetch("/api/system/autostart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: wanted })
          });
          if (r.ok) appIntegration.autoStart = await r.json();
        } catch (e) {
          // Sans effet sur le reste des reglages / no effect on the other settings
        }
      }
    }

    /* Un changement de cle CARTO doit se voir tout de suite. Les tuiles
       cartographiques construisent leur URL de fond une seule fois, a
       la creation de la couche Leaflet : sans remontage, la carte
       garderait ses tuiles filigranees jusqu'au prochain rechargement
       de page, et on croirait la cle refusee alors qu'elle est bonne.
       A CARTO key change must show immediately. The map tiles build
       their base URL once, when the Leaflet layer is created: without a
       remount the map would keep its watermarked tiles until the next
       page reload, and one would think the key was rejected when it is
       in fact fine. */
    const cartoChanged = (settings.cartoKey || "") !== body.cartoKey;

    settings = await apiPut("/api/settings", body);
    if (cartoChanged) remountMapTiles();
    onUpdateChannelSaved(previousChannel, body.updateChannel);
    scheduleAutoAdvance();
    $("settingsModal").hidden = true;
    setUi.open = false;
    vkb.hide();
    applySettings();
    vkb.setEnabled(!!settings.keyboardEnabled);
    vkb.setLang(settings.lang);
    // Nouveaux reglages de veille appliques tout de suite, fenetre fermee
    // (1.189.0). New screen saver settings applied right away.
    checkScreensaver();
  }

  /* Les trois tuiles qui partagent le fond de carte CARTO. Liste
     explicite plutot qu'une detection : une tuile qui n'affiche pas de
     carte n'a aucune raison d'etre redemarree, et un remontage inutile
     relance des appels reseau.
     The three tiles sharing the CARTO base map. An explicit list rather
     than detection: a tile showing no map has no reason to be
     restarted, and a needless remount re-fires network calls. */
  const MAP_WIDGETS = ["traffic", "radar", "planes", "skymap"];

  function remountMapTiles() {
    for (const rec of tiles.values()) {
      if (!MAP_WIDGETS.includes(rec.conf.widget)) continue;
      // Remontage COMPLET et non onSettingsChanged : la couche de fond
      // Leaflet doit etre reconstruite, ce qu'un simple rafraichissement
      // des reglages ne fait pas.
      // FULL remount rather than onSettingsChanged: the Leaflet base
      // layer has to be rebuilt, which merely refreshing the settings
      // does not do.
      destroyInstance(rec);
      startWidget(rec);
    }
  }

  /* Autocompletion de ville (Open-Meteo, comme City Road Traffic)
     City autocomplete (Open-Meteo geocoding) */
  let citySearchTimer = null;

  async function citySearch(query) {
    const url = "https://geocoding-api.open-meteo.com/v1/search?count=5&name=" + encodeURIComponent(query)
      + "&language=" + (i18n.lang === "fr" ? "fr" : "en");
    const data = await fetch(url).then((r) => r.json());
    return (data.results || []).map((r) => ({
      name: r.name,
      detail: [r.admin1, r.country].filter(Boolean).join(", "),
      lat: r.latitude,
      lon: r.longitude
    }));
  }

  function initCitySearch() {
    const input = $("setCity");
    const list = $("citySuggest");

    input.addEventListener("input", () => {
      clearTimeout(citySearchTimer);
      const q = input.value.trim();
      if (q.length < 2) { list.hidden = true; return; }
      citySearchTimer = setTimeout(async () => {
        try {
          const results = await citySearch(q);
          list.innerHTML = results.length
            ? results.map((r, idx) =>
                `<button type="button" data-idx="${idx}">${r.name} <small>${r.detail}</small></button>`
              ).join("")
            : `<button type="button" disabled>${i18n.t("settings.city.none")}</button>`;
          list.hidden = false;
          list._results = results;
        } catch (e) {
          list.hidden = true;
        }
      }, 300);
    });

    list.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-idx]");
      if (!btn) return;
      const r = list._results[Number(btn.dataset.idx)];
      pendingCity = { name: r.name + (r.detail ? " (" + r.detail + ")" : ""), lat: r.lat, lon: r.lon };
      input.value = "";
      list.hidden = true;
      $("cityCurrent").textContent = cityCurrentLabel();
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".city-box")) list.hidden = true;
    });
  }

  /* Menu "Quitter le tableau de bord" : deux options distinctes.
     - Reinitialiser le tableau de bord : un simple location.reload().
       Purement cote navigateur, ca marche a l'identique depuis le
       kiosque ou depuis n'importe quel autre navigateur qui affiche
       PiBoard -- chacun ne recharge que son propre onglet. Pas besoin
       du serveur ni de toucher au processus Chromium : c'est deja un
       rechargement complet et fiable du tableau de bord.
     - Revenir au bureau : appelle /api/system/exit-to-desktop cote
       serveur. Le fichier autostart labwc reellement deploye enveloppe
       Chromium dans le superviseur "lwrespawn", qui le relance
       automatiquement des qu'il se ferme -- tuer Chromium seul ne
       revele donc jamais le bureau. Cette route tue D'ABORD lwrespawn,
       PUIS Chromium (voir server/index.js pour le detail et pourquoi
       l'ordre compte). N'agit que depuis le kiosque local ; depuis un
       autre navigateur, le serveur refuse et on se contente de fermer
       l'onglet (meme logique que documentee plus bas dans
       performExit()).

     "Exit dashboard" menu: two distinct options.
     - Reset the dashboard: a plain location.reload(). Purely
       client-side, works identically from the kiosk or from any other
       browser displaying PiBoard -- each one only reloads its own tab.
       No need for the server or to touch the Chromium process at all:
       this is already a complete, reliable reload of the dashboard.
     - Return to the desktop: calls the server's
       /api/system/exit-to-desktop. The actually deployed labwc autostart
       file wraps Chromium in the "lwrespawn" supervisor, which
       automatically relaunches it as soon as it closes -- so killing
       Chromium alone never reveals the desktop. This route kills
       lwrespawn FIRST, THEN Chromium (see server/index.js for the
       detail and why the order matters). Only acts from the local
       kiosk; from another browser, the server refuses and we just close
       the tab (same logic documented further below in performExit()). */
  function openExitMenu() {
    /* La troisieme sortie n'apparait que la ou elle fonctionne : le
       serveur dit s'il tourne sous Linux (canShutdown). Sous Windows et
       macOS, le menu d'arret du systeme est a portee de souris, doubler
       ce bouton ici n'apporterait rien. Le reglage est relu a chaque
       ouverture plutot qu'une fois au demarrage : le meme onglet peut
       avoir ete ouvert sur un autre PiBoard (favori, ecran partage).
       The third exit only appears where it works: the server says
       whether it runs on Linux (canShutdown). On Windows and macOS the
       system's shutdown menu is a mouse click away, duplicating that
       button here would add nothing. The flag is re-read on each
       opening rather than once at startup: the same tab may have been
       pointed at another PiBoard (bookmark, shared screen). */
    $("exitOptionShutdown").hidden = !appIntegration.canShutdown;
    $("exitMenuModal").hidden = false;
  }

  function resetDashboard() {
    $("exitMenuModal").hidden = true;
    location.reload();
  }

  async function performExit(endpoint, fallbackText) {
    try {
      await fetch(endpoint, { method: "POST" });
    } catch (e) {
      console.warn("[piboard] exit", endpoint, e);
    }
    // Dans les deux cas (le kiosque local va se fermer de lui-meme, ou la
    // requete a ete refusee car on est ailleurs) : fermer l'onglet est le
    // bon geste ici, ou n'a simplement aucun effet si le navigateur
    // l'interdit (onglet non ouvert par script) -- sans consequence.
    // Either way (the local kiosk is about to close on its own, or the
    // request was refused because we're elsewhere): closing the tab is
    // the right move here, or simply has no effect if the browser
    // disallows it (tab not opened by script) -- harmless either way.
    window.close();
    // window.close() est une restriction de securite universelle des
    // navigateurs : un script ne peut fermer que les onglets qu'il a
    // lui-meme ouverts via window.open(). Sur un onglet ouvert
    // normalement (tape dans la barre d'adresse, favori, etc.), l'appel
    // echoue silencieusement -- aucune page web, aucun code cote client,
    // ne peut contourner cette regle. Si on est encore la un instant
    // plus tard, c'est que ca s'est produit : on affiche alors un
    // message clair plutot que de laisser croire que rien ne s'est passe.
    // window.close() is a universal browser security restriction: a
    // script can only close tabs it opened itself via window.open(). On
    // a normally-opened tab (typed in the address bar, a bookmark, etc.),
    // the call silently fails -- no web page, no client-side code, can
    // bypass this rule. If we're still here a moment later, that's what
    // happened: we then show a clear message instead of leaving the
    // impression that nothing happened.
    setTimeout(() => {
      $("exitFallbackText").textContent = fallbackText;
      $("exitFallback").hidden = false;
    }, 300);
  }

  function exitToDesktop() {
    $("exitMenuModal").hidden = true;
    performExit("/api/system/exit-to-desktop", i18n.t("exit.desktop.fallback"));
  }

  /* Extinction de la machine. Trois differences avec les deux autres
     sorties, toutes voulues :
       1. Une confirmation. Les deux autres sont rattrapables en
          quelques secondes ; celle-ci oblige a se lever pour rallumer,
          et le bouton est juste sous le doigt sur un ecran tactile.
       2. On ATTEND la reponse au lieu de fermer l'onglet aussitot :
          systemd-logind laisse quelques secondes avant de couper, et
          surtout un refus (droits insuffisants sur une installation
          ancienne) doit pouvoir etre explique plutot que de laisser
          croire a une extinction qui n'aura pas lieu.
       3. Aucun repli "vous pouvez fermer cet onglet" : si tout va bien
          la machine s'eteint, l'onglet disparait avec elle.
     Powering the machine off. Three differences from the other two
     exits, all deliberate:
       1. A confirmation. The other two are undoable within seconds;
          this one means getting up to switch the machine back on, and
          the button sits right under the finger on a touchscreen.
       2. The response is AWAITED instead of closing the tab at once:
          systemd-logind leaves a few seconds before cutting power, and
          above all a refusal (insufficient rights on an older install)
          must be explainable rather than suggesting a shutdown that
          will not happen.
       3. No "you may close this tab" fallback: if all goes well the
          machine switches off, and the tab goes with it. */
  async function shutdownMachine() {
    if (!window.confirm(i18n.t("exit.shutdown.confirm"))) return;
    const btn = $("exitOptionShutdown");
    const title = btn.querySelector(".exit-option-title");
    const label = title.textContent;
    title.textContent = i18n.t("exit.shutdown.going");
    btn.disabled = true;
    try {
      const r = await fetch("/api/system/shutdown", { method: "POST" });
      const out = await r.json().catch(() => ({}));
      if (out && out.ok) return; // la machine s'eteint / the machine is going down
      console.warn("[piboard] shutdown", out);
      showShutdownDenied(out || {});
    } catch (e) {
      console.warn("[piboard] shutdown", e);
      showShutdownDenied({ cause: "unknown", detail: String(e.message || e) });
    }
    title.textContent = label;
    btn.disabled = false;
  }

  /* Refus d'extinction : la CAUSE reelle, et la commande exacte qui la
     corrige quand elle existe. Le message generique d'avant renvoyait
     toujours a install.sh, meme quand la cause etait ailleurs.
     Shutdown refused: the actual CAUSE, and the exact command that
     fixes it when there is one. */
  function shutdownFixCommand(out) {
    if (!out.fixScriptExists || !out.fixScript) return "";
    const user = out.user ? " " + out.user : "";
    const extra = out.cause === "multiple-sessions" ? " --other-sessions"
      : out.cause === "inhibited" ? " --ignore-inhibit" : "";
    if (out.cause === "unknown") return "";
    return "sudo bash " + out.fixScript + user + extra;
  }

  function showShutdownDenied(out) {
    const cause = ["no-rule", "multiple-sessions", "inhibited"].includes(out.cause) ? out.cause : "unknown";
    let text = i18n.t("exit.shutdown.cause." + cause);
    if (cause === "multiple-sessions" && out.otherUsers && out.otherUsers.length) text += " (" + out.otherUsers.join(", ") + ")";
    $("shutdownDeniedCause").textContent = text;
    const cmd = shutdownFixCommand(out);
    $("shutdownDeniedCmd").textContent = cmd;
    $("shutdownDeniedCmd").hidden = !cmd;
    $("shutdownDeniedFixIntro").hidden = !cmd;
    const details = [out.detail || ""].concat((out.blockers || []).map((b) => "inhibit: " + b)).filter(Boolean);
    $("shutdownDeniedDetail").textContent = details.join("\n") || "-";
    $("exitMenuModal").hidden = true;
    $("shutdownDeniedModal").hidden = false;
  }

  /* ---------- Economiseur d'ecran / screensaver ---------- */

  const SS_SLOT_COUNT = 5;
  let ssActiveInstance = null;   // instance SlideshowWidget en cours, ou null (mode noir / inactif)
  let ssActiveSlotKey = null;    // identifie la plage actuellement affichee, pour eviter de la rouvrir apres reveil manuel
  let ssDismissedKey = null;     // plage que l'utilisateur a explicitement fermee (ne se rouvre pas avant la prochaine plage)

  /* Options du delai avant retour automatique en veille, en minutes ; 0 =
     desactive (comportement d'origine : reste reveille jusqu'a la
     prochaine plage). Options for the auto-return-to-screensaver delay,
     in minutes; 0 = disabled (original behavior: stays awake until the
     next slot). */
  const SS_INACTIVITY_OPTIONS = [0, 1, 2, 5, 10, 15, 30];

  /* Horodatage de la derniere activite utilisateur (touche/clic/tap),
     utilise uniquement pour re-endormir automatiquement l'ecran apres un
     reveil manuel pendant une plage programmee (voir checkScreensaver).
     Timestamp of the last user activity (key/click/tap), used only to
     automatically put the screen back to sleep after a manual wake
     during a scheduled slot (see checkScreensaver). */
  let ssLastActivityAt = Date.now();

  /* Construit les 5 lignes de plages horaires dans le formulaire de
     reglages. Une plage avec debut ET fin vides est simplement ignoree au
     moment de la sauvegarde (meme principe que les trajets supplementaires
     du widget Trajet domicile-travail).
     Builds the 5 time-slot rows in the settings form. A slot with both
     start AND end empty is simply skipped when saving (same principle as
     the Commute time widget's extra trips). */
  function renderScreensaverSlots() {
    const el = $("ssSlots");
    let html = "";
    for (let i = 0; i < SS_SLOT_COUNT; i++) {
      html += `
        <div class="ss-slot">
          <span>${i18n.t("ss.slot")} ${i + 1}</span>
          <input type="time" id="setSSSlot${i}Start">
          <span class="ss-slot-sep">→</span>
          <input type="time" id="setSSSlot${i}End">
          <select id="setSSSlot${i}Mode">
            <option value="black">${i18n.t("ss.mode.black")}</option>
            <option value="slideshow">${i18n.t("ss.mode.slideshow")}</option>
            <option value="displayOff">${i18n.t("ss.mode.displayOff")}</option>
            <option value="hacker">${i18n.t("ss.mode.hacker")}</option>
          </select>
        </div>`;
    }
    el.innerHTML = html;
  }

  /* Remplit le select du delai avant retour automatique en veille.
     Rendu une seule fois au demarrage (meme principe que
     renderScreensaverSlots ci-dessus, dont les options "Noir"/"Diaporama"
     ne sont elles non plus jamais re-rendues apres un changement de
     langue). Fills the auto-return delay select. Rendered once at
     startup (same principle as renderScreensaverSlots above, whose
     "Black"/"Slideshow" options also never get re-rendered after a
     language change). */
  /* Delais de la veille sur inactivite (1.189.0), en minutes.
     Idle sleep delays, in minutes. */
  const SS_IDLE_OPTIONS = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60];

  function renderScreensaverInactivityOptions() {
    $("setSSIdleMinutes").innerHTML = SS_IDLE_OPTIONS.map((m) => `<option value="${m}">${m} min</option>`).join("");
    const el = $("setSSInactivityTimeout");
    el.innerHTML = SS_INACTIVITY_OPTIONS.map((min) =>
      `<option value="${min}">${min === 0 ? i18n.t("ss.inactivityTimeout.never") : min + " min"}</option>`
    ).join("");
  }

  function fillScreensaverForm() {
    const ss = settings.screensaver || {};
    $("setSSEnabled").checked = !!ss.enabled;
    const slots = ss.slots || [];
    for (let i = 0; i < SS_SLOT_COUNT; i++) {
      const s = slots[i] || {};
      $("setSSSlot" + i + "Start").value = s.start || "";
      $("setSSSlot" + i + "End").value = s.end || "";
      $("setSSSlot" + i + "Mode").value = s.mode || "black";
    }
    // Repli "uploaded" -> "upload" : une config deja enregistree AVANT ce
    // correctif contient encore l'ancienne valeur erronee. Sans cette
    // conversion silencieuse, il aurait fallu re-selectionner et
    // re-enregistrer manuellement pour que le correctif prenne effet.
    // Fallback "uploaded" -> "upload": a config already saved BEFORE this
    // fix still holds the old, wrong value. Without this silent
    // conversion, one would have had to manually reselect and re-save for
    // the fix to take effect.
    const savedSource = ss.slideshowSource === "uploaded" ? "upload" : ss.slideshowSource;
    $("setSSSource").value = savedSource || "upload";
    $("setSSFolderPath").value = ss.slideshowFolderPath || "";
    $("setSSWebdavUrl").value = ss.slideshowWebdavUrl || "";
    $("setSSWebdavUser").value = ss.slideshowWebdavUser || "";
    $("setSSWebdavPass").value = ss.slideshowWebdavPass || "";
    $("setSSImages").value = ss.slideshowImages || "";
    $("setSSPhotosSelection").value = ss.slideshowPhotosSelection || "";
    $("setSSPhotosLibrary").value = ss.slideshowPhotosLibrary || "";
    $("ssPhotosSummary").textContent = photosSelectionSummary(ss.slideshowPhotosSelection || "");
    $("ssPhotosField").hidden = (savedSource || "upload") !== "photos";
    $("setSSInterval").value = ss.slideshowInterval || 12;
    $("setSSShuffle").checked = !!ss.slideshowShuffle;
    // Comportement historique (avant que ce reglage soit expose) : le
    // zoom lent etait toujours actif, sans reglage possible -- coche
    // par defaut pour ne rien changer aux installations existantes.
    // Historical behavior (before this setting was exposed): the slow
    // zoom was always on, with no way to disable it -- checked by
    // default so existing installs see no change.
    $("setSSKenBurns").checked = ss.slideshowKenBurns != null ? !!ss.slideshowKenBurns : true;
    $("setSSFitLandscape").value = ss.slideshowFitLandscape || "cover";
    $("setSSFitPortrait").value = ss.slideshowFitPortrait || "contain";
    $("setSSContainBg").value = ss.slideshowContainBackground || "color";
    $("setSSContainBgColor").value = ss.slideshowContainBackgroundColor || "#000000";
    $("setSSIdleEnabled").checked = ss.idleEnabled === true;
    $("setSSIdleMinutes").value = String(SS_IDLE_OPTIONS.includes(Number(ss.idleMinutes)) ? Number(ss.idleMinutes) : 5);
    $("setSSIdleMode").value = ["hacker", "slideshow", "black"].includes(ss.idleMode) ? ss.idleMode : "hacker";
    renderHackerTileOptions(ss.hackerTile || "");
    $("setSSInactivityTimeout").value = SS_INACTIVITY_OPTIONS.includes(Number(ss.inactivityTimeout))
      ? String(ss.inactivityTimeout) : "5";
    loadScreensaverMedia();
  }

  function collectScreensaverSettings() {
    const slots = [];
    for (let i = 0; i < SS_SLOT_COUNT; i++) {
      slots.push({
        start: $("setSSSlot" + i + "Start").value || "",
        end: $("setSSSlot" + i + "End").value || "",
        mode: $("setSSSlot" + i + "Mode").value || "black"
      });
    }
    return {
      enabled: $("setSSEnabled").checked,
      slots,
      slideshowSource: $("setSSSource").value,
      slideshowFolderPath: $("setSSFolderPath").value,
      slideshowWebdavUrl: $("setSSWebdavUrl").value,
      slideshowWebdavUser: $("setSSWebdavUser").value,
      slideshowWebdavPass: $("setSSWebdavPass").value,
      slideshowImages: $("setSSImages").value,
      slideshowPhotosSelection: $("setSSPhotosSelection").value,
      slideshowPhotosLibrary: $("setSSPhotosLibrary").value,
      slideshowInterval: Math.max(3, Number($("setSSInterval").value) || 12),
      slideshowShuffle: $("setSSShuffle").checked,
      slideshowKenBurns: $("setSSKenBurns").checked,
      slideshowFitLandscape: $("setSSFitLandscape").value,
      slideshowFitPortrait: $("setSSFitPortrait").value,
      slideshowContainBackground: $("setSSContainBg").value,
      slideshowContainBackgroundColor: $("setSSContainBgColor").value,
      inactivityTimeout: Number($("setSSInactivityTimeout").value) || 0,
      idleEnabled: $("setSSIdleEnabled").checked,
      idleMinutes: Number($("setSSIdleMinutes").value) || 5,
      idleMode: $("setSSIdleMode").value || "hacker",
      hackerTile: $("setSSHackerTile").value || ""
    };
  }

  /* Photos televersees pour la veille : meme mecanisme que le widget
     Diaporama (server/media.js), avec un identifiant synthetique mais
     valide selon son format habituel ("t-" + alphanumerique) -- aucune
     tuile Diaporama n'a besoin d'exister pour que ce dossier de photos
     fonctionne, il vit independamment sous data/media/t-screensaver/.
     Uploaded photos for the screensaver: same mechanism as the Slideshow
     widget (server/media.js), with a synthetic id that's still valid per
     its usual format ("t-" + alphanumeric) -- no Slideshow tile needs to
     exist for this photo folder to work, it lives independently under
     data/media/t-screensaver/. */
  const SS_MEDIA_ID = "t-screensaver";

  async function loadScreensaverMedia() {
    let items = [];
    try {
      // Le serveur renvoie { items: [...] }, pas directement un tableau --
      // exactement comme le lit deja le widget Diaporama (data.items || []).
      // Ma version precedente traitait la reponse comme si c'etait deja le
      // tableau : items.map() plantait alors silencieusement a chaque
      // rafraichissement, y compris juste apres un upload qui, lui, avait
      // reellement reussi cote serveur -- donnant l'impression trompeuse
      // que rien ne s'etait televerse.
      // The server returns { items: [...] }, not a plain array -- exactly
      // as the Slideshow widget already reads it (data.items || []). My
      // previous version treated the response as if it were already the
      // array: items.map() then silently threw on every refresh, including
      // right after an upload that had actually succeeded server-side --
      // giving the misleading impression that nothing was uploaded.
      const data = await fetch("/api/media/" + SS_MEDIA_ID).then((r) => r.json());
      items = data.items || [];
    } catch (e) { /* dossier pas encore cree, liste vide / folder not created yet, empty list */ }
    const list = $("ssMediaList");
    $("ssMediaEmpty").hidden = items.length > 0;
    // On utilise le champ "url" deja fourni par le serveur (comme le fait
    // le diaporama), plutot que de reconstruire un chemin a la main :
    // c'etait aussi une erreur ("/api/media/..." ne sert pas le fichier,
    // seulement sa fiche JSON -- le fichier lui-meme est servi sur
    // "/media/..." sans le prefixe /api).
    // We use the "url" field already provided by the server (as the
    // Slideshow widget does), rather than hand-building a path: that was
    // also wrong ("/api/media/..." doesn't serve the file, only its JSON
    // listing -- the file itself is served at "/media/..." without the
    // /api prefix).
    list.innerHTML = items.map((it) => `
      <div class="ss-media-item">
        <img src="${it.url}" alt="">
        <button type="button" data-name="${it.name.replace(/"/g, "&quot;")}" aria-label="${i18n.t("common.close")}">&times;</button>
      </div>`).join("");
    list.querySelectorAll("button[data-name]").forEach((btn) => {
      onActivate(btn, async () => {
        await fetch("/api/media/" + SS_MEDIA_ID + "/" + encodeURIComponent(btn.dataset.name), { method: "DELETE" });
        loadScreensaverMedia();
      });
    });
  }

  function wireScreensaverUpload() {
    // Declenchement du selecteur de fichiers via un "click" natif classique,
    // pas via onActivate() (base sur pointerup) : c'est exactement ce que
    // fait deja le widget Diaporama pour son propre bouton d'upload (qui,
    // lui, fonctionne). Un input[type=file] cache, declenche depuis un
    // gestionnaire pointerup plutot que click, peut ne pas ouvrir le
    // selecteur de fichiers natif de facon fiable selon le navigateur --
    // c'etait l'ecart exact avec le diaporama.
    // File picker triggered via a plain, classic "click", not via
    // onActivate() (pointerup-based): this is exactly what the Slideshow
    // widget already does for its own upload button (which does work). A
    // hidden input[type=file], triggered from a pointerup handler rather
    // than click, may not reliably open the native file picker depending
    // on the browser -- that was the exact discrepancy with the slideshow.
    $("ssUploadBtn").addEventListener("click", () => $("ssFileInput").click());
    /* Meme bibliotheque que le fond de page, section « photos » : la
       photo choisie est copiee dans le dossier du diaporama, donc elle
       rejoint les photos televersees et suit exactement le meme chemin
       ensuite. Rien de specifique au diaporama n'a eu a etre ecrit.
       Same library as the page background, "photos" section: the chosen
       photo is copied into the slideshow's folder, so it joins the
       uploaded photos and follows exactly the same path afterwards.
       Nothing slideshow-specific had to be written. */
    $("ssLibraryBtn").addEventListener("click", () => {
      openLibrary(SS_MEDIA_ID, "photos", () => loadScreensaverMedia());
    });
    $("ssFileInput").addEventListener("change", async () => {
      const files = $("ssFileInput").files;
      if (!files || !files.length) return;
      const form = new FormData();
      for (const f of files) form.append("photos", f);
      try {
        await fetch("/api/media/" + SS_MEDIA_ID, { method: "POST", body: form });
      } catch (e) {
        console.warn("[piboard] screensaver upload", e);
      }
      $("ssFileInput").value = "";
      loadScreensaverMedia();
    });
  }

  /* Une plage est active si l'heure courante s'y trouve. Gere le
     passage a minuit (ex. 22:00 -> 06:00) exactement comme le calendrier
     de rafraichissement du widget Trafic.
     A slot is active if the current time falls within it. Handles
     crossing midnight (e.g. 22:00 -> 06:00) exactly like the Traffic
     widget's refresh schedule. */
  function isSlotActive(slot, hhmm) {
    if (!slot.start || !slot.end || slot.start === slot.end) return false;
    if (slot.start < slot.end) return hhmm >= slot.start && hhmm < slot.end;
    return hhmm >= slot.start || hhmm < slot.end; // plage traversant minuit / slot crossing midnight
  }

  function currentHHMM() {
    const d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function anyModalOpen() {
    return Array.from(document.querySelectorAll(".modal")).some((m) => !m.hidden);
  }

  function checkScreensaver() {
    // Une session lancee manuellement (bouton "Lancer le cadre photo" du
    // tiroir) ne doit JAMAIS etre interrompue par le calendrier
    // automatique -- ni parce que l'economiseur programme est desactive,
    // ni parce qu'on est hors de toute plage horaire. Sans ce garde-fou,
    // le prochain passage de checkScreensaver() (toutes les 15s) refermait
    // la veille manuelle des le premier tick, quelle que soit la photo en
    // cours -- exactement le bug observe ("on ne voit qu'une seule
    // image"). Seul un reveil explicite (clic/tap/touche) la referme.
    // A manually-launched session ("Start photo frame" button in the
    // drawer) must NEVER be interrupted by the automatic schedule -- not
    // because the scheduled screensaver is disabled, nor because we're
    // outside any time slot. Without this guard, the next
    // checkScreensaver() pass (every 15s) closed the manual screensaver on
    // its very first tick, whatever photo was showing -- exactly the
    // observed bug ("only one image is shown"). Only an explicit wake
    // (click/tap/key) closes it.
    if (ssActiveSlotKey === "manual") return;
    // Veille sur inactivite : seule une activite sur PiBoard la referme.
    // Idle sleep: only activity on PiBoard closes it.
    if (ssActiveSlotKey === "idle") return;

    const ss = settings && settings.screensaver;
    if (!ss || !ss.enabled) {
      if (ssActiveSlotKey) deactivateScreensaver();
      checkIdleScreensaver(ss);
      return;
    }
    // Ne jamais se declencher pendant une session de configuration active
    // (edition du tableau, ou une fenetre de reglages ouverte).
    // Never trigger during an active configuration session (editing the
    // board, or a settings window open).
    if (editing || anyModalOpen()) return;

    const hhmm = currentHHMM();
    const slots = ss.slots || [];
    const match = slots.find((s) => isSlotActive(s, hhmm));

    if (!match) {
      if (ssActiveSlotKey) deactivateScreensaver();
      ssDismissedKey = null; // hors de toute plage : on reautorise un futur declenchement / outside any slot: re-arm for a future trigger
      checkIdleScreensaver(ss);
      return;
    }

    const key = match.start + "-" + match.end + "-" + match.mode;
    if (key === ssDismissedKey) {
      // Reveille manuellement pour cette occurrence : normalement on ne le
      // rouvre pas tout seul, SAUF si le delai d'inactivite configure est
      // ecoule -- on est toujours dans la meme plage horaire, donc on doit
      // revenir en veille au bout d'un moment sans aucune action.
      // Manually woken for this occurrence: normally we don't reopen it on
      // our own, EXCEPT if the configured inactivity delay has elapsed --
      // we're still within the same time slot, so it should return to
      // sleep after a while with no activity at all.
      const timeoutMin = Number(ss.inactivityTimeout) || 0;
      if (timeoutMin <= 0) return;
      if (Date.now() - ssLastActivityAt < timeoutMin * 60000) return;
      ssDismissedKey = null; // delai ecoule : on retombe dans le cas normal ci-dessous / delay elapsed: fall through to the normal case below
    }
    if (key === ssActiveSlotKey) return; // deja affiche pour cette plage
    activateScreensaver(match, key);
  }

  /* Ecran de hacker en veille (1.190.0) : il reprend la composition
     d'une tuile Ecran de hacker (choisie, sinon la premiere trouvee),
     ou a defaut la disposition « Film des annees 90 ».
     Hacker screen saver: reuses a Hacker screen tile's composition. */
  function hackerTiles() {
    const out = [];
    for (const [id, rec] of tiles) {
      if (rec && rec.conf && rec.conf.widget === "hacker") {
        const s = rec.conf.settings || {};
        out.push({ id, label: String(s._title || "").trim() || i18n.t("ss.mode.hacker") + " " + (out.length + 1), settings: s });
      }
    }
    return out;
  }

  function renderHackerTileOptions(current) {
    const sel = $("setSSHackerTile");
    if (!sel) return;
    const list = hackerTiles();
    sel.innerHTML = `<option value="">${escapeHtml(i18n.t(list.length ? "ss.hacker.tile.first" : "ss.hacker.tile.none"))}</option>` +
      list.map((x) => `<option value="${escapeHtmlAttr(x.id)}">${escapeHtml(x.label)}</option>`).join("");
    sel.value = list.some((x) => x.id === current) ? current : "";
  }

  function hackerSaverSettings(ss) {
    const list = hackerTiles();
    const pickTile = list.find((x) => x.id === ss.hackerTile) || list.find((x) => x.settings && x.settings.saverUse) || list[0];
    // Copie : la veille ne doit jamais modifier la tuile / copy: never alters the tile.
    const base = pickTile ? JSON.parse(JSON.stringify(pickTile.settings)) : {};
    return Object.assign(base, { typerButton: false, __screensaver: true });
  }

  /* Veille sur inactivite (1.189.0) : PiBoard s'endort quand PERSONNE
     ne l'a touche depuis N minutes -- souris passee dessus, clic, tap,
     molette ou touche. Seule l'activite sur PiBoard compte : on peut
     travailler sur un autre ecran de l'ordinateur, PiBoard s'endort
     quand meme. Independante des plages horaires (qui restent
     prioritaires), jamais pendant l'edition ou une fenetre ouverte.
     Idle sleep: PiBoard falls asleep when NOBODY has touched it for N
     minutes. Only activity on PiBoard counts: one can work on another
     screen, PiBoard still falls asleep. */
  function checkIdleScreensaver(ss) {
    if (!ss || ss.idleEnabled !== true || ssActiveSlotKey) return;
    if (editing || anyModalOpen() || document.hidden) return;
    // Fenetre « hacker typer » ouverte : on est en train de taper.
    // "Hacker typer" window open: someone is typing.
    if (document.querySelector(".phk-typer")) { ssLastActivityAt = Date.now(); return; }
    const min = Number(ss.idleMinutes) || 5;
    if (Date.now() - ssLastActivityAt < min * 60000) return;
    activateScreensaver({ mode: ss.idleMode || "hacker" }, "idle");
  }

  function activateScreensaver(slot, key) {
    ssActiveSlotKey = key;
    const overlay = $("screensaverOverlay");
    const ssiEl = $("screensaverSlideshow");
    ssiEl.hidden = slot.mode !== "slideshow" && slot.mode !== "hacker";
    if (slot.mode === "displayOff") setDisplayPower(false);

    /* Ecran de hacker (1.189.0) : la tuile du meme nom, plein ecran, sans
       son bouton « hacker typer » (toute touche reveille).
       Hacker screen: the tile of the same name, full screen, without its
       typer button (any key wakes). */
    if (slot.mode === "hacker") {
      const ss = settings.screensaver || {};
      ensureWidget("hacker").then(() => {
        if (ssActiveSlotKey !== key) return; // deja reveille / already woken
        const manifest = catalog.find((m) => m.id === "hacker");
        const Klass = widgetClasses.get("hacker");
        if (!Klass || !manifest) return;
        try {
          ssActiveInstance = new Klass({
            el: ssiEl, instanceId: "t-screensaver-hacker", manifest, api: widgetApi, i18n,
            settings: Object.assign({}, defaultsFor(manifest), hackerSaverSettings(ss))
          });
          ssActiveInstance.init();
        } catch (e) {
          console.warn("[piboard] screensaver hacker", e);
        }
      });
    }

    if (slot.mode === "slideshow") {
      const manifest = catalog.find((m) => m.id === "slideshow");
      const Klass = widgetClasses.get("slideshow");
      if (Klass && manifest) {
        const ss = settings.screensaver;
        // Meme repli qu'a l'ouverture des reglages (voir fillScreensaverForm) :
        // garde-fou independant, au cas ou la veille se declenche sans que
        // les reglages n'aient ete rouverts/re-enregistres depuis le
        // correctif.
        // Same fallback as when opening settings (see fillScreensaverForm):
        // an independent safety net, in case the screensaver triggers
        // without settings having been reopened/re-saved since the fix.
        const ssSource = ss.slideshowSource === "uploaded" ? "upload" : ss.slideshowSource;
        const ssSettings = Object.assign({}, defaultsFor(manifest), {
          source: ssSource,
          folderPath: ss.slideshowFolderPath,
          webdavUrl: ss.slideshowWebdavUrl,
          webdavUser: ss.slideshowWebdavUser,
          webdavPass: ss.slideshowWebdavPass,
          images: ss.slideshowImages,
          /* Phototheque Photos : une selection vide veut dire « toute la
             phototheque » pour l'ecran de veille.
             Photos library: an empty selection means "the whole
             library" for the screen saver. */
          photosLibrary: ss.slideshowPhotosLibrary || "",
          photosSource: ss.slideshowPhotosSelection ? "selection" : "all",
          photosSelection: ss.slideshowPhotosSelection || "",
          photosNoShots: true,
          photosLimit: 500,
          intervalSeconds: ss.slideshowInterval,
          shuffle: !!ss.slideshowShuffle,
          // Comportement historique : zoom lent actif par defaut tant
          // que le reglage n'a jamais ete enregistre (voir
          // fillScreensaverForm ci-dessus pour le meme repli).
          // Historical behavior: slow zoom on by default until the
          // setting has ever been saved (see fillScreensaverForm above
          // for the same fallback).
          kenBurns: ss.slideshowKenBurns != null ? !!ss.slideshowKenBurns : true,
          fitLandscape: ss.slideshowFitLandscape || "cover",
          fitPortrait: ss.slideshowFitPortrait || "contain",
          containBackground: ss.slideshowContainBackground || "color",
          containBackgroundColor: ss.slideshowContainBackgroundColor || "#000000",
          _showTitle: false
        });
        try {
          ssActiveInstance = new Klass({
            el: ssiEl, settings: ssSettings, instanceId: SS_MEDIA_ID,
            manifest, api: widgetApi, i18n
          });
          Promise.resolve(ssActiveInstance.init()).catch((e) => console.warn("[piboard] screensaver slideshow", e));
        } catch (e) {
          console.warn("[piboard] screensaver slideshow init", e);
        }
      }
    }
    overlay.hidden = false;
  }

  /* Lance le cadre photo immediatement, depuis le bouton du tiroir de
     configuration -- independant du calendrier programme (les plages
     horaires de la section "Economiseur d'ecran"). Fonctionne meme si
     l'economiseur automatique est desactive dans les reglages : c'est un
     geste explicite de l'utilisateur, pas une regle programmee, donc les
     garde-fous du declenchement automatique (pas pendant l'edition, pas
     si une fenetre est deja ouverte) ne s'appliquent pas ici -- si on
     clique ce bouton depuis le tiroir, une fenetre modale n'est de toute
     facon pas ouverte en meme temps. Reutilise la meme config de photos
     dediee que la veille programmee (section Ecran de veille des
     reglages).
     Launches the photo frame immediately, from the config drawer's
     button -- independent of the programmed schedule (the time slots in
     the "Screen saver" section). Works even if the automatic screensaver
     is disabled in settings: this is an explicit user gesture, not a
     scheduled rule, so the automatic-trigger safety nets (not while
     editing, not if a window is already open) don't apply here -- if this
     button is clicked from the drawer, a modal window isn't open at the
     same time anyway. Reuses the same dedicated photo config as the
     scheduled screensaver (Settings' "Screen saver" section). */
  function launchScreensaverNow() {
    showDockBar(false);
    activateScreensaver({ mode: "slideshow" }, "manual");
  }

  /* ---------- Extinction reelle de l'ecran ----------
     Le calque noir de l'economiseur ne coupe pas la dalle : elle reste
     allumee et consomme. La plage reglee sur "Eteindre l'ecran" demande
     en plus au systeme de couper l'alimentation de la sortie video.

     Le calque noir est POSE MALGRE TOUT, et c'est delibere : si la
     commande echoue -- outil absent, pile graphique inattendue --, on
     retombe exactement sur l'ancien comportement au lieu de laisser le
     tableau de bord allume toute la nuit. Un repli silencieux vaut mieux
     qu'une panne silencieuse.

     Le reveil est assure par le meme ecouteur qu'avant : ecran eteint,
     la dalle tactile et le clavier continuent d'emettre leurs
     evenements, que le compositeur transmet toujours a la page.

     True display power off. The screen saver's black overlay does not
     cut the panel: it stays lit and draws power. A slot set to "Turn
     the display off" additionally asks the system to cut the video
     output's power. The black overlay is laid down ANYWAY, deliberately:
     if the command fails -- tool missing, unexpected graphics stack --
     we fall back exactly on the old behaviour instead of leaving the
     dashboard lit all night. Waking uses the same listener as before:
     with the display off, the touch panel and keyboard keep emitting
     their events, which the compositor still delivers to the page. */
  let ssDisplayOff = false;

  async function setDisplayPower(on) {
    try {
      const r = await fetch("/api/system/display-power", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: !!on })
      });
      if (!r.ok) return { ok: false };
      const res = await r.json();
      if (res.ok) ssDisplayOff = !on;
      return res;
    } catch (e) {
      return { ok: false };
    }
  }

  function deactivateScreensaver() {
    ssActiveSlotKey = null;
    const overlay = $("screensaverOverlay");
    overlay.hidden = true;
    if (ssActiveInstance) {
      try { if (ssActiveInstance.destroy) ssActiveInstance.destroy(); } catch (e) { /* ignore */ }
      ssActiveInstance = null;
    }
    $("screensaverSlideshow").innerHTML = "";
    // Rallumer avant tout le reste : tant que la dalle est coupee, rien
    // de ce qui suit n'est visible. Turn the panel back on before
    // anything else: while it is off, none of the rest is visible.
    if (ssDisplayOff) setDisplayPower(true);
  }

  /* Reveil : clic/tap/touche n'importe ou pendant que la veille est
     affichee. On memorise la plage pour ne pas la rouvrir aussitot --
     elle ne redeviendra active qu'a la prochaine occurrence (nouvelle
     plage, ou le lendemain pour une plage quotidienne).
     Wake: click/tap/key anywhere while the screensaver is shown. The slot
     is remembered so it doesn't reopen immediately -- it only becomes
     active again at the next occurrence (a new slot, or the next day for
     a daily slot). */
  function wakeScreensaver() {
    if ($("screensaverOverlay").hidden) return;
    ssDismissedKey = ssActiveSlotKey;
    deactivateScreensaver();
  }

  /* Marque une activite utilisateur, pour le compte a rebours du retour
     automatique en veille (voir checkScreensaver). Appelee sur tout clic/
     tap/touche, que la veille soit affichee ou non -- c'est bien
     l'inactivite pendant la periode REVEILLEE qui doit etre mesuree.
     Marks user activity, for the auto-return-to-screensaver countdown
     (see checkScreensaver). Called on any click/tap/key, whether the
     screensaver is shown or not -- it's inactivity during the AWAKE
     period that must be measured. */
  function noteScreensaverActivity() {
    ssLastActivityAt = Date.now();
  }


  /* ---------- Aide du tableau de bord / dashboard help ---------- */

  let helpActiveId = null;

  /* Le contenu bilingue complet est defini dans help-content.js (charge
     avant app.js), sous window.PIBOARD_HELP -- un tableau de sections
     {id, group, title:{fr,en}, sub:{fr,en}, html:{fr,en}}. On se contente
     ici de construire le sommaire (groupe par groupe) et de basculer
     l'affichage de la section active. Separer le contenu (donnees) du
     rendu (ce fichier) permet de faire evoluer l'aide sans toucher a la
     logique d'affichage.
     The full bilingual content is defined in help-content.js (loaded
     before app.js), as window.PIBOARD_HELP -- an array of sections
     {id, group, title:{fr,en}, sub:{fr,en}, html:{fr,en}}. Here we only
     build the table of contents (group by group) and switch which
     section is shown. Separating content (data) from rendering (this
     file) lets the help text evolve without touching display logic. */
  /* Normalise une chaine pour la recherche : minuscules, accents retires
     (NFD decompose "é" en "e" + accent combinant, qu'on retire ensuite).
     Applique aux deux cotes de la comparaison (index construit a
     l'ouverture ET saisie de l'utilisateur) -- sans ca, taper "meteo"
     sans accent ne trouvait pas "Météo".
     Normalizes a string for search: lowercase, diacritics stripped (NFD
     decomposes "é" into "e" + a combining accent, then removed).
     Applied on both sides of the comparison (index built on open AND the
     user's input) -- without this, typing "meteo" without an accent
     wouldn't find "Météo". */
  function normalizeSearch(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  /* ---------- Sauvegarde / restauration -- backups ----------
     Voir server/backups.js : instantanes horodates de toute la
     configuration, mot de passe de boite mail toujours exclu.
     See server/backups.js: timestamped snapshots of the whole
     configuration, mailbox password always excluded. */

  function formatBackupDate(iso) {
    try {
      const locale = i18n.lang === "fr" ? "fr-FR" : "en-US";
      return new Date(iso).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return iso;
    }
  }

  function showBackupsMessage(text, isError) {
    const el = $("backupsMsg");
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle("backups-msg-error", !!isError);
  }

  async function refreshBackupsList() {
    const listEl = $("backupsList");
    try {
      const data = await fetch("/api/backups").then((r) => r.json());
      const items = data.backups || [];
      $("backupsEmpty").hidden = items.length > 0;
      listEl.innerHTML = items.map((b) => `
        <li class="backups-item" data-backup-id="${b.id}">
          <div class="backups-item-info">
            <div class="backups-item-date">${escapeHtmlAttr(b.label || formatBackupDate(b.createdAt))}</div>
            <div class="backups-item-meta">${b.label ? formatBackupDate(b.createdAt) + " · " : ""}${b.tileCount != null ? i18n.t("backups.tileCount").replace("{n}", b.tileCount) : ""}${b.appVersion ? " · v" + escapeHtmlAttr(b.appVersion) : ""}</div>
          </div>
          <div class="backups-item-actions">
            <button type="button" class="btn small" data-action="download" title="${i18n.t("backups.download")}">⬇</button>
            <button type="button" class="btn small" data-action="restore">${i18n.t("backups.restoreConfirmAction")}</button>
            <button type="button" class="btn small danger" data-action="delete" title="${i18n.t("common.delete")}">🗑</button>
          </div>
        </li>`).join("");
    } catch (e) {
      listEl.innerHTML = "";
      showBackupsMessage(i18n.t("backups.error"), true);
    }
  }

  function openBackups() {
    if (!closeSettingsPage()) return;
    showBackupsMessage("");
    $("backupsModal").hidden = false;
    refreshBackupsList();
  }

  let pendingRestoreId = null;

  function askRestoreConfirm(id, dateLabel) {
    pendingRestoreId = id;
    $("backupRestoreConfirmDate").textContent = dateLabel;
    $("backupRestoreConfirmModal").hidden = false;
  }

  async function doRestore(id) {
    try {
      await fetch(`/api/backups/${encodeURIComponent(id)}/restore`, { method: "POST" }).then((r) => {
        if (!r.ok) throw new Error("restore failed");
        return r.json();
      });
      // Le plus sur pour reprendre un etat propre (grille, tuiles,
      // reglages, tiroir) est de recharger entierement la page plutot
      // que d'essayer de reappliquer chaque partie a chaud.
      // The safest way to pick up a clean state (grid, tiles, settings,
      // drawer) is a full page reload rather than trying to reapply
      // every part live.
      window.location.reload();
    } catch (e) {
      showBackupsMessage(i18n.t("backups.restoreError"), true);
    }
  }

  function wireBackups() {
    $("openBackupsBtn").addEventListener("click", openBackups);

    $("backupCreateBtn").addEventListener("click", async () => {
      showBackupsMessage(i18n.t("common.loading"));
      try {
        await fetch("/api/backups", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
        }).then((r) => { if (!r.ok) throw new Error("create failed"); return r.json(); });
        showBackupsMessage(i18n.t("backups.created"));
        refreshBackupsList();
      } catch (e) {
        showBackupsMessage(i18n.t("backups.error"), true);
      }
    });

    $("backupImportBtn").addEventListener("click", () => $("backupImportInput").click());
    $("backupImportInput").addEventListener("change", async () => {
      const file = $("backupImportInput").files[0];
      $("backupImportInput").value = "";
      if (!file) return;
      showBackupsMessage(i18n.t("common.loading"));
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/api/backups/import", { method: "POST", body });
        if (!res.ok) throw new Error("import failed");
        // L'import restaure immediatement (voir server/backups.js) :
        // recharge pour reprendre le nouvel etat, comme apres une
        // restauration classique. Import restores immediately (see
        // server/backups.js): reloads to pick up the new state, just
        // like after a regular restore.
        window.location.reload();
      } catch (e) {
        showBackupsMessage(i18n.t("backups.importError"), true);
      }
    });

    $("backupsList").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const li = btn.closest("[data-backup-id]");
      const id = li.dataset.backupId;
      const action = btn.dataset.action;

      if (action === "download") {
        // Telechargement direct : une simple navigation suffit, le
        // serveur fixe deja l'en-tete Content-Disposition.
        // Direct download: a plain navigation is enough, the server
        // already sets the Content-Disposition header.
        window.open(`/api/backups/${encodeURIComponent(id)}/download`, "_blank");
      } else if (action === "restore") {
        askRestoreConfirm(id, li.querySelector(".backups-item-date").textContent);
      } else if (action === "delete") {
        try {
          await fetch(`/api/backups/${encodeURIComponent(id)}`, { method: "DELETE" });
          refreshBackupsList();
        } catch (e) {
          showBackupsMessage(i18n.t("backups.error"), true);
        }
      }
    });

    $("backupRestoreConfirmBtn").addEventListener("click", () => {
      if (pendingRestoreId) doRestore(pendingRestoreId);
      $("backupRestoreConfirmModal").hidden = true;
    });
  }

  /* ---------- Aide en page pleine : famille -> fiche -> rubrique (1.143.0) ----------
     Trois niveaux, comme le design « Help Center » :
       famille  = une famille du catalogue d'ajout (CATALOG_FAMILIES) ou un
                  groupe (Presentation, Tiroir, Plateformes, Remerciements) ;
       fiche    = une section de PIBOARD_HELP (une tuile, une fonction) ;
       rubrique = un decoupage de la fiche sur ses titres <h4> : l'aide
                  actuelle n'est PAS reecrite, seulement presentee par morceaux
                  cliquables. Les fiches a contenu dynamique (demarrage rapide,
                  a propos, nouveautes) restent d'un seul tenant.
     Three levels, like the "Help Center" design: family (a catalogue family
     or a group), page (a PIBOARD_HELP section), section (a split of the page
     on its <h4> headings: the current help is NOT rewritten, only presented
     in clickable pieces). Pages with dynamic content (quick start, about,
     what's new) stay in one piece. */
  let helpActiveRub = null;               // index de la rubrique ouverte / open section index
  const helpOpenFamilies = new Set();     // familles depliees dans l'arbre / families unfolded in the tree
  const helpRubCache = new Map();
  const HELP_WHOLE = ["quickstart", "about", "changelog"];

  function helpFamilyKeyOf(sec) {
    if (sec.group !== "tiles") return sec.group;
    const fam = CATALOG_FAMILIES.find((f) => f.ids.includes(sec.id));
    return "family:" + (fam ? fam.key : "misc");
  }

  function helpFamilyLabel(key) {
    if (key.indexOf("family:") === 0) return i18n.t("catalog.family." + key.slice(7));
    return i18n.t("help.group." + key);
  }

  function helpFamilies(sections) {
    const order = ["presentation", "drawer"]
      .concat(CATALOG_FAMILIES.map((f) => "family:" + f.key), ["family:misc", "platform", "credits"]);
    const byKey = new Map();
    for (const sec of sections) {
      const key = helpFamilyKeyOf(sec);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(sec);
    }
    // Un Set : une famille presente dans l'ordre ET dans les donnees ne
    // s'affiche qu'une fois. / A Set: a family both in the order and in the
    // data is shown only once.
    const keys = [...new Set(order.concat([...byKey.keys()]))];
    return keys.filter((k) => byKey.has(k)).map((key) => ({
      key, label: helpFamilyLabel(key), sections: byKey.get(key)
    }));
  }

  function helpFamilyOfSection(sec) {
    return helpFamilies(window.PIBOARD_HELP || []).find((f) => f.sections.some((s) => s.id === sec.id)) || null;
  }

  function helpCount(oneKey, manyKey, n) {
    return n === 1 ? i18n.t(oneKey) : i18n.t(manyKey).replace("{n}", n);
  }

  /* Decoupe une fiche en rubriques. Le paragraphe « Taille : ... » en tete
     des fiches de tuile devient une etiquette. Du texte d'introduction
     avant le premier <h4> devient la rubrique « En bref ». Resultat mis en
     cache par langue. / Splits a page into sections. The "Size: ..."
     paragraph heading tile pages becomes a tag. Introductory text before
     the first <h4> becomes the "At a glance" section. Cached per language. */
  function helpRubriques(sec) {
    const ck = sec.id + "|" + i18n.lang;
    if (helpRubCache.has(ck)) return helpRubCache.get(ck);
    const title = i18n.fromManifest(sec.title);
    const html = i18n.fromManifest(sec.html) || "";
    let out;
    if (HELP_WHOLE.indexOf(sec.id) >= 0 || !html.trim()) {
      out = { size: "", rubs: [{ title, html, whole: true }] };
    } else {
      const tpl = document.createElement("template");
      tpl.innerHTML = html;
      const asHtml = (nodes) => {
        const box = document.createElement("div");
        nodes.forEach((n) => box.appendChild(n.cloneNode(true)));
        return box.innerHTML;
      };
      const rubs = [], lead = [];
      let cur = null, size = "";
      Array.from(tpl.content.childNodes).forEach((n) => {
        if (n.nodeType === 1 && n.tagName === "H4") { cur = { title: n.textContent.trim(), nodes: [] }; rubs.push(cur); }
        else if (cur) cur.nodes.push(n);
        else if (n.nodeType === 1 && n.classList.contains("help-size")) size = size || n.textContent.trim();
        else lead.push(n);
      });
      if (!rubs.length) {
        out = { size: "", rubs: [{ title, html }] };
      } else {
        const list = rubs.map((r) => ({ title: r.title, html: asHtml(r.nodes) }));
        if (lead.map((n) => n.textContent).join("").trim().length > 60) list.unshift({ title: i18n.t("help.rub.lead"), html: asHtml(lead) });
        out = { size, rubs: list };
      }
    }
    helpRubCache.set(ck, out);
    return out;
  }

  function helpReadLabel(html) {
    const box = document.createElement("div");
    box.innerHTML = html;
    const words = (box.textContent || "").trim().split(/\s+/).length;
    return i18n.t("help.readtime").replace("{n}", Math.max(1, Math.round(words / 180)));
  }

  /* Arbre de gauche : familles repliables, fiches dessous. Les fiches
     portent data-help-id ; leur texte de recherche reprend aussi les titres
     de leurs rubriques. / Left tree: foldable families, pages below. Pages
     carry data-help-id; their search text also holds their section titles. */
  function renderHelpTree() {
    const families = helpFamilies(window.PIBOARD_HELP || []);
    // Entree « Accueil » en tete de l'arbre : revenir a l'accueil d'un geste,
    // ou que l'on soit. / "Home" entry at the top of the tree: back to the
    // home page in one gesture, wherever you are.
    $("helpNav").innerHTML =
      `<button type="button" class="help-home-link" id="helpHomeLink">` +
        `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>` +
        `<span>${escapeHtml(i18n.t("help.home"))}</span></button>` +
      families.map((fam) =>
      `<div class="help-family" data-help-group="${fam.key}">` +
        `<button type="button" class="help-family-head" data-help-toggle="${fam.key}" aria-expanded="false">` +
          `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>` +
          `<span class="help-family-title" data-help-family-title="${escapeHtml(normalizeSearch(fam.label))}">${escapeHtml(fam.label)}</span>` +
          `<span class="help-family-count">${fam.sections.length}</span>` +
        `</button>` +
        `<div class="help-family-themes" hidden>` +
          fam.sections.map((sec) => {
            const rubTitles = helpRubriques(sec).rubs.map((r) => r.title).join(" ");
            return `<button type="button" class="help-theme" data-help-id="${escapeHtml(sec.id)}" data-help-search="${escapeHtml(normalizeSearch(i18n.fromManifest(sec.title) + " " + rubTitles))}">${escapeHtml(i18n.fromManifest(sec.title))}</button>`;
          }).join("") +
        `</div>` +
      `</div>`).join("") +
      `<div class="help-nav-empty" id="helpNavEmpty" hidden>${escapeHtml(i18n.t("help.searchEmpty"))}</div>`;
    $("helpNav").querySelectorAll("[data-help-id]").forEach((btn) => {
      onActivate(btn, () => showHelpSection(btn.dataset.helpId));
    });
    $("helpHomeLink").addEventListener("click", () => helpGoHome(null));
    $("helpNav").querySelectorAll("[data-help-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.helpToggle;
        if (helpOpenFamilies.has(k)) helpOpenFamilies.delete(k); else helpOpenFamilies.add(k);
        syncHelpTree();
      });
    });
  }

  /* Deplie/replie les familles et marque la fiche ouverte. Pendant une
     recherche, toute famille qui a un resultat est depliee. / Unfolds/folds
     families and marks the open page. During a search, every family that
     has a result is unfolded. */
  function syncHelpTree() {
    const searching = !!normalizeSearch(($("helpNavSearch").value || "").trim());
    $("helpNav").querySelectorAll(".help-family").forEach((fam) => {
      const open = searching ? !fam.hidden : helpOpenFamilies.has(fam.dataset.helpGroup);
      const head = fam.querySelector(".help-family-head");
      fam.querySelector(".help-family-themes").hidden = !open;
      head.classList.toggle("open", open);
      head.setAttribute("aria-expanded", open ? "true" : "false");
    });
    $("helpNav").querySelectorAll(".help-theme").forEach((b) => {
      b.classList.toggle("active", b.dataset.helpId === helpActiveId);
    });
    const home = $("helpHomeLink");
    if (home) home.classList.toggle("active", !helpActiveId);
  }

  /* Filtre l'arbre. Une famille dont le NOM correspond montre toutes ses
     fiches ; sinon seules les fiches (ou rubriques) qui correspondent
     restent. Une famille sans fiche visible est masquee. / Filters the tree.
     A family whose NAME matches shows all its pages; otherwise only matching
     pages (or sections) remain. A family with no visible page is hidden. */
  function filterHelpIndex() {
    const q = normalizeSearch(($("helpNavSearch").value || "").trim());
    let anyVisible = false;
    $("helpNav").querySelectorAll(".help-family").forEach((fam) => {
      const title = fam.querySelector(".help-family-title").getAttribute("data-help-family-title");
      const famMatch = !!q && title.includes(q);
      let visible = 0;
      fam.querySelectorAll(".help-theme").forEach((btn) => {
        const show = !q || famMatch || btn.dataset.helpSearch.includes(q);
        btn.hidden = !show;
        if (show) visible++;
      });
      fam.hidden = visible === 0;
      if (visible) anyVisible = true;
    });
    $("helpNavEmpty").hidden = anyVisible;
    syncHelpTree();
  }

  /* Accueil : une carte par famille, ses fiches en pastilles. / Home: one
     card per family, its pages as chips. */
  function renderHelpHome() {
    const families = helpFamilies(window.PIBOARD_HELP || []);
    $("helpHome").innerHTML =
      `<div class="help-hero"><h1>${escapeHtml(i18n.t("help.home.title"))}</h1>` +
      `<p class="help-hero-sub">${escapeHtml(i18n.t("help.home.intro"))}</p></div>` +
      `<div class="help-famcards">` + families.map((fam) =>
        `<section class="help-famcard" data-help-card="${fam.key}">` +
          `<div class="help-famcard-head"><h3>${escapeHtml(fam.label)}</h3>` +
          `<span>${escapeHtml(helpCount("help.family.count.one", "help.family.count.many", fam.sections.length))}</span></div>` +
          `<div class="help-famcard-themes">` + fam.sections.map((sec) =>
            `<button type="button" class="help-famcard-theme" data-help-open="${escapeHtml(sec.id)}">${escapeHtml(i18n.fromManifest(sec.title))}</button>`
          ).join("") + `</div>` +
        `</section>`).join("") + `</div>`;
    $("helpHome").querySelectorAll("[data-help-open]").forEach((b) => {
      onActivate(b, () => showHelpSection(b.dataset.helpOpen));
    });
  }

  /* Une seule vue a la fois dans la zone centrale. / One view at a time in
     the central area. */
  function helpShowView(view) {
    $("helpHome").hidden = view !== "home";
    $("helpFiche").hidden = view !== "fiche";
    $("helpTopic").hidden = view !== "topic";
    $("helpCrumbs").hidden = view === "home";
    $("helpMain").scrollTop = 0;
  }

  function helpGoHome(familyKey) {
    helpActiveId = null;
    helpActiveRub = null;
    if (familyKey) helpOpenFamilies.add(familyKey);
    helpShowView("home");
    renderHelpRail(null, null, null, null);
    syncHelpTree();
    if (familyKey) {
      const card = $("helpHome").querySelector(`[data-help-card="${familyKey}"]`);
      if (card) card.scrollIntoView({ block: "start" });
    }
  }

  /* Fil d'Ariane : Aide / famille / fiche / rubrique. / Breadcrumb. */
  function renderHelpCrumbs(sec, fam, rubTitle) {
    const sep = `<span class="help-crumb-sep">/</span>`;
    const secTitle = escapeHtml(i18n.fromManifest(sec.title));
    $("helpCrumbs").innerHTML =
      `<button type="button" data-crumb="home">${escapeHtml(i18n.t("help.title"))}</button>` +
      (fam ? sep + `<button type="button" data-crumb="family" data-family="${fam.key}">${escapeHtml(fam.label)}</button>` : "") +
      (rubTitle
        ? sep + `<button type="button" data-crumb="fiche">${secTitle}</button>` + sep + `<span class="help-crumb-here">${escapeHtml(rubTitle)}</span>`
        : sep + `<span class="help-crumb-here">${secTitle}</span>`);
    $("helpCrumbs").querySelectorAll("[data-crumb]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.crumb === "fiche") showHelpSection(sec.id);
        else helpGoHome(b.dataset.crumb === "family" ? b.dataset.family : null);
      });
    });
  }

  /* Colonne de droite : les rubriques de la fiche (ou les autres fiches de
     la famille), puis l'encart « Un bug, une idee ? ». / Right column: the
     page's sections (or the family's other pages), then the bug box. */
  function renderHelpRail(sec, info, fam, idx) {
    let top = "";
    if (sec && info && info.rubs.length > 1 && idx != null) {
      top = `<div class="help-rail-block"><span class="help-rail-label">${escapeHtml(i18n.t("help.rail.in"))}</span><div class="help-rail-items">` +
        info.rubs.map((r, i) => `<button type="button" class="help-rail-item${i === idx ? " active" : ""}" data-rubrique="${i}">${escapeHtml(r.title)}</button>`).join("") +
        `</div></div>`;
    } else if (sec && fam && fam.sections.length > 1) {
      top = `<div class="help-rail-block"><span class="help-rail-label">${escapeHtml(i18n.t("help.rail.also").replace("{f}", fam.label))}</span><div class="help-rail-chips">` +
        fam.sections.filter((s) => s.id !== sec.id).map((s) => `<button type="button" class="help-rail-chip" data-help-open="${escapeHtml(s.id)}">${escapeHtml(i18n.fromManifest(s.title))}</button>`).join("") +
        `</div></div>`;
    }
    /* Encart de contact : le SEUL endroit qui parle de bug (le bouton), le
       titre n'en parle pas. Les deux boutons ouvrent directement le ticket
       GitHub (ou son QR code en kiosque), comme Reglages -> Contribuer.
       Contact box: the ONLY place mentioning bugs (the button); the title
       does not. Both buttons open the GitHub issue directly (or its QR code
       on a kiosk), like Settings -> Contribute. */
    $("helpRail").innerHTML = top +
      `<div class="help-rail-card"><div class="help-rail-card-title">${escapeHtml(i18n.t("help.rail.card.title"))}</div>` +
      `<p>${escapeHtml(i18n.t("help.rail.card.text"))}</p>` +
      `<button type="button" class="btn primary" id="helpRailBug">${escapeHtml(i18n.t("help.bug"))}</button>` +
      `<button type="button" class="btn" id="helpRailWrite">${escapeHtml(i18n.t("help.rail.card.btn"))}</button>` +
      `<button type="button" class="help-rail-howto" id="helpRailHowto">${escapeHtml(i18n.t("help.rail.howto"))}</button></div>`;
    $("helpRail").querySelectorAll("[data-rubrique]").forEach((b) => {
      onActivate(b, () => showHelpSection(sec.id, Number(b.dataset.rubrique)));
    });
    $("helpRail").querySelectorAll("[data-help-open]").forEach((b) => {
      onActivate(b, () => showHelpSection(b.dataset.helpOpen));
    });
    $("helpRailBug").addEventListener("click", () => openContribute("bug"));
    $("helpRailWrite").addEventListener("click", () => openContribute("feature"));
    $("helpRailHowto").addEventListener("click", () => showHelpSection("contribute"));
  }

  /* Vue « fiche » : titre, sous-titre, puis les rubriques cliquables. /
     "Page" view: title, subtitle, then the clickable sections. */
  function renderHelpFiche(sec, info, fam) {
    const n = info.rubs.length;
    const shot = sec.screenshot
      ? `<img class="help-screenshot" src="${sec.screenshot}" alt="${escapeHtml(i18n.fromManifest(sec.title))}" loading="lazy">` : "";
    $("helpFiche").innerHTML =
      `<div class="help-hero"><h1>${escapeHtml(i18n.fromManifest(sec.title))}</h1>` +
      (sec.sub ? `<p class="help-hero-sub">${i18n.fromManifest(sec.sub)}</p>` : "") +
      `<div class="help-hero-meta">` +
        (fam ? `<span class="help-tag help-tag-accent">${escapeHtml(fam.label)}</span>` : "") +
        (info.size ? `<span class="help-tag">${escapeHtml(info.size)}</span>` : "") +
        `<span>${escapeHtml(helpCount("help.rub.count.one", "help.rub.count.many", n))}</span></div></div>` +
      shot +
      `<div class="help-rubs">` + info.rubs.map((r, i) =>
        `<button type="button" class="help-rub" data-rubrique="${i}">` +
          `<span class="help-rub-num">${i + 1}</span>` +
          `<span class="help-rub-text"><span class="help-rub-title">${escapeHtml(r.title)}</span>` +
          `<span class="help-rub-meta">${escapeHtml(helpReadLabel(r.html))}</span></span>` +
          `<svg class="help-rub-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>` +
        `</button>`).join("") + `</div>`;
    $("helpFiche").querySelectorAll("[data-rubrique]").forEach((b) => {
      onActivate(b, () => showHelpSection(sec.id, Number(b.dataset.rubrique)));
    });
    helpShowView("fiche");
    renderHelpCrumbs(sec, fam, null);
    renderHelpRail(sec, info, fam, null);
  }

  /* Vue « article » : une rubrique, avec precedent / suivant. Une fiche a
     une seule rubrique s'ouvre directement ici. / "Article" view: one
     section, with previous / next. A single-section page opens straight
     here. */
  function renderHelpArticle(sec, info, idx, fam) {
    const r = info.rubs[idx];
    const multi = info.rubs.length > 1;
    $("helpContent").innerHTML = r.html;
    $("helpArticleHead").hidden = !!r.whole;
    $("helpArticleTitle").textContent = r.title;
    $("helpArticleTags").innerHTML =
      (fam ? `<span class="help-tag help-tag-accent">${escapeHtml(fam.label)}</span>` : "") +
      (info.size ? `<span class="help-tag">${escapeHtml(info.size)}</span>` : "") +
      `<span>${escapeHtml(helpReadLabel(r.html))}</span>`;
    const back = $("helpBack");
    back.hidden = !multi;
    back.textContent = "← " + i18n.t("help.rub.back").replace("{t}", i18n.fromManifest(sec.title));
    back.onclick = () => showHelpSection(sec.id);

    // Precedent / suivant : entre rubriques, ou entre fiches de la famille
    // quand la fiche n'a qu'une rubrique. / Previous / next: between
    // sections, or between the family's pages when the page has one section.
    let prev = null, next = null;
    if (multi) {
      if (idx > 0) prev = { t: info.rubs[idx - 1].title, go: () => showHelpSection(sec.id, idx - 1) };
      if (idx < info.rubs.length - 1) next = { t: info.rubs[idx + 1].title, go: () => showHelpSection(sec.id, idx + 1) };
    } else if (fam) {
      const i = fam.sections.findIndex((s) => s.id === sec.id);
      if (i > 0) { const p = fam.sections[i - 1]; prev = { t: i18n.fromManifest(p.title), go: () => showHelpSection(p.id) }; }
      if (i >= 0 && i < fam.sections.length - 1) { const nx = fam.sections[i + 1]; next = { t: i18n.fromManifest(nx.title), go: () => showHelpSection(nx.id) }; }
    }
    const pager = $("helpPager");
    const card = (o, label, cls) => `<button type="button" class="${cls}"><span class="help-pager-label">${escapeHtml(label)}</span><span class="help-pager-title">${escapeHtml(o.t)}</span></button>`;
    pager.innerHTML =
      (prev ? card(prev, i18n.t("help.pager.prev"), "help-pager-prev") : "<span></span>") +
      (next ? card(next, i18n.t("help.pager.next"), "help-pager-next") : "<span></span>");
    const bp = pager.querySelector(".help-pager-prev"), bn = pager.querySelector(".help-pager-next");
    if (bp) onActivate(bp, prev.go);
    if (bn) onActivate(bn, next.go);

    helpShowView("topic");
    renderHelpCrumbs(sec, fam, multi ? r.title : null);
    renderHelpRail(sec, info, fam, idx);
  }

  /* Theme de l'aide (1.142.0). Par defaut « follow » : rien a poser, la page
     herite des variables de body, donc du theme du tableau, jour/nuit compris.
     « dedicated » : le theme choisi est pose sur #helpPage, comme le fait
     setThemeVars() pour une page ou un volet. / Help theme (1.142.0). Default
     "follow": nothing to set, the page inherits body's variables, hence the
     board's theme, day/night included. "dedicated": the chosen theme is set on
     #helpPage, as setThemeVars() does for a page or a drawer. */
  function applyHelpTheme() {
    const el = $("helpPage");
    if (!el) return;
    if (settings.helpTheme !== "dedicated") { clearThemeVars(el); return; }
    const theme = themeById(settings.helpThemeId || "piboard") || TH.piboardTheme(settings.colors);
    setThemeVars(el, theme, resolvedMode());
    el.dataset.themeId = theme.id;
    el.classList.add("pb-themed");
  }

  /* Reglage « Theme de l'aide » de la fenetre des reglages generaux. / The
     "Help theme" field of the general settings window. */
  function syncHelpThemeRow() {
    $("setHelpThemeRow").hidden = $("setHelpTheme").value !== "dedicated";
  }

  function fillHelpThemeSettings() {
    const sel = $("setHelpThemeId");
    sel.innerHTML = allThemes().map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(themeName(t))}</option>`).join("");
    sel.value = settings.helpThemeId || "piboard";
    $("setHelpTheme").value = settings.helpTheme === "dedicated" ? "dedicated" : "follow";
    $("setHelpTheme").onchange = syncHelpThemeRow;
    syncHelpThemeRow();
  }

  let helpWired = false;

  function wireHelpPage() {
    if (helpWired) return;
    helpWired = true;
    $("helpNavSearch").addEventListener("input", filterHelpIndex);
    // Le theme dedie suit le jour/nuit et les changements de theme. / The
    // dedicated theme follows day/night and theme changes.
    window.addEventListener("piboard:theme", () => {
      if (!$("helpModal").hidden) applyHelpTheme();
    });
  }

  function openHelp() {
    const sections = window.PIBOARD_HELP || [];
    if (!sections.length) return;
    wireHelpPage();
    helpActiveId = null;
    helpActiveRub = null;
    $("helpNavSearch").value = "";
    /* Version dans l'en-tete, donc visible partout dans l'aide (1.156.0).
       Aucun « v » orphelin si elle est inconnue : l'element est vide et
       masque par CSS.
       Version in the header, hence visible everywhere in the help. No
       orphan "v" when unknown: the element is empty and hidden by CSS. */
    $("helpVersion").textContent = assetVersion ? "v" + assetVersion : "";
    renderHelpTree();
    renderHelpHome();
    filterHelpIndex();
    helpShowView("home");
    renderHelpRail(null, null, null, null);
    applyHelpTheme();
    $("helpModal").hidden = false;
  }

  let changelogRaw = null; // mis en cache apres le premier chargement / cached after first load

  /* Convertisseur markdown-lite pour le changelog : titres ##, listes a
     puces (a plat, sans imbrication -- suffisant pour une lecture
     rapide), gras, code en ligne, et separateurs ---. Meme esprit que le
     rendu du bloc-notes (widgets/notes/widget.js), en plus simple.
     Markdown-lite converter for the changelog: ## headings, bullet
     lists (flat, no nesting -- enough for a quick read), bold, inline
     code, and --- separators. Same spirit as the Notes widget's
     rendering (widgets/notes/widget.js), simpler. */
  function mdLiteToHtml(md) {
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    let html = "", inList = false;
    const closeList = () => { if (inList) { html += "</ul>"; inList = false; } };
    for (const line of md.split("\n")) {
      if (/^#{1,2}\s+/.test(line)) { closeList(); html += `<h4>${inline(line.replace(/^#{1,2}\s+/, ""))}</h4>`; continue; }
      const li = line.match(/^\s*-\s+(.*)$/);
      if (li) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${inline(li[1])}</li>`; continue; }
      if (line.trim() === "") { closeList(); continue; }
      closeList();
      html += `<p>${inline(line)}</p>`;
    }
    closeList();
    return html;
  }

  /* Chaque version est bilingue, separee par une ligne "---" (voir
     WHATSNEW.md et CHANGELOG.md, meme format) : n'affiche que le bloc
     correspondant a la langue active plutot que le doublon FR+EN
     complet. Une date facultative suit la version : "## 1.87.0 -
     2026-04-12".
     Each version is bilingual, split by a "---" line (see WHATSNEW.md
     and CHANGELOG.md, same format): shows only the block matching the
     active language. An optional date follows the version. */
  function parseVersions(raw) {
    return raw.replace(/\r\n/g, "\n").split(/\n(?=## )/).map((part) => {
      const m = part.match(/^##\s+(\S+)(?:\s*[-—]\s*(\d{4}-\d{2}-\d{2}))?\s*\n([\s\S]*)$/);
      return m ? { version: m[1], date: m[2] || null, body: m[3] } : null;
    }).filter(Boolean);
  }

  /* Une date ISO devient "avril 2026" / "April 2026" : le mois situe une
     nouveaute bien mieux qu'un numero de version, et le jour exact
     n'apporte rien a qui revient apres six mois.
     An ISO date becomes "April 2026": the month places a feature far
     better than a version number, and the exact day adds nothing. */
  function monthLabel(iso, lang) {
    const d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return "";
    try {
      const s = d.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" });
      return s.charAt(0).toUpperCase() + s.slice(1);
    } catch (e) { return iso; }
  }

  function versionBlockHtml({ version, date, body }, lang) {
    const halves = body.split(/\n-{3,}\n/);
    const chosen = halves.length >= 2 ? (lang === "fr" ? halves[0] : halves[1]) : body;
    const when = date ? ` <span class="help-changelog-date">${monthLabel(date, lang)}</span>` : "";
    return `<h4 class="help-changelog-version">v${version}${when}</h4>` + mdLiteToHtml(chosen.trim());
  }

  function renderChangelog(raw, lang) {
    const versions = parseVersions(raw);
    if (!versions.length) return `<p class="help-sub">${i18n.t("help.changelogEmpty")}</p>`;
    return versions.map((v) => versionBlockHtml(v, lang)).join("");
  }

  /* Seuil de repli de l'historique. 1.87.0 est la version du MODE
     TABLEAU DE BORD : tout ce qui precede decrit une application qui
     n'avait pas encore de pages, et n'interesse plus qu'a titre
     d'archive. La page s'ouvre donc sur les nouveautes recentes, le
     reste tenant derriere un bouton.
     History fold threshold. 1.87.0 is the DASHBOARD MODE release:
     everything before it describes an app that had no pages yet. */
  const WHATSNEW_FOLD = "1.87.0";

  function cmpVersion(a, b) {
    const pa = String(a).split("."), pb = String(b).split(".");
    for (let i = 0; i < 3; i++) {
      const d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
      if (d) return d;
    }
    return 0;
  }

  /* Rend les nouveautes en deux parties : les versions recentes, puis
     l'historique replie derriere un bouton. Le bouton n'apparait que
     s'il y a effectivement quelque chose a replier.
     Renders what's new in two parts: recent versions, then the older
     history folded behind a button that only appears if there is
     something to fold. */
  function renderWhatsNew(raw, lang) {
    const versions = parseVersions(raw);
    if (!versions.length) return `<p class="help-sub">${i18n.t("help.changelogEmpty")}</p>`;
    const recent = versions.filter((v) => cmpVersion(v.version, WHATSNEW_FOLD) >= 0);
    const older = versions.filter((v) => cmpVersion(v.version, WHATSNEW_FOLD) < 0);
    let html = (recent.length ? recent : versions).map((v) => versionBlockHtml(v, lang)).join("");
    if (recent.length && older.length) {
      html += `<button type="button" class="btn help-whatsnew-more" id="whatsnewMore">${i18n.t("help.whatsnewMore")}</button>`;
      html += `<div class="help-whatsnew-old" id="whatsnewOld" hidden>`
        + older.map((v) => versionBlockHtml(v, lang)).join("") + `</div>`;
    }
    return html;
  }

  /* Aide d'un SEUL widget, ouverte par-dessus sa fenetre de
     configuration. Reutilise exactement la meme source que l'aide
     generale (window.PIBOARD_HELP, ou l'identifiant d'une fiche de tuile
     est celui du widget) : il n'y a donc qu'un seul contenu a tenir a
     jour, et une fiche ajoutee la apparait automatiquement ici.
     A SINGLE widget's help, opened on top of its settings window. Reuses
     exactly the same source as the general help (window.PIBOARD_HELP,
     where a tile page's id is the widget's id): there is therefore only
     one body of content to maintain, and a page added there shows up
     here automatically. */
  function widgetHelpSection(widgetId) {
    return (window.PIBOARD_HELP || []).find((sec) => sec.id === widgetId && sec.group === "tiles") || null;
  }

  function openWidgetHelp(widgetId) {
    const sec = widgetHelpSection(widgetId);
    if (!sec) return;
    $("widgetHelpTitle").textContent = i18n.fromManifest(sec.title);
    const screenshotHtml = sec.screenshot
      ? `<img class="help-screenshot" src="${sec.screenshot}" alt="${i18n.fromManifest(sec.title)}" loading="lazy">`
      : "";
    const content = $("widgetHelpContent");
    content.innerHTML =
      (sec.sub ? `<p class="help-sub">${i18n.fromManifest(sec.sub)}</p>` : "") +
      screenshotHtml +
      i18n.fromManifest(sec.html);
    content.scrollTop = 0;
    $("widgetHelpModal").hidden = false;
  }

  function closeWidgetHelp() {
    $("widgetHelpModal").hidden = true;
  }

  function showHelpSection(id, rub) {
    const sections = window.PIBOARD_HELP || [];
    const sec = sections.find((s) => s.id === id);
    if (!sec) return;
    helpActiveId = id;
    const info = helpRubriques(sec);
    const fam = helpFamilyOfSection(sec);
    if (fam) helpOpenFamilies.add(fam.key);
    syncHelpTree();

    // Une fiche a plusieurs rubriques s'ouvre sur la liste de ses rubriques ;
    // une fiche d'une seule rubrique (ou un index precis) ouvre l'article.
    // A multi-section page opens on its section list; a single-section page
    // (or an explicit index) opens the article.
    if (rub == null && info.rubs.length > 1) {
      helpActiveRub = null;
      renderHelpFiche(sec, info, fam);
      return;
    }
    helpActiveRub = Math.max(0, Math.min(info.rubs.length - 1, Number(rub) || 0));
    renderHelpArticle(sec, info, helpActiveRub, fam);
    const content = $("helpContent");

    // La rubrique "Demarrage rapide" de l'aide n'a pas de contenu propre :
    // elle reutilise le MEME texte que la fenetre de lancement (source
    // unique, voir quickstart-content.js) plutot que d'en maintenir une
    // copie qui divergerait a la premiere retouche.
    // The help's "Quick start" section has no content of its own: it
    // reuses the SAME text as the launch window (single source, see
    // quickstart-content.js) rather than maintaining a copy that would
    // drift on the first edit.
    if (id === "quickstart") {
      const qs = (window.PIBOARD_QUICKSTART || {})[settings.lang === "fr" ? "fr" : "en"];
      /* Version affichee des l'ouverture de l'aide, a cote du titre.
         Elle figurait deja dans « A propos » et dans les reglages
         generaux, mais les deux demandent d'aller la chercher : la
         premiere question qu'on se pose en ouvrant l'aide -- « sur quelle
         version suis-je ? » -- merite une reponse sans un clic de plus,
         notamment pour signaler un bug ou verifier qu'une mise a jour
         est bien passee.
         On reutilise `assetVersion`, deja chargee au demarrage pour
         l'URL des fichiers de widgets : aucun appel reseau de plus. Si
         elle manque (chargement echoue), la pastille est simplement
         absente -- jamais un « v » orphelin ou un « inconnu » inquietant.
         The version shown as soon as the help opens, next to the title.
         It already appeared under "About" and in the general settings,
         but both require going to look for it. Reuses `assetVersion`,
         already loaded at startup, so no extra network call; if it is
         missing the badge is simply absent. */
      const badge = assetVersion
        ? ` <span class="help-version">v${escapeHtml(assetVersion)}</span>`
        : "";
      if (qs) content.innerHTML = `<h3>${i18n.fromManifest(sec.title)}${badge}</h3>` + qs + kofiBlockHtml();
    }

    if (id === "about") {
      // Meme encart qu'au « Demarrage rapide », ajoute apres le texte de
      // la fiche. Same block as in "Quick start", appended after the
      // section's text.
      content.insertAdjacentHTML("beforeend", kofiBlockHtml());
      // Meme source que la version affichee dans les reglages generaux
      // (voir plus haut /api/version) : un seul appel reseau au demarrage
      // aurait suffi, mais la reutilisation d'un cache introduirait un
      // couplage pour un gain negligeable -- ce texte n'est lu qu'a
      // l'ouverture volontaire de cette section precise.
      // Same source as the version shown in general settings (see
      // /api/version above): a single network call at startup would have
      // been enough, but reusing a cache would add coupling for a
      // negligible gain -- this text is only read when this specific
      // section is deliberately opened.
      fetch("/api/version").then((r) => r.json()).then((d) => {
        const el = document.getElementById("helpAppVersion");
        if (el && d && d.version) el.textContent = "v" + d.version;
      }).catch(() => {});
      renderTzFixDiagnostic();
    }

    if (id === "changelog") {
      const renderNow = () => {
        // La section a pu changer pendant le chargement reseau / the
        // section may have changed during the network load.
        if (helpActiveId !== "changelog") return;
        const zone = document.createElement("div");
        zone.className = "help-changelog";
        zone.innerHTML = renderWhatsNew(changelogRaw, i18n.lang);
        content.appendChild(zone);
        /* Depliage de l'historique ancien : le bouton disparait une fois
           utilise, il n'y a rien a replier ensuite.
           Unfolding the older history: the button disappears once used,
           there is nothing to fold back. */
        const more = zone.querySelector("#whatsnewMore");
        const old = zone.querySelector("#whatsnewOld");
        if (more && old) more.addEventListener("click", () => { old.hidden = false; more.remove(); });
      };
      if (changelogRaw) {
        renderNow();
      } else {
        fetch("/api/whatsnew").then((r) => {
          if (!r.ok) throw new Error("status " + r.status);
          return r.text();
        }).then((text) => {
          changelogRaw = text;
          renderNow();
        }).catch((e) => {
          console.warn("[piboard] nouveautes indisponibles / what's new unavailable:", e);
          if (helpActiveId === "changelog") {
            const err = document.createElement("p");
            err.className = "help-sub";
            // Le detail (ex. "status 404") aide a diagnostiquer sans
            // ouvrir les outils de developpement -- un 404 signifie
            // typiquement que le serveur n'a pas ete redemarre depuis la
            // mise a jour qui a ajoute cette route.
            // The detail (e.g. "status 404") helps diagnose without
            // opening devtools -- a 404 typically means the server
            // hasn't been restarted since the update that added this
            // route.
            const detail = (e && e.message) ? ` (${e.message})` : "";
            err.textContent = i18n.t("help.changelogError") + detail;
            content.appendChild(err);
          }
        });
      }
    }
  }

  /* ---------- Diagnostic des fuseaux horaires / time zone diagnostic ----

     POURQUOI CETTE LIGNE. Une horloge fausse d'une heure ne se voit pas :
     elle a l'air parfaitement normale, et c'est ce qui la rend couteuse
     -- le Maroc est passe a GMT un dimanche, et l'ecran a menti jusqu'a
     ce que quelqu'un s'en apercoive. On affiche donc ICI, noir sur
     blanc, ce que la base de fuseaux embarquee croit, ce que la loi dit,
     et ce que PiBoard corrige de lui-meme (voir public/tzfix.js).

     Elle ne raconte volontairement RIEN quand il n'y a rien a dire : si
     la base embarquee est a jour sur tous les fuseaux surveilles, une
     seule ligne rassurante, pas un tableau.

     WHY THIS LINE. A clock that is one hour off looks perfectly normal,
     which is what makes it expensive. So we show, in plain sight, what
     the embedded zone database believes, what the law says, and what
     PiBoard corrects on its own (see public/tzfix.js). It deliberately
     says almost nothing when there is nothing to say. */
  function renderTzFixDiagnostic() {
    const host = document.getElementById("helpTzFix");
    if (!host) return;
    if (!window.PiBoardTzFix) { host.innerHTML = ""; return; }
    const rep = window.PiBoardTzFix.report();
    if (!rep.zones.length) { host.innerHTML = ""; return; }
    const title = `<h4>${escapeHtml(i18n.t("tzfix.title"))}</h4>`;
    if (!rep.correctedCount) {
      host.innerHTML = title + `<p class="help-sub">${escapeHtml(i18n.t("tzfix.upToDate"))}</p>`;
      return;
    }
    const rows = rep.zones.filter((z) => z.corrected).map((z) => {
      const label = i18n.fromManifest(z.label);
      // « Casablanca : la base embarquee dit UTC+1, la loi dit UTC —
      // PiBoard corrige. » Le nom du fuseau ET le libelle du pays :
      // l'un se retrouve dans les reglages, l'autre se comprend.
      return `<li><b>${escapeHtml(z.zone)}</b> — ${escapeHtml(label)}<br>`
        + `<span class="help-sub">${escapeHtml(i18n.t("tzfix.embedded"))} ${escapeHtml(z.embeddedText)}`
        + ` · ${escapeHtml(i18n.t("tzfix.legal"))} ${escapeHtml(z.expectedText)}`
        + ` · ${escapeHtml(z.source)}</span></li>`;
    }).join("");
    host.innerHTML = title
      + `<p class="help-sub">${escapeHtml(i18n.t("tzfix.stale"))}</p>`
      + `<ul>${rows}</ul>`
      + `<p class="help-sub">${escapeHtml(i18n.t("tzfix.selfClearing"))}</p>`;
  }

  /* ---------- Debordement du tableau / board overflow ----------

     Une tuile ajoutee alors que la zone visible est pleine est placee par
     Gridstack SOUS la derniere ligne visible (voir findPlacement, cas de
     repli autoPosition). Avec overflow:hidden elle devenait invisible ET
     insaisissable. On rend cette zone atteignable, sans jamais rien
     changer sur un ecran ou tout tient.

     A tile added while the visible area is full is placed by Gridstack
     BELOW the last visible row (see findPlacement, autoPosition fallback).
     With overflow:hidden it became invisible AND ungrabbable. We make that
     area reachable, without ever changing anything on a screen where
     everything fits. */

  let boardOverflowing = false;

  /* Le plateau VISIBLE, pas forcement le premier du document. En mode
     tableau de bord, la page affichee est un autre element .board :
     mesurer et faire defiler le plateau principal, masque, revenait a
     laisser la page courante deborder sans jamais pouvoir atteindre son
     bas.
     The VISIBLE board, not necessarily the document's first. In
     dashboard mode the displayed page is another .board element:
     measuring and scrolling the hidden main board meant letting the
     current page overflow with no way to ever reach its bottom. */
  function boardEl() {
    if (dashboardMode()) {
      const p = pageAt(activePageIndex);
      if (p && p.el) return p.el;
    }
    return document.getElementById("board") || document.querySelector(".board");
  }

  /* Mesure REELLE du DOM plutot qu'un calcul en lignes
     (grid.getRow() > gridRows). Le calcul ignorerait le padding de
     .board, la marge des tuiles et l'arrondi Math.floor d'updateCellHeight,
     et se tromperait donc d'un ou deux pixels dans les deux sens.
     ACTUAL DOM measurement rather than a row count
     (grid.getRow() > gridRows). The row count would ignore .board's
     padding, the tiles' margin and updateCellHeight's Math.floor
     rounding, and would therefore be off by a pixel or two either way. */
  function updateOverflow() {
    const board = boardEl();
    if (!board) return;
    // La tolerance de 1px absorbe les arrondis sous-pixel : sans elle,
    // certains facteurs de zoom faisaient apparaitre et disparaitre
    // l'ascenseur en boucle.
    // The 1px tolerance absorbs sub-pixel rounding: without it, some zoom
    // factors made the scrollbar flicker in and out.
    const over = board.scrollHeight > board.clientHeight + 1;
    /* L'etat est compare a CELUI DE L'ELEMENT, plus a un drapeau unique.
       Avec plusieurs plateaux (une page par ecran du mode tableau de
       bord), un drapeau partage faisait croire que le travail etait deja
       fait des qu'une autre page avait le meme etat : la page affichee
       restait alors sans defilement, son bas inatteignable.
       The state is compared to THE ELEMENT'S, no longer to a single
       flag. With several boards (one page per dashboard screen), a
       shared flag made it look like the work was already done as soon as
       another page had the same state: the displayed page then stayed
       without scrolling, its bottom unreachable. */
    if (over === board.classList.contains("has-overflow")) return;
    boardOverflowing = over;
    board.classList.toggle("has-overflow", over);
    // Si le debordement disparait (tuile supprimee, gridRows augmente),
    // on serait reste bloque sur un scrollTop devenu impossible a annuler
    // puisque le defilement vient d'etre referme.
    // If the overflow goes away (tile removed, gridRows raised), we would
    // stay stuck at a scrollTop that can no longer be undone, scrolling
    // having just been closed off.
    if (!over) board.scrollTop = 0;
  }

  /* Fait defiler jusqu'a une tuile posee hors champ. Sans cela, la
     personne n'a aucun indice de l'endroit ou sa tuile a atterri -- c'est
     precisement le symptome d'origine.
     Scrolls to a tile placed off-screen. Without this, the person has no
     clue where their tile landed -- which is precisely the original
     symptom. */
  function scrollTileIntoView(el) {
    const board = boardEl();
    if (!board || !el || !boardOverflowing) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < board.scrollTop) {
      board.scrollTo({ top: Math.max(0, top - 10), behavior: "smooth" });
    } else if (bottom > board.scrollTop + board.clientHeight) {
      board.scrollTo({ top: bottom - board.clientHeight + 10, behavior: "smooth" });
    }
  }

  /* Defilement tactile a DEUX doigts. Deux plutot que trois : c'est le
     geste standard des pavés tactiles, et trois doigts est deja capte par
     le systeme sur beaucoup d'environnements. Un doigt reste
     integralement disponible aux widgets.
     TWO-finger touch scrolling. Two rather than three: it is the standard
     trackpad gesture, and three fingers is already captured by the system
     on many environments. One finger stays entirely available to the
     widgets. */
  function initBoardScroll() {
    const board = boardEl();
    if (!board) return;

    let lastY = null;

    function avgY(touches) {
      let sum = 0;
      for (let i = 0; i < touches.length; i++) sum += touches[i].clientY;
      return sum / touches.length;
    }

    board.addEventListener("touchstart", (e) => {
      lastY = e.touches.length >= 2 ? avgY(e.touches) : null;
    }, { passive: true, capture: true });

    // passive:false est OBLIGATOIRE : un ecouteur passif voit son
    // preventDefault() ignore, et le navigateur ferait defiler lui-meme.
    // Capture pour passer AVANT les gestionnaires des widgets, qui
    // pourraient sinon consommer le geste.
    // passive:false is MANDATORY: a passive listener has its
    // preventDefault() ignored, and the browser would scroll by itself.
    // Capture so we run BEFORE the widgets' handlers, which could
    // otherwise swallow the gesture.
    board.addEventListener("touchmove", (e) => {
      if (!boardOverflowing || e.touches.length < 2 || lastY == null) return;
      const y = avgY(e.touches);
      e.preventDefault();
      board.scrollTop -= (y - lastY);
      lastY = y;
    }, { passive: false, capture: true });

    board.addEventListener("touchend", (e) => {
      lastY = e.touches.length >= 2 ? avgY(e.touches) : null;
    }, { passive: true, capture: true });

    // La molette n'a besoin d'aucun code : overflow-y:auto suffit, et le
    // comportement natif (l'enfant defilant consomme d'abord, le tableau
    // ensuite) est exactement celui attendu. La tuile Trafic conserve
    // ainsi son zoom a la molette, Leaflet appelant preventDefault().
    // The wheel needs no code at all: overflow-y:auto is enough, and the
    // native behaviour (the scrolling child consumes first, then the
    // board) is exactly the one expected. The Traffic tile thus keeps its
    // wheel zoom, Leaflet calling preventDefault().
  }

  /* ---------- Guide de demarrage rapide / quick start guide ---------- */

  /* Adresse de dons, en un seul endroit cote interface. Elle existe
     aussi dans package.json, la fiche AppStream, FUNDING.yml et le
     README : quatre lecteurs qui ne se parlent pas. Ici, une constante
     evite au moins de la repeter entre le guide et l'aide.
     Donation address, in a single place on the interface side. It also
     exists in package.json, the AppStream metadata, FUNDING.yml and the
     README: four readers that do not talk to each other. Here a
     constant at least avoids repeating it between the guide and the
     help. */
  const KOFI_URL = "https://ko-fi.com/jihemezes";

  function openKofi() {
    window.open(KOFI_URL, "_blank", "noopener");
  }

  /* Encart de don, ajoute en bas du « Démarrage rapide » et de « À
     propos » de l'aide. Un BOUTON et non un lien : un lien au fil du
     texte se confond avec les autres, alors que l'intention est ici de
     proposer quelque chose -- et un bouton se vise au doigt sur un
     ecran tactile, ce qu'un lien de dix pixels de haut ne permet pas.
     Le texte reste leger : personne ne doit se sentir redevable d'un
     logiciel gratuit.
     Donation block, appended at the bottom of the help's "Quick start"
     and "About". A BUTTON rather than a link: a link in running text
     blends in with the others, whereas the intent here is to offer
     something -- and a button can be aimed at with a finger on a
     touchscreen, which a ten-pixel-tall link cannot. The wording stays
     light: nobody should feel indebted over free software. */
  function kofiBlockHtml() {
    return `
      <div class="kofi-block">
        <p>${i18n.t("kofi.blurb")}</p>
        <button type="button" class="btn kofi-btn" data-kofi>${i18n.t("kofi.button")}</button>
      </div>`;
  }

  /* Ouvre le guide. `auto` distingue l'ouverture automatique au lancement
     de l'ouverture manuelle depuis l'aide : dans le second cas la case
     "afficher a chaque lancement" reflete toujours le reglage, mais la
     personne consulte volontairement -- il n'y a rien a enregistrer tant
     qu'elle ne touche pas a la case.
     Opens the guide. `auto` tells apart the automatic open at launch from
     a manual open via the help: in the latter case the "show at every
     launch" checkbox still reflects the setting, but the person is
     looking it up on purpose -- there is nothing to save unless they
     actually touch the checkbox. */
  function openQuickStart() {
    const content = (window.PIBOARD_QUICKSTART || {})[settings.lang === "fr" ? "fr" : "en"];
    if (!content) return;
    $("quickStartBody").innerHTML = content;
    $("quickStartAgain").checked = settings.quickStartOnLaunch !== false;
    // Le bouton annonce la langue vers laquelle il bascule, pas la
    // langue courante : « Français » quand on est en anglais. C'est la
    // convention qui se comprend sans avoir a lire l'interface, y
    // compris quand on ne comprend justement pas la langue affichee.
    // The button announces the language it switches TO, not the current
    // one: "Français" while in English. That is the convention one grasps
    // without reading the interface -- including when one does not
    // understand the displayed language in the first place.
    $("quickStartLang").textContent = settings.lang === "fr" ? "English" : "Français";
    renderQuickStartVersion();
    $("quickStartModal").hidden = false;
  }

  /* Version a cote du titre du guide de lancement, comme dans la
     rubrique « Demarrage rapide » de l'aide -- qui sert le MEME texte
     (source unique, voir quickstart-content.js). Les deux fenetres
     doivent donc se ressembler jusqu'au bout : la version visible dans
     l'une et absente de l'autre serait une incoherence d'autant plus
     genante que c'est la premiere fenetre que voit un nouvel
     utilisateur.
     `assetVersion` est deja chargee et ATTENDUE au demarrage, bien avant
     l'ouverture du guide (voir boot()) : aucun appel reseau ici, et
     aucune course. Si elle manquait malgre tout, la pastille reste vide
     plutot que d'afficher un « v » orphelin.
     The version next to the launch guide's title, as in the help's
     "Quick start" section -- which serves the SAME text, so the two
     windows must match to the end. `assetVersion` is already loaded and
     AWAITED at boot, well before the guide opens: no network call and no
     race. Should it be missing, the badge stays empty. */
  function renderQuickStartVersion() {
    const el = $("quickStartVersion");
    if (!el) return;
    el.textContent = assetVersion ? "v" + assetVersion : "";
  }

  /* Bascule la langue de toute l'application depuis le guide, et la
     conserve. On reaffiche le guide dans la foulee : son contenu est du
     HTML deja traduit (quickstart-content.js), il ne suit pas le
     mecanisme data-i18n.
     Switches the whole application's language from the guide, and keeps
     it. The guide is re-rendered right after: its content is
     already-translated HTML (quickstart-content.js), it does not follow
     the data-i18n mechanism. */
  function toggleQuickStartLang() {
    const next = settings.lang === "fr" ? "en" : "fr";
    settings.lang = next;
    i18n.setLang(next);
    const again = $("quickStartAgain").checked;
    openQuickStart();
    $("quickStartAgain").checked = again;
    apiPut("/api/settings", { lang: next })
      .catch((e) => console.warn("[piboard] langue non enregistree:", e));
  }

  function closeQuickStart() {
    $("quickStartModal").hidden = true;
    // N'enregistre QUE si la case a change : un guide simplement consulte
    // depuis l'aide ne doit pas reecrire les reglages, et une ecriture
    // inutile declencherait un evenement SSE "settings" vers les autres
    // ecrans pour rien.
    // Saves ONLY if the checkbox changed: a guide merely consulted from
    // the help must not rewrite the settings, and a needless write would
    // fire a "settings" SSE event to the other screens for nothing.
    const wanted = $("quickStartAgain").checked;
    if (wanted === (settings.quickStartOnLaunch !== false)) return;
    settings.quickStartOnLaunch = wanted;
    apiPut("/api/settings", { quickStartOnLaunch: wanted })
      .catch((e) => console.warn("[piboard] preference demarrage rapide non enregistree:", e));
  }

  function applySettings() {
    i18n.setLang(settings.lang);
    // Mode tactile : cibles agrandies via CSS (voir body.touch dans style.css)
    // Touch mode: enlarged targets via CSS (see body.touch in style.css)
    document.body.classList.toggle("touch", !!settings.touchMode);
    // Le bandeau du mode tableau de bord a besoin de savoir s'il est en
    // tactile pour afficher sa languette : la classe "touch" existante
    // sert de source unique, dupliquee sous le nom attendu par le CSS du
    // bandeau. The dashboard bar needs to know whether it is in touch
    // mode to show its tab: the existing "touch" class is the single
    // source, mirrored under the name the bar's CSS expects.
    document.body.classList.toggle("touch-mode", !!settings.touchMode);
    applyTouchScroll();
    applyDepthSettings();
    applyDisplayMode();
    vkb.setLang(settings.lang);
    vkb.setEnabled(!!settings.keyboardEnabled);
    applyTheme();
    updateCellHeight();
    // Les tuiles peuvent dependre de la langue / tiles may depend on language
    for (const [, rec] of tiles) {
      applyTitleBar(rec);
      if (rec.instance && rec.instance.onLangChanged) rec.instance.onLangChanged(settings.lang);
    }
  }

  function updateCellHeight() {
    const gap = 10;
    const rows = settings.gridRows || 8;
    const cell = Math.floor((window.innerHeight - gap) / rows);
    /* Toutes les grilles, pages comprises. Les grilles de pages
       n'etaient pas dans cette liste : elles gardaient la hauteur de
       cellule par defaut de Gridstack, sans rapport avec l'ecran, et
       leurs tuiles debordaient donc par le bas.
       Every grid, pages included. The page grids were not in this list:
       they kept Gridstack's default cell height, unrelated to the
       screen, so their tiles overflowed off the bottom. */
    for (const g of allGrids()) g.cellHeight(cell);
    // APRES le recalcul, jamais avant : on mesurerait sinon la hauteur
    // d'avant redimensionnement. La dependance ne va que dans ce sens --
    // la hauteur de cellule derive de window.innerHeight, jamais de la
    // hauteur du contenu -- il n'y a donc aucune boucle de retour.
    // AFTER the recompute, never before: we would otherwise measure the
    // pre-resize height. The dependency only goes this way -- cell height
    // derives from window.innerHeight, never from content height -- so
    // there is no feedback loop.
    updateOverflow();
  }

  /* ---------- Curseur en kiosque / kiosk cursor ---------- */

  let cursorTimer = null;
  function armCursorHide() {
    document.body.classList.remove("hide-cursor");
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => document.body.classList.add("hide-cursor"), 8000);
  }

  /* ---------- SSE ---------- */

  function initSse() {
    const es = new EventSource("/api/events");
    es.addEventListener("layout", async (ev) => {
      const data = JSON.parse(ev.data || "{}");
      if (data.source === CLIENT_ID || editing) return;
      renderLayout(await apiGet("/api/layout"));
    });
    es.addEventListener("settings", async (ev) => {
      const data = JSON.parse(ev.data || "{}");
      if (data.source === CLIENT_ID) return;
      settings = await apiGet("/api/settings");
      applySettings();
    });

    /* Rediffusion des evenements serveur vers les widgets, sous forme
       d'evenements DOM "piboard:<nom>". Un widget qui a besoin d'etre
       pousse (Home Assistant : une porte qui s'ouvre) ecoute donc sur
       `window` au lieu d'ouvrir SON PROPRE EventSource -- ce qui
       multiplierait les connexions SSE par le nombre de tuiles, pour le
       meme flux.
       Server events are re-broadcast to widgets as DOM events named
       "piboard:<name>". A widget that needs to be pushed to (Home
       Assistant: a door opening) therefore listens on `window` instead of
       opening ITS OWN EventSource -- which would multiply SSE connections
       by the number of tiles, for one and the same stream. */
    /* Mise a jour serveur : nouvelle version trouvee par la verification
       periodique, ou installation lancee depuis un autre appareil. En
       phase "restarting", CET affichage attend le retour du serveur et se
       recharge sur le nouveau code, meme s'il n'a rien demande.
       Server update: new version found by the periodic check, or install
       started from another device. In the "restarting" phase, THIS
       display waits for the server to come back and reloads on the new
       code, even though it asked for nothing. */
    es.addEventListener("update", async (ev) => {
      let data = {};
      try { data = JSON.parse(ev.data || "{}"); } catch (e) { /* charge utile vide / empty payload */ }
      if (data.phase === "restarting" && updateMode !== "wait" && updateMode !== "progress") {
        if (!updateStatus.job) updateStatus.job = {};
        updateStatus.job.phase = "restarting";
        updateStatus.job.version = data.latestVersion || null;
        renderUpdateState();
        waitForServerRestart(true);
        return;
      }
      if (updateMode === null || updateMode === "error") refreshUpdateStatus();
    });

    for (const name of ["ha-states"]) {
      es.addEventListener(name, (ev) => {
        let data = {};
        try { data = JSON.parse(ev.data || "{}"); } catch (e) { /* charge utile vide / empty payload */ }
        window.dispatchEvent(new CustomEvent("piboard:" + name, { detail: data }));
      });
    }
  }

  /* ---------- Demarrage / boot ---------- */

  async function boot() {
    settings = await apiGet("/api/settings");
    /* Au demarrage, on rallume sans condition : si PiBoard a ete relance
       (ou le Pi redemarre) alors que l'ecran etait coupe par une plage,
       personne ne verrait plus rien -- et le reveil au toucher suppose
       precisement de voir quelque chose pour savoir qu'il y a lieu de
       toucher. La commande est sans effet si l'ecran est deja allume.
       At startup we turn the display on unconditionally: if PiBoard was
       restarted while the display was off, nothing would be visible --
       and waking by touch assumes seeing something in the first place.
       The command is a no-op if the display is already on. */
    setDisplayPower(true);

    await refreshAppIntegration();
    await refreshMediaTools();
    refreshUpdateStatus();
    i18n.setLang(settings.lang);
    vkb.attach();
    vkb.setLang(settings.lang);
    vkb.setEnabled(!!settings.keyboardEnabled);

    // Version affichee dans les reglages generaux : recuperee du serveur
    // (source unique de verite, voir /api/version), plutot que codee en
    // dur ici -- evite un texte de version obsolete apres une mise a
    // jour. Echec silencieux : le texte de repli statique du HTML reste
    // affiche si l'appel echoue.
    // Version shown in general settings: fetched from the server (single
    // source of truth, see /api/version), rather than hardcoded here --
    // avoids a stale version string after an update. Fails silently: the
    // HTML's static fallback text stays shown if the call fails.
    fetch("/api/version").then((r) => r.json()).then((d) => {
      if (!d) return;
      if (d.version) $("appVersion").textContent = "v" + d.version;
      // Memorise pour le pre-remplissage d'un ticket (voir openContribute).
      contributeInfo.version = d.version || "";
      contributeInfo.platform = d.platformName || "";
      contributeInfo.desktop = !!d.desktop;
    }).catch(() => {});

    grid = GridStack.init({
      column: COLS,
      margin: 5,
      float: true,
      staticGrid: true,
      // En mode edition, toute la surface de la tuile sert de prise
      // In edit mode, the whole tile surface is the drag handle
      resizable: { handles: "e,se,s,sw,w" },
      // Tactile (iPad, ecran tactile) : poignees toujours affichees
      // Touch (iPad, touchscreen): handles always shown
      alwaysShowResizeHandle: "mobile"
    }, "#grid");

    // Un GridStack independant par tiroir, construit depuis DRAWER_DEFS
    // plutot que triple a la main -- les trois se comportent a
    // l'identique (memes options), seul l'element DOM cible differe.
    // An independent GridStack per drawer, built from DRAWER_DEFS
    // rather than hand-tripled -- all three behave identically (same
    // options), only the target DOM element differs.
    for (const def of DRAWER_DEFS) {
      const dGrid = GridStack.init({
        column: COLS,
        margin: 5,
        float: true,
        staticGrid: true,
        resizable: { handles: "e,se,s,sw,w" },
        alwaysShowResizeHandle: "mobile"
      }, "#" + def.gridId);
      drawers.set(def.side, { def, grid: dGrid, el: $(def.elId), sizePct: def.defaultSizePct });
    }

    // AVANT tout chargement de widget : la version doit etre connue au
    // moment ou les URL sont construites, sinon le premier chargement de
    // la session passerait encore sans parametre.
    // BEFORE loading any widget: the version must be known when the URLs
    // are built, otherwise the session's first load would still go
    // through without the parameter.
    await loadAssetVersion();

    updateCellHeight();
    initBoardScroll();
    window.addEventListener("resize", updateCellHeight);
    grid.on("change", () => { updateOverflow(); if (editing) scheduleSave(); });
    drawers.forEach((d) => d.grid.on("change", () => { if (editing) scheduleSave(); }));

    /* En mode edition : un clic simple sur une tuile ouvre ses parametres.
       Un drag/resize qui vient de se terminer ne compte pas comme un clic.
       While editing: a plain click on a tile opens its settings.
       A drag/resize that just ended does not count as a click. */
    for (const g of allGrids()) wireEditClick(g, g.el);

    /* Tiroirs (gauche, haut, droite) : languette d'ouverture + poignee de
       redimensionnement pour chacun, construites generiquement depuis
       DRAWER_DEFS. La taille de chaque tiroir est persistee dans le
       layout ; son etat ouvert/ferme ne l'est pas (au demarrage kiosque,
       le tableau doit occuper tout l'ecran). Ouvrir un tiroir, ou
       commencer a le redimensionner, le fait passer au premier plan --
       utile des lors que plusieurs tiroirs, chacun pouvant recouvrir
       quasi tout l'ecran, peuvent se superposer.
       Drawers (left, top, right): pull tab + resize handle for each,
       built generically from DRAWER_DEFS. Each drawer's size is
       persisted in the layout; its open/closed state is not (on kiosk
       boot, the board must have the whole screen). Opening a drawer, or
       starting to resize it, brings it to the front -- useful since
       several drawers, each able to cover almost the whole screen, can
       overlap. */
    for (const def of DRAWER_DEFS) {
      const d = drawers.get(def.side);
      const tabEl = $(def.tabId);
      tabEl.addEventListener("click", () => {
        const opening = !d.el.classList.contains("open");
        if (opening) closeOtherDrawers(def.side); // un seul tiroir ouvert a la fois / only one drawer open at a time
        d.el.classList.toggle("open");
        if (opening) bringDrawerToFront(def.side);
      });

      const resizeHandle = $(def.resizeId);
      let resizing = false;
      const onResizeMove = (e) => {
        if (!resizing) return;
        const pos = e.touches ? e.touches[0] : e;
        const pct = def.axis === "x"
          ? (def.side === "right"
            ? ((window.innerWidth - pos.clientX) / window.innerWidth) * 100
            : (pos.clientX / window.innerWidth) * 100)
          : ((pos.clientY) / window.innerHeight) * 100;
        applyDrawerSize(def.side, pct);
      };
      const onResizeEnd = () => {
        if (!resizing) return;
        resizing = false;
        d.el.classList.remove("resizing");
        document.removeEventListener("pointermove", onResizeMove);
        document.removeEventListener("pointerup", onResizeEnd);
        scheduleSave();
      };
      resizeHandle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        resizing = true;
        d.el.classList.add("resizing");
        bringDrawerToFront(def.side);
        document.addEventListener("pointermove", onResizeMove);
        document.addEventListener("pointerup", onResizeEnd);
      });

      /* Champ numerique des reglages generaux (section "Tiroirs de
         tuiles") : une alternative decouverte plus facilement que la
         fine poignee de redimensionnement, et la seule voie pour
         atteindre exactement 100% (au-dela de 96%, la poignee sortirait
         de l'ecran et ne serait plus saisissable a la souris). Applique
         immediatement (pas besoin du bouton "Enregistrer" de la
         fenetre) et persiste comme un redimensionnement a la souris,
         via le layout -- ce n'est pas un reglage general a proprement
         parler, seulement sa commande la plus pratique.
         Number field in general settings ("Tile drawers" section): an
         alternative that's easier to discover than the thin resize
         handle, and the only way to reach exactly 100% (past 96%, the
         handle would land off-screen and no longer be reachable with a
         mouse). Applies immediately (no need for the window's "Save"
         button) and persists like a mouse resize, through the layout --
         not really a general setting, just its most convenient
         control. */
      const pctFieldId = "setDrawer" + def.side[0].toUpperCase() + def.side.slice(1) + "Pct";
      $(pctFieldId).addEventListener("change", (e) => {
        applyDrawerSize(def.side, Number(e.target.value) || d.sizePct, DRAWER_SETTINGS_MAX_PCT);
        e.target.value = d.sizePct; // reflete la valeur reellement appliquee (bornee) / reflects the actually applied (clamped) value
        scheduleSave();
      });
    }

    applyTheme();
    // Appliquer le mode tactile des le demarrage. Sans cela, la classe
    // body.touch n'etait posee que lors de l'ENREGISTREMENT des reglages
    // (saveSettings -> applySettings), jamais au chargement : apres un
    // redemarrage, la case "Mode tactile" restait cochee mais son effet
    // n'etait pas applique tant qu'on ne re-enregistrait pas les reglages.
    // Apply touch mode from startup. Without this, the body.touch class
    // was only set when SAVING settings (saveSettings -> applySettings),
    // never on load: after a restart, the "Touch mode" checkbox stayed
    // checked but its effect wasn't applied until settings were re-saved.
    document.body.classList.toggle("touch", !!settings.touchMode);
    // Le bandeau du mode tableau de bord a besoin de savoir s'il est en
    // tactile pour afficher sa languette : la classe "touch" existante
    // sert de source unique, dupliquee sous le nom attendu par le CSS du
    // bandeau. The dashboard bar needs to know whether it is in touch
    // mode to show its tab: the existing "touch" class is the single
    // source, mirrored under the name the bar's CSS expects.
    document.body.classList.toggle("touch-mode", !!settings.touchMode);
    applyTouchScroll();
    applyDepthSettings();
    applyDisplayMode();

    catalog = await apiGet("/api/widgets");
    const bootLayout = await apiGet("/api/layout");
    const bootIds = usedWidgetIds(bootLayout);
    await Promise.all(catalog.filter((m) => bootIds.has(m.id)).map(loadWidgetAssets));

    await renderLayout(bootLayout);
    const pbLayoutMs = Math.round(performance.now());

    /* Les autres tuiles se chargent maintenant, sans retarder l'affichage.
       Other tiles load now, without delaying the display. */
    window.PiBoard.widgetsReady = Promise.all(catalog.map(loadWidgetAssets)).then(() => {
      const timing = {
        layoutMs: pbLayoutMs,
        allWidgetsMs: Math.round(performance.now()),
        widgetsAtBoot: catalog.filter((m) => bootIds.has(m.id)).length,
        widgetsTotal: catalog.length
      };
      try {
        const fp = performance.getEntriesByType && performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint");
        if (fp) timing.firstPaintMs = Math.round(fp.startTime);
      } catch (e) { /* noop */ }
      window.PiBoard.startupTiming = timing;
      fetch("/api/startup-timing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(timing) }).catch(() => {});
    });

    initSse();

    /* ---------- Bandeau du mode tableau de bord / dashboard bar ----------
       Le bandeau sort au survol de la bande de quelques pixels au bas de
       l'ecran, et rentre des que la souris quitte l'ensemble. En mode
       tactile, la languette permanente prend le relais du survol, qui
       n'existe pas au doigt.
       The bar comes out when the few-pixel strip at the bottom of the
       screen is hovered, and goes back in as soon as the mouse leaves the
       whole thing. In touch mode, the permanent tab takes over from
       hovering, which does not exist with a finger. */
    let dashHideTimer = null;
    function showDashBar(show) {
      clearTimeout(dashHideTimer);
      document.body.classList.toggle("dash-open", !!show);
    }
    function scheduleDashHide() {
      clearTimeout(dashHideTimer);
      // Petit delai : sans lui, le bandeau disparaitrait pendant le
      // trajet de la souris entre la bande de declenchement et un
      // bouton, ce qui le rendrait inutilisable.
      // Short delay: without it the bar would vanish while the mouse
      // travels from the trigger strip to a button, making it unusable.
      dashHideTimer = setTimeout(() => document.body.classList.remove("dash-open"), 320);
    }
    /* ---------- Barre de fenetre de l'affichage immersif ----------
       Meme mecanique que le bandeau du bas, en miroir : bande de
       declenchement de quelques pixels tout en haut, et un delai avant
       la fermeture pour que la souris puisse atteindre les boutons.
       La touche F9 fait la meme chose sans souris -- indispensable sur
       un ecran mural pilote au clavier sans fil, ou l'angle superieur
       est parfois hors de portee.
       Immersive display's window bar. Same mechanics as the bottom bar,
       mirrored: a few-pixel trigger strip at the very top, and a delay
       before closing so the mouse can reach the buttons. The F9 key does
       the same without a mouse -- indispensable on a wall screen driven
       by a wireless keyboard, where the top corner is sometimes out of
       reach. */
    let winHideTimer = null;
    function showWinBar(show) {
      clearTimeout(winHideTimer);
      document.body.classList.toggle("win-open", !!show);
    }
    function scheduleWinHide() {
      clearTimeout(winHideTimer);
      winHideTimer = setTimeout(() => document.body.classList.remove("win-open"), 320);
    }
    initTouchDragScroll();

    /* Bouton de test de l'extinction : la commande qui fonctionne depend
       de la pile graphique installee, et l'utilisateur ne peut pas
       l'essayer autrement qu'en attendant une plage horaire nocturne.
       L'ecran s'eteint cinq secondes, se rallume seul, et la METHODE qui
       a marche est affichee -- ou la liste de celles qui ont echoue.
       Test button for display power off: which command works depends on
       the installed graphics stack, and the user cannot otherwise try it
       without waiting for a night-time slot. The screen goes off for
       five seconds, comes back on its own, and the METHOD that worked is
       shown -- or the list of those that failed. */
    onActivate($("btnTestDisplayOff"), async () => {
      const out = $("ssDisplayTestResult");
      out.hidden = false;
      out.textContent = i18n.t("ss.displayTest.running");
      const off = await setDisplayPower(false);
      setTimeout(async () => {
        await setDisplayPower(true);
        out.textContent = off.ok
          ? tf("ss.displayTest.ok", { m: off.method })
          : tf("ss.displayTest.failed", { m: (off.tried || []).join(", ") || "\u2014" });
      }, 5000);
    });

    $("winHotzone").addEventListener("mouseenter", () => showWinBar(true));
    $("winBar").addEventListener("mouseenter", () => showWinBar(true));
    $("winBar").addEventListener("mouseleave", scheduleWinHide);
    $("winHotzone").addEventListener("mouseleave", scheduleWinHide);
    onActivate($("winMinimize"), async () => {
      showWinBar(false);
      try { await fetch("/api/system/minimize", { method: "POST" }); } catch (e) { /* sans effet visible / no visible effect */ }
    });
    onActivate($("winWindowed"), () => {
      showWinBar(false);
      leaveImmersive();
    });
    onActivate($("winQuit"), async () => {
      showWinBar(false);
      try { await fetch("/api/system/exit-to-desktop", { method: "POST" }); } catch (e) { /* la fenetre se ferme / the window closes */ }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "F9") return;
      if (!document.body.classList.contains("immersive")) return;
      e.preventDefault();
      showWinBar(!document.body.classList.contains("win-open"));
    });

    $("dashHotzone").addEventListener("mouseenter", () => showDashBar(true));
    $("dashBar").addEventListener("mouseenter", () => showDashBar(true));
    $("dashBar").addEventListener("mouseleave", scheduleDashHide);
    $("dashHotzone").addEventListener("mouseleave", scheduleDashHide);
    onActivate($("dashTab"), () => showDashBar(true));
    onActivate($("dashPrev"), () => goToPage(activePageIndex - 1, { backwards: true }));
    onActivate($("dashNext"), () => goToPage(activePageIndex + 1));
    onActivate($("dashAdd"), openCatalog);
    onActivate($("dashEdit"), () => toggleEdit());
    onActivate($("dashSettings"), openSettings);
    onActivate($("dashHelp"), openHelp);
    onActivate($("dashScreensaverNow"), () => launchScreensaverNow());
    onActivate($("dashExit"), () => openExitMenu());

    /* Glissement du doigt pour changer de page. Le seuil evite qu'un
       simple appui un peu traine sur une tuile ne fasse defiler la page,
       et l'axe dominant evite qu'un defilement vertical dans une tuile ne
       soit pris pour un changement de page.
       Finger swipe to change page. The threshold prevents a slightly
       dragged tap on a tile from scrolling the page, and the dominant
       axis prevents vertical scrolling inside a tile from being taken
       for a page change. */
    let touchStart = null;
    document.addEventListener("touchstart", (e) => {
      if (!dashboardMode() || editing || e.touches.length !== 1) { touchStart = null; return; }
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    document.addEventListener("touchend", (e) => {
      if (!touchStart || !dashboardMode() || editing) return;
      const end = e.changedTouches && e.changedTouches[0];
      const start = touchStart;
      touchStart = null;
      if (!end) return;
      const dx = end.clientX - start.x;
      const dy = end.clientY - start.y;
      if (Date.now() - start.t > 900) return;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      goToPage(activePageIndex + (dx < 0 ? 1 : -1), { backwards: dx > 0 });
    }, { passive: true });

    /* GESTES DE SOURIS ET DE TRACKPAD (1.150.0).
       Defilement lateral -- trackpad a deux doigts, Magic Mouse, molette
       inclinable, ou Maj + molette -- et boutons lateraux de la souris
       (Precedent / Suivant) : ils changent de page.

       UN GESTE = UNE PAGE. Un trackpad Mac continue d'emettre des
       evenements `wheel` plusieurs centaines de millisecondes apres que
       les doigts ont quitte la surface (l'inertie) : sans verrou, un seul
       geste ferait defiler cinq pages. Le deplacement s'accumule jusqu'a
       un seuil, la page change, puis plus rien ne compte tant que le flux
       n'a pas cesse pendant 250 ms.

       Un contenu qui defile lui-meme lateralement (un tableau large dans
       une tuile) garde le geste tant qu'il a de la place pour bouger.
       Les boutons lateraux sont aussi pris, pour que « Precedent » ne
       fasse pas reculer l'historique du navigateur.
       Mouse/trackpad gestures. One gesture = one page: the accumulated
       delta must pass a threshold, then input is ignored until the stream
       has been quiet for 250 ms (trackpad inertia). */
    const gesturesOn = () => dashboardMode() && !editing && settings && settings.pageGestures !== false
      && !document.querySelector(".modal:not([hidden])");
    const gestureSign = () => (settings && settings.pageGestureDir === "inverted" ? -1 : 1);
    function canScrollSideways(node, dir) {
      for (let el = node; el && el !== document.body; el = el.parentElement) {
        if (!(el instanceof Element)) continue;
        const ox = getComputedStyle(el).overflowX;
        if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 1) {
          if (dir > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
          if (dir < 0 && el.scrollLeft > 0) return true;
        }
      }
      return false;
    }
    let wheelAcc = 0, wheelLocked = false, wheelTimer = null;
    document.addEventListener("wheel", (e) => {
      if (!gesturesOn()) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      let dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (Math.abs(dx) < Math.abs(dy)) {
        // Maj + molette verticale d'une souris classique = lateral.
        if (e.shiftKey && Math.abs(dy) > 0) dx = dy; else return;
      }
      if (!dx) return;
      if (canScrollSideways(e.target, dx)) return;
      // Le defilement lateral ne doit pas non plus faire reculer
      // l'historique du navigateur (geste a deux doigts sur Mac).
      e.preventDefault();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { wheelLocked = false; wheelAcc = 0; }, 250);
      if (wheelLocked) return;
      if (wheelAcc && Math.sign(wheelAcc) !== Math.sign(dx)) wheelAcc = 0;
      wheelAcc += dx;
      if (Math.abs(wheelAcc) < 60) return;
      const dir = Math.sign(wheelAcc) * gestureSign();
      wheelLocked = true;
      wheelAcc = 0;
      goToPage(activePageIndex + dir, { backwards: dir < 0 });
    }, { passive: false });

    // Boutons lateraux : 3 = Precedent, 4 = Suivant.
    const sideButton = (e) => {
      if (e.button !== 3 && e.button !== 4) return;
      if (!gesturesOn()) return;
      e.preventDefault();
      if (e.type === "mouseup") goToPage(activePageIndex + (e.button === 4 ? 1 : -1), { backwards: e.button === 3 });
    };
    document.addEventListener("mousedown", sideButton);
    document.addEventListener("mouseup", sideButton);
    document.addEventListener("auxclick", (e) => { if ((e.button === 3 || e.button === 4) && gesturesOn()) e.preventDefault(); });

    /* Fleches du clavier : indispensable pour une telecommande de
       presentation ou un clavier sans fil pose a cote d'un ecran mural.
       Ignorees des qu'un champ a le focus, sinon taper dans un reglage
       ferait defiler les pages.
       Keyboard arrows: indispensable for a presentation remote or a
       wireless keyboard next to a wall screen. Ignored as soon as a field
       has focus, otherwise typing in a setting would scroll the pages. */
    document.addEventListener("keydown", (e) => {
      if (!dashboardMode() || editing) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (document.querySelector(".modal:not([hidden])")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); goToPage(activePageIndex + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goToPage(activePageIndex - 1, { backwards: true }); }
    });

    /* Dock */
    onActivate($("dockTab"), () => showDockBar(true));
    onActivate($("btnCollapse"), () => showDockBar(false));
    onActivate($("btnAdd"), openCatalog);
    onActivate($("btnEdit"), () => toggleEdit());
    onActivate($("btnSettings"), openSettings);
    onActivate($("btnHelp"), openHelp);
    onActivate($("quickStartClose"), closeQuickStart);
    onActivate($("quickStartLang"), toggleQuickStartLang);
    /* Les boutons de don de l'aide sont recrees a chaque affichage de
       section : on ecoute donc au niveau du document plutot que de
       recabler apres chaque rendu.
       The help's donation buttons are rebuilt on every section display:
       so we listen at document level rather than rewiring after each
       render. */
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-kofi]")) openKofi();
    });
    onActivate($("quickStartKofi"), openKofi);
    // La croix de fermeture du modal passe par le gestionnaire generique
    // [data-close] : on lui greffe l'enregistrement de la case, sinon
    // fermer par la croix perdrait le choix qui vient d'etre fait.
    // The modal's close cross goes through the generic [data-close]
    // handler: we graft the checkbox save onto it, otherwise closing via
    // the cross would lose the choice just made.
    $("quickStartModal").querySelector("[data-close]")
      .addEventListener("click", closeQuickStart);
    onActivate($("btnScreensaverNow"), () => launchScreensaverNow());
    onActivate($("btnExit"), () => openExitMenu());
    onActivate($("exitOptionReset"), () => resetDashboard());
    onActivate($("exitOptionDesktop"), () => exitToDesktop());
    onActivate($("exitOptionShutdown"), () => shutdownMachine());
    $("setDisplayMode").addEventListener("change", renderPagesEditor);
    onActivate($("pageAddBtn"), () => addPage());
    onActivate($("pageBgClose"), () => { $("pageBgModal").hidden = true; });
    onActivate($("pageBgDone"), () => { $("pageBgModal").hidden = true; });
    onActivate($("pageBgUpload"), () => $("pageBgFile").click());
    /* La bibliotheque ecrit dans le dossier media de la page, puis on
       applique aussitot l'image copiee comme fond : l'utilisateur a
       choisi une image, il s'attend a la voir, pas a devoir la
       re-selectionner dans la grille juste en dessous.
       The library writes into the page's media folder, then the copied
       image is applied as the background right away: the user picked an
       image, they expect to see it, not to have to re-select it in the
       grid just below. */
    onActivate($("pageBgLibrary"), () => {
      openLibrary(backgroundMediaId(pageBgIndex), "backgrounds", (name) => {
        commitPageBackground({ image: name });
        refreshPageBgList();
      });
    });
    onActivate($("pageBgNone"), () => commitPageBackground({ image: "" }));
    $("pageBgFile").addEventListener("change", (e) => uploadPageBackground(e.target.files));
    $("pageBgMode").addEventListener("change", (e) => commitPageBackground({ mode: e.target.value }));
    $("pageBgPosition").addEventListener("change", (e) => commitPageBackground({ position: e.target.value }));
    $("pageBgDim").addEventListener("input", (e) => commitPageBackground({ dim: e.target.value }));
    onActivate($("pageBgFlipH"), () => {
      const target = pageBgTarget();
      const next = !(target && normalizeBackground(target.background).flipH);
      $("pageBgFlipH").classList.toggle("active", next);
      commitPageBackground({ flipH: next });
    });
    onActivate($("pageBgFlipV"), () => {
      const target = pageBgTarget();
      const next = !(target && normalizeBackground(target.background).flipV);
      $("pageBgFlipV").classList.toggle("active", next);
      commitPageBackground({ flipV: next });
    });
    $("pageBgRotate").addEventListener("change", (e) => commitPageBackground({ rotate: e.target.value }));
    onActivate($("tileReset"), () => resetTileSettings());
    onActivate($("libraryClose"), closeLibrary);
    wireThemeUi();
    wireFolderPicker();
    wireDiscoverFields();
    wireContribute();
    wireClone();
    onActivate($("libraryAdd"), () => $("libraryFile").click());
    onActivate($("libraryOnline"), showLibraryCatalog);
    wirePhotos();
    $("libraryFile").addEventListener("change", (e) => {
      // Copie avant de vider : vider le champ vide aussi sa liste de fichiers.
      // Copy before clearing: clearing the field also empties its file list.
      const picked = Array.from(e.target.files || []);
      e.target.value = "";
      uploadToLibrary(picked);
    });
    onActivate($("setLibraryOpen"), openLibraryManager);
    onActivate($("libraryUrlBtn"), () => {
      const row = $("libraryUrlRow");
      row.hidden = !row.hidden;
      if (!row.hidden) $("libraryUrl").focus();
    });
    onActivate($("libraryUrlGo"), addLibraryFromUrl);
    onActivate($("libraryUrlCancel"), () => { $("libraryUrlRow").hidden = true; });
    $("libraryUrl").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addLibraryFromUrl(); }
    });
    $("libraryHidden").addEventListener("change", (e) => {
      libraryState.showHidden = e.target.checked;
      refreshLibrary();
    });
    wireLibraryDrop();
    $("librarySection").addEventListener("change", (e) => {
      libraryState.section = e.target.value;
      libraryState.selected = null;
      refreshLibrary();
    });
    $("libraryCategory").addEventListener("change", renderLibraryGrid);
    $("libraryTone").addEventListener("change", renderLibraryGrid);
    $("librarySearch").addEventListener("input", renderLibraryGrid);
    onActivate($("updCheckBtn"), () => checkForUpdatesNow());
    onActivate($("updApplyBtn"), () => openUpdateModal());
    onActivate($("updateBannerInstall"), () => openUpdateModal());
    onActivate($("updateBannerLater"), () => dismissUpdateBanner());
    onActivate($("updGoBtn"), () => startUpdate());
    onActivate($("updCancelBtn"), () => closeUpdateModal());
    onActivate($("updCloseBtn"), () => closeUpdateModal());
    onActivate($("updateModalClose"), () => closeUpdateModal());
    onActivate($("updRetryBtn"), () => openUpdateModal());

    /* Boutons "Afficher/Masquer" des champs mot de passe : delegue sur
       document car ces boutons existent aussi bien dans le formulaire
       statique (mot de passe WebDAV de la veille) que dans les
       formulaires de tuile regeneres dynamiquement (widget Diaporama) --
       un seul gestionnaire couvre les deux sans re-cablage a chaque
       ouverture de modale.
       "Show/Hide" buttons for password fields: delegated on document
       since these buttons exist both in the static form (screen
       saver's WebDAV password) and in tile forms that get regenerated
       dynamically (Slideshow widget) -- a single handler covers both
       without rewiring on every modal open. */
    /* Explorateur de dossiers, pour les champs "folder". Meme raison
       qu'au-dessus pour le gestionnaire delegue : ces boutons vivent
       dans des formulaires regeneres a chaque ouverture.
       Folder browser, for "folder" fields. */
    document.addEventListener("click", (e) => {
      const btn = e.target.closest(".field-folder-browse");
      if (!btn) return;
      const input = btn.parentElement.querySelector("input");
      if (!input) return;
      choosePath({
        kind: btn.dataset.pick === "photoslib" ? "photoslib" : "folder",
        start: input.value,
        onPick: (chosen) => {
          input.value = chosen;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });

    /* Palette de couleur d'etiquette (champs "tagcolor").
       Tag-colour palette ("tagcolor" fields). */
    {
      const setTagColor = (box, value, which) => {
        const hidden = box.querySelector("input[type=hidden]");
        if (!hidden) return;
        hidden.value = value;
        box.querySelectorAll(".tagcolor-auto, .tagcolor-swatch, .tagcolor-custom").forEach((el) => el.classList.remove("active"));
        box.querySelectorAll(".tagcolor-auto, .tagcolor-swatch").forEach((el) => el.setAttribute("aria-pressed", "false"));
        if (which) { which.classList.add("active"); if (which.setAttribute && which.tagName === "BUTTON") which.setAttribute("aria-pressed", "true"); }
        hidden.dispatchEvent(new Event("change", { bubbles: true }));
      };
      document.addEventListener("click", (e) => {
        const btn = e.target.closest && e.target.closest(".tagcolor-auto, .tagcolor-swatch");
        if (!btn) return;
        const box = btn.closest(".field-tagcolor");
        if (!box) return;
        e.preventDefault();
        setTagColor(box, btn.classList.contains("tagcolor-auto") ? "" : btn.dataset.c, btn);
      });
      document.addEventListener("input", (e) => {
        const inp = e.target;
        if (!inp || !inp.classList || !inp.classList.contains("tagcolor-custom")) return;
        const box = inp.closest(".field-tagcolor");
        if (box) setTagColor(box, String(inp.value || "").toLowerCase(), inp);
      });
    }

    /* Liste de flux (champs "feedlist").
       Feed list ("feedlist" fields). */
    {
      const readList = (box) => [...box.querySelectorAll(".feed-row")].map((row) => ({
        url: row.querySelector(".feed-url").value.trim(),
        label: row.querySelector(".feed-label").value.trim(),
        color: row.dataset.color || "",
        on: row.querySelector(".feed-on").checked,
        group: row.querySelector(".feed-group").value.trim(),
        keep: row.querySelector(".feed-keep").value.trim(),
        hide: row.querySelector(".feed-hide").value.trim(),
        ua: row.querySelector(".feed-ua").checked,
        n: Number(row.dataset.n) || 0
      }));
      const refresh = (box, fire) => {
        const rows = box.querySelectorAll(".feed-row");
        const max = Number(box.dataset.max) || 12;
        const hidden = box.querySelector("input[type=hidden][data-key]");
        if (hidden) hidden.value = JSON.stringify(readList(box));
        const add = box.querySelector(".feed-add");
        if (add) add.disabled = rows.length >= max;
        const cnt = box.querySelector(".feed-count");
        if (cnt) cnt.textContent = rows.length + " / " + max;
        rows.forEach((row, i) => {
          const up = row.querySelector(".feed-up");
          const down = row.querySelector(".feed-down");
          if (up) up.disabled = i === 0;
          if (down) down.disabled = i === rows.length - 1;
          const url = row.querySelector(".feed-url").value.trim();
          row.querySelector(".feed-url").classList.toggle("feed-bad", !!url && !/^https?:\/\//i.test(url));
          row.classList.toggle("feed-off", !row.querySelector(".feed-on").checked);
        });
        if (hidden && fire) hidden.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const setDot = (row) => {
        const dot = row.querySelector(".feed-dot");
        if (dot) dot.style.background = row.dataset.color || FEED_AUTO_COLORS[(Number(row.dataset.n) || 0) % FEED_AUTO_COLORS.length];
      };
      document.querySelectorAll(".field-feedlist").forEach((box) => refresh(box, false));
      // Les listes sont creees a l'ouverture des reglages : on s'initialise
      // aussi apres coup, par observation de la delegation ci-dessous.
      // Lists are created when the settings open: they also initialise
      // afterwards, through the delegation below.
      const boxOf = (el) => el.closest && el.closest(".field-feedlist");
      document.addEventListener("click", (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        const box = boxOf(t);
        if (!box) return;
        const row = t.closest(".feed-row");
        if (t.closest(".feed-add")) {
          e.preventDefault();
          const max = Number(box.dataset.max) || 12;
          const rows = box.querySelectorAll(".feed-row");
          if (rows.length >= max) return;
          const used = new Set([...rows].map((r) => Number(r.dataset.n)));
          let n = 0; while (used.has(n)) n++;
          box.querySelector(".feed-body").insertAdjacentHTML("beforeend", feedRowHtml({ on: true, n }, rows.length));
          refresh(box, true);
          const last = box.querySelector(".feed-row:last-child .feed-url");
          if (last) last.focus();
          return;
        }
        if (!row) return;
        if (t.closest(".feed-del")) { e.preventDefault(); row.remove(); refresh(box, true); return; }
        if (t.closest(".feed-up")) { e.preventDefault(); if (row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling); refresh(box, true); return; }
        if (t.closest(".feed-down")) { e.preventDefault(); if (row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row); refresh(box, true); return; }
        if (t.closest(".feed-more")) {
          e.preventDefault();
          const adv = row.querySelector(".feed-adv");
          adv.hidden = !adv.hidden;
          t.closest(".feed-more").setAttribute("aria-expanded", String(!adv.hidden));
          return;
        }
        const sw = t.closest(".feed-color-auto, .feed-color-sw");
        if (sw) {
          e.preventDefault();
          row.dataset.color = sw.classList.contains("feed-color-auto") ? "" : sw.dataset.c;
          row.querySelectorAll(".feed-color-auto, .feed-color-sw, .feed-color-custom").forEach((el) => el.classList.remove("active"));
          sw.classList.add("active");
          setDot(row);
          refresh(box, true);
        }
      });
      document.addEventListener("input", (e) => {
        const t = e.target;
        const box = t && boxOf(t);
        if (!box) return;
        const row = t.closest(".feed-row");
        if (t.classList.contains("feed-color-custom") && row) {
          row.dataset.color = String(t.value || "").toLowerCase();
          row.querySelectorAll(".feed-color-auto, .feed-color-sw").forEach((el) => el.classList.remove("active"));
          t.classList.add("active");
          setDot(row);
        }
        refresh(box, true);
      });
      document.addEventListener("change", (e) => {
        const t = e.target;
        const box = t && boxOf(t);
        if (box && t.classList.contains("feed-on")) refresh(box, true);
      });
      // Exposition pour les tests et pour l'ouverture des reglages.
      // Exposed for tests and for the settings opening.
      window.PiBoard = window.PiBoard || {};
      window.PiBoard._feedlistRefresh = (root) => (root || document).querySelectorAll(".field-feedlist").forEach((b) => refresh(b, false));
    }

    /* Selection de photos de la phototheque (champs "photoselect" des
       tuiles, et section Ecran de veille).
       Photos-library selection ("photoselect" fields of tiles, and the
       Screen saver section). */
    document.addEventListener("click", (e) => {
      const btn = e.target.closest(".photoselect-open");
      if (!btn) return;
      e.preventDefault();
      const box = btn.closest(".field-photoselect");
      const hidden = box && box.querySelector("input[type=hidden]");
      if (!hidden) return;
      const form = box.closest("form");
      const libInput = (form && form.querySelector('[data-key="photosLibrary"]')) || box.querySelector(".photoselect-lib") || $("setSSPhotosLibrary");
      openPhotos({
        select: true,
        selection: hidden.value,
        library: libInput ? String(libInput.value || "").trim() : "",
        onDone: (text, library) => {
          /* La selection se rapporte a LA photothèque ouverte : on
             memorise laquelle, pour que le diaporama lise la meme.
             The selection refers to THE library that was open: it is
             remembered so the slideshow reads the same one. */
          if (libInput && library && libInput.value !== library) {
            libInput.value = library;
            libInput.dispatchEvent(new Event("change", { bubbles: true }));
          }
          hidden.value = text;
          const sum = box.querySelector(".photoselect-summary");
          if (sum) sum.textContent = photosSelectionSummary(text);
          hidden.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });

    document.addEventListener("click", (e) => {
      const btn = e.target.closest(".field-password-toggle");
      if (!btn) return;
      const input = btn.previousElementSibling;
      if (!input) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.textContent = i18n.t(reveal ? "field.password.hide" : "field.password.show");
    });

    /* Suggestions cliquables pour les champs "address" (voir
       fieldMarkup() : cas "address") : recherche Nominatim debouncee
       400ms apres la derniere frappe, resultats affiches en liste --
       cliquer une suggestion remplit le champ avec l'adresse complete.
       Delegue sur document pour la meme raison que les gestionnaires
       ci-dessus : le formulaire de tuile est regenere a chaque ouverture.
       Le debounce est stocke sur l'element lui-meme (pas de fuite entre
       plusieurs champs adresse dans le meme formulaire, ex. domicile +
       travail + jusqu'a 5 trajets supplementaires du widget Trajet).
       Clickable suggestions for "address" fields (see fieldMarkup():
       "address" case): debounced Nominatim search 400ms after the last
       keystroke, results shown as a list -- clicking a suggestion fills
       the field with the full address. Delegated on document for the
       same reason as the handlers above: the tile form is regenerated
       on every open. The debounce is stored on the element itself (no
       leakage between several address fields in the same form, e.g.
       home + work + up to 5 extra trips in the Commute widget). */
    document.addEventListener("input", (e) => {
      const input = e.target.closest(".field-address-input");
      if (!input) return;
      const list = input.parentElement.querySelector(".field-address-suggest");
      if (!list) return;
      clearTimeout(input._addrTimer);
      const q = input.value.trim();
      if (q.length < 3) { list.hidden = true; return; }
      input._addrTimer = setTimeout(async () => {
        try {
          const url = "https://nominatim.openstreetmap.org/search?format=json&limit=5&q=" + encodeURIComponent(q);
          const data = await fetch("/api/proxy?url=" + encodeURIComponent(url)).then((r) => r.json());
          // La saisie a change entre-temps : reponse perimee, on l'ignore.
          // The input changed in the meantime: stale response, ignored.
          if (input.value.trim() !== q) return;
          const results = Array.isArray(data) ? data.filter((r) => r.display_name) : [];
          list.innerHTML = results.length
            ? results.map((r, idx) => `<button type="button" data-idx="${idx}">${escapeHtmlAttr(r.display_name)}</button>`).join("")
            : `<button type="button" disabled>${i18n.t("field.address.notfound")}</button>`;
          list._results = results;
          list.hidden = false;
        } catch (err) {
          list.hidden = true;
        }
      }, 400);
    });

    document.addEventListener("click", (e) => {
      const btn = e.target.closest(".field-address-suggest button[data-idx]");
      if (!btn) return;
      const list = btn.closest(".field-address-suggest");
      const input = list.previousElementSibling;
      if (!input || !list._results) return;
      const r = list._results[Number(btn.dataset.idx)];
      if (!r) return;
      input.value = r.display_name;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      list.hidden = true;
    });

    // Clic ailleurs qu'un champ adresse : referme toute liste de
    // suggestions ouverte, sans fermer la modale elle-meme. Click
    // elsewhere than an address field: closes any open suggestion list,
    // without closing the modal itself.
    document.addEventListener("click", (e) => {
      if (e.target.closest(".field-address-wrap")) return;
      document.querySelectorAll(".field-address-suggest:not([hidden])").forEach((el) => { el.hidden = true; });
    });

    /* Bouton "Parcourir les chaines disponibles" du champ "channels" du
       widget Programme TV (voir fieldMarkup() : cas "textarea" /
       "browseChannels"). Delegue sur document pour la meme raison que
       le bouton mot de passe ci-dessus : le formulaire de tuile est
       regenere a chaque ouverture.
       Specifique au Programme TV pour l'instant : les noms de champs
       lus ci-dessous (source/xmltvfrGuide/xmltvUrl/scrapeAdapter/
       scrapeUrl) et le mappage vers le parametre "guide" attendu par
       /api/tele-channels sont ceux de CE widget. Si un second widget
       adopte un jour "browseChannels", generaliser via une regle de
       correspondance portee par le manifest plutot que ces noms en dur.

       "Browse available channels" button for the TV guide widget's
       "channels" field (see fieldMarkup(): "textarea" /
       "browseChannels" case). Delegated on document for the same reason
       as the password button above: the tile form is regenerated on
       every open.
       TV-guide-specific for now: the field names read below
       (source/xmltvfrGuide/xmltvUrl/scrapeAdapter/scrapeUrl) and the
       mapping to the "guide" parameter expected by /api/tele-channels
       belong to THIS widget. If a second widget ever adopts
       "browseChannels", generalize through a manifest-carried mapping
       rule instead of these hardcoded names. */
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest(".field-browse-btn");
      if (!btn) return;
      // ".form" et non "form" : #tileForm/#settingsForm sont des <div
      // class="form">, pas de veritables balises <form> (l'app ne
      // soumet jamais de formulaire HTML classique -- tout passe par
      // fetch()). ".form" and not "form": #tileForm/#settingsForm are
      // <div class="form">, not actual <form> tags (the app never
      // submits a classic HTML form -- everything goes through
      // fetch()).
      const form = btn.closest(".form");
      const textarea = form && form.querySelector('textarea[data-key="channels"]');
      const listBox = btn.parentElement.querySelector(".field-browse-list");
      if (!form || !textarea || !listBox) return;

      const fieldValue = (key) => {
        const el = form.querySelector(`[data-key="${key}"]`);
        return el ? el.value : "";
      };
      const params = new URLSearchParams();
      params.set("source", fieldValue("source") || "xmltvfr");
      params.set("guide", fieldValue("xmltvfrGuide") === "france" ? "france" : "tnt");
      if (fieldValue("xmltvUrl")) params.set("xmltvUrl", fieldValue("xmltvUrl"));
      if (fieldValue("scrapeAdapter")) params.set("scrapeAdapter", fieldValue("scrapeAdapter"));
      if (fieldValue("scrapeUrl")) params.set("scrapeUrl", fieldValue("scrapeUrl"));

      const wasOpen = !listBox.hidden;
      listBox.hidden = true;
      if (wasOpen) return; // un 2e clic referme simplement la liste / a 2nd click just closes the list

      btn.disabled = true;
      const originalLabel = btn.textContent;
      btn.textContent = i18n.t("field.browse.loading");
      try {
        const list = await fetch(`${btn.dataset.endpoint}?${params.toString()}`).then((r) => r.json());
        if (!Array.isArray(list) || !list.length) {
          listBox.innerHTML = `<div class="field-browse-empty">${i18n.t("field.browse.empty")}</div>`;
        } else {
          // Chaines deja presentes dans le textarea : pas reproposees en
          // double, mais visuellement signalees (deja ajoutee).
          // Channels already present in the textarea: not offered again
          // as a duplicate, but visually flagged (already added).
          const current = new Set(
            textarea.value.split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean)
          );
          listBox.innerHTML = list.map((c, idx) => {
            const already = current.has(c.name.toLowerCase()) || current.has(String(c.id).toLowerCase());
            return `<button type="button" data-idx="${idx}" ${already ? "disabled" : ""}>${c.name}${already ? ` <small>${i18n.t("field.browse.added")}</small>` : ""}</button>`;
          }).join("");
          listBox._items = list;
        }
        listBox.hidden = false;
      } catch (err) {
        listBox.innerHTML = `<div class="field-browse-empty">${i18n.t("field.browse.error")}</div>`;
        listBox.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });

    document.addEventListener("click", (e) => {
      const item = e.target.closest(".field-browse-list button[data-idx]");
      if (!item) return;
      const listBox = item.closest(".field-browse-list");
      const form = item.closest(".form"); // voir la note ci-dessus / see the note above
      const textarea = form && form.querySelector('textarea[data-key="channels"]');
      if (!textarea || !listBox || !listBox._items) return;
      const chosen = listBox._items[Number(item.dataset.idx)];
      if (!chosen) return;
      const lines = textarea.value.split("\n").map((s) => s.trim()).filter(Boolean);
      lines.push(chosen.name);
      textarea.value = lines.join("\n");
      item.disabled = true;
      item.innerHTML = `${chosen.name} <small>${i18n.t("field.browse.added")}</small>`;
    });

    // Clic ailleurs dans la modale : referme toute liste ouverte, sans
    // fermer la modale elle-meme (comportement attendu d'un menu
    // deroulant). Click elsewhere in the modal: closes any open list,
    // without closing the modal itself (expected dropdown behaviour).
    document.addEventListener("click", (e) => {
      if (e.target.closest(".field-browse")) return;
      document.querySelectorAll(".field-browse-list:not([hidden])").forEach((el) => { el.hidden = true; });
    });

    $("settingsSave").addEventListener("click", () => saveSettings().catch(console.error));
    initCitySearch();
    $("mediaInstallFfmpeg").addEventListener("click", (e) => installMediaTool("ffmpeg", e.currentTarget));
    $("mediaInstallVlc").addEventListener("click", (e) => installMediaTool("vlc", e.currentTarget));
    $("pressAdd").addEventListener("click", pressAdd);
    $("pressPreset").addEventListener("change", (e) => {
      $("pressCustom").hidden = e.target.value !== "__other";
    });
    $("mediaOpenLog").addEventListener("click", () => {
      fetch("/api/system/open-log", { method: "POST" }).catch(() => { /* rien a afficher / nothing to show */ });
    });

    $("colorsReset").addEventListener("click", () => {
      $("setDarkBg").value = DEFAULT_COLORS.dark.bg;
      $("setDarkTile").value = DEFAULT_COLORS.dark.tile;
      $("setLightBg").value = DEFAULT_COLORS.light.bg;
      $("setLightTile").value = DEFAULT_COLORS.light.tile;
    });
    $("tileSave").addEventListener("click", saveTileSettings);
    $("tileSaveConfig").addEventListener("click", saveTileConfigForReuse);
    $("tileRemove").addEventListener("click", () => {
      $("tileModal").hidden = true;
      closeWidgetHelp();
      vkb.hide();
      removeTile(tileModalTarget);
    });

    /* Fermeture des modales / modal closing */
    document.querySelectorAll(".modal").forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal || e.target.hasAttribute("data-close")) {
          // Les reglages demandent confirmation s'il reste des
          // modifications non enregistrees. / The settings ask for
          // confirmation when unsaved changes remain.
          if (modal.id === "settingsModal") { closeSettingsPage(); return; }
          modal.hidden = true;
          // L'aide d'un widget est une fenetre SOEUR de tileModal, pas une
          // fenetre fille : fermer la configuration ne la refermerait donc
          // pas, elle resterait a flotter seule au-dessus du tableau.
          // A widget's help is a SIBLING window of tileModal, not a child:
          // closing the settings would therefore not close it, and it
          // would be left floating alone above the board.
          if (modal.id === "tileModal") closeWidgetHelp();
          // Fermee par le fond : remettre l'etat interne d'aplomb (le
          // bandeau, notamment, depend de savoir si la fenetre est ouverte).
          // Closed via the backdrop: resync internal state (the banner,
          // notably, depends on knowing whether the window is open).
          if (modal.id === "updateModal") closeUpdateModal();
          vkb.hide();
          hideCatalogTooltip(); // vit hors de la modale (position fixed) : ne se referme pas toute seule / lives outside the modal (fixed position): doesn't close on its own
        }
      });
    });
    // Le defilement de la liste rend la position "fixed" de l'info-bulle
    // perimee : on la referme plutot que de la laisser flotter au mauvais
    // endroit. Scrolling the list makes the tooltip's "fixed" position
    // stale: closing it rather than letting it float in the wrong place.
    $("catalogList").addEventListener("scroll", hideCatalogTooltip, { passive: true });

    /* Curseur / cursor */
    ["mousemove", "mousedown", "keydown", "touchstart"].forEach((evt) =>
      document.addEventListener(evt, armCursorHide, { passive: true })
    );
    armCursorHide();

    /* Sauvegarde / restauration / backup and restore */
    wireBackups();

    /* Economiseur d'ecran / screensaver */
    renderScreensaverSlots();
    renderScreensaverInactivityOptions();
    wireScreensaverUpload();
    // Reveil : clic souris, tap tactile ou n'importe quelle touche --
    // exactement ce qui a ete demande, rien de plus (un simple survol/
    // mousemove ne reveille pas, pour eviter un reveil accidentel). Ces
    // memes evenements font aussi office de marqueur d'activite pour le
    // retour automatique en veille apres un delai d'inactivite.
    // Wake: mouse click, touch tap, or any key -- exactly as requested,
    // nothing more (a plain hover/mousemove does not wake it, to avoid
    // an accidental wake-up). These same events also mark activity for
    // the auto-return-to-screensaver-after-idle feature.
    ["mousedown", "touchstart", "keydown"].forEach((evt) =>
      document.addEventListener(evt, () => { noteScreensaverActivity(); wakeScreensaver(); }, { passive: true })
    );
    /* 1.189.0 : passer la souris sur PiBoard ou faire tourner la molette
       compte aussi comme activite (veille sur inactivite), et reveille la
       veille sur inactivite -- pas une plage horaire, qui garde son reveil
       au clic pour eviter les reveils accidentels. Un petit seuil ignore
       les tremblements de souris.
       Moving the mouse over PiBoard or the wheel also counts as activity,
       and wakes the idle sleep -- not a time slot. A small threshold
       ignores mouse jitter. */
    let ssLastXY = null;
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const xy = [e.screenX, e.screenY];
      // Le premier evenement sert de reference / the first event is the baseline.
      const moved = !!ssLastXY && Math.abs(xy[0] - ssLastXY[0]) + Math.abs(xy[1] - ssLastXY[1]) > 6;
      ssLastXY = xy;
      if (!moved) return;
      noteScreensaverActivity();
      if (ssActiveSlotKey === "idle") wakeScreensaver();
    }, { passive: true });
    document.addEventListener("wheel", () => { noteScreensaverActivity(); if (ssActiveSlotKey === "idle") wakeScreensaver(); }, { passive: true });
    checkScreensaver();
    setInterval(checkScreensaver, 15000);

    /* Guide de demarrage rapide, en TOUTE FIN de boot : le tableau est
       deja rendu derriere, donc la personne voit le guide par-dessus son
       PiBoard reel plutot que devant un ecran vide. Au tout premier
       lancement, aucun settings.json n'existe encore et
       DEFAULT_SETTINGS.quickStartOnLaunch vaut true -- le guide s'ouvre
       donc de lui-meme, sans drapeau "premier lancement" a maintenir.
       Quick start guide, at the VERY END of boot: the board is already
       rendered behind, so the person sees the guide over their actual
       PiBoard rather than over a blank screen. On the very first launch
       no settings.json exists yet and DEFAULT_SETTINGS.quickStartOnLaunch
       is true -- so the guide opens by itself, with no "first launch"
       flag to maintain. */
    if (settings.quickStartOnLaunch !== false) openQuickStart();
  }

  boot().catch((e) => {
    console.error("[piboard] boot failed", e);
    document.body.innerHTML = "<pre style='color:#E0556F;padding:2rem'>PiBoard failed to start:\n" + e + "</pre>";
  });
})();
