/* PiBoard widget: carte meteo & avions / weather & aircraft map (1.185.0)

   Une seule carte pour la pluie (radar RainViewer), le vent (fleches
   Open-Meteo) et les avions (ADS-B), au lieu de deux tuiles Radar meteo et
   Avions en vue cote a cote. La tuile ne recopie pas leur code : elle
   charge ces deux tuiles et les REUTILISE telles quelles -- le radar
   construit la carte (fond, pluie, vent, legendes, lecture), puis les
   avions s'y posent en « mode couche » (PlanesWidget.attach). Une
   correction dans l'une des deux tuiles profite donc aussi a celle-ci.

   Ce que la tuile ajoute elle-meme :
     - boutons de couches sur la carte (pluie, avions, vent), memorises ;
     - verrou du zoom et de la position, vue d'origine, retour automatique
       (meme fonctionnement que la Carte de trafic, 1.173.0) ;
     - alerte pluie : bandeau quand Open-Meteo prevoit de la pluie sur la
       ville dans les N minutes (prevision au quart d'heure, AROME en
       France) -- RainViewer ne fournit plus de prevision gratuite ;
     - legende des avions et compte des appareils.

   One map for rain (RainViewer radar), wind (Open-Meteo arrows) and
   aircraft (ADS-B), instead of two Radar and Planes tiles side by side.
   It does not copy their code: it loads both tiles and REUSES them as
   they are -- the radar builds the map, then the aircraft are laid on it
   in "layer mode". It adds layer buttons, the view lock, a rain alert and
   the aircraft legend. */
