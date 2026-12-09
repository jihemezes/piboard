/* PiBoard widget: avions en vue / planes overhead
   Avions en vol en temps reel autour d'une ville, via un reseau ADS-B
   communautaire gratuit et sans cle (adsb.lol ou adsb.fi, au choix dans
   les reglages -- memes donnees, format compatible ADSBExchange v2), sur
   le meme fond de carte Leaflet que les widgets trafic et radar.
   Live aircraft around a city, via a free, keyless community ADS-B
   network (adsb.lol or adsb.fi, chosen in settings -- same data, format
   compatible with ADSBExchange v2), on the same Leaflet base map as the
   traffic and radar widgets. */
(function () {
  "use strict";

  /* Echappement HTML : noms de villes, d'exploitants et de modeles
     viennent de bases communautaires externes -- jamais injectes bruts
     dans le DOM. HTML escaping: city, operator and model names come
     from external community databases -- never injected raw into the
     DOM. */
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g, "&quot;"); }

  /* Distance en km entre deux points (formule de haversine).
     Distance in km between two points (haversine formula). */
  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /* Ecart, en km, entre le trajet annonce et la position REELLE de
     l'avion : somme des distances avion->depart et avion->arrivee, moins
     la distance directe depart->arrivee. Vaut ~0 quand l'avion est
     effectivement sur son trajet, et grandit vite des qu'il s'en ecarte
     (test dit "de l'ellipse" -- gere naturellement le cas d'un avion
     situe au-dela de l'une des deux extremites, contrairement a une
     simple distance a la trajectoire).

     Pourquoi ce controle : la base associe un indicatif de vol a UN
     trajet, de facon statique. Or un meme indicatif est reutilise d'un
     jour a l'autre, parfois pour des liaisons differentes, et la base
     peut simplement etre datee ou erronee. Sans verification, un trajet
     manifestement impossible etait presente comme un fait -- signale
     par un cas concret : un "Baden-Baden -> Munich" affiche pour un
     avion survolant Toulouse, soit plus de 1400 km de detour.

     Gap, in km, between the announced route and the aircraft's ACTUAL
     position: sum of the aircraft->origin and aircraft->destination
     distances, minus the direct origin->destination distance. It's ~0
     when the aircraft really is on its route, and grows fast as soon as
     it strays (the so-called "ellipse test" -- naturally handles an
     aircraft sitting beyond either endpoint, unlike a plain
     distance-to-path).

     Why this check: the database maps a flight callsign to ONE route,
     statically. But the same callsign gets reused from day to day,
     sometimes for different legs, and the database can simply be stale
     or wrong. Without verification, a clearly impossible route was
     presented as fact -- reported via a concrete case: a "Baden-Baden
     -> Munich" shown for an aircraft flying over Toulouse, i.e. more
     than 1400 km of detour. */
  function routeDetourKm(planeLat, planeLon, origin, destination) {
    const oLat = Number(origin.latitude), oLon = Number(origin.longitude);
    const dLat = Number(destination.latitude), dLon = Number(destination.longitude);
    if (![oLat, oLon, dLat, dLon].every(Number.isFinite)) return null; // coordonnees absentes : pas de verdict / missing coordinates: no verdict
    const direct = haversineKm(oLat, oLon, dLat, dLon);
    const viaPlane = haversineKm(planeLat, planeLon, oLat, oLon)
      + haversineKm(planeLat, planeLon, dLat, dLon);
    return viaPlane - direct;
  }

  /* Seuil de tolerance, genereux a dessein : un avion devie par la
     meteo, un circuit d'attente ou un deroutement reste legitimement a
     quelques centaines de km de sa route directe. On ne veut signaler
     que l'incoherence FRANCHE, pas jeter le doute sur des trajets
     valides.
     Deliberately generous tolerance threshold: an aircraft diverted by
     weather, a holding pattern or a reroute legitimately stays a few
     hundred km off its direct path. Only BLATANT inconsistency should
     be flagged, without casting doubt on valid routes. */
  /* Cache de session des noms d'aeroport, partage par toutes les tuiles
     Avions : les memes codes reviennent en permanence.
     Session cache of airport names, shared by every Planes tile: the
     same codes come back constantly. */
  const AIRPORT_CACHE = new Map();

  /* Adresses connues du service d'aeroports de hexdb.io, essayees dans
     l'ordre. Deux, et non une, parce que le service a expose plusieurs
     formes au fil du temps : n'en tenter qu'une signifiait que le jour
     ou ce n'etait pas la bonne, AUCUN nom n'etait resolu et tous les
     trajets restaient affiches en codes bruts -- sans aucune erreur
     visible, la fonction retombant proprement sur le code.

     Known addresses of hexdb.io's airport service, tried in order. Two,
     not one, because the service has exposed several shapes over time:
     trying a single one meant that the day it was not the right one, NO
     name was resolved and every route stayed displayed as raw codes --
     with no visible error, the function falling back cleanly on the
     code. */
  const AIRPORT_ENDPOINTS = [
    (icao) => `https://hexdb.io/api/v1/airport/icao/${encodeURIComponent(icao)}`,
    (icao) => `https://hexdb.io/airport?icao=${encodeURIComponent(icao)}`
  ];

  /* Nom exploitable dans une reponse d'aeroport, quel que soit le champ
     employe. L'ORDRE compte, et il avait ete mal choisi : `region_name`
     etait essaye en premier en le prenant pour la ville, alors qu'il
     porte la REGION administrative -- LFBO s'affichait donc
     « Occitanie » au lieu de « Toulouse-Blagnac ». Une region ne designe
     aucun aeroport en particulier : c'est le champ le moins precis de
     tous, il passe donc en dernier, comme repli ultime plutot que comme
     premier choix.

     L'ordre va du plus precis au plus vague : la ville quand elle est
     donnee, sinon le nom de l'aeroport -- qui contient presque toujours
     la ville (« Toulouse-Blagnac », « Malaga-Costa del Sol ») -- et la
     region seulement s'il ne reste rien d'autre.

     A usable name in an airport response, whatever field carries it. The
     ORDER matters, and it had been badly chosen: `region_name` was tried
     first, taken for the city, whereas it carries the administrative
     REGION -- LFBO therefore showed "Occitanie" instead of
     "Toulouse-Blagnac". A region designates no airport in particular: it
     is the least precise field of all, so it goes last, as an ultimate
     fallback rather than a first choice.

     The order runs from most precise to vaguest: the city when given,
     otherwise the airport's name -- which almost always contains the
     city ("Toulouse-Blagnac", "Malaga-Costa del Sol") -- and the region
     only if nothing else is left. */
  function airportName(data) {
    if (!data || typeof data !== "object") return null;
    for (const key of ["municipality", "city", "airport", "name", "region_name"]) {
      const v = data[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return null;
  }

  let airlinesTable = null;
  let airlinesPromise = null;

  /* Un ECHEC de chargement n'est jamais memorise. Le mettre en cache --
     comme le faisait la premiere version -- condamnait la resolution des
     compagnies pour toute la session : une coupure passagere au premier
     clic, et plus aucun nom jusqu'au rechargement de la page. Seul un
     chargement REUSSI est conserve ; un echec laisse la prochaine
     tentative reessayer.

     A LOADING FAILURE is never remembered. Caching it -- as the first
     version did -- condemned airline resolution for the whole session: a
     passing outage on the first click, and no name at all until the page
     was reloaded. Only a SUCCESSFUL load is kept; a failure lets the
     next attempt try again. */
  function loadAirlines(fetchImpl) {
    if (airlinesTable) return Promise.resolve(airlinesTable);
    // `fetch` peut ne pas exister a cet instant (contexte de test, page
     // en cours de destruction) : on ne veut pas d'exception ici, la
     // resolution des compagnies etant un agrement, pas une necessite.
    // `fetch` may not exist at this instant (test context, page being
    // torn down): no exception wanted here, airline resolution being a
    // nicety, not a necessity.
    const fetcher = fetchImpl || (typeof fetch === "function" ? fetch : null);
    if (!fetcher) return Promise.resolve({});
    if (!airlinesPromise) {
      airlinesPromise = fetcher("/widgets/planes/airlines.json")
        .then((r) => {
          if (!r.ok) throw new Error("airlines " + r.status);
          return r.json();
        })
        .then((t) => {
          /* La forme est verifiee, pas seulement le type. N'accepter
             qu'"un objet" laissait passer n'importe quelle reponse JSON
             -- une page d'erreur, la reponse d'une autre requete -- qui
             etait alors memorisee comme table definitive, condamnant la
             resolution des compagnies sans aucun message. Une vraie
             table associe des codes OACI de trois lettres a des noms.
             The shape is checked, not just the type. Accepting merely
             "an object" let any JSON response through -- an error page,
             another request's answer -- which was then remembered as the
             definitive table, condemning airline resolution with no
             message at all. A real table maps three-letter ICAO codes to
             names. */
          const keys = t && typeof t === "object" ? Object.keys(t) : [];
          const looksLikeTable = keys.length > 0
            && keys.every((k) => /^[A-Z]{3}$/.test(k) && typeof t[k] === "string");
          if (!looksLikeTable) throw new Error("airlines: unexpected shape");
          airlinesTable = t;
          return airlinesTable;
        })
        .catch((e) => {
          console.warn("[piboard/planes] airlines", e);
          // La prochaine tentative repartira de zero.
          // The next attempt will start afresh.
          airlinesPromise = null;
          return {};
        });
    }
    return airlinesPromise;
  }

  /* Prefixe OACI d'un indicatif de vol : exactement trois LETTRES suivies
     de chiffres. Une immatriculation (F-GKXA, N123AB) n'a pas cette
     forme et ne doit pas etre lue comme une compagnie -- sans quoi un
     avion prive se verrait attribuer une compagnie au hasard.
     A flight callsign's ICAO prefix: exactly three LETTERS followed by
     digits. A registration (F-GKXA, N123AB) does not have that shape and
     must not be read as an airline -- otherwise a private aircraft would
     be assigned a random one. */
  function airlineFromCallsign(callsign, table) {
    const m = String(callsign || "").trim().toUpperCase().match(/^([A-Z]{3})\d/);
    if (!m || !table) return null;
    return table[m[1]] || null;
  }

  /* Le code n'est affiche QUE s'il apporte quelque chose : quand le nom
     n'a pas pu etre resolu, le code EST deja le nom affiche, et le
     repeter donnerait "LFBO (LFBO)".
     The code is shown ONLY if it adds something: when the name could not
     be resolved, the code IS the displayed name, and repeating it would
     give "LFBO (LFBO)". */
  function routeCode(code, name) {
    if (!code || String(code).toUpperCase() === String(name || "").toUpperCase()) return "";
    return ` <span class="pwp-popup-code">${escapeHtml(String(code).toUpperCase())}</span>`;
  }

  const ROUTE_DETOUR_TOLERANCE_KM = 500;

  const SOURCES = {
    adsblol: (lat, lon, radiusNm) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${radiusNm}`,
    // adsb.fi : l'ancien point d'acces "v2/lat/.../lon/.../dist/..." est
    // officiellement deprecie et renvoie un format DIFFERENT des autres
    // points d'acces v2 (sans le tableau "ac") -- source confirmee du
    // bug "aucun avion affiche, sans erreur" : la reponse etait bien
    // recue (200 OK), mais son format n'etait pas celui attendu.
    // "v3/lat/.../lon/.../dist/..." est l'equivalent actuel, au format
    // standard compatible ADSBExchange v2 (avec "ac").
    // adsb.fi: the old "v2/lat/.../lon/.../dist/..." endpoint is
    // officially deprecated and returns a DIFFERENT format from the
    // other v2 endpoints (no "ac" array) -- confirmed source of the
    // "no aircraft shown, no error" bug: the response WAS received
    // (200 OK), but its shape wasn't the one expected. "v3/lat/.../
    // lon/.../dist/..." is the current equivalent, in the standard
    // ADSBExchange-v2-compatible format (with "ac").
    adsbfi: (lat, lon, radiusNm) => `https://opendata.adsb.fi/api/v3/lat/${lat}/lon/${lon}/dist/${radiusNm}`
  };
  const SOURCE_CREDIT = {
    adsblol: '<a href="https://adsb.lol" target="_blank">adsb.lol</a>',
    adsbfi: '<a href="https://adsb.fi" target="_blank">adsb.fi</a>',
    airplaneslive: '<a href="https://airplanes.live" target="_blank">airplanes.live</a>',
    adsbone: '<a href="https://adsb.one" target="_blank">ADSB One</a>',
    flyitaly: '<a href="https://flyitalyadsb.com" target="_blank">FlyItalyADSB</a>',
    opensky: '<a href="https://opensky-network.org" target="_blank">OpenSky Network</a>'
  };

  /* Reseaux interroges (1.188.0) : une case par reseau, le serveur les
     interroge tous et fusionne les avions (server/aircraft.js). Les
     quatre reseaux sans cle sont coches par defaut ; FlyItalyADSB demande
     une cle gratuite ; OpenSky s'active a la demande (bouton sur la
     carte) ; « Votre recepteur » ajoute un readsb / dump1090 local.
     Networks queried: one checkbox each; the server queries them all and
     merges. */
  const NET_KEYS = { adsblol: "netAdsblol", adsbfi: "netAdsbfi", airplaneslive: "netAirplaneslive", adsbone: "netAdsbone", flyitaly: "netFlyitaly" };
  const NET_LABELS = { adsblol: "adsb.lol", adsbfi: "adsb.fi", airplaneslive: "airplanes.live", adsbone: "ADSB One", flyitaly: "FlyItalyADSB", opensky: "OpenSky", local: "local" };
  function selectedNets(s) {
    const o = s || {};
    return Object.keys(NET_KEYS).filter((id) => {
      const v = o[NET_KEYS[id]];
      return id === "flyitaly" ? v === true : v !== false;
    });
  }
  function openskyOn(s) { return !!(s && s.openskyOn === true); }
  function creditFor(s) {
    const ids = selectedNets(s);
    if (openskyOn(s)) ids.push("opensky");
    return ids.map((id) => SOURCE_CREDIT[id]).join(" &middot; ");
  }
  const EMERGENCY_SQUAWKS = new Set(["7500", "7600", "7700"]);

  // Distance orthodromique en milles nautiques (rayon terrestre moyen),
  // utilisee seulement si la source ne fournit pas deja "dst".
  // Great-circle distance in nautical miles (mean Earth radius), used
  // only when the source doesn't already provide "dst".
  function haversineNm(lat1, lon1, lat2, lon2) {
    const R = 3440.065;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  // Formatage altitude façon aviation : niveau de vol (FLxxx) au-dessus
  // de 10 000 ft, pieds en dessous, "Sol" si l'appareil est au sol.
  // Aviation-style altitude formatting: flight level (FLxxx) above
  // 10,000 ft, feet below that, "Ground" if the aircraft is on the
  // ground.
  function formatAlt(plane, i18n) {
    if (plane.onGround) return i18n.t("planes.ground");
    if (plane.alt === null || Number.isNaN(plane.alt)) return "—";
    if (plane.alt >= 10000) return "FL" + Math.round(plane.alt / 100);
    return Math.round(plane.alt).toLocaleString(i18n.t("clock.date.format")) + " ft";
  }

  function toPlane(ac) {
    // Tolere lat/lon en nombre OU en chaine numerique -- certaines
    // reponses serialisent ces champs differemment selon le point
    // d'acces ou la version de l'API.
    // Tolerates lat/lon as a number OR a numeric string -- some
    // responses serialize these fields differently depending on the
    // endpoint or API version.
    const lat = typeof ac.lat === "number" ? ac.lat : Number(ac.lat);
    const lon = typeof ac.lon === "number" ? ac.lon : Number(ac.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const onGround = ac.alt_baro === "ground";
    const alt = onGround ? null : Number(ac.alt_baro);
    const squawk = ac.squawk ? String(ac.squawk) : null;
    const emergency = (squawk && EMERGENCY_SQUAWKS.has(squawk)) || (ac.emergency && ac.emergency !== "none");
    return {
      hex: ac.hex,
      callsign: (ac.flight || ac.r || ac.hex || "?").trim(),
      // Indicatif de vol brut, distinct de l'affichage ci-dessus : sert a
      // la recherche du trajet (une immatriculation ou un hex ne
      // correspond a aucune route dans la base adsbdb, seul un vrai
      // indicatif de vol le peut).
      // Raw flight callsign, distinct from the display value above: used
      // for the route lookup (a registration or a hex won't match any
      // route in the adsbdb database, only a real flight callsign can).
      flight: ac.flight ? ac.flight.trim() : null,
      lat, lon,
      alt, onGround,
      // hasHeading distingue "cap reellement nul (plein nord)" d'un cap
      // absent de la donnee source -- l'ancien code retombait sur 0 dans
      // les deux cas, ce qui affichait a tort un avion "plein nord" alors
      // que sa direction etait en realite inconnue.
      // hasHeading tells "genuinely zero heading (due north)" apart from
      // a heading missing from the source data -- the old code fell back
      // to 0 in both cases, which wrongly showed an aircraft as "due
      // north" when its direction was actually unknown.
      hasHeading: Number.isFinite(Number(ac.track)),
      track: Number.isFinite(Number(ac.track)) ? Number(ac.track) : 0,
      gs: Number.isFinite(Number(ac.gs)) ? Math.round(Number(ac.gs)) : null,
      dst: Number.isFinite(Number(ac.dst)) ? Number(ac.dst) : null,
      emergency: !!emergency,
      /* 1.185.0 : categorie ADS-B (A7 = giravion / rotorcraft) et drapeau
         militaire de la base adsb.lol / adsb.fi (dbFlags, bit 1).
         ADS-B category (A7 = rotorcraft) and military flag (dbFlags bit 1). */
      category: ac.category ? String(ac.category).toUpperCase() : null,
      military: (Number(ac.dbFlags) & 1) === 1,
      // Reseaux qui ont vu l'appareil (1.188.0) / networks that saw it.
      sources: Array.isArray(ac.sources) ? ac.sources.slice() : []
    };
  }

  /* Filtres d'appareils (1.185.0), communs aux tuiles Avions en vue et
     Carte meteo & avions. Reglages : planeAltMin / planeAltMax (pieds,
     0 = sans limite), hideGround, planeKind (all, military, civil,
     helicopter, nohelicopter). Un appareil sans altitude connue n'est
     ecarte que par un minimum.
     Aircraft filters, shared by both tiles. An aircraft with no known
     altitude is only dropped by a minimum. */
  function filterPlanes(planes, s) {
    const o = s || {};
    const min = Math.max(0, Number(o.planeAltMin) || 0);
    const max = Math.max(0, Number(o.planeAltMax) || 0);
    const kind = o.planeKind || "all";
    return planes.filter((p) => {
      if (o.hideGround === true && p.onGround) return false;
      const alt = p.onGround ? 0 : p.alt;
      if (min > 0 && !(Number.isFinite(alt) && alt >= min)) return false;
      if (max > 0 && Number.isFinite(alt) && alt > max) return false;
      const heli = p.category === "A7";
      if (kind === "military" && !p.military) return false;
      if (kind === "civil" && p.military) return false;
      if (kind === "helicopter" && !heli) return false;
      if (kind === "nohelicopter" && heli) return false;
      return true;
    });
  }

  // Couleur partagee entre l'icone et la trainee d'un avion.
  // Color shared between an aircraft's icon and its trail.
  function planeColor(plane) {
    return plane.emergency ? "#E5384B" : plane.onGround ? "#8A98B2" : plane.military ? "#B06CFF" : "#4C8DFF";
  }

  class PlanesWidget {
    constructor(ctx) {
      this.ctx = ctx;
      this.map = null;
      this.layerGroup = null;
      this.coords = null;
      this.timer = null;
      this.trails = new Map(); // hex -> [[lat,lon], ...], historique recent / recent history
    }

    // Opacite du compas (0-100 dans les reglages -> 0-1 en CSS), avec une
    // borne basse : a 0, le compas deviendrait invisible sans pour autant
    // etre "masque" (la case a cocher dediee sert a ca), ce qui semblerait
    // casse plutot que transparent. Compass opacity (0-100 in settings ->
    // 0-1 in CSS), with a floor: at 0, the compass would become invisible
    // without actually being "hidden" (the dedicated checkbox does that),
    // which would look broken rather than transparent.
    compassOpacityValue() {
      const raw = Number(this.ctx.settings.compassOpacity);
      // Number.isFinite plutot que "|| 70" : 0 est une valeur falsy en
      // JS, donc "0 || 70" retomberait a tort sur 70 des qu'un
      // utilisateur choisit l'opacite minimale. Number.isFinite rather
      // than "|| 70": 0 is a falsy value in JS, so "0 || 70" would
      // wrongly fall back to 70 as soon as a user picks the minimum
      // opacity.
      const pct = Number.isFinite(raw) ? raw : 70;
      return Math.max(0.1, Math.min(1, pct / 100));
    }

    async init() {
      const s = this.ctx.settings;
      this.ctx.el.innerHTML = `
        <div class="pw-planes">
          <div class="pwp-map"></div>
          <div class="pwp-compass pwp-compass-${s.compassPosition || "br"}" style="opacity:${this.compassOpacityValue()}" ${s.showCompass === false ? "hidden" : ""}>
            <svg viewBox="0 0 100 100">
              <circle class="pwpc-ring" cx="50" cy="50" r="46"/>
              ${[...Array(12)].map((_, i) => {
                const a = (i * 30) * Math.PI / 180;
                const major = i % 3 === 0;
                const r1 = major ? 36 : 40;
                return `<line class="pwpc-tick ${major ? "pwpc-tick-major" : ""}" x1="${50 + r1 * Math.sin(a)}" y1="${50 - r1 * Math.cos(a)}" x2="${50 + 44 * Math.sin(a)}" y2="${50 - 44 * Math.cos(a)}"/>`;
              }).join("")}
              <text class="pwpc-label pwpc-n" x="50" y="15" text-anchor="middle">${this.ctx.i18n.t("planes.compass.n")}</text>
              <text class="pwpc-degree pwpc-degree-n" x="50" y="25" text-anchor="middle">0°</text>
              <text class="pwpc-label" x="86" y="53" text-anchor="middle">${this.ctx.i18n.t("planes.compass.e")}</text>
              <text class="pwpc-degree" x="86" y="63" text-anchor="middle">90°</text>
              <text class="pwpc-label" x="50" y="92" text-anchor="middle">${this.ctx.i18n.t("planes.compass.s")}</text>
              <text class="pwpc-degree" x="50" y="80" text-anchor="middle">180°</text>
              <text class="pwpc-label" x="14" y="53" text-anchor="middle">${this.ctx.i18n.t("planes.compass.w")}</text>
              <text class="pwpc-degree" x="14" y="63" text-anchor="middle">270°</text>
            </svg>
          </div>
          <div class="pwp-panel">
            <span class="pwp-count">${this.ctx.i18n.t("common.loading")}</span>
          </div>
          <button type="button" class="pwp-osky" aria-pressed="false">OpenSky</button>
        </div>`;
      this.mapEl = this.ctx.el.querySelector(".pwp-map");
      this.countEl = this.ctx.el.querySelector(".pwp-count");
      // pointerup : la carte consomme la sequence tactile avant un click.
      this.oskyBtn = this.ctx.el.querySelector(".pwp-osky");
      this.oskyBtn.addEventListener("pointerup", (e) => { e.preventDefault(); e.stopPropagation(); this.setOpenSky(!openskyOn(this.ctx.settings)); });
      this.oskyBtn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.setOpenSky(!openskyOn(this.ctx.settings)); } });
      this.refreshOpenSkyButton();

      try {
        this.coords = await this.geocode(this.ctx.settings.city || "Paris");
      } catch (e) {
        console.warn("[piboard/planes]", e);
        this.mapEl.innerHTML = `<div class="pwp-err">${this.ctx.i18n.t("planes.geocodeError")}</div>`;
        return;
      }
      this.buildMap();
      await this.refresh();
      this.arm();
    }

    async geocode(city) {
      const url = "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" + encodeURIComponent(city);
      const data = await fetch(url).then((r) => r.json());
      if (!data.results || !data.results.length) throw new Error("city not found: " + city);
      const r = data.results[0];
      return { lat: r.latitude, lon: r.longitude, name: r.name };
    }

    /* MODE COUCHE (1.185.0) : la tuile Carte meteo & avions pose les avions
       sur la carte du radar plutot que d'ouvrir une deuxieme carte. Le
       widget n'y cree ni carte, ni compas, ni panneau : il ajoute ses
       marqueurs a la carte fournie et ecrit le compte dans `countEl`.
       detach() les retire sans toucher a la carte.
       LAYER MODE: the Weather & aircraft map tile puts the aircraft on the
       radar's map instead of opening a second map. */
    async attach(map, coords, countEl, attribution) {
      this.attached = true;
      // Credit des reseaux dans l'attribution de la carte hote.
      this.attribution = attribution || null;
      this.credit = "";
      this.syncCredit();
      this.map = map;
      this.coords = coords;
      this.countEl = countEl || null;
      this.layerGroup = L.layerGroup().addTo(map);
      await this.refresh();
      this.arm();
    }

    detach() {
      if (this.attribution && this.credit) this.attribution.removeAttribution(this.credit);
      this.credit = "";
      clearInterval(this.timer);
      this.timer = null;
      if (this.layerGroup && this.map) this.map.removeLayer(this.layerGroup);
      this.layerGroup = null;
      this.trails.clear();
      this.map = null;
    }

    // Fonds de carte identiques aux widgets trafic et radar, pour une
    // identite visuelle coherente entre les tuiles cartographiques.
    // Base maps identical to the traffic and radar widgets, for a
    // consistent visual identity between the map tiles.
    basemapUrl() {
      const BASEMAPS = { dark: "dark_all", light: "light_all", voyager: "rastertiles/voyager" };
      let key = this.ctx.settings.basemap || "voyager";
      if (key === "auto") key = window.PiBoard.toneOf(this.ctx.el) === "light" ? "light" : "dark";
      const style = BASEMAPS[key] || BASEMAPS.voyager;
      /* La cle CARTO est passee en parametre `key`. Sans elle, CARTO
         sert depuis peu des tuiles barrees d'un filigrane
         "API KEY REQUIRED" -- la carte fonctionne toujours, mais elle a
         l'air cassee. La cle est gratuite et se demande sur
         carto.com/basemaps/apikey ; elle se saisit UNE FOIS dans les
         reglages generaux, section "Cartes", et sert aux trois tuiles
         cartographiques.
         Elle n'est pas embarquee dans PiBoard : CARTO delivre des cles
         par client, a ne pas partager entre projets sans lien.
         The CARTO key is passed as a `key` parameter. Without it, CARTO
         has recently begun serving tiles stamped with an
         "API KEY REQUIRED" watermark -- the map still works, but it
         looks broken. The key is free, requested at
         carto.com/basemaps/apikey; it is typed ONCE in the global
         settings, "Maps" section, and serves all three map tiles.
         It is not shipped inside PiBoard: CARTO issues per-customer
         keys, not to be shared across unrelated projects. */
      const apiKey = (this.ctx.api && this.ctx.api.cartoKey) ? this.ctx.api.cartoKey() : "";
      const suffix = apiKey ? "?key=" + encodeURIComponent(apiKey) : "";
      return `https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png` + suffix;
    }

    buildMap() {
      const s = this.ctx.settings;
      this.map = L.map(this.mapEl, {
        center: [this.coords.lat, this.coords.lon],
        zoom: Number(s.zoom) || 9,
        zoomControl: false,
        attributionControl: false
      });

      this.credit = creditFor(s);
      this.attribution = L.control.attribution({ position: "bottomright" })
        .addAttribution(`&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank">CARTO</a>`)
        .addAttribution(this.credit)
        .addTo(this.map);

      this.baseLayer = L.tileLayer(this.basemapUrl(), { subdomains: "abcd", maxZoom: 19 }).addTo(this.map);

      /* Fond de carte « auto » : suit le theme de la surface (board, page
         ou volet), y compris quand il change en cours de route.
         "auto" basemap: follows the surface's theme (board, page or
         drawer), including when it changes on the fly. */
      if (!this._onTheme) {
        this._onTheme = () => {
          if (!this.baseLayer) return;
          const url = this.basemapUrl();
          if (url !== this.baseLayer._url) this.baseLayer.setUrl(url);
        };
        window.addEventListener("piboard:theme", this._onTheme);
      }
      L.control.zoom({ position: "topright" }).addTo(this.map);
      this.layerGroup = L.layerGroup().addTo(this.map);

      // Marqueur du point central (ville), repere visuel pour situer les
      // avions. Center point marker (city), a visual reference to place
      // the aircraft.
      L.circleMarker([this.coords.lat, this.coords.lon], {
        radius: 4, color: "#fff", weight: 2, fillColor: "#4C8DFF", fillOpacity: 1
      }).addTo(this.map);

      requestAnimationFrame(() => { if (this.map) this.map.invalidateSize(); });
      if (this.observer) this.observer.disconnect();
      this.observer = new ResizeObserver(() => { if (this.map) this.map.invalidateSize(); });
      this.observer.observe(this.ctx.el);
    }

    /* Le serveur interroge les reseaux coches, les fusionne et sert de
       proxy (aucun de ces reseaux n'envoie les en-tetes CORS) : voir
       server/aircraft.js. Il renvoie aussi l'etat de chaque reseau.
       The server queries the ticked networks, merges them and proxies
       (none sends CORS headers); it also returns each network's state. */
    async fetchPlanes() {
      const s = this.ctx.settings;
      const radius = Math.max(5, Math.min(250, Number(s.radius) || 25));
      const p = new URLSearchParams({
        lat: String(this.coords.lat), lon: String(this.coords.lon), nm: String(radius),
        nets: selectedNets(s).join(","), tile: String(this.ctx.instanceId || "")
      });
      if (openskyOn(s)) {
        p.set("opensky", "1");
        if (s.openskyId) p.set("openskyId", String(s.openskyId));
      }
      if (s.netEconomy === true) p.set("economy", "1");
      if (s.localReceiver) p.set("local", String(s.localReceiver));
      const data = await fetch("/api/aircraft?" + p.toString(), { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error("aircraft " + r.status);
        return r.json();
      });
      // Format inattendu : erreur visible plutot que « 0 avion » silencieux.
      // Unexpected shape: a visible error rather than a silent "0 aircraft".
      if (!data || !Array.isArray(data.ac)) throw new Error("unexpected response shape (no 'ac' array)");
      this.netStatus = data.nets || {};
      return data.ac;
    }

    arm() {
      clearInterval(this.timer);
      const seconds = Math.max(15, Number(this.ctx.settings.refresh) || 20);
      this.timer = setInterval(() => this.refresh(), seconds * 1000);
    }

    async refresh() {
      try {
        const raw = await this.fetchPlanes();
        let planes = raw.map(toPlane).filter(Boolean);
        planes.forEach((p) => {
          if (p.dst === null) p.dst = haversineNm(this.coords.lat, this.coords.lon, p.lat, p.lon);
        });
        planes = filterPlanes(planes, this.ctx.settings);
        planes.sort((a, b) => a.dst - b.dst);
        const max = Math.max(5, Math.min(200, Number(this.ctx.settings.maxPlanes) || 30));
        const shown = planes.slice(0, max);
        this.updateTrails(shown);
        this.updateMarkers(shown);
        this.updateCount(shown.length, planes.length);
      } catch (e) {
        console.warn("[piboard/planes]", e);
        if (this.countEl) this.countEl.textContent = this.ctx.i18n.t("planes.error");
      }
    }

    updateCount(shown, total) {
      if (!this.countEl) return;
      const label = this.ctx.i18n.t("planes.count").replace("{n}", total);
      const text = total > shown
        ? `${label} (${this.ctx.i18n.t("planes.showingClosest").replace("{n}", shown)})`
        : label;
      this.countEl.innerHTML = escapeHtml(text) + this.netsHtml();
    }

    /* Sante des reseaux (1.188.0) : une pastille par reseau interroge,
       verte (repond), orange (limite ou reponse en cache), rouge (en
       panne, cle refusee) ; le detail (nombre d'avions vus) au survol.
       Network health: one dot per queried network. */
    netsHtml() {
      if (this.ctx.settings.showNetStatus === false) return "";
      const st = this.netStatus || {};
      const ids = Object.keys(st);
      if (!ids.length) return "";
      const t = (k) => this.ctx.i18n.t(k);
      const dots = ids.map((id) => {
        const n = st[id];
        const state = n.ok ? "ok" : n.code === "limited" ? "warn" : "ko";
        const tip = `${NET_LABELS[id] || id} : ${t("planes.net." + (n.ok ? "ok" : n.code)).replace("{n}", n.count)}`;
        return `<i class="pwp-net pwp-net-${state}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}"></i>`;
      }).join("");
      return ` <span class="pwp-nets">${dots}</span>`;
    }

    /* Bouton OpenSky : interroge OpenSky a la demande (credits limites),
       etat memorise dans le reglage openskyOn.
       OpenSky button: queries OpenSky on demand, state saved. */
    setOpenSky(on) {
      const patch = { openskyOn: !!on };
      this.ctx.settings = Object.assign({}, this.ctx.settings, patch);
      if (typeof this.ctx.updateSettings === "function") this.ctx.updateSettings(patch);
      this.syncCredit();
      this.refreshOpenSkyButton();
      if (this.map) this.refresh();
    }

    refreshOpenSkyButton() {
      const b = this.oskyBtn;
      if (!b) return;
      const on = openskyOn(this.ctx.settings);
      b.classList.toggle("pwp-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = this.ctx.i18n.t(on ? "planes.opensky.off" : "planes.opensky.on");
    }

    syncCredit() {
      const att = this.attribution;
      if (!att) return;
      const next = creditFor(this.ctx.settings);
      if (next === this.credit) return;
      if (this.credit) att.removeAttribution(this.credit);
      this.credit = next;
      if (next) att.addAttribution(next);
    }

    // Historique de position (en option, reglage "showTrails") : chaque
    // rafraichissement ajoute la position courante de chaque avion
    // affiche a son historique, plafonne pour ne pas accumuler
    // indefiniment. Les avions qui sortent du rayon/plafond affiche
    // perdent leur historique (pas de "fantome" pour un avion qu'on ne
    // suit plus). Position history (optional, "showTrails" setting):
    // every refresh appends each shown aircraft's current position to
    // its history, capped so it doesn't accumulate forever. Aircraft
    // that fall out of the radius/display cap lose their history (no
    // "ghost" trail for a plane we're no longer tracking).
    updateTrails(planes) {
      const seen = new Set();
      for (const p of planes) {
        seen.add(p.hex);
        const path = this.trails.get(p.hex) || [];
        path.push([p.lat, p.lon]);
        if (path.length > 15) path.shift();
        this.trails.set(p.hex, path);
      }
      for (const hex of [...this.trails.keys()]) {
        if (!seen.has(hex)) this.trails.delete(hex);
      }
    }

    // Icone rotative (silhouette d'avion, orientee selon le cap) + une
    // etiquette non tournee (indicatif + altitude), reconstruite a
    // chaque rafraichissement -- plus simple et tout aussi lisible qu'un
    // suivi de marqueur individuel, vu le rythme de rafraichissement
    // (secondes, pas millisecondes).
    // Rotating icon (plane silhouette, oriented by heading) + a
    // non-rotated label (callsign + altitude), rebuilt on every refresh
    // -- simpler and just as legible as tracking individual markers,
    // given the refresh cadence (seconds, not milliseconds).
    buildIcon(plane) {
      const color = planeColor(plane);
      const label = this.ctx.settings.showLabels !== false
        ? `<div class="pwp-label">${plane.callsign}<br>${formatAlt(plane, this.ctx.i18n)}</div>`
        : "";
      // Cap inconnu : icone non orientee (ronde) plutot que la silhouette
      // tournee, qui laissait croire a tort a un cap plein nord par
      // defaut. Unknown heading: a non-directional (round) icon rather
      // than the rotated silhouette, which wrongly implied a due-north
      // heading by default.
      const glyph = plane.hasHeading
        ? `<svg viewBox="0 0 24 24" fill="${color}">
             <path d="M12 2 L14 9 L22 13 L14 14.5 L14 19 L17.5 21 L17.5 22.5 L12 21 L6.5 22.5 L6.5 21 L10 19 L10 14.5 L2 13 L10 9 Z"/>
           </svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2">
             <circle cx="12" cy="12" r="6"/>
           </svg>`;
      const html = `
        <div class="pwp-marker">
          <div class="pwp-glyph" style="transform:rotate(${plane.hasHeading ? plane.track : 0}deg)">
            ${glyph}
          </div>
          ${label}
        </div>`;
      return L.divIcon({ html, className: "pwp-icon", iconSize: [90, 44], iconAnchor: [13, 13] });
    }

    updateMarkers(planes) {
      if (!this.layerGroup) return;
      this.layerGroup.clearLayers();
      const showTrails = this.ctx.settings.showTrails === true;
      for (const p of planes) {
        if (showTrails) {
          const path = this.trails.get(p.hex);
          if (path && path.length > 1) {
            // Fine ligne pointillee : discrete, ne doit pas dominer la
            // carte quand beaucoup d'avions sont affiches.
            // Thin dashed line: discreet, shouldn't dominate the map
            // when many aircraft are shown.
            L.polyline(path, {
              color: planeColor(p), weight: 1.5, opacity: 0.55, dashArray: "1,6", lineCap: "round"
            }).addTo(this.layerGroup);
          }
        }
        const marker = L.marker([p.lat, p.lon], { icon: this.buildIcon(p) });
        // Le clic sur un marqueur Leaflet (pas un bouton HTML pose
        // par-dessus la carte) est deja gere correctement au toucher par
        // Leaflet lui-meme -- pas besoin du correctif pointerup utilise
        // ailleurs dans ce widget pour les boutons de survol.
        // Clicking a Leaflet marker (not an HTML button laid over the
        // map) is already handled correctly on touch by Leaflet itself
        // -- no need for the pointerup fix used elsewhere in this
        // widget for the overlay buttons.
        marker.on("click", () => this.showRoute(p, marker));
        marker.addTo(this.layerGroup);
      }
    }

    /* Recherche le trajet (ville de depart/arrivee) d'un avion au clic,
       via adsbdb.com -- une base communautaire gratuite et sans cle qui
       associe indicatifs de vol et trajets. L'ADS-B lui-meme ne transmet
       jamais cette information (uniquement position/altitude/vitesse) :
       elle doit venir d'une source tierce qui croise l'indicatif avec
       une base de vols. Ne fonctionne donc que pour les vols commerciaux
       / regualiers dotes d'un indicatif reconnu -- l'aviation generale,
       prive ou une partie du militaire n'aura pas de resultat.
       Looks up an aircraft's route (departure/arrival city) on click, via
       adsbdb.com -- a free, keyless community database matching flight
       callsigns to routes. ADS-B itself never transmits this information
       (only position/altitude/speed): it has to come from a third-party
       source that cross-references the callsign against a flight
       database. Only works for commercial/scheduled flights with a
       recognized callsign -- general aviation, private, or some military
       flights will have no result. */
    async showRoute(plane, marker) {
      const i18n = this.ctx.i18n;
      const popup = L.popup({ closeButton: true, maxWidth: 260, className: "pwp-popup-wrap" })
        .setLatLng(marker.getLatLng())
        .setContent(this.routePopupHtml(plane, `<span class="pwp-popup-muted">${i18n.t("common.loading")}</span>`))
        .openOn(this.map);

      // Les deux recherches sont lancees EN PARALLELE et sont
      // independantes : le trajet a besoin d'un indicatif de vol (absent
      // de nombreux appareils), tandis que les infos avion se basent sur
      // le code hex, present sur TOUS les appareils. D'ou beaucoup plus
      // d'avions avec au moins une information utile qu'auparavant, ou
      // l'absence de trajet laissait la fiche entierement vide.
      // The two lookups run IN PARALLEL and are independent: the route
      // needs a flight callsign (missing from many aircraft), while the
      // aircraft info relies on the hex code, present on ALL of them.
      // Hence far more aircraft with at least some useful information
      // than before, where a missing route left the card entirely empty.
      const [routeInfo, acInfo] = await Promise.all([
        this.lookupRoute(plane),
        this.lookupAircraft(plane)
      ]);

      const acHtml = acInfo ? `<div class="pwp-popup-ac">${escapeHtml(acInfo)}</div>` : "";

      if (!routeInfo) {
        const msg = plane.flight ? i18n.t("planes.noRoute") : i18n.t("planes.noCallsign");
        popup.setContent(this.routePopupHtml(plane,
          `${acHtml}<span class="pwp-popup-muted">${msg}</span>${this.headingLine(plane)}`));
        return;
      }
      if (routeInfo.error) {
        popup.setContent(this.routePopupHtml(plane,
          `${acHtml}<span class="pwp-popup-muted">${i18n.t("planes.routeError")}</span>${this.headingLine(plane)}`));
        return;
      }

      // Controle de vraisemblance : si la position reelle de l'avion est
      // franchement incompatible avec le trajet annonce, on le DIT au
      // lieu de presenter la donnee comme un fait (voir routeDetourKm).
      // Plausibility check: if the aircraft's actual position is
      // blatantly incompatible with the announced route, SAY so instead
      // of presenting the data as fact (see routeDetourKm).
      const detour = routeDetourKm(plane.lat, plane.lon, routeInfo.origin, routeInfo.destination);
      const doubtful = detour != null && detour > ROUTE_DETOUR_TOLERANCE_KM;
      const warning = doubtful
        ? `<div class="pwp-popup-doubt" title="${escapeAttr(i18n.t("planes.routeDoubtfulHint").replace("{km}", Math.round(detour)))}">⚠ ${i18n.t("planes.routeDoubtful")}</div>`
        : "";

      const airline = routeInfo.airline ? `<div class="pwp-popup-airline">${escapeHtml(routeInfo.airline)}</div>` : "";
      popup.setContent(this.routePopupHtml(plane, `
        ${acHtml}
        ${airline}
        <div class="pwp-popup-route ${doubtful ? "pwp-popup-route-doubt" : ""}">
          <span>${escapeHtml(routeInfo.originName)}${routeCode(routeInfo.originCode, routeInfo.originName)}</span>
          <span class="pwp-popup-arrow">→</span>
          <span>${escapeHtml(routeInfo.destName)}${routeCode(routeInfo.destCode, routeInfo.destName)}</span>
        </div>
        ${warning}
        ${this.headingLine(plane)}`));
    }

    /* Trajet du vol, via adsbdb puis, en repli, hexdb.io -- deux bases
       communautaires gratuites et sans cle, dont les couvertures ne se
       recouvrent pas entierement : interroger la seconde quand la
       premiere ne connait pas l'indicatif augmente sensiblement le
       nombre de vols documentes (signale : trop d'avions sans aucune
       information).
       Flight route, via adsbdb then, as a fallback, hexdb.io -- two
       free, keyless community databases whose coverage doesn't fully
       overlap: querying the second when the first doesn't know the
       callsign noticeably increases the number of documented flights
       (reported: too many aircraft with no information at all). */
    /* Nom convivial d'un aeroport a partir de son code OACI.

       Le repli hexdb.io ne renvoie que des codes bruts ("LEMG-LOWW") :
       lisible pour qui connait par coeur les codes OACI, opaque pour tous
       les autres. On les resout donc en ville (ou, a defaut, en nom
       d'aeroport), le code restant affiche a cote -- il est court,
       precis, et c'est lui qu'on retrouve sur un billet.

       Les resultats sont mis en cache POUR LA SESSION : au-dessus d'une
       ville, les memes aeroports reviennent en permanence d'un avion a
       l'autre, et sans cache chaque clic relancerait deux requetes deja
       faites. Les echecs sont caches aussi (sous forme de `null`), sans
       quoi un code introuvable serait redemande a chaque clic.

       Friendly airport name from its ICAO code.

       The hexdb.io fallback only returns raw codes ("LEMG-LOWW"):
       readable for whoever knows ICAO codes by heart, opaque to everyone
       else. So we resolve them into a city (or, failing that, an airport
       name), the code staying displayed alongside -- it is short,
       precise, and it is what appears on a ticket.

       Results are cached FOR THE SESSION: above a city, the same
       airports come back constantly from one aircraft to the next, and
       without a cache every click would fire two already-made requests.
       Failures are cached too (as `null`), without which an unresolvable
       code would be re-requested on every click. */
    async lookupAirport(code) {
      const icao = String(code || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{3,4}$/.test(icao)) return null;
      if (AIRPORT_CACHE.has(icao)) return AIRPORT_CACHE.get(icao);
      let name = null;
      for (const build of AIRPORT_ENDPOINTS) {
        try {
          const res = await fetch(this.ctx.api.proxyUrl(build(icao)));
          if (!res.ok) continue;
          name = airportName(await res.json());
          if (name) break;
        } catch (e) {
          console.warn("[piboard/planes] airport", e);
        }
      }
      AIRPORT_CACHE.set(icao, name);
      return name;
    }

    async lookupRoute(plane) {
      if (!plane.flight) return null;
      // Chargee une fois pour toutes, en parallele du reste : elle sert
      // aux deux sources. Loaded once and for all, alongside the rest:
      // it serves both sources.
      loadAirlines();
      try {
        const url = `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(plane.flight)}`;
        const res = await fetch(this.ctx.api.proxyUrl(url));
        if (res.ok) {
          const data = await res.json();
          const r = data && data.response && data.response.flightroute;
          if (r && r.origin && r.destination) {
            return {
              origin: r.origin,
              destination: r.destination,
              originName: r.origin.municipality || r.origin.name || "?",
              destName: r.destination.municipality || r.destination.name || "?",
              // Codes affiches a cote du nom : courts, precis, et c'est
              // ce qu'on lit sur un billet.
              // Codes displayed next to the name: short, precise, and
              // what one reads on a ticket.
              originCode: r.origin.icao_code || r.origin.iata_code || null,
              destCode: r.destination.icao_code || r.destination.iata_code || null,
              // Si la base ne nomme pas la compagnie, la table locale
              // prend le relais plutot que de laisser la ligne vide.
              // If the database does not name the airline, the local
              // table takes over rather than leaving the line empty.
              airline: (r.airline && r.airline.name)
                || airlineFromCallsign(plane.flight, airlinesTable)
                || null
            };
          }
        }
        // Tout autre reponse -- 404 (indicatif inconnu de cette base),
        // 502 du proxy quand la source est injoignable, panne cote
        // serveur -- n'est PAS une raison de s'arreter : le repli est
        // justement la pour ca.
        // Any other response -- 404 (callsign unknown to this database),
        // 502 from the proxy when the source is unreachable, a
        // server-side outage -- is NOT a reason to stop: the fallback is
        // there precisely for that.
      } catch (e) {
        console.warn("[piboard/planes] adsbdb", e);
      }

      /* ---------- Repli / fallback ----------
         Il n'etait ATTEINT que si la source principale avait repondu
         proprement sans connaitre l'indicatif. Le moindre echec reel --
         source injoignable, 502 renvoye par le proxy, coupure reseau --
         faisait sortir la fonction sur `{ error: true }` avant d'arriver
         ici. Autrement dit : le jour ou la source principale tombe, le
         repli ne servait a rien et TOUS les avions affichaient
         « Recherche du trajet indisponible » -- exactement le symptome
         signale, alors qu'hexdb.io repondait normalement.
         Le repli est desormais tente dans tous les cas.

         It was only REACHED if the primary source had answered cleanly
         without knowing the callsign. Any genuine failure -- unreachable
         source, 502 returned by the proxy, network outage -- made the
         function return `{ error: true }` before getting here. In other
         words: the day the primary source goes down, the fallback was
         useless and EVERY aircraft showed "Route lookup unavailable" --
         exactly the reported symptom, while hexdb.io was answering
         normally.
         The fallback is now tried in every case. */

      // hexdb.io : format bien plus simple ("LFBO-LEBL"), sans
      // coordonnees -- le controle de vraisemblance ne pourra donc pas
      // s'appliquer a ces resultats, ce qui est signale honnetement
      // plutot que de laisser croire a une verification qui n'a pas eu
      // lieu. hexdb.io fallback: a much simpler format ("LFBO-LEBL"),
      // without coordinates -- the plausibility check therefore can't
      // apply to these results, which is stated honestly rather than
      // implying a verification that never happened.
      try {
        const url = `https://hexdb.io/callsign-route?callsign=${encodeURIComponent(plane.flight)}`;
        const res = await fetch(this.ctx.api.proxyUrl(url));
        // Une reponse en erreur ici n'est pas « indicatif inconnu » mais
        // « source injoignable » : les deux sources ont alors echoue.
        // An error response here is not "callsign unknown" but "source
        // unreachable": both sources have then failed.
        if (!res.ok) throw new Error("hexdb " + res.status);
        const text = (await res.text()).trim();
        const m = text.match(/^([A-Z0-9]{3,4})-([A-Z0-9]{3,4})$/i);
        if (!m) return null;
        const fromCode = m[1].toUpperCase();
        const toCode = m[2].toUpperCase();
        // Les deux resolutions en parallele : elles sont independantes,
        // et les enchainer doublerait l'attente avant l'affichage.
        // Both resolutions in parallel: they are independent, and
        // chaining them would double the wait before display.
        const [fromName, toName, table] = await Promise.all([
          this.lookupAirport(fromCode),
          this.lookupAirport(toCode),
          loadAirlines()
        ]);
        return {
          origin: {}, destination: {}, // pas de coordonnees / no coordinates
          // Faute de nom resolu, le code reste affiche : mieux vaut un
          // code qu'un point d'interrogation.
          // Failing a resolved name, the code stays displayed: a code
          // beats a question mark.
          originName: fromName || fromCode,
          destName: toName || toCode,
          originCode: fromCode,
          destCode: toCode,
          airline: airlineFromCallsign(plane.flight, table)
        };
      } catch (e) {
        console.warn("[piboard/planes] hexdb route", e);
        /* Les DEUX sources ont echoue : c'est la seule situation qui
           merite « recherche indisponible ». Un indicatif simplement
           inconnu des deux bases renvoie `null`, ce qui affiche
           « trajet inconnu » -- deux messages distincts pour deux causes
           distinctes, l'un se resout en attendant, l'autre jamais.
           BOTH sources failed: the only situation deserving "lookup
           unavailable". A callsign merely unknown to both databases
           returns `null`, which shows "route unknown" -- two distinct
           messages for two distinct causes, one resolves by waiting, the
           other never will. */
        return { error: true };
      }
    }

    /* Informations sur l'appareil lui-meme (modele, exploitant), via le
       code hex -- present sur TOUS les avions, contrairement a
       l'indicatif de vol. C'est ce qui permet d'afficher quelque chose
       d'utile meme pour les nombreux appareils sans trajet connu
       (aviation generale, prive, vols non reguliers).
       Information about the aircraft itself (model, operator), via the
       hex code -- present on ALL aircraft, unlike the flight callsign.
       This is what makes it possible to show something useful even for
       the many aircraft with no known route (general aviation, private,
       non-scheduled flights). */
    async lookupAircraft(plane) {
      if (!plane.hex) return null;
      try {
        const url = `https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(plane.hex)}`;
        const res = await fetch(this.ctx.api.proxyUrl(url));
        if (!res.ok) return null;
        const data = await res.json();
        const ac = data && data.response && data.response.aircraft;
        if (!ac) return null;
        const bits = [ac.type, ac.registered_owner].filter((x) => x && String(x).trim());
        return bits.length ? bits.join(" · ") : null;
      } catch (e) {
        console.warn("[piboard/planes] adsbdb aircraft", e);
        return null;
      }
    }

    /* Rappelle le cap brut renvoye par la source ADS-B, en petit sous le
       trajet -- verification directe et independante de l'icone tournee
       sur la carte, plutot que d'avoir a se fier uniquement au rendu
       visuel pour juger si une orientation semble correcte.
       Recalls the raw heading reported by the ADS-B source, small below
       the route -- a direct, independent check against the rotated map
       icon, rather than having to rely solely on the visual render to
       judge whether an orientation looks right. */
    headingLine(plane) {
      if (!plane.hasHeading) return "";
      return `<div class="pwp-popup-heading">${this.ctx.i18n.t("planes.heading")} ${Math.round(plane.track)}°</div>`;
    }

    routePopupHtml(plane, bodyHtml) {
      const seen = plane.sources && plane.sources.length
        ? `<div class="pwp-popup-src">${escapeHtml(this.ctx.i18n.t("planes.seenBy").replace("{list}", plane.sources.map((id) => NET_LABELS[id] || id).join(", ")))}</div>`
        : "";
      return `<div class="pwp-popup"><b>${plane.callsign}</b>${bodyHtml ? `<div class="pwp-popup-body">${bodyHtml}</div>` : ""}${seen}</div>`;
    }

    onSettingsChanged(settings) {
      const old = this.ctx.settings;
      const needsRebuild = ["city", "basemap"].some((k) => settings[k] !== old[k]);
      this.ctx.settings = settings;
      this.syncCredit();
      this.refreshOpenSkyButton();
      if (this.attached) {
        // La carte appartient a la tuile hote / the host tile owns the map.
        if (this.map) { this.refresh(); this.arm(); }
        return;
      }
      if (needsRebuild || !this.map) {
        if (this.map) { this.map.remove(); this.map = null; }
        clearInterval(this.timer);
        this.init();
        return;
      }
      this.map.setZoom(Number(settings.zoom) || 9);
      const compassEl = this.ctx.el.querySelector(".pwp-compass");
      if (compassEl) {
        compassEl.hidden = settings.showCompass === false;
        compassEl.className = "pwp-compass pwp-compass-" + (settings.compassPosition || "br");
        compassEl.style.opacity = this.compassOpacityValue();
      }
      this.lastRefreshForced = true;
      this.refresh();
      this.arm();
    }

    onLangChanged() { this.refresh(); }

    destroy() {
      if (this.attached) { this.detach(); return; }
      if (this._onTheme) { window.removeEventListener("piboard:theme", this._onTheme); this._onTheme = null; }
      clearInterval(this.timer);
      if (this.observer) this.observer.disconnect();
      if (this.map) this.map.remove();
    }
  }

  PlanesWidget._filterPlanes = filterPlanes;
  PlanesWidget._sourceCredit = SOURCE_CREDIT;
  PlanesWidget._selectedNets = selectedNets;
  PlanesWidget._creditFor = creditFor;
  PlanesWidget._toPlane = toPlane;
  PlanesWidget._planeColor = planeColor;

  // Expose pour les tests / exposed for tests
  PlanesWidget._routeCode = routeCode;
  PlanesWidget._airlineFromCallsign = airlineFromCallsign;
  PlanesWidget._airportName = airportName;
  // Reservé aux tests : permet de repartir d'un etat neutre.
  // Test-only: allows starting from a neutral state.
  PlanesWidget._resetAirlines = function () { airlinesTable = null; airlinesPromise = null; };
  PlanesWidget._airportEndpoints = AIRPORT_ENDPOINTS;
  PlanesWidget._loadAirlines = loadAirlines;
  PlanesWidget._airportCache = AIRPORT_CACHE;
  /* La recherche de trajet s'appuie sur d'autres methodes de la classe
     (resolution des noms d'aeroport) : le contexte de test doit donc
     heriter du prototype, et pas etre un objet nu.
     The route lookup relies on other methods of the class (airport name
     resolution): the test context must therefore inherit from the
     prototype, not be a bare object. */
  PlanesWidget._lookupRoute = function (ctx, plane) {
    const probe = Object.create(PlanesWidget.prototype);
    probe.ctx = ctx;
    return probe.lookupRoute(plane);
  };

  window.PiBoard.registerWidget("planes", PlanesWidget);
})();
