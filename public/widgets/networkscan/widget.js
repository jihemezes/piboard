/* PiBoard widget: network scan / analyse reseau
   Interroge /api/network-scan (endpoint du coeur PiBoard, voir
   server/networkScan.js) qui balaie le sous-reseau du Pi (ping + table
   ARP) et tente une resolution DNS inverse pour chaque hote actif.
   Affiche chaque hote au format "Nom d'hote — Adresse IP".
   Queries /api/network-scan (PiBoard core endpoint, see
   server/networkScan.js) which sweeps the Pi's subnet (ping + ARP
   table) and attempts a reverse DNS lookup for each active host.
   Displays each host as "Hostname — IP address".
   Surveillance (1.170.0) : l'utilisateur memorise les hotes presents a
   un instant T (bouton « Memoriser ») ; un hote absent de cette
   reference est ensuite signale NOUVEAU (pastille, bandeau, alerte
   plein ecran + son, webhook). Voir server/netBaseline.js.
   Surveillance (1.170.0): the user memorizes the hosts present at a
   moment T ("Memorize" button); a host missing from that reference is
   then flagged NEW (badge, banner, full-screen alert + sound,
   webhook). See server/netBaseline.js. */
(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* Variante pour les valeurs d'attribut : les guillemets doubles
     doivent etre echappes eux aussi, sinon un nom personnalise qui en
     contient tronquerait l'attribut value= (meme classe de bug que
     celui corrige dans l'editeur de rangees en v1.77).
     Variant for attribute values: double quotes must be escaped too,
     otherwise a custom name containing one would truncate the value=
     attribute (same bug class as the one fixed in the rows editor in
     v1.77). */
  function escapeHtmlAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Libelle affiche quand aucun nom d'hote n'a pu etre resolu : le
     fabricant deduit de l'adresse MAC (server/networkScan.js) vient
     completer l'indication generique, ex. "Hote inconnu (Samsung
     Electronics)" -- sans jamais remplacer un vrai nom d'hote.
     Label shown when no hostname could be resolved: the manufacturer
     deduced from the MAC address (server/networkScan.js) complements
     the generic label, e.g. "Unknown host (Samsung Electronics)" --
     never replacing a real hostname. */
  function unknownLabel(h, i18n) {
    const base = i18n.t("netscan.unknownHost");
    return h.vendor ? base + " (" + h.vendor + ")" : base;
  }

  /* 1.181.0 - Types d'appareils de la fiche / record device types */
  const TYPE_ICONS = {
    router: "📶",
    network: "🔀",
    computer: "🖥️",
    laptop: "💻",
    server: "🧰",
    nas: "🗄️",
    printer: "🖨️",
    printer3d: "🏗️",
    phone: "📱",
    tablet: "📲",
    watch: "⌚",
    tv: "📺",
    media: "🎬",
    speaker: "🔊",
    assistant: "🗣️",
    console: "🎮",
    camera: "📷",
    doorbell: "🔔",
    alarm: "🚨",
    lock: "🔐",
    light: "💡",
    plug: "🔌",
    aircon: "❄️",
    heating: "🌡️",
    shutter: "🪟",
    vacuum: "🧹",
    appliance: "🧺",
    energy: "⚡",
    car: "🚗",
    sensor: "📟",
    hub: "🏠",
    iot: "📡",
    other: "🔹"
  };
  const TYPES = Object.keys(TYPE_ICONS);

  class NetworkScanWidget {
    constructor(ctx) {
      this.ctx = ctx;
      this.timer = null;
      this.scanning = false;
      this.lastData = null; // {hosts, cidr, scannedAt} le plus recent connu / most recent known
      this.editingIndex = null; // index de la ligne en cours de renommage / row being renamed
      this.note = "";      // compte rendu du dernier export/import / last export-import report
      this.noteKind = "";  // "ok" | "err" | "" -- couleur du compte rendu / report colour
      this.view = "list";  // "list" | "log" -- journal des hotes / host journal
      this.logData = null; // dernier journal charge / last loaded journal
      this.confirm = null; // action en attente de confirmation (double touche) / action awaiting confirmation (double tap)
      this.screenSeen = null; // evenements deja annonces a l'ecran (null = 1er chargement) / events already announced on screen (null = first load)
      this.claimTried = new Set(); // evenements deja proposes au serveur pour le webhook / events already offered to the server for the webhook
      this.editingNet = false; // nom du reseau en cours de saisie / network name being typed
      this.lastNetId = null;   // reseau de la derniere analyse / last scan's network
      try { this.lastNetId = localStorage.getItem("piboard.netscan.net." + ctx.instanceId) || null; } catch (e) { /* noop */ }
    }

    async init() {
      this.renderScanning();
      await this.refresh(false);
      this.arm();
    }

    arm() {
      clearInterval(this.timer);
      const minutes = Number(this.ctx.settings.refreshMinutes) || 0;
      if (minutes > 0) {
        this.timer = setInterval(() => this.refresh(true), Math.max(5, minutes) * 60000);
      }
    }

    onSettingsChanged(settings) {
      this.ctx.settings = settings;
      this.refresh(false);
      this.arm();
    }

    onLangChanged() { this.render(); }

    buildUrl(forceRescan) {
      const s = this.ctx.settings;
      const params = [];
      if (forceRescan) params.push("rescan=1");
      if (s.subnetOverride && s.subnetOverride.trim()) params.push("cidr=" + encodeURIComponent(s.subnetOverride.trim()));
      const absent = Number(s.absentHours) || 0;
      if (absent > 0) params.push("absentHours=" + Math.min(720, absent));
      if (s.alertRandomMac === true) params.push("alertRandom=1");
      return "/api/network-scan" + (params.length ? "?" + params.join("&") : "");
    }

    async refresh(forceRescan) {
      this.scanning = true;
      this.renderScanning();
      try {
        const res = await fetch(this.buildUrl(forceRescan));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || ("status " + res.status));
        this.lastData = data;
        this.scanning = !!data.scanning;
        this.noteNetworkChange(data);
        this.render();
        this.processAlerts(data);
      } catch (e) {
        console.warn("[piboard/networkscan]", e);
        this.scanning = false;
        this.renderError(String(e.message || e));
      }
    }

    /* Affiche l'etat "analyse en cours" en conservant la derniere liste
       connue en dessous plutot que de tout effacer -- evite un flash
       vide a chaque rafraichissement automatique ou reveil de tuile.
       Shows the "scanning" state while keeping the last known list
       underneath rather than clearing everything -- avoids an empty
       flash on every auto-refresh or tile wake. */
    renderScanning() {
      if (this.lastData) { this.render(); return; }
      const i18n = this.ctx.i18n;
      this.ctx.el.innerHTML = `<div class="pw-netscan"><div class="pwn-empty">${i18n.t("netscan.scanning")}</div></div>`;
    }

    formatTime(iso) {
      try {
        const locale = this.ctx.i18n.lang === "fr" ? "fr-FR" : "en-US";
        return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
      } catch (e) {
        return "";
      }
    }

    formatDateTime(iso) {
      try {
        const locale = this.ctx.i18n.lang === "fr" ? "fr-FR" : "en-US";
        return new Date(iso).toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      } catch (e) {
        return "";
      }
    }

    /* Barre de la reference : date et taille de la reference memorisee,
       bouton pour la (re)memoriser, journal, suppression. Les actions
       destructives demandent une seconde touche (« Confirmer ? ») plutot
       qu'une boite de dialogue, que le kiosque tactile gere mal.
       Reference bar: date and size of the memorized reference, button to
       (re)memorize it, journal, deletion. Destructive actions ask for a
       second tap ("Confirm?") rather than a dialog box, which the touch
       kiosk handles poorly. */
    /* ---------- Reseau (1.181.0) ----------
       Le reseau est reconnu par la MAC de sa box (passerelle) : deux
       reseaux en 192.168.1.0/24 restent distincts. Un reseau sans nom est
       signale pour qu'on le nomme ; un changement de reseau est annonce.
       Network: recognised by its router's MAC. An unnamed network is
       flagged so it gets a name; a network change is announced. */
    noteNetworkChange(data) {
      const n = data && data.network;
      if (!n || !n.id) return;
      if (this.lastNetId && this.lastNetId !== n.id) {
        const i18n = this.ctx.i18n;
        const label = n.name || i18n.t("netscan.netUnnamed");
        this.setNote(i18n.t(n.assumed ? "netscan.netChangedAssumed" : "netscan.netChanged").replace("{name}", label), "ok");
      }
      this.lastNetId = n.id;
      try { localStorage.setItem("piboard.netscan.net." + this.ctx.instanceId, n.id); } catch (e) { /* noop */ }
    }

    networkHtml(data) {
      const i18n = this.ctx.i18n;
      const n = data.network;
      if (!n) return "";
      if (this.editingNet) {
        return `
          <div class="pwn-net pwn-editing">
            <span class="pwn-net-ico">🌐</span>
            <input type="text" class="pwn-net-input" maxlength="40" value="${escapeHtmlAttr(n.name || "")}" placeholder="${escapeHtmlAttr(i18n.t("netscan.netPlaceholder"))}">
            <button type="button" class="pwn-edit-ok" data-net="ok" title="${escapeHtmlAttr(i18n.t("netscan.save"))}">✓</button>
            <button type="button" class="pwn-edit-cancel" data-net="cancel" title="${escapeHtmlAttr(i18n.t("netscan.cancel"))}">✕</button>
          </div>`;
      }
      const gw = n.gatewayIp ? i18n.t("netscan.netGateway") + " " + n.gatewayIp : "";
      if (!n.name) {
        return `
          <div class="pwn-banner pwn-net-new">
            <span>🌐 ${escapeHtml((n.assumed ? i18n.t("netscan.netNewAssumed") : i18n.t("netscan.netNew")).replace("{gw}", n.gatewayIp || "?"))}</span>
            <button type="button" class="pwn-io-btn" data-net="edit">${escapeHtml(i18n.t("netscan.netName"))}</button>
          </div>`;
      }
      return `
          <div class="pwn-net">
            <span class="pwn-net-ico">🌐</span>
            <span class="pwn-net-name">${escapeHtml(n.name)}</span>
            ${n.assumed ? `<span class="pwn-badge pwn-badge-rnd" title="${escapeHtmlAttr(i18n.t("netscan.netAssumedTitle"))}">${escapeHtml(i18n.t("netscan.netAssumed"))}</span>` : ""}
            <span class="pwn-net-gw">${escapeHtml(gw)}</span>
            <button type="button" class="pwn-rename-btn" data-net="edit" title="${escapeHtmlAttr(i18n.t("netscan.netRename"))}">✎</button>
          </div>`;
    }

    wireNetwork() {
      const el = this.ctx.el;
      el.querySelectorAll("[data-net]").forEach((b) => {
        b.addEventListener("pointerup", (e) => {
          e.stopPropagation(); e.preventDefault();
          const act = b.dataset.net;
          if (act === "edit") {
            this.editingNet = true;
            this.render();
            const input = this.ctx.el.querySelector(".pwn-net-input");
            if (input) { input.focus(); input.select(); }
          } else if (act === "cancel") { this.editingNet = false; this.render(); }
          else if (act === "ok") this.saveNetworkName();
        });
      });
      const input = el.querySelector(".pwn-net-input");
      if (!input) return;
      ["pointerdown", "pointerup", "click"].forEach((ty) => input.addEventListener(ty, (e) => e.stopPropagation()));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); this.saveNetworkName(); }
        else if (e.key === "Escape") { e.preventDefault(); this.editingNet = false; this.render(); }
      });
    }

    async saveNetworkName() {
      const input = this.ctx.el.querySelector(".pwn-net-input");
      const n = this.lastData && this.lastData.network;
      this.editingNet = false;
      if (!input || !n) { this.render(); return; }
      try {
        await this.api("/api/network-registry/network", "POST", { id: n.id, name: input.value });
        n.name = String(input.value || "").trim() || null;
      } catch (e) { this.setNote(String(e.message || e), "err"); }
      this.render();
    }

    baselineBarHtml(data) {
      const i18n = this.ctx.i18n;
      const b = data.baseline;
      const noHost = !(data.hosts && data.hosts.length);
      const text = b
        ? i18n.t("netscan.regSummary").replace("{n}", String(b.count)).replace("{date}", this.formatDateTime(b.at))
        : i18n.t("netscan.baseNone");
      const memLabel = this.confirm === "memorize"
        ? i18n.t("netscan.baseConfirm")
        : i18n.t(b ? "netscan.baseUpdate" : "netscan.baseMemorize");
      const reset = b
        ? `<button type="button" class="pwn-io-btn${this.confirm === "reset" ? " pwn-confirm" : ""}" data-act="reset" title="${escapeHtmlAttr(i18n.t("netscan.baseResetTitle"))}">${this.confirm === "reset" ? escapeHtml(i18n.t("netscan.baseConfirm")) : "✕"}</button>`
        : "";
      return `
          <div class="pwn-base">
            <span class="pwn-base-text">${escapeHtml(text)}</span>
            <button type="button" class="pwn-io-btn pwn-mem-btn${this.confirm === "memorize" ? " pwn-confirm" : ""}" data-act="memorize" ${noHost ? "disabled" : ""} title="${escapeHtmlAttr(i18n.t("netscan.baseMemorizeTitle"))}">${escapeHtml(memLabel)}</button>
            ${b ? `<button type="button" class="pwn-io-btn" data-act="identifyall" title="${escapeHtmlAttr(i18n.t("netscan.id.allTitle"))}">🔎 ${escapeHtml(i18n.t("netscan.id.all"))}</button>` : ""}
            <button type="button" class="pwn-io-btn${this.view === "log" ? " pwn-on" : ""}" data-act="log" title="${escapeHtmlAttr(i18n.t("netscan.logTitle"))}">${escapeHtml(i18n.t(this.view === "log" ? "netscan.logBack" : "netscan.log"))}</button>
            ${reset}
          </div>`;
    }

    bannerHtml(data) {
      const i18n = this.ctx.i18n;
      const n = Number(data.newCount) || 0;
      const c = Number(data.changedCount) || 0;
      if (!n && !c) return "";
      const parts = [];
      if (n) parts.push(n + " " + i18n.t(n > 1 ? "netscan.bannerNewN" : "netscan.bannerNew1"));
      if (c) parts.push(c + " " + i18n.t(c > 1 ? "netscan.bannerChangedN" : "netscan.bannerChanged1"));
      return `
          <div class="pwn-banner">
            <span>⚠ ${escapeHtml(parts.join(" · "))}</span>
            <button type="button" class="pwn-io-btn" data-act="ackall">${escapeHtml(i18n.t("netscan.ackAll"))}</button>
          </div>`;
    }

    absentHtml(data) {
      const i18n = this.ctx.i18n;
      const list = data.absent || [];
      if (!list.length) return "";
      const h = Number(this.ctx.settings.absentHours) || 0;
      const rows = list.map((a, idx) => `
          <div class="pwn-row pwn-absent" data-aidx="${idx}">
            <span class="pwn-name">${escapeHtml(a.name)}</span>
            <span class="pwn-sep">—</span>
            <span class="pwn-ip">${escapeHtml(i18n.t("netscan.lastSeen") + " " + this.formatDateTime(a.lastSeen))}</span>
            <button type="button" class="pwn-rename-btn pwn-forget-btn" data-act="forget" title="${escapeHtmlAttr(i18n.t("netscan.forget"))}">✕</button>
          </div>`).join("");
      return `<div class="pwn-absent-title">${escapeHtml(i18n.t("netscan.absentTitle").replace("{h}", String(h)))}</div>${rows}`;
    }

    logHtml() {
      const i18n = this.ctx.i18n;
      const log = this.logData;
      if (!log) return `<div class="pwn-empty">${escapeHtml(i18n.t("netscan.scanning"))}</div>`;
      if (!log.length) return `<div class="pwn-empty">${escapeHtml(i18n.t("netscan.logEmpty"))}</div>`;
      const ICON = { new: "🆕", arrive: "➕", leave: "➖", changed: "🔁", baseline: "📌", reset: "♻️", ack: "✓", forget: "🗑", merge: "🔀" };
      return log.map((e) => {
        const label = e.type === "baseline"
          ? i18n.t("netscan.log_baseline").replace("{n}", String(e.count || 0))
          : e.type === "merge"
            ? i18n.t("netscan.log_mergeFrom").replace("{name}", e.label || "?").replace("{n}", String(e.count || 0))
            : (e.label ? e.label : "");
        return `
          <div class="pwn-row pwn-logrow">
            <span class="pwn-log-time">${escapeHtml(this.formatDateTime(e.t))}</span>
            <span class="pwn-log-icon" title="${escapeHtmlAttr(i18n.t("netscan.log_" + e.type))}">${ICON[e.type] || "•"}</span>
            <span class="pwn-name">${escapeHtml(label || i18n.t("netscan.log_" + e.type))}</span>
            <span class="pwn-ip">${escapeHtml(e.ip || "")}</span>
          </div>`;
      }).join("");
    }

    render() {
      const i18n = this.ctx.i18n;
      const data = this.lastData || { hosts: [], cidr: "", scannedAt: null };
      const hosts = data.hosts || [];

      const statusParts = [];
      if (this.scanning) statusParts.push(i18n.t("netscan.scanning"));
      else if (data.scannedAt) statusParts.push(i18n.t("netscan.lastScan") + " " + this.formatTime(data.scannedAt));
      if (data.cidr) statusParts.push(data.cidr);

      let body;
      if (this.view === "log") {
        body = this.logHtml();
      } else {
        const rows = hosts.length
          ? hosts.map((h, idx) => this.rowHtml(h, idx)).join("")
          : `<div class="pwn-empty">${this.scanning ? i18n.t("netscan.scanning") : i18n.t("netscan.empty")}</div>`;
        body = rows + this.absentHtml(data);
      }

      this.ctx.el.innerHTML = `
        <div class="pw-netscan">
          <div class="pwn-head">
            <span class="pwn-count">${hosts.length ? hosts.length + " " + i18n.t(hosts.length > 1 ? "netscan.hostsPlural" : "netscan.hostsSingular") : ""}</span>
            <button type="button" class="pwn-io-btn" data-io="export" title="${escapeHtmlAttr(i18n.t("netscan.exportTitle"))}">${i18n.t("netscan.export")}</button>
            <button type="button" class="pwn-io-btn" data-io="import" title="${escapeHtmlAttr(i18n.t("netscan.importTitle"))}">${i18n.t("netscan.import")}</button>
            <button type="button" class="pwn-io-btn" data-io="regexport" title="${escapeHtmlAttr(i18n.t("netscan.regExportTitle"))}">${i18n.t("netscan.regExport")}</button>
            <button type="button" class="pwn-io-btn" data-io="regmerge" title="${escapeHtmlAttr(i18n.t("netscan.regMergeTitle"))}">${i18n.t("netscan.regMerge")}</button>
            <button type="button" class="pwn-scan-btn" ${this.scanning ? "disabled" : ""}>${this.scanning ? i18n.t("netscan.scanning") : i18n.t("netscan.scanNow")}</button>
          </div>
          <div class="pwn-status">${escapeHtml(statusParts.join(" · "))}</div>
          ${this.networkHtml(data)}
          ${this.baselineBarHtml(data)}
          ${this.bannerHtml(data)}
          <div class="pwn-note${this.noteKind ? " pwn-note-" + this.noteKind : ""}">${escapeHtml(this.note || "")}</div>
          <div class="pwn-list">${body}</div>
        </div>`;
      this.wireScanButton();
      this.wireIoButtons();
      this.wireActions();
      this.wireRows();
      this.wireNetwork();
    }

    /* Nom affiche pour un hote : le nom personnalise s'il existe, sinon
       le nom detecte, sinon le libelle "Hote inconnu (fabricant)".
       Name shown for a host: the custom name if any, otherwise the
       detected one, otherwise the "Unknown host (vendor)" label. */
    displayName(h) {
      return h.alias || h.hostname || unknownLabel(h, this.ctx.i18n);
    }

    /* Une ligne, en mode lecture ou en mode edition. L'index sert de
       reference stable entre le DOM et this.lastData.hosts -- on ne met
       pas la MAC dans le DOM, elle n'a pas a etre exposee la.
       One row, in read or edit mode. The index is the stable reference
       between the DOM and this.lastData.hosts -- the MAC is not put in
       the DOM, it has no business being exposed there. */
    rowHtml(h, idx) {
      const i18n = this.ctx.i18n;
      if (this.editingIndex === idx) {
        const current = h.alias || h.hostname || "";
        return `
          <div class="pwn-row pwn-editing" data-idx="${idx}">
            <input type="text" class="pwn-edit-input" maxlength="40"
                   value="${escapeHtmlAttr(current)}"
                   placeholder="${escapeHtmlAttr(i18n.t("netscan.namePlaceholder"))}">
            <button type="button" class="pwn-edit-ok" title="${escapeHtmlAttr(i18n.t("netscan.save"))}">✓</button>
            <button type="button" class="pwn-edit-cancel" title="${escapeHtmlAttr(i18n.t("netscan.cancel"))}">✕</button>
          </div>`;
      }
      // Le nom detecte est rappele en second plan quand un nom
      // personnalise le remplace, pour garder la correspondance avec ce
      // que renvoie le reseau. The detected name is recalled as
      // secondary info when a custom name replaces it, to keep the
      // mapping with what the network reports.
      const orig = h.alias && h.hostname ? `<span class="pwn-orig">${escapeHtml(h.hostname)}</span>` : "";
      // Pastilles de surveillance : NOUVEAU, MAC aleatoire, modifie.
      // Surveillance badges: NEW, random MAC, changed.
      let badges = "";
      let ack = "";
      if (h.status === "new") {
        badges += `<span class="pwn-badge pwn-badge-new">${escapeHtml(i18n.t("netscan.badgeNew"))}</span>`;
        if (h.randomMac) badges += `<span class="pwn-badge pwn-badge-rnd" title="${escapeHtmlAttr(i18n.t("netscan.badgeRandomTitle"))}">${escapeHtml(i18n.t("netscan.badgeRandom"))}</span>`;
      }
      if (h.changed) {
        const was = [h.changed.fromIp, h.changed.fromHostname].filter(Boolean).join(" / ");
        badges += `<span class="pwn-badge pwn-badge-chg" title="${escapeHtmlAttr(i18n.t("netscan.changedTitle") + " " + was)}">${escapeHtml(i18n.t("netscan.badgeChanged"))}</span>`;
      }
      if (h.status === "new" || h.changed) {
        ack = `<button type="button" class="pwn-rename-btn pwn-ack-btn" data-act="ack" title="${escapeHtmlAttr(i18n.t("netscan.ack"))}">✓</button>`;
      }
      // Fiche du referentiel : icone du type, proprietaire, confiance (1.181.0)
      // Registry record: type icon, owner, trusted
      const reg = h.reg || null;
      const icon = reg && reg.type && TYPE_ICONS[reg.type]
        ? `<span class="pwn-type" title="${escapeHtmlAttr(i18n.t("netscan.type." + reg.type))}">${TYPE_ICONS[reg.type]}</span>` : "";
      const owner = reg && reg.owner ? `<span class="pwn-owner">${escapeHtml(reg.owner)}</span>` : "";
      const trusted = reg && reg.trusted ? `<span class="pwn-trusted" title="${escapeHtmlAttr(i18n.t("netscan.trustedTitle"))}">🛡</span>` : "";
      return `
        <div class="pwn-row${h.isSelf ? " pwn-self" : ""}${h.alias ? " pwn-aliased" : ""}${h.status === "new" ? " pwn-new" : ""}${h.changed ? " pwn-changed" : ""}" data-idx="${idx}">
          ${icon}<span class="pwn-name">${escapeHtml(this.displayName(h))}</span>${trusted}${owner}
          ${badges}
          ${orig}
          <span class="pwn-sep">—</span>
          <span class="pwn-ip">${escapeHtml(h.ip)}</span>
          ${ack}
          <button type="button" class="pwn-rename-btn" title="${escapeHtmlAttr(this.ctx.i18n.t("netscan.rename"))}">✎</button>
        </div>`;
    }

    wireRows() {
      const el = this.ctx.el;
      /* Fenetre « hote » (1.174.0) : un appui sur la ligne, hors de ses
         boutons, l'ouvre. Un glissement (defilement de la liste au doigt)
         ne l'ouvre pas. Host window: a tap on the row, outside its
         buttons, opens it; a drag (scrolling the list) does not. */
      el.querySelectorAll(".pwn-row[data-idx]:not(.pwn-editing), .pwn-row[data-aidx]").forEach((row) => {
        let start = null;
        row.addEventListener("pointerdown", (e) => { start = { x: e.clientX || 0, y: e.clientY || 0 }; });
        row.addEventListener("pointerup", (e) => {
          if (e.target && e.target.closest && e.target.closest("button, input, a")) return;
          const moved = start ? Math.abs((e.clientX || 0) - start.x) + Math.abs((e.clientY || 0) - start.y) : 0;
          start = null;
          if (moved > 12) return;
          if (document.body.classList.contains("editing")) return;
          e.stopPropagation();
          const data = this.lastData || {};
          const host = row.dataset.aidx != null
            ? Object.assign({ absent: true }, (data.absent || [])[Number(row.dataset.aidx)])
            : (data.hosts || [])[Number(row.dataset.idx)];
          if (host && host.ip) this.openHost(host);
        });
      });
      // pointerup plutot que click : sur l'ecran tactile du kiosque, le
      // click peut etre absorbe par les couches sous-jacentes (meme
      // constat que sur les autres tuiles tactiles du projet).
      // pointerup rather than click: on the kiosk touchscreen, click
      // can be swallowed by underlying layers (same finding as on the
      // project's other touch tiles).
      el.querySelectorAll(".pwn-rename-btn:not([data-act]):not([data-net])").forEach((btn) => {
        btn.addEventListener("pointerup", (e) => {
          e.stopPropagation();
          e.preventDefault();
          const row = btn.closest(".pwn-row");
          this.editingIndex = Number(row && row.dataset.idx);
          this.render();
          const input = this.ctx.el.querySelector(".pwn-edit-input");
          if (input) { input.focus(); input.select(); }
        });
      });

      const input = el.querySelector(".pwn-edit-input");
      if (!input) return;
      // stopPropagation() sur les evenements de saisie : en mode
      // edition du tableau, un clic sur la tuile rouvrirait ses
      // reglages. stopPropagation() on input events: in board edit
      // mode, a click on the tile would reopen its settings.
      ["pointerdown", "pointerup", "click"].forEach((type) => {
        input.addEventListener(type, (e) => e.stopPropagation());
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); this.commitEdit(input.value); }
        else if (e.key === "Escape") { e.preventDefault(); this.cancelEdit(); }
      });
      const ok = el.querySelector(".pwn-edit-ok");
      if (ok) ok.addEventListener("pointerup", (e) => {
        e.stopPropagation(); e.preventDefault(); this.commitEdit(input.value);
      });
      const cancel = el.querySelector(".pwn-edit-cancel");
      if (cancel) cancel.addEventListener("pointerup", (e) => {
        e.stopPropagation(); e.preventDefault(); this.cancelEdit();
      });
    }

    cancelEdit() {
      this.editingIndex = null;
      this.render();
    }

    /* Enregistre le nom cote serveur (data/netHosts.json). Un champ
       vide supprime le nom personnalise et redonne le nom detecte.
       L'affichage est mis a jour localement sans relancer d'analyse.
       Saves the name server-side (data/netHosts.json). An empty field
       removes the custom name and restores the detected one. The
       display is updated locally without re-running a scan. */
    async commitEdit(value) {
      const idx = this.editingIndex;
      const hosts = (this.lastData && this.lastData.hosts) || [];
      const host = hosts[idx];
      this.editingIndex = null;
      if (!host) { this.render(); return; }
      const name = String(value || "").trim().slice(0, 40);
      try {
        const res = await fetch("/api/network-hosts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mac: host.mac || null, ip: host.ip, name })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || ("status " + res.status));
        host.alias = name || null;
      } catch (e) {
        console.warn("[piboard/networkscan] rename", e);
      }
      this.render();
    }

    /* ---------- Reference des hotes : actions ----------
       Boutons a attribut data-act, relies apres chaque rendu. pointerup
       et stopPropagation() : meme raison que les autres boutons de la
       tuile (ecran tactile, mode edition du tableau).
       Host reference: actions. Buttons with a data-act attribute, wired
       after every render. pointerup and stopPropagation(): same reason
       as the tile's other buttons (touchscreen, board edit mode). */
    wireActions() {
      this.ctx.el.querySelectorAll("[data-act]").forEach((btn) => {
        btn.addEventListener("pointerup", (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (btn.disabled) return;
          const row = btn.closest(".pwn-row");
          this.runAction(btn.dataset.act, row);
        });
      });
    }

    async api(url, method, body) {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || ("status " + res.status));
      return out;
    }

    /* Double touche : la 1re arme l'action (« Confirmer ? »), la 2nde, dans
       les 4 secondes, l'execute. Double tap: the 1st arms the action
       ("Confirm?"), the 2nd, within 4 seconds, runs it. */
    armed(act) {
      if (this.confirm === act) { this.confirm = null; clearTimeout(this.confirmTimer); return true; }
      this.confirm = act;
      this.render();
      clearTimeout(this.confirmTimer);
      this.confirmTimer = setTimeout(() => { this.confirm = null; this.render(); }, 4000);
      return false;
    }

    async runAction(act, row) {
      const i18n = this.ctx.i18n;
      const data = this.lastData || {};
      try {
        if (act === "identifyall") { this.identifyAll(); return; }
        if (act === "log") {
          this.view = this.view === "log" ? "list" : "log";
          this.logData = null;
          this.render();
          if (this.view === "log") await this.loadLog();
          return;
        }
        if (act === "memorize") {
          // 1.181.0 : cumulatif, plus rien a confirmer. Cumulative, nothing to confirm.
          const out = await this.api("/api/network-baseline/memorize", "POST", {});
          this.screenSeen = null;
          this.claimTried.clear();
          this.setNote(i18n.t("netscan.regDone").replace("{a}", String(out.added || 0)).replace("{n}", String(out.baseline.count)), "ok");
          await this.refresh(false);
          return;
        }
        if (act === "reset") {
          if (!this.armed("reset")) return;
          await this.api("/api/network-baseline", "DELETE");
          this.claimTried.clear();
          this.setNote(i18n.t("netscan.baseResetDone"), "ok");
          await this.refresh(false);
          return;
        }
        if (act === "ack" || act === "ackall") {
          const hosts = data.hosts || [];
          const keys = act === "ackall"
            ? hosts.filter((h) => h.status === "new" || h.changed).map((h) => h.key)
            : [hosts[Number(row && row.dataset.idx)] && hosts[Number(row.dataset.idx)].key];
          const clean = keys.filter(Boolean);
          if (!clean.length) return;
          await this.api("/api/network-baseline/ack", "POST", { keys: clean });
          await this.refresh(false);
          return;
        }
        if (act === "forget") {
          const a = (data.absent || [])[Number(row && row.dataset.aidx)];
          if (!a) return;
          await this.api("/api/network-baseline/forget", "POST", { keys: [a.key] });
          await this.refresh(false);
        }
      } catch (e) {
        console.warn("[piboard/networkscan] action", act, e);
        const msg = /no scan yet/.test(String(e.message)) ? i18n.t("netscan.baseNoScan") : String(e.message || e);
        this.setNote(msg, "err");
      }
    }

    async loadLog() {
      try {
        const out = await this.api("/api/network-baseline?limit=100", "GET");
        this.logData = out.log || [];
      } catch (e) {
        this.logData = [];
      }
      if (this.view === "log") this.render();
    }

    /* ---------- Alertes ----------
       Trois evenements : « new » (hote absent de la reference),
       « changed » (IP ou nom d'un appareil connu modifie), « absent »
       (appareil connu non vu depuis N heures). Alerte a l'ecran : une
       seule fois par evenement et par ecran. Au tout premier chargement,
       seuls les evenements de moins de 3 minutes alertent : un hote
       arrive hier et deja connu ne doit pas faire clignoter l'ecran
       parce que le tableau vient de redemarrer. Webhook : l'evenement
       est revendique aupres du serveur, qui ne l'accorde qu'une fois,
       meme si le Pi et le Mac affichent tous deux la tuile.
       Alerts. Three events: "new" (host missing from the reference),
       "changed" (a known device's IP or name changed), "absent" (known
       device not seen for N hours). On-screen alert: once per event and
       per screen. On the very first load, only events under 3 minutes
       old alert: a host that arrived yesterday and is already known must
       not flash the screen because the board just restarted. Webhook:
       the event is claimed from the server, which grants it only once,
       even if the Pi and the Mac both display the tile. */
    collectEvents(data) {
      const s = this.ctx.settings;
      const events = [];
      (data.hosts || []).forEach((h) => {
        if (h.status === "new" && h.alert && h.eventId) {
          events.push({ id: h.eventId, kind: "new", name: this.displayName(h), ip: h.ip, mac: h.mac, vendor: h.vendor, ts: h.firstSeen });
        } else if (h.status === "known" && h.changed && s.alertChanges !== false && h.eventId) {
          events.push({ id: h.eventId, kind: "changed", name: this.displayName(h), ip: h.ip, mac: h.mac, vendor: h.vendor, ts: h.changed.at });
        }
      });
      if ((Number(s.absentHours) || 0) > 0) {
        (data.absent || []).forEach((a) => {
          events.push({ id: a.eventId, kind: "absent", name: a.name, ip: a.ip, mac: a.mac, vendor: a.vendor, ts: null, last: a.lastSeen });
        });
      }
      return events;
    }

    processAlerts(data) {
      const s = this.ctx.settings;
      const events = this.collectEvents(data);
      const first = this.screenSeen === null;
      if (first) this.screenSeen = new Set();
      const fresh = events.filter((e) => !this.screenSeen.has(e.id));
      events.forEach((e) => this.screenSeen.add(e.id));

      const recent = (e) => e.ts && (Date.now() - new Date(e.ts).getTime()) < 180000;
      const toScreen = fresh.filter((e) => !first || recent(e));
      const wantsFlash = s.alertFlash !== false;
      const wantsSound = s.alertSound !== false;
      if (toScreen.length && (wantsFlash || wantsSound) && this.ctx.api && this.ctx.api.startAlert) {
        this.ctx.api.startAlert({
          flash: wantsFlash,
          soundName: wantsSound ? (s.soundChoice || "beep-double") : null,
          durationMs: Math.max(1, Number(s.alertDurationSeconds) || 15) * 1000
        });
      }

      if (s.notifyUrl && String(s.notifyUrl).trim()) {
        const todo = events.filter((e) => !this.claimTried.has(e.id));
        todo.forEach((e) => this.claimTried.add(e.id));
        if (todo.length) this.sendNotifications(todo);
      }
    }

    fillTemplate(text, e) {
      const details = [e.ip, e.mac, e.vendor].filter(Boolean).join(", ");
      return String(text)
        .replace(/\{name\}/g, e.name || "")
        .replace(/\{ip\}/g, e.ip || "")
        .replace(/\{mac\}/g, e.mac || "")
        .replace(/\{vendor\}/g, e.vendor || "")
        .replace(/\{details\}/g, details)
        .replace(/\{event\}/g, e.kind)
        .replace(/\{last\}/g, e.last ? this.formatDateTime(e.last) : "");
    }

    async sendNotifications(list) {
      const s = this.ctx.settings;
      try {
        const out = await this.api("/api/network-baseline/claim", "POST", { ids: list.map((e) => e.id) });
        const granted = new Set(out.granted || []);
        const i18n = this.ctx.i18n;
        list.filter((e) => granted.has(e.id)).forEach((e) => {
          const tpl = (s.notifyMessage && String(s.notifyMessage).trim())
            || i18n.t(e.kind === "new" ? "netscan.msgNew" : e.kind === "changed" ? "netscan.msgChanged" : "netscan.msgAbsent");
          const message = this.fillTemplate(tpl, e).replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();
          const url = String(s.notifyUrl).includes("{message}")
            ? String(s.notifyUrl).replace(/\{message\}/g, encodeURIComponent(message))
            : s.notifyUrl;
          this.ctx.api.notify(url, s.notifyMethod, message);
        });
      } catch (e) {
        console.warn("[piboard/networkscan] claim", e);
      }
    }

    renderError(message) {
      const i18n = this.ctx.i18n;
      this.ctx.el.innerHTML = `
        <div class="pw-netscan">
          <div class="pwn-head">
            <span class="pwn-count"></span>
            <button type="button" class="pwn-scan-btn">${i18n.t("netscan.scanNow")}</button>
          </div>
          <div class="pwn-empty pwn-err">${i18n.t("netscan.error")} ${escapeHtml(message)}</div>
        </div>`;
      this.wireScanButton();
    }

    /* ---------- Export / import de la table des noms ----------
       Les noms donnes aux appareils sont une saisie longue et
       fastidieuse : ces deux boutons la rendent transportable d'un
       PiBoard a l'autre, et relisible dans un tableur. Le format et ses
       choix sont decrits dans server/netHosts.js.
       Export / import of the names table. The names given to devices
       are long, tedious typing: these two buttons make it portable from
       one PiBoard to another, and readable in a spreadsheet. The format
       and its choices are described in server/netHosts.js. */
    setNote(text, kind) {
      this.note = text || "";
      this.noteKind = kind || "";
      const el = this.ctx.el.querySelector(".pwn-note");
      if (el) {
        el.textContent = this.note;
        el.className = "pwn-note" + (this.noteKind ? " pwn-note-" + this.noteKind : "");
      }
      // Le compte rendu s'efface tout seul : il renseigne sur une action
      // ponctuelle et n'a pas a occuper durablement une tuile dont la
      // place est comptee.
      // The report clears itself: it informs about a one-off action and
      // has no business permanently occupying a tile where space is
      // tight.
      clearTimeout(this.noteTimer);
      if (this.note) this.noteTimer = setTimeout(() => this.setNote(""), 12000);
    }

    wireIoButtons() {
      this.ctx.el.querySelectorAll(".pwn-io-btn[data-io]").forEach((btn) => {
        // pointerup et stopPropagation() : meme raison que les autres
        // boutons de la tuile (ecran tactile, mode edition du tableau).
        // pointerup and stopPropagation(): same reason as the tile's
        // other buttons (touchscreen, board edit mode).
        btn.addEventListener("pointerup", (e) => {
          e.stopPropagation();
          e.preventDefault();
          const io = btn.dataset.io;
          if (io === "export") this.exportCsv();
          else if (io === "regexport") this.exportRegistry();
          else if (io === "regmerge") this.pickMergeFile();
          else this.pickImportFile();
        });
      });
    }

    exportCsv() {
      const dialect = this.ctx.settings.csvDialect === "international" ? "international" : "french";
      // Navigation simple : le serveur pose deja Content-Disposition.
      // Plain navigation: the server already sets Content-Disposition.
      window.open("/api/network-hosts/export.csv?dialect=" + dialect, "_blank");
    }

    /* Le fichier est lu par le navigateur puis poste en texte brut :
       PiBoard n'embarque pas d'analyseur multipart, et cette voie evite
       d'en ajouter un pour un seul usage. Le champ de fichier est cree
       a la volee et jamais insere dans la tuile -- un input visible y
       serait a la fois encombrant et cliquable par megarde en mode
       edition.
       The file is read by the browser then posted as plain text:
       PiBoard embeds no multipart parser, and this route avoids adding
       one for a single use. The file field is created on the fly and
       never inserted into the tile -- a visible input would be both
       bulky and clickable by accident in edit mode. */
    pickImportFile() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,text/csv,text/plain";
      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        if (file) await this.importCsv(file);
      });
      input.click();
    }

    async importCsv(file) {
      const i18n = this.ctx.i18n;
      this.setNote(i18n.t("netscan.importing"));
      try {
        const text = await file.text();
        const res = await fetch("/api/network-hosts/import", {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: text
        });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error || ("status " + res.status));
        const parts = [
          out.added + " " + i18n.t("netscan.importAdded"),
          out.updated + " " + i18n.t("netscan.importUpdated")
        ];
        if (out.skipped) parts.push(out.skipped + " " + i18n.t("netscan.importSkipped"));
        this.setNote(parts.join(" · "), "ok");
        // Une analyse n'est pas necessaire : les noms importes
        // s'appliquent aux hotes deja affiches, et le serveur les
        // renvoie a la prochaine lecture. On rafraichit sans relancer
        // de balayage, donc sans les dix a vingt secondes d'attente.
        // No scan is needed: imported names apply to the hosts already
        // displayed, and the server returns them on the next read. We
        // refresh without starting a sweep, hence without the ten to
        // twenty seconds' wait.
        await this.refresh(false);
      } catch (e) {
        console.warn("[piboard/networkscan] import", e);
        this.setNote(i18n.t("netscan.importFailed") + " " + String(e.message || e), "err");
      }
    }

    wireScanButton() {
      const btn = this.ctx.el.querySelector(".pwn-scan-btn");
      if (!btn) return;
      // stopPropagation() : meme raison que le bouton de gestion du
      // diaporama -- en mode edition, un clic sur la tuile rouvrirait ses
      // reglages a la place de lancer l'analyse.
      // stopPropagation(): same reason as the Slideshow manage button --
      // in edit mode, a click on the tile would reopen its settings
      // instead of starting the scan.
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!this.scanning) this.refresh(true);
      });
    }

    /* ====================================================================
       FENETRE D'UN HOTE (1.174.0) : informations, tests (ping, ports,
       traceroute, noms, ARP), surveillance, interface web, reveil reseau,
       copie de l'IP / de la MAC. Posee sur <body> : une tuile est trop
       petite, et un element `fixed` dans la grille serait mal place.
       HOST WINDOW: info, tests, monitoring, web UI, Wake-on-LAN, copy.
       ==================================================================== */
    openHost(h) {
      this.closeHost();
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const esc = escapeHtml, attr = escapeHtmlAttr;
      const mac = h.mac || "";
      const first = mac ? parseInt(mac.replace(/[^0-9a-f]/gi, "").slice(0, 2), 16) : NaN;
      const macKind = !mac ? "—" : (first & 2 ? t("macLocal") : t("macGlobal"));
      const name = h.absent ? h.name : this.displayName(h);
      const back = document.createElement("div");
      back.className = "pwn-hw-back";
      back.innerHTML = `
        <div class="pwn-hw" role="dialog" aria-modal="true" aria-label="${attr(name)}">
          <div class="pwn-hw-head">
            <div class="pwn-hw-title"><b>${esc(name)}</b><span>${esc(h.ip)}${mac ? " · " + esc(mac) : ""}</span></div>
            <button type="button" class="pwn-hw-x" data-hw="close" aria-label="${attr(t("close"))}">✕</button>
          </div>
          <div class="pwn-hw-info">
            <div><span>${esc(t("ip"))}</span><b>${esc(h.ip)}</b><button type="button" class="pwn-hw-mini" data-hw="copyip">${esc(t("copy"))}</button></div>
            <div><span>${esc(t("mac"))}</span><b>${esc(mac || "—")}</b>${mac ? `<button type="button" class="pwn-hw-mini" data-hw="copymac">${esc(t("copy"))}</button>` : ""}</div>
            <div><span>${esc(t("vendor"))}</span><b>${esc(h.vendor || "—")}</b></div>
            <div><span>${esc(t("macKind"))}</span><b>${esc(macKind)}</b></div>
            <div><span>${esc(t("hostname"))}</span><b>${esc(h.hostname || "—")}</b></div>
            <div><span>${esc(t("state"))}</span><b>${esc(h.absent ? t("stateAbsent") : h.isSelf ? t("stateSelf") : h.status === "new" ? t("stateNew") : t("statePresent"))}</b></div>
          </div>
          ${this.recordHtml(h)}
          <div class="pwn-hw-acts">
            <button type="button" class="pwn-hw-btn" data-hw="ping">${esc(t("ping"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="ports">${esc(t("ports"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="trace">${esc(t("trace"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="names">${esc(t("names"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="arp">${esc(t("arp"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="watch">${esc(t("watch"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="web">${esc(t("web"))}</button>
            <button type="button" class="pwn-hw-btn" data-hw="wol"${mac && !h.isSelf ? "" : " disabled"}>${esc(t("wol"))}</button>
            <button type="button" class="pwn-hw-btn pwn-hw-id" data-hw="identify"${h.isSelf ? " disabled" : ""}>🔎 ${esc(t("identify"))}</button>
          </div>
          <div class="pwn-hw-portsline">
            <span>${esc(t("scope"))}</span>
            <span class="pwn-hw-scope" role="radiogroup">
              <label><input type="radio" name="pwn-scope" value="quick" checked> ${esc(t("scopeQuick"))}</label>
              <label><input type="radio" name="pwn-scope" value="extended"> ${esc(t("scopeExtended"))}</label>
              <label><input type="radio" name="pwn-scope" value="full"> ${esc(t("scopeFull"))}</label>
            </span>
          </div>
          <label class="pwn-hw-portsline"><span>${esc(t("portsExtra"))}</span><input type="text" class="pwn-hw-ports" placeholder="8888, 10000-10010" autocomplete="off" spellcheck="false"></label>
          <div class="pwn-hw-results"></div>
        </div>`;
      document.body.appendChild(back);
      this.hw = { back, host: h, web: "http://" + h.ip + "/", watch: null };
      const box = back.querySelector(".pwn-hw");
      ["pointerdown", "pointerup", "click", "keydown", "contextmenu"].forEach((ty) => box.addEventListener(ty, (e) => e.stopPropagation()));
      back.addEventListener("pointerup", (e) => { if (e.target === back) this.closeHost(); });
      box.querySelectorAll("[data-hw]").forEach((b) => b.addEventListener("pointerup", (e) => {
        e.preventDefault();
        if (b.disabled) return;
        this.hostAction(b.dataset.hw, b);
      }));
      box.querySelectorAll("button[data-hw]").forEach((b) => b.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.hostAction(b.dataset.hw, b); }
      }));
      this.hwKey = (e) => { if (e.key === "Escape") this.closeHost(); };
      document.addEventListener("keydown", this.hwKey);
      const firstBtn = box.querySelector('[data-hw="ping"]');
      if (firstBtn && firstBtn.focus) firstBtn.focus();
    }

    /* ---------- Identifier (1.183.0) / identify ----------
       Le serveur rassemble des indices (noms, ports caracteristiques, pages
       web, API locales, annonces UPnP) et propose un type et un nom. Rien
       n'est applique sans validation.
       The server gathers clues and proposes a type and a name. Nothing is
       applied without confirmation. */
    typeLabel(type) {
      return type ? (TYPE_ICONS[type] || "") + " " + this.ctx.i18n.t("netscan.type." + type) : this.ctx.i18n.t("netscan.id.unknown");
    }

    clueText(e) {
      let txt = this.ctx.i18n.t("netscan.id." + e.key);
      for (const [k, v] of Object.entries(e.vars || {})) txt = txt.split("{" + k + "}").join(String(v));
      return txt;
    }

    async identifyCall(h) {
      const r = await fetch("/api/net-tools/identify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: h.ip, mac: h.mac || null, vendor: h.vendor || null, hostname: h.hostname || null })
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || ("status " + r.status));
      return out;
    }

    async identifyHost(btn) {
      const h = this.hw && this.hw.host;
      if (!h) return;
      const i18n = this.ctx.i18n;
      const t = (k) => i18n.t("netscan.id." + k);
      const body = this.hwCard("identify", "🔎 " + t("title"));
      body.innerHTML = `<div class="pwn-hw-wait">${escapeHtml(t("running"))}</div>`;
      if (btn) btn.disabled = true;
      try {
        const res = await this.identifyCall(h);
        if (!this.hw || this.hw.host !== h) return;
        this.hw.identify = res;
        body.innerHTML = this.identifyHtml(res, h);
        // Bouton cree apres l'ouverture : on le relie ici. Button created after opening: wired here.
        const ap = body.querySelector("[data-hw='idapply']");
        if (ap) ap.addEventListener("pointerup", (e) => { e.preventDefault(); if (!ap.disabled) this.applyIdentify(ap); });
      } catch (e) {
        body.innerHTML = `<div class="pwn-hw-err">${escapeHtml(t("failed") + " " + String(e.message || e))}</div>`;
      } finally { if (btn) btn.disabled = false; }
    }

    identifyHtml(res, h) {
      const i18n = this.ctx.i18n;
      const t = (k) => i18n.t("netscan.id." + k);
      const esc = escapeHtml, attr = escapeHtmlAttr;
      const conf = res.confidence || 0;
      const level = conf >= 80 ? "high" : conf >= 55 ? "mid" : "low";
      const head = res.type
        ? `<div class="pwn-id-best"><b>${esc(this.typeLabel(res.type))}</b>${res.model ? " · " + esc(res.model) : ""} <span class="pwn-id-conf pwn-id-${level}">${esc(t("confidence").replace("{n}", String(conf)))}</span></div>`
        : `<div class="pwn-id-best">${esc(t("nothing"))}</div>`;
      const alts = (res.alternatives || []).length
        ? `<div class="pwn-hw-muted">${esc(t("alternatives"))} ${res.alternatives.map((a) => esc(this.typeLabel(a.type) + " (" + a.confidence + " %)")).join(", ")}</div>` : "";
      const clues = (res.evidence || []).length
        ? `<ul class="pwn-id-clues">${res.evidence.map((e) => `<li>${e.type ? `<span class="pwn-id-ct">${TYPE_ICONS[e.type] || "•"}</span>` : "<span class=\"pwn-id-ct\">ℹ︎</span>"} ${esc(this.clueText(e))}</li>`).join("")}</ul>`
        : `<div class="pwn-hw-muted">${esc(t("noClue"))}</div>`;
      if (!res.type || !res.key) return head + alts + clues;
      const hasName = !!h.alias;
      const opts = TYPES.map((ty) => `<option value="${ty}"${ty === res.type ? " selected" : ""}>${TYPE_ICONS[ty]} ${esc(i18n.t("netscan.type." + ty))}</option>`).join("");
      return head + alts + clues + `
          <div class="pwn-id-apply">
            <label><input type="checkbox" class="pwn-id-usetype" checked> ${esc(t("applyType"))} <select class="pwn-id-type">${opts}</select></label>
            ${res.suggestedName ? `<label><input type="checkbox" class="pwn-id-usename"${hasName ? "" : " checked"}> ${esc(t(hasName ? "applyNameReplace" : "applyName"))} <input type="text" class="pwn-id-name" maxlength="40" value="${attr(res.suggestedName)}"></label>` : ""}
            <button type="button" class="pwn-hw-btn on" data-hw="idapply">${esc(t(res.inRegistry ? "apply" : "addAndApply"))}</button>
          </div>`;
    }

    /* Applique un resultat : ajout au referentiel si besoin, type, nom.
       Applies a result: add to the registry if needed, type, name. */
    async applyResult(host, res, type, name) {
      if (!res.inRegistry) await this.api("/api/network-baseline/ack", "POST", { keys: [res.key] });
      if (type) await this.api("/api/network-registry/device", "POST", { key: res.key, fields: { type } });
      if (name) await this.api("/api/network-hosts", "POST", { mac: host.mac || null, ip: host.ip, name });
    }

    async applyIdentify(btn) {
      const h = this.hw && this.hw.host;
      const res = this.hw && this.hw.identify;
      if (!h || !res) return;
      const box = this.hw.back;
      const t = (k) => this.ctx.i18n.t("netscan.id." + k);
      const useType = box.querySelector(".pwn-id-usetype");
      const useName = box.querySelector(".pwn-id-usename");
      const type = useType && useType.checked ? box.querySelector(".pwn-id-type").value : null;
      const name = useName && useName.checked ? String(box.querySelector(".pwn-id-name").value || "").trim().slice(0, 40) : null;
      if (!type && !name) return;
      try {
        if (btn) btn.disabled = true;
        await this.applyResult(h, res, type, name);
        res.inRegistry = true;
        if (btn) btn.textContent = t("applied");
        await this.refresh(false);
      } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = t("failed") + " " + String(e.message || e); }
      }
    }

    /* Identification en serie des appareils du referentiel sans type.
       Batch identification of registry devices without a type. */
    async identifyAll() {
      const i18n = this.ctx.i18n;
      const t = (k) => i18n.t("netscan.id." + k);
      const esc = escapeHtml, attr = escapeHtmlAttr;
      const hosts = ((this.lastData && this.lastData.hosts) || []).filter((h) => !h.isSelf && h.status === "known" && h.mac && !(h.reg && h.reg.type));
      if (!hosts.length) { this.setNote(t("allTyped"), "ok"); return; }
      this.closeBatch();
      const back = document.createElement("div");
      back.className = "pwn-hw-back";
      back.innerHTML = `
        <div class="pwn-hw pwn-idb" role="dialog" aria-modal="true" aria-label="${attr(t("allTitleWin"))}">
          <div class="pwn-hw-head">
            <div class="pwn-hw-title"><b>🔎 ${esc(t("allTitleWin"))}</b><span class="pwn-idb-prog">0 / ${hosts.length}</span></div>
            <button type="button" class="pwn-hw-x" data-idb="close" aria-label="${attr(t("close"))}">✕</button>
          </div>
          <div class="pwn-hw-muted">${esc(t("allHint"))}</div>
          <div class="pwn-hw-prog"><div style="width:0%"></div></div>
          <div class="pwn-idb-list"></div>
          <div class="pwn-mg-acts">
            <button type="button" class="pwn-hw-btn" data-idb="stop">${esc(t("stop"))}</button>
            <button type="button" class="pwn-hw-btn on" data-idb="apply" disabled>${esc(t("applySel"))}</button>
          </div>
        </div>`;
      document.body.appendChild(back);
      const box = back.querySelector(".pwn-hw");
      ["pointerdown", "pointerup", "click", "keydown", "contextmenu"].forEach((ty) => box.addEventListener(ty, (e) => e.stopPropagation()));
      const batch = { back, stopped: false, items: [] };
      this.idb = batch;
      box.querySelectorAll("button[data-idb]").forEach((b) => b.addEventListener("pointerup", (e) => {
        e.preventDefault();
        if (b.disabled) return;
        if (b.dataset.idb === "close") this.closeBatch();
        else if (b.dataset.idb === "stop") { batch.stopped = true; b.disabled = true; }
        else this.applyBatch(b);
      }));
      this.idbKey = (e) => { if (e.key === "Escape") this.closeBatch(); };
      document.addEventListener("keydown", this.idbKey);
      const list = box.querySelector(".pwn-idb-list");
      const prog = box.querySelector(".pwn-idb-prog");
      const bar = box.querySelector(".pwn-hw-prog > div");
      for (let k = 0; k < hosts.length; k++) {
        if (batch.stopped || this.idb !== batch) break;
        const h = hosts[k];
        let res = null;
        try { res = await this.identifyCall(h); } catch (e) { res = null; }
        if (this.idb !== batch) return;
        prog.textContent = (k + 1) + " / " + hosts.length;
        bar.style.width = Math.round((k + 1) * 100 / hosts.length) + "%";
        const idx = batch.items.length;
        batch.items.push({ host: h, res });
        const row = document.createElement("div");
        row.className = "pwn-idb-row";
        const ok = res && res.type;
        const opts = TYPES.map((ty) => `<option value="${ty}"${res && ty === res.type ? " selected" : ""}>${TYPE_ICONS[ty]} ${esc(i18n.t("netscan.type." + ty))}</option>`).join("");
        row.innerHTML = `
          <label class="pwn-idb-chk"><input type="checkbox" data-i="${idx}"${ok && res.confidence >= 55 ? " checked" : ""}${ok ? "" : " disabled"}></label>
          <div class="pwn-idb-who"><b>${esc(this.displayName(h))}</b><span>${esc(h.ip)}${h.vendor ? " · " + esc(h.vendor) : ""}</span></div>
          ${ok ? `<select class="pwn-idb-type" data-i="${idx}">${opts}</select>
            <span class="pwn-id-conf pwn-id-${res.confidence >= 80 ? "high" : res.confidence >= 55 ? "mid" : "low"}">${res.confidence} %</span>
            ${!h.alias && res.suggestedName ? `<input type="text" class="pwn-idb-name" data-i="${idx}" maxlength="40" value="${attr(res.suggestedName)}" title="${attr(t("applyName"))}">` : ""}`
          : `<span class="pwn-hw-muted">${esc(res ? t("nothing") : t("failed"))}</span>`}
          ${res && res.evidence && res.evidence.length ? `<div class="pwn-idb-clues">${res.evidence.slice(0, 4).map((e) => esc(this.clueText(e))).join(" · ")}</div>` : ""}`;
        list.appendChild(row);
        box.querySelector("[data-idb='apply']").disabled = false;
      }
      const stop = box.querySelector("[data-idb='stop']");
      if (stop) stop.disabled = true;
    }

    async applyBatch(btn) {
      const batch = this.idb;
      if (!batch) return;
      const i18n = this.ctx.i18n;
      btn.disabled = true;
      batch.stopped = true;
      let n = 0, fail = 0;
      for (const chk of batch.back.querySelectorAll(".pwn-idb-chk input:checked")) {
        const i = Number(chk.dataset.i);
        const it = batch.items[i];
        if (!it || !it.res) continue;
        const sel = batch.back.querySelector(`.pwn-idb-type[data-i="${i}"]`);
        const nm = batch.back.querySelector(`.pwn-idb-name[data-i="${i}"]`);
        try {
          await this.applyResult(it.host, it.res, sel ? sel.value : it.res.type, nm ? String(nm.value || "").trim().slice(0, 40) : null);
          n++;
        } catch (e) { fail++; }
      }
      this.closeBatch();
      this.setNote(i18n.t("netscan.id.batchDone").replace("{n}", String(n)) + (fail ? " · " + fail + " " + i18n.t("netscan.id.batchFail") : ""), fail ? "err" : "ok");
      await this.refresh(false);
    }

    closeBatch() {
      if (!this.idb) return;
      this.idb.stopped = true;
      this.idb.back.remove();
      this.idb = null;
      if (this.idbKey) { document.removeEventListener("keydown", this.idbKey); this.idbKey = null; }
    }

    /* ---------- Fiche de l'appareil (1.181.0) / device record ---------- */
    recordHtml(h) {
      const i18n = this.ctx.i18n;
      const t = (k) => i18n.t("netscan.rec." + k);
      const esc = escapeHtml, attr = escapeHtmlAttr;
      const r = h.reg;
      if (!r) {
        if (h.absent || h.isSelf && !h.key) return "";
        return `<div class="pwn-rec pwn-rec-hint">${esc(t("notInRegistry"))}</div>`;
      }
      const opts = [`<option value="">${esc(t("typeNone"))}</option>`].concat(TYPES.map((ty) =>
        `<option value="${ty}"${r.type === ty ? " selected" : ""}>${TYPE_ICONS[ty]} ${esc(i18n.t("netscan.type." + ty))}</option>`)).join("");
      const seen = (r.seenBy || []).map((s) => `<span>${esc(s.name)} · ${esc(this.formatDateTime(s.at))}</span>`).join("") || "—";
      const nets = (r.networks || []).map((n) => `<span>${esc(n.name || t("netUnnamed"))}</span>`).join("") || "—";
      const ips = (r.ips || []).slice(0, 8).map((e) => `<span title="${attr(this.formatDateTime(e.first) + " → " + this.formatDateTime(e.last))}">${esc(e.ip)}${e.net ? " · " + esc(e.net) : ""}</span>`).join("") || "—";
      return `
          <div class="pwn-rec">
            <div class="pwn-rec-t">${esc(t("title"))}</div>
            <div class="pwn-rec-grid">
              <label><span>${esc(t("type"))}</span><select class="pwn-rec-type">${opts}</select></label>
              <label><span>${esc(t("owner"))}</span><input type="text" class="pwn-rec-owner" maxlength="60" value="${attr(r.owner || "")}"></label>
              <label class="pwn-rec-wide"><span>${esc(t("notes"))}</span><textarea class="pwn-rec-notes" maxlength="500" rows="2">${esc(r.notes || "")}</textarea></label>
              <label class="pwn-rec-check"><input type="checkbox" class="pwn-rec-trusted"${r.trusted ? " checked" : ""}> ${esc(t("trusted"))}</label>
              <div class="pwn-rec-save"><button type="button" class="pwn-hw-btn" data-hw="regsave">${esc(t("save"))}</button></div>
            </div>
            <table class="pwn-hw-tbl pwn-rec-info">
              <tr><td>${esc(t("firstSeen"))}</td><td>${esc(r.firstSeen ? this.formatDateTime(r.firstSeen) : "—")}</td></tr>
              <tr><td>${esc(t("lastSeen"))}</td><td>${esc(r.lastSeen ? this.formatDateTime(r.lastSeen) : "—")}</td></tr>
              ${r.detected && r.detected.type ? `<tr><td>${esc(t("detected"))}</td><td>${esc(this.typeLabel(r.detected.type) + (r.detected.model ? " · " + r.detected.model : "") + " (" + r.detected.confidence + " %, " + this.formatDateTime(r.detected.at) + ")")}</td></tr>` : ""}
              <tr><td>${esc(t("seenBy"))}</td><td><div class="pwn-hw-chips">${seen}</div></td></tr>
              <tr><td>${esc(t("networks"))}</td><td><div class="pwn-hw-chips">${nets}</div></td></tr>
              <tr><td>${esc(t("ips"))}</td><td><div class="pwn-hw-chips">${ips}</div></td></tr>
            </table>
          </div>`;
    }

    async saveRecord(btn) {
      const h = this.hw && this.hw.host;
      if (!h || !h.reg) return;
      const box = this.hw.back;
      const fields = {
        type: box.querySelector(".pwn-rec-type").value,
        owner: box.querySelector(".pwn-rec-owner").value,
        notes: box.querySelector(".pwn-rec-notes").value,
        trusted: box.querySelector(".pwn-rec-trusted").checked
      };
      const t = (k) => this.ctx.i18n.t("netscan.rec." + k);
      try {
        if (btn) btn.disabled = true;
        await this.api("/api/network-registry/device", "POST", { key: h.key, fields });
        Object.assign(h.reg, { type: fields.type || null, owner: fields.owner.trim() || null, notes: fields.notes.trim() || null, trusted: fields.trusted });
        if (btn) { btn.textContent = t("saved"); setTimeout(() => { btn.textContent = t("save"); btn.disabled = false; }, 1500); }
        this.render();
      } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = t("saveFail"); }
      }
    }

    /* ---------- Export et fusion du referentiel (1.181.0) ----------
       Pas de base centrale : un fichier exporte ici se fusionne sur un
       autre PiBoard, et inversement. Avant d'ecrire quoi que ce soit, la
       fusion montre ce qui arrive et les conflits a trancher.
       No central database: a file exported here is merged on another
       PiBoard, and vice versa. Before writing anything, the merge shows
       what comes in and the conflicts to decide. */
    exportRegistry() {
      window.open("/api/network-registry/export", "_blank");
    }

    pickMergeFile() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const i18n = this.ctx.i18n;
        try {
          const data = JSON.parse(await file.text());
          const plan = await this.api("/api/network-registry/preview", "POST", data);
          this.openMerge(data, plan);
        } catch (e) {
          this.setNote(i18n.t("netscan.merge.bad") + " " + String(e.message || e), "err");
        }
      });
      input.click();
    }

    openMerge(file, plan) {
      this.closeMerge();
      const i18n = this.ctx.i18n;
      const t = (k) => i18n.t("netscan.merge." + k);
      const esc = escapeHtml, attr = escapeHtmlAttr;
      const fieldName = (f) => i18n.t("netscan.merge.f_" + f);
      const val = (f, v) => (f === "trusted" ? (v === true ? t("yes") : t("no")) : f === "type" ? (v ? (TYPE_ICONS[v] || "") + " " + i18n.t("netscan.type." + v) : "—") : (v === "" || v == null ? t("empty") : String(v)));
      const list = (items, fn) => items.length ? `<ul class="pwn-mg-list">${items.slice(0, 200).map(fn).join("")}</ul>` : "";
      const nothing = !plan.added.length && !plan.updated.length && !plan.removed.length && !plan.conflicts.length && !plan.networks.length;
      const conflicts = plan.conflicts.map((c, i) => `
          <div class="pwn-mg-conf" data-cid="${attr(c.id)}">
            <div class="pwn-mg-conf-t"><b>${esc(c.label)}</b> — ${esc(fieldName(c.field))}</div>
            <label><input type="radio" name="pwn-mg-${i}" value="local"${c.suggested === "local" ? " checked" : ""}>
              <span class="pwn-mg-v">${esc(val(c.field, c.local.v))}</span>
              <span class="pwn-mg-by">${esc(t("here"))} · ${esc(c.local.byName || "?")} · ${esc(this.formatDateTime(c.local.at))}</span></label>
            <label><input type="radio" name="pwn-mg-${i}" value="remote"${c.suggested === "remote" ? " checked" : ""}>
              <span class="pwn-mg-v">${esc(val(c.field, c.remote.v))}</span>
              <span class="pwn-mg-by">${esc(plan.from.name || "?")} · ${esc(c.remote.byName || "?")} · ${esc(this.formatDateTime(c.remote.at))}</span></label>
          </div>`).join("");
      const back = document.createElement("div");
      back.className = "pwn-hw-back";
      back.innerHTML = `
        <div class="pwn-hw pwn-mg" role="dialog" aria-modal="true" aria-label="${attr(t("title"))}">
          <div class="pwn-hw-head">
            <div class="pwn-hw-title"><b>${esc(t("title"))}</b><span>${esc(t("from").replace("{name}", plan.from.name || "?"))}</span></div>
            <button type="button" class="pwn-hw-x" data-mg="close" aria-label="${attr(t("cancel"))}">✕</button>
          </div>
          ${plan.sameMachine ? `<div class="pwn-hw-alert">${esc(t("sameMachine"))}</div>` : ""}
          <div class="pwn-mg-sum">
            <span>➕ ${plan.added.length} ${esc(t("added"))}</span>
            <span>✎ ${plan.updated.length} ${esc(t("updated"))}</span>
            <span>🗑 ${plan.removed.length} ${esc(t("removed"))}</span>
            <span>🌐 ${plan.networks.length} ${esc(t("networks"))}</span>
            <span class="${plan.conflicts.length ? "pwn-hw-alert" : ""}">⚠ ${plan.conflicts.length} ${esc(t("conflicts"))}</span>
          </div>
          ${nothing ? `<div class="pwn-hw-muted">${esc(t("nothing"))}</div>` : ""}
          ${plan.conflicts.length ? `<div class="pwn-hw-card"><div class="pwn-hw-card-t">${esc(t("conflictsTitle"))}</div><div class="pwn-hw-muted">${esc(t("conflictsHint"))}</div>${conflicts}</div>` : ""}
          ${plan.added.length ? `<details class="pwn-mg-det"><summary>${esc(t("addedTitle"))} (${plan.added.length})</summary>${list(plan.added, (a) => `<li>${esc(a.label)}${a.vendor ? ` <span class="pwn-hw-muted">${esc(a.vendor)}</span>` : ""}</li>`)}</details>` : ""}
          ${plan.updated.length ? `<details class="pwn-mg-det"><summary>${esc(t("updatedTitle"))} (${plan.updated.length})</summary>${list(plan.updated, (u) => `<li><b>${esc(u.label)}</b> : ${u.changes.map((c) => esc(fieldName(c.field)) + " → " + esc(val(c.field, c.to))).join(", ")}</li>`)}</details>` : ""}
          ${plan.removed.length ? `<details class="pwn-mg-det" open><summary>${esc(t("removedTitle"))} (${plan.removed.length})</summary>${list(plan.removed, (r) => `<li>${esc(r.label)} <span class="pwn-hw-muted">${esc((r.byName || "?") + " · " + this.formatDateTime(r.at))}</span></li>`)}</details>` : ""}
          ${plan.networks.length ? `<details class="pwn-mg-det"><summary>${esc(t("networksTitle"))} (${plan.networks.length})</summary>${list(plan.networks, (n) => `<li>${esc(n.name || t("unnamed"))}${n.isNew ? ` <span class="pwn-hw-muted">${esc(t("newNetwork"))}</span>` : ""}</li>`)}</details>` : ""}
          <div class="pwn-mg-acts">
            <button type="button" class="pwn-hw-btn" data-mg="close">${esc(t("cancel"))}</button>
            <button type="button" class="pwn-hw-btn on" data-mg="apply"${nothing ? " disabled" : ""}>${esc(t("apply"))}</button>
          </div>
        </div>`;
      document.body.appendChild(back);
      this.mg = { back, file, plan };
      const box = back.querySelector(".pwn-hw");
      ["pointerdown", "pointerup", "click", "keydown", "contextmenu"].forEach((ty) => box.addEventListener(ty, (e) => e.stopPropagation()));
      back.addEventListener("pointerup", (e) => { if (e.target === back) this.closeMerge(); });
      box.querySelectorAll("button[data-mg]").forEach((b) => b.addEventListener("pointerup", (e) => {
        e.preventDefault();
        if (b.disabled) return;
        if (b.dataset.mg === "close") this.closeMerge();
        else this.applyMerge(b);
      }));
      this.mgKey = (e) => { if (e.key === "Escape") this.closeMerge(); };
      document.addEventListener("keydown", this.mgKey);
    }

    async applyMerge(btn) {
      if (!this.mg) return;
      const i18n = this.ctx.i18n;
      const choices = {};
      this.mg.back.querySelectorAll(".pwn-mg-conf").forEach((c) => {
        const r = c.querySelector("input[type=radio]:checked");
        if (r) choices[c.dataset.cid] = r.value;
      });
      try {
        btn.disabled = true;
        const out = await this.api("/api/network-registry/merge", "POST", { file: this.mg.file, choices });
        const r = out.report;
        this.closeMerge();
        this.setNote(i18n.t("netscan.merge.done").replace("{name}", r.from.name || "?")
          .replace("{a}", r.added).replace("{u}", r.updated).replace("{r}", r.removed), "ok");
        await this.refresh(false);
      } catch (e) {
        btn.disabled = false;
        this.setNote(i18n.t("netscan.merge.bad") + " " + String(e.message || e), "err");
      }
    }

    closeMerge() {
      if (!this.mg) return;
      this.mg.back.remove();
      this.mg = null;
      if (this.mgKey) { document.removeEventListener("keydown", this.mgKey); this.mgKey = null; }
    }

    closeHost() {
      if (!this.hw) return;
      if (this.hw.watch) clearTimeout(this.hw.watch.timer);
      if (this.hw.portJob) { clearTimeout(this.hw.portJob.timer); this.stopPortJob(); if (this.hw.portJob.resolve) this.hw.portJob.resolve(); this.hw.portJob = null; }
      this.hw.back.remove();
      this.hw = null;
      if (this.hwKey) { document.removeEventListener("keydown", this.hwKey); this.hwKey = null; }
    }

    hwCard(key, title) {
      const res = this.hw.back.querySelector(".pwn-hw-results");
      let card = res.querySelector('[data-card="' + key + '"]');
      if (!card) {
        card = document.createElement("div");
        card.className = "pwn-hw-card";
        card.dataset.card = key;
        res.prepend(card);
      }
      card.innerHTML = `<div class="pwn-hw-card-t">${escapeHtml(title)}</div><div class="pwn-hw-card-b"></div>`;
      return card.querySelector(".pwn-hw-card-b");
    }

    async hwPost(path, body) {
      const r = await fetch("/api/net-tools/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = new Error(out.error || ("status " + r.status));
        err.code = out.error;
        throw err;
      }
      return out;
    }

    copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => this.copyFallback(text));
      } catch (e) { /* noop */ }
      return Promise.resolve(this.copyFallback(text));
    }

    copyFallback(text) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand && document.execCommand("copy");
        ta.remove();
        return !!ok;
      } catch (e) { return false; }
    }

    ms(v) { return v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString(this.ctx.i18n.lang === "en" ? "en-GB" : "fr-FR") + " ms"; }

    async hostAction(act, btn) {
      if (!this.hw) return;
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const esc = escapeHtml;
      const h = this.hw.host;
      const ip = h.ip;
      const busy = (b, on) => { if (b) { b.disabled = on; b.classList.toggle("busy", on); } };
      const fail = (body, e) => { body.innerHTML = `<div class="pwn-hw-err">${esc(e && e.code === "private-only" ? t("privateOnly") : t("error") + " " + (e && e.message || ""))}</div>`; };

      if (act === "close") return this.closeHost();
      if (act === "regsave") return this.saveRecord(btn);
      if (act === "identify") return this.identifyHost(btn);
      if (act === "idapply") return this.applyIdentify(btn);
      if (act === "copyip" || act === "copymac") {
        const ok = await this.copyText(act === "copyip" ? ip : h.mac);
        if (btn) { const old = btn.textContent; btn.textContent = ok ? t("copied") : t("copyFail"); setTimeout(() => { btn.textContent = old; }, 1500); }
        return;
      }
      if (act === "web") {
        window.open(this.hw.web, "_blank", "noopener");
        return;
      }
      if (act === "watch") return this.toggleWatch(btn);

      const titles = { ping: t("ping"), ports: t("ports"), trace: t("trace"), names: t("names"), arp: t("arp"), wol: t("wol") };
      const body = this.hwCard(act, titles[act] || act);
      body.innerHTML = `<div class="pwn-hw-wait">${esc(t("running"))}</div>`;
      busy(btn, true);
      try {
        if (act === "ping") {
          const r = await this.hwPost("ping", { ip, count: 4 });
          body.innerHTML = this.pingHtml(r);
        } else if (act === "ports") {
          const extra = ((this.hw.back.querySelector(".pwn-hw-ports") || {}).value || "").trim();
          const sel = this.hw.back.querySelector('input[name="pwn-scope"]:checked');
          const scope = sel ? sel.value : "quick";
          if (this.hw.portJob) { this.stopPortJob(); }
          const first = await this.hwPost("portscan", Object.assign({ ip, scope }, extra ? { ports: extra } : {}));
          await this.followPortJob(first, body, btn);
        } else if (act === "trace") {
          const r = await this.hwPost("traceroute", { ip });
          body.innerHTML = !r.available ? `<div class="pwn-hw-err">${esc(t("traceMissing"))}</div>`
            : !r.hops.length ? `<div class="pwn-hw-muted">${esc(t("noAnswer"))}</div>`
            : `<table class="pwn-hw-tbl">${r.hops.map((x) => `<tr><td>${x.hop}</td><td>${esc(x.ip || "*")}</td><td>${esc(this.ms(x.ms))}</td></tr>`).join("")}</table>`;
        } else if (act === "names") {
          const r = await this.hwPost("names", { ip });
          const row = (k, v) => `<tr><td>${esc(t(k))}</td><td>${esc(v || "—")}</td></tr>`;
          body.innerHTML = `<table class="pwn-hw-tbl">${row("nameSystem", r.system)}${row("nameDns", r.dns)}${row("nameMdns", r.mdns)}${row("nameNetbios", r.netbios && r.netbios.name)}${r.netbios && r.netbios.workgroup ? row("nameWorkgroup", r.netbios.workgroup) : ""}</table>`;
        } else if (act === "arp") {
          const r = await this.hwPost("arp", { ip });
          body.innerHTML = r.self ? `<div class="pwn-hw-muted">${esc(t("arpSelf"))}</div>`
            : !r.mac ? `<div class="pwn-hw-err">${esc(t("arpNone"))}</div>`
            : `<table class="pwn-hw-tbl"><tr><td>${esc(t("mac"))}</td><td><b>${esc(r.mac)}</b></td></tr><tr><td>OUI</td><td>${esc(r.oui)}</td></tr><tr><td>${esc(t("vendor"))}</td><td>${esc(r.vendor || "—")}</td></tr><tr><td>${esc(t("macKind"))}</td><td>${esc(r.local ? t("macLocal") : t("macGlobal"))}</td></tr><tr><td>${esc(t("arpTime"))}</td><td>${esc(this.ms(r.ms))}</td></tr></table>`;
        } else if (act === "wol") {
          const r = await this.hwPost("wol", { mac: h.mac, ip });
          body.innerHTML = r.ok ? `<div class="pwn-hw-ok">${esc(t("wolSent").replace("{n}", String(r.targets.length)))}</div><div class="pwn-hw-muted">${esc(t("wolHint"))}</div>`
            : `<div class="pwn-hw-err">${esc(t("wolFail"))}</div>`;
        }
      } catch (e) {
        fail(body, e);
      } finally {
        busy(btn, false);
      }
    }

    /* Suit une tache de test de ports : barre de progression, ports
       ouverts au fil de l'eau, bouton Arreter. Follows a port scan job. */
    followPortJob(job, body, btn) {
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const hw = this.hw;
      return new Promise((resolve) => {
        hw.portJob = { id: job.id, timer: null, resolve };
        const draw = (j) => {
          if (j.web) hw.web = j.web;
          const pct = j.total ? Math.floor(j.scanned / j.total * 100) : 100;
          const prog = j.done ? "" : `<div class="pwn-hw-prog"><div style="width:${pct}%"></div></div>
            <div class="pwn-hw-progline"><span>${escapeHtml(t("scanProgress").replace("{d}", j.scanned.toLocaleString()).replace("{n}", j.total.toLocaleString()).replace("{p}", String(pct)))}</span>
            <button type="button" class="pwn-hw-mini pwn-hw-stop">${escapeHtml(t("stop"))}</button></div>`;
          const stopped = j.done && j.stopped ? `<div class="pwn-hw-muted">${escapeHtml(t("scanStopped"))}</div>` : "";
          body.innerHTML = prog + stopped + this.portsHtml(Object.assign({}, j, { scanned: j.done ? j.scanned : j.scanned }), !j.done);
          const stop = body.querySelector(".pwn-hw-stop");
          if (stop) stop.addEventListener("pointerup", (e) => { e.preventDefault(); e.stopPropagation(); this.stopPortJob(); });
        };
        const poll = async () => {
          if (!this.hw || this.hw !== hw || !hw.portJob || hw.portJob.id !== job.id) return resolve();
          let j;
          try {
            const r = await fetch("/api/net-tools/portscan/" + encodeURIComponent(job.id));
            j = await r.json();
            if (!r.ok) throw new Error(j.error || r.status);
          } catch (e) { body.innerHTML = `<div class="pwn-hw-err">${escapeHtml(t("error") + " " + e.message)}</div>`; hw.portJob = null; return resolve(); }
          draw(j);
          if (j.done) { hw.portJob = null; return resolve(); }
          hw.portJob.timer = setTimeout(poll, 700);
        };
        draw(job);
        if (job.done) { hw.portJob = null; return resolve(); }
        hw.portJob.timer = setTimeout(poll, 400);
      });
    }

    stopPortJob() {
      const hw = this.hw;
      if (!hw || !hw.portJob) return;
      fetch("/api/net-tools/portscan/" + encodeURIComponent(hw.portJob.id) + "/stop", { method: "POST" }).catch(() => {});
    }

    pingHtml(r) {
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const esc = escapeHtml;
      const line = (s) => t("pingStats").replace("{s}", s.sent).replace("{r}", s.received).replace("{l}", s.loss);
      let html = "";
      const ic = r.icmp;
      if (ic.received) {
        html += `<div class="pwn-hw-ok">${esc(line(ic))}</div>
          <div>${esc(t("rtt"))} : min ${esc(this.ms(ic.min))} · ${esc(t("avg"))} ${esc(this.ms(ic.avg))} · max ${esc(this.ms(ic.max))}${ic.ttl != null ? " · TTL " + ic.ttl : ""}</div>
          <div class="pwn-hw-chips">${ic.times.map((x) => `<span>${esc(this.ms(x))}</span>`).join("")}</div>`;
      } else {
        html += `<div class="pwn-hw-muted">${esc(ic.available ? t("icmpNone") : t("icmpMissing"))}</div>`;
      }
      if (r.tcp) {
        html += r.tcp.received
          ? `<div class="pwn-hw-ok">${esc(t("tcpAlive").replace("{p}", String(r.tcp.port)))} · ${esc(t("avg"))} ${esc(this.ms(r.tcp.avg))}</div>`
          : `<div class="pwn-hw-err">${esc(t("noAnswer"))}</div>`;
      }
      return html;
    }

    portsHtml(r, running) {
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const esc = escapeHtml;
      const head = `<div>${esc(t("portsSummary").replace("{n}", Number(r.scanned).toLocaleString()).replace("{o}", r.open.length).replace("{c}", Number(r.closed).toLocaleString()).replace("{f}", Number(r.filtered).toLocaleString()))}</div>`;
      if (!r.open.length) return head + (running ? "" : `<div class="pwn-hw-muted">${esc(t("portsNone"))}</div>`);
      const rows = r.open.map((p) => {
        const d = [];
        if (p.http) {
          if (p.http.status) d.push("HTTP " + p.http.status);
          if (p.http.server) d.push(p.http.server);
          if (p.http.title) d.push("« " + p.http.title + " »");
          if (p.http.cert && p.http.cert.subject) d.push("🔒 " + p.http.cert.subject + (p.http.cert.issuer ? " (" + p.http.cert.issuer + ")" : ""));
        }
        if (p.banner) d.push(p.banner);
        return `<tr><td><b>${p.port}</b></td><td>${esc(p.service || "")}</td><td>${esc(d.join(" · "))}</td></tr>`;
      }).join("");
      const web = r.web ? `<div><button type="button" class="pwn-hw-mini pwn-hw-openweb">${esc(t("web"))} → ${esc(r.web)}</button></div>` : "";
      setTimeout(() => {
        const b = this.hw && this.hw.back.querySelector(".pwn-hw-openweb");
        if (b) b.addEventListener("pointerup", (e) => { e.preventDefault(); e.stopPropagation(); window.open(r.web, "_blank", "noopener"); });
      }, 0);
      return head + `<table class="pwn-hw-tbl">${rows}</table>` + web;
    }

    /* Surveillance : un ping toutes les 2 s tant que la fenetre est
       ouverte, courbe des 60 derniers temps, alerte apres 3 pertes de
       suite. Monitoring: one ping every 2 s while the window is open,
       chart of the last 60 times, alert after 3 losses in a row. */
    toggleWatch(btn) {
      const hw = this.hw;
      if (!hw) return;
      if (hw.watch) {
        clearTimeout(hw.watch.timer);
        hw.watch = null;
        if (btn) btn.classList.remove("on");
        return;
      }
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const body = this.hwCard("watch", t("watch"));
      hw.watch = { samples: [], misses: 0, sent: 0, lost: 0, timer: null, body };
      if (btn) btn.classList.add("on");
      const step = async () => {
        const w = this.hw && this.hw.watch;
        if (!w) return;
        let ms = null;
        try {
          const r = await this.hwPost("ping", { ip: this.hw.host.ip, count: 1 });
          ms = r.icmp && r.icmp.received ? r.icmp.avg : (r.tcp && r.tcp.received ? r.tcp.avg : null);
        } catch (e) { ms = null; }
        if (!this.hw || this.hw.watch !== w) return;
        w.sent++;
        if (ms == null) { w.lost++; w.misses++; } else w.misses = 0;
        w.samples.push(ms);
        if (w.samples.length > 60) w.samples.shift();
        this.renderWatch(w);
        w.timer = setTimeout(step, 2000);
      };
      this.renderWatch(hw.watch);
      step();
    }

    renderWatch(w) {
      const t = (k) => this.ctx.i18n.t("netscan.hw." + k);
      const esc = escapeHtml;
      const vals = w.samples.filter((v) => v != null);
      const max = Math.max(1, ...vals);
      const W = 300, H = 60, n = Math.max(2, w.samples.length);
      const pts = w.samples.map((v, i) => v == null ? null : [Math.round(i * (W / (n - 1))), Math.round(H - 4 - (v / max) * (H - 10))]);
      const path = pts.filter(Boolean).map((p, i) => (i ? "L" : "M") + p[0] + " " + p[1]).join(" ");
      const losses = w.samples.map((v, i) => v == null ? `<line x1="${Math.round(i * (W / (n - 1)))}" x2="${Math.round(i * (W / (n - 1)))}" y1="0" y2="${H}" class="loss"/>` : "").join("");
      const last = w.samples.length ? w.samples[w.samples.length - 1] : null;
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      const down = w.misses >= 3;
      w.body.innerHTML = `
        ${down ? `<div class="pwn-hw-alert">⚠ ${esc(t("watchDown").replace("{n}", String(w.misses)))}</div>` : ""}
        <svg class="pwn-hw-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${losses}<path d="${path}"/></svg>
        <div>${esc(t("watchLast"))} ${esc(this.ms(last))} · ${esc(t("avg"))} ${esc(this.ms(avg))} · max ${esc(this.ms(vals.length ? max : null))} · ${esc(t("watchLoss").replace("{l}", String(w.sent ? Math.round(w.lost / w.sent * 100) : 0)))}</div>
        <div class="pwn-hw-muted">${esc(t("watchHint"))}</div>`;
      const card = w.body.closest(".pwn-hw-card");
      if (card) card.classList.toggle("down", down);
    }

    destroy() {
      this.closeHost();
      this.closeMerge();
      this.closeBatch();
      clearInterval(this.timer);
      clearTimeout(this.noteTimer);
      clearTimeout(this.confirmTimer);
    }
  }

  window.PiBoard.registerWidget("networkscan", NetworkScanWidget);
})();
