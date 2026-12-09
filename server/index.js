/* ============================================================
   PiBoard - server/index.js
   Version 1.7.5

   Petit serveur Express :
     - sert le front (public/) et les bibliotheques vendorisees
       (Gridstack, Leaflet, node_modules)
     - API : disposition (layout), reglages globaux (dont l'economiseur
       d'ecran), version de l'application, etat des widgets
     - catalogue des widgets (scan de public/widgets/)
     - upload/gestion des photos (diaporama et economiseur d'ecran,
       chacun avec son propre identifiant de dossier sous data/media/)
     - proxy HTTP pour les flux RSS et les widgets tiers (contourne le
       CORS), sans mise en cache (voir le correctif anti-cache du widget
       RSS/Trafic)
     - point d'entree reserve a la machine locale pour redemarrer le
       kiosque (voir isLocalRequest())
     - SSE pour synchroniser les clients (kiosque <-> editeur)

   Small Express server:
     - serves the front-end (public/) and vendored libraries (Gridstack,
       Leaflet, node_modules)
     - API: layout, global settings (including the screen saver), app
       version, widget state
     - widget catalog (scans public/widgets/)
     - photo upload/management (slideshow and screen saver, each with
       its own folder id under data/media/)
     - HTTP proxy for RSS feeds and third-party widgets (bypasses CORS),
       with no caching (see the RSS/Traffic widgets' anti-cache fix)
     - local-machine-only endpoint to restart the kiosk (see
       isLocalRequest())
     - SSE to keep clients in sync (kiosk <-> editor)
   ============================================================ */
"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");
const platform = require("./platform");
const store = require("./store");
const media = require("./media");
const localFolder = require("./localFolder");
const usbMedia = require("./usbMedia");
const photosLibrary = require("./photosLibrary");
const networkScan = require("./networkScan");
const netHosts = require("./netHosts");
const netBaseline = require("./netBaseline");
const hostWatch = require("./hostWatch");
const youtube = require("./youtube");
const library = require("./library");
const webdav = require("./webdav");
const tileConfigs = require("./tileConfigs");
const teleProgram = require("./teleProgram");
const articleExtract = require("./articleExtract");
const pressAccess = require("./pressAccess");
const webviewProxy = require("./webviewProxy");
const webviewShot = require("./webviewShot");
const crypto = require("./crypto");
const tileSecrets = require("./tileSecrets");
const mailbox = require("./mailbox");
const astronomy = require("./astronomy");
const backups = require("./backups");
const iptv = require("./iptv");
const iptvAudio = require("./iptvAudio");
const { spawn } = require("child_process");
const iptvHlsProxy = require("./iptvHlsProxy");
const iptvVlc = require("./iptvVlc");
const iptvRecord = require("./iptvRecord");
const iptvSource = require("./iptvSource");
const fsBrowse = require("./fsBrowse");
const multer = require("multer");

const PORT = Number(process.env.PIBOARD_PORT || 8090);
/* Interface d'ecoute. Sur le Pi, 0.0.0.0 est voulu : le tableau de bord
   doit rester consultable et configurable depuis un autre poste du
   reseau. L'application de bureau Windows, elle, impose 127.0.0.1 : le
   serveur n'y sert que sa propre fenetre, et se limiter a la boucle
   locale evite l'invite du pare-feu Windows au premier lancement.
   Listening interface. On the Pi, 0.0.0.0 is intentional: the dashboard
   must stay viewable and configurable from another machine on the
   network. The Windows desktop application, however, forces 127.0.0.1:
   there the server only serves its own window, and staying on the
   loopback avoids the Windows firewall prompt on first launch. */
const HOST = process.env.PIBOARD_HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const WIDGETS_DIR = path.join(PUBLIC_DIR, "widgets");
const GRIDSTACK_DIST = path.join(__dirname, "..", "node_modules", "gridstack", "dist");
const LEAFLET_DIST = path.join(__dirname, "..", "node_modules", "leaflet", "dist");
const HLS_DIST = path.join(__dirname, "..", "node_modules", "hls.js", "dist");

const app = express();

/* 1.181.0 - Chronometrage du demarrage / startup timing */
const BOOT_T0 = Date.now();
const bootTiming = { processUptimeAtLoad: Math.round(process.uptime() * 1000), serverReadyMs: null, client: null };

/* 1.181.0 - Compression gzip : 4 a 5 fois moins de donnees pour les scripts.
   Jamais sur le flux SSE (il doit partir tout de suite) ni sur la video.
   gzip compression: 4-5x less data for scripts. Never on the SSE stream
   (must go out immediately) nor on video. */
const compression = require("compression");
app.use(compression({
  filter: (req, res) => !/^\/api\/(events|iptv|media|webview)/.test(req.path) && compression.filter(req, res)
}));

/* Les fichiers de referentiel reseau a fusionner peuvent depasser 1 Mo :
   leurs deux routes ont leur propre lecteur JSON (8 Mo).
   Network registry files to merge can exceed 1 MB: their two routes have
   their own JSON reader (8 MB). */
const jsonBody = express.json({ limit: "1mb" });
app.use((req, res, next) => (/^\/api\/network-registry\/(preview|merge)$/.test(req.path) ? next() : jsonBody(req, res, next)));

app.get("/api/startup-timing", (req, res) => res.json(bootTiming));
app.post("/api/startup-timing", (req, res) => {
  const b = req.body || {};
  const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
  bootTiming.client = { at: Date.now(), firstPaintMs: num(b.firstPaintMs), layoutMs: num(b.layoutMs), allWidgetsMs: num(b.allWidgetsMs), widgetsAtBoot: num(b.widgetsAtBoot), widgetsTotal: num(b.widgetsTotal) };
  console.log(`[piboard] demarrage client / client startup: tableau ${bootTiming.client.layoutMs} ms, toutes les tuiles ${bootTiming.client.allWidgetsMs} ms (${bootTiming.client.widgetsAtBoot}/${bootTiming.client.widgetsTotal} au demarrage)`);
  res.json({ ok: true });
});

/* ---------- Valeurs par defaut / defaults ---------- */

const DEFAULT_SETTINGS = {
  lang: "en",            // en | fr
  theme: "auto",         // auto | dark | light
  /* Theme de couleurs du board (public/themes.js). "piboard" = le theme
     d'origine, dont `colors` ci-dessous porte les retouches. Les themes
     crees dans l'editeur sont dans `userThemes`.
     Board colour theme (public/themes.js). "piboard" = the original
     theme, tweaked by `colors` below. Themes made in the editor live in
     `userThemes`. */
  themeId: "piboard",
  userThemes: [],
  cityName: "Paris",     // ville affichee / displayed city name
  latitude: 48.85,       // pour le theme auto (calcul solaire) / for auto theme (solar calc)
  longitude: 2.35,
  gridRows: 8,           // hauteur logique de l'ecran en lignes / logical screen height in rows
  touchMode: false,      // interface tactile : cibles agrandies / touch UI: enlarged targets
  /* Theme de l'aide (1.142.0). "follow" = celui du tableau de bord, jour/nuit compris ;
     "dedicated" = le theme choisi dans helpThemeId (un theme du catalogue ou perso).
     Help theme (1.142.0). "follow" = the board's theme, day/night included;
     "dedicated" = the theme picked in helpThemeId (a catalogue or custom theme). */
  helpTheme: "follow",
  helpThemeId: "piboard",
  multiColumnForms: true, // fenetres de reglages en plusieurs colonnes / settings windows in multiple columns
  /* Guide de demarrage rapide affiche au lancement. Vaut true au premier
     demarrage (DEFAULT_SETTINGS s'applique tant que rien n'est
     enregistre), donc le guide s'ouvre tout seul la premiere fois. La
     case a cocher du guide bascule ce reglage : le decocher suffit a ne
     plus le revoir, le recocher a le revoir a chaque lancement. Un seul
     reglage plutot qu'un couple "deja vu" / "reafficher" : la personne
     n'a ainsi qu'une seule chose a comprendre.
     Quick start guide shown at launch. True on first boot
     (DEFAULT_SETTINGS applies as long as nothing is saved), so the guide
     opens by itself the first time. The guide's checkbox toggles this
     setting: unticking is enough never to see it again, re-ticking to
     see it at every launch. A single setting rather than a "seen" /
     "show again" pair: the person only has one thing to understand. */
  quickStartOnLaunch: true,
  /* Niveau des mises a jour proposees (Raspberry Pi / Linux, voir
     server/selfUpdate.js) :
       "stable"  : uniquement la release marquee "Latest" sur GitHub.
       "preview" : accepte aussi les releases marquees "Pre-release".
     "stable" par defaut, et ce defaut compte : une installation qui n'a
     jamais touche a ce reglage ne doit pas se retrouver a installer des
     versions d'essai.
     Level of the offered updates (Raspberry Pi / Linux, see
     server/selfUpdate.js):
       "stable"  : only the release marked "Latest" on GitHub.
       "preview" : also accepts releases marked "Pre-release".
     "stable" by default, and that default matters: an installation that
     never touched this setting must not end up installing trial
     versions. */
  updateChannel: "stable",
  /* Port interne prefere (1.185.0). Tente en premier a chaque demarrage ;
     s'il est refuse, PiBoard prend un des 9 suivants puis un port libre.
     La variable PIBOARD_PORT (service du Pi, --port) reste prioritaire.
     Preferred internal port, tried first; PIBOARD_PORT still wins. */
  serverPort: 8090,
  /* Mode d'affichage du tableau :
       "classic"   : le mode historique -- un plateau, trois tiroirs
                     escamotables, la barre d'outils en bas.
       "dashboard" : une suite de pages qui se remplacent en glissant,
                     sans tiroirs, avec un fin bandeau au bas de l'ecran.
     "classic" par defaut : une installation existante ne doit pas
     changer d'aspect a la faveur d'une mise a jour.
     Board display mode:
       "classic"   : the historical mode -- one board, three retractable
                     drawers, the toolbar at the bottom.
       "dashboard" : a series of pages replacing each other by sliding,
                     no drawers, with a thin bar at the bottom.
     "classic" by default: an existing installation must not change
     appearance just because it was updated. */
  displayMode: "classic",
  /* Defilement automatique des pages du mode tableau de bord, et duree
     passee sur chaque page. Desactive par defaut : un tableau qui se met
     a tourner tout seul sans qu'on l'ait demande serait deroutant. La
     duree sert de valeur generale ; chaque page peut la remplacer par la
     sienne (voir layout.pages[].dwellSeconds).
     Automatic cycling of the dashboard mode's pages, and time spent on
     each page. Off by default: a board starting to cycle on its own
     without being asked would be baffling. The duration is the general
     value; each page may replace it with its own (see
     layout.pages[].dwellSeconds). */
  pageAutoAdvance: false,
  pageAutoSeconds: 30,
  /* Gestes de souris et de trackpad pour changer de page en mode tableau
     de bord (1.149.0) : defilement lateral (trackpad, Magic Mouse,
     molette inclinable) et boutons lateraux de la souris. Sens :
     "natural" (comme le tactile) ou "inverted". Mouse/trackpad page
     gestures in dashboard mode. */
  pageGestures: true,
  pageGestureDir: "natural",
  /* Affichage immersif du mode tableau de bord (application de bureau
     Windows uniquement). Quand il est actif, la fenetre passe en plein
     ecran veritable : plus de barre de titre, plus de barre des taches,
     rien d'autre que le tableau de bord. Une barre de fenetre interne,
     revelee en amenant la souris tout en haut de l'ecran ou par la
     touche F9, redonne acces a Reduire / Fenetre / Quitter -- sans quoi
     un ecran sans clavier deviendrait une impasse.

     Desactive par defaut, comme tout ce qui change l'aspect d'une
     installation existante lors d'une mise a jour.

     Immersive display for dashboard mode (Windows desktop application
     only). When active, the window goes true full screen: no title bar,
     no taskbar, nothing but the dashboard. An in-app window bar,
     revealed by moving the mouse to the very top of the screen or with
     the F9 key, gives Minimise / Windowed / Quit back -- without which a
     keyboard-less screen would become a dead end.
     Off by default, like anything that changes the look of an existing
     installation on update. */
  immersive: false,
  /* Defilement du contenu des tuiles au doigt, en mode tactile :
     "both" (defaut), "bars", "drag" ou "off". Voir applyTouchScroll()
     cote client. Touch scrolling of tile content, in touch mode. */
  touchScroll: "both",
  /* Relief des tuiles (1.148.0) : "off" (defaut, une mise a jour ne
     change pas l'aspect d'une installation existante), "light", "medium"
     ou "strong". Direction de la lumiere ("tl", "t", "tr"), soulevement
     ("both", "hover", "touch", "off") et verre depoli. Peut etre force
     tuile par tuile (_depth, _glass). Tile relief: off by default. */
  tileDepth: "off",
  tileLight: "tl",
  tileLift: "both",
  tileGlass: false,
  /* Cle CARTO des fonds de carte (tuiles Trafic, Radar, Avions).
     Vide par defaut, et il ne peut pas en etre autrement : CARTO
     delivre des cles PAR CLIENT, a ne pas partager entre projets sans
     lien. Une cle embarquee dans le depot serait utilisee par toutes
     les installations, epuiserait le quota commun et, une fois
     revoquee, casserait les cartes de tout le monde d'un coup.

     Ce n'est PAS un secret et elle ne va donc pas dans le coffre
     chiffre (tileSecrets) : une cle CARTO circule en clair dans l'URL
     de chaque tuile d'image, visible dans l'onglet reseau du
     navigateur. La ranger avec les mots de passe donnerait une fausse
     impression de confidentialite.

     CARTO base map key (Traffic, Radar, Planes tiles). Empty by
     default, and it could not be otherwise: CARTO issues PER-CUSTOMER
     keys, not to be shared across unrelated projects. A key embedded in
     the repository would be used by every installation, would exhaust
     the shared quota and, once revoked, would break everyone's maps at
     once.

     This is NOT a secret and therefore does not belong in the encrypted
     vault (tileSecrets): a CARTO key travels in the clear inside every
     image tile's URL, visible in the browser's network tab. Filing it
     with the passwords would give a false impression of
     confidentiality. */
  cartoKey: "",
  /* Partage d'articles « Envoyer sur mon telephone » (1.176.0) : une
     adresse de notification commune (ntfy, Home Assistant, SMS Free
     Mobile...). Share to phone: one shared notification address. */
  shareNotifyUrl: "",
  shareNotifyMethod: "POST",
  shareNotifyBody: "{title}\n{url}",
  colors: {
    dark: { bg: "#0B0E14", tile: "#141926" },
    light: { bg: "#EFEDE7", tile: "#FFFFFF" }
  },
  /* Economiseur d'ecran : jusqu'a 5 plages horaires, chacune en mode
     "noir" (calque plein ecran, aucune commande materielle -- fiable a
     coup sur, contrairement a l'extinction physique DPMS qui s'est averee
     peu fiable sous labwc, voir la doc) ou "slideshow" (cadre photo,
     reutilise le widget Diaporama avec sa propre config de photos,
     independante des tuiles). Reveil au premier clic/tap/touche.
     Screensaver: up to 5 time slots, each in "black" mode (full-screen
     overlay, no hardware command -- reliable by design, unlike physical
     DPMS power-off which proved unreliable under labwc, see docs) or
     "slideshow" mode (photo frame, reuses the Slideshow widget with its
     own dedicated photo config, independent from tiles). Wakes on the
     first click/tap/key. */
  screensaver: {
    enabled: false,
    slots: [
      { start: "", end: "", mode: "black" },
      { start: "", end: "", mode: "black" },
      { start: "", end: "", mode: "black" },
      { start: "", end: "", mode: "black" },
      { start: "", end: "", mode: "black" }
    ],
    slideshowSource: "upload",
    slideshowImages: "",
    slideshowFolderPath: "",
    slideshowPhotosSelection: "",
    slideshowPhotosLibrary: "",
    slideshowWebdavUrl: "",
    slideshowWebdavUser: "",
    slideshowWebdavPass: "",
    slideshowInterval: 12,
    slideshowShuffle: false,
    slideshowKenBurns: true,
    slideshowFitLandscape: "cover",
    slideshowFitPortrait: "contain",
    slideshowContainBackground: "color",
    slideshowContainBackgroundColor: "#000000"
  }
};

/* `tiles` est la page 1 (le plateau principal) ; `pages` contient les
   pages suivantes du mode tableau de bord, chacune avec ses propres
   tuiles. La page 1 n'est PAS recopiee dans `pages` : elle resterait
   sinon dupliquee, avec la certitude qu'un jour les deux copies
   divergent. Voir le commentaire du gestionnaire de pages dans
   public/app.js.
   `tiles` is page 1 (the main board); `pages` holds the dashboard mode's
   following pages, each with its own tiles. Page 1 is NOT copied into
   `pages`: it would otherwise stay duplicated, with the certainty that
   one day the two copies diverge. See the page manager's comment in
   public/app.js. */
const DEFAULT_LAYOUT = { version: 1, tiles: [], pages: [] };

/* ---------- Catalogue des widgets / widget catalog ---------- */

function loadCatalog() {
  const catalog = [];
  let entries = [];
  try {
    entries = fs.readdirSync(WIDGETS_DIR, { withFileTypes: true });
  } catch (e) {
    return catalog;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(WIDGETS_DIR, entry.name, "manifest.json");
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      manifest.id = manifest.id || entry.name;
      manifest.dir = entry.name;
      catalog.push(manifest);
    } catch (e) {
      console.warn("[piboard] widget ignore (manifest invalide) / ignored widget (bad manifest):", entry.name);
    }
  }
  catalog.sort((a, b) => a.id.localeCompare(b.id));
  return catalog;
}

/* ---------- SSE : notification des clients / client notifications ---------- */