(function () {
  "use strict";

  const PLANE_LEGEND = [
    { key: "civil", color: "#4C8DFF" },
    { key: "military", color: "#B06CFF" },
    { key: "ground", color: "#8A98B2" },
    { key: "emergency", color: "#E5384B" }
  ];

  /* Alerte pluie, fonction pure (testable hors ligne).
     data : reponse Open-Meteo avec minutely_15 en temps unix.
     Renvoie { state: "now" | "soon" | "none" | "unknown", at, mm, total }.
     "now" = il pleut sur le quart d'heure en cours ; "soon" = premier
     quart d'heure pluvieux dans l'horizon.
     Rain alert, pure function. "now" = raining in the current quarter
     hour; "soon" = first rainy quarter hour within the horizon. */
  function rainAlert(data, nowSec, horizonMin, thresholdMm) {
    const m = data && data.minutely_15;
    if (!m || !Array.isArray(m.time) || !Array.isArray(m.precipitation)) return { state: "unknown" };
    const thr = Number.isFinite(Number(thresholdMm)) && Number(thresholdMm) > 0 ? Number(thresholdMm) : 0.2;
    const horizon = Math.max(15, Number(horizonMin) || 60) * 60;
    let total = 0;
    let first = null;
    for (let i = 0; i < m.time.length; i++) {
      const t = Number(m.time[i]);
      const mm = Number(m.precipitation[i]) || 0;
      // Le quart d'heure [t, t+900[ est-il dans [maintenant, maintenant + horizon] ?
      if (t + 900 <= nowSec || t > nowSec + horizon) continue;
      if (mm >= thr) {
        total += mm;
        if (!first) first = { t, mm };
      }
    }
    if (!first) return { state: "none", total: 0 };
    const state = first.t <= nowSec ? "now" : "soon";
    return { state, at: first.t, mm: Math.round(first.mm * 10) / 10, total: Math.round(total * 10) / 10 };
  }

  const ICONS = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    unlock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-5.6 6-10a6 6 0 0 0-12 0c0 4.4 6 10 6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
    rain: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 15a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 8a3.5 3.5 0 0 1 0 7z"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/></svg>',
    plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.6 6.5L21 12.5l-7.4 1.4V18l3 2v1.5L12 20l-4.6 1.5V20l3-2v-4.1L3 12.5l7.4-4z"/></svg>',
    wind: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7"/></svg>'
  };

  class SkymapWidget {
    constructor(ctx) {
      this.ctx = ctx;
      this.radar = null;
      this.planes = null;
      this.map = null;
      this.coords = null;
      this.alertTimer = null;
      this.autoReturnTimer = null;
      this.noteTimer = null;
      this.gen = 0;
    }

    /* ---------- Reglages transmis aux tuiles reutilisees ----------
       Le radar lit les memes cles que sa propre tuile. Les avions ont leur
       propre frequence de rafraichissement (planeRefresh), en secondes.
       Settings handed to the reused tiles. */
    radarSettings() {
      return Object.assign({}, this.ctx.settings);
    }

    planeSettings() {
      const s = this.ctx.settings;
      return Object.assign({}, s, { refresh: Number(s.planeRefresh) || 20 });
    }

    subCtx(settings) {
      const c = this.ctx;
      return {
        el: null, settings, instanceId: c.instanceId, manifest: c.manifest, api: c.api, i18n: c.i18n,
        assetUrl: c.assetUrl, updateSettings: () => {}
      };
    }

    async init() {
      const gen = ++this.gen;
      const t = (k) => this.ctx.i18n.t(k);
      this.ctx.el.innerHTML = `
        <div class="pw-skymap pw-planes">
          <div class="psk-radar"></div>
          <div class="psk-alert" hidden></div>
          <div class="psk-planes-panel" hidden>
            <span class="psk-count"></span>
            <span class="psk-legend"></span>
          </div>
          <div class="psk-note" hidden></div>
        </div>`;
      this.root = this.ctx.el.querySelector(".pw-skymap");
      this.radarEl = this.ctx.el.querySelector(".psk-radar");
      this.alertEl = this.ctx.el.querySelector(".psk-alert");
      this.planesPanel = this.ctx.el.querySelector(".psk-planes-panel");
      this.countEl = this.ctx.el.querySelector(".psk-count");
      this.legendEl = this.ctx.el.querySelector(".psk-legend");
      this.noteEl = this.ctx.el.querySelector(".psk-note");
      this.legendEl.innerHTML = PLANE_LEGEND.map((l) =>
        `<span class="psk-lg"><i style="background:${l.color}"></i>${t("skymap.legend." + l.key)}</span>`).join("");

      const P = window.PiBoard;
      const [Radar, Planes] = await Promise.all([P.loadWidget("radar"), P.loadWidget("planes")]);
      if (gen !== this.gen) return;
      if (!Radar || !Planes) {
        this.radarEl.innerHTML = `<div class="pwrd-err">${t("skymap.loadError")}</div>`;
        return;
      }
      this.Planes = Planes;
      const rctx = this.subCtx(this.radarSettings());
      rctx.el = this.radarEl;
      this.radar = new Radar(rctx);
      await this.radar.init();
      if (gen !== this.gen) return;
      this.map = this.radar.map;
      this.coords = this.radar.coords;
      if (!this.map || !this.coords) return; // ville introuvable : le radar l'affiche / city not found: shown by the radar

      this.buildControls();
      this.applyLock();
      this.map.on("moveend zoomend", () => { this.refreshViewControl(); this.armAutoReturn(); });
      this.applyHome(true);
      await this.syncPlanes();
      this.loadRainAlert();
      this.armAlert();
    }

    /* ---------- Couche avions / aircraft layer ---------- */
    async syncPlanes() {
      const on = this.ctx.settings.showPlanes !== false;
      this.planesPanel.hidden = !on;
      this.legendEl.hidden = this.ctx.settings.showPlaneLegend === false;
      if (!on) {
        if (this.planes) { this.planes.destroy(); this.planes = null; }
        return;
      }
      if (this.planes) { this.planes.onSettingsChanged(this.planeSettings()); return; }
      if (!this.map || !this.Planes) return;
      this.countEl.textContent = this.ctx.i18n.t("common.loading");
      this.planes = new this.Planes(this.subCtx(this.planeSettings()));
      // Credit des reseaux ADS-B a cote de RainViewer (gere par les avions).
      // ADS-B networks credit next to RainViewer (managed by the aircraft).
      await this.planes.attach(this.map, this.coords, this.countEl, this.radar && this.radar.attribution);
    }

    /* ---------- Boutons sur la carte : couches et vue ----------
       pointerup plutot que click : la carte Leaflet consomme la sequence
       tactile avant qu'un click ne soit synthetise (meme correctif que les
       tuiles Radar et Trafic).
       pointerup rather than click, same fix as the Radar and Traffic tiles. */
    buildControls() {
      const t = (k) => this.ctx.i18n.t(k);
      const box = document.createElement("div");
      box.className = "psk-ctl";
      const mk = (cls, icon, key, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "psk-btn " + cls;
        b.innerHTML = ICONS[icon];
        b.title = t(key);
        b.setAttribute("aria-label", t(key));
        b.dataset.tkey = key;
        b.addEventListener("pointerup", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
        b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); fn(); } });
        box.appendChild(b);
        return b;
      };
      this.lockBtn = mk("psk-vlock", "unlock", "skymap.lock", () => this.setLocked(!this.isLocked()));
      this.homeBtn = mk("psk-vhome", "home", "skymap.home", () => this.goHome());
      this.memoBtn = mk("psk-vmemo", "pin", "skymap.memorize", () => this.memorizeView());
      const layers = document.createElement("div");
      layers.className = "psk-layers";
      box.appendChild(layers);
      this.layerBtns = {};
      [["showRain", "rain", "skymap.layer.rain"], ["showPlanes", "plane", "skymap.layer.planes"], ["showWind", "wind", "skymap.layer.wind"]]
        .forEach(([k, icon, key]) => {
          const b = mk("psk-layer psk-layer-" + icon, icon, key, () => this.toggleLayer(k));
          layers.appendChild(b);
          this.layerBtns[k] = b;
        });
      /* OpenSky a la demande (1.188.0) : reseau ADS-B supplementaire aux
         credits limites, interroge seulement quand ce bouton est allume.
         OpenSky on demand: extra network with limited credits. */
      const osky = mk("psk-layer psk-osky", "plane", "planes.opensky.on", () => this.toggleLayer("openskyOn"));
      osky.innerHTML = '<span class="psk-osky-txt">OS</span>';
      layers.appendChild(osky);
      this.layerBtns.openskyOn = osky;
      this.root.appendChild(box);
      this.ctlBox = box;
      this.refreshLayerButtons();
      this.refreshViewControl();
    }

    layerOn(k) {
      const v = this.ctx.settings[k];
      return k === "showWind" || k === "openskyOn" ? v === true : v !== false;
    }

    refreshLayerButtons() {
      if (!this.layerBtns) return;
      const box = this.ctlBox.querySelector(".psk-layers");
      if (box) box.hidden = this.ctx.settings.layerButtons === false;
      for (const k in this.layerBtns) {
        const on = this.layerOn(k);
        this.layerBtns[k].classList.toggle("psk-on", on);
        this.layerBtns[k].setAttribute("aria-pressed", on ? "true" : "false");
        if (k === "openskyOn") {
          const lbl = this.ctx.i18n.t(on ? "planes.opensky.off" : "planes.opensky.on");
          this.layerBtns[k].title = lbl;
          this.layerBtns[k].setAttribute("aria-label", lbl);
          this.layerBtns[k].hidden = this.ctx.settings.showPlanes === false;
        }
      }
    }

    toggleLayer(k) {
      const old = this.ctx.settings;
      const patch = { [k]: !this.layerOn(k) };
      this.persist(patch);
      this.applySettings(old, this.ctx.settings);
    }

    persist(patch) {
      this.ctx.settings = Object.assign({}, this.ctx.settings, patch);
      if (typeof this.ctx.updateSettings === "function") this.ctx.updateSettings(patch);
    }

    /* ---------- Verrou et vue d'origine (comme la Carte de trafic) ----------
       Reglages : mapLocked, homeView (JSON, valable pour la ville et le
       zoom avec lesquels elle a ete prise), autoReturnMinutes.
       Lock and home view, same as the Traffic map. */
    isLocked() {
      const v = this.ctx.settings.mapLocked;
      return v === true || v === "true";
    }

    homeTarget() {
      const s = this.ctx.settings;
      const z = Number(s.zoom) || 6;
      let hv = null;
      try {
        hv = typeof s.homeView === "string" ? (s.homeView ? JSON.parse(s.homeView) : null) : (s.homeView || null);
      } catch (e) { hv = null; }
      if (hv && Number.isFinite(hv.lat) && Number.isFinite(hv.lon) && Number.isFinite(hv.z)
          && hv.city === String(s.city || "") && hv.zoom === z) {
        return { lat: hv.lat, lon: hv.lon, z: hv.z, memorized: true };
      }
      return { lat: this.coords.lat, lon: this.coords.lon, z, memorized: false };
    }

    // Au demarrage : la vue memorisee remplace le cadrage des reglages.
    // At startup: the memorized view replaces the settings framing.
    applyHome(initial) {
      if (!this.map || !this.coords) return;
      const h = this.homeTarget();
      if (initial && !h.memorized) return;
      this.map.setView([h.lat, h.lon], h.z, { animate: !initial });
    }

    applyLock() {
      const m = this.map;
      if (!m) return;
      const locked = this.isLocked();
      ["dragging", "touchZoom", "doubleClickZoom", "scrollWheelZoom", "boxZoom", "keyboard", "tapHold"].forEach((h) => {
        const hd = m[h];
        if (hd && typeof hd.enable === "function") { if (locked) hd.disable(); else hd.enable(); }
      });
      /* touch-action: none garde le balayage lateral qui change de page
         (correctif 1.173.1 de la Carte de trafic).
         Keeps the sideways page swipe working (Traffic map fix 1.173.1). */
      try {
        const c = typeof m.getContainer === "function" ? m.getContainer() : null;
        if (c && c.style) c.style.touchAction = locked ? "none" : "";
      } catch (e) { /* noop */ }
      if (this.root) this.root.classList.toggle("psk-locked", locked);
      this.refreshViewControl();
    }

    saveHome() {
      const s = this.ctx.settings;
      const c = this.map.getCenter();
      return JSON.stringify({
        lat: Math.round(c.lat * 1e6) / 1e6, lon: Math.round(c.lng * 1e6) / 1e6, z: this.map.getZoom(),
        city: String(s.city || ""), zoom: Number(s.zoom) || 6
      });
    }

    setLocked(on) {
      on = !!on;
      if (on && this.map) this.persist({ mapLocked: true, homeView: this.saveHome() });
      else this.persist({ mapLocked: on });
      this.applyLock();
      this.armAutoReturn();
      this.flashNote(on ? "skymap.viewLocked" : "skymap.viewUnlocked");
    }

    memorizeView() {
      if (!this.map) return;
      this.persist({ homeView: this.saveHome() });
      this.refreshViewControl();
      this.flashNote("skymap.viewSaved");
    }

    goHome() {
      if (!this.map) return;
      const h = this.homeTarget();
      this.map.setView([h.lat, h.lon], h.z, { animate: true });
      this.flashNote("skymap.viewHome");
    }

    differsFromHome() {
      if (!this.map || !this.coords) return false;
      const h = this.homeTarget();
      const c = this.map.getCenter();
      return this.map.getZoom() !== h.z || Math.abs(c.lat - h.lat) > 1e-4 || Math.abs(c.lng - h.lon) > 1e-4;
    }

    armAutoReturn() {
      clearTimeout(this.autoReturnTimer);
      this.autoReturnTimer = null;
      const n = Number(this.ctx.settings.autoReturnMinutes) || 0;
      if (!this.map || n <= 0 || this.isLocked()) return;
      this.autoReturnTimer = setTimeout(() => {
        this.autoReturnTimer = null;
        if (this.map && !this.isLocked() && this.differsFromHome()) this.goHome();
      }, n * 60000);
    }

    refreshViewControl() {
      if (!this.lockBtn) return;
      const locked = this.isLocked();
      const t = (k) => this.ctx.i18n.t(k);
      this.lockBtn.innerHTML = locked ? ICONS.lock : ICONS.unlock;
      this.lockBtn.classList.toggle("psk-on", locked);
      this.lockBtn.setAttribute("aria-pressed", locked ? "true" : "false");
      const key = locked ? "skymap.unlock" : "skymap.lock";
      this.lockBtn.title = t(key);
      this.lockBtn.setAttribute("aria-label", t(key));
      this.homeBtn.hidden = !this.differsFromHome();
      this.memoBtn.hidden = locked;
    }

    flashNote(key) {
      if (!this.noteEl) return;
      this.noteEl.textContent = this.ctx.i18n.t(key);
      this.noteEl.hidden = false;
      clearTimeout(this.noteTimer);
      this.noteTimer = setTimeout(() => { if (this.noteEl) this.noteEl.hidden = true; }, 2200);
    }

    /* ---------- Alerte pluie / rain alert ---------- */
    armAlert() {
      clearInterval(this.alertTimer);
      this.alertTimer = setInterval(() => this.loadRainAlert(), 10 * 60000);
    }

    async loadRainAlert() {
      const s = this.ctx.settings;
      if (!this.alertEl) return;
      if (s.rainAlert === false || !this.coords) { this.alertEl.hidden = true; return; }
      try {
        const url = "https://api.open-meteo.com/v1/forecast"
          + `?latitude=${this.coords.lat}&longitude=${this.coords.lon}`
          + "&minutely_15=precipitation&forecast_minutely_15=16&past_minutely_15=1&timeformat=unixtime&timezone=auto";
        const data = await fetch(url).then((r) => { if (!r.ok) throw new Error("open-meteo " + r.status); return r.json(); });
        this.lastAlert = rainAlert(data, Date.now() / 1000, s.rainAlertMinutes, s.rainAlertThreshold);
      } catch (e) {
        console.warn("[piboard/skymap] rain alert", e);
        this.lastAlert = { state: "unknown" };
      }
      this.renderAlert();
    }

    renderAlert() {
      const a = this.lastAlert;
      const el = this.alertEl;
      if (!el) return;
      if (!a || (a.state !== "now" && a.state !== "soon") || this.ctx.settings.rainAlert === false) { el.hidden = true; return; }
      const i18n = this.ctx.i18n;
      let locale = i18n.t("clock.date.format");
      try { new Date().toLocaleTimeString(locale); } catch (e) { locale = undefined; }
      const num = (v) => Number(v).toLocaleString(locale);
      if (a.state === "now") {
        el.textContent = "☔ " + i18n.t("skymap.alert.now").replace("{mm}", num(a.mm));
      } else {
        const at = new Date(a.at * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
        const mins = Math.max(1, Math.round((a.at - Date.now() / 1000) / 60));
        el.textContent = "☔ " + i18n.t("skymap.alert.soon").replace("{time}", at).replace("{min}", mins).replace("{mm}", num(a.mm));
      }
      el.classList.toggle("psk-alert-now", a.state === "now");
      el.hidden = false;
    }

    /* ---------- Reglages / settings ---------- */
    applySettings(old, settings) {
      this.ctx.settings = settings;
      const rebuild = ["city", "basemap"].some((k) => settings[k] !== old[k]);
      if (rebuild || !this.map) { this.teardown(); this.init(); return; }
      if (this.radar) this.radar.onSettingsChanged(this.radarSettings());
      if (settings.zoom !== old.zoom || settings.homeView !== old.homeView) this.applyHome(false);
      this.syncPlanes();
      this.refreshLayerButtons();
      this.applyLock();
      this.armAutoReturn();
      if (["rainAlert", "rainAlertMinutes", "rainAlertThreshold"].some((k) => settings[k] !== old[k])) this.loadRainAlert();
      else this.renderAlert();
    }

    onSettingsChanged(settings) {
      this.applySettings(this.ctx.settings, settings);
    }

    onLangChanged() {
      if (this.radar) this.radar.onLangChanged();
      if (this.planes) this.planes.onLangChanged();
      const t = (k) => this.ctx.i18n.t(k);
      if (this.legendEl) {
        this.legendEl.innerHTML = PLANE_LEGEND.map((l) =>
          `<span class="psk-lg"><i style="background:${l.color}"></i>${t("skymap.legend." + l.key)}</span>`).join("");
      }
      if (this.ctlBox) this.ctlBox.querySelectorAll("button[data-tkey]").forEach((b) => { b.title = t(b.dataset.tkey); b.setAttribute("aria-label", t(b.dataset.tkey)); });
      this.refreshViewControl();
      this.renderAlert();
    }

    teardown() {
      this.gen++;
      clearInterval(this.alertTimer);
      clearTimeout(this.autoReturnTimer);
      clearTimeout(this.noteTimer);
      if (this.planes) { this.planes.destroy(); this.planes = null; }
      if (this.radar) { this.radar.destroy(); this.radar = null; }
      this.map = null;
    }

    destroy() { this.teardown(); }
  }

  SkymapWidget._rainAlert = rainAlert;
  window.PiBoard.registerWidget("skymap", SkymapWidget);
})();