const sseClients = new Set();

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload || {})}\n\n`;
  for (const res of sseClients) {
    try { res.write(msg); } catch (e) { /* client parti / client gone */ }
  }
}

app.get("/api/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  });
  res.write("retry: 3000\n\n");
  sseClients.add(res);
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 25000);
  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

/* ---------- API ---------- */

app.get("/api/widgets", (req, res) => {
  res.json(loadCatalog());
});

/* ---------- Etat systeme (widget "system") ----------
   Lit les ressources locales de la machine qui heberge PiBoard : CPU, RAM,
   disque, temperature (Raspberry Pi), uptime. Sert uniquement des chiffres,
   aucune commande utilisateur n'est executee.
   Reads local resources of the machine hosting PiBoard: CPU, RAM, disk,
   temperature (Raspberry Pi), uptime. Only serves numbers, no user-supplied
   command is ever executed. */
const os = require("os");

function cpuSnapshot() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const t of Object.values(c.times)) total += t;
    idle += c.times.idle;
  }
  return { idle, total };
}

function cpuPercent() {
  return new Promise((resolve) => {
    const a = cpuSnapshot();
    setTimeout(() => {
      const b = cpuSnapshot();
      const totalDiff = b.total - a.total;
      const idleDiff = b.idle - a.idle;
      const pct = totalDiff > 0 ? (1 - idleDiff / totalDiff) * 100 : 0;
      resolve(Math.max(0, Math.min(100, pct)));
    }, 250);
  });
}

/* Usage disque et temperature CPU sont desormais fournis par la couche
   plateforme : fs.statfs() remplace l'appel a `df` (voir la note dans
   server/platform/index.js), et la lecture de /sys/class/thermal n'a de
   sens que sous Linux -- ailleurs, la temperature vaut null et le
   widget "Systeme" masque simplement la ligne correspondante.
   Disk usage and CPU temperature now come from the platform layer:
   fs.statfs() replaces the `df` call (see the note in
   server/platform/index.js), and reading /sys/class/thermal only makes
   sense on Linux -- elsewhere the temperature is null and the "System"
   widget simply hides the matching row. */

/* ---------- Charge du GPU / GPU usage ----------
   Mise en cache quelques secondes et partagee par tous les ecrans :
   contrairement au CPU (lu dans /proc, gratuit), la releve du GPU peut
   lancer un processus (nvidia-smi, PowerShell). Trois tuiles sur trois
   ecrans rafraichissant toutes les cinq secondes lanceraient sinon des
   dizaines de processus par minute pour un chiffre identique.

   L'absence de GPU lisible (Raspberry Pi, macOS) est memorisee de la
   meme facon : on continue de reessayer, mais au rythme du cache, sans
   jamais faire echouer /api/system.

   Cached for a few seconds and shared by every screen: unlike the CPU
   (read from /proc, free), reading the GPU may spawn a process
   (nvidia-smi, PowerShell). Three tiles on three screens refreshing
   every five seconds would otherwise spawn dozens of processes a minute
   for an identical figure.

   The absence of a readable GPU (Raspberry Pi, macOS) is remembered the
   same way: we keep retrying, but at the cache's pace, and never let
   /api/system fail. */
const GPU_CACHE_MS = 4000;
let gpuCache = { at: 0, value: null };
let gpuInflight = null;

function gpuRead() {
  if (Date.now() - gpuCache.at < GPU_CACHE_MS) return Promise.resolve(gpuCache.value);
  if (gpuInflight) return gpuInflight;
  gpuInflight = Promise.resolve()
    .then(() => platform.gpuUsage())
    .catch(() => null)
    .then((v) => {
      gpuCache = { at: Date.now(), value: v && Number.isFinite(v.percent) ? v : null };
      gpuInflight = null;
      return gpuCache.value;
    });
  return gpuInflight;
}

app.get("/api/system", async (req, res) => {
  try {
    /* La memoire passe par la couche plateforme depuis la 1.122.0 :
       os.freemem() ne repond a la bonne question que sous Windows. Voir
       les notes de server/platform/darwin.js (pages strictement libres)
       et linux.js (MemFree contre MemAvailable).
       Memory goes through the platform layer since 1.122.0:
       os.freemem() only answers the right question on Windows. */
    const [cpu, disk, gpu, mem] = await Promise.all([
      cpuPercent(), platform.diskUsage(), gpuRead(), platform.memoryUsage()
    ]);
    const totalMemGB = (mem ? mem.totalBytes : os.totalmem()) / 1073741824;
    const usedMemGB = (mem ? mem.usedBytes : os.totalmem() - os.freemem()) / 1073741824;
    res.json({
      hostname: os.hostname(),
      uptimeSec: os.uptime(),
      loadavg: os.loadavg(),
      cpuPercent: Math.round(cpu * 10) / 10,
      memTotalGB: Math.round(totalMemGB * 100) / 100,
      memUsedGB: Math.round(usedMemGB * 100) / 100,
      memPercent: Math.round((usedMemGB / totalMemGB) * 1000) / 10,
      diskTotalGB: disk ? Math.round(disk.totalGB * 10) / 10 : null,
      diskUsedGB: disk ? Math.round(disk.usedGB * 10) / 10 : null,
      diskPercent: disk ? Math.round(disk.pct * 10) / 10 : null,
      tempC: platform.cpuTemperature(),
      // null quand la machine n'expose pas la charge de son GPU : c'est
      // le cas normal sur un Raspberry Pi, pas une erreur.
      // null when the machine does not expose its GPU load: the normal
      // case on a Raspberry Pi, not an error.
      gpu: gpu || null
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* ---------- IP publique (widget "system", option) / public IP ----------
   Voir server/publicIp.js. ?refresh=1 force une nouvelle interrogation
   malgre le cache. See server/publicIp.js. ?refresh=1 forces a fresh
   query despite the cache. */
const publicIp = require("./publicIp").createPublicIpLookup();
const publicIp6 = require("./publicIp").createPublicIpLookup({ services: require("./publicIp").SERVICES_V6, family: 6 });
app.get("/api/public-ip", async (req, res) => {
  // ?family=6 : adresse publique IPv6 (1.178.0) ; sinon IPv4 comme avant.
  const lookup = String(req.query.family) === "6" ? publicIp6 : publicIp;
  res.json(await lookup.lookup(req.query.refresh === "1"));
});

/* ---------- Analyse reseau (widget "network scan") ----------
   Sans "rescan=1" : renvoie immediatement le dernier resultat connu (ou
   lance un premier scan s'il n'y en a encore jamais eu), pour que
   l'ouverture de la tuile ne bloque jamais sur une analyse de ~10-20s
   si un resultat recent est deja disponible. Le sous-reseau peut etre
   force via ?cidr=192.168.1.0/24 (reglage de la tuile) ; sans ce
   parametre, le sous-reseau du Pi est detecte automatiquement.
   Without "rescan=1": returns the last known result immediately (or
   triggers a first scan if none has ever run yet), so opening the tile
   never blocks on a ~10-20s scan if a recent result is already
   available. The subnet can be forced via ?cidr=192.168.1.0/24 (tile
   setting); without it, the Pi's subnet is auto-detected. */
/* Journal des hotes (server/netBaseline.js) : alimente a la fin de
   CHAQUE analyse reussie, quel que soit l'ecran qui l'a demandee.
   Host journal (server/netBaseline.js): fed at the end of EVERY
   successful scan, whichever screen asked for it. */
networkScan.onScan((result) => {
  netBaseline.save(netBaseline.observe(netBaseline.load(), result));
});

/* Resultat enrichi : noms personnalises + statut par rapport a la
   reference memorisee (nouveau / connu / change), appareils connus
   absents depuis longtemps. Never stored in the scan cache.
   Enriched result: custom names + status relative to the memorized
   reference (new / known / changed), known devices absent for long. */
function networkScanPayload(result, scanning, query) {
  const aliases = netHosts.loadAliases();
  const named = netHosts.applyAliases(result.hosts, aliases);
  const ann = netBaseline.annotate(registryState(aliases), named, aliases, {
    absentHours: Number(query.absentHours) || 0,
    alertRandom: query.alertRandom === "1"
  });
  return {
    scanning,
    hosts: ann.hosts,
    cidr: result.cidr,
    scannedAt: result.scannedAt,
    baseline: ann.baseline,
    absent: ann.absent,
    newCount: ann.newCount,
    alertCount: ann.alertCount,
    changedCount: ann.changedCount,
    network: ann.network,
    self: ann.self ? { id: ann.self.id, name: ann.self.name } : null
  };
}

/* ---------- Referentiel des appareils (1.181.0, server/netRegistry.js) ----------
   Fiches cumulatives par MAC, champs saisis, export et fusion entre
   PiBoard (sans base centrale). Cumulative per-MAC records, user fields,
   export and merge between PiBoards (no central database). */
const netRegistry = require("./netRegistry");
const hostIdentify = require("./hostIdentify");

/* Etat du referentiel, noms de netHosts.json repris (enregistre si besoin).
   Registry state, with netHosts.json names folded in (saved if needed). */
function registryState(aliases) {
  const out = netRegistry.syncNames(netBaseline.load(), aliases || netHosts.loadAliases());
  return out.changed ? netBaseline.save(out.state) : out.state;
}

function registrySummary(st) {
  const hosts = st.baseline ? st.baseline.hosts : {};
  return {
    self: st.self,
    count: Object.keys(hosts).length,
    exportable: Object.entries(hosts).filter(([k, r]) => k.startsWith("mac:") && !r.randomMac).length,
    deleted: Object.keys(st.deleted || {}).length,
    currentNet: st.currentNet,
    networks: Object.entries(st.networks || {}).map(([id, n]) => ({
      id, name: n.name && n.name.v ? n.name.v : null, gatewayIp: n.gatewayIp, gatewayMac: n.gatewayMac,
      cidr: n.cidr, assumed: !!n.assumed, firstSeen: n.firstSeen, lastSeen: n.lastSeen
    })),
    types: netBaseline.DEVICE_TYPES
  };
}

app.get("/api/network-registry", (req, res) => {
  try { res.json(registrySummary(registryState())); }
  catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});

app.get("/api/network-registry/export", (req, res) => {
  try {
    const st = registryState();
    const file = netRegistry.exportRegistry(st);
    const who = String(file.from.name || "piboard").normalize("NFD").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 30) || "piboard";
    res.setHeader("Content-Disposition", `attachment; filename="piboard-referentiel-${who}-${file.exportedAt.slice(0, 10)}.json"`);
    res.json(file);
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});

const bigJson = express.json({ limit: "8mb" });
app.post("/api/network-registry/preview", bigJson, (req, res) => {
  try {
    const aliases = netHosts.loadAliases();
    res.json(netRegistry.planMerge(registryState(aliases), aliases, req.body));
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});

app.post("/api/network-registry/merge", bigJson, (req, res) => {
  try {
    const b = req.body || {};
    const aliases = netHosts.loadAliases();
    const out = netRegistry.applyMerge(registryState(aliases), aliases, b.file, b.choices || {});
    netHosts.saveAliases(out.aliases);
    netBaseline.save(out.state);
    res.json({ ok: true, report: out.report, registry: registrySummary(registryState()) });
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});

app.post("/api/network-registry/device", (req, res) => {
  try {
    const b = req.body || {};
    if (!netBaseline.KEY_RE.test(String(b.key))) return res.status(400).json({ error: "bad key" });
    const before = registryState();
    const next = netRegistry.setFields(before, b.key, b.fields || {});
    netBaseline.save(next);
    // 1.183.0 : un type choisi apprend l'empreinte de l'appareil identifie.
    // A chosen type teaches the identified device's fingerprint.
    const rec = next.baseline && next.baseline.hosts[b.key];
    const was = before.baseline && before.baseline.hosts[b.key];
    const newType = rec && rec.fields && rec.fields.type ? rec.fields.type.v : "";
    const oldType = was && was.fields && was.fields.type ? was.fields.type.v : "";
    if (rec && rec.detected && rec.detected.sig && newType && newType !== oldType) {
      hostIdentify.saveLearned(hostIdentify.learn(hostIdentify.loadLearned(), rec.detected.sig, rec.vendor, newType));
    }
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});

app.post("/api/network-registry/network", (req, res) => {
  try {
    const b = req.body || {};
    netBaseline.save(netRegistry.setNetworkName(registryState(), String(b.id || ""), b.name));
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});

app.post("/api/network-registry/self", (req, res) => {
  try {
    const st = netBaseline.save(netRegistry.setSelfName(registryState(), (req.body || {}).name));
    res.json({ ok: true, self: st.self });
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});

app.get("/api/network-scan", async (req, res) => {
  const forceRescan = req.query.rescan === "1";
  const cidrOverride = req.query.cidr ? String(req.query.cidr) : undefined;
  // Les noms personnalises sont appliques a la volee sur le resultat du
  // scan (jamais stockes dans le cache de scan) : renommer un appareil
  // se voit donc immediatement, sans relancer d'analyse de ~15 s.
  // Custom names are applied on the fly to the scan result (never
  // stored in the scan cache): renaming a device therefore shows up
  // immediately, without re-running a ~15 s scan.
  const cached = networkScan.getState();
  if (!forceRescan && cached.result) {
    return res.json(networkScanPayload(cached.result, cached.scanning, req.query));
  }
  try {
    const result = await networkScan.scanNetwork(cidrOverride);
    res.json(networkScanPayload(result, false, req.query));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Reference des hotes (voir server/netBaseline.js) ----------
   Memoriser les appareils presents a un instant T, puis signaler tout
   nouvel arrivant. Persiste dans data/netBaseline.json.
   Memorize the devices present at a moment T, then flag any newcomer.
   Persisted in data/netBaseline.json. */
function baselineSummary(state) {
  return state.baseline
    ? { at: state.baseline.at, count: Object.keys(state.baseline.hosts).length }
    : null;
}

app.get("/api/network-baseline", (req, res) => {
  const state = netBaseline.load();
  const limit = Math.max(1, Math.min(netBaseline.MAX_LOG, Number(req.query.limit) || 100));
  res.json({
    baseline: baselineSummary(state),
    log: state.log.slice(-limit).reverse()
  });
});

app.post("/api/network-baseline/memorize", (req, res) => {
  try {
    const last = networkScan.getState().result;
    if (!last) return res.status(409).json({ error: "no scan yet" });
    const aliases = netHosts.loadAliases();
    const base = netBaseline.noteNetwork(registryState(aliases), last);
    const net = netBaseline.networkIdOf(last);
    const next = netBaseline.memorize(base, netHosts.applyAliases(last.hosts, aliases), aliases, undefined, net ? net.id : null);
    const added = next.lastMemorize ? next.lastMemorize.added : 0;
    res.json({ ok: true, added, baseline: baselineSummary(netBaseline.save(next)) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/network-baseline/ack", (req, res) => {
  try {
    const keys = (req.body || {}).keys;
    const last = networkScan.getState().result;
    const aliases = netHosts.loadAliases();
    const hosts = last ? netHosts.applyAliases(last.hosts, aliases) : [];
    const next = netBaseline.acknowledge(netBaseline.load(), keys, hosts, aliases);
    res.json({ ok: true, baseline: baselineSummary(netBaseline.save(next)) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/network-baseline/forget", (req, res) => {
  try {
    const next = netBaseline.forget(netBaseline.load(), (req.body || {}).keys);
    res.json({ ok: true, baseline: baselineSummary(netBaseline.save(next)) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/network-baseline/claim", (req, res) => {
  try {
    const out = netBaseline.claim(netBaseline.load(), (req.body || {}).ids);
    netBaseline.save(out.state);
    res.json({ ok: true, granted: out.granted });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.delete("/api/network-baseline", (req, res) => {
  netBaseline.save(netBaseline.reset(netBaseline.load()));
  res.json({ ok: true, baseline: null });
});

/* ---------- Outils de test d'un hote (voir server/hostTools.js) -- 1.174.0 ----------
   Fenetre « hote » de la tuile Analyse reseau. Adresses PRIVEES seulement :
   le serveur ne doit pas servir a sonder Internet.
   Host test tools for the Network scan tile's host window. Private
   addresses only. */
const hostTools = require("./hostTools");
function hostToolIp(req, res) {
  const ip = String((req.body && req.body.ip) || "").trim();
  if (!hostTools.isPrivateIp(ip)) {
    res.status(400).json({ error: "private-only", message: "only local network (private) IPv4 addresses are allowed" });
    return null;
  }
  return ip;
}
app.post("/api/net-tools/ping", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  try { res.json(await hostTools.ping(ip, req.body.count)); }
  catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
app.post("/api/net-tools/ports", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  let ports = null;
  try { if (req.body.ports) ports = hostTools.parsePortList(req.body.ports); }
  catch (e) { return res.status(400).json({ error: "bad-ports", message: String(e.message || e) }); }
  try {
    const extra = ports && req.body.withCommon ? hostTools.COMMON_PORTS.map((p) => p[0]) : [];
    const list = ports ? [...new Set(extra.concat(ports))].sort((a, b) => a - b) : null;
    res.json(await hostTools.scanPorts(ip, list));
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
/* Test de ports en tache de fond : etendue quick / extended / full.
   Background port scan with a scope. */
app.post("/api/net-tools/portscan", (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  const scope = ["quick", "extended", "full"].includes(req.body.scope) ? req.body.scope : "quick";
  let extra = [];
  try { if (req.body.ports) extra = hostTools.parsePortList(req.body.ports); }
  catch (e) { return res.status(400).json({ error: "bad-ports", message: String(e.message || e) }); }
  const list = [...new Set(hostTools.portsForScope(scope).concat(extra))].sort((a, b) => a - b);
  try {
    const job = hostTools.startPortJob(ip, list, { scope });
    res.json(hostTools.getPortJob(job.id));
  } catch (e) { res.status(e.code === "busy" ? 429 : 500).json({ error: e.code || String(e.message || e) }); }
});
app.get("/api/net-tools/portscan/:id", (req, res) => {
  const v = hostTools.getPortJob(req.params.id);
  if (!v) return res.status(404).json({ error: "not-found" });
  res.json(v);
});
app.post("/api/net-tools/portscan/:id/stop", (req, res) => {
  res.json({ ok: hostTools.stopPortJob(req.params.id) });
});
app.post("/api/net-tools/traceroute", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  try { res.json(await hostTools.traceroute(ip)); }
  catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
/* Bouton « Identifier » (1.183.0) : indices locaux en lecture seule,
   type et nom proposes ; resultat garde dans la fiche du referentiel.
   "Identify" button: read-only local clues, proposed type and name;
   result kept in the registry record. */
app.post("/api/net-tools/identify", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  try {
    const b = req.body || {};
    const mac = hostTools.normalizeMac(b.mac);
    const last = networkScan.getState().result;
    const gw = last && last.gateway ? last.gateway.ip : null;
    const seen = last && Array.isArray(last.hosts) ? last.hosts.find((h) => h.ip === ip) : null;
    const result = await hostIdentify.identify({
      ip, mac,
      vendor: (seen && seen.vendor) || (mac ? networkScan.vendorForMac(mac) : null) || b.vendor || null,
      hostname: (seen && seen.hostname) || b.hostname || null,
      isGateway: gw === ip
    });
    const key = mac ? "mac:" + mac : null;
    const st = registryState();
    const inRegistry = !!(key && st.baseline && st.baseline.hosts[key]);
    if (inRegistry && result.type) netBaseline.save(netRegistry.setDetected(st, key, result));
    res.json(Object.assign({ ok: true, key, inRegistry }, result));
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
app.post("/api/net-tools/names", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  try {
    const [system, ptr, mdns, netbios] = await Promise.all([
      platform.reverseLookup(ip, 2000).catch(() => null),
      hostTools.dnsReverse(ip),
      hostTools.mdnsName(ip),
      hostTools.netbiosName(ip)
    ]);
    res.json({ ip, system: system || null, dns: ptr, mdns, netbios });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
/* Sonde ARP : un datagramme force la resolution de l'adresse MAC par le
   noyau, puis on relit la table ARP. ARP probe: a datagram forces the
   kernel to resolve the MAC, then the ARP table is read back. */
app.post("/api/net-tools/arp", async (req, res) => {
  const ip = hostToolIp(req, res); if (!ip) return;
  try {
    const self = networkScan.detectSubnets().some((s) => s.address === ip);
    const t0 = Date.now();
    await networkScan.udpPoke([ip]);
    await new Promise((r) => setTimeout(r, 300));
    const entries = await platform.readArpEntries(new Set([ip]), 3000);
    const e = entries.find((x) => x.ip === ip);
    const info = e ? hostTools.macInfo(e.mac) : null;
    res.json({
      ip, self, ms: Date.now() - t0,
      mac: info ? info.mac : null,
      oui: info ? info.oui : null,
      local: info ? info.local : null,
      multicast: info ? info.multicast : null,
      vendor: info ? networkScan.vendorForMac(info.mac) : null
    });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
app.post("/api/net-tools/wol", async (req, res) => {
  const mac = hostTools.normalizeMac(req.body && req.body.mac);
  if (!mac) return res.status(400).json({ error: "invalid-mac" });
  const ip = String((req.body && req.body.ip) || "");
  try {
    const cidrs = networkScan.detectSubnets().map((s) => s.cidr).filter(Boolean);
    const targets = hostTools.broadcastFor(hostTools.isPrivateIp(ip) ? ip : "0.0.0.0", cidrs);
    const out = await hostTools.wakeOnLan(mac, targets);
    res.json({ ok: out.sent > 0, mac, targets, sent: out.sent });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});

/* ---------- Noms personnalises des hotes (voir server/netHosts.js) ----------
   Persistes dans data/netHosts.json, donc conserves d'une mise a jour
   ou d'une reinstallation a l'autre, et embarques dans les sauvegardes.
   Persisted in data/netHosts.json, hence kept across updates and
   reinstalls, and included in backups. */
app.get("/api/network-hosts", (req, res) => {
  res.json({ aliases: netHosts.loadAliases() });
});

app.post("/api/network-hosts", (req, res) => {
  try {
    const body = req.body || {};
    // Un nom vide supprime l'entree et redonne le nom detecte
    // automatiquement. An empty name deletes the entry and restores
    // the auto-detected name.
    const out = netHosts.renameHost({ mac: body.mac, ip: body.ip }, body.name);
    res.json({ ok: true, key: out.key, aliases: out.aliases });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Export CSV de la table des noms. Meme forme que l'export de l'etat de
   la connexion : le serveur pose Content-Disposition, le navigateur
   telecharge, et le BOM UTF-8 est ajoute ici -- sans lui un tableur
   sous Windows abime les accents des noms d'appareils.
   CSV export of the names table. Same shape as the connection-health
   export: the server sets Content-Disposition, the browser downloads,
   and the UTF-8 BOM is added here -- without it a spreadsheet on
   Windows mangles the accents in device names. */
/* Surveillance d'hotes et de services (tuile "Veille reseau").
   La liste des cibles est passee en parametre plutot que stockee ici :
   elle appartient aux reglages de la tuile, comme pour toutes les
   autres, et deux tuiles peuvent ainsi surveiller deux listes
   differentes sur le meme tableau. Le corps de la sonde est dans
   server/hostWatch.js.

   Methode POST malgre une lecture : la liste peut atteindre une
   vingtaine de lignes avec des URL completes, ce qui passerait mal dans
   une chaine de requete (longueur, encodage, journalisation des URL).

   Host and service monitoring (the "Network watch" tile). The target
   list is passed as a parameter rather than stored here: it belongs to
   the tile's settings, as with every other tile, and two tiles can thus
   watch two different lists on the same board. The probing itself lives
   in server/hostWatch.js.

   POST despite being a read: the list may reach a score of lines with
   full URLs, which would sit badly in a query string (length, encoding,
   URL logging). */
app.post("/api/host-watch", express.json({ limit: "32kb" }), async (req, res) => {
  try {
    res.json(await hostWatch.check(String((req.body && req.body.targets) || "")));
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* ---------- Tuile YouTube / YouTube tile ----------
   Trois routes, aucune ne touche au lecteur (integre cote client, voir
   server/youtube.js pour ce qu'il est et ce qu'il n'est pas) :
     - resolve : ce que l'utilisateur a colle -> une file de videos
       (flux RSS public pour une chaine ou une playlist, sans cle).
     - queue   : une liste collee a la main -> la meme forme.
     - search  : recherche via l'API Data, UNIQUEMENT avec la cle de
       l'utilisateur, lue dans le coffre chiffre de la tuile et jamais
       renvoyee au navigateur.
   Three routes, none of which touches the player (embedded client-side,
   see server/youtube.js for what it is and is not):
     - resolve : what the user pasted -> a queue of videos (public RSS
       feed for a channel or a playlist, no key).
     - queue   : a hand-pasted list -> the same shape.
     - search  : search through the Data API, ONLY with the user's key,
       read from the tile's encrypted vault and never sent back to the
       browser. */
app.get("/api/youtube/:tileId/resolve", async (req, res) => {
  try {
    const apiKey = tileSecrets.get(req.params.tileId, "apiKey") || null;
    res.json(await youtube.resolve(String(req.query.source || ""), apiKey, req.query.limit));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/youtube/queue", express.json({ limit: "32kb" }), (req, res) => {
  res.json({ kind: "queue", title: "", videos: youtube.parseQueue((req.body && req.body.text) || "") });
});

app.get("/api/youtube/:tileId/search", async (req, res) => {
  const apiKey = tileSecrets.get(req.params.tileId, "apiKey");
  if (!apiKey) return res.status(400).json({ error: "missing_key" });
  try {
    res.json(await youtube.search(String(req.query.q || ""), apiKey, {
      max: req.query.max,
      order: req.query.order,
      page: req.query.page
    }));
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/network-hosts/export.csv", (req, res) => {
  try {
    const aliases = netHosts.loadAliases();
    const csv = netHosts.toCsv(aliases, { dialect: req.query.dialect, extras: netRegistry.csvExtras(registryState(aliases)) });
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="piboard-reseau-${stamp}.csv"`);
    res.send("\uFEFF" + csv);
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* Import. Le fichier arrive en texte brut dans le corps de la requete
   (Content-Type: text/csv), pas en multipart : PiBoard n'embarque pas
   d'analyseur multipart, et le navigateur sait tres bien lire le
   fichier choisi puis en poster le contenu. La limite de taille est
   celle d'express.text ci-dessous ; une table de plusieurs centaines
   d'appareils pese quelques dizaines de kilo-octets.
   Import. The file arrives as plain text in the request body
   (Content-Type: text/csv), not as multipart: PiBoard embeds no
   multipart parser, and the browser is perfectly able to read the
   chosen file and post its content. The size limit is that of
   express.text below; a table of several hundred devices weighs a few
   dozen kilobytes. */
app.post("/api/network-hosts/import", express.text({ type: ["text/csv", "text/plain"], limit: "1mb" }), (req, res) => {
  try {
    const body = typeof req.body === "string" ? req.body : String((req.body && req.body.csv) || "");
    if (!body.trim()) return res.status(400).json({ error: "empty file" });
    const out = netHosts.importCsv(body, { mode: req.query.mode });
    // 1.181.0 : noms repris dans le referentiel, puis champs des fiches.
    // Names folded into the registry, then the records' fields.
    const ex = netRegistry.applyCsvExtras(registryState(out.aliases), out.extras);
    if (ex.count) netBaseline.save(ex.state);
    delete out.extras;
    res.json(Object.assign({ ok: true, fieldsUpdated: ex.count }, out));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Programme TV / TV guide (voir server/teleProgram.js) ---------- */

/* Lecture/validation de la partie "source" de la config, commune aux
   deux routes ci-dessous (/api/tele-program a besoin de tout ; /api/
   tele-channels n'a besoin que de savoir OU charger la grille). Liste
   blanche stricte -- voir la note de securite plus bas.
   Reads/validates the "source" part of the config, shared by both
   routes below (/api/tele-program needs all of it; /api/tele-channels
   only needs to know WHERE to load the grid from). Strict whitelist --
   see the security note below. */
function teleProgramSourceConfig(q) {
  const source = ["xmltvfr", "xmltv", "scrape"].includes(String(q.source)) ? String(q.source) : "xmltvfr";
  return {
    source,
    xmltvfrGuide: q.guide === "france" ? "france" : "tnt",
    xmltvUrl: source === "xmltv" ? String(q.xmltvUrl || "") : "",
    scrapeAdapter: String(q.scrapeAdapter || "generic"),
    scrapeUrl: source === "scrape" ? String(q.scrapeUrl || "") : ""
  };
}

app.get("/api/tele-program", async (req, res) => {
  // La config vient des reglages de la tuile, transmis en query. On ne
  // fait confiance qu'a une liste blanche de champs, avec des valeurs
  // contraintes -- rien n'est passe tel quel a un shell ou a une URL
  // arbitraire cote serveur.
  // Config comes from the tile settings, passed as query. We only trust
  // a whitelist of fields, with constrained values -- nothing is passed
  // as-is to a shell or an arbitrary server-side URL.
  const q = req.query;
  const view = ["now", "evening", "late"].includes(String(q.view)) ? String(q.view) : "now";
  const channels = String(q.channels || "")
    .split(",").map((s) => s.trim()).filter(Boolean).slice(0, 60);
  const config = Object.assign(teleProgramSourceConfig(q), {
    view,
    channels,
    eveningStart: /^\d{1,2}:\d{2}$/.test(String(q.eveningStart)) ? String(q.eveningStart) : "21:00",
    lateStart: /^\d{1,2}:\d{2}$/.test(String(q.lateStart)) ? String(q.lateStart) : "22:45",
    // Bornes de la fenetre de demarrage acceptee pour la 1re partie de
    // soiree (v1.7.1) -- voir le commentaire de buildView() dans
    // server/teleProgram.js pour le detail du raisonnement.
    // Bounds of the accepted start window for prime time (v1.7.1) --
    // see buildView()'s comment in server/teleProgram.js for the full
    // reasoning.
    eveningEarliestStart: /^\d{1,2}:\d{2}$/.test(String(q.eveningEarliestStart)) ? String(q.eveningEarliestStart) : "20:00",
    eveningLatestStart: /^\d{1,2}:\d{2}$/.test(String(q.eveningLatestStart)) ? String(q.eveningLatestStart) : "21:30",
    eveningMinDurationMinutes: Number.isFinite(Number(q.eveningMinDuration)) && q.eveningMinDuration !== undefined
      ? Math.max(0, Math.min(180, Number(q.eveningMinDuration))) : undefined,
    lateMinDurationMinutes: Number.isFinite(Number(q.lateMinDuration)) && q.lateMinDuration !== undefined
      ? Math.max(0, Math.min(180, Number(q.lateMinDuration))) : undefined,
    showThumbnails: q.thumbnails !== "0",
    ttlMs: 30 * 60 * 1000
  });
  try {
    const result = await teleProgram.getView(config, {});
    res.json(result);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* Grille horaire complete (voir teleProgram.getGrid) : TOUS les
   programmes de chaque chaine sur une fenetre [maintenant - N heures,
   maintenant + M heures], pour l'affichage en grille facon magazine TV
   du widget Programme TV. Meme liste blanche de champs et meme cache
   que /api/tele-program ci-dessus -- seule la selection des programmes
   change. Les bornes de la fenetre sont re-verifiees dans getGrid()
   (une requete forgee a la main ne peut pas demander 30 jours de
   guide sur 400 chaines).
   Full time grid (see teleProgram.getGrid): EVERY program on each
   channel over a [now - N hours, now + M hours] window, for the TV
   guide widget's magazine-style grid display. Same field whitelist and
   same cache as /api/tele-program above -- only the program selection
   differs. Window bounds are re-checked inside getGrid() (a
   hand-crafted request can't ask for 30 days of guide across 400
   channels). */
app.get("/api/tele-program/grid", async (req, res) => {
  const q = req.query;
  const channels = String(q.channels || "")
    .split(",").map((s) => s.trim()).filter(Boolean).slice(0, 60);
  const config = Object.assign(teleProgramSourceConfig(q), {
    channels,
    hoursBefore: Number.isFinite(Number(q.hoursBefore)) ? Number(q.hoursBefore) : 1,
    hoursAfter: Number.isFinite(Number(q.hoursAfter)) ? Number(q.hoursAfter) : 6,
    showThumbnails: q.thumbnails !== "0",
    ttlMs: 30 * 60 * 1000
  });
  try {
    const result = await teleProgram.getGrid(config, {});
    res.json(result);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* Liste des chaines REELLEMENT disponibles pour la source configuree --
   utilisee par le bouton "Parcourir les chaines disponibles" du widget
   Programme TV (voir fieldMarkup() / le gestionnaire ".field-browse-btn"
   dans app.js). AVANT v1.7.4, cette route renvoyait toujours la meme
   liste TNT figee (~28 chaines), quelle que soit la source configuree :
   en choisissant le guide "France (~400 chaines)", rien ne permettait a
   l'utilisateur de decouvrir puis d'ajouter les ~370 chaines
   supplementaires a la liste de sa tuile -- il ne voyait donc toujours
   que les chaines TNT presentes par defaut dans son champ "Chaines".
   Desormais, la grille reellement configuree (TNT, France, XMLTV
   personnalise ou scraping) est chargee -- via le meme cache que /api/
   tele-program, donc sans cout reseau supplementaire au second appel --
   et la liste effectivement presente dans cette grille est renvoyee.
   Repli sur la liste TNT statique en cas d'echec (source injoignable,
   guide non encore selectionne...) pour que le bouton reste utile meme
   hors ligne ou pendant la configuration initiale.

   List of channels ACTUALLY available for the configured source -- used
   by the TV guide widget's "Browse available channels" button (see
   fieldMarkup() / the ".field-browse-btn" handler in app.js). BEFORE
   v1.7.4, this route always returned the same fixed DTT list
   (~28 channels), whatever source was configured: picking the "France
   (~400 channels)" guide gave the user no way to discover, then add,
   the ~370 extra channels to their tile's list -- they kept seeing only
   the DTT channels present by default in their "Channels" field.
   The actually configured grid (DTT, France, custom XMLTV, or scraping)
   is now loaded -- through the same cache as /api/tele-program, so no
   extra network cost on the second call -- and the list truly present in
   that grid is returned. Falls back to the static DTT list on failure
   (unreachable source, guide not yet picked...) so the button stays
   useful even offline or during initial setup. */
app.get("/api/tele-channels", async (req, res) => {
  const config = Object.assign(teleProgramSourceConfig(req.query), { ttlMs: 30 * 60 * 1000 });
  try {
    const grid = await teleProgram.loadGrid(config, {});
    const list = Array.from(grid.channels.values())
      .map((c) => ({ id: c.id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    if (list.length) return res.json(list);
    // Grille chargee mais vide (source atypique) : repli.
    // Grid loaded but empty (unusual source): fall back.
    throw new Error("grille vide");
  } catch (e) {
    res.json(teleProgram.DEFAULT_CHANNELS.map((c) => ({ id: c.aliases[0] || c.name, name: c.name })));
  }
});

/* Proxy d'IMAGE (binaire) pour les vignettes de programme. Distinct de
   /api/proxy qui ne renvoie que du texte : ici on relaie les octets et
   le type MIME, en se limitant aux types image. Evite les soucis de
   CORS/mixed-content et permet un cache cote navigateur.
   Binary IMAGE proxy for program thumbnails. Distinct from /api/proxy
   which only returns text: here we relay the bytes and MIME type,
   restricted to image types. Avoids CORS/mixed-content issues and
   enables browser-side caching. */
app.get("/api/image-proxy", async (req, res) => {
  const target = String(req.query.url || "");
  let parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    return res.status(400).json({ error: "invalid url" });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return res.status(400).json({ error: "only http(s) urls are allowed" });
  }
  try {
    const controller = new AbortController();
    /* QUINZE SECONDES ETAIENT TROP COURTES, et le defaut etait invisible.
       Overpass -- le service public qui interroge OpenStreetMap -- met
       couramment vingt a trente secondes quand il est charge : une
       requete mesuree a mis 29 secondes avant de repondre, alors que la
       MEME requete avait repondu en huit secondes le matin. Le relais
       l'abandonnait donc a la quinzieme, et la tuile annoncait
       tranquillement qu'aucun trace n'existait. Le delai passe a
       quarante secondes POUR TOUT LE MONDE : aucune des sources lues par
       PiBoard ne gagne a etre coupee a quinze secondes, et un flux lent
       vaut mieux qu'un flux absent.
       FIFTEEN SECONDS WAS TOO SHORT, and the defect was invisible.
       Overpass commonly takes twenty to thirty seconds when busy: one
       measured query took 29 seconds, where the SAME query had answered
       in eight that morning. The relay gave up at fifteen and the tile
       calmly announced that no outline existed. Raised to forty seconds
       FOR EVERY SOURCE: none of the feeds PiBoard reads gains from being
       cut at fifteen, and a slow feed beats an absent one. */
    const timer = setTimeout(() => controller.abort(), 40000);
    const upstream = await fetch(parsed.href, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "PiBoard/0.1 (+https://github.com/jihemezes/piboard)",
        /* SANS CETTE ENTETE, OVERPASS REFUSE EN 406. Il regarde l'Accept
           de la requete, et un relais qui n'en envoie aucun se fait
           parfois servir une erreur plutot que la donnee demandee.
           L'annoncer large ne coute rien et ferme la question.
           WITHOUT THIS HEADER OVERPASS ANSWERS 406: it looks at the
           request's Accept, and a relay sending none is sometimes served
           an error rather than the data. */
        "Accept": "*/*"
      }
    });
    clearTimeout(timer);
    const type = upstream.headers.get("content-type") || "";
    if (!type.startsWith("image/")) {
      return res.status(415).json({ error: "not an image", type });
    }
    const ab = await upstream.arrayBuffer();
    res.status(upstream.status);
    res.set("Content-Type", type);
    res.set("Cache-Control", "public, max-age=3600");
    res.send(Buffer.from(ab));
  } catch (e) {
    res.status(502).json({ error: "upstream image fetch failed", detail: String(e.message || e) });
  }
});

/* Voir server/webviewProxy.js pour le detail complet : sert une page
   tierce depuis l'origine de PiBoard plutot que de la charger
   directement dans l'iframe du widget "Page web", pour contourner le
   blocage d'affichage en iframe (X-Frame-Options/CSP) qu'un site peut
   poser -- sinon une page blanche silencieuse, sans la moindre erreur
   visible.
   See server/webviewProxy.js for the full detail: serves a third-party
   page from PiBoard's own origin rather than loading it directly in
   the "Web page" widget's iframe, to work around iframe-embedding
   blocks (X-Frame-Options/CSP) a site may set -- otherwise a silent
   blank page, with no visible error at all. */
app.get("/api/webview-proxy", async (req, res) => {
  // Filet de securite indispensable ici : SANS lui, une exception
  // imprevue (reseau, TLS, ou un cas non couvert par les try/catch
  // internes de webviewProxy.js) laisse la requete sans reponse --
  // Express 4 ne rattrape PAS automatiquement le rejet d'une promesse
  // dans un gestionnaire async. Le navigateur voit alors une connexion
  // qui ne repond jamais et affiche sa propre page d'erreur generique
  // ("This page couldn't load"), DANS l'iframe -- distinct de la page
  // d'erreur maison ci-dessous, qui elle necessite une reponse HTTP
  // recue avec succes pour s'afficher. Log cote serveur pour permettre
  // un diagnostic si le cas se represente.
  // Essential safety net here: WITHOUT it, an unexpected exception
  // (network, TLS, or a case not covered by webviewProxy.js's own
  // try/catch blocks) leaves the request without a response -- Express
  // 4 does NOT automatically catch a rejected promise inside an async
  // handler. The browser then sees a connection that never responds
  // and shows its own generic error page ("This page couldn't load"),
  // INSIDE the iframe -- distinct from the custom error page below,
  // which itself requires a successfully received HTTP response to
  // display. Logged server-side to allow diagnosis if this recurs.
  try {
    const result = await webviewProxy.proxyPage(String(req.query.url || ""));
    if (!result.ok) {
      // Page HTML minimale plutot qu'une reponse JSON brute : c'est ce
      // que l'iframe du widget affichera directement -- un message
      // lisible vaut mieux qu'un JSON illisible ou (pire) une page
      // blanche qui laisse croire a une panne silencieuse.
      // Minimal HTML page rather than a raw JSON response: this is what
      // the widget's iframe will display directly -- a readable message
      // beats unreadable JSON or (worse) a blank page that looks like a
      // silent failure.
      console.warn("[piboard] webview-proxy echec ->", req.query.url, JSON.stringify(result.error));
      res.status(result.status || 502);
      res.set("Content-Type", "text/html; charset=utf-8");
      res.set("Cache-Control", "no-store");
      return res.send(webviewProxy.errorPageHtml(result.error));
    }
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "no-store");
    res.send(result.html);
  } catch (e) {
    console.error("[piboard] webview-proxy exception non geree ->", req.query.url, e);
    if (!res.headersSent) {
      res.status(502);
      res.set("Content-Type", "text/html; charset=utf-8");
      res.set("Cache-Control", "no-store");
      res.send(webviewProxy.errorPageHtml(String(e.message || e)));
    }
  }
});

/* Rendu de la page EN IMAGE via Chromium headless (voir
   server/webviewShot.js) : troisieme approche, celle qui ne depend
   d'aucune cooperation du site -- ni iframe, ni reecriture de HTML.
   Resultat fixe (pas d'interaction), mais fonctionne partout.
   Renders the page AS AN IMAGE through headless Chromium (see
   server/webviewShot.js): third approach, the one depending on no
   cooperation from the site -- no iframe, no HTML rewriting. Static
   result (no interaction), but works everywhere. */
app.get("/api/webview-shot", async (req, res) => {
  try {
    const url = webviewProxy.normalizeUrl(String(req.query.url || ""));
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return res.status(400).json({ error: "invalid url" });
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return res.status(400).json({ error: "only http(s) urls are allowed" });
    }
    const result = await webviewShot.capture(parsed.href, {
      width: Number(req.query.w) || 1280,
      height: Number(req.query.h) || 800
    });
    if (!result.ok) {
      console.warn("[piboard] webview-shot echec ->", parsed.href, result.error);
      return res.status(502).json({ error: result.error, installHint: result.installHint });
    }
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "no-store");
    res.send(result.buffer);
  } catch (e) {
    console.error("[piboard] webview-shot exception non geree ->", req.query.url, e);
    if (!res.headersSent) res.status(502).json({ error: String(e.message || e) });
  }
});

/* Voir server/crypto.js pour le detail complet : proxy CoinGecko avec
   cache et repli sur la derniere valeur connue -- l'API publique sans
   cle est plafonnee a seulement 5-15 requetes/minute, PAR ADRESSE IP,
   partagee par tout le foyer. Appeler directement depuis le navigateur
   (comportement d'avant cette route) epuise ce quota en quelques
   rafraichissements, d'ou des echecs frequents et imprevisibles.
   See server/crypto.js for the full detail: CoinGecko proxy with
   caching and fallback to the last known value -- the keyless public
   API is capped at only 5-15 requests/minute, PER IP ADDRESS, shared
   by the whole household. Calling it directly from the browser (the
   behavior before this route) exhausts that quota within a few
   refreshes, hence frequent, unpredictable failures. */
app.get("/api/crypto/prices", async (req, res) => {
  const ids = String(req.query.ids || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const currency = String(req.query.currency || "eur").toLowerCase();
  if (!ids.length) return res.status(400).json({ error: "missing ids" });
  try {
    const result = await crypto.getPrices(ids, currency);
    // Symbole boursier connu (ex. "BTC" pour "bitcoin"), quand la piece
    // fait partie de la table geree par Binance (voir
    // server/cryptoBinance.js) -- sert cote widget a afficher un logo,
    // sans appel supplementaire a une source externe.
    // Known ticker symbol (e.g. "BTC" for "bitcoin"), when the coin is
    // part of the table managed by Binance (see
    // server/cryptoBinance.js) -- used tile-side to show a logo,
    // without an extra call to an external source.
    result.symbols = crypto.symbolsFor(ids);
    res.set("Cache-Control", "no-store");
    res.json(result);
  } catch (e) {
    console.warn("[piboard] crypto prices echec ->", ids.join(","), e.message || e);
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/crypto/chart", async (req, res) => {
  const id = String(req.query.id || "").trim();
  const currency = String(req.query.currency || "eur").toLowerCase();
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 1));
  if (!id) return res.status(400).json({ error: "missing id" });
  try {
    const result = await crypto.getChart(id, currency, days);
    result.symbol = crypto.symbolsFor([id])[id] || null;
    res.set("Cache-Control", "no-store");
    res.json(result);
  } catch (e) {
    console.warn("[piboard] crypto chart echec ->", id, days, e.message || e);
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/layout", (req, res) => {
  res.json(store.read("layout", DEFAULT_LAYOUT));
});

app.put("/api/layout", (req, res) => {
  const layout = req.body;
  if (!layout || !Array.isArray(layout.tiles)) {
    return res.status(400).json({ error: "layout.tiles must be an array" });
  }
  layout.version = (store.read("layout", DEFAULT_LAYOUT).version || 0) + 1;
  layout.updatedAt = new Date().toISOString();
  store.write("layout", layout);
  broadcast("layout", { version: layout.version, source: req.get("x-piboard-client") || null });
  res.json({ ok: true, version: layout.version });
});

/* ---------- Bibliotheque de configurations de tuiles / saved tile
   configurations library (voir server/tileConfigs.js) ---------- */

app.get("/api/tile-configs/:widgetId", (req, res) => {
  try {
    res.json(tileConfigs.listConfigs(req.params.widgetId));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.put("/api/tile-configs/:widgetId", (req, res) => {
  try {
    const title = req.body && req.body.title;
    const settings = req.body && req.body.settings;
    res.json(tileConfigs.saveConfig(req.params.widgetId, title, settings));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.delete("/api/tile-configs/:widgetId/:title", (req, res) => {
  try {
    res.json(tileConfigs.deleteConfig(req.params.widgetId, req.params.title));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Version affichee en bas de la fenetre de reglages generaux (voir
   fetchAppVersion() dans public/app.js). Lue une seule fois au demarrage
   depuis package.json -- source unique de verite pour le numero de
   version, evitant de devoir le mettre a jour a la main a deux endroits
   (package.json ET le HTML) a chaque nouvelle version.
   Version shown at the bottom of the general settings window (see
   fetchAppVersion() in public/app.js). Read once at startup from
   package.json -- single source of truth for the version number,
   avoiding having to update it by hand in two places (package.json AND
   the HTML) on every new release. */
const APP_VERSION = require("../package.json").version;

app.get("/api/version", (req, res) => {
  /* La plateforme accompagne la version : c'est ce qu'un rapport de bug
     doit porter, et le navigateur ne sait pas distinguer un Raspberry
     Pi d'un PC sous Linux (voir « Participer » dans les reglages).
     The platform travels with the version: it is what a bug report must
     carry, and the browser cannot tell a Raspberry Pi from a Linux PC. */
  const names = { win32: "Windows", darwin: "macOS", linux: "Linux" };
  let platformName = names[process.platform] || process.platform;
  if (process.platform === "linux") {
    try {
      const model = fs.readFileSync("/proc/device-tree/model", "utf8").replace(/\0+$/, "").trim();
      if (model) platformName = model;             // « Raspberry Pi 4 Model B Rev 1.5 »
    } catch (e) { /* machine sans arborescence materielle : Linux tout court */ }
  }
  res.json({
    version: APP_VERSION,
    platform: process.platform,
    platformName,
    arch: process.arch,
    node: process.versions.node,
    desktop: !!process.versions.electron
  });
});

// Sert le contenu brut de CHANGELOG.md (a la racine du projet, pas dans
// public/ donc pas accessible via le middleware statique) pour que
// l'aide integree puisse afficher les nouveautes sans quitter le
// tableau. Lecture a chaque appel plutot que mise en cache au demarrage
// : le fichier peut changer suite a une mise a jour sans redemarrer le
// serveur. Serves CHANGELOG.md's raw content (at the project root, not
// in public/ so not reachable via the static middleware) so the
// built-in help can show what's new without leaving the board. Read on
// every call rather than cached at startup: the file can change after
// an update without restarting the server.
app.get("/api/changelog", (req, res) => {
  try {
    const text = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
    res.set("Content-Type", "text/plain; charset=utf-8").send(text);
  } catch (e) {
    res.status(404).json({ error: "changelog not found" });
  }
});

/* Les NOUVEAUTES, qui ne sont PAS le changelog : meme format bilingue,
   mais ecrites pour qui se sert de PiBoard plutot que pour qui le
   developpe -- seules y figurent les versions qui ont apporte ou change
   une fonctionnalite. Le changelog reste servi par la route ci-dessus,
   et reste la reference technique.
   What's new, which is NOT the changelog: same bilingual format, but
   written for whoever uses PiBoard rather than whoever develops it --
   only versions that added or changed a feature appear. */
app.get("/api/whatsnew", (req, res) => {
  try {
    const text = fs.readFileSync(path.join(__dirname, "..", "WHATSNEW.md"), "utf8");
    res.set("Content-Type", "text/plain; charset=utf-8").send(text);
  } catch (e) {
    res.status(404).json({ error: "whatsnew not found" });
  }
});

app.get("/api/settings", (req, res) => {
  res.json(Object.assign({}, DEFAULT_SETTINGS, store.read("settings", {})));
});

app.put("/api/settings", (req, res) => {
  const merged = Object.assign({}, DEFAULT_SETTINGS, store.read("settings", {}), req.body || {});
  store.write("settings", merged);
  broadcast("settings", { source: req.get("x-piboard-client") || null });
  res.json(merged);
});

/* Etat libre par widget (ex : contenu du bloc-notes)
   Free per-widget state (e.g. notes content) */
app.get("/api/state/:key", (req, res) => {
  try {
    res.json({ key: req.params.key, value: store.read("state." + req.params.key, null) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.put("/api/state/:key", (req, res) => {
  try {
    store.write("state." + req.params.key, req.body ? req.body.value : null);
    broadcast("state", { key: req.params.key, source: req.get("x-piboard-client") || null });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Photo de fond meteo (widget "weather") ---------- */
const { getWeatherPhoto } = require("./weatherPhoto");

app.get("/api/weather-photo/:condition", async (req, res) => {
  try {
    const photo = await getWeatherPhoto(req.params.condition, fetch);
    res.json(photo);
  } catch (e) {
    res.status(502).json({ error: "photo unavailable" });
  }
});

/* ---------- Diaporama : photos televersees (mode "upload") ----------
   Stockage local sous data/media/<tileId>/. Chaque tuile a son propre
   dossier. Local storage under data/media/<tileId>/. Each tile has its
   own folder. */
const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      try {
        cb(null, media.ensureDir(req.params.tileId));
      } catch (e) {
        cb(e);
      }
    },
    filename: (req, file, cb) => cb(null, media.safeFilename(file.originalname))
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    cb(null, media.ALLOWED_EXT.has(ext));
  }
});

/* Televersement vers la bibliotheque : en MEMOIRE, contrairement aux
   photos de tuile. C'est library.addUserFile qui ecrit, apres avoir
   valide la section, l'extension et rendu le nom unique -- laisser
   multer ecrire d'abord obligerait a defaire un fichier deja pose en
   cas de refus.
   Upload to the library: in MEMORY, unlike tile photos. library.addUserFile
   does the writing, after validating the section and the extension and
   making the name unique -- letting multer write first would mean undoing
   an already-placed file on refusal. */
const libraryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 20 }
});

app.get("/api/media/:tileId", (req, res) => {
  if (!media.isValidTileId(req.params.tileId)) return res.status(400).json({ error: "invalid tile id" });
  try {
    const items = media.listMedia(req.params.tileId).map((it) => ({
      name: it.name, size: it.size,
      url: "/media/" + req.params.tileId + "/" + encodeURIComponent(it.name)
    }));
    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/media/:tileId", (req, res) => {
  if (!media.isValidTileId(req.params.tileId)) return res.status(400).json({ error: "invalid tile id" });
  const existing = media.listMedia(req.params.tileId).length;
  if (existing >= media.MAX_FILES_PER_TILE) {
    return res.status(400).json({ error: "too many files (max " + media.MAX_FILES_PER_TILE + ")" });
  }
  mediaUpload.array("photos", 20)(req, res, (err) => {
    if (err) return res.status(400).json({ error: String(err.message || err) });
    res.json({ ok: true, uploaded: (req.files || []).length });
  });
});

/* « Dupliquer vers… » (1.154.0) : recopie les images et les secrets d'une
   tuile sous un nouvel identifiant (voir server/tileCopy.js).
   "Duplicate to…": copies a tile's images and secrets under a new id. */
app.post("/api/tiles/:tileId/duplicate", express.json({ limit: "4kb" }), (req, res) => {
  try {
    const report = require("./tileCopy").duplicate(req.params.tileId, String((req.body || {}).to || ""), require("./tileSecrets"));
    res.json(Object.assign({ ok: true }, report));
  } catch (e) {
    res.status(400).json({ error: String((e && e.message) || e) });
  }
});

app.delete("/api/media/:tileId/:filename", (req, res) => {
  if (!media.isValidTileId(req.params.tileId)) return res.status(400).json({ error: "invalid tile id" });
  try {
    media.deleteMedia(req.params.tileId, decodeURIComponent(req.params.filename));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Bibliotheque d'images / image library ----------
   Voir server/library.js pour le pourquoi des deux origines (lot livre
   dans public/library/, ajouts de l'utilisateur dans data/library/).
   Les routes ci-dessous ne font que les exposer ; les tuiles, elles,
   continuent de passer par l'API media -- choisir une image de la
   bibliotheque la COPIE dans le dossier de la tuile (derniere route).
   See server/library.js for the reasoning behind the two origins
   (shipped lot in public/library/, user additions in data/library/).
   The routes below merely expose them; the tiles keep going through the
   media API -- choosing a library image COPIES it into the tile's
   folder (last route). */
app.get("/api/library", (req, res) => {
  try {
    const section = req.query.section;
    res.json({
      sections: library.SECTIONS,
      categories: library.categories(section),
      items: library.list(section, { includeHidden: req.query.hidden === "1" })
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* Les fichiers ne sont PAS servis par express.static sur les deux
   dossiers : un seul point d'entree, qui resout l'identifiant et refuse
   tout ce qui n'est pas un element connu. Le lot livre est sous
   public/, donc deja accessible en statique -- mais passer par ici rend
   les deux origines identiques pour le client, qui n'a pas a savoir ou
   vit un fichier.
   Files are NOT served by express.static over both folders: a single
   entry point, which resolves the id and refuses anything that is not a
   known item. The shipped lot lives under public/, hence already
   statically reachable -- but going through here makes both origins
   identical to the client, which need not know where a file lives. */
app.get("/api/library/file/:id", (req, res) => {
  const full = library.fileOf(decodeURIComponent(req.params.id));
  if (!full) return res.status(404).end();
  // Un SVG ouvert directement dans l'onglet ne doit pas pouvoir executer de
  // script dans l'origine de PiBoard : meme depuis <img> rien ne change,
  // mais ici la page est neutralisee. An SVG opened directly in a tab must
  // not be able to run script in PiBoard's origin: nothing changes from an
  // <img>, but here the page is neutralised.
  res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.sendFile(full, { maxAge: "7d" });
});

app.get("/api/library/thumb/:id", (req, res) => {
  const full = library.thumbFileOf(decodeURIComponent(req.params.id));
  if (!full) return res.status(404).end();
  res.sendFile(full, { maxAge: "7d" });
});

/* Noms de fichiers televerses : multer les decode en latin1, ce qui
   transforme « Ete.jpg » accentue en « Ã‰te.jpg ». On retablit l'UTF-8
   quand le resultat est valide, sinon on garde le nom tel quel.
   Uploaded file names: multer decodes them as latin1, turning an accented
   name into mojibake. UTF-8 is restored when the result is valid, else
   the name is kept as is. */
function uploadedName(name) {
  const raw = String(name || "");
  try {
    const fixed = Buffer.from(raw, "latin1").toString("utf8");
    return fixed.includes("\uFFFD") ? raw : fixed;
  } catch (e) {
    return raw;
  }
}

/* Televersement groupe : chaque fichier est traite pour lui-meme. Un
   fichier refuse (mauvais type, bibliotheque pleine) ne fait plus perdre
   les autres ; la reponse dit lesquels sont passes et lesquels non.
   Grouped upload: every file is handled on its own. A refused file
   (wrong type, library full) no longer loses the others; the answer says
   which went through and which did not. */
app.post("/api/library/:section", (req, res) => {
  if (!library.isSection(req.params.section)) return res.status(400).json({ error: "unknown section" });
  libraryUpload.array("images", 20)(req, res, (err) => {
    if (err) return res.status(400).json({ error: String(err.message || err) });
    const added = [];
    const rejected = [];
    for (const f of req.files || []) {
      const name = uploadedName(f.originalname);
      try {
        added.push(library.addUserFile(req.params.section, name, f.buffer, {
          name: req.body && req.body.name,
          category: req.body && req.body.category,
          tone: req.body && req.body.tone,
          author: req.body && req.body.author,
          license: req.body && req.body.license
        }));
      } catch (e) {
        rejected.push({ name, error: String(e.message || e) });
      }
    }
    if (!added.length && rejected.length) {
      return res.status(400).json({ error: rejected[0].error, rejected });
    }
    res.json({ ok: true, added, rejected });
  });
});

/* Retoucher un ajout personnel (libelle, categorie, clair/sombre) ou le
   deplacer vers une autre section. Les elements livres ne sont ni l'un
   ni l'autre : le serveur repond 400 « not a user item ».
   Edit a personal addition (label, category, light/dark) or move it to
   another section. Shipped items are neither: the server answers 400
   "not a user item". */
app.patch("/api/library/:id", express.json({ limit: "4kb" }), (req, res) => {
  try {
    const id = decodeURIComponent(req.params.id);
    const entry = library.updateUserMeta(id, req.body || {});
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/library/:id/move", express.json({ limit: "1kb" }), (req, res) => {
  try {
    const id = library.moveUserFile(decodeURIComponent(req.params.id), String((req.body || {}).section || ""));
    res.json({ ok: true, id });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Ajout par adresse web, et place occupee. Web-address import, and the
   space taken. */
app.post("/api/library-url", express.json({ limit: "4kb" }), async (req, res) => {
  const b = req.body || {};
  try {
    const id = await library.addFromUrl(String(b.section || ""), String(b.url || ""), {
      name: b.name, category: b.category, tone: b.tone
    });
    res.json({ ok: true, id });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.get("/api/library-usage", (req, res) => {
  try {
    res.json(library.usage());
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* Suppression d'un ajout personnel, ou masquage d'un element livre :
   une seule route, le serveur choisit selon l'origine. L'utilisateur
   fait le meme geste dans les deux cas et obtient le meme resultat
   visible ; l'interface, elle, dit lequel des deux a eu lieu.
   Deleting a personal addition, or hiding a shipped item: one route,
   the server picks by origin. The user makes the same gesture in both
   cases and gets the same visible result; the interface does say which
   of the two happened. */
app.delete("/api/library/:id", (req, res) => {
  const parsed = library.parseId(decodeURIComponent(req.params.id));
  if (!parsed) return res.status(400).json({ error: "invalid id" });
  try {
    if (parsed.origin === "user") {
      library.removeUserFile(decodeURIComponent(req.params.id));
      return res.json({ ok: true, action: "deleted" });
    }
    library.setHidden(decodeURIComponent(req.params.id), true);
    res.json({ ok: true, action: "hidden" });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Catalogue en ligne : lister, puis recuperer un element choisi. Le
   serveur ne telecharge JAMAIS de lui-meme -- pas de pre-chargement en
   arriere-plan sur une connexion dont on ne sait rien.
   Online catalogue: list, then fetch a chosen item. The server NEVER
   downloads on its own -- no background pre-fetching over a connection
   we know nothing about. */
app.get("/api/library-catalog", async (req, res) => {
  try {
    res.json(await library.catalog());
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.post("/api/library-catalog/fetch", express.json({ limit: "8kb" }), async (req, res) => {
  try {
    const id = await library.fetchFromCatalog(req.body && req.body.entry);
    res.json({ ok: true, id });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/library/:id/restore", (req, res) => {
  const parsed = library.parseId(decodeURIComponent(req.params.id));
  if (!parsed) return res.status(400).json({ error: "invalid id" });
  library.setHidden(decodeURIComponent(req.params.id), false);
  res.json({ ok: true });
});

/* Le pont entre la bibliotheque et les tuiles : copier l'image choisie
   dans le dossier media de la tuile. C'est une COPIE et non une
   reference, pour une raison de fond : une page qui utilise un fond ne
   doit pas se retrouver nue parce que l'image a ete retiree de la
   bibliotheque, ou parce qu'une mise a jour a renomme un fichier livre.
   Le cout est quelques mega-octets dupliques, ce qui est sans commune
   mesure avec un tableau de bord mural qui se vide tout seul.
   The bridge between the library and the tiles: copying the chosen
   image into the tile's media folder. A COPY rather than a reference,
   for a substantive reason: a page using a background must not end up
   bare because the image was removed from the library, or because an
   update renamed a shipped file. The cost is a few duplicated
   megabytes, nothing next to a wall dashboard emptying itself. */
app.post("/api/media/:tileId/from-library", express.json({ limit: "8kb" }), (req, res) => {
  if (!media.isValidTileId(req.params.tileId)) return res.status(400).json({ error: "invalid tile id" });
  const id = String((req.body && req.body.id) || "");
  const parsed = library.parseId(id);
  const source = library.fileOf(id);
  if (!parsed || !source) return res.status(404).json({ error: "unknown library item" });
  try {
    const dir = media.ensureDir(req.params.tileId);
    const ext = path.extname(parsed.file);
    let name = media.safeFilename(parsed.file);
    let n = 1;
    while (fs.existsSync(path.join(dir, name))) {
      name = media.safeFilename(path.basename(parsed.file, ext) + "-" + (++n) + ext);
    }
    fs.copyFileSync(source, path.join(dir, name));
    res.json({ ok: true, name, url: "/media/" + req.params.tileId + "/" + encodeURIComponent(name) });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/media/:tileId/:filename", (req, res) => {
  if (!media.isValidTileId(req.params.tileId)) return res.status(400).end();
  try {
    const full = media.resolveFile(req.params.tileId, decodeURIComponent(req.params.filename));
    res.sendFile(full);
  } catch (e) {
    res.status(404).end();
  }
});

/* ---------- Diaporama : dossier local arbitraire (mode "folder") ----------
   Un partage NAS/SMB monte au niveau du systeme d'exploitation, ou un
   dossier synchronise par rclone depuis un service cloud. Voir le README
   pour des exemples de montage. A local NAS/SMB share mounted at the OS
   level, or a folder synced by rclone from a cloud service. See the
   README for mount examples. */
app.get("/api/local-folder", (req, res) => {
  try {
    const items = localFolder.listLocalFolder(String(req.query.path || ""));
    res.json({ items: items.map((it) => ({ name: it.name, url: "/api/local-folder-file?path=" + encodeURIComponent(req.query.path) + "&name=" + encodeURIComponent(it.name) })) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.get("/api/local-folder-file", (req, res) => {
  try {
    const full = localFolder.resolveLocalFile(String(req.query.path || ""), String(req.query.name || ""));
    res.sendFile(full);
  } catch (e) {
    res.status(404).end();
  }
});

/* ---------- Diaporama : cle(s) USB connectee(s) (mode "usb") ----------
   Zero configuration cote utilisateur : on lit ce qui est deja monte
   automatiquement par Pi OS Desktop sous /media/<utilisateur>/<nom>. Voir
   server/usbMedia.js. Zero user configuration: reads what Pi OS Desktop
   has already auto-mounted under /media/<user>/<name>. See
   server/usbMedia.js. */
app.get("/api/usb-media", (req, res) => {
  try {
    const { volumes, items } = usbMedia.listUsbImages();
    res.json({
      volumes: volumes.map((v) => ({ label: v.label })),
      items: items.map((it) => ({
        name: it.relPath,
        url: "/api/usb-media-file?volume=" + encodeURIComponent(it.volumePath) + "&name=" + encodeURIComponent(it.relPath)
      }))
    });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.get("/api/usb-media-file", (req, res) => {
  try {
    const full = usbMedia.resolveUsbFile(String(req.query.volume || ""), String(req.query.name || ""));
    res.sendFile(full);
  } catch (e) {
    res.status(404).end();
  }
});

/* ---------- Photos (macOS) : phototheque en lecture seule ----------
   Source du diaporama (mode "photos") et de l'import dans la
   bibliotheque d'images. Voir server/photosLibrary.js. Jamais d'ecriture
   dans la phototheque. Photos (macOS): read-only library, slideshow
   source and import into the image library. See server/photosLibrary.js. */
function photosLibraryFrom(q) {
  const wanted = String((q && q.library) || "").trim();
  if (wanted) {
    if (!photosLibrary.isLibraryPath(wanted)) throw Object.assign(new Error("invalid library"), { status: 400 });
    return wanted;
  }
  const found = photosLibrary.discoverLibraries();
  if (!found.length) throw Object.assign(new Error("no library"), { status: 404 });
  return found[0].path;
}

function photosFail(res, e) {
  const code = e && e.code;
  if (code === "EPERM" || code === "EACCES") return res.status(403).json({ error: "permission" });
  res.status((e && e.status) || 400).json({ error: String((e && e.message) || e) });
}

function photosOpts(q) {
  const o = photosOptsBase(q);
  if (q.selection != null && q.selection !== "") o.selection = photosLibrary.normalizeSelection(q.selection);
  return o;
}

function photosOptsBase(q) {
  return {
    source: ["favorites", "recent", "album", "selection"].includes(q.source) ? q.source : "all",
    album: String(q.album || ""),
    order: ["oldest", "random"].includes(q.order) ? q.order : "recent",
    orient: ["landscape", "portrait"].includes(q.orient) ? q.orient : "any",
    minWidth: Number(q.minWidth) || 0,
    noScreenshots: q.noScreenshots === "1" || q.noScreenshots === "true",
    offset: Number(q.offset) || 0,
    limit: Number(q.limit) || 120
  };
}

app.get("/api/photos/status", (req, res) => {
  try {
    res.json(photosLibrary.status());
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

app.get("/api/photos/albums", (req, res) => {
  try {
    res.json(photosLibrary.albums(photosLibraryFrom(req.query)));
  } catch (e) {
    photosFail(res, e);
  }
});

/* GET pour les filtres simples ; POST (meme reponse) quand une
   selection est jointe, car la liste des photos choisies peut depasser
   ce qu'une adresse accepte.
   GET for simple filters; POST (same answer) when a selection is
   attached, since the chosen photos' list can exceed what a URL takes. */
function photosListHandler(src) {
  return (req, res) => {
    try {
      const q = src(req);
      const lib = photosLibraryFrom(q);
      const out = photosLibrary.list(lib, photosOpts(q));
      const base = "library=" + encodeURIComponent(lib) + "&id=";
      const slide = q.urls === "1" || q.urls === true;
      const body = {
        mode: out.mode, dbError: out.dbError, albumFound: out.albumFound, total: out.total, missing: out.missing,
        items: out.items.map((a) => slide
          ? { name: a.id, url: "/api/photos/file?" + base + encodeURIComponent(a.id) + "&max=" + photosLibrary.SLIDE_MAX_PX }
          : { id: a.id, name: a.original || a.file, w: a.w, h: a.h, date: a.date, fav: a.fav,
              thumb: "/api/photos/thumb?" + base + encodeURIComponent(a.id),
              sel: a.sel, cov: a.cov })
      };
      if (out.selTotal != null) body.selTotal = out.selTotal;
      res.json(body);
    } catch (e) {
      photosFail(res, e);
    }
  };
}
app.get("/api/photos/list", photosListHandler((req) => req.query));
app.post("/api/photos/list", express.json({ limit: "1mb" }), photosListHandler((req) => Object.assign({}, req.query, req.body || {})));

async function sendPhoto(req, res, opts) {
  try {
    const lib = photosLibraryFrom(req.query);
    const served = await photosLibrary.servedFile(lib, String(req.query.id || ""), opts);
    if (!served) return res.status(415).end();
    res.set("Cache-Control", "private, max-age=3600");
    res.sendFile(served.file);
  } catch (e) {
    res.status(e && (e.code === "EPERM" || e.code === "EACCES") ? 403 : 404).end();
  }
}

app.get("/api/photos/thumb", (req, res) => sendPhoto(req, res, { thumb: true }));
app.get("/api/photos/file", (req, res) => sendPhoto(req, res, { max: Math.min(8000, Number(req.query.max) || 0) }));

app.post("/api/photos/import", express.json({ limit: "64kb" }), async (req, res) => {
  try {
    const b = req.body || {};
    const lib = photosLibraryFrom({ library: b.library });
    res.json(Object.assign({ ok: true }, await photosLibrary.importAssets(lib, b.ids, String(b.section || ""), library)));
  } catch (e) {
    photosFail(res, e);
  }
});

/* ---------- Diaporama : dossier WebDAV (mode "webdav") ----------
   Identifiants transmis au serveur puis utilises immediatement, jamais
   stockes en clair a part dans les reglages de la tuile elle-meme (voir
   le README pour les implications de securite). Credentials sent to the
   server and used immediately, never stored beyond the tile's own
   settings (see the README for the security implications). */
app.put("/api/webdav-list", async (req, res) => {
  const { url, user, pass } = req.body || {};
  if (!url) return res.status(400).json({ error: "missing url" });
  try {
    const items = await webdav.listWebdavImages(url, user, pass, fetch);
    res.json({
      items: items.map((it) => ({
        name: it.name,
        url: "/api/webdav-file?url=" + encodeURIComponent(it.url) + "&user=" + encodeURIComponent(user || "") + "&pass=" + encodeURIComponent(pass || "")
      }))
    });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/webdav-file", async (req, res) => {
  try {
    const upstream = await webdav.fetchWebdavFile(String(req.query.url || ""), String(req.query.user || ""), String(req.query.pass || ""), fetch);
    res.set("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (e) {
    res.status(502).end();
  }
});

/* ---------- Quitter le kiosque / exit the kiosk ----------
   Deux actions distinctes, proposees par le menu de sortie :
     - /api/system/exit-kiosk ("Reinitialiser le tableau de bord")
     - /api/system/exit-to-desktop ("Revenir au bureau")

   Leur mise en oeuvre depend entierement du systeme et vit donc dans
   server/platform/ : sur le Pi, ce sont les commandes pkill visant
   lwrespawn puis Chromium, dans cet ordre critique (voir la note
   detaillee dans server/platform/linux.js) ; sous Windows, ce sont les
   fonctions que le processus principal Electron enregistre via
   platform.registerKioskController(). Cette route ne connait ni l'un ni
   l'autre.

   Two distinct actions, offered by the exit menu:
     - /api/system/exit-kiosk ("Reset the dashboard")
     - /api/system/exit-to-desktop ("Return to the desktop")
   Their implementation is entirely system-dependent and therefore lives
   in server/platform/: on the Pi these are the pkill commands targeting
   lwrespawn then Chromium, in that critical order (see the detailed
   note in server/platform/linux.js); on Windows they are the functions
   the Electron main process registers through
   platform.registerKioskController(). This route knows about neither. */

/* N'agit QUE si la connexion vient de la machine elle-meme (l'affichage
   en kiosque, qui se connecte a son propre serveur via localhost) --
   jamais si la requete vient d'ailleurs sur le reseau. On se base sur
   l'adresse IP source reelle de la connexion TCP (req.ip), jamais
   falsifiable par le client, plutot que sur un quelconque en-tete ou
   parametre envoye par le navigateur : "trust proxy" n'est pas active
   dans cette appli (pas de proxy inverse), donc req.ip reflete
   directement le socket TCP entrant.
   Only acts if the connection comes from the machine itself (the kiosk
   display connecting to its own server via localhost) -- never if the
   request comes from elsewhere on the network. Based on the TCP
   connection's real source IP (req.ip), never spoofable by the client,
   rather than any header or parameter sent by the browser: "trust
   proxy" is not enabled in this app (no reverse proxy), so req.ip
   directly reflects the incoming TCP socket. */
function isLocalRequest(req) {
  const ip = req.ip || "";
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

/* ---------- Integration a l'application de bureau / desktop app integration ----------
   Interrogee par l'interface au chargement pour savoir dans quel
   contexte elle s'execute. Dans un navigateur ordinaire (ou sur le Pi),
   "desktopApp" vaut false et la section de reglages correspondante
   reste masquee.
   Queried by the interface on load to know which context it runs in. In
   a plain browser (or on the Pi), "desktopApp" is false and the
   matching settings section stays hidden. */
app.get("/api/system/app-integration", (req, res) => {
  res.json({
    desktopApp: platform.isDesktopApp(),
    platform: platform.id,
    autoStart: platform.getAutoStart(),
    // Dit a l'interface s'il faut afficher la troisieme sortie
    // ("Eteindre"). Le serveur est seul a savoir sur quel systeme il
    // tourne ; la page, elle, est la meme partout.
    // Tells the interface whether to show the third exit ("Shut down").
    // Only the server knows which system it runs on; the page is the
    // same everywhere.
    canShutdown: platform.shutdownSupported()
  });
});

/* ---------- Outils multimedias facultatifs / optional media tools ----------
   ffmpeg et VLC ne sont volontairement PAS des dependances du paquet :
   ils ne servent qu'aux flux IPTV recalcitrants (son AC3/DTS
   inaudible, chaines en direct qui refusent ffmpeg), pesent plusieurs
   centaines de Mo avec leurs dependances, et seraient imposes a toutes
   les installations qui n'ont pas de tuile IPTV. D'ou ces deux routes :
   savoir ou on en est, et installer apres coup depuis les reglages.

   `canInstall` resume ce que l'interface peut proposer : un bouton
   (Linux, application de bureau, requete locale) ou seulement la
   commande a copier. Les trois conditions comptent -- sur un Pi en
   kiosque le serveur est un service systemd sans session graphique,
   et pkexec n'aurait personne a qui demander le mot de passe.

   ffmpeg and VLC are deliberately NOT dependencies of the package: they
   only serve stubborn IPTV streams (inaudible AC3/DTS sound, live
   channels refusing ffmpeg), weigh several hundred MB with their
   dependencies, and would be forced upon every installation without an
   IPTV tile. Hence these two routes: knowing where things stand, and
   installing afterwards from the settings.

   `canInstall` sums up what the interface may offer: a button (Linux,
   desktop application, local request) or merely the command to copy.
   All three conditions matter -- on a kiosk Pi the server is a systemd
   service with no graphical session, and pkexec would have nobody to
   ask for the password. */
app.get("/api/system/media-tools", async (req, res) => {
  const canInstall = !!(
    platform.installMediaTool &&
    platform.isDesktopApp() &&
    isLocalRequest(req)
  );
  res.json({
    canInstall,
    /* Comment l'installation se fera, dit par la couche plateforme et
       non devine ici : "package" (gestionnaire de paquets, mot de passe
       demande) ou "download" (binaire recupere, aucun mot de passe).
       L'interface s'en sert pour annoncer ce qui va REELLEMENT se
       passer -- promettre une fenetre de mot de passe qui ne viendra
       jamais serait deroutant, et l'inverse inquietant.
       How the installation will happen, stated by the platform layer
       rather than guessed here. */
    installMode: platform.mediaInstallMode || null,
    // Bouton « Ouvrir le journal » (application de bureau, poste local).
    // "Open log" button (desktop application, local machine).
    canOpenLog: !!(platform.canOpenLog && platform.canOpenLog() && isLocalRequest(req)),
    tools: {
      ffmpeg: {
        installed: await iptvAudio.checkFfmpeg(),
        hint: iptvAudio.installHint(),
        packages: platform.mediaPackages ? platform.mediaPackages("ffmpeg") : null
      },
      vlc: {
        installed: await iptvVlc.checkVlc(),
        hint: iptvVlc.installHint(),
        packages: platform.mediaPackages ? platform.mediaPackages("vlc") : null
      }
    }
  });
});

app.post("/api/system/media-tools/install", async (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  if (!platform.installMediaTool || !platform.isDesktopApp()) {
    return res.status(400).json({ ok: false, reason: "unsupported" });
  }
  /* Le corps de la requete ne choisit qu'un NOM parmi deux ; la liste
     de paquets correspondante est fixee dans la couche plateforme. Rien
     de ce que le navigateur envoie n'atteint la ligne de commande.
     The request body only picks a NAME out of two; the matching package
     list is fixed in the platform layer. Nothing the browser sends
     reaches the command line. */
  const tool = String((req.body || {}).tool || "");
  if (tool !== "ffmpeg" && tool !== "vlc") {
    return res.status(400).json({ ok: false, reason: "unknown-tool" });
  }
  const result = await platform.installMediaTool(tool);
  /* Les messages d'erreur renvoient au « journal de PiBoard » : encore
     faut-il y ecrire quelque chose (absent avant la 1.140.2).
     Error messages point to "PiBoard's log": something must be written
     there (missing before 1.140.2). */
  if (!result.ok) {
    console.warn("[piboard] installation " + tool + " echouee / failed:", result.reason || "?", result.detail || "");
  }
  /* La recherche de l'outil est mise en cache au premier appel : sans
     cet oubli, l'interface continuerait d'afficher "absent" jusqu'au
     redemarrage.
     The tool lookup is cached on first call: without this reset, the
     interface would keep showing "missing" until a restart. */
  if (result.ok) {
    if (tool === "ffmpeg") iptvAudio.resetCache();
    else iptvVlc.resetCache();
  }
  const installed = tool === "ffmpeg" ? await iptvAudio.checkFfmpeg() : await iptvVlc.checkVlc();
  res.json(Object.assign({}, result, { installed }));
});

app.post("/api/system/autostart", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ supported: false, reason: "not-local" });
  }
  const enabled = !!(req.body || {}).enabled;
  res.json(platform.setAutoStart(enabled));
});

/* ---------- Affichage immersif / immersive display ----------
   Meme principe que /api/system/autostart : le serveur ne sait pas
   passer une fenetre en plein ecran, il delegue au processus principal
   Electron via le controleur de kiosque. Hors application de bureau
   (navigateur ordinaire, ou Chromium en kiosque sur le Pi, deja sans
   decoration), la route repond simplement que ce n'est pas supporte.
   Same principle as /api/system/autostart: the server cannot put a
   window in full screen, it delegates to the Electron main process
   through the kiosk controller. Outside the desktop application (plain
   browser, or kiosk Chromium on the Pi, already undecorated), the route
   simply answers that it is not supported. */
app.post("/api/system/immersive", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ supported: false, reason: "not-local" });
  }
  res.json(platform.setImmersive(!!(req.body || {}).enabled));
});

/* Reduire la fenetre dans la barre des taches : seule action de la barre
   de fenetre interne qui n'a pas deja son equivalent ailleurs.
   Minimise the window to the taskbar: the only action of the in-app
   window bar that does not already have its equivalent elsewhere. */
/* Extinction reelle de l'ecran (Raspberry Pi). Utilisee par
   l'economiseur d'ecran quand la plage horaire est reglee sur
   "Eteindre l'ecran", et par le bouton de test des reglages.
   True display power off (Raspberry Pi). Used by the screen saver when
   the time slot is set to "Turn the display off", and by the test
   button in the settings. */
app.post("/api/system/display-power", async (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  res.json(await platform.setDisplayPower(!!(req.body || {}).on));
});

app.post("/api/system/open-log", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  res.json(platform.openLog());
});

app.post("/api/system/minimize", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  res.json(platform.minimizeWindow());
});

app.post("/api/system/exit-kiosk", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  // On repond avant meme que l'action ait pris effet : une fois
  // l'affichage ferme, il n'y a plus personne pour recevoir la reponse.
  // We respond before the action has even taken effect: once the display
  // is closed, there is no one left to receive the response.
  const result = platform.exitKiosk();
  res.json(result);
});

app.post("/api/system/exit-to-desktop", (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  const result = platform.exitToDesktop();
  res.json(result);
});

/* Extinction de la machine. Reservee aux requetes locales, comme les
   deux sorties ci-dessus et pour la meme raison : eteindre le Pi du
   salon depuis un telephone au fond du jardin, par erreur ou par
   plaisanterie, n'a aucun interet legitime -- alors que mettre a jour a
   distance en a un (voir la note de la route de mise a jour plus bas).
   Contrairement aux deux autres, la reponse est ATTENDUE avant que
   l'action ne prenne effet : systemd-logind laisse quelques secondes
   avant de couper, ce qui suffit largement a repondre, et surtout un
   refus de polkit doit pouvoir etre explique a l'utilisateur.
   Powering the machine off. Restricted to local requests, like the two
   exits above and for the same reason: switching off the living-room Pi
   from a phone at the bottom of the garden, by mistake or as a joke,
   has no legitimate use -- whereas updating remotely does (see the note
   on the update route below). Unlike the other two, the response is
   AWAITED before the action takes effect: systemd-logind leaves a few
   seconds before cutting power, which is ample time to answer, and
   above all a polkit refusal must be explainable to the user. */
app.post("/api/system/shutdown", async (req, res) => {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ ok: false, reason: "not-local" });
  }
  try {
    res.json(await platform.shutdown());
  } catch (e) {
    res.status(500).json({ ok: false, reason: String(e.message || e) });
  }
});

/* ---------- Mise a jour automatique du serveur / server self-update ----------
   Contrepartie, pour le Raspberry Pi et tout Linux (Debian, Ubuntu,
   ZorinOS...), de la mise a jour automatique de l'application Windows :
   le serveur interroge GitHub Releases, signale une nouvelle version a
   l'interface, et l'installe sur demande -- voir server/selfUpdate.js
   pour le detail complet du cycle (telechargement de l'archive du tag,
   remplacement par renommage, npm install si les dependances ont change,
   retour arriere automatique en cas d'echec, redemarrage).

   Contrairement aux routes exit-* ci-dessus, l'installation N'EST PAS
   reservee aux requetes locales : mettre a jour le Pi depuis un
   telephone ou un PC du reseau est precisement l'un des usages voulus
   (le kiosque n'a souvent ni clavier ni souris). Le risque est nul : le
   code installe est toujours celui de la release officielle du depot,
   jamais un contenu fourni par le client. Le reste de l'interface
   (disposition, reglages) est de toute facon deja modifiable depuis le
   reseau local sans authentification.

   Variables d'environnement : PIBOARD_UPDATE_CHECK=0 desactive la
   verification periodique (la verification manuelle reste possible) ;
   PIBOARD_UPDATE_REPO permet de viser un fork.

   Counterpart, for the Raspberry Pi and any Linux (Debian, Ubuntu,
   ZorinOS...), of the Windows application's automatic update: the
   server queries GitHub Releases, reports a new version to the
   interface, and installs it on request -- see server/selfUpdate.js for
   the full cycle (tag archive download, replacement by rename, npm
   install if dependencies changed, automatic rollback on failure,
   restart).

   Unlike the exit-* routes above, installing is NOT restricted to local
   requests: updating the Pi from a phone or a PC on the network is
   precisely one of the intended uses (the kiosk often has neither
   keyboard nor mouse). The risk is nil: the installed code is always the
   repository's official release, never client-supplied content. The rest
   of the interface (layout, settings) is already editable from the LAN
   without authentication anyway.

   Environment variables: PIBOARD_UPDATE_CHECK=0 disables the periodic
   check (manual checks remain possible); PIBOARD_UPDATE_REPO targets a
   fork. */
const selfUpdate = require("./selfUpdate");
const updater = selfUpdate.createUpdater({
  appDir: path.join(__dirname, ".."),
  dataDir: store.DATA_DIR,
  currentVersion: APP_VERSION,
  repo: process.env.PIBOARD_UPDATE_REPO || undefined,
  // Fonction plutot que valeur : dans l'application de bureau, le
  // controleur de kiosque est enregistre APRES le chargement de ce
  // module, et c'est lui qui rend la mise a jour serveur non pertinente.
  // A function rather than a value: in the desktop application, the
  // kiosk controller is registered AFTER this module loads, and it is
  // what makes server-side updating irrelevant.
  support: () => platform.updateSupport(),
  /* Canal choisi dans les reglages generaux : "stable" n'installe que
     les releases marquees "Latest" sur GitHub, "preview" accepte aussi
     les pre-releases. Relu a chaque verification, pour qu'un changement
     de reglage prenne effet sans redemarrer le serveur.
     Channel chosen in the general settings: "stable" installs only the
     releases marked "Latest" on GitHub, "preview" also accepts
     pre-releases. Re-read on every check, so a settings change takes
     effect without restarting the server. */
  channel: () => (store.read("settings", {}) || {}).updateChannel || DEFAULT_SETTINGS.updateChannel,
  restart: (version) => platform.restartServer(version),
  checkIntervalMs: process.env.PIBOARD_UPDATE_CHECK === "0" ? 0 : undefined,
  // Chaque changement d'etat (nouvelle version detectee, progression
  // d'une installation) est pousse a tous les affichages connectes, qui
  // n'ont donc pas a interroger le serveur en boucle.
  // Every state change (new version found, install progress) is pushed
  // to all connected displays, which therefore don't have to poll.
  onChange: (st) => broadcast("update", { available: st.available, latestVersion: st.latestVersion, phase: st.job.phase })
});

app.get("/api/update/status", (req, res) => {
  res.json(updater.status());
});

app.post("/api/update/check", async (req, res) => {
  res.json(await updater.check());
});

/* Recherche de mise a jour dans l'APPLICATION DE BUREAU. Distincte de
   /api/update/check, qui interroge GitHub depuis le serveur : ici, c'est
   electron-updater qui cherche et qui affichera sa propre boite de
   dialogue. Reservee aux requetes locales, comme les autres actions qui
   pilotent la fenetre de l'application.
   Update check in the DESKTOP APPLICATION. Distinct from
   /api/update/check, which queries GitHub from the server: here
   electron-updater does the looking and will show its own dialog.
   Restricted to local requests, like the other actions driving the
   application's window. */
app.post("/api/update/check-desktop", (req, res) => {
  if (!isLocalRequest(req)) return res.status(403).json({ ok: false, reason: "not-local" });
  res.json(platform.checkDesktopUpdates());
});

app.post("/api/update/apply", (req, res) => {
  const r = updater.apply();
  if (r.ok) return res.status(202).json(r.status);
  const code = r.reason === "busy" ? 409 : r.reason === "not-supported" ? 403 : 400;
  res.status(code).json(Object.assign({ error: r.reason }, r.status));
});


/* ---------- Compteur de requetes trafic (widget "traffic") ---------- */
const trafficQuota = require("./trafficQuota");

app.get("/api/traffic-quota/:tileId", (req, res) => {
  try {
    res.json(trafficQuota.getToday(req.params.tileId));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/traffic-quota/:tileId", (req, res) => {
  try {
    const n = Number((req.body || {}).count) || 0;
    res.json(trafficQuota.increment(req.params.tileId, n));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Notification webhook (compte a rebours, etc.) ----------
   Relaie un appel GET ou POST vers une URL de notification tierce
   (ntfy.sh, Voice Monkey pour Alexa, API SMS Free Mobile, Home Assistant,
   Pushover, IFTTT...). Cote serveur pour eviter tout probleme de CORS.
   Relays a GET or POST call to a third-party notification URL (ntfy.sh,
   Voice Monkey for Alexa, Free Mobile SMS API, Home Assistant, Pushover,
   IFTTT...). Server-side to avoid any CORS issue. */
app.put("/api/notify", async (req, res) => {
  const { url, method, body } = req.body || {};
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch (e) {
    return res.status(400).json({ error: "invalid url" });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return res.status(400).json({ error: "only http(s) urls are allowed" });
  }
  const verb = String(method || "GET").toUpperCase() === "POST" ? "POST" : "GET";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const upstream = await fetch(parsed.href, {
      method: verb,
      signal: controller.signal,
      headers: verb === "POST" ? { "Content-Type": "text/plain; charset=utf-8" } : undefined,
      body: verb === "POST" && body ? String(body) : undefined
    });
    clearTimeout(timer);
    res.json({ ok: upstream.ok, status: upstream.status });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e.message || e) });
  }
});

/* ---------- Proxy RSS / generique texte ----------
   Recupere une ressource http(s) et la renvoie telle quelle.
   Utilise par le widget RSS pour contourner le CORS des flux.
   Fetches an http(s) resource and returns it as-is.
   Used by the RSS widget to bypass feed CORS. */
app.get("/api/proxy", async (req, res) => {
  const target = String(req.query.url || "");
  let parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    return res.status(400).json({ error: "invalid url" });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return res.status(400).json({ error: "only http(s) urls are allowed" });
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const upstream = await fetch(parsed.href, {
      signal: controller.signal,
      redirect: "follow",
      /* ?ua=browser (liste blanche, jamais un User-Agent libre) : certains sites
         (ex. actu.fr) refusent l'identifiant « robot » par defaut en 403. Choix
         fait flux par flux dans la tuile RSS. Whitelisted option, never a free
         User-Agent: some sites refuse the default bot identity with a 403. */
      headers: { "User-Agent": req.query.ua === "browser"
        ? "Mozilla/5.0 (compatible; PiBoard/" + APP_VERSION + ")"
        : "PiBoard/0.1 (+https://github.com/jihemezes/piboard)" }
    });
    clearTimeout(timer);
    const body = await upstream.text();
    res.status(upstream.status);
    res.set("Content-Type", upstream.headers.get("content-type") || "text/plain; charset=utf-8");
    /* Ce proxy ne sert que des donnees vivantes (flux RSS, scores). Sans
       cette entete, le navigateur du kiosque pouvait garder la reponse
       precedente pour une URL identique et afficher indefiniment des
       donnees perimees -- un match termine restait annonce a son heure
       de coup d'envoi (1.113.4).
       This proxy only serves live data; without this header the kiosk
       browser could keep serving the previous answer for an identical
       URL. */
    res.set("Cache-Control", "no-store, max-age=0");
    res.send(body);
  } catch (e) {
    res.status(502).json({ error: "upstream fetch failed", detail: String(e.message || e) });
  }
});

/* ---------- Extraction d'article (widget RSS, mode lecture) ----------
   Voir server/articleExtract.js pour le detail et les precautions
   (usage a la demande uniquement, pas de mise en cache persistante).
   See server/articleExtract.js for details and precautions (on-demand
   use only, no persistent caching). */
app.get("/api/article-extract", async (req, res) => {
  const target = String(req.query.url || "");
  try {
    // Article d'un site auquel l'utilisateur est abonne : lu par la
    // session de navigateur de l'application de bureau (1.141.0).
    // Article from a subscribed site: read through the desktop app's
    // browser session.
    const account = platform.pressSupported()
      ? pressAccess.accountForUrl(pressAccess.readAccounts(store), target)
      : null;
    const opts = account ? { sessionFetch: (u) => platform.pressCall("pressFetch", u) } : {};
    const article = await articleExtract.extractArticle(target, opts);
    if (account) {
      article.subscription = account.name;
      if (article.viaSubscription && article.premium === true) {
        pressAccess.recordRead(store, account.domain, !article.partial);
      }
    }
    res.json(article);
  } catch (e) {
    // Journalise systematiquement : sans ca, un echec d'extraction est
    // totalement invisible depuis la console/journalctl du Pi, rendant
    // impossible de savoir POURQUOI le widget RSS se rabat sur le
    // resume du flux plutot que le texte complet (site qui bloque la
    // requete, delai depasse, contenu juge trop pauvre...).
    // Always logged: without this, an extraction failure is entirely
    // invisible from the Pi's console/journalctl, making it impossible
    // to tell WHY the RSS widget falls back to the feed's summary
    // instead of the full text (site blocking the request, timeout,
    // content judged too thin...).
    console.warn("[piboard] article-extract echec pour", target, "->", e.message || e);
    res.status(502).json({ error: String(e.message || e), paywall: !!e.paywall });
  }
});

/* ---------- Abonnements presse / press subscriptions (1.141.0) ----------
   Voir server/pressAccess.js et electron/pressSession.js. La liste des
   sites se consulte de partout ; la modifier, ouvrir une fenetre de
   connexion ou effacer une session n'est permis que depuis le poste de
   l'application de bureau -- c'est la que la fenetre s'ouvre.
   The site list can be read from anywhere; changing it, opening a login
   window or clearing a session is only allowed from the desktop app's
   own machine -- that's where the window opens. */
async function pressStatusFor(accounts) {
  if (!platform.pressSupported() || !accounts.length) return { loginOpen: false, sites: {} };
  try {
    return await platform.pressCall("pressStatus", accounts.map((a) => a.domain));
  } catch (e) {
    console.warn("[piboard] abonnements presse : etat illisible / unreadable status:", e.message || e);
    return { loginOpen: false, sites: {} };
  }
}

app.get("/api/press", async (req, res) => {
  const accounts = pressAccess.readAccounts(store);
  const status = await pressStatusFor(accounts);
  const supported = platform.pressSupported();
  res.json({
    supported,
    canManage: supported && isLocalRequest(req),
    loginOpen: !!status.loginOpen,
    presets: pressAccess.PRESETS,
    accounts: accounts.map((a) => Object.assign({}, a, (status.sites || {})[a.domain] || { cookies: 0, expires: null }))
  });
});

function pressGuard(req, res) {
  if (!platform.pressSupported()) {
    res.status(400).json({ ok: false, reason: "unsupported" });
    return false;
  }
  if (!isLocalRequest(req)) {
    res.status(403).json({ ok: false, reason: "not-local" });
    return false;
  }
  return true;
}

function pressAccountOr404(req, res) {
  const domain = pressAccess.normalizeDomain(req.params.domain);
  const account = pressAccess.readAccounts(store).find((a) => a.domain === domain);
  if (!account) res.status(404).json({ ok: false, reason: "unknown-site" });
  return account || null;
}

app.post("/api/press", (req, res) => {
  if (!pressGuard(req, res)) return;
  const result = pressAccess.addAccount(store, req.body || {});
  res.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/press/:domain/login", async (req, res) => {
  if (!pressGuard(req, res)) return;
  const account = pressAccountOr404(req, res);
  if (!account) return;
  try {
    res.json(await platform.pressCall("pressLogin", account.loginUrl));
  } catch (e) {
    res.status(500).json({ ok: false, reason: String(e.message || e) });
  }
});

app.post("/api/press/:domain/logout", async (req, res) => {
  if (!pressGuard(req, res)) return;
  const account = pressAccountOr404(req, res);
  if (!account) return;
  try {
    res.json(await platform.pressCall("pressLogout", account.domain));
  } catch (e) {
    res.status(500).json({ ok: false, reason: String(e.message || e) });
  }
});

// Retirer un site efface aussi sa session : rien ne doit survivre
// d'un abonnement que l'utilisateur a enleve.
// Removing a site also clears its session.
app.delete("/api/press/:domain", async (req, res) => {
  if (!pressGuard(req, res)) return;
  const account = pressAccountOr404(req, res);
  if (!account) return;
  try { await platform.pressCall("pressLogout", account.domain); } catch (e) { /* session deja absente / already gone */ }
  res.json({ ok: true, accounts: pressAccess.removeAccount(store, account.domain) });
});

/* ---------- Secrets de tuile / tile secrets ----------
   Voir server/tileSecrets.js. Une valeur sensible s'ECRIT et s'EFFACE,
   mais ne se RELIT jamais : aucune route ne renvoie un secret, seulement
   sa presence. Un secret qui a transite une fois vers le serveur ne
   redescend plus jamais vers le navigateur.
   See server/tileSecrets.js. A sensitive value can be WRITTEN and
   CLEARED, but never READ BACK: no route returns a secret, only whether
   one is set. A secret that went up to the server never comes back down
   to the browser. */
app.get("/api/tile-secrets/:tileId/:key", (req, res) => {
  res.json({ configured: tileSecrets.has(req.params.tileId, req.params.key) });
});

app.put("/api/tile-secrets/:tileId/:key", (req, res) => {
  const value = req.body && typeof req.body.value === "string" ? req.body.value : "";
  tileSecrets.set(req.params.tileId, req.params.key, value);
  res.json({ configured: tileSecrets.has(req.params.tileId, req.params.key) });
});

app.delete("/api/tile-secrets/:tileId", (req, res) => {
  tileSecrets.clearTile(req.params.tileId);
  res.json({ ok: true });
});

/* ---------- Historique des ressources / resource history ----------

   L'historique etait tenu cote client : il repartait de zero a chaque
   rechargement de page. Il est desormais echantillonne cote serveur,
   donc il survit aux rechargements ET est partage par tous les ecrans.

   Trois precautions :
   1. Echantillonnage a la MINUTE, pas a la seconde. Une courbe murale se
      lit sur des dizaines de minutes ; echantillonner plus finement ne
      ferait qu'user la carte SD du Pi pour rien.
   2. Tampon CIRCULAIRE de taille fixe (24 h). Sans borne, le fichier
      croitrait indefiniment sur une machine allumee en permanence.
   3. Ecriture disque ESPACEE (5 min) et non a chaque echantillon : sur
      un Pi, ecrire 1440 fois par jour sur la carte SD est inutilement
      agressif. Perdre les cinq dernieres minutes apres une coupure
      brutale est sans consequence ici.

   History used to be kept client-side: it restarted from scratch on every
   page reload. It is now sampled server-side, so it survives reloads AND
   is shared by every screen.

   Three precautions:
   1. Sampling by the MINUTE, not the second. A wall chart is read over
      tens of minutes; finer sampling would only wear out the Pi's SD card
      for nothing.
   2. Fixed-size RING buffer (24 h). Unbounded, the file would grow
      forever on a permanently powered machine.
   3. SPACED disk writes (5 min) rather than one per sample: on a Pi,
      writing to the SD card 1440 times a day is needlessly aggressive.
      Losing the last five minutes after an abrupt power cut is of no
      consequence here. */
const HISTORY_KEY = "system-history";
const HISTORY_MAX = 24 * 60;           // 24 h a raison d'un point par minute
const HISTORY_SAMPLE_MS = 60 * 1000;
const HISTORY_FLUSH_MS = 5 * 60 * 1000;

let history = null;
let historyDirty = false;

function historyLoad() {
  if (history) return history;
  const raw = store.read(HISTORY_KEY, null);
  history = (raw && Array.isArray(raw.points)) ? raw : { points: [] };
  // Une taille excedentaire (reglage abaisse entre deux versions) est
  // ramenee a la borne courante des le chargement.
  // An oversized buffer (setting lowered between versions) is trimmed to
  // the current cap as soon as it is loaded.
  if (history.points.length > HISTORY_MAX) {
    history.points = history.points.slice(-HISTORY_MAX);
  }
  return history;
}

async function historySample() {
  try {
    // Memes sources que /api/system, sans passer par la route : on evite
    // une requete HTTP du serveur vers lui-meme.
    // Same sources as /api/system, without going through the route: this
    // avoids an HTTP request from the server to itself.
    const [cpu, disk, gpu, mem] = await Promise.all([
      cpuPercent(), platform.diskUsage(), gpuRead(), platform.memoryUsage()
    ]);
    /* Meme source que /api/system, sans quoi la courbe et la jauge de
       la meme tuile se contrediraient -- deux chiffres differents pour
       la meme chose, cote a cote.
       Same source as /api/system, otherwise the chart and the gauge of
       the same tile would contradict each other. */
    const totalMem = mem ? mem.totalBytes : os.totalmem();
    const usedMem = mem ? mem.usedBytes : totalMem - os.freemem();
    const memPercent = totalMem ? (usedMem / totalMem) * 100 : 0;
    const h = historyLoad();
    h.points.push({
      t: Date.now(),
      c: Math.round(cpu),
      m: Math.round(memPercent),
      d: (disk && Number.isFinite(disk.pct)) ? Math.round(disk.pct) : null,
      // Champ absent des points enregistres avant cette version : la
      // courbe GPU commence donc a la mise a jour, sans trou artificiel
      // (les points sans "g" sont ecartes a la lecture).
      // Field missing from points recorded before this version: the GPU
      // curve therefore starts at the update, with no artificial gap
      // (points without "g" are dropped when read).
      g: (gpu && Number.isFinite(gpu.percent)) ? Math.round(gpu.percent) : null
    });
    if (h.points.length > HISTORY_MAX) h.points.shift();
    historyDirty = true;
  } catch (e) {
    // Un releve rate ne doit pas interrompre la serie : on saute ce
    // point et on reessaie a la minute suivante.
    // A failed reading must not break the series: we skip this point and
    // try again next minute.
  }
}

function historyFlush() {
  if (!historyDirty || !history) return;
  try { store.write(HISTORY_KEY, history); historyDirty = false; }
  catch (e) { console.warn("[piboard] historique non enregistre:", e.message || e); }
}

const historyTimer = setInterval(historySample, HISTORY_SAMPLE_MS);
const historyFlushTimer = setInterval(historyFlush, HISTORY_FLUSH_MS);
if (historyTimer.unref) historyTimer.unref();
if (historyFlushTimer.unref) historyFlushTimer.unref();
historySample();

app.get("/api/system/history", (req, res) => {
  const h = historyLoad();
  const minutes = Math.max(5, Math.min(HISTORY_MAX, Number(req.query.minutes) || 120));
  const since = Date.now() - minutes * 60000;
  res.set("Cache-Control", "no-store");
  res.json({ points: h.points.filter((p) => p.t >= since), maxMinutes: HISTORY_MAX });
});

/* ---------- Sante de la connexion Internet / internet connection health ----------

   Voir server/internetHealth.js pour le raisonnement complet. Deux
   points a retenir ici :

   1. L'echantillonneur ne demarre RIEN tant qu'aucune tuile `speedtest`
      n'est posee sur le tableau : les reglages sont lus dans la
      disposition enregistree. Aucune tuile, aucun trafic.
   2. Il n'y a qu'UN historique, partage par tous les ecrans -- c'est
      tout l'interet d'une courbe qui survit aux rechargements.

   See server/internetHealth.js for the full reasoning. Two points to
   remember here:

   1. The sampler starts NOTHING until a `speedtest` tile sits on the
      board: its settings are read from the saved layout. No tile, no
      traffic.
   2. There is only ONE history, shared by every screen -- the whole
      point of a curve that survives reloads. */
const internetHealth = require("./internetHealth");
internetHealth.start();

app.get("/api/internet-health", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(internetHealth.getCurrent());
});

app.get("/api/internet-health/history", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(internetHealth.getHistory(req.query.hours, req.query.points));
});

/* Mesure immediate a la demande. `full=1` force aussi le debit, ce que
   le rythme automatique ne fait que toutes les quelques heures : c'est
   le bouton "Tester maintenant". Une mesure deja en cours renvoie 202
   plutot qu'une erreur -- ce n'est pas un echec, c'est un doublon.
   On-demand immediate reading. `full=1` also forces the throughput,
   which the automatic pace only does every few hours: this is the "Test
   now" button. A reading already in progress returns 202 rather than an
   error -- it is not a failure, it is a duplicate. */
app.post("/api/internet-health/run", async (req, res) => {
  try {
    const point = await internetHealth.sample({ withThroughput: String(req.query.full) === "1" });
    if (!point) return res.status(202).json({ ok: false, reason: "busy_or_disabled" });
    internetHealth.flush();
    res.json({ ok: true, point });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* Telechargement direct par le navigateur. Le BOM UTF-8 est ajoute ici
   comme dans l'archive : sans lui, un tableur sous Windows abime les
   accents de l'en-tete.
   Direct browser download. The UTF-8 BOM is added here as in the
   archive: without it, a spreadsheet on Windows mangles the header's
   accents. */
app.get("/api/internet-health/export.csv", (req, res) => {
  try {
    const out = internetHealth.exportCsv(req.query.hours, req.query.dialect);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="piboard-internet-${stamp}.csv"`);
    res.send("\uFEFF" + out.csv);
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* Archivage sur la machine hote (data/exports/). Complementaire du
   telechargement : depuis l'ecran mural en kiosque, un telechargement
   atterrit dans un dossier que personne n'ouvrira jamais.
   Archiving on the host machine (data/exports/). Complementary to the
   download: from the wall screen in kiosk mode, a download lands in a
   folder nobody will ever open. */
app.post("/api/internet-health/archive", (req, res) => {
  try {
    res.json(internetHealth.archive(req.query.hours, req.query.dialect));
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/internet-health/archives", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ archives: internetHealth.listArchives() });
});

app.get("/api/internet-health/archives/:name", (req, res) => {
  try {
    const file = internetHealth.archivePath(req.params.name);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${req.params.name}"`);
    res.sendFile(file);
  } catch (e) {
    res.status(404).json({ error: "archive not found" });
  }
});

/* ---------- Configuration reseau locale / local network configuration ----------
   Voir server/netConfig.js. Aucune donnee sensible : ce sont les
   adresses de la machine qui execute PiBoard, deja visibles de tout
   l'appareil.
   See server/netConfig.js. No sensitive data: these are the addresses of
   the machine running PiBoard, already visible from the device itself. */
const netConfig = require("./netConfig");

app.get("/api/network-config", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json(await netConfig.getNetworkConfig());
  } catch (e) {
    console.warn("[piboard] config reseau:", e.message || e);
    res.status(500).json({ error: String(e.message || e), adapters: [] });
  }
});

/* ---------- Imprimantes 3D Bambu Lab (lecture seule) ----------
   Voir server/bambu.js. Le code d'acces LAN et le jeton du compte
   vivent dans le coffre chiffre (tileSecrets) et ne sont JAMAIS
   renvoyes au navigateur : les routes ne sortent qu'un etat
   d'imprimante.
   See server/bambu.js. The LAN access code and the account token live
   in the encrypted vault and are NEVER returned to the browser. */
const bambu = require("./bambu");

function bambuConfig(req) {
  const tileId = req.params.tileId;
  return {
    id: tileId,
    mode: String(req.query.mode || "lan") === "cloud" ? "cloud" : "lan",
    host: String(req.query.host || "").trim(),
    serial: String(req.query.serial || "").trim(),
    model: String(req.query.model || "").trim(),
    name: String(req.query.name || "").trim(),
    region: String(req.query.region || "eu"),
    code: tileSecrets.get(tileId, "accessCode") || "",
    token: tileSecrets.get(tileId, "cloudToken") || ""
  };
}

/* Etat « en ligne » tel que Bambu le voit, mis en cache une minute :
   c'est LUI qui tranche entre une imprimante eteinte, une imprimante en
   mode LAN uniquement (donc absente du cloud) et un vrai probleme de
   liaison. Sans cette information, une tuile muette reste inexplicable.
   The online state as Bambu sees it, cached for a minute: it is what
   tells an off printer from a LAN-only one from a real link problem. */
const bambuOnlineCache = new Map();
async function bambuCloudOnline(tileId, serial, region) {
  const token = tileSecrets.get(tileId, "cloudToken");
  if (!token || !serial) return null;
  const hit = bambuOnlineCache.get(tileId);
  if (hit && Date.now() - hit.at < 60000) return hit.map[serial] != null ? hit.map[serial] : null;
  try {
    const list = await bambu.cloudPrinters(token, region);
    const map = {};
    for (const p of list) map[p.serial] = !!p.online;
    bambuOnlineCache.set(tileId, { at: Date.now(), map });
    return map[serial] != null ? map[serial] : null;
  } catch (e) {
    return null;
  }
}

app.get("/api/bambu/:tileId/status", async (req, res) => {
  const cfg = bambuConfig(req);
  res.set("Cache-Control", "no-store");
  if (!cfg.serial) return res.status(400).json({ error: "missing_serial" });
  if (cfg.mode === "lan" && (!cfg.host || !cfg.code)) return res.status(400).json({ error: "missing_lan_settings" });
  if (cfg.mode === "cloud" && !cfg.token) return res.status(400).json({ error: "missing_token" });
  try {
    const st = await bambu.status(cfg);
    if (cfg.mode === "cloud" && !st.hasData) {
      st.cloudOnline = await bambuCloudOnline(req.params.tileId, cfg.serial, cfg.region);
    }
    st.problem = bambu.diagnose(st, { cloudOnline: st.cloudOnline });
    /* La camera se regarde TOUJOURS sur le reseau local, meme quand
       l'etat vient du cloud : son flux ne transite pas par Bambu. Le
       bouton n'a donc de sens que si l'adresse et le code d'acces sont
       connus -- c'est ce que ce drapeau dit a la tuile, sans lui
       reveler le code (1.115.6).
       The camera is always watched over the local network, even when
       the state comes from the cloud. */
    st.camera = !!(cfg.host && cfg.code);
    res.json(st);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), code: e.code || null });
  }
});

app.delete("/api/bambu/:tileId/link", (req, res) => {
  res.json({ closed: bambu.close(bambuConfig(req)) });
});

/* Recherche des imprimantes presentes sur le reseau local (SSDP). */
app.get("/api/bambu/discover", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    res.json({ printers: await bambu.discover(Number(req.query.timeout) || 4000) });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), printers: [] });
  }
});

/* Connexion au compte Bambu : identifiants, puis code de verification.
   Le jeton obtenu est range dans le coffre, jamais renvoye. */
app.post("/api/bambu/:tileId/cloud-login", async (req, res) => {
  const tileId = req.params.tileId;
  const account = String((req.body && req.body.account) || "").trim();
  const password = String((req.body && req.body.password) || "");
  const code = String((req.body && req.body.code) || "").trim();
  const tfaKey = String((req.body && req.body.tfaKey) || "").trim();
  const resend = !!(req.body && req.body.resend);
  try {
    /* Renvoi du code, sans repasser par le mot de passe. */
    if (resend) {
      const sent = await bambu.cloudSendCode(account, String((req.body && req.body.region) || ""));
      return res.json({ ok: false, needCode: true, resent: sent.ok, error: sent.error || null });
    }
    const region = String((req.body && req.body.region) || "");
    const out = code
      ? await bambu.cloudVerify(account, code, tfaKey, region)
      : await bambu.cloudLogin(account, password, region);
    if (out.ok && out.token) {
      tileSecrets.set(tileId, "cloudToken", out.token);
      return res.json({ ok: true });
    }
    res.json({ ok: false, needCode: !!out.needCode, tfaKey: out.tfaKey || null, error: out.error || null });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e.message || e) });
  }
});

/* Imprimantes rattachees au compte, une fois le jeton obtenu. */
app.get("/api/bambu/:tileId/cloud-printers", async (req, res) => {
  const token = tileSecrets.get(req.params.tileId, "cloudToken");
  res.set("Cache-Control", "no-store");
  if (!token) return res.status(400).json({ error: "missing_token", printers: [] });
  try {
    res.json({ printers: await bambu.cloudPrinters(token, String(req.query.region || "")) });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), printers: [] });
  }
});

/* Camera de l'imprimante. Le flux est en RTSPS, qu'aucun navigateur ne
   sait lire : ffmpeg le convertit en une suite d'images JPEG
   (multipart/x-mixed-replace), qu'une simple balise <img> affiche sans
   lecteur video ni bibliotheque. Cinq images par seconde suffisent
   largement pour surveiller une impression, et c'est autant de charge
   en moins sur un Raspberry Pi.
   The printer's camera speaks RTSPS, which no browser can read: ffmpeg
   turns it into an MJPEG stream that a plain <img> tag displays. */
app.get("/api/bambu/:tileId/camera", async (req, res) => {
  const host = String(req.query.host || "").trim();
  const code = tileSecrets.get(req.params.tileId, "accessCode") || "";
  if (!host || !code) return res.status(400).end();
  const ffmpeg = await iptvAudio.findFfmpeg();
  if (!ffmpeg) return res.status(503).json({ error: "ffmpeg_missing" });

  const url = "rtsps://bblp:" + encodeURIComponent(code) + "@" + host + ":322/streaming/live/1";
  const child = spawn(ffmpeg, [
    "-hide_banner", "-loglevel", "error",
    // Le certificat de l'imprimante est auto-signe (voir server/bambu.js).
    "-rtsp_transport", "tcp", "-tls_verify", "0",
    "-i", url,
    "-f", "mpjpeg", "-q:v", "6", "-r", "5", "-an", "-"
  ]);
  res.set("Content-Type", "multipart/x-mixed-replace; boundary=ffmpeg");
  res.set("Cache-Control", "no-store");
  child.stdout.pipe(res);
  child.stderr.on("data", (d) => console.warn("[piboard] bambu camera:", String(d).trim()));
  const stop = () => { try { child.kill("SIGKILL"); } catch (e) { /* deja mort */ } };
  req.on("close", stop);
  child.on("error", (e) => { console.warn("[piboard] bambu camera:", e.message || e); stop(); res.end(); });
});

/* ---------- Home Assistant (lecture seule) / read-only ----------
   Voir server/homeAssistant.js. Le jeton vit dans le coffre chiffre
   (tileSecrets) et n'est JAMAIS renvoye au navigateur : les routes ne
   sortent que des etats d'entites.
   See server/homeAssistant.js. The token lives in the encrypted vault
   (tileSecrets) and is NEVER returned to the browser: the routes only
   emit entity states. */
const homeAssistant = require("./homeAssistant");

function haTokenFor(tileId) {
  const t = tileSecrets.get(tileId, "haToken");
  if (!t) throw new Error("missing_token");
  return t;
}

/* Un changement d'etat pousse un evenement SSE plutot que d'attendre le
   prochain sondage : c'est tout l'interet du WebSocket. On ne transmet
   PAS l'entite dans l'evenement -- juste un signal -- pour que la tuile
   redemande ce qui la concerne et qu'aucun etat d'entite non affichee ne
   transite inutilement.
   A state change pushes an SSE event rather than waiting for the next
   poll: that is the whole point of the WebSocket. We do NOT ship the
   entity in the event -- just a signal -- so the tile re-requests what
   concerns it and no state of an undisplayed entity travels needlessly. */
let haNotifyTimer = null;
function haOnChange() {
  // Regroupement : au demarrage de HA, des dizaines d'entites changent
  // en quelques millisecondes. Sans cela on emettrait autant
  // d'evenements SSE, et chaque tuile rechargerait autant de fois.
  // Coalescing: when HA starts up, dozens of entities change within
  // milliseconds. Without this we would emit as many SSE events, and
  // every tile would reload as many times.
  if (haNotifyTimer) return;
  haNotifyTimer = setTimeout(() => {
    haNotifyTimer = null;
    broadcast("ha-states", {});
  }, 400);
  if (haNotifyTimer.unref) haNotifyTimer.unref();
}

app.get("/api/ha/:tileId/states", async (req, res) => {
  try {
    const ids = String(req.query.ids || "").split(",").map((x) => x.trim()).filter(Boolean);
    res.set("Cache-Control", "no-store");
    res.json(await homeAssistant.getStates(req.query.url, haTokenFor(req.params.tileId), ids, haOnChange));
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/ha/:tileId/catalog", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json(await homeAssistant.getCatalog(req.query.url, haTokenFor(req.params.tileId)));
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), exchanges: [] });
  }
});

/* ---------- Bourse / stocks ----------
   Voir server/stocks.js (Stooq puis Yahoo) et server/stocksCatalog.js.
   See server/stocks.js (Stooq then Yahoo) and server/stocksCatalog.js. */
const stocks = require("./stocks");
const stocksCatalog = require("./stocksCatalog");

app.get("/api/stocks/catalog", (req, res) => {
  res.set("Cache-Control", "public, max-age=3600");
  res.json({ exchanges: stocksCatalog.EXCHANGES });
});

app.get("/api/stocks/quotes", async (req, res) => {
  const symbols = String(req.query.symbols || "").split(",")
    .map((x) => x.trim()).filter(Boolean).slice(0, 20);
  if (!symbols.length) return res.status(400).json({ error: "missing symbols" });
  try {
    res.set("Cache-Control", "no-store");
    res.json(await stocks.getQuotes(symbols));
  } catch (e) {
    console.warn("[piboard] stocks quotes echec ->", symbols.join(","), e.message || e);
    res.status(502).json({ error: String(e.message || e) });
  }
});

app.get("/api/stocks/chart", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim();
  const range = String(req.query.range || "1y").trim();
  if (!symbol) return res.status(400).json({ error: "missing symbol" });
  try {
    res.set("Cache-Control", "no-store");
    res.json(await stocks.getChart(symbol, range));
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* ---------- Couleur Tempo / Tempo colour ----------
   Voir server/tempo.js (relais + cache partage de 30 min).
   See server/tempo.js (relay + 30 min shared cache). */
const tempo = require("./tempo");

app.get("/api/tempo", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json(await tempo.getTempo({ force: req.query.force === "1" }));
  } catch (e) {
    console.warn("[piboard] tempo echec ->", e.message || e);
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* ---------- Statut des services en ligne / online service status ----------
   Voir server/serviceStatus.js (relais, analyse et cache partage). La
   route accepte PLUSIEURS services en une requete : une tuile qui en
   surveille cinq ne doit pas ouvrir cinq requetes a chaque
   rafraichissement, surtout en cadence rapide pendant un incident.
   Les appels partent en parallele -- cinq pages de statut sans rapport
   les unes avec les autres n'ont aucune raison de s'attendre -- et un
   service injoignable ne fait jamais echouer la reponse entiere : il
   rend son erreur a sa place, dans sa propre entree.
   See server/serviceStatus.js. The route accepts SEVERAL services in one
   request: a tile watching five must not open five requests on every
   refresh, least of all at the fast cadence during an incident. Calls go
   out in parallel, and one unreachable service never fails the whole
   response -- it returns its error in its own entry. */
const serviceStatus = require("./serviceStatus");
const serviceCatalog = require("./serviceCatalog");
const circuitCatalog = require("./circuitCatalog");
/* Plafond porte de 10 a 25 avec le selecteur a cases a cocher (1.128.0) :
   cocher des services est devenu si rapide qu'un plafond de 10 se heurte
   des la premiere utilisation. Le plafond n'a jamais protege le reseau --
   c'est MIN_FETCH_MS et le cache partage qui le font -- il protege la
   LISIBILITE de la tuile, d'ou le mode compact livre en meme temps.
   Raised from 10 to 25 alongside the checkbox picker (1.128.0): ticking
   services became so quick that a ceiling of 10 is hit on first use. The
   ceiling never protected the network -- MIN_FETCH_MS and the shared
   cache do -- it protects the tile's LEGIBILITY, hence the compact mode
   shipped with it. */
const SERVICE_STATUS_MAX = 25;

/* Deux grammaires acceptees, et c'est voulu :
     url=https://...                   -> format devine (sondage)
     s=<adaptateur>~<page>~<api>       -> format impose par le catalogue
   La premiere est celle de la version precedente et des reglages
   avances ; la seconde evite de sonder quatre formats pour un service
   dont le catalogue sait deja lequel employer -- soit trois requetes
   inutiles par service et par relevé.
   Two accepted grammars, deliberately: the first is the previous
   version's and the advanced setting's; the second avoids probing four
   formats for a service whose format the catalogue already knows --
   three needless requests per service per reading. */
function parseServiceSpecs(query) {
  const specs = [];
  const sRaw = query.s;
  for (const entry of (Array.isArray(sRaw) ? sRaw : [sRaw])) {
    if (typeof entry !== "string" || !entry.trim()) continue;
    const [adapter, url, api] = entry.split("~");
    if (!url) continue;
    specs.push({ adapter: adapter || "auto", url, api: api || null });
  }
  const uRaw = query.url;
  for (const u of (Array.isArray(uRaw) ? uRaw : [uRaw])) {
    if (typeof u !== "string" || !u.trim()) continue;
    specs.push({ adapter: "auto", url: u, api: null });
  }
  return specs.slice(0, SERVICE_STATUS_MAX);
}

app.get("/api/service-status", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const specs = parseServiceSpecs(req.query);
    if (!specs.length) return res.status(400).json({ error: "no url" });
    const force = req.query.force === "1";
    const services = await Promise.all(specs.map((s) => serviceStatus.getStatusFor(s, { force })));
    res.json({ services });
  } catch (e) {
    console.warn("[piboard] statut de service echec ->", e.message || e);
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* Detection du format a l'AJOUT d'un service, appelee depuis la fenetre
   de reglages. Elle repond « reconnu / non reconnu » pendant que la
   personne est devant le formulaire, et non trois heures plus tard
   devant une tuile grise dont elle ne saura pas si c'est l'adresse, le
   reseau ou le service qui est en cause.
   Format detection when ADDING a service, called from the settings
   window: it answers "recognised / not recognised" while the person is
   still looking at the form, rather than three hours later in front of a
   grey tile. */
/* Le catalogue de services, servi par le serveur plutot que lu comme un
   fichier statique : c'est ce qui permet de recuperer les corrections
   publiees sur le depot sans attendre une version de PiBoard. Voir
   server/serviceCatalog.js pour la validation et les replis.
   The service catalogue, served by the server rather than read as a
   static file, which is what allows fixes published on the repository
   to arrive without waiting for a PiBoard release. */
app.get("/api/service-catalog", async (req, res) => {
  try {
    const out = await serviceCatalog.get({ remote: req.query.remote !== "0" });
    /* Un quart d'heure de cache cote navigateur : plusieurs tuiles et la
       fenetre de reglages demandent le meme fichier au demarrage.
       Fifteen minutes of browser cache: several tiles and the settings
       window ask for the same file at start-up. */
    res.set("Cache-Control", "max-age=900");
    if (!out.catalog) return res.status(503).json({ error: "no catalog" });
    res.json({ catalog: out.catalog, source: out.source });
  } catch (e) {
    console.warn("[piboard] catalogue de services echec ->", e.message || e);
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* La base des circuits, servie par le serveur et non lue comme un
   fichier statique, pour la meme raison que le catalogue des services :
   un circuit ajoute sur le depot arrive sans attendre une version de
   PiBoard. Voir server/circuitCatalog.js.
   The circuit base, served by the server rather than read as a static
   file, for the same reason as the service catalogue. */
app.get("/api/circuit-catalog", async (req, res) => {
  try {
    const out = await circuitCatalog.get({ remote: req.query.remote !== "0" });
    /* Une heure de cache navigateur, et non un quart d'heure : un trace
       de circuit ne change jamais, et le fichier est bien plus lourd
       qu'un catalogue de services.
       One hour of browser cache rather than fifteen minutes: an outline
       never changes, and the file is far heavier. */
    res.set("Cache-Control", "max-age=3600");
    if (!out.catalog) return res.status(503).json({ error: "no catalog" });
    res.json({ catalog: out.catalog, source: out.source });
  } catch (e) {
    console.warn("[piboard] base de circuits echec ->", e.message || e);
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/service-status/detect", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const url = typeof req.query.url === "string" ? req.query.url : "";
    if (!url.trim()) return res.status(400).json({ ok: false, error: "no url" });
    res.json(await serviceStatus.detect(url));
  } catch (e) {
    console.warn("[piboard] detection de page de statut echec ->", e.message || e);
    res.json({ ok: false, error: "unreachable" });
  }
});

/* ---------- Quotas des comptes IA / AI account usage ----------
   Voir server/aiUsage.js. Les routes ne renvoient JAMAIS de jeton :
   uniquement des pourcentages et des heures de reinitialisation.
   See server/aiUsage.js. The routes NEVER return a token: only
   percentages and reset times. */
const aiUsage = require("./aiUsage");

app.get("/api/ai-usage/status", (req, res) => {
  res.json({ connected: aiUsage.isConnected() });
});

app.post("/api/ai-usage/auth/start", (req, res) => {
  try {
    // Seule l'URL est renvoyee. Le verificateur PKCE reste cote serveur,
    // en memoire : l'exposer au navigateur annulerait l'interet de PKCE.
    // Only the URL is returned. The PKCE verifier stays server-side, in
    // memory: exposing it to the browser would defeat the point of PKCE.
    res.json({ authUrl: aiUsage.startAuth().authUrl });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/ai-usage/auth/finish", async (req, res) => {
  try {
    await aiUsage.finishAuth((req.body || {}).callbackUrl);
    res.json({ ok: true });
  } catch (e) {
    // Message court et stable : il est traduit cote client, et ne doit
    // surtout pas relayer le corps de la reponse du service.
    // Short, stable message: it is translated client-side, and must not
    // relay the service's response body.
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.post("/api/ai-usage/disconnect", (req, res) => {
  aiUsage.disconnect();
  res.json({ ok: true });
});

app.get("/api/ai-usage", async (req, res) => {
  try {
    res.json(await aiUsage.getUsage({ force: req.query.force === "1" }));
  } catch (e) {
    res.status(502).json({ connected: false, windows: [], error: String(e.message || e) });
  }
});

/* ---------- Boite aux lettres / mailbox ----------
   Voir server/mailbox.js : lecture STRICTEMENT seule, rien n'est stocke.
   La configuration non sensible (serveur, identifiant, dossier) arrive
   du client a chaque appel ; seul le mot de passe vient du coffre.
   See server/mailbox.js: STRICTLY read-only, nothing is stored. The
   non-sensitive configuration (server, user, folder) comes from the
   client on each call; only the password comes from the vault. */
function mailConfigFrom(req) {
  return {
    host: req.query.host, port: req.query.port, user: req.query.user,
    folder: req.query.folder, limit: req.query.limit,
    security: req.query.security, certCheck: req.query.certCheck
  };
}

/* Texte du test de connexion, dans la langue de l'interface (1.184.0).
   Connection test text, in the interface language. */
const MAIL_TEST_TEXT = {
  fr: {
    reach: (v) => `Serveur ${v.host}:${v.port} joignable`, reachKo: (v) => `Serveur ${v.host}:${v.port} injoignable`,
    cert: (v) => `Certificat : ${v.subject || "?"} — émis par ${v.issuer || "?"} — valable jusqu'au ${v.validTo || "?"}${v.authorized ? " — reconnu" : " — non reconnu (" + (v.authError || "?") + ")"}`,
    certPinned: (v) => `Certificat de confiance mémorisé (empreinte ${String(v.fp).slice(0, 23)}…)`,
    nostarttls: () => "Le serveur ne propose pas STARTTLS : connexion non chiffrée", tls: () => "Échec de la négociation du chiffrement",
    plain: () => "Aucun chiffrement (réseau local)", login: (v) => `Identification réussie (${v.user})`, loginKo: (v) => `Identification refusée pour « ${v.user} »`,
    folder: (v) => `Dossier ${v.folder} : ${v.total} message(s)`, folderKo: (v) => `Dossier « ${v.folder} » introuvable`,
    ok: "Tout fonctionne. Enregistrez les réglages.",
    codes: {
      config: "Renseignez le serveur et l'identifiant.", nopassword: "Saisissez le mot de passe.",
      notfound: "Nom de serveur inconnu.", refused: "Connexion refusée : vérifiez le port et que le service IMAP est activé sur le serveur.",
      timeout: "Pas de réponse : serveur éteint, mauvaise adresse ou pare-feu.",
      cert: "Certificat refusé. Pour un NAS ou un serveur auto-hébergé, choisissez « Faire confiance au certificat de ce serveur ».",
      certchanged: "Le certificat du serveur a changé depuis qu'il a été approuvé.", nostarttls: "Le serveur ne propose pas STARTTLS.",
      auth: "Identifiant ou mot de passe refusé.", folder: "Dossier introuvable.", insecure: "Connexion non chiffrée refusée hors du réseau local.",
      other: "Échec de la connexion."
    }
  },
  en: {
    reach: (v) => `Server ${v.host}:${v.port} reachable`, reachKo: (v) => `Server ${v.host}:${v.port} unreachable`,
    cert: (v) => `Certificate: ${v.subject || "?"} — issued by ${v.issuer || "?"} — valid until ${v.validTo || "?"}${v.authorized ? " — trusted" : " — not trusted (" + (v.authError || "?") + ")"}`,
    certPinned: (v) => `Trusted certificate remembered (fingerprint ${String(v.fp).slice(0, 23)}…)`,
    nostarttls: () => "The server offers no STARTTLS: unencrypted connection", tls: () => "Encryption negotiation failed",
    plain: () => "No encryption (local network)", login: (v) => `Login successful (${v.user})`, loginKo: (v) => `Login refused for "${v.user}"`,
    folder: (v) => `Folder ${v.folder}: ${v.total} message(s)`, folderKo: (v) => `Folder "${v.folder}" not found`,
    ok: "Everything works. Save the settings.",
    codes: {
      config: "Fill in the server and the username.", nopassword: "Type the password.",
      notfound: "Unknown server name.", refused: "Connection refused: check the port and that the IMAP service is enabled on the server.",
      timeout: "No answer: server off, wrong address or firewall.",
      cert: "Certificate refused. For a NAS or a self-hosted server, choose \"Trust this server's certificate\".",
      certchanged: "The server's certificate changed since it was trusted.", nostarttls: "The server offers no STARTTLS.",
      auth: "Username or password refused.", folder: "Folder not found.", insecure: "Unencrypted connection refused outside the local network.",
      other: "Connection failed."
    }
  }
};

app.post("/api/mail/test", async (req, res) => {
  const b = req.body || {};
  const v = b.values || {};
  const T = MAIL_TEST_TEXT[b.lang === "fr" ? "fr" : "en"];
  try {
    const cfg = { host: v.host, port: v.port, user: v.user, folder: v.folder, security: v.security, certCheck: v.certCheck };
    const out = await mailbox.testConnection(String(b.tile || ""), cfg, (b.secrets || {}).imapPassword || null);
    const lines = out.steps.map((st) => {
      const ok = st.ok ? "✓ " : "✗ ";
      if (st.k === "reach") return ok + (st.ok ? T.reach(st.v) : T.reachKo(st.v));
      if (st.k === "cert") return ok + T.cert(st.v) + (v.certCheck === "pin" ? "\n✓ " + T.certPinned(st.v) : "");
      if (st.k === "login") return ok + (st.ok ? T.login(st.v) : T.loginKo(st.v));
      if (st.k === "folder") return ok + (st.ok ? T.folder(st.v) : T.folderKo(st.v));
      return ok + T[st.k]();
    });
    lines.push(out.ok ? T.ok : (T.codes[out.code] || T.codes.other));
    res.json({ ok: out.ok, code: out.code || null, message: lines.join("\n") });
  } catch (e) {
    res.json({ ok: false, message: T.codes[mailbox.errorCode(e)] || String(e.message || e) });
  }
});

app.get("/api/mail/:tileId/list", async (req, res) => {
  try {
    res.json(await mailbox.listHeaders(req.params.tileId, mailConfigFrom(req)));
  } catch (e) {
    console.warn("[piboard] mail list:", e.message);
    res.status(502).json({ error: String(e.message || e), code: e.pbCode || mailbox.errorCode(e) });
  }
});

app.get("/api/mail/:tileId/message", async (req, res) => {
  try {
    res.json(await mailbox.getMessage(req.params.tileId, mailConfigFrom(req), req.query.uid));
  } catch (e) {
    console.warn("[piboard] mail message:", e.message);
    res.status(502).json({ error: String(e.message || e), code: e.pbCode || mailbox.errorCode(e) });
  }
});

/* ---------- Astronomie / astronomy ----------
   Voir server/astronomy.js : calcul local, sans dependance reseau.
   See server/astronomy.js: local computation, no network dependency. */
/* Lancements spatiaux (voir server/launches.js) -- 1.177.0 */
const launches = require("./launches");
/* Avions : plusieurs reseaux ADS-B interroges et fusionnes (1.188.0),
   voir server/aircraft.js. Aircraft: several ADS-B networks, merged. */
const aircraftService = require("./aircraft").createAircraftService({
  getSecret: (tile, key) => tileSecrets.get(String(tile || ""), key)
});
app.get("/api/aircraft", async (req, res) => {
  const q = req.query || {};
  try {
    const out = await aircraftService.query({
      lat: q.lat, lon: q.lon, nm: q.nm,
      nets: String(q.nets || "").split(",").map((x) => x.trim()).filter(Boolean),
      opensky: q.opensky === "1", openskyId: q.openskyId, tile: q.tile,
      economy: q.economy === "1", localUrl: q.local
    });
    res.set("Cache-Control", "no-store");
    res.json(out);
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.get("/api/launches", async (req, res) => {
  try { res.json(await launches.getLaunches()); }
  catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
app.post("/api/launches/claim", (req, res) => {
  res.json({ ok: true, granted: launches.claim((req.body || {}).ids) });
});

app.get("/api/astronomy/moon", (req, res) => {
  try {
    res.json(astronomy.moonPhase(new Date()));
  } catch (e) {
    console.warn("[piboard] astronomy/moon:", e.message);
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/astronomy/planets", (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return res.status(400).json({ error: "lat/lon required" });
  }
  try {
    const elevation = Number(req.query.elevation) || 0;
    const includeOuter = req.query.includeOuter === "true";
    res.json({ planets: astronomy.visiblePlanets(lat, lon, elevation, includeOuter, new Date()) });
  } catch (e) {
    console.warn("[piboard] astronomy/planets:", e.message);
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/astronomy/eclipse", (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return res.status(400).json({ error: "lat/lon required" });
  }
  try {
    const elevation = Number(req.query.elevation) || 0;
    res.json(astronomy.nextEclipse(lat, lon, elevation, new Date()));
  } catch (e) {
    console.warn("[piboard] astronomy/eclipse:", e.message);
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* ---------- Sauvegarde / restauration -- backups ----------
   Voir server/backups.js : le coffre a secrets (mots de passe) n'en
   fait JAMAIS partie -- voir l'en-tete de ce fichier pour le
   raisonnement complet.
   See server/backups.js: the secrets vault (passwords) is NEVER part of
   it -- see that file's header for the full reasoning. */
const backupUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

app.get("/api/backups", (req, res) => {
  try {
    res.json({ backups: backups.list() });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/backups", (req, res) => {
  try {
    const label = req.body && typeof req.body.label === "string" ? req.body.label : null;
    res.json(backups.create(APP_VERSION, label));
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/backups/:id/download", (req, res) => {
  try {
    if (!backups.idIsValid(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const record = backups.readRecord(req.params.id);
    res.setHeader("Content-Disposition", `attachment; filename="piboard-backup-${req.params.id}.json"`);
    res.json(record);
  } catch (e) {
    res.status(404).json({ error: "backup not found" });
  }
});

app.post("/api/backups/:id/restore", (req, res) => {
  try {
    if (!backups.idIsValid(req.params.id)) return res.status(400).json({ error: "invalid id" });
    res.json(backups.restore(req.params.id));
  } catch (e) {
    res.status(404).json({ error: "backup not found" });
  }
});

app.delete("/api/backups/:id", (req, res) => {
  try {
    if (!backups.idIsValid(req.params.id)) return res.status(400).json({ error: "invalid id" });
    backups.remove(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(404).json({ error: "backup not found" });
  }
});

app.post("/api/backups/import", backupUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file" });
    res.json(backups.importAndRestore(req.file.buffer));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* ---------- Clone complet d'une installation ----------
   Voir server/clone.js. A la difference de la sauvegarde, qui reste
   locale, le clone est un fichier qu'on EMPORTE : il contient les
   images et, au choix, les secrets tries par nature. L'import prend
   TOUJOURS une sauvegarde de securite juste avant d'ecrire -- c'est la
   seule facon de revenir en arriere si le clone ne donne pas ce qu'on
   esperait.
   See server/clone.js. Unlike a backup, which stays local, a clone is
   a file one CARRIES. Importing always takes a safety backup first. */
const clone = require("./clone");
const cloneUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 * 1024 } });

function cloneFileName(version) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return "piboard-clone-" + stamp + (version ? "-v" + version : "") + ".zip";
}

app.post("/api/clone/export", (req, res) => {
  const b = req.body || {};
  try {
    const made = clone.buildClone({
      includeServiceKeys: !!b.includeServiceKeys,
      includePersonalSecrets: !!b.includePersonalSecrets,
      includeImages: !!b.includeImages,
      passphrase: b.passphrase || "",
      appVersion: APP_VERSION
    });
    res.set("Content-Type", "application/zip");
    res.set("Content-Disposition", 'attachment; filename="' + cloneFileName(APP_VERSION) + '"');
    res.set("Cache-Control", "no-store");
    res.send(made.buffer);
  } catch (e) {
    console.error("[piboard] clone export:", e);
    res.status(500).json({ error: String(e.message || e) });
  }
});

/* Ce que contient un clone, sans rien ecrire : c'est l'apercu montre
   avant d'ecraser quoi que ce soit.
   What a clone contains, writing nothing. */
app.post("/api/clone/inspect", cloneUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file" });
    res.json(clone.inspectClone(req.file.buffer, { appVersion: APP_VERSION }));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e), code: e.code || null });
  }
});

app.post("/api/clone/import", cloneUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file" });
    let paths = {};
    try { paths = JSON.parse(req.body.paths || "{}"); } catch (e) { paths = {}; }

    /* Sauvegarde de securite AVANT d'ecrire : on doit pouvoir revenir
       en arriere en un clic. Safety backup before writing. */
    let safety = null;
    try { safety = backups.create(APP_VERSION, "Avant import d'un clone / before clone import"); }
    catch (e) { console.warn("[piboard] clone: sauvegarde de securite impossible", e.message || e); }

    const out = clone.applyClone(req.file.buffer, {
      paths,
      passphrase: req.body.passphrase || "",
      appVersion: APP_VERSION
    });
    res.json({ ok: true, safety: safety && safety.id ? safety.id : null, report: out.report, info: out.info });
  } catch (e) {
    console.error("[piboard] clone import:", e);
    res.status(400).json({ error: String(e.message || e), code: e.code || null });
  }
});

/* ---------- Export / import d'UNE page / one page's export-import ----------
   Voir server/pageTransfer.js. Entre la sauvegarde d'une tuile et le
   clone de toute l'installation, il manquait l'echelon de la page :
   composer une page sur une machine et la reproduire sur une autre
   obligeait a tout refaire a la main, ou a ecraser l'installation
   d'arrivee avec un clone complet.
   See server/pageTransfer.js: between saving one tile and cloning the
   whole installation, the page level was missing. */
const pageTransfer = require("./pageTransfer");

/* Les themes personnalises vivent dans `settings.userThemes` -- pas
   dans un fichier a eux. Le verifier plutot que le supposer evite un
   theme ecrit au mauvais endroit : il n'aurait leve aucune erreur, la
   page serait simplement arrivee sans ses couleurs, et la cause aurait
   ete introuvable.
   Custom themes live in `settings.userThemes`, not in a file of their
   own. Checking rather than assuming avoids a theme written to the
   wrong place: no error would be raised, the page would merely arrive
   without its colours. */
function userThemesList() {
  const s = store.read("settings", {}) || {};
  return Array.isArray(s.userThemes) ? s.userThemes : [];
}

function saveUserThemes(list) {
  const s = store.read("settings", {}) || {};
  s.userThemes = list;
  store.write("settings", s);
}

function pageFileName(name, version) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  /* Le nom de la page figure dans le nom du fichier : avec une demi-
     douzaine d'archives dans un dossier de telechargements, les
     distinguer a l'horodatage seul est impossible. On le reduit a des
     caracteres surs pour tous les systemes de fichiers.
     The page's name goes into the file name: telling half a dozen
     archives apart by timestamp alone is impossible. */
  const slug = String(name || "page").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "page";
  return "piboard-page-" + slug + "-" + stamp + (version ? "-v" + version : "") + ".zip";
}

app.get("/api/page/list", (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ pages: pageTransfer.listPages(store.read("layout", {})) });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/page/export", (req, res) => {
  const b = req.body || {};
  try {
    const made = pageTransfer.buildPage({
      layout: store.read("layout", {}),
      pageId: b.pageId,
      userThemes: userThemesList(),
      includeServiceKeys: !!b.includeServiceKeys,
      includePersonalSecrets: !!b.includePersonalSecrets,
      includeImages: b.includeImages !== false,
      passphrase: b.passphrase || "",
      appVersion: APP_VERSION
    });
    res.set("Content-Type", "application/zip");
    res.set("Content-Disposition", 'attachment; filename="'
      + pageFileName(made.manifest.page && made.manifest.page.name, APP_VERSION) + '"');
    res.set("Cache-Control", "no-store");
    res.send(made.buffer);
  } catch (e) {
    console.error("[piboard] export de page:", e);
    res.status(e.code === "no-such-page" ? 400 : 500).json({ error: String(e.message || e), code: e.code || null });
  }
});

app.post("/api/page/inspect", cloneUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file" });
    const info = pageTransfer.inspectPage(req.file.buffer, { appVersion: APP_VERSION });
    /* L'apercu rend AUSSI les pages existantes : l'interface doit
       proposer la destination dans la foulee, sans un second
       aller-retour.
       The preview ALSO returns the existing pages, so the interface can
       offer the destination without a second round trip. */
    info.existingPages = pageTransfer.listPages(store.read("layout", {}));
    res.json(info);
  } catch (e) {
    res.status(400).json({ error: String(e.message || e), code: e.code || null });
  }
});

app.post("/api/page/import", cloneUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file" });
    let paths = {};
    try { paths = JSON.parse(req.body.paths || "{}"); } catch (e) { paths = {}; }

    /* SAUVEGARDE AVANT ECRITURE, systematique. Elle couvre la
       configuration entiere et non la seule page : la restauration
       existante travaille a cette maille, et inventer une restauration
       « page seule » aurait ajoute un second chemin de retour arriere a
       cote de celui qui marche deja. L'important est qu'un clic suffise
       a revenir, ce qui est le cas.
       SYSTEMATIC BACKUP BEFORE WRITING. It covers the whole
       configuration rather than the single page: the existing restore
       works at that granularity, and inventing a "page only" restore
       would have added a second way back next to the one that already
       works. */
    let safety = null;
    try {
      safety = backups.create(APP_VERSION, "Avant import d'une page / before page import");
    } catch (e) {
      console.warn("[piboard] page: sauvegarde de securite impossible", e.message || e);
    }

    const themes = userThemesList();
    const out = pageTransfer.applyPage(req.file.buffer, {
      layout: store.read("layout", {}),
      mode: req.body.mode || "new",
      targetPageId: req.body.targetPageId || null,
      pathDecisions: paths,
      passphrase: req.body.passphrase || "",
      userThemes: themes,
      appVersion: APP_VERSION
    });
    store.write("layout", out.layout);
    if (out.report.themeAdded) saveUserThemes(themes);

    res.json({
      ok: true,
      safety: safety && safety.id ? safety.id : null,
      targetPageId: out.targetPageId,
      report: out.report
    });
  } catch (e) {
    console.error("[piboard] import de page:", e);
    res.status(400).json({ error: String(e.message || e), code: e.code || null });
  }
});

/* ---------- IPTV : playlist de chaines / channel playlist ----------
   Voir server/iptv.js. Seule la LISTE transite par le serveur (question
   de CORS) ; les flux video sont lus directement par le navigateur.
   See server/iptv.js. Only the LIST goes through the server (a CORS
   matter); the video streams are read directly by the browser. */
/* Relais HLS (voir server/iptvHlsProxy.js) : contourne le blocage CORS
   du navigateur sur les manifestes et segments des flux en direct --
   necessaire, pas facultatif, ces flux ne demarrant simplement jamais
   sans lui. HLS relay (see server/iptvHlsProxy.js): works around the
   browser's CORS block on live streams' manifests and segments --
   necessary, not optional, these streams simply never starting
   without it. */
app.get("/api/iptv/hls-proxy", async (req, res) => {
  await iptvHlsProxy.handleProxyRequest(String(req.query.url || ""), res);
});

app.get("/api/iptv/playlist", async (req, res) => {
  const target = String(req.query.url || "");
  try {
    res.json(await iptv.fetchPlaylist(target));
  } catch (e) {
    console.warn("[piboard] iptv playlist echec pour", iptv.redactSecrets(target), "->", iptv.redactSecrets(e.message || e));
    res.status(502).json({ error: String(e.message || e) });
  }
});

/* Xtream Codes : deux facons de designer le compte (voir
   resolveXtreamCreds() dans server/iptv.js) -- le lien de playlist TEL
   QUE SAISI (historique), ou `tile` + `server` + `user` avec le mot de
   passe pris dans le COFFRE chiffre. Dans les deux cas c'est le serveur,
   jamais le widget, qui assemble les identifiants ; en mode champs, le
   mot de passe ne figure ni dans les reglages de la tuile ni dans
   l'adresse de la requete.
   Xtream Codes: two ways to designate the account (see
   resolveXtreamCreds() in server/iptv.js) -- the playlist link AS TYPED
   (legacy), or `tile` + `server` + `user` with the password taken from
   the encrypted VAULT. Either way the server, never the widget,
   assembles the credentials; in fields mode the password appears
   neither in the tile settings nor in the request address. */
function xtreamCredsOr400(req, res) {
  const r = iptv.resolveXtreamCreds(req.query, (tileId, key) => tileSecrets.get(tileId, key));
  if (r.error) {
    res.status(400).json(r.error.toJSON());
    return null;
  }
  return r.creds;
}

/* Reponse d'erreur d'une route Xtream : code classe + message bilingue,
   journal sans identifiants. Error reply of an Xtream route: classified
   code + bilingual message, log free of credentials. */
function xtreamFail(res, label, e) {
  const err = e instanceof iptv.XtreamError ? e : new iptv.XtreamError("upstream", String((e && e.message) || e));
  console.warn("[piboard] iptv", label, "echec ->", err.code, iptv.redactSecrets(err.detail || err.message));
  res.status(err.code === "bad-credentials" || err.code === "expired" || err.code === "disabled" ? 401 : 502).json(err.toJSON());
}

/* Reencodage audio d'un flux (voir server/iptvAudio.js) : uniquement
   sollicite quand l'utilisateur active l'option sur une tuile, les
   flux etant sinon lus directement par le navigateur.
   Audio re-encoding of a stream (see server/iptvAudio.js): only ever
   requested when the user enables the option on a tile, streams being
   otherwise read directly by the browser. */
/* ============================================================
   Enregistrement IPTV (voir server/iptvRecord.js)
   ============================================================
   Le dossier vient des reglages et peut etre n'importe ou : disque USB,
   partage reseau monte... Il est donc resolu ET verifie a chaque appel,
   jamais suppose. Un dossier vide ramene a data/recordings.
   IPTV recording. The folder comes from the settings and can be
   anywhere, so it is resolved AND checked on every call. */
function recordingDir(req) {
  const asked = String((req && (req.query.dir || (req.body || {}).dir)) || "").trim();
  return asked || iptvRecord.defaultDir(store.DATA_DIR);
}


/* Choix d'un dossier sur la machine (voir server/fsBrowse.js) : lister
   et creer, rien d'autre.
   Picking a folder on the machine: list and create, nothing else. */
app.get("/api/fs/roots", (req, res) => {
  let libraries = [];
  try { libraries = photosLibrary.discoverLibraries(platform.photosLibraryRoots()); } catch (e) { libraries = []; }
  res.json({
    roots: fsBrowse.listRoots(),
    shortcuts: fsBrowse.listShortcuts(libraries),
    separator: require("path").sep
  });
});

app.get("/api/fs/list", (req, res) => {
  try {
    res.json(fsBrowse.listDir(String(req.query.path || ""), { images: req.query.images === "1" }));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Apercu d'une image pendant la navigation (1.167.0). Limite aux
   images ; les gros fichiers sont reduits (macOS : sips), sinon
   l'apercu est refuse plutot que de charger un fichier enorme.
   Preview of an image while browsing. Images only; big files are
   shrunk (macOS: sips), otherwise refused rather than loading a huge
   file. */
const FS_THUMB_RAW_MAX = 1500000;
const FS_THUMB_NOCONV_MAX = 12000000;
app.get("/api/fs/thumb", async (req, res) => {
  const full = fsBrowse.previewable(req.query.path);
  if (!full) return res.status(404).end();
  try {
    const size = fs.statSync(full).size;
    const ext = full.split(".").pop().toLowerCase();
    const native = fsBrowse.PREVIEW_EXT.includes(ext);
    if (native && size <= FS_THUMB_RAW_MAX) {
      res.set("Cache-Control", "private, max-age=300");
      return res.sendFile(full);
    }
    const dir = require("path").join(require("os").tmpdir(), "piboard-fs-thumbs");
    fs.mkdirSync(dir, { recursive: true });
    const key = require("crypto").createHash("sha1").update(full + ":" + size + ":" + fs.statSync(full).mtimeMs).digest("hex");
    const dest = require("path").join(dir, key + ".jpg");
    if (!fs.existsSync(dest)) {
      const ok = await platform.imageToJpeg(full, dest, 240);
      if (!ok) {
        if (native && size <= FS_THUMB_NOCONV_MAX) {
          res.set("Cache-Control", "private, max-age=300");
          return res.sendFile(full);
        }
        return res.status(404).end();
      }
    }
    res.set("Cache-Control", "private, max-age=300");
    return res.sendFile(dest);
  } catch (e) {
    return res.status(404).end();
  }
});

/* Fenetre native de choix (1.167.0) : seulement dans l'application de
   bureau, et seulement pour une requete locale -- la fenetre s'ouvre
   sur CE poste, inutile et trompeuse pour quelqu'un qui regarde le
   tableau depuis un autre.
   Native chooser window: desktop app only, and only for a local
   request -- the window opens on THIS machine, useless and misleading
   for someone viewing the board from another one. */
app.get("/api/fs/native", (req, res) => {
  res.json({ available: platform.nativePickSupported() && isLocalRequest(req) });
});

app.post("/api/fs/native", async (req, res) => {
  if (!platform.nativePickSupported() || !isLocalRequest(req)) {
    return res.status(404).json({ error: "native-unavailable" });
  }
  const b = req.body || {};
  const kind = b.kind === "photoslib" ? "photoslib" : "folder";
  try {
    const r = await platform.pickPath({ kind, start: String(b.start || "") });
    if (!r || r.cancelled || !r.path) return res.json({ cancelled: true });
    if (kind === "photoslib" && !photosLibrary.isLibraryPath(r.path)) {
      return res.status(400).json({ error: "not-a-library" });
    }
    res.json({ path: r.path });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/fs/mkdir", (req, res) => {
  const b = req.body || {};
  try {
    res.json({ ok: true, path: fsBrowse.mkdir(String(b.parent || ""), String(b.name || "")) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.get("/api/iptv/recordings", async (req, res) => {
  const dir = recordingDir(req);
  let ready = true;
  let error = null;
  try { iptvRecord.ensureDir(dir); } catch (e) { ready = false; error = String(e.message || e); }
  res.json({
    dir,
    ready,
    error,
    freeMB: ready ? iptvRecord.freeMB(dir) : null,
    ffmpeg: await iptvAudio.checkFfmpeg(),
    ffmpegHint: iptvAudio.installHint(),
    active: iptvRecord.list(),
    recent: iptvRecord.recent(),
    files: ready ? iptvRecord.files(dir) : [],
    schedules: store.read("iptvSchedules", [])
  });
});

app.post("/api/iptv/recordings/start", async (req, res) => {
  const b = req.body || {};
  try {
    const rec = await iptvRecord.start({
      /* Dossier et garde-fous viennent des reglages de LA TUILE : c'est
         la qu'on configure son lecteur, et ils peuvent differer d'une
         tuile a l'autre. Folder and guards come from THE TILE's
         settings. */
      sid: b.sid,
      channel: b.channel,
      programme: b.programme,
      dir: String(b.dir || "").trim() || iptvRecord.defaultDir(store.DATA_DIR),
      maxMinutes: Number(b.maxMinutes) || 0,
      minFreeMB: Number(b.minFreeMB) || 0
    });
    res.json({ ok: true, recording: rec });
  } catch (e) {
    const code = e.code === "no-stream" ? "no-stream" : "start-failed";
    res.status(400).json({ error: code, detail: String(e.message || e) });
  }
});

app.post("/api/iptv/recordings/:id/stop", (req, res) => {
  const out = iptvRecord.stop(req.params.id, "user");
  if (!out) return res.status(404).json({ error: "unknown" });
  res.json({ ok: true, recording: out });
});

app.post("/api/iptv/recordings/convert", async (req, res) => {
  try {
    res.json(Object.assign({ ok: true }, await iptvRecord.convert(recordingDir(req), String((req.body || {}).file || ""))));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e), hint: e.code === "no-ffmpeg" ? iptvAudio.installHint() : null });
  }
});

app.delete("/api/iptv/recordings/file", (req, res) => {
  try {
    const ok = iptvRecord.remove(recordingDir(req), String(req.query.file || ""));
    res.json({ ok });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

/* Enregistrements programmes : la liste vit dans data/, un rendez-vous
   par minute suffit (la minute est la granularite offerte a l'ecran).
   Scheduled recordings: the list lives in data/, a check every minute is
   enough (the minute is the granularity offered on screen). */
app.get("/api/iptv/schedules", (req, res) => res.json(store.read("iptvSchedules", [])));

app.put("/api/iptv/schedules", (req, res) => {
  const list = Array.isArray(req.body) ? req.body.slice(0, 100) : [];
  store.write("iptvSchedules", list);
  res.json(list);
});

/* Les rendez-vous ne sont PLUS declenches par le serveur : depuis que
   l'enregistrement derive le flux du lecteur (une seule connexion, voir
   server/iptvRecord.js), il faut que la chaine soit EFFECTIVEMENT
   diffusee. C'est donc la tuile qui, a l'heure dite, se cale sur la
   chaine et lance l'enregistrement ; le serveur ne fait que conserver la
   liste (1.113.1).
   Appointments are NO LONGER fired by the server: since recording taps
   the player's stream (one single connection), the channel must
   actually be playing. So the tile tunes to the channel at the due time
   and starts recording; the server only keeps the list. */

app.get("/api/iptv/audio-fix", async (req, res) => {
  const target = String(req.query.url || "");
  if (!/^https?:\/\//i.test(target)) {
    res.status(400).json({ error: "invalid url" });
    return;
  }
  const mode = req.query.mode === "full" ? "full" : "audio";
  if (!(await iptvAudio.checkFfmpeg())) {
    res.status(503).json({ error: "ffmpeg not available" });
    return;
  }
  /* `sid` : identifiant de CETTE lecture, choisi par le lecteur. Il sert
     a l'enregistrement, qui derive les octets de ce flux-ci plutot que
     d'ouvrir une seconde connexion chez le fournisseur (1.113.1).
     `sid`: id of THIS playback, chosen by the player. Recording taps
     this stream's bytes instead of opening a second connection. */
  const sid = String(req.query.sid || "");
  const isLive = /\/live\//i.test(target) || !/\/(movie|series)\//i.test(target);
  let vlc = null;
  let inputStream;
  let pipeSource = false;
  let closeTap = () => {};
  if (isLive && (await iptvVlc.checkVlc())) {
    vlc = iptvVlc.spawnTranscode(target);
    inputStream = vlc.stdout;
    let vlcStderr = "";
    vlc.stderr.on("data", (d) => { vlcStderr = (vlcStderr + d.toString()).slice(-500); });
    vlc.on("close", (code) => {
      if (code !== 0 && code !== null) console.warn("[piboard] iptv vlc transcode code", code, iptv.redactSecrets(vlcStderr.trim()));
    });
    vlc.on("error", (e) => console.warn("[piboard] iptv vlc transcode", iptv.redactSecrets(e.message || e)));
  } else if (sid) {
    /* Sans VLC, ffmpeg allait chercher l'URL tout seul : PiBoard ne
       voyait pas passer les octets et ne pouvait donc rien deriver. Il
       lit desormais le flux lui-meme et le transmet a ffmpeg. Toujours
       UNE connexion.
       Without VLC, ffmpeg fetched the URL itself, so PiBoard never saw
       the bytes and could tap nothing. It now reads the stream itself
       and hands it to ffmpeg. Still ONE connection. */
    try {
      inputStream = await iptvSource.open(target);
      pipeSource = true;
    } catch (e) {
      console.warn("[piboard] iptv source", iptv.redactSecrets(e.message || e));
      res.status(502).json({ error: "source", detail: String(e.message || e) });
      return;
    }
  }
  if (sid && inputStream) closeTap = iptvRecord.openTap(sid, inputStream);
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Cache-Control", "no-store");
  iptvAudio.streamTranscoded(target, res, undefined, mode, inputStream, { pipeSource });
  const done = () => {
    closeTap();
    if (vlc) { try { vlc.kill("SIGKILL"); } catch (e) { /* noop */ } }
    if (inputStream && typeof inputStream.destroy === "function") {
      try { inputStream.destroy(); } catch (e) { /* noop */ }
    }
  };
  res.on("close", done);
  res.on("error", done);
});


app.get("/api/iptv/audio-fix-available", async (req, res) => {
  // Le conseil d'installation depend du systeme (voir server/platform/)
  // : l'exposer permet a l'interface d'afficher la bonne commande, au
  // lieu d'une instruction generique fausse sur deux systemes sur trois.
  // The install hint depends on the system (see server/platform/):
  // exposing it lets the interface show the right command, instead of a
  // generic instruction that's wrong on two systems out of three.
  res.json({ available: await iptvAudio.checkFfmpeg(), installHint: iptvAudio.installHint() });
});

/* Page de diagnostic, pensee pour etre consultee directement dans un
   navigateur (une simple URL a coller) plutot que via les outils de
   developpement -- un obstacle reel pour une application installee sous
   Windows, deja rencontre plusieurs fois. Lance le vrai pipeline ffmpeg
   sur l'URL fournie, pendant 8s seulement (jamais envoye au
   navigateur), et affiche precisement ce qui s'est passe.
   Diagnostic page, meant to be viewed directly in a browser (a plain
   URL to paste) rather than via developer tools -- a real obstacle for
   an installed Windows application, already run into several times.
   Runs the real ffmpeg pipeline on the given URL, for 8s only (never
   sent to the browser), and shows precisely what happened. */
app.get("/api/iptv/diagnose", async (req, res) => {
  const target = String(req.query.url || "");
  const mode = req.query.mode === "full" ? "full" : "audio";
  if (!/^https?:\/\//i.test(target)) {
    res.status(400).send("URL invalide / invalid URL");
    return;
  }
  if (!(await iptvAudio.checkFfmpeg())) {
    res.status(503).send("ffmpeg introuvable / ffmpeg not found");
    return;
  }

  // Meme logique que la route de lecture reelle (/api/iptv/audio-fix) :
  // sans ceci, ce diagnostic testerait ffmpeg seul alors que la vraie
  // lecture passe par VLC pour le direct -- deux chemins differents,
  // deux resultats potentiellement differents. Voir server/iptvVlc.js.
  // Same logic as the real playback route (/api/iptv/audio-fix):
  // without this, this diagnostic would test ffmpeg alone while real
  // playback goes through VLC for live -- two different paths, two
  // potentially different results. See server/iptvVlc.js.
  const isLive = /\/live\//i.test(target) || !/\/(movie|series)\//i.test(target);
  const vlcAvailable = isLive && (await iptvVlc.checkVlc());
  let vlc = null;
  let inputStream;
  let vlcStderr = "";
  if (vlcAvailable) {
    vlc = iptvVlc.spawnTranscode(target);
    inputStream = vlc.stdout;
    // Capture de la sortie d'erreur de VLC, incluse dans le rapport
    // final : absente jusqu'ici, un echec silencieux du cote VLC (0
    // octet produit, ffmpeg bloque sans jamais recevoir de donnees)
    // restait totalement invisible et impossible a diagnostiquer.
    // Captures VLC's own error output, included in the final report:
    // missing until now, a silent failure on VLC's side (0 bytes
    // produced, ffmpeg stuck never receiving any data) stayed entirely
    // invisible and impossible to diagnose.
    vlc.stderr.on("data", (d) => { vlcStderr = (vlcStderr + d.toString()).slice(-3000); });
  }

  const r = await iptvAudio.diagnose(target, mode, inputStream);
  if (vlc) { try { vlc.kill("SIGKILL"); } catch (e) { /* noop */ } }

  res.set("Content-Type", "text/plain; charset=utf-8");
  if (r.spawnError) {
    res.send(iptv.redactSecrets("Echec au demarrage de ffmpeg / Failed to start ffmpeg:\n" + r.spawnError));
    return;
  }
  /* Le rapport peut etre copie dans un message ou une capture : les
     identifiants en sont retires (ffmpeg et VLC recopient l'URL).
     The report may be pasted into a message or screenshot: credentials
     are removed (ffmpeg and VLC echo the URL). */
  res.send(iptv.redactSecrets(
    "=== Diagnostic IPTV / IPTV diagnostic ===\n" +
    "URL : " + target + "\n" +
    "Mode : " + mode + "\n" +
    "Chemin emprunte / Path used : " + (vlcAvailable ? "VLC -> ffmpeg" : "ffmpeg seul / ffmpeg alone" + (isLive ? " (VLC indisponible ou non installe / VLC unavailable or not installed)" : " (contenu VOD, VLC non necessaire / VOD content, VLC not needed)")) + "\n\n" +
    "Code de sortie ffmpeg / ffmpeg exit code : " + r.exitCode + "\n" +
    "Octets produits / bytes produced : " + r.bytesProduced + "\n" +
    "Premier octet apres / first byte after : " + (r.firstByteAfterMs == null ? "jamais (aucune donnee produite) / never (no data produced)" : r.firstByteAfterMs + " ms") + "\n" +
    "Duree totale / total duration : " + r.totalDurationMs + " ms\n\n" +
    (vlcAvailable ? "--- Sortie VLC (stderr) / VLC output (stderr) ---\n" + (vlcStderr || "(vide / empty)") + "\n\n" : "") +
    "--- Sortie ffmpeg (stderr) / ffmpeg output (stderr) ---\n" +
    (r.ffmpegStderr || "(vide / empty)")
  ));
});

/* `mask=1` : chaque flux renvoye porte aussi `ref`, l'URL SANS le mot
   de passe, seule forme que la tuile conserve (programmation). Reserve
   au mode champs. `mask=1`: every returned stream also carries `ref`,
   the URL WITHOUT the password, the only form the tile stores. */
app.get("/api/iptv/xtream-categories", async (req, res) => {
  const creds = xtreamCredsOr400(req, res);
  if (!creds) return;
  try {
    res.json(await iptv.fetchXtreamCategories(creds.server, creds.username, creds.password));
  } catch (e) {
    xtreamFail(res, "xtream-categories", e);
  }
});

app.get("/api/iptv/xtream-streams", async (req, res) => {
  const creds = xtreamCredsOr400(req, res);
  if (!creds) return;
  try {
    const kind = String(req.query.kind || "");
    res.json(await iptv.fetchXtreamStreams(creds.server, creds.username, creds.password, kind, req.query.categoryId, req.query.mask === "1"));
  } catch (e) {
    xtreamFail(res, "xtream-streams", e);
  }
});

app.get("/api/iptv/xtream-series-info", async (req, res) => {
  const creds = xtreamCredsOr400(req, res);
  if (!creds) return;
  try {
    res.json(await iptv.fetchXtreamSeriesEpisodes(creds.server, creds.username, creds.password, req.query.seriesId, req.query.mask === "1"));
  } catch (e) {
    xtreamFail(res, "xtream-series-info", e);
  }
});

/* Bouton « Tester la connexion » des reglages. Le mot de passe peut
   arriver dans le corps (saisi mais pas encore enregistre) ; sinon on
   prend celui du coffre. Repond toujours 200 : un echec de connexion
   est un RESULTAT du test, pas une erreur de la route.
   "Test connection" button of the settings. The password may arrive in
   the body (typed but not saved yet); otherwise the vault's is used.
   Always answers 200: a failed connection is a test RESULT, not a
   route error. */
app.post("/api/iptv/xtream-test", async (req, res) => {
  const b = req.body || {};
  const v = b.values || {};
  const sec = b.secrets || {};
  const lang = b.lang === "en" ? "en" : "fr";
  const r = iptv.resolveXtreamCreds(
    { tile: b.tile, server: v.xtreamServer, user: v.xtreamUser, password: sec.xtreamPassword },
    (tileId, key) => tileSecrets.get(tileId, key)
  );
  if (r.error) return res.json({ ok: false, code: r.error.code, message: iptv.XTREAM_MESSAGES[r.error.code][lang] });
  try {
    const a = await iptv.fetchXtreamAccount(r.creds.server, r.creds.username, r.creds.password);
    res.json({ ok: true, code: "ok", account: a, message: iptv.describeTest(a, lang) });
  } catch (e) {
    const err = e instanceof iptv.XtreamError ? e : new iptv.XtreamError("upstream");
    console.warn("[piboard] iptv xtream-test echec ->", err.code, iptv.redactSecrets(err.detail || err.message));
    res.json({ ok: false, code: err.code, message: (iptv.XTREAM_MESSAGES[err.code] || iptv.XTREAM_MESSAGES.upstream)[lang] });
  }
});

/* Rend a une URL conservee (`ref`) son mot de passe, pris dans le
   coffre -- utilise quand un enregistrement programme se declenche.
   Gives a stored URL (`ref`) its password back from the vault -- used
   when a scheduled recording fires. */
app.post("/api/iptv/xtream-unmask", (req, res) => {
  const b = req.body || {};
  const pwd = tileSecrets.get(String(b.tile || ""), "xtreamPassword");
  if (!pwd) return res.status(400).json(new iptv.XtreamError("no-password").toJSON());
  res.json({ url: iptv.unmaskPassword(String(b.url || ""), pwd) });
});

/* ---------- Statique / static ---------- */

app.use("/vendor/gridstack", express.static(GRIDSTACK_DIST, { maxAge: "7d" }));
app.use("/vendor/leaflet", express.static(LEAFLET_DIST, { maxAge: "7d" }));
app.use("/vendor/hls", express.static(HLS_DIST, { maxAge: "7d" }));
/* 1.181.0 : un fichier demande avec ?v=<version> ne change jamais pour cette
   version : le navigateur le garde un an au lieu de le revalider a chaque
   demarrage (plus de 80 allers-retours evites).
   A file requested with ?v=<version> never changes for that version: the
   browser keeps it a year instead of revalidating it at every startup. */
app.use((req, res, next) => {
  if (req.query && req.query.v && /\.(js|css|svg)$/.test(req.path)) res.locals.pbImmutable = true;
  next();
});
app.use(express.static(PUBLIC_DIR, {
  setHeaders(res, filePath) {
    if (res.locals && res.locals.pbImmutable) {
      res.set("Cache-Control", "public, max-age=31536000, immutable");
      return;
    }
    // Le front evolue : pas de cache agressif sur js/html/css
    // Front-end iterates: no aggressive caching on js/html/css
    if (/\.(js|html|css|json)$/.test(filePath)) {
      res.set("Cache-Control", "no-cache, must-revalidate");
    }
  }
}));

/* Verification au demarrage : si une dependance vendorisee manque (le
   dossier n'existe pas dans node_modules/), on le signale clairement
   dans le terminal plutot que de laisser les tuiles concernees echouer
   silencieusement avec des erreurs 404 confuses cote navigateur. Arrive
   typiquement apres une mise a jour qui ajoute une nouvelle dependance
   (ex. leaflet pour la carte de trafic, multer pour le diaporama) sans
   avoir relance "npm install".
   Startup check: if a vendored dependency is missing (its folder isn't
   in node_modules/), flag it clearly in the terminal rather than letting
   the affected tiles silently fail with confusing 404s in the browser.
   Typically happens after an update that adds a new dependency (e.g.
   leaflet for the traffic map, multer for the slideshow) without having
   re-run "npm install". */
for (const [name, dir] of [["gridstack", GRIDSTACK_DIST], ["leaflet", LEAFLET_DIST], ["hls.js", HLS_DIST]]) {
  if (!fs.existsSync(dir)) {
    console.warn(`\n[piboard] ATTENTION : la dependance "${name}" est introuvable (${dir}).`);
    console.warn(`[piboard] Lancez "npm install" dans le dossier de PiBoard, puis relancez "npm start".\n`);
  }
}

/* Le demarrage est expose sous forme de fonction plutot que declenche a
   l'import : le processus principal Electron doit pouvoir attendre que
   le serveur ecoute VRAIMENT avant d'ouvrir sa fenetre, et connaitre le
   port effectivement obtenu. Lance directement (`npm start`, service
   systemd du Pi), le module conserve son comportement historique et
   ecoute immediatement.

   Startup is exposed as a function rather than triggered on import: the
   Electron main process must be able to wait until the server is
   ACTUALLY listening before opening its window, and to know which port
   it ended up on. Run directly (`npm start`, the Pi's systemd service),
   the module keeps its historical behaviour and listens right away. */
function start(options) {
  const opts = options || {};
  const port = opts.port === undefined ? PORT : opts.port;
  const host = opts.host || HOST;
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host);
    server.once("error", reject);
    server.once("listening", () => {
      // Avec le port 0, le systeme en attribue un libre : il faut donc
      // relire l'adresse reelle plutot que de supposer "port".
      // With port 0 the system assigns a free one, so the real address
      // must be read back rather than assuming "port".
      const actual = server.address().port;
      bootTiming.serverReadyMs = Date.now() - BOOT_T0 + bootTiming.processUptimeAtLoad;
      console.log(`[piboard] serveur pret en ${bootTiming.serverReadyMs} ms / server ready in ${bootTiming.serverReadyMs} ms`);
      console.log(`[piboard] listening on http://${host}:${actual}  (data: ${store.DATA_DIR})`);
      // Verification differee des mises a jour (Linux) : le tableau
      // d'abord, GitHub ensuite. Deferred update check (Linux): the
      // board first, GitHub later.
      updater.startAutoCheck();
      resolve({ server, port: actual, host });
    });
  });
}

/* Demarrage avec repli de port (1.185.0) : voir server/portFallback.js.
   Startup with port fallback. */
const portFallback = require("./portFallback");
let portInfo = { port: null, preferred: null, source: null, fallback: false, attempts: [] };

async function startAuto(options) {
  const opts = options || {};
  const pref = portFallback.preferredPort(process.env, store.read("settings", {}));
  const r = await portFallback.listenWithFallback(
    (port) => start({ port, host: opts.host }),
    pref.port,
    { log: (port, code) => console.warn(`[piboard] port ${port} refuse (${code}), essai suivant / port ${port} refused (${code}), trying next`) }
  );
  portInfo = { port: r.port, preferred: r.preferred, source: pref.source, fallback: r.fallback, attempts: r.attempts, at: new Date().toISOString() };
  if (r.fallback) {
    console.warn(`[piboard] port ${r.preferred} indisponible : PiBoard ecoute sur ${r.port} / port ${r.preferred} unavailable: listening on ${r.port}`);
  }
  // Lu par install/piboard-launch.sh pour rouvrir le kiosque sur le bon port.
  // Read by install/piboard-launch.sh to reopen the kiosk on the right port.
  try { store.write("runtime-port", portInfo); } catch (e) { /* sans importance / harmless */ }
  return r;
}

app.get("/api/server-port", (req, res) => {
  res.json(Object.assign({}, portInfo, { platform: platform.id, desktopApp: platform.isDesktopApp() }));
});

if (require.main === module) {
  startAuto().then(() => {
    /* Icone « PiBoard » du bureau et du menu (Linux avec bureau, 1.180.0) :
       relance complete sans redemarrer. Voir server/desktopLauncher.js.
       Desktop / menu "PiBoard" icon on Linux. */
    try {
      const r = require("./desktopLauncher").ensureLauncher({ platformId: platform.id, desktopApp: platform.isDesktopApp() });
      if (r.done && r.written.length) console.log("[piboard] icone PiBoard creee / PiBoard icon written:", r.written.join(", "));
    } catch (e) {
      console.warn("[piboard] icone PiBoard non creee / PiBoard icon not written:", e.message || e);
    }
  }).catch((e) => {
    console.error(`[piboard] impossible de demarrer le serveur / cannot start server: ${e.message || e}`);
    process.exit(1);
  });
}

/* Partage natif (1.176.0). L'application de bureau (electron/main.js)
   enregistre ici une fonction qui ouvre le menu de partage du systeme
   (macOS : AirDrop, Messages, Mail, Notes...). La route n'accepte que les
   appels de la machine elle-meme : un navigateur d'une autre machine ne
   doit pas pouvoir ouvrir un menu sur l'ecran du Mac.
   Native share: the desktop app registers a function opening the system
   share menu. Loopback callers only. */
let nativeShare = null;
function setNativeShare(fn) { nativeShare = typeof fn === "function" ? fn : null; }
function isLoopback(req) {
  const a = String((req.socket && req.socket.remoteAddress) || "");
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}
app.get("/api/share/native", (req, res) => {
  res.json({ available: !!nativeShare && isLoopback(req) });
});
app.post("/api/share/native", async (req, res) => {
  if (!nativeShare || !isLoopback(req)) return res.status(404).json({ error: "unavailable" });
  const b = req.body || {};
  const url = String(b.url || "");
  if (url && !/^https?:\/\//i.test(url)) return res.status(400).json({ error: "invalid url" });
  try {
    const ok = await nativeShare({
      urls: url ? [url] : [],
      texts: b.text ? [String(b.text).slice(0, 4000)] : [],
      x: Number.isFinite(Number(b.x)) ? Math.round(Number(b.x)) : undefined,
      y: Number.isFinite(Number(b.y)) ? Math.round(Number(b.y)) : undefined
    });
    res.json({ ok: !!ok });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});

module.exports = { app, start, startAuto, getPortInfo: () => portInfo, setNativeShare };
