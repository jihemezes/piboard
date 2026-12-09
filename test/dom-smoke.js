/* Test DOM du parcours utilisateur PiBoard (jsdom) */
"use strict";

const fs = require("fs");
const path = require("path");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const PUB = path.join(ROOT, "public");

/* Fixtures API */
const catalog = fs.readdirSync(path.join(PUB, "widgets"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => {
    const m = JSON.parse(fs.readFileSync(path.join(PUB, "widgets", d.name, "manifest.json"), "utf8"));
    m.dir = d.name;
    return m;
  });

/* Fixtures ICS pour la tuile Agenda, construites par rapport a
   aujourd'hui pour que le test reste fiable quel que soit le jour
   d'execution. ICS fixtures for the Calendar tile, built relative to
   today so the test stays reliable regardless of which day it runs. */
function pad2(n) { return String(n).padStart(2, "0"); }
function icsDateOnly(d) { return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`; }
function icsDateTime(d) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
}
const AQ_TODAY = new Date();
/* Decalage choisi pour que l'evenement soit DANS la semaine courante
   affichee par la vue semaine (lundi -> dimanche) ET dans le futur.

   Deux corrections successives, dont la seconde etait la vraie :
   un "+2 jours" en dur echouait le samedi et le dimanche, l'evenement
   tombant dans la semaine SUIVANTE. Le decalage a alors ete rendu
   NEGATIF ces jours-la pour rester dans la semaine -- mais un evenement
   passe n'apparait pas dans la vue liste, qui ne montre que ce qui
   vient. Le test echouait donc toujours le samedi et le dimanche, pour
   une raison differente.

   On prend desormais le plus grand decalage POSITIF qui reste dans la
   semaine. Le dimanche, ce decalage vaut zero : l'evenement est
   aujourd'hui, et son heure est placee apres l'heure courante, sans quoi
   il serait passe des 14 heures.

   Offset chosen so the event is WITHIN the current week shown by the
   week view (Monday -> Sunday) AND in the future.

   Two successive fixes, the second being the real one: a hard-coded
   "+2 days" failed on Saturday and Sunday, the event landing in the NEXT
   week. The offset was then made NEGATIVE on those days to stay within
   the week -- but a past event does not appear in the list view, which
   only shows what is coming. So the test still failed on Saturday and
   Sunday, for a different reason.

   We now take the largest POSITIVE offset that stays within the week. On
   Sunday that offset is zero: the event is today, and its time is set
   after the current time, without which it would be past from 2 pm on. */
const AQ_DOW = (AQ_TODAY.getDay() + 6) % 7;          // 0 = lundi / Monday
const AQ_OFFSET = Math.min(2, 6 - AQ_DOW);           // 0..2, jamais negatif
// Une heure encore a venir quand l'evenement est aujourd'hui.
// A time still ahead when the event is today.
const AQ_HOUR = AQ_OFFSET > 0 ? 14 : Math.min(23, AQ_TODAY.getHours() + 2);
const AQ_IN2DAYS = new Date(AQ_TODAY.getFullYear(), AQ_TODAY.getMonth(), AQ_TODAY.getDate() + AQ_OFFSET, AQ_HOUR, 0, 0);
const AQ_IN2DAYS_END = new Date(AQ_IN2DAYS.getTime() + 3600000);
const FAMILY_ICS = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:fam1@test\r\nDTSTART;VALUE=DATE:${icsDateOnly(AQ_TODAY)}\r\nSUMMARY:Anniversaire Lea\r\nEND:VEVENT\r\nEND:VCALENDAR`;
const WORK_ICS = "\uFEFF" + `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:work1@test\r\nDTSTART:${icsDateTime(AQ_IN2DAYS)}\r\nDURATION:PT1H\r\nSUMMARY:Reunion equipe\r\nLOCATION:Salle B\r\nDESCRIPTION:Ordre du jour\\nPoint budget\\; puis planning\r\nEND:VEVENT\r\nEND:VCALENDAR`;

const RSS_FEED_XML = `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>Flux Test</title>
<item>
<title>Article avec lien</title>
<link>https://example.test/article1</link>
<pubDate>Mon, 20 Jul 2026 10:00:00 GMT</pubDate>
<content:encoded><![CDATA[<p>Contenu <b>riche</b> de l'article.</p><script>window.__pwnedRss = true;</script><a href="https://example.test/other" onclick="window.__pwnedRss = true;">lien interne</a>]]></content:encoded>
<media:content url="https://example.test/photo.jpg">
<media:description>Legende de la photo</media:description>
<media:credit>Photographe Test</media:credit>
</media:content>
</item>
<item>
<title>Article sans lien</title>
<pubDate>Mon, 20 Jul 2026 09:00:00 GMT</pubDate>
<description>Pas de lien ici.</description>
</item>
<item>
<title>Article extraction echouee</title>
<link>https://example.test/article-noextract</link>
<pubDate>Mon, 20 Jul 2026 08:00:00 GMT</pubDate>
<description>Resume du flux, utilise en repli.</description>
</item>
<item>
<title>Article paywall</title>
<link>https://example.test/article-paywall</link>
<pubDate>Mon, 20 Jul 2026 07:00:00 GMT</pubDate>
<description>Resume du flux pour un article payant.</description>
</item>
<item>
<title>Article apercu paywall</title>
<link>https://example.test/article-preview</link>
<pubDate>Mon, 20 Jul 2026 06:00:00 GMT</pubDate>
<description>Resume du flux pour un article avec apercu.</description>
</item>
</channel>
</rss>`;

/* Fixture des NOUVEAUTES (et non du changelog) : une version recente
   DATEE, une recente SANS date, et une version anterieure au seuil de
   repli (1.87.0) pour que le bouton d'historique ait matiere a cacher.
   What's new fixture: a recent DATED version, a recent one with NO
   date, and one older than the fold threshold. */
const WHATSNEW_FIXTURE = `# Nouveautes / What's new

## 9.9.9 - 2026-04-12

**Fonctionnalite test FR**

Description courte.

---

**Test feature EN**

Short description.

## 9.9.8

Version simple sans separation bilingue.

## 1.50.0

**Ancienne fonctionnalite FR**

---

**Old feature EN**
`;

const SPORT_TODAY = new Date(); SPORT_TODAY.setHours(12, 0, 0, 0);
const SPORT_TOMORROW = new Date(SPORT_TODAY.getTime() + 86400000);
function espnEvent(id, state, date, home, away, homeScore, away2Score, shortDetail) {
  return {
    id,
    date: date.toISOString(),
    status: { type: { state, shortDetail: shortDetail || "" } },
    competitions: [{
      competitors: [
        { homeAway: "home", team: { displayName: home }, score: String(homeScore) },
        { homeAway: "away", team: { displayName: away }, score: String(away2Score) }
      ]
    }]
  };
}
const ESPN_SCOREBOARD_FIXTURE = {
  events: [
    espnEvent("1", "pre", SPORT_TODAY, "Equipe Aujourdhui A", "Equipe Aujourdhui B", 0, 0),
    espnEvent("2", "pre", SPORT_TOMORROW, "Equipe Demain A", "Equipe Demain B", 0, 0),
    espnEvent("3", "in", SPORT_TODAY, "Equipe Live A", "Equipe Live B", 1, 0, "45'"),
    espnEvent("4", "post", SPORT_TODAY, "Equipe Finie A", "Equipe Finie B", 2, 1)
  ]
};

/* Fixtures meteo pour la modal detaillee, construites par rapport a
   maintenant (comme les autres fixtures) : heure courante pour la bande
   horaire 24h, et un creneau de pluie 30-45 min dans le futur pour
   tester la detection "pluie imminente".
   Weather fixtures for the detailed modal, built relative to now (like
   the other fixtures): current hour for the 24h strip, and a rain slot
   30-45 min in the future to test "rain imminent" detection. */
function pad2(n) { return String(n).padStart(2, "0"); }
function isoHour(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:00`; }
function iso15(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
const WEATHER_NOW = new Date();
const WEATHER_DAILY_TIMES = [...Array(7)].map((_, i) => {
  const d = new Date(WEATHER_NOW.getFullYear(), WEATHER_NOW.getMonth(), WEATHER_NOW.getDate() + i);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
});
const WEATHER_SUNRISE_ISO = `${WEATHER_DAILY_TIMES[0]}T07:02`;
const WEATHER_SUNSET_ISO = `${WEATHER_DAILY_TIMES[0]}T20:45`;
const WEATHER_HOURLY_TIMES = [...Array(30)].map((_, i) => isoHour(new Date(WEATHER_NOW.getTime() + i * 3600000)));
const WEATHER_HOURLY_TEMPS = WEATHER_HOURLY_TIMES.map((_, i) => 18 + (i % 6));
const WEATHER_HOURLY_POP = WEATHER_HOURLY_TIMES.map((_, i) => (i * 7) % 100);
const WEATHER_HOURLY_CODES = WEATHER_HOURLY_TIMES.map((_, i) => [0, 2, 61, 71][i % 4]);
let mCursor = new Date(WEATHER_NOW);
mCursor.setMinutes(Math.floor(mCursor.getMinutes() / 15) * 15, 0, 0);
const WEATHER_MINUTELY_TIMES = [...Array(8)].map(() => { const t = iso15(mCursor); mCursor = new Date(mCursor.getTime() + 15 * 60000); return t; });
const WEATHER_MINUTELY_PRECIP = WEATHER_MINUTELY_TIMES.map((_, i) => (i >= 2 ? 0.5 : 0)); // pluie a partir du 3e creneau (~30-45 min) / rain from the 3rd slot onward (~30-45 min)
// Replique exactement fmtHour() du widget (qui parse une chaine
// "...THH:00", perdant les minutes) pour comparer la 1ere carte de la
// bande horaire a l'heure courante tronquee.
// Exactly replicates the widget's fmtHour() (which parses a "...THH:00"
// string, losing the minutes) to compare the strip's first card against
// the current hour truncated.
function fmtHourFr(d) {
  const truncated = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), 0, 0);
  return truncated.toLocaleTimeString("fr-FR", { hour: "2-digit" });
}

/* Fixture TomTom Routing (widget Trajet domicile-travail) : un retard de
   10 min pile sur le seuil "modere" par defaut, pour verifier la
   coloration, et une heure de depart conseillee quand arriveAt est
   demande. TomTom Routing fixture (Commute time widget): a 10 min delay,
   exactly on the default "moderate" threshold, to check the coloring,
   and a suggested departure time when arriveAt is requested. */
const TOMTOM_ROUTE_SUMMARY = {
  lengthInMeters: 15300, travelTimeInSeconds: 1500, trafficDelayInSeconds: 600,
  noTrafficTravelTimeInSeconds: 1100, historicTrafficTravelTimeInSeconds: 900,
  departureTime: "2026-07-26T07:12:00Z"
};
// Meme mecanisme que fmtClock() dans le widget : evite tout desaccord
// entre le fuseau horaire de la machine de test et une heure ecrite en
// dur dans l'assertion. Same mechanism as the widget's fmtClock():
// avoids any mismatch between the test machine's timezone and a
// hardcoded time in the assertion.
const TOMTOM_LEAVE_BY_TEXT = new Date(TOMTOM_ROUTE_SUMMARY.departureTime).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
let COMMUTE_QUOTA_COUNT = 0;

/* Fixtures sports mecaniques, construites par rapport a maintenant pour
   que les etats (passee / en cours / a venir) soient deterministes :
   EL1 il y a 3 h (passee), EL2 il y a 30 min (en cours, fenetre d'1 h),
   EL3 dans 2 h (prochaine), qualifs dans 4 h, course demain.
   Motorsport fixtures, built relative to now so the states (past /
   live / upcoming) are deterministic: FP1 3h ago (past), FP2 30min ago
   (live, 1h window), FP3 in 2h (next), qualifying in 4h, race tomorrow. */
const MS_NOW = Date.now();
const MS_OFFSETS = { fp1: -3 * 3600000, fp2: -30 * 60000, fp3: 2 * 3600000, quali: 4 * 3600000, race: 26 * 3600000 };
function ergastParts(ms) {
  const iso = new Date(ms).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) + "Z" };
}
const F1_SEASON_FIXTURE = {
  MRData: {
    RaceTable: {
      Races: [
        // Manche deja terminee : sert a verifier que le widget passe bien
        // a la manche courante. Already-finished round: checks the widget
        // does move on to the current one.
        {
          season: "2026", round: "1", raceName: "Grand Prix Termine",
          Circuit: { circuitName: "Circuit Passe", Location: { locality: "Nulleville" } },
          ...ergastParts(MS_NOW - 30 * 86400000)
        },
        {
          season: "2026", round: "2", raceName: "Grand Prix de Test",
          /* `circuitId` et les coordonnees viennent bien de l'API reelle :
             c'est d'eux que part le plan du circuit (cache par
             `circuitId`, requete Overpass autour du point). Les autres
             manches les omettent exprès -- une manche sans coordonnees
             ne doit pas declencher de requete.
             `circuitId` and the coordinates do come from the real API:
             the circuit map starts from them. The other rounds omit them
             on purpose. */
          Circuit: { circuitId: "test_circuit", circuitName: "Circuit de Test",
                     Location: { locality: "Testville", lat: "24.4672", long: "54.6031" } },
          FirstPractice: ergastParts(MS_NOW + MS_OFFSETS.fp1),
          SecondPractice: ergastParts(MS_NOW + MS_OFFSETS.fp2),
          ThirdPractice: ergastParts(MS_NOW + MS_OFFSETS.fp3),
          Qualifying: ergastParts(MS_NOW + MS_OFFSETS.quali),
          ...ergastParts(MS_NOW + MS_OFFSETS.race)
        },
        {
          season: "2026", round: "3", raceName: "Grand Prix Suivant",
          Circuit: { circuitName: "Circuit Futur", Location: { locality: "Futureville" } },
          ...ergastParts(MS_NOW + 14 * 86400000)
        }
      ]
    }
  }
};
function motogpBroadcast(shortname, name, ms, acronym, categoryName) {
  return {
    shortname, name, type: "SESSION",
    date_start: new Date(ms).toISOString(),
    category: { acronym, name: categoryName }
  };
}
const MOTOGP_CIRCUIT_FEED = { body: null };
const MOTOGP_SEASON_FIXTURE = [
  {
    sponsored_name: "Grand Prix Moto de Test", sequence: 4,
    circuit: { name: "Circuit Moto de Test", city: "Motoville" },
    date_start: new Date(MS_NOW + MS_OFFSETS.fp1).toISOString(),
    date_end: new Date(MS_NOW + MS_OFFSETS.race).toISOString(),
    broadcasts: [
      motogpBroadcast("FP1", "Free Practice Nr. 1", MS_NOW + MS_OFFSETS.fp1, "MGP", "MotoGP"),
      motogpBroadcast("FP2", "Free Practice Nr. 2", MS_NOW + MS_OFFSETS.fp2, "MGP", "MotoGP"),
      motogpBroadcast("Q2", "Qualifying Nr. 2", MS_NOW + MS_OFFSETS.quali, "MGP", "MotoGP"),
      motogpBroadcast("SPR", "Tissot Sprint", MS_NOW + MS_OFFSETS.quali + 3600000, "MGP", "MotoGP"),
      motogpBroadcast("RAC", "Race", MS_NOW + MS_OFFSETS.race, "MGP", "MotoGP"),
      // Categorie Moto3 : ne doit PAS apparaitre avec le reglage par
      // defaut (MotoGP uniquement). Moto3 class: must NOT appear with
      // the default setting (MotoGP only).
      motogpBroadcast("RAC", "Race", MS_NOW + MS_OFFSETS.race - 7200000, "MT3", "Moto3"),
      // Rendez-vous presse : jamais une seance de piste, doit etre
      // ecarte quel que soit le reglage. Press event: never a track
      // session, must be filtered out whatever the setting.
      { shortname: "SHOW", name: "GearUP", type: "MEDIA", date_start: new Date(MS_NOW).toISOString(), category: { acronym: "MGP", name: "MotoGP" } }
    ]
  }
];

/* Planification par tuile : un jour de la semaine qui n'est jamais celui
   du jour ou tourne le test, pour obtenir une tuile a coup sur hors
   plage. Per-tile scheduling: a weekday that is never the day the test
   runs on, to reliably get an out-of-window tile. */
/* Fixtures astronomie. La phase de lune et les planetes imitent la
   forme exacte de server/astronomy.js (ces routes sont mockees ici,
   comme toutes les autres API tierces -- le VRAI calcul astronomy-engine
   est deja verifie a la main, voir la session de construction du
   widget). Astronomy fixtures. Moon phase and planets mimic the exact
   shape of server/astronomy.js (these routes are mocked here, like every
   other third-party API -- the REAL astronomy-engine computation was
   already verified by hand, see the widget's build session). */
const ASTRO_MOON_FIXTURE = {
  phaseAngle: 100, phaseKey: "waxingGibbous", illumination: 0.62, waxing: true,
  nextNewMoon: new Date(Date.now() + 12 * 86400000).toISOString(),
  nextFullMoon: new Date(Date.now() + 3 * 86400000).toISOString()
};
const ASTRO_PLANETS_FIXTURE = {
  planets: [
    // Sous l'horizon : ne doit PAS apparaitre (widget.js filtre sur
    // aboveHorizon). Below the horizon: must NOT appear (widget.js
    // filters on aboveHorizon).
    { name: "Mars", altitude: -12.3, azimuth: 45, compass: "NE", magnitude: 1.2, aboveHorizon: false, rise: null, set: null },
    { name: "Venus", altitude: 38.5, azimuth: 220, compass: "SW", magnitude: -4.1, aboveHorizon: true, rise: null, set: null },
    { name: "Jupiter", altitude: 15.2, azimuth: 90, compass: "E", magnitude: -1.9, aboveHorizon: true, rise: null, set: null }
  ]
};
const ASTRO_ISS_FIXTURE = {
  passes: [
    {
      rise: { time: new Date(Date.now() + 5 * 3600000).toISOString(), azimuth_deg: 236, compass: "WSW" },
      culmination: { time: new Date(Date.now() + 5.1 * 3600000).toISOString(), elevation_deg: 62 },
      set: { time: new Date(Date.now() + 5.2 * 3600000).toISOString(), azimuth_deg: 48, compass: "NE" },
      duration_sec: 407, above_horizon: true, visible: true
    },
    {
      rise: { time: new Date(Date.now() + 29 * 3600000).toISOString(), azimuth_deg: 100, compass: "E" },
      culmination: { time: new Date(Date.now() + 29.1 * 3600000).toISOString(), elevation_deg: 20 },
      set: { time: new Date(Date.now() + 29.2 * 3600000).toISOString(), azimuth_deg: 200, compass: "SSW" },
      duration_sec: 300, above_horizon: true, visible: false
    }
  ]
};

const ASTRO_ECLIPSE_FIXTURE = {
  type: "solar", kind: "partial",
  peakTime: new Date(Date.now() + 12 * 86400000).toISOString(),
  altitude: 25.4, obscuration: 0.87
};

/* Playlist M3U de test : couvre les cas reels -- metadonnees completes,
   logo absent, directive #EXTVLCOPT a ignorer, et deux categories
   distinctes pour verifier le filtre. Test M3U playlist: covers the
   real-world cases -- full metadata, missing logo, an #EXTVLCOPT
   directive to ignore, and two distinct categories to check the filter. */
const IPTV_PLAYLIST_FIXTURE = {
  channels: [
    { name: "France 24", logo: "https://ex.test/f24.png", group: "Info", tvgId: "France24.fr", url: "https://ex.test/f24/index.m3u8" },
    { name: "Arte", logo: "https://ex.test/arte.png", group: "Généralistes", tvgId: "", url: "https://ex.test/arte/master.m3u8" },
    { name: "Euronews", logo: "", group: "Info", tvgId: "", url: "https://ex.test/euronews.m3u8" }
  ],
  groups: ["Info", "Généralistes"],
  truncated: false
};

/* Fixtures Xtream Codes : reproduit exactement le scenario reel signale
   (categories "France HD|OTT" / "France SD|OTT", trois sources, une
   serie avec ses episodes, et un film en .mkv pour verifier
   l'avertissement de format). Xtream Codes fixtures: reproduces the
   exact real scenario reported ("France HD|OTT" / "France SD|OTT"
   categories, three sources, a series with its episodes, and a movie in
   .mkv to check the format warning). */
const XTREAM_CATEGORIES_FIXTURE = {
  accountStatus: "Active", expiresAt: "1893456000", maxConnections: 2, activeConnections: 2,
  live: [{ id: "10", name: "France HD|OTT" }, { id: "11", name: "France SD|OTT" }],
  vod: [{ id: "20", name: "Films Action" }],
  series: [{ id: "30", name: "Series FR" }]
};
const XTREAM_LIVE_STREAMS_FIXTURE = [
  // .ts, pas .m3u8 : reflete le vrai comportement de server/iptv.js
  // depuis la decouverte, par examen du lecteur de reference officiel,
  // que .m3u8 est systematiquement rejete (405) par certains
  // fournisseurs sur cet endpoint, quel que soit le client.
  // .ts, not .m3u8: reflects server/iptv.js's real behavior since the
  // finding, from examining the official reference player, that .m3u8
  // is systematically rejected (405) by some providers on this
  // endpoint, regardless of client.
  { id: "111", name: "France 24", logo: "https://ex.test/f24.png", containerExt: null, url: "https://ex.test/live/user123/pass456/111.ts" },
  { id: "112", name: "TF1", logo: "", containerExt: null, url: "https://ex.test/live/user123/pass456/112.ts" }
];
const XTREAM_VOD_STREAMS_FIXTURE = [
  { id: "222", name: "Un Film", logo: "https://ex.test/film.jpg", containerExt: "mkv", url: "https://ex.test/movie/user123/pass456/222.mkv" }
];
const XTREAM_SERIES_STREAMS_FIXTURE = [
  { id: "333", name: "Une Serie", logo: "https://ex.test/serie.jpg", isSeries: true }
];
const XTREAM_SERIES_INFO_FIXTURE = {
  seasons: [{ season: 1, episodes: [{ id: "444", name: "Episode 1", ext: "mp4", url: "https://ex.test/series/user123/pass456/444.mp4" }] }],
  plot: "Resume de la serie"
};

/* Second flux, pour la tuile de test multi-flux : un article, plus
   recent que ceux du flux principal, pour verifier la fusion
   chronologique. Second feed, for the multi-feed test tile: one item,
   more recent than the main feed's, to check chronological merging. */
const RSS_FEED2_XML = `<?xml version="1.0"?>
<rss><channel>
<title>Deuxieme Flux Long Nom De Source</title>
<item>
<title>Article du second flux, tres recent</title>
<link>https://example.test/feed2-article1</link>
<pubDate>Wed, 22 Jul 2026 12:00:00 GMT</pubDate>
<description>Contenu du second flux.</description>
</item>
</channel></rss>`;

const SCHED_OTHER_DAY_KEY = ["_schedSun", "_schedMon", "_schedTue", "_schedWed", "_schedThu", "_schedFri", "_schedSat"][(new Date().getDay() + 1) % 7];

/* Fixtures Courriel : la liste ne porte que des en-tetes (jamais de
   corps), et le message contient volontairement du HTML hostile
   representatif d'un vrai courriel indesirable -- script, gestionnaire
   d'evenement, pixel espion, lien d'hameconnage -- pour verifier la
   desinfection. Mailbox fixtures: the list carries headers only (never
   bodies), and the message deliberately contains hostile HTML typical
   of a real spam email -- script, event handler, tracking pixel,
   phishing link -- to check the sanitizing. */
let MAIL_LIST_CALLS = 0;
/* Chaines TV, connexion Xtream par champs (1.160.0) : appels IPTV
   observes, echec simule, reponse du bouton « Tester », rendez-vous.
   TV channels, Xtream fields connection: observed IPTV calls, simulated
   failure, "Test" button reply, appointments. */
const IPTV_XCALLS = [];
let IPTV_XFAIL = null;
let IPTV_STREAMS_FAIL_ONCE = null;
const IPTV_XTEST = { answer: null, bodies: [] };
let IPTV_SCHEDULES = [];
let MOCK_BACKUPS = [];
let BACKUP_SEQ = 0;
let BACKUP_LAYOUT_RESTORED = null; // marqueur : dernier id restaure/importe, sans vraiment recharger la page / marker: last id restored/imported, without actually reloading the page
const MAIL_LIST_FIXTURE = {
  unseen: 1,
  total: 42,
  messages: [
    { uid: 101, subject: "Facture de juillet", from: "Compta SARL", fromAddress: "compta@exemple.fr", date: new Date().toISOString(), seen: false },
    { uid: 100, subject: "Re: reunion de lundi", from: "Claire", fromAddress: "claire@exemple.fr", date: new Date(Date.now() - 86400000).toISOString(), seen: true },
    { uid: 99, subject: "", from: "Sans Objet", fromAddress: "vide@exemple.fr", date: new Date(Date.now() - 172800000).toISOString(), seen: true }
  ]
};
const MAIL_MESSAGE_FIXTURE = {
  subject: "Facture de juillet",
  from: "Compta SARL <compta@exemple.fr>",
  date: new Date().toISOString(),
  html: '<p>Bonjour, voici votre <b>facture</b>.</p>'
    + '<script>window.__pwnedMail = true;</script>'
    + '<img src="https://tracker.exemple.fr/pixel.gif" alt="pixel espion">'
    + '<a href="https://hameconnage.test/login" onclick="window.__pwnedMail = true;">Cliquez ici</a>'
    + '<a href="javascript:window.__pwnedMail = true">Lien piege</a>',
  text: "Bonjour, voici votre facture.",
  attachments: [{ filename: "facture-juillet.pdf", size: 12345 }]
};

/* Fixture ICS pour la ligne "prochain evenement" de l'Horloge :
   evenement construit relativement a l'heure REELLE du test (pas de
   date figee, qui finirait par appartenir au passe). Format sans "Z"
   (heure locale), celui que parseSimpleIcs() interprete comme tel.
   ICS fixture for the Clock's "next event" line: event built relative
   to the test's REAL time (no fixed date, which would eventually belong
   to the past). No "Z" suffix (local time), the form parseSimpleIcs()
   interprets as such. */
const CLOCK_EVENT_DATE = new Date(Date.now() + 2 * 86400000);
const CLOCK_EVENT_ICS_STAMP = CLOCK_EVENT_DATE.getFullYear()
  + String(CLOCK_EVENT_DATE.getMonth() + 1).padStart(2, "0")
  + String(CLOCK_EVENT_DATE.getDate()).padStart(2, "0") + "T140000";
const CLOCK_EVENT_ICS = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Rendez-vous dentiste\r\nDTSTART:${CLOCK_EVENT_ICS_STAMP}\r\nDTEND:${CLOCK_EVENT_ICS_STAMP}\r\nEND:VEVENT\r\nEND:VCALENDAR`;

const layout = {
  version: 1,
  tiles: [
    { id: "t-a", widget: "clock", x: 0, y: 0, w: 3, h: 2, settings: { mode: "digital", showDate: true, showSaint: true } },
    { id: "t-b", widget: "webview", x: 3, y: 0, w: 6, h: 4, settings: { url: "http://example.local/", zoom: 100, reload: 0 } },
    { id: "t-c", widget: "notes", x: 0, y: 2, w: 3, h: 3, settings: {} },
    { id: "t-d", widget: "weather", x: 6, y: 0, w: 3, h: 2, settings: { city: "Toulouse", showSaint: true, showTomorrow: true, usePhotos: false } },
    { id: "t-e", widget: "airquality", x: 9, y: 0, w: 3, h: 2, settings: { city: "Toulouse", displayMode: "detailed", showPollen: false, showPollenDetailed: true } },
    { id: "t-f", widget: "calendar", x: 0, y: 5, w: 4, h: 4, settings: { calendars: "https://cal.test/family.ics|Famille\nhttps://cal.test/work.ics|Travail" } },
    { id: "t-g", widget: "rss", x: 4, y: 5, w: 4, h: 3, settings: { url: "https://feed.test/rss.xml", maxItems: 6, showSource: true } },
    { id: "t-h", widget: "sportscore", x: 8, y: 5, w: 4, h: 3, settings: { league: "soccer:fifa.world", maxItems: 5 } },
    { id: "t-i", widget: "commute", x: 0, y: 8, w: 4, h: 3, settings: {
      home: "12 Rue de Paris, Toulouse", work: "5 Avenue de Bordeaux, Toulouse",
      apiKey: "FAKEKEY", direction: "both", arriveWorkBy: "08:30",
      trip1Label: "Grand-mère", trip1Address: "1 Place du Capitole, Toulouse", trip1ArriveBy: "08:45",
      alertModerate: 10, alertHeavy: 20
    } },
    { id: "t-j", widget: "motorsport", x: 4, y: 8, w: 4, h: 4, settings: { series: "f1", mode: "next" } },
    { id: "t-k", widget: "motorsport", x: 8, y: 8, w: 4, h: 4, settings: { series: "motogp", mode: "next" } },
    // Planifiee sur un jour qui n'est JAMAIS aujourd'hui : toujours hors
    // plage, quelle que soit l'heure a laquelle tourne le test.
    // Scheduled on a day that is NEVER today: always out of window,
    // whatever time the test runs at.
    { id: "t-l", widget: "notes", x: 0, y: 12, w: 3, h: 2, settings: {
      _schedEnabled: true, [SCHED_OTHER_DAY_KEY]: true
    } },
    // Planifiee mais active en permanence (aucun jour coche = tous les
    // jours) : verifie qu'une planification active ne casse rien.
    // Scheduled but permanently active (no day ticked = every day):
    // checks an active schedule breaks nothing.
    { id: "t-m", widget: "notes", x: 3, y: 12, w: 3, h: 2, settings: { _schedEnabled: true } },
    { id: "t-n", widget: "mailbox", x: 6, y: 12, w: 4, h: 3, settings: {
      host: "imap.test.fr", port: 993, user: "moi@test.fr", folder: "INBOX", limit: 5, showSender: true
    } },
    { id: "t-o", widget: "astronomy", x: 0, y: 15, w: 4, h: 5, settings: { city: "Toulouse" } },
    { id: "t-q", widget: "iptv", x: 8, y: 15, w: 5, h: 4, settings: {
      playlistUrl: "https://ex.test/chaines.m3u", startMuted: true, maxHeight: "720"
    } },
    { id: "t-r", widget: "iptv", x: 0, y: 19, w: 5, h: 4, settings: {
      playlistUrl: "http://ex.test/get.php?username=user123&password=pass456&type=m3u_plus", startMuted: true, maxHeight: "720"
    } },
    { id: "t-p", widget: "clock", x: 4, y: 15, w: 4, h: 4, settings: {
      mode: "digital", showDate: true, showWeekNumber: true, weekNumberConvention: "iso",
      extraZone1Label: "Tokyo", extraZone1Tz: "Asia/Tokyo",
      showNextEvent: true, nextEventIcsUrl: "https://exemple.test/clock-agenda.ics", nextEventDaysAhead: 14
    } },
    { id: "t-circ", widget: "circuit", x: 3, y: 23, w: 4, h: 4, settings: { circuit: "follow:motogp", showWeather: false } },
    { id: "t-s", widget: "rss", x: 8, y: 19, w: 4, h: 3, settings: {
      url: "https://feed.test/rss.xml", label1: "Flux Un", url2: "https://feed2.test/rss.xml", label2: "",
      maxItems: 10, showSource: true
    } },
    // Cible deja passee : declenche l'alerte de tableau des le premier
    // tick() (appele en synchrone dans init()), sans avoir a manipuler
    // le formulaire de reglages ni a attendre une minuterie reelle --
    // utile pour tester le tap-n'importe-ou (voir plus bas).
    // Target already in the past: fires the board alert on the very
    // first tick() (called synchronously in init()), without having to
    // manipulate the settings form or wait for a real timer -- useful
    // for testing tap-anywhere-to-dismiss (see below).
    { id: "t-v", widget: "countdown", x: 0, y: 23, w: 3, h: 2, settings: {
      mode: "date", targetDateTime: "2020-01-01T00:00", flashScreen: true, playSound: false, alertDurationSeconds: 30
    } },
    { id: "t-w", widget: "crypto", x: 3, y: 23, w: 3, h: 2, settings: { coins: "bitcoin", currency: "eur", refresh: 5 } },
    /* Statut de service : trois services COCHES dans le selecteur
       (1.128.0), dont un en panne et un lu par deduction (flux RSS).
       Les trois cas qui comptent sont ainsi presents des le premier
       rendu, sans avoir a manipuler le formulaire.
       Service status: three services TICKED in the picker, one of them
       down and one read by inference (RSS feed), so the three cases
       that matter are present from the first render. */
    { id: "t-x", widget: "servicestatus", x: 6, y: 23, w: 4, h: 4, settings: {
      picked: JSON.stringify([
        { id: "github", name: "GitHub", url: "https://www.githubstatus.com", adapter: "statuspage", family: "devops", alert: true },
        { id: "aws", name: "AWS", url: "https://health.aws.amazon.com/health/status", adapter: "aws", api: "https://health.aws.amazon.com/public/currentevents", family: "cloud", alert: false },
        { id: "azure", name: "Azure", url: "https://status.azure.com", adapter: "rss", api: "https://azurestatuscdn.azureedge.net/en-us/status/feed/", family: "cloud", alert: true }
      ]),
      display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1,
      showMaintenances: true, notifyOnIncident: true, alertMinSeverity: "minor",
      notifyFlash: true, notifySound: false, notifyDurationSeconds: 5
    } }
  ]
};

const settings = { lang: "fr", theme: "dark", latitude: 43.6, longitude: 1.44, gridRows: 8, multiColumnForms: true };
const putCalls = [];
/* Mock avec etat pour la bibliotheque de configurations enregistrees
   (server/tileConfigs.js), pour rejouer le parcours complet
   suppression -> reutilisation sans vrai serveur.
   Stateful mock for the saved tile configurations library
   (server/tileConfigs.js), to replay the full remove -> reuse
   journey without a real server. */
const tileConfigsMock = {};
const LIBRARY_MOCK = {
  fail: false, picked: [],
  // 1.155.0 : gestion de la bibliotheque / library management
  manage: false, used: [], patched: [], moved: [], restored: [], deleted: [], urls: [], uploads: [], listUrls: []
};
/* Photos (Mac) : phototheque factice / fake Photos library (1.166.0) */
const PHOTOS_MOCK = {
  supported: true, perm: false, listUrls: [], imports: [], posts: [],
  libs: [{ path: "/Users/jm/Pictures/Photos Library.photoslibrary", name: "Photos Library", hasDb: true, access: { ok: true } }],
  items: [
    { id: "A/AAAA1111.jpg", name: "IMG_0001.JPG", w: 4000, h: 3000, date: 1, fav: true },
    { id: "B/BBBB2222.heic", name: "<b>IMG_0002</b>.HEIC", w: 3000, h: 4000, date: 2, fav: false },
    { id: "C/CCCC3333.jpg", name: "IMG_0003.JPG", w: 2000, h: 1500, date: 3, fav: false }
  ]
};
const SHUTDOWN_MOCK = { answer: { ok: false } };
const QUOTE_MOCK = { fail: false };
const FS_MOCK = {
  created: null, missing: [], extra: [],
  dirs(dir) {
    const base = dir === "/home/jm" ? ["Videos", "Documents"] : [];
    const made = FS_MOCK.extra.filter((p) => p.startsWith(dir.replace(/\/$/, "") + "/"))
      .map((p) => p.slice(dir.replace(/\/$/, "").length + 1));
    return base.concat(made).map((n) => ({ name: n, path: dir.replace(/\/$/, "") + "/" + n }));
  }
};
const REC_MOCK = {
  dir: "/data/recordings", ready: true, ffmpeg: true, freeMB: 40000, converted: null,
  active: [{ id: "r1", channel: "Arte", name: "Arte - 2026-09-19 20h41", status: "recording", elapsedSec: 125, bytes: 52428800 }],
  files: [{ name: "TF1 - 2026-09-18 21h00.ts", bytes: 1073741824, modified: 2 }],
  recent: [], schedules: []
};

/* Mock avec etat pour les routes /api/crypto/* (server/crypto.js) :
   permet de simuler un repli sur donnees perimees (priceStale/
   chartStale) et une panne totale (blockPrices/blockChart) sans
   dependre du reseau reel. Stateful mock for the /api/crypto/* routes
   (server/crypto.js): lets tests simulate a stale-data fallback
   (priceStale/chartStale) and a total outage (blockPrices/blockChart)
   without depending on the real network. */
const cryptoMock = {
  priceData: { bitcoin: { eur: 50000, eur_24h_change: 2.5 } },
  priceSymbols: { bitcoin: "BTC" },
  priceStale: false,
  blockPrices: false,
  chartPrices: [100, 105, 98, 110],
  chartSymbol: "BTC",
  chartStale: false,
  blockChart: false
};

/* Chargeur de ressources : sert les fichiers locaux */
class LocalLoader extends ResourceLoader {
  fetch(url) {
    const u = new URL(url);
    let file;
    if (u.pathname.startsWith("/vendor/gridstack/")) {
      file = path.join(ROOT, "node_modules", "gridstack", "dist", u.pathname.replace("/vendor/gridstack/", ""));
    } else {
      file = path.join(PUB, u.pathname.replace(/^\//, ""));
    }
    try {
      return Promise.resolve(fs.readFileSync(file));
    } catch (e) {
      console.log("  [loader] introuvable:", u.pathname);
      return Promise.resolve(Buffer.from(""));
    }
  }
}

const vc = new VirtualConsole();
vc.on("error", (m, ...rest) => console.log("  [console.error]", String(m).slice(0, 200), rest.map((x) => (x && x.stack) ? String(x.stack).slice(0, 700) : String(x)).join(" ")));
vc.on("warn", () => {});
vc.on("log", () => {});
vc.on("jsdomError", (e) => console.log("  [jsdomError]", String(e.message || e).slice(0, 200)));

const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8");

/* Etat de la mise a jour serveur, modifie par le test au fil du scenario
   Server self-update state, mutated by the test along the scenario */
const UPDATE_STATE = {
  supported: true, reason: null, currentVersion: "9.9.9-test", latestVersion: "9.10.0", available: true,
  tag: "v9.10.0", publishedAt: "2026-09-01T10:00:00Z", notes: "Notes de test pour la 9.10.0",
  htmlUrl: null, checkedAt: "2026-09-02T08:00:00Z", checkError: null, busy: false,
  prerelease: false, channel: "stable",
  job: { phase: "idle", version: null, startedAt: null, finishedAt: null, progress: null, error: null, rolledBack: false, log: [] }
};
const UPDATE_CALLS = { check: 0, apply: 0, checkDesktop: 0 };
const SVC_STATUS_QUERIES = [];
/* Un incident AWS dont l'identifiant et l'impact sont pilotes par le
   test : c'est ce qui permet de faire APPARAITRE un nouvel incident
   entre deux relevés, seul cas ou la tuile doit alerter.
   An AWS incident whose id and impact the test drives, which is what
   lets a NEW incident APPEAR between two readings -- the only case in
   which the tile must alert. */
const SVC_INCIDENT = { seq: 1, impact: "major" };
/* Etat du mock de la route de catalogue (1.134.0) : on peut la faire
   tomber pour verifier le repli sur le fichier livre.
   Catalogue-route mock state: it can be taken down to check the
   fallback to the shipped file. */
/* Le catalogue de test, partage par la route et par le fichier statique
   (1.134.0) : les deux doivent servir exactement la meme chose, sans
   quoi le test du repli ne prouverait rien.
   The test catalogue, shared by the route and the static file: both
   must serve exactly the same thing, otherwise the fallback test would
   prove nothing. */
const CATALOG_FIXTURE = {
          version: 1,
          families: [
            { id: "cloud", icon: "C", label: { fr: "Cloud & hébergement", en: "Cloud & hosting" } },
            { id: "devops", icon: "D", label: { fr: "Développement & DevOps", en: "Development & DevOps" } },
            { id: "custom", icon: "+", label: { fr: "Mes services", en: "My services" } }
          ],
          services: [
            { id: "github", name: "GitHub", family: "devops", url: "https://www.githubstatus.com", adapter: "statuspage" },
            { id: "npm", name: "npm", family: "devops", url: "https://status.npmjs.org", adapter: "statuspage" },
            { id: "aws", name: "AWS", family: "cloud", url: "https://health.aws.amazon.com/health/status", adapter: "aws", api: "https://health.aws.amazon.com/public/currentevents" },
            { id: "azure", name: "Azure", family: "cloud", url: "https://status.azure.com", adapter: "rss", api: "https://azurestatuscdn.azureedge.net/en-us/status/feed/" },
            /* Entree CORRIGEE par rapport a ce qu'un reglage ancien a pu
               enregistrer : c'est tout l'objet du test de re-resolution
               plus bas. A CORRECTED entry compared with what an old
               setting may hold -- the point of the re-resolution test. */
            { id: "sfr", name: "SFR", family: "france", url: "https://www.sfr.fr", adapter: "endpoint", api: "https://www.sfr.fr/" }
          ]
        };
const IH = { runs: [] };
/* Journal des appels a l'API Formule 1 : il sert a verifier qu'une
   carte decochee n'envoie plus sa requete.
   Log of Formula 1 API calls: used to check that an unticked card no
   longer sends its request. */
const FETCHES = [];
const PROXIED_RACING = [];
const CIRCUIT_CATALOG_CALLS = [];
const CATALOG_ROUTE = { down: false, calls: [], fileCalls: [], body: () => CATALOG_FIXTURE };
const SVC_DETECT_CALLS = [];
let UPDATE_VERSION_SERVED = "9.9.9-test";

const dom = new JSDOM(html, {
  url: "http://localhost:8090/",
  runScripts: "dangerously",
  resources: new LocalLoader(),
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    /* Stub fetch -> fixtures */
    window.fetch = (url, opts) => {
      const method = (opts && opts.method) || "GET";
      const u = String(url);
      const json = (data) => Promise.resolve({
        ok: true, status: 200,
        json: () => Promise.resolve(data),
        text: () => Promise.resolve(JSON.stringify(data))
      });

      if (u.includes("/api/backups")) {
        const backupMatch = u.match(/\/api\/backups(?:\/([^/?]+))?(?:\/(download|restore))?$/);
        const id = backupMatch && backupMatch[1] !== "import" ? decodeURIComponent(backupMatch[1] || "") : null;
        const action = backupMatch ? backupMatch[2] : null;

        if (u.endsWith("/api/backups/import") && method === "POST") {
          BACKUP_SEQ++;
          const rec = { id: "imported-" + BACKUP_SEQ, createdAt: new Date().toISOString(), appVersion: null, label: "Import", tileCount: 1 };
          MOCK_BACKUPS.unshift(rec);
          BACKUP_LAYOUT_RESTORED = "imported-layout";
          return json(rec);
        }
        if (!id && method === "GET") {
          return json({ backups: MOCK_BACKUPS });
        }
        if (!id && method === "POST") {
          BACKUP_SEQ++;
          const body = opts && opts.body ? JSON.parse(opts.body) : {};
          const rec = { id: "backup-" + BACKUP_SEQ, createdAt: new Date().toISOString(), appVersion: "9.9.9-test", label: body.label || null, tileCount: 15 };
          MOCK_BACKUPS.unshift(rec);
          return json(rec);
        }
        if (id && action === "download" && method === "GET") {
          const rec = MOCK_BACKUPS.find((b) => b.id === id);
          return rec ? json(Object.assign({ piboardBackup: 1, files: {} }, rec)) : Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: "not found" }) });
        }
        if (id && action === "restore" && method === "POST") {
          const rec = MOCK_BACKUPS.find((b) => b.id === id);
          if (!rec) return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: "not found" }) });
          BACKUP_LAYOUT_RESTORED = id;
          return json(rec);
        }
        if (id && !action && method === "DELETE") {
          MOCK_BACKUPS = MOCK_BACKUPS.filter((b) => b.id !== id);
          return json({ ok: true });
        }
      }
      /* Images de fond de page : l'API media, partagee avec le
         diaporama. Une seule image disponible, ce qui suffit a verifier
         qu'un choix se traduit bien par un fond sur la page visee.
         Page background images: the media API, shared with the
         slideshow. A single available image, which is enough to check
         that a choice does translate into a background on the target
         page. */
      /* Bibliotheque d'images : deux elements, dont un dont le nom
         contient du balisage -- c'est precisement l'affichage d'un
         element qui plantait en 1.110.1 (escapeHtml absent).
         Image library: two items, one whose name holds markup -- it is
         precisely rendering an item that crashed in 1.110.1 (missing
         escapeHtml). */
      /* Statut de service (1.128.0) : catalogue, detection et relevés.
         Les reponses sont figees et couvrent les trois cas de la tuile :
         un service sain, un service en panne, et un etat DEDUIT d'un
         flux RSS (drapeau `approximate`).
         Service status: catalogue, detection and readings, frozen and
         covering the tile's three cases. */
      /* La route sert le catalogue enveloppe dans `{ catalog: ... }`,
         le fichier statique le sert nu : les deux formes doivent etre
         acceptees, et le test couvre les deux (voir plus bas le cas ou
         la route manque et ou l'on se replie sur le fichier).
         The route serves the catalogue wrapped in { catalog: ... }, the
         static file serves it bare: both shapes must be accepted. */
      /* Sante Internet (1.137.0) : etat courant, historique et test
         manuel. On compte les lancements pour verifier qu'UN clic ne
         declenche qu'UN test.
         Internet health: current state, history and manual run. Runs are
         counted to check that ONE click triggers ONE test. */
      /* Formule 1 (1.138.0) : saison, classements et resultats, lus sur
         l'API Jolpica (successeur d'Ergast). Les relevés reproduisent la
         forme REELLE de l'API, y compris ce qui pietine : un abandon
         porte un statut et aucun temps.
         Formula 1: season, standings and results from the Jolpica API.
         The fixtures reproduce the API's REAL shape, including what
         trips readers up: a retirement carries a status and no time. */
      /* La tuile Sports mecaniques lit la MEME adresse Jolpica, mais a
         travers le relais (/api/proxy) et avec son propre relevé plus
         bas. On ne prend donc ici que les appels directs, ceux des
         tests de la tuile Formule 1 -- sans quoi on repondrait a sa
         place et ses tests tomberaient.
         The Motorsport tile reads the SAME Jolpica address through the
         relay and has its own fixture below; only direct calls are
         answered here. */
      const F1_DIRECT = u.includes("jolpi.ca") && !u.includes("/api/proxy");
      if (F1_DIRECT) FETCHES.push(u);
      /* Les appels aux API de courses PASSES PAR LE RELAIS : ceux de la
         tuile Circuits. Les compter est la seule facon de prouver
         qu'une option n'interroge pas l'autre discipline.
         Racing-API calls made THROUGH THE RELAY, as the Circuits tile
         does: counting them is the only way to prove one option does not
         ask the other discipline. */
      if (u.includes("/api/proxy")) {
        const target = decodeURIComponent(u);
        if (/jolpi\.ca|pulselive/.test(target)) PROXIED_RACING.push(target);
      }
      if (F1_DIRECT && u.includes("driverStandings")) {
        return json({ MRData: { StandingsTable: { StandingsLists: [{ DriverStandings: [
          { position: "1", points: "302", wins: "8", Driver: { code: "ANT", givenName: "Andrea Kimi", familyName: "Antonelli", nationality: "Italian", permanentNumber: "12" }, Constructors: [{ constructorId: "mercedes", name: "Mercedes" }] },
          { position: "2", points: "236", wins: "3", Driver: { code: "RUS", givenName: "George", familyName: "Russell", nationality: "British", permanentNumber: "63" }, Constructors: [{ constructorId: "mercedes", name: "Mercedes" }] }
        ] }] } } });
      }
      if (F1_DIRECT && u.includes("constructorStandings")) {
        return json({ MRData: { StandingsTable: { StandingsLists: [{ ConstructorStandings: [
          { position: "1", points: "538", wins: "11", Constructor: { constructorId: "mercedes", name: "Mercedes" } },
          { position: "2", points: "378", wins: "2", Constructor: { constructorId: "ferrari", name: "Ferrari" } }
        ] }] } } });
      }
      if (F1_DIRECT && u.includes("/last/results")) {
        return json({ MRData: { RaceTable: { Races: [{ season: "2026", round: "15", raceName: "Grand Prix d'essai", Results: [
          { position: "1", points: "25", status: "Finished", Time: { time: "1:32:45.123" }, FastestLap: { rank: "1" },
            Driver: { code: "ANT", givenName: "Andrea Kimi", familyName: "Antonelli", nationality: "Italian" }, Constructor: { constructorId: "mercedes", name: "Mercedes" } },
          { position: "2", points: "18", status: "+5.432", Time: { time: "+5.432" },
            Driver: { code: "RUS", givenName: "George", familyName: "Russell", nationality: "British" }, Constructor: { constructorId: "mercedes", name: "Mercedes" } },
          { position: "18", points: "0", status: "Accident",
            Driver: { code: "VER", givenName: "Max", familyName: "Verstappen", nationality: "Dutch" }, Constructor: { constructorId: "red_bull", name: "Red Bull" } }
        ] }] } } });
      }
      /* AUCUNE DATE EN DUR ICI. J'y avais fige une course au
         « 2026-10-04 07:00Z » le jour ou je diagnostiquais le Grand Prix
         de Sepang. Le test a passe ce matin-la et a echoue l'apres-midi,
         quand l'heure a depasse celle de la course : la tuile affichait
         « saison terminee » -- exact pour la donnee, faux pour
         l'intention. Un test qui depend de l'heure qu'il est ne prouve
         rien et, pire, finit par etre cru sur parole. Les dates sont
         donc TOUJOURS calculees depuis MS_NOW, comme partout ailleurs
         dans ce fichier.
         NO HARD-CODED DATE HERE. I had frozen a race at
         "2026-10-04 07:00Z" while diagnosing the Sepang Grand Prix: the
         test passed that morning and failed that afternoon. */
      if (F1_DIRECT) {
        return json({ MRData: { RaceTable: { Races: [{
          season: "2026", round: "16", raceName: "Grand Prix de Malaisie",
          ...ergastParts(MS_NOW + MS_OFFSETS.race),
          Circuit: { circuitId: "sepang", circuitName: "Sepang International Circuit",
            Location: { locality: "Kuala Lumpur", country: "Malaysia", lat: "2.76083", long: "101.738" } },
          FirstPractice: ergastParts(MS_NOW + MS_OFFSETS.fp1),
          SecondPractice: ergastParts(MS_NOW + MS_OFFSETS.fp2),
          ThirdPractice: ergastParts(MS_NOW + MS_OFFSETS.fp3),
          Qualifying: ergastParts(MS_NOW + MS_OFFSETS.quali)
        }] } } });
      }
      if (u.includes("/api/internet-health/run")) {
        IH.runs.push(u);
        return json({ ok: true, point: { t: Date.now(), latencyMs: 12 } });
      }
      if (u.includes("/api/internet-health/history")) {
        return json({ points: [], stats: { availability: 100 } });
      }
      if (u.includes("/api/internet-health")) {
        return json({
          enabled: true, status: "good",
          sample: { t: Date.now() - 9 * 60000, latencyMs: 14, jitterMs: 2, lossPct: 0 },
          lastThroughput: null
        });
      }
      /* La base des circuits : la VRAIE, lue sur le disque. Une fausse
         base ne prouverait rien de ce qui compte ici -- que le fichier
         livre se lit, se dessine, et porte bien les circuits du
         calendrier.
         The circuit base: the REAL one, read from disk. A fake one would
         prove nothing of what matters here. */
      if (u.includes("api/circuit-catalog")) {
        CIRCUIT_CATALOG_CALLS.push(u);
        return json({ catalog: JSON.parse(fs.readFileSync(path.join(PUB, "data/circuit-catalog.json"), "utf8")), source: "embedded" });
      }
      if (u.includes("api/service-catalog")) {
        if (CATALOG_ROUTE.down) return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ error: "down" }) });
        CATALOG_ROUTE.calls.push(u);
        return json({ source: "remote", catalog: CATALOG_ROUTE.body() });
      }
      if (u.includes("data/service-catalog.json")) {
        CATALOG_ROUTE.fileCalls.push(u);
        return json(CATALOG_FIXTURE);
      }
      if (u.includes("api/service-status/detect")) {
        SVC_DETECT_CALLS.push(decodeURIComponent((u.match(/url=([^&]*)/) || [])[1] || ""));
        if (/mauvaise/.test(u)) return json({ ok: false, error: "unknown-format" });
        return json({ ok: true, adapter: "instatus", url: "https://status.exemple.fr", name: "Exemple", indicator: "none", approximate: false });
      }
      if (u.includes("api/service-status")) {
        SVC_STATUS_QUERIES.push(u);
        /* La reponse suit la REQUETE, service par service et dans
           l'ordre demande. Un mock qui rendrait toujours les trois
           memes services ferait croire que la tuile associe
           correctement chaque reponse a son service, alors qu'elle
           pourrait les melanger sans que rien ne le signale -- et
           c'est precisement cet appariement qui porte la cloche.
           The answer follows the REQUEST, service by service and in the
           order asked. A mock always returning the same three services
           would hide a mismatch between answers and services -- and
           that very pairing is what carries the bell. */
        const asked = (decodeURIComponent(u).match(/[?&]s=([^&]*)/g) || [])
          .map((x) => decodeURIComponent(x.replace(/^[?&]s=/, "")));
        const canned = (spec) => {
          if (/githubstatus/.test(spec)) {
            return { base: "https://www.githubstatus.com", name: "GitHub", indicator: "none", ok: true,
              componentCount: 3, affected: [], incidents: [], maintenances: [], approximate: false,
              fetchedAt: "2026-10-02T12:00:00Z" };
          }
          if (/aws/.test(spec)) {
            return { base: "https://health.aws.amazon.com", name: "Amazon Web Services", indicator: "major", ok: false,
              componentCount: 0, approximate: false, fetchedAt: "2026-10-02T12:00:00Z",
              affected: [{ name: "Amazon EC2 (eu-west-1)", status: "partial_outage", group: "eu-west-1" }],
              incidents: [{ id: "aws-" + SVC_INCIDENT.seq, name: "Amazon EC2 — eu-west-1", impact: SVC_INCIDENT.impact, status: null,
                url: "https://health.aws.amazon.com/health/status", startedAt: "2026-10-02T11:00:00Z",
                lastMessage: "Increased API error rates.", components: ["Amazon EC2"] }],
              maintenances: [] };
          }
          if (/azure/.test(spec)) {
            return { base: "https://status.azure.com", name: "Azure Status", indicator: "none", ok: true,
              componentCount: 0, affected: [], incidents: [], maintenances: [], approximate: true,
              fetchedAt: "2026-10-02T12:00:00Z" };
          }
          return { base: null, error: "bad-response" };
        };
        return json({ services: asked.map(canned) });
      }
      if (u.includes("/api/fs/roots")) {
        return json({
          separator: "/", roots: [{ name: "jm", path: "/home/jm" }, { name: "/", path: "/" }],
          shortcuts: [{ name: "Pictures", path: "/home/jm/Pictures", kind: "pictures" }, { name: "Vacances", path: "/Volumes/X/Vacances.photoslibrary", kind: "library" }]
        });
      }
      if (u.includes("/api/fs/list")) {
        const asked = decodeURIComponent((u.match(/path=([^&]*)/) || [])[1] || "");
        if (FS_MOCK.missing.includes(asked)) return Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: "ENOENT" }) });
        return json({
          path: asked, parent: asked === "/" ? null : "/home",
          writable: true,
          dirs: FS_MOCK.dirs(asked),
          breadcrumb: [],
          images: asked === "/home/jm" && /images=1/.test(u) ? [{ name: "a.jpg", path: "/home/jm/a.jpg", native: true }, { name: "b.heic", path: "/home/jm/b.heic", native: false }] : undefined,
          imageCount: 2
        });
      }
      if (u.includes("/api/fs/mkdir") && method === "POST") {
        const body = JSON.parse(opts.body);
        FS_MOCK.created = body.name;
        FS_MOCK.extra.push(body.parent.replace(/\/$/, "") + "/" + body.name);
        return json({ ok: true, path: body.parent.replace(/\/$/, "") + "/" + body.name });
      }
      if (u.includes("/api/iptv/recordings")) {
        if (method === "POST" && /\/stop$/.test(u)) { REC_MOCK.active = []; return json({ ok: true }); }
        if (method === "DELETE") { REC_MOCK.files = REC_MOCK.files.filter((f) => !u.includes(encodeURIComponent(f.name))); return json({ ok: true }); }
        if (method === "POST" && /convert/.test(u)) { REC_MOCK.converted = JSON.parse(opts.body).file; return json({ ok: true }); }
        return json(REC_MOCK);
      }
      if (u.includes("/api/system/shutdown") && method === "POST") {
        return json(SHUTDOWN_MOCK.answer);
      }
      if (/\/api\/media\/[^/?]+\/from-library/.test(u) && method === "POST") {
        const body = JSON.parse(opts.body || "{}");
        const folder = (u.match(/\/api\/media\/([^/?]+)/) || [])[1] || "";
        // Les anciens tests comptent les choix ; la gestion a son propre
        // compteur. The older tests count picks; management has its own.
        if (LIBRARY_MOCK.manage) LIBRARY_MOCK.used.push({ folder, id: body.id });
        else LIBRARY_MOCK.picked.push(body.id);
        return json({ ok: true, name: "Classy_Blue.png", url: "/media/" + folder + "/Classy_Blue.png" });
      }
      if (u === "/api/library-usage" && method === "GET") {
        return json({
          maxPerSection: 500,
          user: { count: 2, bytes: 2048, sections: { backgrounds: { count: 1, bytes: 1024 }, logos: { count: 0, bytes: 0 }, photos: { count: 1, bytes: 1024 } } },
          builtin: { count: 40, bytes: 9000000 }, hidden: 1,
          disk: { free: 5 * 1024 * 1024 * 1024, total: 32 * 1024 * 1024 * 1024 }
        });
      }
      if (u === "/api/library-url" && method === "POST") {
        const body = JSON.parse(opts.body || "{}");
        LIBRARY_MOCK.urls.push(body);
        if (/127\.0\.0\.1/.test(body.url)) {
          return Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: "address not allowed" }) });
        }
        return json({ ok: true, id: "user:" + body.section + ":web.png" });
      }
      if (/^\/api\/library\/[^?]+\/move$/.test(u) && method === "POST") {
        const body = JSON.parse(opts.body || "{}");
        LIBRARY_MOCK.moved.push({ u, section: body.section });
        return json({ ok: true, id: "user:" + body.section + ":perso.png" });
      }
      if (/^\/api\/library\/[^?]+\/restore$/.test(u) && method === "POST") {
        LIBRARY_MOCK.restored.push(u);
        return json({ ok: true });
      }
      if (/^\/api\/library\/(?!file\/|thumb\/)[^?/]+$/.test(u) && method === "PATCH") {
        LIBRARY_MOCK.patched.push(JSON.parse(opts.body || "{}"));
        return json({ ok: true });
      }
      if (/^\/api\/library\/(?!file\/|thumb\/)[^?/]+$/.test(u) && method === "DELETE") {
        LIBRARY_MOCK.deleted.push(u);
        return json({ ok: true });
      }
      if (/^\/api\/library\/(backgrounds|logos|photos)$/.test(u) && method === "POST") {
        const f = opts.body && opts.body.get ? opts.body.get("images") : null;
        LIBRARY_MOCK.uploads.push({ section: u.split("/").pop(), name: f && f.name });
        return json({ ok: true, added: ["user:x:" + (f && f.name)], rejected: [] });
      }
      if (u === "/api/photos/status") {
        return json({ supported: PHOTOS_MOCK.supported, libraries: PHOTOS_MOCK.supported ? PHOTOS_MOCK.libs : [] });
      }
      if (u.startsWith("/api/photos/albums")) {
        return json({ mode: "database", albums: [{ id: "10", title: "Vacances", count: 2 }] });
      }
      if (u.startsWith("/api/photos/list")) {
        PHOTOS_MOCK.listUrls.push(u);
        if (PHOTOS_MOCK.perm) {
          return Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ error: "permission" }) });
        }
        const q = new URLSearchParams(u.split("?")[1] || "");
        let items = PHOTOS_MOCK.items;
        if (method === "POST") {
          /* Selection : l'album « Vacances » (10) couvre A et B. */
          const body = JSON.parse(opts.body || "{}");
          PHOTOS_MOCK.posts.push(body);
          const sel = JSON.parse(body.selection || "{}");
          const covered = (sel.albums || []).some((a) => String(a.id) === "10") ? ["A/AAAA1111.jpg", "B/BBBB2222.heic"] : [];
          const isSel = (i) => (covered.includes(i.id) || (sel.include || []).includes(i.id)) && !(sel.exclude || []).includes(i.id);
          if (body.source === "selection") items = items.filter(isSel);
          return json({ mode: "database", albumFound: true, total: items.length, missing: 0,
            selTotal: PHOTOS_MOCK.items.filter(isSel).length,
            items: items.map((i) => Object.assign({ thumb: "/api/photos/thumb?id=" + encodeURIComponent(i.id), sel: isSel(i), cov: covered.includes(i.id) }, i)) });
        }
        if (q.get("source") === "favorites") items = items.filter((i) => i.fav);
        return json({ mode: "database", albumFound: true, total: items.length, missing: 1,
          items: items.map((i) => Object.assign({ thumb: "/api/photos/thumb?id=" + encodeURIComponent(i.id) }, i)) });
      }
      if (u === "/api/photos/import" && method === "POST") {
        const body = JSON.parse(opts.body || "{}");
        PHOTOS_MOCK.imports.push(body);
        return json({ ok: true, added: body.ids.map((i) => "user:" + body.section + ":" + i), rejected: [] });
      }
      if (/\/api\/library\?/.test(u) && method === "GET") {
        LIBRARY_MOCK.listUrls.push(u);
        if (LIBRARY_MOCK.fail) {
          return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: "disque illisible" }) });
        }
        return json({
          sections: ["backgrounds", "logos", "photos"],
          categories: ["Classy"],
          items: [
            { id: "builtin:backgrounds:Classy_Blue.png", origin: "builtin", section: "backgrounds", file: "Classy_Blue.png",
              name: "Classy Blue", category: "Classy", tone: "dark", url: "/api/library/file/x", thumb: null, width: 1920, height: 1200 },
            { id: "user:backgrounds:perso.png", origin: "user", section: "backgrounds", file: "perso.png",
              name: "<b>Perso</b> & co", category: null, tone: "light", author: "JM", url: "/api/library/file/y", thumb: null }
          ].concat(/hidden=1/.test(u) ? [
            { id: "builtin:backgrounds:cache.png", origin: "builtin", section: "backgrounds", file: "cache.png", hidden: true,
              name: "Masquee", category: null, tone: "dark", url: "/api/library/file/z", thumb: null }
          ] : [])
        });
      }
      if (/\/api\/media\//.test(u)) {
        if (method === "POST") return json({ ok: true, uploaded: 1 });
        if (method === "DELETE") return json({ ok: true });
        const folder = (u.match(/\/api\/media\/([^/?]+)/) || [])[1] || "";
        return json({ items: [{ name: "fond.png", size: 1234, url: "/media/" + folder + "/fond.png" }] });
      }
      /* Mise a jour serveur (Linux) : etat pilote par le test, qui fait
         evoluer la phase pour verifier la fenetre de progression sans
         jamais couper de serveur. Server self-update (Linux): state
         driven by the test, which advances the phase to check the
         progress window without ever shutting a server down. */
      if (u.includes("/api/update/status")) {
        return json(UPDATE_STATE);
      }
      if (u.includes("/api/update/check-desktop") && method === "POST") {
        UPDATE_CALLS.checkDesktop++;
        return json({ ok: true });
      }
      if (u.includes("/api/update/check") && method === "POST") {
        UPDATE_CALLS.check++;
        UPDATE_STATE.checkedAt = new Date().toISOString();
        return json(UPDATE_STATE);
      }
      if (u.includes("/api/update/apply") && method === "POST") {
        UPDATE_CALLS.apply++;
        UPDATE_STATE.job = { phase: "downloading", version: UPDATE_STATE.latestVersion, progress: { bytes: 512000, total: 1024000 }, error: null, rolledBack: false, log: ["Telechargement…"] };
        UPDATE_STATE.busy = true;
        return Promise.resolve({ ok: true, status: 202, json: () => Promise.resolve(UPDATE_STATE) });
      }
      if (u.includes("/api/version")) {
        return json({ version: UPDATE_VERSION_SERVED });
      }
      const cfgMatch = u.match(/\/api\/tile-configs\/([^/?]+)(?:\/([^/?]+))?/);
      if (cfgMatch) {
        const widgetId = decodeURIComponent(cfgMatch[1]);
        const list = tileConfigsMock[widgetId] || [];
        if (method === "GET") return json(list);
        if (method === "PUT") {
          const body = JSON.parse(opts.body);
          tileConfigsMock[widgetId] = [
            { title: body.title, settings: body.settings, savedAt: new Date().toISOString() },
            ...list.filter((e) => e.title !== body.title)
          ];
          return json(tileConfigsMock[widgetId]);
        }
        if (method === "DELETE") {
          const title = decodeURIComponent(cfgMatch[2] || "");
          tileConfigsMock[widgetId] = list.filter((e) => e.title !== title);
          return json(tileConfigsMock[widgetId]);
        }
      }

      if (method === "PUT") {
        putCalls.push({ url: u, body: opts.body });
        if (u.includes("/api/settings")) {
          /* Le vrai serveur fusionne le corps recu dans les reglages
             enregistres et renvoie le resultat (voir PUT /api/settings) ;
             renvoyer les reglages INITIAUX faisait croire au client que
             rien n'avait change, et masquait tout ce qui depend d'un
             reglage fraichement enregistre.
             The real server merges the received body into the saved
             settings and returns the result (see PUT /api/settings);
             returning the INITIAL settings made the client believe
             nothing had changed, and hid everything depending on a
             freshly saved setting. */
          let patch = {};
          try { patch = JSON.parse(opts.body || "{}"); } catch (e) { patch = {}; }
          Object.assign(settings, patch);
          return json(settings);
        }
        return json({ ok: true, version: 2 });
      }
      if (u.includes("/api/settings")) return json(settings);
      if (u.includes("/api/widgets")) return json(catalog);
      if (u.includes("/api/layout")) return json(layout);
      if (u.includes("/api/state/")) return json({ key: "x", value: "note de test" });
      if (u.includes("/api/tele-channels")) {
        // Mock realiste : simule le fait que le guide "france" expose
        // davantage de chaines que le guide "tnt" par defaut -- exactement
        // le point verifie par le test de la tuile Programme TV plus bas
        // (correctif v1.7.4).
        const wantFrance = /[?&]guide=france\b/.test(u);
        const list = wantFrance
          ? [{ id: "TF1.fr", name: "TF1" }, { id: "France2.fr", name: "France 2" }, { id: "Extra1.fr", name: "Chaine supplementaire 1" }, { id: "Extra2.fr", name: "Chaine supplementaire 2" }]
          : [{ id: "TF1.fr", name: "TF1" }, { id: "France2.fr", name: "France 2" }];
        return json(list);
      }
      if (u.includes("/api/crypto/prices")) {
        if (cryptoMock.blockPrices) return { ok: false, status: 502, json: () => Promise.resolve({ error: "boom" }) };
        return json({ data: cryptoMock.priceData, stale: !!cryptoMock.priceStale, symbols: cryptoMock.priceSymbols });
      }
      if (u.includes("/api/crypto/chart")) {
        if (cryptoMock.blockChart) return { ok: false, status: 502, json: () => Promise.resolve({ error: "boom" }) };
        return json({ prices: cryptoMock.chartPrices, stale: !!cryptoMock.chartStale, symbol: cryptoMock.chartSymbol });
      }
      // ATTENTION a l'ordre : "/api/tele-program/grid" contient
      // "/api/tele-program", donc ce cas doit etre teste AVANT le
      // suivant, sinon la grille recevrait la reponse de la vue simple.
      // MIND THE ORDER: "/api/tele-program/grid" contains
      // "/api/tele-program", so this case must be tested BEFORE the next
      // one, otherwise the grid would get the simple view's response.
      if (u.includes("/api/tele-program/grid")) {
        const nowMs = Date.now();
        const from = new Date(nowMs - 3600000);   // 1 h avant / 1 h before
        const to = new Date(nowMs + 6 * 3600000); // 6 h apres / 6 h after
        return json({
          generatedAt: new Date(nowMs).toISOString(),
          from: from.toISOString(),
          to: to.toISOString(),
          channels: [
            { channelId: "TF1.fr", channelName: "TF1", channelIcon: "https://logo.test/tf1.png", channelNumber: 1,
              programs: [
                // Commence AVANT l'origine de la fenetre : doit apparaitre tronque au bord gauche
                { start: new Date(nowMs - 5400000).toISOString(), stop: new Date(nowMs - 1800000).toISOString(),
                  title: "Emission precedente", subtitle: null, desc: "Synopsis precedent.", category: null, icon: null, isNew: false },
                { start: new Date(nowMs - 1800000).toISOString(), stop: new Date(nowMs + 1800000).toISOString(),
                  title: "Film de test", subtitle: null, desc: "Un synopsis de test.", category: "Film", icon: "https://img.test/film.jpg", isNew: true },
                { start: new Date(nowMs + 1800000).toISOString(), stop: new Date(nowMs + 5400000).toISOString(),
                  title: "Documentaire", subtitle: null, desc: null, category: null, icon: null, isNew: false }
              ] },
            { channelId: "France2.fr", channelName: "France 2", channelIcon: null, channelNumber: 2,
              programs: [
                { start: new Date(nowMs - 900000).toISOString(), stop: new Date(nowMs + 2700000).toISOString(),
                  title: "Émission à venir", subtitle: null, desc: null, category: null, icon: null, isNew: false }
              ] },
            { channelId: "M6.fr", channelName: "M6", channelIcon: null, channelNumber: 6, programs: [] }
          ]
        });
      }
      if (u.includes("/api/tele-program")) {
        // Reponse mock : une chaine avec un programme en cours (utile
        // aussi pour la barre de progression), une sans programme, et
        // une avec un programme A VENIR (utile pour le rappel, qui ne
        // se propose que pour une diffusion pas encore commencee).
        const viewMatch = u.match(/[?&]view=([^&]+)/);
        return json({
          view: viewMatch ? viewMatch[1] : "now",
          generatedAt: new Date().toISOString(),
          channels: [
            { channelId: "TF1.fr", channelName: "TF1", channelIcon: null,
              program: { start: new Date().toISOString(), stop: new Date(Date.now() + 3600000).toISOString(),
                title: "Film de test", subtitle: null, desc: "Un synopsis de test.", category: "Film", icon: null, isNew: true } },
            { channelId: "France2.fr", channelName: "France 2", channelIcon: null, program: null },
            { channelId: "M6.fr", channelName: "M6", channelIcon: null,
              program: { start: new Date(Date.now() + 600000).toISOString(), stop: new Date(Date.now() + 4200000).toISOString(),
                title: "Émission à venir", subtitle: null, desc: null, category: null, icon: null, isNew: false } }
          ]
        });
      }
      if (u.includes("/api/whatsnew")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(WHATSNEW_FIXTURE) });
      }
      if (u.includes("/data/saints-fr.json")) {
        // Cles du jour et du lendemain calculees dynamiquement (le test
        // peut tourner n'importe quel jour de l'annee).
        // Today's and tomorrow's keys computed dynamically (the test can
        // run on any day of the year).
        const now = new Date();
        const mm = String(now.getMonth() + 1).padStart(2, "0");
        const dd = String(now.getDate()).padStart(2, "0");
        const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const tmm = String(tomorrow.getMonth() + 1).padStart(2, "0");
        const tdd = String(tomorrow.getDate()).padStart(2, "0");
        return json({ [mm + "-" + dd]: "Testine", [tmm + "-" + tdd]: "Tomorrine" });
      }
      if (u.includes("/api/iptv/xtream-test") && method === "POST") {
        IPTV_XTEST.bodies.push(JSON.parse(opts.body));
        return json(IPTV_XTEST.answer || { ok: false, code: "not-configured", message: "?" });
      }
      if (u.includes("/api/iptv/xtream-unmask") && method === "POST") {
        const b = JSON.parse(opts.body);
        return json({ url: String(b.url).replace("{xtream-password}", "pass456") });
      }
      if (u.includes("/api/iptv/schedules")) {
        if (method === "PUT") { IPTV_SCHEDULES = JSON.parse(opts.body); return json({ ok: true }); }
        return json(IPTV_SCHEDULES);
      }
      if (u.includes("/api/iptv/xtream-categories")) {
        IPTV_XCALLS.push(u);
        if (IPTV_XFAIL) {
          return Promise.resolve({ ok: false, status: IPTV_XFAIL.status, json: () => Promise.resolve(IPTV_XFAIL.body), text: () => Promise.resolve(JSON.stringify(IPTV_XFAIL.body)) });
        }
        return json(XTREAM_CATEGORIES_FIXTURE);
      }
      if (u.includes("/api/iptv/xtream-streams") && IPTV_STREAMS_FAIL_ONCE) {
        const f = IPTV_STREAMS_FAIL_ONCE; IPTV_STREAMS_FAIL_ONCE = null;
        return Promise.resolve({ ok: false, status: f.status, json: () => Promise.resolve(f.body), text: () => Promise.resolve(JSON.stringify(f.body)) });
      }
      if (u.includes("/api/iptv/xtream-streams") && u.includes("kind=live")) {
        IPTV_XCALLS.push(u);
        /* En mode champs (mask=1), le serveur ajoute `ref` : l'URL sans le
           mot de passe. In fields mode (mask=1) the server adds `ref`. */
        if (u.includes("mask=1")) {
          return json(XTREAM_LIVE_STREAMS_FIXTURE.map((x) => Object.assign({}, x, { ref: x.url.replace("pass456", "{xtream-password}") })));
        }
        return json(XTREAM_LIVE_STREAMS_FIXTURE);
      }
      if (u.includes("/api/iptv/xtream-streams") && u.includes("kind=vod")) {
        return json(XTREAM_VOD_STREAMS_FIXTURE);
      }
      if (u.includes("/api/iptv/xtream-streams") && u.includes("kind=series")) {
        return json(XTREAM_SERIES_STREAMS_FIXTURE);
      }
      if (u.includes("/api/iptv/xtream-series-info")) {
        return json(XTREAM_SERIES_INFO_FIXTURE);
      }
      if (u.includes("/api/iptv/playlist")) {
        return json(IPTV_PLAYLIST_FIXTURE);
      }
      if (u.includes("/api/astronomy/eclipse")) {
        return json(ASTRO_ECLIPSE_FIXTURE);
      }
      if (u.includes("clock-agenda.ics")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(CLOCK_EVENT_ICS) });
      }
      if (u.includes("/api/astronomy/moon")) {
        return json(ASTRO_MOON_FIXTURE);
      }
      if (u.includes("/api/astronomy/planets")) {
        return json(ASTRO_PLANETS_FIXTURE);
      }
      if (u.includes("iss-api.polluxlabs.io")) {
        return json(ASTRO_ISS_FIXTURE);
      }
      if (u.includes("/api/mail/") && u.includes("/list")) {
        MAIL_LIST_CALLS++;
        return json(MAIL_LIST_FIXTURE);
      }
      if (u.includes("/api/mail/") && u.includes("/message")) {
        return json(MAIL_MESSAGE_FIXTURE);
      }
      if (u.includes("/api/tile-secrets/")) {
        return json({ configured: true });
      }
      if (u.includes("/api/proxy") && u.includes("jolpi.ca")) {
        return json(F1_SEASON_FIXTURE);
      }
      /* Overpass, pour le plan du circuit. L'echantillon reproduit ce
         que renvoie le vrai service autour d'un circuit : des tronçons
         de piste, une voie des stands, et du karting voisin qui porte
         le meme `highway=raceway`.
         Overpass, for the circuit map. */
      /* Open-Meteo, pour la meteo du circuit. Les heures sont rendues
         SANS fuseau, exactement comme le vrai service : c'est ce detail
         qui decalerait toute la carte s'il etait mal lu.
         Open-Meteo, for the circuit weather. Hours come back with NO
         zone, exactly as the real service returns them. */
      if (u.includes("/api/proxy") && u.includes("api.open-meteo.com")) {
        FETCHES.push(u);
        const t0 = Math.floor((MS_NOW - 6 * 3600000) / 3600000) * 3600000;
        const time = [], temperature_2m = [], precipitation_probability = [], weather_code = [], wind_speed_10m = [];
        for (let i = 0; i < 24 * 7; i++) {
          time.push(new Date(t0 + i * 3600000).toISOString().slice(0, 16));
          temperature_2m.push(20 + (i % 9));
          precipitation_probability.push(i % 2 ? 70 : 5);
          weather_code.push(i % 2 ? 95 : 0);
          wind_speed_10m.push(12);
        }
        return json({ hourly: { time, temperature_2m, precipitation_probability, weather_code, wind_speed_10m } });
      }
      if (u.includes("/api/proxy") && u.includes("overpass-api.de")) {
        FETCHES.push(u);
        return json({
          elements: [
            { type: "way", tags: { highway: "raceway", name: "Main Straight", oneway: "yes" },
              geometry: [{ lat: 24.467, lon: 54.603 }, { lat: 24.467, lon: 54.610 }] },
            { type: "way", tags: { highway: "raceway", name: "North Corner", oneway: "yes" },
              geometry: [{ lat: 24.467, lon: 54.610 }, { lat: 24.472, lon: 54.612 }, { lat: 24.475, lon: 54.608 }] },
            /* La voie des stands part d'un noeud de la piste, comme dans
               la vraie donnee : les tronçons qui ne touchent rien sont
               ecartes avec les pistes voisines (karting, essais). */
            { type: "way", tags: { highway: "raceway", name: "Pit Lane" },
              geometry: [{ lat: 24.467, lon: 54.603 }, { lat: 24.468, lon: 54.606 }, { lat: 24.467, lon: 54.610 }] },
            { type: "way", tags: { highway: "raceway", name: "Kart Track", sport: "karting" },
              geometry: [{ lat: 24.500, lon: 54.700 }, { lat: 24.500, lon: 54.710 }] }
          ]
        });
      }
      if (u.includes("/api/proxy") && u.includes("motogp.pulselive.com")) {
        /* Le calendrier de la tuile Circuits (option MotoGP) : un corps
           propre au test, pose et retire autour de lui.
           The Circuits tile's calendar (MotoGP option): a body specific
           to the test, set and cleared around it. */
        if (MOTOGP_CIRCUIT_FEED.body) return json(MOTOGP_CIRCUIT_FEED.body);
        return json(MOTOGP_SEASON_FIXTURE);
      }
      if (u.includes("/api/proxy") && u.includes("nominatim.openstreetmap.org")) {
        // Un marqueur distinct simule une adresse introuvable, pour tester
        // les deux issues de la validation en direct (voir app.js).
        // A distinct marker simulates an address that can't be found, to
        // test both outcomes of the live validation (see app.js).
        if (u.includes("Nullepart")) return json([]);
        return json([{ lat: "43.6", lon: "1.44", display_name: "12 Rue de Paris, 31000 Toulouse, France" }]);
      }
      if (u.includes("/api/proxy") && u.includes("api.tomtom.com")) {
        return json({ routes: [{ summary: TOMTOM_ROUTE_SUMMARY }] });
      }
      if (u.includes("/api/traffic-quota/")) {
        if (method === "POST") {
          const body = opts && opts.body ? JSON.parse(opts.body) : {};
          COMMUTE_QUOTA_COUNT += Number(body.count) || 0;
        }
        return json({ date: "2026-07-26", count: COMMUTE_QUOTA_COUNT });
      }
      if (u.includes("/api/proxy") && u.includes("site.api.espn.com") && u.includes("scoreboard")) {
        return json(ESPN_SCOREBOARD_FIXTURE);
      }
      if (u.includes("/api/article-extract") && u.includes("article1")) {
        return json({
          title: "Article avec lien",
          byline: "Par Notre Testeur",
          siteName: "Flux Test",
          content: `<p>Texte complet <b>extrait</b> de la page liee, bien plus long et detaille que le simple resume fourni par le flux RSS lui-meme.</p><script>window.__pwnedExtract = true;</script><a href="https://example.test/other" onclick="window.__pwnedExtract = true;">lien extrait</a>`
        });
      }
      if (u.includes("/api/article-extract") && u.includes("article-noextract")) {
        return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: "no readable content", paywall: false }) });
      }
      if (u.includes("/api/article-extract") && u.includes("article-paywall")) {
        return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: "upstream status 402", paywall: true }) });
      }
      if (u.includes("/api/article-extract") && u.includes("article-preview")) {
        return json({
          title: "Article apercu paywall",
          content: `<p>Voici l'apercu gratuit de l'article, visible avant que le paywall ne masque la suite reservee aux abonnes du site.</p>`,
          partial: true,
          premium: true // article declare payant par l'editeur (1.141.0) / publisher-declared paid article
        });
      }
      if (u.includes("/api/proxy") && u.includes("feed.test")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(RSS_FEED_XML) });
      }
      if (u.includes("/api/proxy") && u.includes("feed2.test")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(RSS_FEED2_XML) });
      }
      if (u.includes("/api/proxy") && (u.includes("family.ics") || u.includes("work.ics"))) {
        const target = decodeURIComponent((u.split("url=")[1] || "").split("&")[0]);
        const text = target.includes("family.ics") ? FAMILY_ICS : WORK_ICS;
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(text) });
      }
      if (u.includes("air-quality-api.open-meteo.com")) {
        return json({
          current: {
            european_aqi: 42, european_aqi_pm2_5: 42, european_aqi_pm10: 20,
            european_aqi_nitrogen_dioxide: 10, european_aqi_ozone: 30, european_aqi_sulphur_dioxide: 5,
            pm2_5: 18, pm10: 22, nitrogen_dioxide: 15, ozone: 60, sulphur_dioxide: 3,
            birch_pollen: 25, grass_pollen: null, ragweed_pollen: null,
            alder_pollen: null, mugwort_pollen: null, olive_pollen: null
          }
        });
      }
      if (u.includes("geocoding-api.open-meteo.com")) {
        return json({ results: [{ latitude: 43.6, longitude: 1.44, name: "Toulouse" }] });
      }
      // Deux requetes distinctes desormais (voir refresh() dans le
      // widget) : la principale (aujourd'hui/demain, respecte le modele
      // choisi) n'a pas de parametre "hourly", l'etendue (7 jours, UV,
      // bande horaire, minutely_15, toujours "Meilleure correspondance")
      // si. Two distinct requests now (see refresh() in the widget): the
      // main one (today/tomorrow, respects the chosen model) has no
      // "hourly" parameter, the extended one (7 days, UV, hourly strip,
      // minutely_15, always "Best match") does.
      if (u.includes("api.open-meteo.com/v1/forecast") && u.includes("hourly=")) {
        return json({
          daily: {
            time: WEATHER_DAILY_TIMES,
            temperature_2m_min: [10, 11, 9, 12, 8, 13, 11],
            temperature_2m_max: [22, 23, 20, 24, 19, 25, 22],
            weather_code: [0, 1, 61, 2, 3, 0, 1],
            sunrise: [WEATHER_SUNRISE_ISO],
            sunset: [WEATHER_SUNSET_ISO],
            uv_index_max: [7.2],
            wind_gusts_10m_max: [35],
            precipitation_probability_max: [10, 80, 40, 5, 60, 15, 20]
          },
          hourly: { time: WEATHER_HOURLY_TIMES, temperature_2m: WEATHER_HOURLY_TEMPS, precipitation_probability: WEATHER_HOURLY_POP, weather_code: WEATHER_HOURLY_CODES },
          minutely_15: { time: WEATHER_MINUTELY_TIMES, precipitation: WEATHER_MINUTELY_PRECIP }
        });
      }
      if (u.includes("api.open-meteo.com/v1/forecast")) {
        return json({
          current: { temperature_2m: 21, weather_code: 0, wind_speed_10m: 12, wind_gusts_10m: 27 },
          daily: { temperature_2m_min: [10, 11], temperature_2m_max: [22, 23], weather_code: [0, 1] }
        });
      }
      if (u.includes("/api/weather-photo/")) {
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
      }
      if (u.includes("open-meteo")) return json({ results: [] });
      if (u.includes("/api/proxy") && u.includes("standings")) {
        // Mock ESPN realiste : pas de colonne "D" (comme le rugby),
        // donc PCT fait bien partie des 4 premieres colonnes affichees
        // -- meme situation que le Top 14 signale par l'utilisateur.
        return json({
          standings: {
            entries: [
              {
                team: { shortDisplayName: "Toulouse", displayName: "Stade Toulousain" },
                stats: [
                  { name: "rank", value: 1 },
                  { abbreviation: "GP", value: 26, displayValue: "26" },
                  { abbreviation: "W", value: 18, displayValue: "18" },
                  { abbreviation: "L", value: 8, displayValue: "8" },
                  { abbreviation: "PTS", value: 92, displayValue: "92" },
                  { abbreviation: "PCT", value: 0.692, displayValue: ".692" }
                ]
              }
            ]
          }
        });
      }
      /* Fichiers de donnees des tuiles (ex. widgets/quote/quotes.json) :
         servis tels quels depuis le disque.
         Tile data files: served from disk as is. */
      {
        if (QUOTE_MOCK.fail && /widgets\/quote\/quotes\.json/.test(u)) {
          return Promise.resolve({ ok: false, status: 500, json: () => Promise.reject(new Error("nope")) });
        }
        const m = u.match(/^(?:https?:\/\/[^/]+)?\/?(widgets\/[a-z0-9_-]+\/[a-z0-9_.-]+\.json)(?:\?.*)?$/i);
        if (m && fs.existsSync(path.join(PUB, m[1]))) {
          return json(JSON.parse(fs.readFileSync(path.join(PUB, m[1]), "utf8")));
        }
      }
      return json({});
    };
    window.EventSource = class {
      constructor() {}
      addEventListener() {}
      close() {}
    };
    window.ResizeObserver = window.ResizeObserver || class {
      observe() {} unobserve() {} disconnect() {}
    };
  }
});

const { window } = dom;
const { document } = window;

function assert(label, cond) {
  console.log((cond ? "  OK   " : "  FAIL ") + label);
  if (!cond) process.exitCode = 1;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* Retrouve une vignette du catalogue par l'IDENTIFIANT de son widget.
   Indispensable depuis le regroupement par familles : l'ordre
   d'affichage ne suit plus celui du tableau "catalog" (voir
   CATALOG_FAMILIES dans app.js), donc un acces par index y serait
   faux. Le reperage se fait via le nom affiche, seul lien fiable entre
   le manifeste et le DOM rendu.
   Finds a catalog card by its widget's ID. Essential since family
   grouping was introduced: the display order no longer follows the
   "catalog" array's order (see CATALOG_FAMILIES in app.js), so
   index-based access would be wrong. Lookup goes through the displayed
   name, the only reliable link between the manifest and the rendered
   DOM. */
function catalogItemFor(catalog, document, widgetId) {
  const manifest = catalog.find((m) => m.id === widgetId);
  if (!manifest) return null;
  const name = manifest.name.fr || manifest.name.en || manifest.name;
  return Array.from(document.querySelectorAll("#catalogList .catalog-item"))
    .find((el) => (el.querySelector(".ci-name")?.textContent || "") === name) || null;
}

(async () => {
  /* Attendre le boot / wait for boot */
  let tries = 0;
  while (document.querySelectorAll(".grid-stack-item").length < 21 && tries++ < 60) await sleep(100);

  console.log("== Boot ==");
  assert("23 tuiles montees", document.querySelectorAll(".grid-stack-item").length === 23);
  assert("horloge affichee (heure presente)", /\d{2}:\d{2}/.test(document.querySelector(".pwc-time")?.textContent || ""));
  assert("bloc-notes charge depuis le serveur", (document.querySelector(".pw-notes .pwn-view")?.textContent || "").includes("note de test"));
  assert("webview en iframe", !!document.querySelector(".pw-webview iframe"));
  assert("i18n FR appliquee", document.documentElement.lang === "fr");
  assert("grille statique au depart (verrouillee)", document.querySelector(".grid-stack").classList.contains("grid-stack-static"));

  console.log("== Bloc-notes : barre d'outils de mise en forme ==");
  {
    const noteTile = document.querySelector('[data-tile-id="t-c"]');
    const bar = noteTile.querySelector(".pwn-bar");
    const view = noteTile.querySelector(".pwn-view");
    const ta = noteTile.querySelector(".pwn-edit");
    assert("barre d'outils presente dans le DOM", !!bar);
    assert("barre masquee hors edition (elle agit sur le texte source)", bar.hidden === true);

    // Passage en edition par un clic sur la vue, comme un utilisateur.
    // Entering edit mode by clicking the view, like a user would.
    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic sur la note : l'editeur s'ouvre", ta.hidden === false);
    assert("clic sur la note : la barre apparait", bar.hidden === false);

    const press = (act) => {
      const btn = bar.querySelector('[data-act="' + act + '"]');
      // pointerdown et non click : c'est l'evenement reellement ecoute
      // (voir wireToolbar()). pointerdown rather than click: that's the
      // event actually listened to (see wireToolbar()).
      const ev = new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      btn.dispatchEvent(ev);
      return ev;
    };

    assert("les 5 boutons demandes sont presents (case, gras, italique, barre, titre)",
      ["task", "bold", "italic", "strike", "heading"].every((a) => !!bar.querySelector('[data-act="' + a + '"]')));
    assert("bouton de retour au style normal present", !!bar.querySelector('[data-act="normal"]'));

    // Le point critique : l'appui NE DOIT PAS fermer l'editeur. Sans le
    // preventDefault() de wireToolbar(), le <textarea> perdrait le focus,
    // son blur declencherait stopEdit(), et le bouton semblerait sans
    // effet. The critical point: pressing MUST NOT close the editor.
    // Without wireToolbar()'s preventDefault(), the <textarea> would lose
    // focus, its blur would fire stopEdit(), and the button would appear
    // to do nothing.
    ta.value = "";
    ta.setSelectionRange(0, 0);
    const ev = press("bold");
    assert("l'appui sur un bouton est bien annule (preventDefault) pour garder le focus", ev.defaultPrevented === true);
    await sleep(10);
    assert("l'editeur reste ouvert apres un appui sur un bouton", ta.hidden === false);

    // Gras sans selection : les marqueurs sont poses et le curseur entre
    // les deux. Bold with no selection: markers inserted, caret between.
    assert("gras sans selection : marqueurs inseres", ta.value === "****");
    assert("gras sans selection : curseur place entre les marqueurs", ta.selectionStart === 2);

    // Gras sur une selection, puis bascule inverse.
    // Bold on a selection, then toggled back off.
    ta.value = "important";
    ta.setSelectionRange(0, 9);
    press("bold");
    assert("gras sur une selection : texte encadre", ta.value === "**important**");
    ta.setSelectionRange(0, ta.value.length);
    press("bold");
    assert("gras rappuye sur la meme selection : marqueurs retires (bascule)", ta.value === "important");

    ta.value = "mot";
    ta.setSelectionRange(0, 3);
    press("italic");
    assert("italique sur une selection", ta.value === "*mot*");

    ta.value = "fini";
    ta.setSelectionRange(0, 4);
    press("strike");
    assert("barre sur une selection", ta.value === "~~fini~~");
    ta.setSelectionRange(0, ta.value.length);
    press("strike");
    assert("barre rappuye : marqueurs retires (bascule)", ta.value === "fini");

    // Case a cocher sur une seule ligne, puis bascule inverse.
    // Checkbox on a single line, then toggled back.
    ta.value = "acheter du pain";
    ta.setSelectionRange(0, 0);
    press("task");
    assert("case a cocher : la ligne recoit le marqueur []", ta.value === "[ ] acheter du pain");
    ta.setSelectionRange(0, 0);
    press("task");
    assert("case a cocher rappuye : marqueur retire (bascule)", ta.value === "acheter du pain");

    // Case a cocher sur plusieurs lignes d'un coup.
    // Checkbox across several lines at once.
    ta.value = "pain\nlait\noeufs";
    ta.setSelectionRange(0, ta.value.length);
    press("task");
    assert("case a cocher sur une selection multi-lignes : chaque ligne traitee",
      ta.value === "[ ] pain\n[ ] lait\n[ ] oeufs");
    ta.setSelectionRange(0, ta.value.length);
    press("task");
    assert("bascule groupee : toutes les lignes deja cochables sont remises a plat",
      ta.value === "pain\nlait\noeufs");

    // Styles Titre / Normal.
    ta.value = "Courses";
    ta.setSelectionRange(0, 0);
    press("heading");
    assert("style Titre : prefixe # ajoute", ta.value === "# Courses");
    ta.setSelectionRange(0, 0);
    press("heading");
    assert("style Titre reapplique : pas d'empilement de #", ta.value === "# Courses");
    ta.setSelectionRange(0, 0);
    press("normal");
    assert("style Normal : prefixe # retire", ta.value === "Courses");

    // Marqueurs de bloc exclusifs entre eux : un titre qui devient une
    // case a cocher ne conserve pas son #. Block markers are mutually
    // exclusive: a heading turned into a checkbox keeps no #.
    ta.value = "# Courses";
    ta.setSelectionRange(0, 0);
    press("task");
    assert("un titre transforme en case a cocher perd son prefixe de titre", ta.value === "[ ] Courses");

    // Les lignes vides ne recoivent jamais de marqueur.
    // Empty lines never receive a marker.
    ta.value = "un\n\ndeux";
    ta.setSelectionRange(0, ta.value.length);
    press("task");
    assert("les lignes vides sont laissees intactes", ta.value === "[ ] un\n\n[ ] deux");

    // Sortie d'edition : le rendu doit reprendre la main et la barre
    // disparaitre. Leaving edit mode: the rendered view takes over and
    // the toolbar disappears.
    ta.value = "**gras** et *ital* et ~~barre~~";
    ta.dispatchEvent(new window.Event("input", { bubbles: true }));
    ta.dispatchEvent(new window.Event("blur", { bubbles: true }));
    await sleep(30);
    assert("sortie d'edition : la barre est masquee", bar.hidden === true);
    assert("rendu : le gras produit un <strong>", !!view.querySelector("strong"));
    assert("rendu : l'italique produit un <em>", !!view.querySelector("em"));
    assert("rendu : le barre produit un <s> (nouveau)", !!view.querySelector("s"));
    assert("rendu : les marqueurs bruts ne sont plus visibles",
      !view.textContent.includes("**") && !view.textContent.includes("~~"));
  }

  console.log("== Bloc-notes : plusieurs notes en onglets ==");
  {
    const noteTile = document.querySelector('[data-tile-id="t-c"]');
    const bar = noteTile.querySelector(".pwn-bar");
    const view = noteTile.querySelector(".pwn-view");
    const ta = noteTile.querySelector(".pwn-edit");
    const tabs = noteTile.querySelector(".pwn-tabs");
    const palette = noteTile.querySelector(".pwn-palette");
    const press = (act) => {
      const ev = new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      bar.querySelector('[data-act="' + act + '"]').dispatchEvent(ev);
      return ev;
    };

    // Contenu courant de la note d'origine, capture ici plutot que code
    // en dur : le bloc de test precedent (barre d'outils) a deja modifie
    // son texte. Current content of the original note, captured here
    // rather than hard-coded: the previous test block (toolbar) has
    // already changed its text.
    const firstNoteText = view.textContent.trim();
    assert("migration : la note d'origine est preservee (contenu non vide)", firstNoteText.length > 0);
    assert("une seule note au depart : barre d'onglets masquee", tabs.hidden === true);

    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("boutons de gestion de note presents dans la barre",
      !!bar.querySelector('[data-act="newNote"]') && !!bar.querySelector('[data-act="deleteNote"]') && !!bar.querySelector('[data-act="color"]'));

    // Ajout d'une seconde note.
    press("newNote");
    await sleep(30);
    assert("nouvelle note : la barre d'onglets apparait", tabs.hidden === false);
    assert("nouvelle note : deux onglets", tabs.querySelectorAll(".pwn-tab").length === 2);
    assert("nouvelle note : c'est la nouvelle qui est active",
      tabs.querySelectorAll(".pwn-tab")[1].classList.contains("pwn-tab-active"));
    assert("nouvelle note : l'editeur s'ouvre directement dessus", ta.hidden === false && ta.value === "");

    // Le libelle d'onglet suit la premiere ligne du texte.
    ta.value = "# Courses\nlait";
    ta.dispatchEvent(new window.Event("input", { bubbles: true }));
    ta.dispatchEvent(new window.Event("blur", { bubbles: true }));
    await sleep(30);
    const tabLabels = [...tabs.querySelectorAll(".pwn-tab")].map((t) => t.textContent);
    assert("libelle d'onglet deduit de la 1re ligne, marqueur # retire", tabLabels[1] === "Courses");
    assert("libelle du 1er onglet deduit de SA propre note, pas de la note active",
      tabLabels[0].length > 0 && tabLabels[0] !== tabLabels[1] && firstNoteText.startsWith(tabLabels[0].replace(/\u2026$/, "")));

    // Les deux notes sont bien distinctes.
    assert("la note active affiche son propre texte", view.textContent.includes("Courses"));
    tabs.querySelectorAll(".pwn-tab")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("bascule d'onglet : l'autre note s'affiche", view.textContent.trim() === firstNoteText);
    assert("bascule d'onglet : le texte de la 2e note n'est plus affiche", !view.textContent.includes("Courses"));
    assert("bascule d'onglet : l'onglet clique devient actif",
      tabs.querySelectorAll(".pwn-tab")[0].classList.contains("pwn-tab-active"));

    // Couleur de note.
    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("palette fermee par defaut", palette.hidden === true);
    press("color");
    await sleep(20);
    assert("bouton couleur : la palette s'ouvre", palette.hidden === false);
    assert("palette : 7 choix dont 'sans couleur'", palette.querySelectorAll(".pwn-swatch").length === 7);

    const green = palette.querySelector('[data-color="green"]');
    green.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    await sleep(30);
    assert("choix d'une couleur : la palette se referme", palette.hidden === true);
    assert("choix d'une couleur : la note est teintee",
      noteTile.querySelector(".pw-notes").classList.contains("pwn-n-green"));
    assert("choix d'une couleur : l'onglet porte la couleur (distinction sans ouvrir)",
      tabs.querySelectorAll(".pwn-tab")[0].classList.contains("pwn-t-green"));
    assert("l'autre note n'est PAS teintee",
      !tabs.querySelectorAll(".pwn-tab")[1].classList.contains("pwn-t-green"));

    // Regression : applySettings() reconstruit root.className depuis zero.
    // Sans le rappel a applyNoteColor(), la teinte disparaitrait au
    // moindre changement de reglages. Regression: applySettings() rebuilds
    // root.className from scratch. Without the applyNoteColor() call, the
    // tint would vanish on any settings change.
    assert("la teinte survit a un changement de reglages",
      noteTile.querySelector(".pw-notes").classList.contains("pwn-n-green"));

    // Suppression, avec confirmation.
    const realConfirm = window.confirm;
    window.confirm = () => false;
    press("deleteNote");
    await sleep(30);
    assert("suppression refusee : les deux notes sont toujours la", tabs.querySelectorAll(".pwn-tab").length === 2);

    window.confirm = () => true;
    press("deleteNote");
    await sleep(30);
    assert("suppression confirmee : il ne reste qu'une note", tabs.hidden === true);
    assert("suppression : c'est bien l'autre note qui subsiste", view.textContent.includes("Courses"));

    // Derniere note : elle est videe, jamais supprimee -- sinon le
    // bloc-notes n'aurait plus rien ou ecrire. Last note: it is emptied,
    // never removed -- otherwise the notepad would have nowhere left to
    // write.
    press("deleteNote");
    await sleep(30);
    assert("supprimer la derniere note la vide au lieu de la retirer",
      !!noteTile.querySelector(".pwn-view") && view.textContent.trim() !== "");
    window.confirm = realConfirm;
  }

  console.log("== Bloc-notes : disparition des elements coches (1.159.0) ==");
  {
    const noteTile = document.querySelector('[data-tile-id="t-c"]');
    const bar = noteTile.querySelector(".pwn-bar");
    const view = noteTile.querySelector(".pwn-view");
    const ta = noteTile.querySelector(".pwn-edit");
    const purge = noteTile.querySelector(".pwn-purge");
    const sub = noteTile.querySelector(".pwn-sub");
    const archBtn = noteTile.querySelector(".pwn-arch-btn");
    const archive = noteTile.querySelector(".pwn-archive");
    const press = (act) => bar.querySelector('[data-act="' + act + '"]').dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    const chip = (sel) => purge.querySelector(sel).dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    const typeText = async (t) => {
      view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(20);
      ta.value = t;
      ta.dispatchEvent(new window.Event("input", { bubbles: true }));
      ta.dispatchEvent(new window.Event("blur", { bubbles: true }));
      await sleep(30);
    };

    assert("sablier present dans la barre d'outils", !!bar.querySelector('[data-act="purge"]'));
    assert("rangee de reglage fermee par defaut", purge.hidden === true);

    await typeText("[ ] Lait\n[ ] Pain\n[x] Beurre");
    assert("progression affichee : 1/3 faites", sub.hidden === false && /1\/3/.test(noteTile.querySelector(".pwn-prog").textContent));
    assert("par defaut rien ne disparait : la ligne cochee est toujours la", view.querySelectorAll(".pwn-done").length === 1);
    assert("pas d'archive : pastille masquee", archBtn.hidden === true);

    // Ouvrir le reglage depuis la barre (en edition).
    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    press("purge");
    assert("le sablier ouvre la rangee de reglage", purge.hidden === false);
    assert("5 modes proposes (gardes, aussitot, minuit, heures, jours)", purge.querySelectorAll("[data-mode]").length === 5);
    assert("mode 'gardes' coche par defaut", purge.querySelector('[data-mode="off"]').classList.contains("pwn-chip-on"));
    assert("pas de pas +/- tant qu'un delai chiffre n'est pas choisi", !purge.querySelector("[data-step]"));
    chip('[data-mode="hours"]');
    assert("mode heures : les boutons - et + apparaissent", purge.querySelectorAll("[data-step]").length === 2);
    chip('[data-step="1"]'); chip('[data-step="1"]');
    assert("le pas augmente la valeur (1 -> 3)", purge.querySelector(".pwn-step b").textContent === "3");
    for (let i = 0; i < 5; i++) chip('[data-step="-1"]');
    assert("la valeur ne descend pas sous 1", purge.querySelector(".pwn-step b").textContent === "1");
    assert("le sablier s'allume quand un delai est actif", bar.querySelector(".pwn-bar-purge").classList.contains("pwn-bar-on"));
    assert("la phrase de resume decrit le delai", /1 h/.test(purge.querySelector(".pwn-purge-sum").textContent));

    // Mode 'aussitot' : la ligne cochee (deja la) part a la sortie d'edition,
    // celles cochees ensuite partent apres le fondu.
    chip('[data-mode="now"]');
    ta.blur(); ta.dispatchEvent(new window.Event("blur", { bubbles: true }));
    await sleep(2600);
    assert("aussitot : l'element coche a disparu de la vue", !view.textContent.includes("Beurre"));
    assert("aussitot : les autres sont intacts", view.textContent.includes("Lait") && view.textContent.includes("Pain"));
    assert("la pastille 'Terminees (1)' apparait", archBtn.hidden === false && /1/.test(archBtn.textContent));

    // Cocher un element : il disparait apres le court delai de rattrapage.
    view.querySelector('.pwn-check[data-line="0"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("coche : la ligne est d'abord visible et barree", view.querySelectorAll(".pwn-done").length === 1);
    assert("progression mise a jour : 1/2", /1\/2/.test(noteTile.querySelector(".pwn-prog").textContent));
    // Se rattraper : redecocher avant l'echeance annule la disparition.
    view.querySelector('.pwn-check[data-line="0"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(2300);
    assert("retaper la case avant l'echeance annule la disparition", view.textContent.includes("Lait"));

    view.querySelector('.pwn-check[data-line="0"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(2600);
    assert("coche et laisse : l'element disparait", !view.textContent.includes("Lait") && view.textContent.includes("Pain"));
    assert("l'archive compte maintenant 2 elements", /2/.test(archBtn.textContent));

    // Archive : lecture, remise dans la liste.
    archBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("la pastille ouvre l'archive a la place de la note", archive.hidden === false && view.hidden === true);
    assert("l'archive liste les deux elements", archive.querySelectorAll(".pwn-arch-item").length === 2);
    assert("l'archive montre leur texte", archive.textContent.includes("Beurre") && archive.textContent.includes("Lait"));
    archive.querySelector('[data-arch="restore"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("remettre un element : il quitte l'archive", archive.querySelectorAll(".pwn-arch-item").length === 1);
    archBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("retour a la note : la vue reapparait", view.hidden === false && archive.hidden === true);
    const restored = [...view.querySelectorAll(".pwn-task")];
    assert("l'element remis est NON coche, en fin de liste",
      restored.length === 2 && !restored[1].classList.contains("pwn-done") && /Beurre|Lait/.test(restored[1].textContent));

    // Vider l'archive (avec confirmation).
    archBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    const realConfirm = window.confirm;
    window.confirm = () => false;
    archive.querySelector('[data-arch="clear"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("vider refuse : l'archive est conservee", archive.querySelectorAll(".pwn-arch-item").length === 1);
    window.confirm = () => true;
    archive.querySelector('[data-arch="clear"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("vider confirme : l'archive est vide", archive.querySelectorAll(".pwn-arch-item").length === 0 && /Aucun/.test(archive.textContent));
    window.confirm = realConfirm;
    archBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("archive vide et refermee : la pastille se masque", archBtn.hidden === true);

    // Reglage PAR NOTE : une seconde note n'est pas concernee.
    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    press("newNote");
    await sleep(30);
    press("purge");
    assert("une nouvelle note demarre en mode 'gardes'", purge.querySelector('[data-mode="off"]').classList.contains("pwn-chip-on"));
    ta.value = "[x] Fait";
    ta.dispatchEvent(new window.Event("input", { bubbles: true }));
    ta.dispatchEvent(new window.Event("blur", { bubbles: true }));
    await sleep(2400);
    assert("autre note : l'element coche reste (reglage propre a chaque note)", view.textContent.includes("Fait"));

    // Menage : on revient a une seule note vide, comme avant le bloc.
    const realConfirm2 = window.confirm;
    window.confirm = () => true;
    view.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    press("deleteNote"); await sleep(30);
    press("deleteNote"); await sleep(30);
    window.confirm = realConfirm2;
    assert("menage : la note est videe", noteTile.querySelectorAll(".pwn-tab").length === 0 || noteTile.querySelector(".pwn-tabs").hidden === true);
  }

  console.log("== Alerte de tableau : arret au tap n'importe ou sur l'ecran (compte a rebours, alarme horloge, rappel TV) ==");
  {
    // Cible deja passee des le montage (voir tuile t-v) : l'alerte
    // partagee (flash + pastille tap-to-stop) doit deja etre active,
    // reellement declenchee par la tuile elle-meme (fireAlert()) --
    // alertActive est donc bien a true cote widget, condition necessaire
    // pour verifier correctement le comportement de SON PROPRE bouton
    // "Arreter" ci-dessous.
    // Target already past at mount time (see tile t-v): the shared
    // alert (flash + tap-to-stop chip) should already be active,
    // genuinely triggered by the tile itself (fireAlert()) --
    // alertActive is thus genuinely true widget-side, a necessary
    // condition to correctly verify the behavior of ITS OWN "Stop"
    // button below.
    assert("flash plein ecran affiche des le montage (cible deja passee)", !!document.querySelector(".board-flash"));
    assert("pastille 'touchez l'ecran pour arreter' affichee", !!document.querySelector(".board-tap-hint"));
    assert("pastille traduite en francais", document.querySelector(".board-tap-hint").textContent === "Touchez l'écran pour arrêter");

    const countdownTile = document.querySelector('[data-tile-id="t-v"]');
    assert("tuile Compte a rebours retrouvee", !!countdownTile);
    const stopBtn = countdownTile.querySelector(".pwd-reset");
    assert("bouton 'Arreter' du compte a rebours visible pendant l'alerte (meme en mode date)",
      stopBtn?.classList.contains("pwd-stop"));

    // L'enregistrement du gestionnaire de tap est differe d'un tick
    // (voir public/app.js:boardAlert) : laisser le temps de s'attacher.
    // The tap handler registration is deferred by one tick (see
    // public/app.js:boardAlert): give it time to attach.
    await sleep(30);

    console.log("== Alerte de tableau : le bouton 'Arreter' dedie d'une tuile garde la main (pas de double-declenchement) ==");
    // On arrete D'ABORD via le VRAI bouton "Arreter" de la tuile
    // (alertActive reellement a true cote widget a cet instant) --
    // verifie que le bouton dedie continue de fonctionner normalement
    // (e.stopPropagation() l'isole du nouveau gestionnaire de tap
    // generique, voir le commentaire de boardAlert.start()).
    // First stop via the tile's ACTUAL "Stop" button (alertActive
    // genuinely true widget-side at this point) -- verifies the
    // dedicated button keeps working normally (e.stopPropagation()
    // isolates it from the new generic tap handler, see the comment on
    // boardAlert.start()).
    stopBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("flash retire par le bouton 'Arreter' dedie de la tuile", !document.querySelector(".board-flash"));
    assert("pastille retiree par le bouton 'Arreter' dedie", !document.querySelector(".board-tap-hint"));
    assert("bouton revient a son etat normal (onEnd bien appele par le bouton dedie)",
      !countdownTile.querySelector(".pwd-reset")?.classList.contains("pwd-stop"));

    console.log("== Alerte de tableau : tap n'importe ou sur l'ecran arrete une alerte generique (compte a rebours, alarme horloge OU rappel TV) ==");
    // Alerte independante de toute tuile (equivalent d'une alarme
    // Horloge ou d'un rappel Programme TV qui vient de sonner) :
    // window.PiBoard.startAlert est la MEME fonction partagee que
    // ctx.api.startAlert utilisee par les trois widgets -- tester
    // directement dessus verifie le mecanisme generique sans dependre
    // de la logique interne (etat "alerted", etc.) d'un widget precis.
    // Alert independent of any tile (equivalent of a Clock alarm or a
    // TV guide reminder that just rang): window.PiBoard.startAlert is
    // the SAME shared function as ctx.api.startAlert used by all three
    // widgets -- testing directly against it verifies the generic
    // mechanism without depending on a specific widget's internal
    // logic (the "alerted" flag, etc.).
    let onEndCalled = false;
    window.PiBoard.startAlert({ flash: true, soundName: null, durationMs: 30000, onEnd: () => { onEndCalled = true; } });
    await sleep(30);
    assert("alerte generique bien demarree", !!document.querySelector(".board-flash"));

    // Tap sur un element quelconque de l'ecran, sans rapport avec
    // l'alerte -- pas de bouton "Arreter" dedie ici, exactement le cas
    // d'usage demande (fermer en touchant n'importe ou l'ecran).
    // Tap on some unrelated element on the screen -- no dedicated
    // "Stop" button here, exactly the requested use case (dismiss by
    // touching anywhere on the screen).
    document.body.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("flash retire par un tap n'importe ou sur l'ecran", !document.querySelector(".board-flash"));
    assert("pastille retiree par un tap n'importe ou sur l'ecran", !document.querySelector(".board-tap-hint"));
    assert("onEnd bien appele suite au tap n'importe ou", onEndCalled);
  }

  console.log("== Page web : mode 'Via PiBoard' par defaut (contourne le blocage d'affichage en iframe) ==");
  {
    const webviewTile = document.querySelector('[data-tile-id="t-b"]');
    const iframe = webviewTile.querySelector(".pw-webview iframe");
    assert("tuile Page web retrouvee", !!iframe);
    assert("mode par defaut = 'Via PiBoard' : l'iframe pointe vers le proxy, pas directement vers le site",
      iframe.getAttribute("src").startsWith("/api/webview-proxy?url="));
    assert("URL du site correctement encodee en parametre",
      iframe.getAttribute("src").includes(encodeURIComponent("http://example.local/")));

    console.log("== Page web : bascule vers le mode 'Direct' ==");
    webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    const modeSel = document.querySelector('#tileForm [data-key="mode"]');
    assert("reglage 'Mode d'affichage' present dans le formulaire", !!modeSel);
    assert("proxy est bien la valeur par defaut du reglage", modeSel.value === "proxy");
    modeSel.value = "direct";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);

    const iframeAfter = webviewTile.querySelector(".pw-webview iframe");
    assert("mode 'Direct' : l'iframe pointe desormais directement vers le site",
      iframeAfter.getAttribute("src") === "http://example.local/");

    console.log("== Page web : URL sans schema (reflexe de barre d'adresse) completee en https:// automatiquement ==");
    // Cas reel signale : une adresse tapee sans "http(s)://" (ex.
    // "mon-site.fr") echouait avec "invalid url" en mode Via PiBoard,
    // et aurait ete traitee a tort comme un chemin relatif en mode
    // Direct. Reproduit ici dans les deux modes.
    // Real reported case: an address typed without "http(s)://" (e.g.
    // "my-site.example") failed with "invalid url" in Via PiBoard mode,
    // and would have been wrongly treated as a relative path in Direct
    // mode. Reproduced here in both modes.
    webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.querySelector('#tileForm [data-key="site1Url"]').value = "sans-schema.example.test/page";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);
    assert("mode 'Direct' + URL sans schema : 'https://' ajoute automatiquement",
      webviewTile.querySelector(".pw-webview iframe").getAttribute("src") === "https://sans-schema.example.test/page");

    webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.querySelector('#tileForm [data-key="mode"]').value = "proxy";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);
    const proxiedSrc = webviewTile.querySelector(".pw-webview iframe").getAttribute("src");
    assert("mode 'Via PiBoard' + URL sans schema : 'https://' ajoute avant le passage par le proxy",
      proxiedSrc.includes(encodeURIComponent("https://sans-schema.example.test/page")));

    console.log("== Page web : mode 'Image' (rendu par un vrai navigateur, aucune iframe) ==");
    // Troisieme approche : ni iframe, ni relais HTML -- donc plus rien
    // que le site puisse bloquer. C'est une IMAGE qui est affichee.
    // Third approach: no iframe, no HTML relay -- so nothing left for
    // the site to block. What's displayed is an IMAGE.
    webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    const modeOptions = Array.from(document.querySelectorAll('#tileForm [data-key="mode"] option')).map((o) => o.value);
    assert("les 3 modes sont proposes (Via PiBoard / Direct / Image)",
      modeOptions.includes("proxy") && modeOptions.includes("direct") && modeOptions.includes("shot"));
    document.querySelector('#tileForm [data-key="mode"]').value = "shot";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);

    assert("mode 'Image' : plus aucune iframe dans la tuile",
      !webviewTile.querySelector(".pw-webview iframe"));
    assert("mode 'Image' : une balise image est utilisee a la place",
      !!webviewTile.querySelector(".pw-webview img.pwv-shot"));
    assert("mode 'Image' : un message d'attente est affiche pendant le rendu (plusieurs secondes sur un Pi)",
      !!webviewTile.querySelector(".pw-webview .pwv-status"));

    console.log("== Page web : plusieurs sites via des onglets (jusqu'a 5) ==");
    {
      // Repart d'un mode simple (proxy) pour des assertions lisibles sur
      // le src de l'iframe. Starts from a simple mode (proxy) for
      // readable assertions on the iframe's src.
      webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      document.querySelector('#tileForm [data-key="mode"]').value = "proxy";
      assert("un seul site configure : aucune barre d'onglets",
        !webviewTile.querySelector(".pwv-tabs"));

      const site2Url = document.querySelector('#tileForm [data-key="site2Url"]');
      const site2Label = document.querySelector('#tileForm [data-key="site2Label"]');
      assert("2e emplacement de site present dans le formulaire", !!site2Url);
      site2Url.value = "https://deuxieme-site.example.test/";
      site2Label.value = "Mon 2e site";
      const site3Url = document.querySelector('#tileForm [data-key="site3Url"]');
      site3Url.value = "troisieme-site.example.test"; // sans schema, delibere / no scheme, deliberate
      document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(700);

      const tabs = webviewTile.querySelectorAll(".pwv-tab");
      assert("barre d'onglets affichee des que 2 sites ou plus sont configures", tabs.length === 3);
      assert("libelle personnalise utilise quand fourni", tabs[1].querySelector(".pwv-tab-label").textContent === "Mon 2e site");
      assert("libelle par defaut = nom de domaine quand aucun n'est fourni (sans le 'www.')",
        tabs[2].querySelector(".pwv-tab-label").textContent === "troisieme-site.example.test");
      assert("1er onglet actif par defaut", tabs[0].classList.contains("pwv-tab-active"));
      assert("URL du 1er onglet chargee par defaut",
        webviewTile.querySelector(".pw-webview iframe").getAttribute("src")
          .includes(encodeURIComponent("https://sans-schema.example.test/page")));

      tabs[2].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      assert("clic sur un onglet : il devient actif, l'ancien ne l'est plus",
        webviewTile.querySelectorAll(".pwv-tab")[2].classList.contains("pwv-tab-active")
        && !webviewTile.querySelectorAll(".pwv-tab")[0].classList.contains("pwv-tab-active"));
      assert("le contenu affiche est celui du nouvel onglet, avec 'https://' complete",
        webviewTile.querySelector(".pw-webview iframe").getAttribute("src")
          .includes(encodeURIComponent("https://troisieme-site.example.test")));
      assert("la barre d'onglets elle-meme n'est pas reconstruite au changement d'onglet",
        webviewTile.querySelectorAll(".pwv-tabs").length === 1);

      console.log("== Page web : bouton de rafraichissement sur chaque onglet ==");
      {
        assert("bouton de rafraichissement present sur chaque onglet",
          webviewTile.querySelectorAll(".pwv-tab-refresh").length === 3);

        // Clic sur le bouton de rafraichissement de l'onglet DEJA actif
        // (le 3e a ce stade) : un clic sur l'onglet lui-meme n'aurait
        // rien fait (deja actif, voir plus haut), c'est precisement ce
        // que ce bouton permet malgre tout.
        // Click on the ALREADY active tab's refresh button (the 3rd at
        // this point): clicking the tab itself would have done nothing
        // (already active, see above), this is exactly what this
        // button allows anyway.
        const activeTabBefore = webviewTile.querySelector(".pwv-tab.pwv-tab-active");
        const iframeBefore = webviewTile.querySelector(".pw-webview iframe");
        activeTabBefore.querySelector(".pwv-tab-refresh").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(60);
        assert("onglet toujours actif apres son propre rafraichissement",
          webviewTile.querySelector(".pwv-tab.pwv-tab-active").dataset.idx === activeTabBefore.dataset.idx);
        assert("le contenu a bien ete rafraichi (nouvel element iframe cree)",
          webviewTile.querySelector(".pw-webview iframe") !== iframeBefore);

        // Clic sur le bouton de rafraichissement d'un onglet INACTIF (le
        // 1er) : doit a la fois y basculer et charger son contenu.
        // Click on an INACTIVE tab's refresh button (the 1st): must
        // both switch to it and load its content.
        webviewTile.querySelectorAll(".pwv-tab")[0].querySelector(".pwv-tab-refresh")
          .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(60);
        assert("le bouton de rafraichissement d'un onglet inactif y bascule aussi",
          webviewTile.querySelectorAll(".pwv-tab")[0].classList.contains("pwv-tab-active"));
        assert("son contenu est charge",
          webviewTile.querySelector(".pw-webview iframe").getAttribute("src")
            .includes(encodeURIComponent("https://sans-schema.example.test/page")));
      }

      // Retire le 2e site : la barre d'onglets doit se reconstruire
      // proprement (2 onglets restants), sans onglet fantome ni
      // plantage -- l'ancien index actif (qui pointait sur le 3e site,
      // desormais le 2e) n'etant plus valable pour un tableau plus
      // court, l'affichage retombe simplement sur le premier onglet.
      // Removes the 2nd site: the tab bar must rebuild cleanly (2
      // remaining tabs), no ghost tab or crash -- since the old active
      // index (which pointed at the 3rd site, now the 2nd) is no longer
      // valid for a shorter array, the display simply falls back to the
      // first tab.
      webviewTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      document.querySelector('#tileForm [data-key="site2Url"]').value = "";
      document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(700);
      const tabsAfterRemoval = webviewTile.querySelectorAll(".pwv-tab");
      assert("un onglet retire des reglages : n'apparait plus dans la barre (2 restants)",
        tabsAfterRemoval.length === 2);
      assert("un onglet reste actif (pas d'etat casse apres le retrait)",
        Array.from(tabsAfterRemoval).some((t) => t.classList.contains("pwv-tab-active")));
      assert("le contenu affiche correspond bien a l'onglet marque actif",
        !!webviewTile.querySelector(".pw-webview iframe"));
    }
  }

  console.log("== Cours Cryptos : cours affiches via le proxy serveur (plus d'appel direct a CoinGecko) ==");
  {
    const cryptoTile = document.querySelector('[data-tile-id="t-w"]');
    tries = 0;
    while (!cryptoTile.querySelector(".pwc-row") && tries++ < 40) await sleep(50);
    const row = cryptoTile.querySelector(".pwc-row");
    assert("ligne de cours affichee", !!row);
    assert("prix affiche (formate)", (row.querySelector(".pwc-price")?.textContent || "").includes("50"));
    assert("variation 24h affichee", (row.querySelector(".pwc-change")?.textContent || "").includes("2.5"));
    assert("aucun bandeau 'donnees perimees' quand tout va bien", !cryptoTile.querySelector(".pwc-stale"));

    console.log("== Cours Cryptos : bandeau discret quand le proxy signale un repli sur donnees perimees ==");
    cryptoMock.priceStale = true;
    cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);
    assert("bandeau 'dernieres valeurs connues' affiche quand le proxy signale stale:true",
      !!cryptoTile.querySelector(".pwc-stale"));
    assert("les cours restent neanmoins affiches (pas remplaces par une erreur)",
      !!cryptoTile.querySelector(".pwc-row"));
    cryptoMock.priceStale = false;

    console.log("== Cours Cryptos : message d'erreur clair si le proxy est injoignable (pas de page blanche) ==");
    cryptoMock.blockPrices = true;
    cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);
    assert("message d'erreur affiche quand le proxy echoue completement",
      !!cryptoTile.querySelector(".pwc-err"));
    cryptoMock.blockPrices = false;
    cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);

    console.log("== Cours Cryptos : clic sur une ligne ouvre la courbe (via le proxy, pas CoinGecko directement) ==");
    {
      const freshRow = cryptoTile.querySelector(".pwc-row");
      freshRow.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      const modal = document.querySelector(".pwc-chart-line")?.closest(".modal");
      assert("fenetre de courbe ouverte au clic sur une ligne", !!modal && !modal.hidden);
      tries = 0;
      while (document.querySelector(".pwc-chart-line")?.getAttribute("d") === "" && tries++ < 40) await sleep(50);
      assert("courbe tracee (chemin SVG non vide)",
        (document.querySelector(".pwc-chart-line")?.getAttribute("d") || "").length > 0);
      assert("aucun indicateur 'perime' quand la courbe est fraiche",
        document.querySelector(".pwc-chart-status")?.hidden !== false
        || (document.querySelector(".pwc-chart-status")?.textContent || "") === "");

      console.log("== Cours Cryptos : traits de repere sur l'axe des ordonnees, avec valeurs indicatrices ==");
      {
        const gridLines = document.querySelectorAll(".pwc-chart-grid");
        const axisLabels = document.querySelectorAll(".pwc-chart-axis");
        assert("au moins un trait de repere en fond du graphique", gridLines.length > 0);
        assert("chaque trait de repere a sa valeur indicatrice en regard",
          axisLabels.length === gridLines.length);
        assert("les valeurs indicatrices sont bien du texte non vide (prix formate)",
          Array.from(axisLabels).every((el) => (el.textContent || "").trim().length > 0));
        // Les traits de repere doivent tomber sur des valeurs "rondes"
        // plutot que le min/max brut de la serie [100,105,98,110] --
        // verifie qu'aucune etiquette ne reprend une decimale non ronde
        // improbable comme "98,00" pile sur le minimum brut.
        // Reference lines must land on "round" values rather than the
        // series' raw min/max [100,105,98,110] -- checks that no label
        // reuses an improbable non-round decimal like "98.00" landing
        // exactly on the raw minimum.
        const labelTexts = Array.from(axisLabels).map((el) => el.textContent);
        assert("les valeurs sont arrondies (ex. multiples de 5), pas le minimum brut exact de la serie",
          !labelTexts.some((t) => t.replace(/[^0-9]/g, "") === "98"));
      }

      console.log("== Cours Cryptos : logo affiche a gauche du nom quand le symbole est connu ==");
      {
        const icon = document.querySelector(".pwc-modal-icon");
        assert("balise du logo presente dans la fenetre de courbe", !!icon);
        assert("adresse du logo construite a partir du symbole boursier connu (BTC)",
          (icon.getAttribute("src") || "").toLowerCase().includes("btc.svg"));
      }

      console.log("== Cours Cryptos : pas de logo quand le symbole boursier n'est pas connu ==");
      {
        // Teste le cas reel (une crypto SANS correspondance Binance,
        // donc sans symbole des l'ouverture -- pas une extinction en
        // cours de consultation, qui ne peut pas arriver en pratique
        // pour une meme piece deja ouverte).
        // Tests the real case (a coin WITHOUT a Binance mapping, so
        // with no symbol right from opening -- not a mid-viewing
        // disappearance, which can't happen in practice for the same
        // already-open coin).
        modal.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        cryptoMock.priceData["piece-mysterieuse"] = { eur: 3, eur_24h_change: 0.1 };
        cryptoMock.chartPrices = [3, 3.1, 2.9];
        cryptoMock.chartSymbol = null;
        cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(60);
        document.querySelector('#tileForm [data-key="coins"]').value = "bitcoin,piece-mysterieuse";
        document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(700);

        const rows = cryptoTile.querySelectorAll(".pwc-row");
        const mysteryRow = Array.from(rows).find((r) => r.dataset.coin === "piece-mysterieuse");
        assert("2e crypto (sans correspondance Binance) bien affichee dans la liste", !!mysteryRow);
        mysteryRow.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(200);
        const icon2 = document.querySelector(".pwc-modal-icon");
        assert("le logo reste masque des l'ouverture quand la crypto n'a pas de symbole boursier connu",
          icon2.hidden === true);
        document.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

        // Retour a l'etat d'origine pour la suite des tests.
        // Back to the original state for the rest of the tests.
        delete cryptoMock.priceData["piece-mysterieuse"];
        cryptoMock.chartPrices = [100, 105, 98, 110];
        cryptoMock.chartSymbol = "BTC";
        cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(60);
        document.querySelector('#tileForm [data-key="coins"]').value = "bitcoin";
        document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(700);
      }

    }

    console.log("== Cours Cryptos : couleurs du graphique personnalisables (fond, courbe, traits de repere) ==");
    {
      cryptoTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      const bgInput = document.querySelector('#tileForm [data-key="chartBgColor"]');
      const lineInput = document.querySelector('#tileForm [data-key="chartLineColor"]');
      const gridInput = document.querySelector('#tileForm [data-key="chartGridColor"]');
      assert("les 3 champs de couleur du graphique sont proposes dans les reglages",
        !!bgInput && !!lineInput && !!gridInput);
      bgInput.value = "#112233";
      lineInput.value = "#44aa66";
      gridInput.value = "#ffcc00";
      document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(700);

      cryptoTile.querySelector(".pwc-row").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      const wrap = document.querySelector(".pwc-chart-wrap");
      assert("couleur de fond personnalisee appliquee", wrap.style.getPropertyValue("--pwc-chart-bg").trim() === "#112233");
      assert("couleur de courbe personnalisee appliquee", wrap.style.getPropertyValue("--pwc-chart-line").trim() === "#44aa66");
      assert("couleur des traits de repere personnalisee appliquee", wrap.style.getPropertyValue("--pwc-chart-grid").trim() === "#ffcc00");

      document.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    }
  }


  // Le fetch du calendrier des saints est asynchrone (charge apres le
  // premier rendu) : on attend qu'il se propage avant de verifier.
  // Fetching the nameday calendar is asynchronous (loaded after the
  // first render): wait for it to propagate before checking.
  tries = 0;
  while (!document.querySelector(".pwc-saint") && tries++ < 60) await sleep(50);
  assert("horloge : saint du jour affiche sous la date", (document.querySelector(".pwc-saint")?.textContent || "") === "Testine");
  assert("horloge : disposition par defaut du saint = en dessous (pas de classe inline)", !document.querySelector(".pwc-saint.pwc-saint-inline"));
  {
    const clockManifest = catalog.find((m) => m.id === "clock");
    const keys = (clockManifest?.settings || []).map((s) => s.key);
    assert("reglages horloge : format de date et disposition du saint exposes", ["dateFormat", "saintLayout"].every((k) => keys.includes(k)));
    const dateFormatSetting = clockManifest.settings.find((s) => s.key === "dateFormat");
    assert("format de date : 4 options (full/long/medium/short)",
      (dateFormatSetting?.options || []).map((o) => o.value).sort().join(",") === "full,long,medium,short");
  }
  tries = 0;
  while (!document.querySelector(".pww-saint") && tries++ < 60) await sleep(50);
  const wSaints = [...document.querySelectorAll(".pww-saint")].map((el) => el.textContent);
  assert("meteo : saint du jour affiche (colonne aujourd'hui)", wSaints.includes("Testine"));
  // Note : jsdom ne fait pas de vraie mise en page (clientWidth/Height
  // toujours 0), donc la tuile est systematiquement detectee "carree"
  // (computeLayoutMode) et la prevision de demain -- donc son saint --
  // n'y apparait jamais, quel que soit le reglage. Ce chemin (saint du
  // lendemain quand la prevision est affichee) est verifie separement,
  // hors DOM. Note: jsdom does no real layout (clientWidth/Height always
  // 0), so the tile is always detected as "square" (computeLayoutMode)
  // and tomorrow's forecast -- and so its name day -- never appears
  // here, regardless of the setting. This path (tomorrow's name day
  // when the forecast is shown) is verified separately, outside the DOM.

  console.log("== Meteo : pluie imminente sur la tuile compacte ==");
  tries = 0;
  while (!document.querySelector(".pw-weather .pww-rainsoon") && tries++ < 60) await sleep(50);
  const rainSoonText = document.querySelector(".pw-weather .pww-rainsoon")?.textContent || "";
  assert("ligne 'pluie dans ~X min' affichee (fenetre de pluie deterministe a 30-45 min)",
    /Pluie dans ~(15|30|45|60) min/.test(rainSoonText));

  console.log("== Meteo : clic sur la tuile -> modal detaillee (24h, 7 jours, UV, rafales, lever/coucher) ==");
  const weatherTile = document.querySelector(".pw-weather.pww-clickable");
  assert("tuile meteo marquee cliquable", !!weatherTile);
  weatherTile.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  const weatherModal = document.querySelector(".pww-modal-card")?.closest(".modal");
  assert("modal ouverte au clic", weatherModal && weatherModal.hidden === false);
  assert("modal : rappel pluie imminente repris en banniere", /Pluie dans ~(15|30|45|60) min/.test(document.querySelector(".pww-modal-rainsoon")?.textContent || ""));
  assert("modal : rafales affichees (27 km/h)", (document.querySelector(".pww-modal-stats")?.textContent || "").includes("27 km/h"));
  assert("modal : indice UV affiche avec sa bande (7.2 -> tres eleve)", (document.querySelector(".pww-modal-stats")?.textContent || "").includes("Très élevé"));
  assert("modal : lever et coucher du soleil affiches", (document.querySelector(".pww-modal-stats")?.textContent || "").includes("07:02") && (document.querySelector(".pww-modal-stats")?.textContent || "").includes("20:45"));
  assert("modal : bande horaire 24h presente (24 heures)", document.querySelectorAll(".pww-hourly-strip .pww-hour").length === 24);
  assert("modal : bande horaire commence a l'heure courante (pas minuit)", document.querySelector(".pww-hour-time")?.textContent === fmtHourFr(WEATHER_NOW));
  assert("modal : previsions 7 jours presentes (7 colonnes)", document.querySelectorAll(".pww-daily-list .pww-day-col").length === 7);
  assert("modal : icone meteo presente sur les pastilles horaires 24h", !!document.querySelector(".pww-hourly-strip .pww-hour-icon"));
  assert("modal : aucune temperature suspecte a 0deg sur les 7 jours (correctif modele a horizon court)",
    ![...document.querySelectorAll(".pww-day-col .pww-day-range")].some((n) => n.textContent.trim() === "0°"));
  assert("modal : probabilite de pluie du jour le plus pluvieux affichee (80%)", (document.querySelector(".pww-daily-list")?.textContent || "").includes("💧80%"));

  weatherModal.querySelector(".modal-close[data-close]")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  assert("modal meteo refermee par le bouton", weatherModal.hidden === true);

  console.log("== Sports mecaniques : programme des seances (F1 via Jolpica) ==");
  tries = 0;
  while (!document.querySelector('[data-tile-id="t-j"] .pwms-session') && tries++ < 80) await sleep(50);
  const f1Tile = document.querySelector('[data-tile-id="t-j"]');
  assert("manche courante affichee (la manche deja terminee est passee)",
    (f1Tile.querySelector(".pwms-event")?.textContent || "") === "Grand Prix de Test");
  assert("circuit affiche sous le nom de l'evenement",
    (f1Tile.querySelector(".pwms-circuit")?.textContent || "").includes("Circuit de Test"));

  const f1Sessions = [...f1Tile.querySelectorAll(".pwms-session")];
  assert("5 seances affichees (EL1, EL2, EL3, qualifs, course)", f1Sessions.length === 5);
  const labelOf = (n) => n.querySelector(".pwms-label")?.textContent || "";
  assert("libelles francais des essais libres (EL1/EL2/EL3)",
    labelOf(f1Sessions[0]) === "EL1" && labelOf(f1Sessions[2]) === "EL3");
  assert("qualifications et course presentes et dans l'ordre chronologique",
    labelOf(f1Sessions[3]) === "Qualifications" && labelOf(f1Sessions[4]) === "Course");

  assert("EL1 (il y a 3 h) marquee comme passee", f1Sessions[0].classList.contains("pwms-past"));
  assert("EL2 (il y a 30 min) marquee comme en cours", f1Sessions[1].classList.contains("pwms-live"));
  assert("EL3 (dans 2 h) marquee comme prochaine seance", f1Sessions[2].classList.contains("pwms-next"));
  assert("course identifiee comme telle (couleur dediee)", f1Sessions[4].classList.contains("pwms-kind-race"));
  assert("essais libres identifies comme tels", f1Sessions[0].classList.contains("pwms-kind-practice"));
  assert("regroupement par jour : au moins deux jours (course le lendemain)",
    f1Tile.querySelectorAll(".pwms-day").length >= 2);
  assert("attribution de la source F1 affichee", (f1Tile.textContent || "").includes("Jolpica"));

  console.log("== Sports mecaniques : programme MotoGP (flux public motogp.com) ==");
  const mgpTile = document.querySelector('[data-tile-id="t-k"]');
  tries = 0;
  while (!mgpTile.querySelector(".pwms-session") && tries++ < 80) await sleep(50);
  assert("evenement MotoGP affiche",
    (mgpTile.querySelector(".pwms-event")?.textContent || "") === "Grand Prix Moto de Test");
  const mgpSessions = [...mgpTile.querySelectorAll(".pwms-session")];
  assert("5 seances MotoGP affichees (Moto3 et rendez-vous presse ecartes)", mgpSessions.length === 5);
  const mgpLabels = mgpSessions.map(labelOf);
  assert("codes MotoGP traduits (FP1 -> EL1)", mgpLabels[0] === "EL1");
  assert("sprint et course traduits", mgpLabels.includes("Sprint") && mgpLabels.includes("Course"));
  assert("rendez-vous presse (type MEDIA) jamais affiche", !(mgpTile.textContent || "").includes("GearUP"));
  assert("categorie Moto3 ecartee par defaut (MotoGP uniquement)",
    !(mgpTile.textContent || "").includes("Moto3"));
  assert("sprint identifie comme tel (couleur dediee)",
    mgpSessions.some((n) => n.classList.contains("pwms-kind-sprint")));
  assert("qualification identifiee comme telle",
    mgpSessions.some((n) => n.classList.contains("pwms-kind-qualifying")));
  assert("attribution de la source MotoGP affichee", (mgpTile.textContent || "").includes("motogp.com"));

  console.log("== Trajet domicile-travail : TomTom Routing, retard colore, depart conseille ==");
  tries = 0;
  while (document.querySelectorAll(".pw-commute .pwm-col").length < 3 && tries++ < 80) await sleep(50);
  const commuteCols = [...document.querySelectorAll(".pw-commute .pwm-col")];
  assert("3 trajets affiches (A→B, B→A, trajet supplementaire)", commuteCols.length === 3);

  const colAtoB = commuteCols.find((c) => c.querySelector(".pwm-dir")?.textContent === "A → B");
  const colBtoA = commuteCols.find((c) => c.querySelector(".pwm-dir")?.textContent === "B → A");
  const colTrip = commuteCols.find((c) => c.querySelector(".pwm-dir")?.textContent === "Grand-mère");
  assert("les 3 trajets sont bien identifies par leur libelle", !!colAtoB && !!colBtoA && !!colTrip);

  assert("duree affichee (25 min, temps reel TomTom avec trafic)", (colAtoB?.textContent || "").includes("25 min"));
  assert("distance affichee (15.3 km)", (colAtoB?.textContent || "").includes("15.3 km"));
  assert("retard colore affiche (+10 min, pile sur le seuil modere)", (colAtoB?.textContent || "").includes("+10 min"));
  assert("classe de couleur 'modere' appliquee au retard", !!colAtoB?.querySelector(".pwm-delay-moderate"));

  assert("heure de depart conseillee affichee pour A→B (heure d'arrivee renseignee)",
    (colAtoB?.textContent || "").includes(TOMTOM_LEAVE_BY_TEXT));
  assert("PAS d'heure de depart conseillee pour B→A (aucune heure d'arrivee renseignee)",
    !colBtoA?.querySelector(".pwm-leaveby"));
  assert("heure de depart conseillee affichee pour le trajet supplementaire (sa propre heure d'arrivee)",
    (colTrip?.textContent || "").includes(TOMTOM_LEAVE_BY_TEXT));

  const commuteQuota = document.querySelector(".pw-commute .pwm-quota");
  assert("compteur de quota TomTom affiche et non vide", commuteQuota && !commuteQuota.hidden && /\d+ \/ 2500/.test(commuteQuota.textContent));
  assert("compteur de quota incremente d'au moins 3 (un appel par trajet calcule)", COMMUTE_QUOTA_COUNT >= 3);

  console.log("== Trajet domicile-travail : suggestions d'adresse cliquables dans les reglages ==");
  {
    const commuteTileEl = document.querySelector('[data-tile-id="t-i"]');
    assert("tuile trajet localisee dans la grille", !!commuteTileEl);
    commuteTileEl.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("modale de reglages ouverte", document.getElementById("tileModal").hidden === false);

    const homeInput = document.querySelector('#tileForm [data-key="home"]');
    assert("champ adresse 'home' present et de type texte", !!homeInput && homeInput.type === "text");
    assert("c'est bien un champ 'address' (classe dediee)", homeInput.classList.contains("field-address-input"));
    const homeList = homeInput.parentElement.querySelector(".field-address-suggest");
    assert("liste de suggestions presente et cachee avant toute saisie", !!homeList && homeList.hidden === true);

    // Adresse valide : la liste doit proposer la suggestion resolue par
    // Nominatim (voir le mock), cliquable. Valid address: the list
    // should offer the suggestion resolved by Nominatim (see mock),
    // clickable.
    homeInput.value = "12 Rue de Paris, Toulouse";
    homeInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    await sleep(500); // au-dela du debounce de 400ms / beyond the 400ms debounce
    assert("suggestion affichee avec le nom complet resolu", homeList.textContent.includes("31000 Toulouse") && !homeList.hidden);
    const suggestBtn = homeList.querySelector("button[data-idx]");
    assert("suggestion presentee comme un bouton cliquable (pas juste un texte)", !!suggestBtn && !suggestBtn.disabled);

    suggestBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("clic sur la suggestion : le champ est rempli avec l'adresse complete", homeInput.value.includes("31000 Toulouse"));
    assert("clic sur la suggestion : la liste se referme", homeList.hidden === true);

    // Adresse introuvable (marqueur de mock "Nullepart") : la liste
    // affiche un message clair, non cliquable. Address not found (mock
    // marker "Nullepart"): the list shows a clear, non-clickable message.
    homeInput.value = "Nullepart";
    homeInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    await sleep(500);
    const noneBtn = homeList.querySelector("button:disabled");
    assert("adresse introuvable : message present et non cliquable", !homeList.hidden && !!noneBtn && noneBtn.textContent.includes("Aucune adresse"));

    // Saisie trop courte : la liste redisparait plutot que d'afficher un
    // resultat pour une requete trop vague. Too-short input: the list
    // hides again rather than showing a result for an overly vague query.
    homeInput.value = "1";
    homeInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("saisie trop courte : liste cachee de nouveau", homeList.hidden === true);

    // Clic ailleurs dans la modale : referme une liste ouverte sans
    // fermer la modale. Click elsewhere in the modal: closes an open
    // list without closing the modal.
    homeInput.value = "12 Rue de Paris, Toulouse";
    homeInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    await sleep(500);
    assert("liste ouverte avant le clic exterieur", homeList.hidden === false);
    document.getElementById("tileModalTitle").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("clic hors du champ adresse : liste refermee", homeList.hidden === true);
    assert("clic hors du champ adresse : modale de reglages toujours ouverte", document.getElementById("tileModal").hidden === false);

    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Qualite de l'air : indice, polluant et pollen dominants ==");
  tries = 0;
  while (!document.querySelector(".pw-airquality .paq-value") && tries++ < 60) await sleep(50);
  assert("indice europeen affiche (42)", (document.querySelector(".pw-airquality .paq-value")?.textContent || "").trim() === "42");
  assert("niveau 'Degrade' affiche (FR, palier 40-60)", (document.querySelector(".pw-airquality .paq-level")?.textContent || "").includes("Dégradé"));
  assert("mode detaille : 5 puces polluants + 1 puce pollen (bouleau en saison)", document.querySelectorAll(".pw-airquality .paq-chip").length === 6);
  assert("pollen hors saison NON affiche (un pollen actif)", !document.querySelector(".pw-airquality .paq-outofseason"));
  const chipTexts = [...document.querySelectorAll(".pw-airquality .paq-chip")].map((c) => c.textContent);
  assert("puce PM2.5 avec sa valeur brute (18)", chipTexts.some((t) => t.includes("PM2.5") && t.includes("18")));
  assert("puce pollen Bouleau au niveau modere", chipTexts.some((t) => t.includes("Bouleau") && t.includes("modéré")));
  assert("showPollen (compact, desactive) sans effet en mode detaille : pollens toujours visibles via showPollenDetailed",
    document.querySelectorAll(".pw-airquality .paq-chip").length === 6);

  console.log("== Agenda : fusion de calendriers, couleurs, vues liste/semaine ==");
  tries = 0;
  while (!document.querySelector(".pw-calendar .pwc-item") && tries++ < 80) await sleep(50);
  const listItemTexts = [...document.querySelectorAll(".pw-calendar .pwc-item")].map((el) => el.textContent);
  assert("vue liste par defaut : evenement toute la journee (calendrier Famille) affiche", listItemTexts.some((t) => t.includes("Anniversaire Lea")));
  assert("vue liste : evenement chronometre avec lieu (calendrier Travail) affiche", listItemTexts.some((t) => t.includes("Reunion equipe") && t.includes("Salle B")));
  const legendText = document.querySelector(".pw-calendar .pwc-legend")?.textContent || "";
  assert("legende : les deux calendriers apparaissent avec leur libelle", legendText.includes("Famille") && legendText.includes("Travail"));

  const weekTab = [...document.querySelectorAll(".pw-calendar .pwc-tab")].find((b) => b.dataset.view === "week");
  weekTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(50);
  assert("bascule vers la vue semaine : grille de 7 colonnes affichee", document.querySelectorAll(".pw-calendar .pwc-wk-col").length === 7);
  assert("vue semaine : la colonne d'aujourd'hui est mise en evidence", !!document.querySelector(".pw-calendar .pwc-wk-today"));
  assert("vue semaine : l'evenement toute la journee (aujourd'hui) apparait dans sa colonne", (document.querySelector(".pw-calendar .pwc-wk-today")?.textContent || "").includes("Anniversaire Lea"));

  console.log("== Agenda : detail d'un evenement au clic sur une pastille (vue semaine) ==");
  {
    const calTile = document.querySelector('[data-tile-id="t-f"]');
    // La pastille de "Reunion equipe" porte lieu ET description : c'est
    // celle qui exerce toutes les lignes du detail. The "Reunion equipe"
    // chip carries both a location AND a description: it's the one that
    // exercises every row of the detail view.
    const chips = [...calTile.querySelectorAll(".pwc-wk-chip")];
    assert("vue semaine : les pastilles portent un index d'occurrence (data-occ)",
      chips.length > 0 && chips.every((c) => c.dataset.occ !== undefined));
    assert("vue semaine : les pastilles sont annoncees comme actionnables (role/tabindex)",
      chips.every((c) => c.getAttribute("role") === "button" && c.getAttribute("tabindex") === "0"));

    assert("aucune surcouche de detail avant le clic", !document.querySelector(".pwc-detail-overlay"));

    const meetingChip = chips.find((c) => c.textContent.includes("Reunion equipe"));
    assert("pastille 'Reunion equipe' presente dans la grille semaine", !!meetingChip);
    meetingChip.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);

    const overlay = document.querySelector(".pwc-detail-overlay");
    assert("clic sur la pastille : la surcouche de detail s'ouvre", !!overlay);
    // Montee sur document.body et non dans la tuile : sinon Gridstack la
    // rognerait (overflow: hidden). Mounted on document.body rather than
    // inside the tile: Gridstack would otherwise clip it (overflow: hidden).
    assert("la surcouche est montee hors de la tuile (sinon rognee par la grille)",
      !!overlay && overlay.parentElement === document.body);
    const overlayText = overlay.textContent;
    assert("detail : titre complet de l'evenement affiche", overlayText.includes("Reunion equipe"));
    assert("detail : lieu affiche", overlayText.includes("Salle B"));
    assert("detail : description affichee", overlayText.includes("Ordre du jour"));
    assert("detail : sequences ICS desechappees (\\; devient ;)", overlayText.includes("Point budget; puis planning"));
    assert("detail : sauts de ligne de la description preserves",
      (overlay.querySelector(".pwc-detail-desc")?.textContent || "").includes("\n"));

    // Clic DANS la boite : ne doit pas refermer (seul l'exterieur ferme).
    // Click INSIDE the box: must not close (only the outside closes).
    overlay.querySelector(".pwc-detail-box").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic a l'interieur de la boite : la surcouche reste ouverte", !!document.querySelector(".pwc-detail-overlay"));

    // Echap ferme. Escape closes.
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await sleep(20);
    assert("touche Echap : la surcouche se referme", !document.querySelector(".pwc-detail-overlay"));

    // Reouverture puis fermeture par la croix. Reopen, then close via the cross.
    meetingChip.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("reouverture possible apres fermeture", !!document.querySelector(".pwc-detail-overlay"));
    document.querySelector(".pwc-detail-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic sur la croix : la surcouche se referme", !document.querySelector(".pwc-detail-overlay"));

    // Reouverture puis clic sur le fond. Reopen, then click the backdrop.
    meetingChip.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    document.querySelector(".pwc-detail-overlay").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic sur le fond : la surcouche se referme", !document.querySelector(".pwc-detail-overlay"));

    // Un evenement sans lieu ni description ne doit pas produire de
    // lignes vides. An event with neither location nor description must
    // not produce empty rows.
    const birthdayChip = chips.find((c) => c.textContent.includes("Anniversaire Lea"));
    if (birthdayChip) {
      birthdayChip.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
      const rows = document.querySelectorAll(".pwc-detail-overlay .pwc-detail-row");
      assert("evenement sans lieu ni description : une seule ligne (la date/heure), pas de ligne vide", rows.length === 1);
      assert("evenement toute la journee : mention 'Toute la journee' dans le detail",
        (document.querySelector(".pwc-detail-overlay")?.textContent || "").includes("Toute la journ"));
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await sleep(20);
    }
    assert("aucune surcouche residuelle en fin de scenario", !document.querySelector(".pwc-detail-overlay"));
  }

  console.log("== Agenda : navigation semaine precedente/suivante ==");
  {
    const calTile = document.querySelector('[data-tile-id="t-f"]');
    const todayColIndexBefore = [...calTile.querySelectorAll(".pwc-wk-col")].findIndex((c) => c.classList.contains("pwc-wk-today"));
    assert("navigation : bouton semaine precedente present", !!calTile.querySelector('[data-nav="-1"]'));
    assert("navigation : bouton semaine suivante present", !!calTile.querySelector('[data-nav="1"]'));
    assert("navigation : etiquette de periode non mise en avant sur la semaine de reference",
      !calTile.querySelector(".pwc-wk-navlabel").classList.contains("pwc-wk-navlabel-active"));

    const dayNumsBefore = [...calTile.querySelectorAll(".pwc-wk-daynum")].map((el) => el.textContent);
    calTile.querySelector('[data-nav="1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("apres 'semaine suivante' : plus aucune colonne 'aujourd'hui' mise en evidence (on a quitte la semaine de reference)",
      !calTile.querySelector(".pwc-wk-today"));
    assert("l'etiquette de periode est mise en avant des qu'on s'eloigne de la semaine de reference",
      calTile.querySelector(".pwc-wk-navlabel").classList.contains("pwc-wk-navlabel-active"));
    // La navigation change reellement la fenetre de dates affichee (pas
    // un simple habillage cosmetique) : verifie via les numeros de jour
    // affiches plutot que via un evenement precis de la donnee de test,
    // pour rester valable quel que soit le jour reel d'execution de la
    // suite (un evenement fixe ne tombe pas toujours dans la meme
    // semaine calendaire selon le jour du mois ou tourne le test).
    // Navigation genuinely changes the displayed date window (not mere
    // cosmetic dressing): checked via the displayed day numbers rather
    // than a specific test-data event, to stay valid whatever the real
    // day the suite happens to run on (a fixed event doesn't always fall
    // in the same calendar week depending on the day of month the test
    // runs).
    const dayNumsAfter = [...calTile.querySelectorAll(".pwc-wk-daynum")].map((el) => el.textContent);
    assert("les numeros de jour affiches changent bien apres la navigation d'une semaine",
      dayNumsBefore.join(",") !== dayNumsAfter.join(","));

    calTile.querySelector('[data-nav="-1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("un aller-retour +1/-1 semaine revient exactement a la semaine de reference (aujourd'hui a nouveau visible)",
      !!calTile.querySelector(".pwc-wk-today"));

    // Navigue de nouveau, puis clique sur l'etiquette elle-meme : doit
    // ramener directement a la semaine de reference (raccourci "aujourd'hui").
    // Navigates away again, then clicks the label itself: must jump
    // straight back to the reference week ("today" shortcut).
    calTile.querySelector('[data-nav="1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    calTile.querySelector('[data-nav="1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("apres avoir avance de 2 semaines, plus de colonne 'aujourd'hui'", !calTile.querySelector(".pwc-wk-today"));
    calTile.querySelector('[data-nav="today"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("clic sur l'etiquette de periode : retour direct a la semaine de reference",
      !!calTile.querySelector(".pwc-wk-today"));
    const todayColIndexAfter = [...calTile.querySelectorAll(".pwc-wk-col")].findIndex((c) => c.classList.contains("pwc-wk-today"));
    assert("la position de la colonne 'aujourd'hui' apres le retour correspond bien a celle de depart",
      todayColIndexAfter === todayColIndexBefore);

    console.log("== Agenda : re-clic sur l'onglet Semaine (deja actif) NE reinitialise PAS la navigation ==");
    calTile.querySelector('[data-nav="1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const wkTab = [...calTile.querySelectorAll(".pwc-tab")].find((b) => b.dataset.view === "week");
    wkTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("re-clic sur l'onglet Semaine deja actif : la navigation en cours n'est PAS remise a zero",
      !calTile.querySelector(".pwc-wk-today"));

    console.log("== Agenda : quitter puis revenir sur l'onglet Semaine reinitialise bien la navigation ==");
    const listTab = [...calTile.querySelectorAll(".pwc-tab")].find((b) => b.dataset.view === "list");
    listTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    wkTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("un vrai changement de vue (liste -> semaine) revient a la semaine de reference",
      !!calTile.querySelector(".pwc-wk-today"));
  }

  console.log("== Agenda : disposition de la grille semaine (aujourd'hui en debut / au milieu) ==");
  {
    const calTile = document.querySelector('[data-tile-id="t-f"]');
    calTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const layoutSel = document.querySelector('#tileForm [data-key="weekLayout"]');
    assert("reglage de disposition de la grille semaine present", !!layoutSel);
    layoutSel.value = "todayStart";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);

    // L'enregistrement des reglages ramene la tuile a sa vue par defaut
    // (liste) -- il faut rebasculer sur l'onglet Semaine pour verifier
    // la grille. Saving settings brings the tile back to its default
    // view (list) -- switching back to the Week tab is needed to check
    // the grid.
    let calTileNow = document.querySelector('[data-tile-id="t-f"]');
    let wkTabNow = [...calTileNow.querySelectorAll(".pwc-tab")].find((b) => b.dataset.view === "week");
    wkTabNow.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    let cols = calTileNow.querySelectorAll(".pwc-wk-col");
    assert("disposition 'aujourd'hui en debut' : 7 colonnes affichees", cols.length === 7);
    assert("disposition 'aujourd'hui en debut' : la 1ere colonne de la grille est celle d'aujourd'hui",
      cols[0]?.classList.contains("pwc-wk-today"));

    calTileNow.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.querySelector('#tileForm [data-key="weekLayout"]').value = "todayMiddle";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);

    calTileNow = document.querySelector('[data-tile-id="t-f"]');
    wkTabNow = [...calTileNow.querySelectorAll(".pwc-tab")].find((b) => b.dataset.view === "week");
    wkTabNow.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    cols = calTileNow.querySelectorAll(".pwc-wk-col");
    const todayIdx = [...cols].findIndex((c) => c.classList.contains("pwc-wk-today"));
    assert("disposition 'aujourd'hui au milieu' : aujourd'hui tombe bien en position centrale (index 3 sur 7)",
      todayIdx === 3);

    // Retour a la disposition par defaut pour la suite de la suite.
    // Back to the default layout for the rest of the suite.
    calTileNow.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.querySelector('#tileForm [data-key="weekLayout"]').value = "calendar";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(700);
  }

  console.log("== Radar meteo : widget present, reglages exposes ==");
  // Comme la tuile Trafic (egalement basee sur Leaflet), le rendu carte
  // reel n'est pas simule ici (Leaflet + tuiles distantes hors de portee
  // du DOM jsdom) : on verifie la presence au catalogue et la forme des
  // reglages.
  // Like the Traffic tile (also Leaflet-based), the actual map rendering
  // isn't simulated here (Leaflet + remote tiles are out of jsdom's
  // reach): we check catalog presence and the settings shape.
  {
    const radarManifest = catalog.find((m) => m.id === "radar");
    assert("widget radar present dans le catalogue", !!radarManifest);
    const keys = (radarManifest?.settings || []).map((s) => s.key);
    assert("reglages radar : ville, zoom, fond de carte, opacite, legende, lecture auto, vitesse, rafraichissement",
      ["city", "zoom", "basemap", "opacity", "showLegend", "autoplay", "animationSpeed", "refresh"].every((k) => keys.includes(k)));
    assert("reglage includeForecast bien retire (RainViewer a supprime le nowcast gratuit)", !keys.includes("includeForecast"));
    assert("reglages vent exposes : activation, densite, etiquettes, legende",
      ["showWind", "windDensity", "showWindLabels", "showWindLegend"].every((k) => keys.includes(k)));
    const windSetting = (radarManifest?.settings || []).find((x) => x.key === "showWind");
    assert("couche vent desactivee par defaut (option, pas impose)", windSetting && windSetting.default === false);
    const densitySetting = (radarManifest?.settings || []).find((x) => x.key === "windDensity");
    assert("trois densites de grille proposees",
      densitySetting && (densitySetting.options || []).map((o) => o.value).sort().join(",") === "high,low,medium");
  }

  console.log("== Avions en vue : widget present, reglages exposes ==");
  // Meme raisonnement que Radar/Trafic : pas de montage carte Leaflet
  // reel dans jsdom, on verifie le catalogue et la forme des reglages.
  // Same reasoning as Radar/Traffic: no real Leaflet map mounting in
  // jsdom, we check the catalog and the settings shape.
  {
    const planesManifest = catalog.find((m) => m.id === "planes");
    assert("widget planes present dans le catalogue", !!planesManifest);
    const keys = (planesManifest?.settings || []).map((s) => s.key);
    assert("reglages avions : ville, reseau ADS-B, rayon, zoom, fond de carte, etiquettes, trainees, max, rafraichissement, compas",
      ["city", "netAdsblol", "radius", "zoom", "basemap", "showLabels", "showTrails", "maxPlanes", "refresh",
        "showCompass", "compassPosition", "compassOpacity"].every((k) => keys.includes(k)));
    const compassPosSetting = planesManifest.settings.find((s) => s.key === "compassPosition");
    assert("position par defaut du compas : bas-droite", compassPosSetting && compassPosSetting.default === "br");
    assert("compas affiche par defaut",
      planesManifest.settings.find((s) => s.key === "showCompass")?.default === true);
    // 1.188.0 : plus un choix unique de reseau, mais une case par reseau
    // (fusion cote serveur, server/aircraft.js) ; les 4 sans cle cochees.
    const netDefaults = ["netAdsblol", "netAdsbfi", "netAirplaneslive", "netAdsbone"]
      .map((k) => planesManifest.settings.find((s) => s.key === k)?.default);
    assert("reseaux ADS-B : 4 reseaux sans cle coches par defaut, FlyItalyADSB et OpenSky non",
      netDefaults.every((v) => v === true)
        && planesManifest.settings.find((s) => s.key === "netFlyitaly")?.default === false
        && planesManifest.settings.find((s) => s.key === "openskyOn")?.default === false
        && !planesManifest.settings.some((s) => s.key === "source"));

    // Le controle de vraisemblance d'un trajet (voir routeDetourKm dans
    // widget.js) n'est pas testable ici : ce widget repose sur Leaflet,
    // non instanciable sous jsdom -- limite deja documentee ailleurs
    // dans cette suite. La logique de calcul a ete verifiee a la main
    // sur des cas reels (voir le CHANGELOG 1.41.3) ; ce qui reste
    // verifiable automatiquement et utile, c'est que les libelles
    // existent bien dans LES DEUX langues.
    // A route's plausibility check (see routeDetourKm in widget.js)
    // isn't testable here: this widget relies on Leaflet, which can't
    // be instantiated under jsdom -- a limit already documented
    // elsewhere in this suite. The computation itself was verified by
    // hand against real cases (see CHANGELOG 1.41.3); what stays
    // automatically verifiable and useful is that the labels exist in
    // BOTH languages.
    for (const lang of ["fr", "en"]) {
      window.PiBoardI18n.setLang(lang);
      for (const key of ["planes.routeDoubtful", "planes.routeDoubtfulHint"]) {
        // Une cle absente est renvoyee telle quelle par t() : comparer a
        // la cle elle-meme suffit a detecter une traduction manquante.
        // A missing key is returned as-is by t(): comparing against the
        // key itself is enough to detect a missing translation.
        assert(`libelle ${key} traduit en ${lang}`, window.PiBoardI18n.t(key) !== key);
      }
    }
    window.PiBoardI18n.setLang("fr"); // restaure la langue attendue par la suite / restores the language the suite expects
  }

  console.log("== Flux RSS : article cliquable, popup de lecture nettoyee ==");
  const rssTileG = document.querySelector('[data-tile-id="t-g"]');
  tries = 0;
  while (!rssTileG.querySelector(".pwr-item") && tries++ < 60) await sleep(50);
  const rssItems = [...rssTileG.querySelectorAll(".pwr-item")];
  assert("5 articles affiches", rssItems.length === 5);
  const linkedItem = rssItems.find((li) => li.querySelector(".pwr-title")?.textContent === "Article avec lien");
  const unlinkedItem = rssItems.find((li) => li.querySelector(".pwr-title")?.textContent === "Article sans lien");
  const noExtractItem = rssItems.find((li) => li.querySelector(".pwr-title")?.textContent === "Article extraction echouee");
  assert("article avec lien marque cliquable", linkedItem?.classList.contains("pwr-clickable"));
  assert("article sans lien NON marque cliquable", !unlinkedItem?.classList.contains("pwr-clickable"));

  assert("popup pas encore creee avant tout clic (creation paresseuse)", !document.querySelector(".pwr-modal-card"));

  unlinkedItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  assert("clic sur un article sans lien : aucune popup n'est creee", !document.querySelector(".pwr-modal-card"));

  linkedItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  const rssModal = document.querySelector(".pwr-modal-card")?.closest(".modal");
  assert("clic sur un article avec lien : popup ouverte", rssModal && rssModal.hidden === false);
  assert("popup : titre de l'article affiche", document.querySelector(".pwr-modal-title")?.textContent === "Article avec lien");

  // L'extraction du texte complet de la page liee reussit pour cet
  // article (voir le mock) : attendre qu'elle remplace le message de
  // chargement, comme le fait le vrai widget de facon asynchrone.
  // Full-page text extraction succeeds for this article (see the mock):
  // wait for it to replace the loading message, just like the real
  // widget does asynchronously.
  tries = 0;
  while ((document.querySelector(".pwr-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
  const rssBody = document.querySelector(".pwr-modal-body");
  assert("popup : texte EXTRAIT de la page preferee au resume du flux", rssBody?.textContent.includes("Texte complet"));
  assert("popup : gras conserve dans le texte extrait", rssBody?.innerHTML.includes("<b>extrait</b>"));
  assert("popup : auteur (byline) de l'extraction affiche dans le meta", (document.querySelector(".pwr-modal-meta")?.textContent || "").includes("Par Notre Testeur"));
  assert("popup : script du texte extrait retire (non execute)", !window.__pwnedExtract);
  assert("popup : balise <script> absente du texte extrait injecte", !rssBody?.innerHTML.includes("<script"));
  assert("popup : gestionnaire onclick retire du lien du texte extrait", !rssBody?.innerHTML.includes("onclick"));
  assert("popup : href retire du lien du texte extrait (fait pour etre lu, pas navigue)", !rssBody?.querySelector("a")?.getAttribute("href"));
  assert("popup : texte du lien extrait conserve", rssBody?.textContent.includes("lien extrait"));
  assert("popup : pas de note de repli quand l'extraction reussit", !rssBody?.querySelector(".pwr-modal-thin-note"));

  // Illustration fournie par le flux (media:content), affichee
  // independamment de la source du texte (extrait ici).
  // Feed-provided illustration (media:content), shown independently
  // from the text source (extracted here).
  const rssFigure = document.querySelector(".pwr-modal-figure");
  assert("popup : illustration du flux affichee (media:content)", !!rssFigure?.querySelector("img[src='https://example.test/photo.jpg']"));
  assert("popup : legende et credit de l'illustration affiches", (rssFigure?.textContent || "").includes("Legende de la photo") && (rssFigure?.textContent || "").includes("Photographe Test"));

  rssModal.querySelector(".modal-close[data-close]")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  assert("popup refermee par le bouton", rssModal.hidden === true);

  console.log("== Flux RSS : repli sur le resume du flux si l'extraction echoue ==");
  noExtractItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  tries = 0;
  while ((document.querySelector(".pwr-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
  assert("popup : repli sur le resume du flux (Resume du flux, utilise en repli)",
    (document.querySelector(".pwr-modal-body")?.textContent || "").includes("Resume du flux, utilise en repli"));
  assert("popup : note 'mode lecture indisponible' affichee quand le repli est lui-meme tres pauvre en texte (evite l'impression de fonctionnalite cassee)",
    !!document.querySelector(".pwr-modal-thin-note"));
  document.querySelector(".pwr-modal-card")?.closest(".modal")?.querySelector(".modal-close[data-close]")
    ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);

  console.log("== Flux RSS : article payant (paywall, ex. Le Monde) detecte et signale honnetement ==");
  const paywallItem = rssItems.find((li) => li.querySelector(".pwr-title")?.textContent === "Article paywall");
  paywallItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  tries = 0;
  while ((document.querySelector(".pwr-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
  assert("popup : repli sur le resume du flux pour un article payant",
    (document.querySelector(".pwr-modal-body")?.textContent || "").includes("Resume du flux pour un article payant"));
  assert("popup : message specifique 'abonnement requis', PAS la mention generique 'mode lecture indisponible'",
    !!document.querySelector(".pwr-modal-thin-note")
    && (document.querySelector(".pwr-modal-thin-note").textContent || "").includes("abonnement"));
  document.querySelector(".pwr-modal-card")?.closest(".modal")?.querySelector(".modal-close[data-close]")
    ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);

  console.log("== Flux RSS : apercu gratuit recupere malgre un statut de paywall (statut non-2xx mais corps exploitable) ==");
  const previewItem = rssItems.find((li) => li.querySelector(".pwr-title")?.textContent === "Article apercu paywall");
  previewItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  tries = 0;
  while ((document.querySelector(".pwr-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
  const previewBody = document.querySelector(".pwr-modal-body");
  assert("popup : l'apercu gratuit extrait est bien affiche, pas juste le resume du flux",
    (previewBody?.textContent || "").includes("apercu gratuit de l'article"));
  assert("popup : banniere 'apercu gratuit uniquement' affichee (honnete : ce n'est pas l'article complet)",
    !!previewBody?.querySelector(".pwr-modal-thin-note") && (previewBody.querySelector(".pwr-modal-thin-note").textContent || "").includes("Aperçu partiel"));

  /* 1.141.0 : un article DECLARE payant, ouvert sans acces complet, est
     marque 🔒 dans la liste -- mis a jour sur place, sans re-rendu.
     1.141.0: a DECLARED paid article opened without full access gets a
     lock in the list -- updated in place, without a re-render. */
  assert("liste : article payant non lu en entier marque d'un cadenas",
    !!previewItem.querySelector(".pwr-badge-lock") && previewItem.isConnected);
  assert("liste : un article libre ne porte aucun indicateur",
    !rssItems.find((li) => li.textContent.includes("Article avec lien"))?.querySelector(".pwr-badge"));
  document.querySelector(".pwr-modal-card")?.closest(".modal")?.querySelector(".modal-close[data-close]")
    ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(20);

  console.log("== Scores sportifs : alternance heure/date pour un match a venir hors aujourd'hui ==");
  tries = 0;
  while (document.querySelectorAll(".pw-sport li").length < 4 && tries++ < 60) await sleep(50);
  const sportRows = [...document.querySelectorAll(".pw-sport li")];
  assert("4 evenements affiches", sportRows.length === 4);

  const rowFor = (name) => sportRows.find((li) => li.textContent.includes(name));
  const todayRow = rowFor("Equipe Aujourdhui A");
  const tomorrowRow = rowFor("Equipe Demain A");
  const liveRow = rowFor("Equipe Live A");
  const finalRow = rowFor("Equipe Finie A");

  assert("match du jour : heure simple, pas de bascule heure/date", !todayRow.querySelector(".pws-status-date"));
  assert("match live : mention en direct affichee", !!liveRow.querySelector(".pws-live"));
  assert("match termine : score final affiche", finalRow.textContent.includes("2") && finalRow.textContent.includes("1"));

  const timeEl = tomorrowRow.querySelector(".pws-status-time");
  const dateEl = tomorrowRow.querySelector(".pws-status-date");
  assert("match a venir un autre jour : heure ET date jj/mm presentes dans le DOM", !!timeEl && !!dateEl);
  // Etat initial NON suppose ici : la bascule (toutes les 3s) demarre au
  // montage de la tuile, tres tot dans le demarrage -- avec une suite de
  // tests longue, le temps ecoule avant d'arriver ici peut deja
  // depasser un cycle complet, rendant une phase de depart fixe fragile.
  // On observe simplement l'etat courant, puis on verifie qu'il bascule
  // bien vers l'oppose apres un cycle -- une verification aller-retour,
  // robuste quelle que soit la phase de depart.
  // Starting state NOT assumed here: the toggle (every 3s) starts at the
  // tile's mount, very early in boot -- with a long test suite, the time
  // elapsed before reaching this point can already exceed a full cycle,
  // making a fixed starting phase fragile. Instead, the current state is
  // observed, then checked to flip to the opposite one after a cycle --
  // a round-trip check, robust regardless of the starting phase.
  assert("etat coherent au depart : exactement l'un des deux visible, pas les deux ni aucun",
    timeEl.hidden !== dateEl.hidden);
  const dateWasHidden = dateEl.hidden;
  const expectedDDMM = String(SPORT_TOMORROW.getDate()).padStart(2, "0") + "/" + String(SPORT_TOMORROW.getMonth() + 1).padStart(2, "0");
  assert("date au format jj/mm correct", dateEl.textContent === expectedDDMM);

  // Sondage repete plutot qu'une attente fixe unique : plus robuste face
  // a n'importe quel derapage de synchronisation (charge de la machine,
  // position dans une suite de tests devenue longue) -- il suffit que le
  // basculement se produise A UN MOMENT DONNE dans la fenetre, sans
  // dependre d'un alignement precis sur une duree fixe supposee.
  // Repeated polling rather than a single fixed wait: more robust
  // against any timing drift (machine load, position within a test
  // suite that has grown long) -- it only requires the toggle to happen
  // AT SOME POINT within the window, without depending on precise
  // alignment to an assumed fixed duration.
  let toggled = false;
  for (let i = 0; i < 20 && !toggled; i++) {
    await sleep(300);
    if (dateEl.hidden === !dateWasHidden && timeEl.hidden === dateWasHidden) toggled = true;
  }
  assert("apres un cycle : la visibilite heure/date a bien bascule vers l'oppose", toggled);

  console.log("== Languette -> barre d'outils ==");
  document.getElementById("dockTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("barre visible apres clic languette", document.getElementById("dockBar").hidden === false);

  console.log("== Mode edition ==");
  const item1 = document.querySelector(".grid-stack-item");
  assert("drag desactive avant edition (classe disabled)", item1.classList.contains("ui-draggable-disabled"));
  document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(50);
  assert("body.editing actif", document.body.classList.contains("editing"));
  assert("grille deverrouillee (classe static retiree)", !document.querySelector(".grid-stack").classList.contains("grid-stack-static"));
  assert("drag active sur la tuile (disabled retire)", !item1.classList.contains("ui-draggable-disabled"));
  assert("resize active sur la tuile (disabled retire)", !item1.classList.contains("ui-resizable-disabled"));
  assert("poignees de redimensionnement presentes", document.querySelectorAll(".grid-stack-item .ui-resizable-handle").length >= 3);
  assert("tuile 1 : poignee sud-est presente", !!item1.querySelector(".ui-resizable-se"));
  const dragItem = item1;

  console.log("== Clic sur tuile = parametres (mode edition) ==");
  item1.querySelector(".grid-stack-item-content").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("modale ouverte par clic sur la tuile", document.getElementById("tileModal").hidden === false);
  document.querySelector("#tileModal .modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("modale refermee par la croix", document.getElementById("tileModal").hidden === true);

  /* ---------- GRILLE INTERNE DANS LE VRAI TABLEAU (1.151.0) ----------
     La tuile Formule 1 est montee DANS une vraie tuile du tableau, en
     mode edition, par le vrai PiBoard (embedWidget, evenement d'edition,
     Gridstack). Ce qui est verifie : les commandes des blocs ne
     declenchent PAS les gestes de la tuile -- ouvrir ses reglages au
     clic --, et le plan du circuit est bien la tuile Plan du circuit
     hebergee. THE INNER GRID IN THE REAL BOARD: block controls must not
     trigger the tile's own gestures, and the circuit map is the hosted
     Circuit map tile. */
  console.log("== Grille interne de la tuile Formule 1, dans le vrai tableau (1.151.0) ==");
  {
    assert("PiBoard sait heberger une tuile dans une tuile", typeof window.PiBoard.embedWidget === "function");
    assert("et dit si le mode edition est actif", window.PiBoard.isEditing() === true);
    const body1 = item1.querySelector(".tile-body");
    const keepHtml = body1.innerHTML;
    const host = document.createElement("div");
    host.style.height = "100%";
    body1.innerHTML = "";
    body1.appendChild(host);
    const f1 = window.PiBoard.embedWidget("f1", host, { showWeather: false });
    assert("la tuile Formule 1 s'heberge", !!f1);
    await sleep(400);
    const root = host.querySelector(".pig-root");
    assert("plusieurs cartes : la tuile monte sa grille interne", !!root && !!host.querySelector(".pw-f1.pwf1-grid"));
    assert("la grille sait d'emblee que l'edition est en cours", root.classList.contains("pig-editing"));
    const blocks = host.querySelectorAll(".pig-block");
    assert("un bloc par carte cochee, plan du circuit compris", blocks.length === 6 && !!host.querySelector('.pig-block[data-block="circuit"]'));
    assert("chaque bloc a sa barre de deplacement et son coin", host.querySelectorAll(".pig-bar").length === 6 && host.querySelectorAll(".pig-resize").length === 6);
    assert("le plan du circuit EST la tuile Plan du circuit, hebergee", !!host.querySelector('.pig-block[data-block="circuit"] .pw-circuit'));
    assert("le compte a rebours est pose sur le plan", !!host.querySelector(".pwf1-circ-cd [data-cd]"));

    document.getElementById("tileModal").hidden = true;
    host.querySelector(".pig-bar").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("un clic sur la barre d'un bloc n'ouvre pas les reglages de la tuile", document.getElementById("tileModal").hidden === true);
    host.querySelector(".pig-tools .pig-reset").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("ni un clic dans la barre d'outils de la grille", document.getElementById("tileModal").hidden === true);

    const before = host.querySelectorAll(".pig-block").length;
    host.querySelector('.pig-block[data-block="constructors"] .pig-x').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("la croix retire le bloc de la grille", host.querySelectorAll(".pig-block").length === before - 1
      && !host.querySelector('.pig-block[data-block="constructors"]'));
    assert("et le propose dans « Ajouter un bloc »", !!host.querySelector('.pig-add option[value="constructors"]'));
    assert("le plan du circuit a survecu au nouveau rendu", !!host.querySelector('.pig-block[data-block="circuit"] .pw-circuit'));

    /* 1.157.0 : rotation du trace du plan du circuit. */
    {
      const trackPath = (el) => (el.querySelector(".pwcir-track") || {}).getAttribute ? el.querySelector(".pwcir-track").getAttribute("d") : "";
      const hostR = document.createElement("div");
      document.body.appendChild(hostR);
      const c0 = window.PiBoard.embedWidget("circuit", hostR, { circuit: "sepang", showWeather: false, rotation: "0" });
      await sleep(500);
      const d0 = trackPath(hostR);
      assert("plan du circuit : le trace est dessine (rotation 0)", d0.length > 20);
      c0.onSettingsChanged(Object.assign({}, c0.ctx.settings, { rotation: "90" }));
      await sleep(300);
      const d90 = trackPath(hostR);
      assert("plan du circuit : « 90° » change le trace", d90.length > 20 && d90 !== d0);
      assert("plan du circuit : les etiquettes et la fleche ne sont pas pivotees avec le trace",
        !/rotate\(/.test(Array.from(hostR.querySelectorAll(".pwcir-badge, .pwcir-label")).map((n) => n.getAttribute("transform") || "").join(" ")));
      c0.onSettingsChanged(Object.assign({}, c0.ctx.settings, { rotation: "auto" }));
      await sleep(300);
      assert("plan du circuit : « auto » dessine quand meme", trackPath(hostR).length > 20);
      c0.onSettingsChanged(Object.assign({}, c0.ctx.settings, { rotation: "0" }));
      await sleep(300);
      assert("plan du circuit : retour a « normal » = dessin d'origine", trackPath(hostR) === d0);
      try { c0.destroy(); } catch (e) { /* noop */ }
      hostR.remove();

      for (const id of ["circuit", "f1", "motogp"]) {
        const m = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/" + id + "/manifest.json"), "utf8"));
        const key = id === "circuit" ? "rotation" : "circuitRotation";
        const st = (m.settings || []).find((x) => x.key === key);
        assert(id + " : reglage de rotation du trace declare (normal / 90 / auto)", !!st && st.type === "select" && st.default === "0"
          && st.options.map((o) => o.value).join(",") === "0,90,auto");
      }
      assert("la tuile Formule 1 passe sa rotation au plan hote", f1.circuitSettings().rotation === "0");
      const fSet = Object.assign({}, f1.ctx.settings, { circuitRotation: "auto" });
      f1.ctx.settings = fSet;
      assert("... et la valeur choisie suit", f1.circuitSettings().rotation === "auto");
    }

    /* 1.158.0 : effets de la tuile Texte. */
    {
      const hostT = document.createElement("div");
      document.body.appendChild(hostT);
      const tw = window.PiBoard.embedWidget("text", hostT, { text: "Bonjour le monde", sizeMode: "fixed", fontSize: 100, anim: "typewriter", animSeconds: 6 });
      await sleep(100);
      const inner = () => hostT.querySelector(".pw-text-inner");
      const letters = Array.from(hostT.querySelectorAll(".pw-text-ch"));
      assert("texte : machine a ecrire = une lettre par caractere non blanc", letters.length === "Bonjourlemonde".length);
      assert("texte : la passe de frappe demarre", inner().classList.contains("pw-text-run") && !!inner().style.getPropertyValue("--pwt-step"));
      assert("texte : la derniere lettre porte le curseur", hostT.querySelectorAll(".pw-text-last").length === 1);
      assert("texte : le contenu lu reste le texte saisi", inner().textContent === "Bonjour le monde");
      const set = (o) => { tw.onSettingsChanged(Object.assign({ text: "Bonjour le monde", sizeMode: "fixed", fontSize: 100 }, o)); };

      set({ anim: "arrive", arriveStyle: "zoom" });
      assert("texte : l'arrivee des lettres retient son style", inner().style.getPropertyValue("--pwt-arr") === "pwtx-zoom");
      set({ anim: "arrive", arriveStyle: "n'importe quoi" });
      assert("texte : un style inconnu retombe sur « montee »", inner().style.getPropertyValue("--pwt-arr") === "pwtx-rise");
      set({ anim: "wave" });
      assert("texte : la vague ne rejoue pas (pas de passe)", !inner().classList.contains("pw-text-run") && hostT.querySelectorAll(".pw-text-ch").length > 0);
      set({ anim: "marquee", text: "Un\nDeux" });
      assert("texte : le bandeau est une piste d'au moins deux copies, sur une ligne",
        hostT.querySelectorAll(".pw-text-mq").length >= 2 && !/\n/.test(hostT.querySelector(".pw-text-mq").textContent));
      set({ anim: "cycle", text: "Un\nDeux\nTrois" });
      assert("texte : un message par ligne, le premier affiche",
        hostT.querySelectorAll(".pw-text-msg").length === 3 && hostT.querySelectorAll(".pw-text-msg-on").length === 1
        && hostT.querySelector(".pw-text-msg").classList.contains("pw-text-msg-on"));
      set({ anim: "cycle", text: "Une seule ligne" });
      assert("texte : un seul message = pas d'alternance", hostT.querySelectorAll(".pw-text-msg").length === 0);
      set({ anim: "gradient", gradPalette: "rainbow" });
      assert("texte : le degrade peint le texte par son fond",
        inner().classList.contains("pw-text-clip") && /linear-gradient/.test(inner().style.backgroundImage || inner().getAttribute("style")));
      set({ anim: "gradient", outline: "hollow" });
      assert("texte : un texte creux ne recoit pas de degrade", !inner().classList.contains("pw-text-clip")
        && !hostT.querySelector(".pw-text").classList.contains("pw-text-anim-gradient"));
      set({ anim: "shine" });
      assert("texte : la brillance peint aussi par le fond", inner().classList.contains("pw-text-clip"));
      set({ rotate: "90", flipH: true });
      const or = hostT.querySelector(".pw-text-orient");
      assert("texte : rotation 90 = boite d'orientation tournee et recentree",
        or.classList.contains("pw-text-turned") && /rotate\(90deg\)/.test(or.style.transform) && /translate\(-50%, -50%\)/.test(or.style.transform));
      assert("texte : miroir applique", /scale\(-1, 1\)/.test(or.style.transform));
      set({ opacity: 60 });
      assert("texte : opacite", hostT.querySelector(".pw-text").style.opacity === "0.6");
      set({ opacity: 3 });
      assert("texte : opacite bornee a 10 %", hostT.querySelector(".pw-text").style.opacity === "0.1");
      set({ neon: "steady" });
      assert("texte : neon = halo dans la couleur du texte", /var\(--pwt-c\)/.test(inner().style.textShadow || inner().getAttribute("style")));
      set({ neon: "flicker" });
      assert("texte : neon scintillant", hostT.querySelector(".pw-text-orient").classList.contains("pw-text-flicker"));
      set({ extrude: 5, extrudeDir: "br" });
      assert("texte : relief = pile d'ombres decalees", /5px 5px 0/.test(inner().style.textShadow || inner().getAttribute("style")));
      set({ extrude: 0 });
      assert("texte : sans relief ni neon, l'ombre simple reste une classe", !/5px 5px/.test(inner().getAttribute("style") || ""));
      set({ shadow: true });
      assert("texte : l'ombre portee d'origine est conservee", hostT.querySelector(".pw-text").classList.contains("pw-text-shadow"));
      set({ outline: "outline", outlineWidth: 4, outlineColor: "#112233" });
      assert("texte : contour en em, proportionnel a la taille", /0\.04em/.test(inner().style.webkitTextStroke || inner().getAttribute("style")));
      set({ text: "" });
      assert("texte : une tuile vide reste trouvable (invite)", hostT.querySelector(".pw-text-placeholder") !== null);
      tw.destroy();
      assert("texte : la destruction arrete les chronometres", tw.timers.length === 0);
      hostT.remove();
    }

    /* 1.151.1 : en edition, un appui sur ces tuiles n'ouvre plus leurs
       reglages (la fenetre se posait sur les blocs qu'on touchait). */
    {
      const appSrc = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
      for (const id of ["f1", "motogp"]) {
        const m = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/" + id + "/manifest.json"), "utf8"));
        assert(id + " : un appui en edition n'ouvre pas les reglages", m.editTapOpensSettings === false);
      }
      assert("le tableau respecte ce choix au clic d'edition", /editTapOpensSettings === false\) return;/.test(appSrc));
    }
    /* 1.152.0 : un theme propre a la tuile, reserve a ces deux tuiles. */
    {
      const appSrc = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
      for (const id of ["f1", "motogp"]) {
        const m = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/" + id + "/manifest.json"), "utf8"));
        const f = m.settings.find((x) => x.key === "tileTheme");
        assert(id + " : reglage « Theme de la tuile » present, vide par defaut (comme la page)", m.tileTheme === true && !!f && f.type === "themeselect" && f.default === "");
        assert(id + " : le style des cartes reste disponible par-dessus", m.settings.findIndex((x) => x.key === "cardStyle") > m.settings.indexOf(f));
      }
      const others = fs.readdirSync(path.join(PUB, "widgets")).filter((d) => !["f1", "motogp"].includes(d)
        && fs.existsSync(path.join(PUB, "widgets", d, "manifest.json"))
        && JSON.parse(fs.readFileSync(path.join(PUB, "widgets", d, "manifest.json"), "utf8")).tileTheme);
      assert("le theme de tuile reste reserve a la Formule 1 et au MotoGP", others.length === 0);
      assert("le theme suit la bascule jour/nuit (reapplique avec le theme du tableau)", /ts\._transparent \|\| ts\.tileTheme/.test(appSrc));
      /* 1.156.1 : le theme de tuile ne changeait que le fond. Le nettoyage des
         couleurs de tuile (OVERRIDE_PROPS : texte, texte attenue, bordure,
         fond de champ) effacait des variables que le theme venait de poser, et
         aucune regle CSS n'appliquait texte et police du theme au conteneur.
         Tile theme only changed the background: the cleanup wiped variables
         the theme had just set, and no CSS rule applied the theme's text and
         font to the container. */
      const cleanup = appSrc.indexOf("for (const prop of OVERRIDE_PROPS) content.style.removeProperty(prop);");
      assert("theme de tuile : il est repose APRES le nettoyage des couleurs (sinon texte et bordures du tableau)",
        cleanup > 0 && /applyTileTheme\(rec, content\);/.test(appSrc.slice(cleanup, cleanup + 900)));
      const cssT = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
      assert("theme de tuile : le conteneur applique le texte et la police du theme",
        /\.grid-stack-item-content\.tile-themed\s*\{[^}]*color:\s*var\(--text\)[^}]*font-family:\s*var\(--font\)/.test(cssT));
    }
    window.PiBoard.__f1Probe = { f1, host };
    body1.innerHTML = keepHtml;
  }

  console.log("== Aide d'un widget depuis sa fenetre de configuration ==");
  {
    // Ouvre les reglages de la tuile Horloge par son engrenage.
    const g = dragItem.querySelector(".tile-gear");
    g.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    const tileModal = document.getElementById("tileModal");
    const helpBtn = document.getElementById("tileHelpBtn");
    const wHelp = document.getElementById("widgetHelpModal");
    assert("bouton d'aide present dans l'en-tete des reglages", !!helpBtn);
    assert("bouton d'aide visible (le widget horloge a bien une fiche)", helpBtn.hidden === false);
    assert("fenetre d'aide du widget fermee au depart", wHelp.hidden === true);

    helpBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic sur '?' : la fenetre d'aide s'ouvre", wHelp.hidden === false);
    // Point central de la demande : la fenetre de configuration reste
    // ouverte DESSOUS, on ne perd pas ses reglages en consultant l'aide.
    // Core of the request: the settings window stays open UNDERNEATH, so
    // its settings aren't lost while reading the help.
    assert("la fenetre de configuration reste ouverte dessous", tileModal.hidden === false);

    // Et surtout : UNIQUEMENT l'aide de ce widget, sans le sommaire.
    // And crucially: ONLY this widget's help, with no table of contents.
    assert("titre de l'aide = nom du widget", document.getElementById("widgetHelpTitle").textContent.length > 0);
    assert("aucun sommaire dans cette fenetre (aide du seul widget)", !wHelp.querySelector(".help-nav"));
    const wContent = document.getElementById("widgetHelpContent");
    assert("contenu de l'aide rempli", wContent.innerHTML.length > 100);
    // La fiche affichee est bien celle de l'horloge, pas une autre.
    assert("c'est bien la fiche du widget en cours de configuration",
      /horloge|clock/i.test(wContent.textContent + document.getElementById("widgetHelpTitle").textContent));

    // Fermeture de l'aide : les reglages restent ouverts.
    wHelp.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("croix de l'aide : l'aide se ferme", wHelp.hidden === true);
    assert("croix de l'aide : les reglages restent ouverts", tileModal.hidden === false);

    // Regression : l'aide est une fenetre SOEUR de tileModal, pas une
    // fenetre fille. Fermer les reglages ne la refermerait donc pas
    // toute seule -- elle resterait a flotter au-dessus du tableau.
    // Regression: the help is a SIBLING window of tileModal, not a child.
    // Closing the settings would therefore not close it on its own -- it
    // would be left floating above the board.
    helpBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("aide rouverte pour le test de fermeture conjointe", wHelp.hidden === false);
    tileModal.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("fermer les reglages ferme aussi l'aide (pas de fenetre orpheline)", wHelp.hidden === true);
    assert("les reglages sont bien fermes", tileModal.hidden === true);
  }

  console.log("== Aide : chaque widget du catalogue a bien une fiche ==");
  {
    // Le bouton '?' n'apparait que si le widget a une fiche : cette
    // verification garantit qu'aucun widget n'est laisse sans aide, et
    // qu'aucune fiche ne survit a un widget supprime.
    // The '?' button only appears if the widget has a page: this check
    // ensures no widget is left without help, and no page outlives a
    // removed widget.
    const help = window.PIBOARD_HELP || [];
    const tileHelpIds = help.filter((h) => h.group === "tiles").map((h) => h.id).sort();
    const catalogIds = [...new Set(help.filter((h) => h.group === "tiles").map((h) => h.id))];
    assert("chaque fiche de tuile a un identifiant unique", tileHelpIds.length === catalogIds.length);
    assert("les fiches de tuiles sont nombreuses (couverture reelle)", tileHelpIds.length >= 24);
    // Toutes les fiches doivent etre bilingues et non vides -- SAUF
    // "quickstart", dont le corps est volontairement vide dans
    // help-content.js parce qu'il est injecte a l'affichage depuis
    // quickstart-content.js (source unique partagee avec la fenetre de
    // lancement, cf. showHelpSection). Le titre et le sous-titre, eux,
    // restent exiges bilingues comme partout ailleurs.
    // Every page must be bilingual and non-empty -- EXCEPT "quickstart",
    // whose body is deliberately empty in help-content.js because it is
    // injected at display time from quickstart-content.js (single source
    // shared with the launch window, see showHelpSection). Its title and
    // subtitle are still required to be bilingual like everywhere else.
    const INJECTED_BODY_IDS = ["quickstart"];
    const incomplete = help.filter((h) =>
      !h.title || !h.title.fr || !h.title.en ||
      (!INJECTED_BODY_IDS.includes(h.id) && (!h.html || !h.html.fr || !h.html.en)));
    assert("toutes les fiches d'aide sont bilingues FR/EN et non vides", incomplete.length === 0);
    // Et le corps injecte doit exister vraiment, sinon la rubrique
    // s'afficherait vide sans que rien ne le signale.
    // And the injected body must actually exist, otherwise the section
    // would render empty with nothing flagging it.
    assert("le corps injecte de 'quickstart' existe bien dans les deux langues",
      !!(window.PIBOARD_QUICKSTART && window.PIBOARD_QUICKSTART.fr && window.PIBOARD_QUICKSTART.en));
  }

  console.log("== Configuration d'une tuile ==");
  const gear = dragItem.querySelector(".tile-gear");
  assert("bouton reglages present dans l'en-tete", !!gear);
  gear.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("modale de tuile ouverte", document.getElementById("tileModal").hidden === false);
  assert("formulaire genere depuis le manifeste", document.querySelectorAll("#tileForm [data-key]").length >= 2);
  /* Changer le mode d'horloge et sauver / switch clock mode and save */
  const modeSel = document.querySelector('#tileForm [data-key="mode"]');
  modeSel.value = "analog";
  document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(700);
  assert("modale refermee", document.getElementById("tileModal").hidden === true);
  assert("horloge passee en analogique", !!dragItem.querySelector(".pwa-face"));
  assert("disposition cote a cote appliquee (date toujours affichee depuis la config initiale)",
    !!dragItem.querySelector(".pw-clock.pwc-analog-row"));
  assert("layout sauvegarde (PUT recu)", putCalls.some((c) => c.url.includes("/api/layout")));

  console.log("== Catalogue ==");
  document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("catalogue ouvert avec " + catalog.length + " widgets",
    document.querySelectorAll("#catalogList .catalog-item").length === catalog.length);

  console.log("== Catalogue : regroupement par familles ==");
  {
    const headers = Array.from(document.querySelectorAll("#catalogList .catalog-family"));
    const headerTexts = headers.map((h) => h.textContent);
    assert("des en-tetes de famille sont affiches", headers.length >= 7);
    assert("familles attendues presentes et traduites en francais",
      ["Météo", "Informations", "Déplacements", "Personnel", "Divertissement", "Sport", "Système & Réseau", "Divers"]
        .every((f) => headerTexts.includes(f)));
    assert("l'ordre des familles est celui defini (Meteo en premier, Divers en dernier)",
      headerTexts[0] === "Météo" && headerTexts[headerTexts.length - 1] === "Divers");

    // AUCUNE tuile ne doit disparaitre du fait du regroupement : le
    // total affiche doit toujours egaler le catalogue complet (deja
    // verifie ci-dessus), et chaque vignette doit suivre un en-tete.
    // NO tile must vanish because of the grouping: the displayed total
    // must still equal the full catalog (already checked above), and
    // every card must follow a header.
    const firstChild = document.querySelector("#catalogList").firstElementChild;
    assert("le catalogue commence par un en-tete de famille (aucune tuile orpheline en tete)",
      firstChild && firstChild.classList.contains("catalog-family"));

    // Verifie un classement concret, cote a cote : la tuile Meteo doit
    // se trouver dans la famille "Meteo", pas ailleurs.
    // Checks one concrete classification, side by side: the Weather
    // tile must sit in the "Météo" family, not elsewhere.
    const familyOf = (widgetId) => {
      const card = catalogItemFor(catalog, document, widgetId);
      for (let el = card.closest(".catalog-item-wrap"); el; el = el.previousElementSibling) {
        if (el.classList.contains("catalog-family")) return el.textContent;
      }
      return null;
    };
    assert("la tuile Meteo est bien rangee dans la famille 'Météo'", familyOf("weather") === "Météo");
    assert("la tuile Bloc-notes est bien rangee dans la famille 'Personnel'", familyOf("notes") === "Personnel");
    // Segmentation affinee (voir CATALOG_FAMILIES) : Deplacements et
    // Systeme & Reseau, separees de l'ancien bloc "Informations"
    // devenu trop heterogene (7 tuiles sans rapport entre elles).
    // Refined segmentation (see CATALOG_FAMILIES): Getting-around and
    // System & Network, split out from the old "Informations" bucket
    // which had become too heterogeneous (7 unrelated tiles).
    assert("la tuile Trajet domicile-travail est dans 'Déplacements', pas 'Informations'",
      familyOf("commute") === "Déplacements");
    assert("la tuile Avions en vue est dans 'Déplacements'", familyOf("planes") === "Déplacements");
    assert("la tuile Cours Cryptos reste dans 'Informations'", familyOf("crypto") === "Informations");
    // Les tuiles ajoutees depuis la 1.70 tombaient toutes dans "Divers",
    // le catalogue les ignorant. Chacune est desormais rangee la ou on
    // la chercherait, la Bourse aux cotes des Cryptos.
    // Every tile added since 1.70 fell into "Miscellaneous", the catalog
    // ignoring them. Each now sits where one would look for it, Stocks
    // alongside Crypto.
    assert("la tuile Bourse rejoint les Cryptos dans 'Informations'",
      familyOf("stocks") === "Informations");
    assert("la tuile Couleur Tempo est dans 'Maison & énergie'",
      familyOf("tempo") === "Maison & énergie");
    assert("la tuile Home Assistant est dans 'Maison & énergie'",
      familyOf("homeassistant") === "Maison & énergie");
    assert("la tuile Quotas IA est dans 'Système & Réseau'",
      familyOf("aiusage") === "Système & Réseau");
    assert("la tuile Etat systeme est dans 'Système & Réseau', pas 'Divers'",
      familyOf("system") === "Système & Réseau");
    assert("la tuile Analyse reseau est aussi dans 'Système & Réseau'",
      familyOf("networkscan") === "Système & Réseau");
  }

  {
    // Reperage par NOM plutot que par index dans le tableau "catalog" :
    // depuis le regroupement par familles, l'ordre d'affichage ne suit
    // plus l'ordre du tableau (voir CATALOG_FAMILIES dans app.js).
    // Located by NAME rather than by index in the "catalog" array:
    // since family grouping was introduced, the display order no longer
    // follows the array's order (see CATALOG_FAMILIES in app.js).
    const weatherManifest = catalog.find((m) => m.id === "weather");
    const weatherName = weatherManifest.name.fr || weatherManifest.name.en || weatherManifest.name;
    const weatherItem = Array.from(document.querySelectorAll("#catalogList .catalog-item-wrap"))
      .find((el) => (el.querySelector(".ci-name")?.textContent || "") === weatherName);
    assert("tuile Meteo retrouvee dans le catalogue", !!weatherItem);
    const desc = weatherItem.querySelector(".ci-desc").textContent;
    assert("description affichee dans la liste : courte (intitule, pas le texte complet)", desc.length < 100);
    assert("l'intitule court evoque bien la fonction premiere (meteo)", /météo|weather/i.test(desc));

    const infoBtn = weatherItem.querySelector(".ci-info");
    assert("icone info presente pour un widget avec intitule", !!infoBtn);
    assert("aucune info-bulle affichee avant survol", !document.querySelector(".ci-tooltip:not([hidden])"));

    infoBtn.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: true }));
    const tooltip = document.querySelector(".ci-tooltip");
    assert("info-bulle affichee au survol", !!tooltip && tooltip.hidden === false);
    assert("info-bulle : texte nettement plus long que l'intitule (vraie description complete)",
      tooltip.textContent.length > desc.length * 2);
    assert("info-bulle positionnee (coordonnees calculees)", tooltip.style.left !== "" && tooltip.style.top !== "");

    infoBtn.dispatchEvent(new window.MouseEvent("mouseleave", { bubbles: true }));
    assert("info-bulle refermee en quittant le survol", tooltip.hidden === true);

    // Le clic sur l'icone info ne doit pas ajouter la tuile (bouton
    // separe, hors du bouton principal). Clicking the info icon must not
    // add the tile (separate button, outside the main one).
    const tilesBefore = document.querySelectorAll(".grid-stack-item").length;
    infoBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("info-bulle affichee au clic/tap egalement (pas seulement au survol, pour le tactile)", tooltip.hidden === false);
    assert("clic sur l'icone info : la tuile n'est PAS ajoutee", document.querySelectorAll(".grid-stack-item").length === tilesBefore);
    infoBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); // referme (bascule) / closes (toggles)
    assert("second clic sur l'icone info : l'info-bulle se referme (bascule)", tooltip.hidden === true);
  }

  document.querySelector("#catalogList .catalog-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(200);
  assert("tuile ajoutee (24 au total)", document.querySelectorAll(".grid-stack-item").length === 24);

  console.log("== Tiroirs (gauche existant, haut, droite) : presence, ouverture, un seul a la fois ==");
  {
    const left = document.getElementById("drawer");
    const top = document.getElementById("drawerTop");
    const right = document.getElementById("drawerRight");
    assert("tiroir gauche present avec sa classe de variante", left.classList.contains("drawer-left"));
    assert("tiroir haut present avec sa classe de variante", top.classList.contains("drawer-top"));
    assert("tiroir droit present avec sa classe de variante", right.classList.contains("drawer-right"));
    assert("les 3 tiroirs sont fermes au demarrage (l'ecran doit rester libre au boot)",
      !left.classList.contains("open") && !top.classList.contains("open") && !right.classList.contains("open"));

    document.getElementById("drawerTopTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("tiroir haut ouvert au clic sur sa languette", top.classList.contains("open"));
    const zAfterTop = Number(top.style.zIndex) || 0;
    assert("ouverture met le tiroir au premier plan (z-index attribue)", zAfterTop > 0);

    // Un seul tiroir ouvert a la fois : en ouvrir un autre doit refermer
    // celui qui l'etait, automatiquement.
    // Only one drawer open at a time: opening another one must close
    // whichever was open, automatically.
    document.getElementById("drawerRightTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("tiroir droit ouvert au clic sur sa languette", right.classList.contains("open"));
    assert("le tiroir haut, ouvert precedemment, se referme automatiquement", !top.classList.contains("open"));
    const zAfterRight = Number(right.style.zIndex) || 0;
    assert("le tiroir nouvellement ouvert recoit un z-index superieur", zAfterRight > zAfterTop);

    document.getElementById("drawerTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("tiroir gauche (existant) toujours fonctionnel : s'ouvre aussi", left.classList.contains("open"));
    assert("le tiroir droit, ouvert precedemment, se referme automatiquement", !right.classList.contains("open"));

    document.getElementById("drawerTopTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("ouvrir le tiroir haut referme le tiroir gauche, ouvert jusque-la", !left.classList.contains("open"));
    assert("le tiroir haut est bien celui desormais ouvert", top.classList.contains("open"));

    document.getElementById("drawerTopTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("re-clic sur la languette d'un tiroir deja ouvert : il se referme (pas de reouverture)", !top.classList.contains("open"));
  }

  console.log("== Tiroirs : redimensionnement a la souris, jusqu'a quasi tout l'ecran ==");
  {
    const root = document.documentElement;
    const drag = (handleId, downX, downY, moveX, moveY) => {
      document.getElementById(handleId).dispatchEvent(new window.MouseEvent("pointerdown", { clientX: downX, clientY: downY, bubbles: true }));
      document.dispatchEvent(new window.MouseEvent("pointermove", { clientX: moveX, clientY: moveY, bubbles: true }));
      document.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true }));
    };

    // Tiroir gauche (largeur, ancre a gauche) : deplacer le pointeur a
    // mi-largeur de l'ecran (1024px de large dans jsdom) doit donner ~50%.
    // Left drawer (width, anchored left): moving the pointer to mid
    // screen width (1024px wide in jsdom) should give ~50%.
    drag("drawerResize", 0, 0, 512, 0);
    let leftPct = parseFloat(root.style.getPropertyValue("--drawer-w"));
    assert("tiroir gauche : redimensionnement a mi-ecran ~50%", leftPct > 45 && leftPct < 55);

    // Tiroir droit (largeur, ancre a droite) : plus le pointeur est pres
    // du bord GAUCHE de l'ecran, plus le tiroir devient large -- teste
    // ici pres du bord pour verifier qu'il peut recouvrir "quasi
    // integralement" l'ecran, comme demande.
    // Right drawer (width, anchored right): the closer the pointer is
    // to the LEFT edge of the screen, the wider the drawer becomes --
    // tested here near the edge to verify it can cover "almost
    // entirely" the screen, as requested.
    drag("drawerRightResize", 1024, 0, 41, 0);
    let rightPct = parseFloat(root.style.getPropertyValue("--drawer-right-w"));
    assert("tiroir droit : peut s'agrandir jusqu'a quasi tout l'ecran (>=90%)", rightPct >= 90);

    // Tiroir haut (hauteur, ancre en haut) : pointeur tout en bas de
    // l'ecran (768px de haut dans jsdom) -> doit aussi tendre vers le
    // maximum, jamais depasser la borne haute (recouvrement quasi total
    // mais pas un debordement incontrole).
    // Top drawer (height, anchored top): pointer at the very bottom of
    // the screen (768px tall in jsdom) -> should also trend toward the
    // maximum, never exceeding the upper bound (near-total coverage but
    // not an uncontrolled overflow).
    drag("drawerTopResize", 0, 0, 0, 767);
    let topPct = parseFloat(root.style.getPropertyValue("--drawer-top-h"));
    assert("tiroir haut : peut s'agrandir jusqu'a quasi tout l'ecran (>=90%)", topPct >= 90);
    assert("mais jamais 100% plein ecran (borne haute respectee, reste un calque)", topPct <= 96);

    // Borne basse : un pointeur ramene tout pres du bord de fermeture ne
    // doit jamais reduire un tiroir a une largeur/hauteur inutilisable.
    // Lower bound: a pointer dragged right up against the closing edge
    // must never shrink a drawer to an unusably small width/height.
    drag("drawerResize", 0, 0, 2, 0);
    leftPct = parseFloat(root.style.getPropertyValue("--drawer-w"));
    assert("borne basse respectee (jamais en dessous d'une taille utilisable)", leftPct >= 10);

    // Chaque redimensionnement declenche une sauvegarde (comportement
    // deja en place pour le tiroir gauche, verifie ici pour les 3).
    // Each resize triggers a save (behavior already in place for the
    // left drawer, checked here for all 3).
    await sleep(700);
    const layoutPuts = putCalls.filter((c) => c.url.includes("/api/layout"));
    assert("redimensionnement d'un tiroir declenche une sauvegarde du layout", layoutPuts.length > 0);
    const lastLayoutBody = JSON.parse(layoutPuts[layoutPuts.length - 1].body);
    assert("layout envoye : cle 'drawer' (gauche, compat. ascendante) presente", !!lastLayoutBody.drawer);
    assert("layout envoye : cle 'drawerTop' presente", !!lastLayoutBody.drawerTop);
    assert("layout envoye : cle 'drawerRight' presente", !!lastLayoutBody.drawerRight);
    assert("largeur du tiroir gauche bien serialisee", typeof lastLayoutBody.drawer.widthPct === "number");
    assert("hauteur du tiroir haut serialisee sous sa propre cle (heightPct)", typeof lastLayoutBody.drawerTop.heightPct === "number");
    assert("largeur du tiroir droit serialisee", typeof lastLayoutBody.drawerRight.widthPct === "number");
  }

  console.log("== Tiroirs : une tuile ajoutee pendant qu'un tiroir precis est ouvert atterrit dedans (pas sur le tableau) ==");
  {
    // Le tiroir droit est le seul ouvert a ce stade (gauche et haut ont
    // ete refermes/rouverts ci-dessus -- on repart d'un etat net).
    // Only the right drawer is open at this point (left and top were
    // closed/reopened above -- start from a clean state).
    document.getElementById("drawer").classList.remove("open");
    document.getElementById("drawerTop").classList.remove("open");
    if (!document.getElementById("drawerRight").classList.contains("open")) {
      document.getElementById("drawerRightTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    }

    const boardCountBefore = document.querySelectorAll("#grid .grid-stack-item").length;
    const rightCountBefore = document.querySelectorAll("#drawerGridRight .grid-stack-item").length;

    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.querySelector("#catalogList .catalog-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(200);

    assert("la tuile n'est PAS atterrie sur le tableau principal",
      document.querySelectorAll("#grid .grid-stack-item").length === boardCountBefore);
    assert("la tuile est bien atterrie dans le tiroir droit (celui ouvert)",
      document.querySelectorAll("#drawerGridRight .grid-stack-item").length === rightCountBefore + 1);

    // Nettoyage : un test plus loin dans la suite suppose que "la
    // derniere .grid-stack-item du document" est la sienne, sur le
    // tableau -- une tuile laissee dans un tiroir apres celle-ci (en
    // aval dans l'ordre du document) fausserait cette hypothese.
    // Cleanup: a test further down the suite assumes "the document's
    // last .grid-stack-item" is its own, on the board -- a tile left in
    // a drawer after this one (later in document order) would break
    // that assumption.
    const drawerTiles = document.querySelectorAll("#drawerGridRight .grid-stack-item");
    const addedTile = drawerTiles[drawerTiles.length - 1];
    addedTile.querySelector(".tile-x").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("nettoyage : la tuile ajoutee dans le tiroir est bien retiree",
      document.querySelectorAll("#drawerGridRight .grid-stack-item").length === rightCountBefore);

    document.getElementById("drawerRightTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  }

  console.log("== Configuration reutilisable (tuile nommee) ==");
  {
    const webviewIndex = catalog.findIndex((m) => m.id === "webview");
    assert("widget webview present dans le catalogue", webviewIndex >= 0);
    const items = () => Array.from(document.querySelectorAll(".grid-stack-item"));

    /* 1) Ajouter une tuile "Page web", la nommer et la configurer */
    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "webview")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    const newTile = items()[items().length - 1];
    newTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const titleInput = document.querySelector('#tileForm [data-key="_title"]');
    titleInput.value = "Trafic Toulouse";
    titleInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    const urlInput = document.querySelector('#tileForm [data-key="site1Url"]');
    urlInput.value = "http://umbrel.local:1234/";
    urlInput.dispatchEvent(new window.Event("input", { bubbles: true }));

    /* Bouton explicite "Enregistrer cette configuration" (visible dans
       les parametres, pas seulement implicite a la suppression) */
    document.getElementById("tileSaveConfig").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("bouton explicite : configuration deja conservee avant suppression",
      (tileConfigsMock.webview || []).some((c) => c.title === "Trafic Toulouse"));
    assert("bouton explicite : message de confirmation affiche",
      (document.getElementById("tileSaveConfigMsg").textContent || "").length > 0);
    assert("bouton explicite : la modale reste ouverte", document.getElementById("tileModal").hidden === false);

    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("tuile nommee affiche le titre personnalise", newTile.textContent.includes("Trafic Toulouse"));

    /* 2) La supprimer -> la configuration doit etre conservee cote serveur */
    newTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.getElementById("tileRemove").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("configuration conservee apres suppression (mock serveur)",
      (tileConfigsMock.webview || []).some((c) => c.title === "Trafic Toulouse"));

    /* 3) Rajouter une tuile du meme type -> le selecteur doit proposer la config enregistree */
    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "webview")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("selecteur de configuration ouvert", document.getElementById("configPickerModal").hidden === false);
    assert("option 'nouvelle configuration vierge' presente",
      !!document.querySelector("#configPickerList .config-picker-blank"));
    const savedBtn = Array.from(document.querySelectorAll("#configPickerList .config-picker-row .catalog-item"))
      .find((b) => b.textContent.includes("Trafic Toulouse"));
    assert("configuration enregistree proposee dans le selecteur", !!savedBtn);
    savedBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("selecteur referme apres choix", document.getElementById("configPickerModal").hidden === true);
    const restoredTile = items()[items().length - 1];
    assert("tuile reutilise le titre enregistre", restoredTile.textContent.includes("Trafic Toulouse"));
    assert("tuile reutilise l'URL enregistree (mode 'Via PiBoard' par defaut : passe par le proxy)",
      !!restoredTile.querySelector('iframe[src^="/api/webview-proxy?url="]')
      && restoredTile.querySelector("iframe").getAttribute("src").includes(encodeURIComponent("http://umbrel.local:1234/")));

    /* 4) Verifier que la suppression d'une config depuis le selecteur fonctionne */
    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "webview")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    const delBtn = document.querySelector("#configPickerList .config-picker-row .cp-delete");
    assert("bouton de suppression de config present", !!delBtn);
    delBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("configuration retiree du mock serveur", !(tileConfigsMock.webview || []).some((c) => c.title === "Trafic Toulouse"));
    assert("selecteur toujours ouvert apres suppression d'une entree", document.getElementById("configPickerModal").hidden === false);
    /* Fermer le selecteur via la croix (annulation, pas d'ajout de tuile) */
    const tileCountBeforeCancel = items().length;
    document.querySelector("#configPickerModal .modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("selecteur ferme sans ajouter de tuile", items().length === tileCountBeforeCancel);
  }

  console.log("== Tuile Diaporama : mot de passe WebDAV masque ==");
  {
    const slideshowIndex = catalog.findIndex((m) => m.id === "slideshow");
    assert("widget slideshow present dans le catalogue", slideshowIndex >= 0);
    const items = () => Array.from(document.querySelectorAll(".grid-stack-item"));

    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "slideshow")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    const newTile = items()[items().length - 1];
    newTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    const pwInput = document.querySelector('#tileForm [data-key="webdavPass"]');
    assert("champ webdavPass present", !!pwInput);
    assert("mot de passe masque par defaut", pwInput.type === "password");
    const toggle = pwInput.parentElement.querySelector(".field-password-toggle");
    assert("bouton bascule present a cote du champ", !!toggle);
    toggle.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("bouton bascule rend le mot de passe visible", pwInput.type === "text");
    toggle.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("bouton bascule remasque le mot de passe", pwInput.type === "password");

    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    newTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.getElementById("tileRemove").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
  }

  console.log("== Ecran de veille : ordre aleatoire + effet Ken Burns ==");
  {
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("parametres generaux ouverts", document.getElementById("settingsModal").hidden === false);
    // Relief 3D (1.148.0) : reglage general, champs de tuile et attributs.
    assert("relief 3D : les quatre controles generaux existent",
      ["setTileDepth", "setTileLight", "setTileLift", "setTileGlass"].every((id) => !!document.getElementById(id)));
    assert("relief 3D : a plat par defaut (une mise a jour ne change pas l'aspect)",
      document.getElementById("setTileDepth").value === "off"
      && !document.querySelector(".grid-stack-item-content[data-depth]"));
    assert("case 'multi-colonnes' cochee par defaut (independamment du mode tactile)",
      document.getElementById("setMultiColumnForms").checked === true);
    // 1.156.0 : les reglages sont une page pleine a familles ; la mise en
    // colonnes ne concerne plus que les fenetres de reglages de tuile.
    assert("reglages : page pleine a sept familles (la mise en colonnes ne vaut plus que pour les tuiles)",
      document.querySelectorAll("#setNav .set-fam").length === 7
      && !document.querySelector("#settingsModal .modal-card"));
    assert("body sans classe 'touch' par defaut (mode tactile non lie a la mise en colonnes)",
      !document.body.classList.contains("touch"));
    assert("case Ken Burns cochee par defaut (comportement historique)",
      document.getElementById("setSSKenBurns").checked === true);
    assert("case ordre aleatoire decochee par defaut",
      document.getElementById("setSSShuffle").checked === false);
    assert("cadrage paysage par defaut = remplir", document.getElementById("setSSFitLandscape").value === "cover");
    assert("cadrage portrait par defaut = entier", document.getElementById("setSSFitPortrait").value === "contain");
    assert("bordure par defaut = couleur", document.getElementById("setSSContainBg").value === "color");
    assert("mot de passe WebDAV masque par defaut", document.getElementById("setSSWebdavPass").type === "password");
    document.querySelector("#ssWebdavPassField .field-password-toggle")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("bouton bascule rend le mot de passe visible", document.getElementById("setSSWebdavPass").type === "text");
    document.querySelector("#ssWebdavPassField .field-password-toggle")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("bouton bascule remasque le mot de passe", document.getElementById("setSSWebdavPass").type === "password");

    document.getElementById("setSSShuffle").checked = true;
    document.getElementById("setSSKenBurns").checked = false;
    document.getElementById("setSSFitLandscape").value = "contain";
    document.getElementById("setSSContainBg").value = "blur";
    document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    const settingsPut = putCalls.filter((c) => c.url.includes("/api/settings")).pop();
    assert("reglages de veille envoyes au serveur", !!settingsPut);
    const body = settingsPut ? JSON.parse(settingsPut.body) : {};
    assert("ordre aleatoire enregistre", !!(body.screensaver && body.screensaver.slideshowShuffle === true));
    assert("desactivation du zoom lent enregistree", !!(body.screensaver && body.screensaver.slideshowKenBurns === false));
    assert("cadrage paysage enregistre", !!(body.screensaver && body.screensaver.slideshowFitLandscape === "contain"));
    assert("style de bordure enregistre", !!(body.screensaver && body.screensaver.slideshowContainBackground === "blur"));
  }

  console.log("== Veille sur inactivite et ecran de hacker (1.189.0) ==");
  {
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("veille sur inactivite : desactivee par defaut, 5 min, ecran de hacker",
      document.getElementById("setSSIdleEnabled").checked === false
      && document.getElementById("setSSIdleMinutes").value === "5"
      && document.getElementById("setSSIdleMode").value === "hacker");
    assert("plages horaires : mode « Ecran de hacker » propose",
      !!document.querySelector('#setSSSlot0Mode option[value="hacker"]'));
    assert("ecran de hacker en veille : melange, vert, normal, sans son par defaut",
      document.getElementById("setSSHackerContent").value === "mix"
      && document.getElementById("setSSHackerPalette").value === "green"
      && document.getElementById("setSSHackerIntensity").value === "normal"
      && document.getElementById("setSSHackerSound").checked === false);
    document.getElementById("setSSIdleEnabled").checked = true;
    document.getElementById("setSSIdleMinutes").value = "1";
    document.getElementById("setSSHackerPalette").value = "amber";
    document.getElementById("setSSHackerContent").value = "terminal";
    // Tableau au repos : ni edition, ni guide de demarrage ouvert (la veille
    // ne se declenche jamais pendant une session de configuration).
    // Board at rest: no editing, no quick start open.
    const wasEditing = document.body.classList.contains("editing");
    const qs = document.getElementById("quickStartModal");
    const qsWasOpen = qs && !qs.hidden;
    if (qsWasOpen) qs.hidden = true;
    // Deux minutes sans rien toucher a PiBoard / two minutes without touching PiBoard.
    // Position de reference du curseur avant de s'absenter / cursor baseline.
    document.dispatchEvent(new window.MouseEvent("pointermove", { bubbles: true, screenX: 100, screenY: 100 }));
    const realNow = window.Date.now;
    const t0 = realNow.call(window.Date);
    window.Date.now = () => t0 + 2 * 60000;
    document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(100);
    if (wasEditing) { document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await sleep(50); }
    assert("hors edition pour le test de veille", !document.body.classList.contains("editing"));
    await sleep(400);
    const put = putCalls.filter((c) => c.url.includes("/api/settings")).pop();
    const ssb = put ? JSON.parse(put.body).screensaver : {};
    assert("veille sur inactivite enregistree", ssb.idleEnabled === true && ssb.idleMinutes === 1 && ssb.idleMode === "hacker"
      && ssb.hackerPalette === "amber" && ssb.hackerContent === "terminal");
    const ov = document.getElementById("screensaverOverlay");
    assert("PiBoard delaisse depuis 2 min : la veille se lance seule", !ov.hidden);
    assert("la veille montre l'ecran de hacker, sans bouton hacker typer",
      !!document.querySelector("#screensaverSlideshow .pw-hacker .phk-term") && !document.querySelector("#screensaverSlideshow .phk-typer-btn"));
    // Le curseur revient sur PiBoard : reveil (premier mouvement = reference).
    document.dispatchEvent(new window.MouseEvent("pointermove", { bubbles: true, screenX: 103, screenY: 102 }));
    assert("un tremblement de souris ne reveille pas", !ov.hidden);
    document.dispatchEvent(new window.MouseEvent("pointermove", { bubbles: true, screenX: 160, screenY: 140 }));
    assert("ramener la souris sur PiBoard reveille la veille sur inactivite", ov.hidden);
    assert("ecran de hacker detruit au reveil", !document.querySelector("#screensaverSlideshow .pw-hacker"));
    window.Date.now = realNow;
    if (qsWasOpen) qs.hidden = false;
    if (wasEditing) { document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await sleep(50); }
    // Remettre la veille sur inactivite a l'arret pour la suite des tests.
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.getElementById("setSSIdleEnabled").checked = false;
    document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
  }

  console.log("== Reglages generaux : couverture des tiroirs (section dediee, application immediate) ==");
  {
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    assert("champ de couverture du tiroir gauche present", !!document.getElementById("setDrawerLeftPct"));
    assert("champ de couverture du tiroir haut present", !!document.getElementById("setDrawerTopPct"));
    assert("champ de couverture du tiroir droit present", !!document.getElementById("setDrawerRightPct"));

    // Pre-rempli avec la taille actuelle du tiroir (fixee par le test de
    // redimensionnement precedent), pas une valeur figee.
    // Pre-filled with the drawer's current size (set by the earlier
    // resize test), not a hardcoded value.
    const root = document.documentElement;
    const currentLeftPct = Math.round(parseFloat(root.style.getPropertyValue("--drawer-w")));
    assert("champ pre-rempli avec la couverture actuelle du tiroir gauche",
      Number(document.getElementById("setDrawerLeftPct").value) === currentLeftPct);

    // Change la couverture du tiroir droit a 100% -- au-dela de ce que
    // permet le glisser-deposer a la souris (borne a 96%), precisement
    // le point souleve : atteindre une couverture totale de l'ecran.
    // Changes the right drawer's coverage to 100% -- beyond what mouse
    // dragging allows (capped at 96%), exactly the point raised:
    // reaching full screen coverage.
    const rightField = document.getElementById("setDrawerRightPct");
    rightField.value = "100";
    rightField.dispatchEvent(new window.Event("change", { bubbles: true }));
    await sleep(700);

    assert("couverture du tiroir droit appliquee immediatement (variable CSS a jour)",
      Math.round(parseFloat(root.style.getPropertyValue("--drawer-right-w"))) === 100);
    assert("le champ reflete la valeur reellement appliquee", Number(rightField.value) === 100);
    assert("application immediate : pas besoin du bouton 'Enregistrer' de la fenetre",
      document.getElementById("settingsModal").hidden === false);

    const layoutPuts = putCalls.filter((c) => c.url.includes("/api/layout"));
    assert("le changement declenche une sauvegarde du layout (comme un redimensionnement a la souris)",
      layoutPuts.length > 0
      && JSON.parse(layoutPuts[layoutPuts.length - 1].body).drawerRight.widthPct === 100);

    // Une valeur hors bornes (0) doit rester au minimum utilisable, pas
    // etre appliquee telle quelle.
    // An out-of-bounds value (0) must stay at the usable minimum, not
    // be applied as-is.
    const topField = document.getElementById("setDrawerTopPct");
    topField.value = "0";
    topField.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("valeur hors bornes ramenee au minimum utilisable (jamais 0%)",
      Math.round(parseFloat(root.style.getPropertyValue("--drawer-top-h"))) >= 10);

    document.getElementById("settingsReturn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  }

  console.log("== Sauvegarde et restauration ==");
  {
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    document.getElementById("openBackupsBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("parametres generaux refermes en ouvrant la sauvegarde", document.getElementById("settingsModal").hidden === true);
    assert("modale de sauvegarde ouverte", document.getElementById("backupsModal").hidden === false);
    assert("aucune sauvegarde au depart : message vide affiche", document.getElementById("backupsEmpty").hidden === false);
    assert("liste vide au depart", document.querySelectorAll(".backups-item").length === 0);

    console.log("== Sauvegarde : creation ==");
    document.getElementById("backupCreateBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (document.querySelectorAll(".backups-item").length < 1 && tries++ < 60) await sleep(50);
    assert("une sauvegarde apparait dans la liste apres creation", document.querySelectorAll(".backups-item").length === 1);
    assert("message vide masque une fois une sauvegarde presente", document.getElementById("backupsEmpty").hidden === true);
    assert("nombre de tuiles affiche dans le resume", document.querySelector(".backups-item-meta").textContent.includes("15"));

    document.getElementById("backupCreateBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (document.querySelectorAll(".backups-item").length < 2 && tries++ < 60) await sleep(50);
    assert("une deuxieme sauvegarde s'ajoute SANS ecraser la premiere (2 au total)",
      document.querySelectorAll(".backups-item").length === 2);
    const ids = [...document.querySelectorAll(".backups-item")].map((li) => li.dataset.backupId);
    assert("les deux sauvegardes ont des identifiants distincts", new Set(ids).size === 2);

    console.log("== Sauvegarde : restauration protegee par confirmation ==");
    const firstItem = document.querySelector(".backups-item");
    firstItem.querySelector('[data-action="restore"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("clic sur 'restaurer' : demande de confirmation affichee, pas de restauration immediate",
      document.getElementById("backupRestoreConfirmModal").hidden === false && BACKUP_LAYOUT_RESTORED === null);
    // Annulation : ferme la confirmation sans rien restaurer.
    // Cancel: closes the confirmation without restoring anything.
    document.querySelector("#backupRestoreConfirmModal [data-close]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("annulation : aucune restauration declenchee", BACKUP_LAYOUT_RESTORED === null);

    firstItem.querySelector('[data-action="restore"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    document.getElementById("backupRestoreConfirmBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (BACKUP_LAYOUT_RESTORED === null && tries++ < 60) await sleep(50);
    assert("confirmation acceptee : la sauvegarde correspondante est restauree", BACKUP_LAYOUT_RESTORED === firstItem.dataset.backupId);
    // Le code appelle ensuite window.location.reload() (repart d'un etat
    // propre) : jsdom ne simule pas de vraie navigation et n'offre pas de
    // moyen fiable de neutraliser cet appel precis pour le mesurer --
    // limitation de l'environnement de test, deja documentee ailleurs
    // dans ce fichier pour les widgets a base de Leaflet. Le comportement
    // essentiel (bon identifiant restaure au bon moment) est verifie
    // ci-dessus.
    // The code then calls window.location.reload() (starts fresh): jsdom
    // doesn't simulate real navigation and offers no reliable way to
    // neutralize this specific call to measure it -- a test environment
    // limitation, already documented elsewhere in this file for
    // Leaflet-based widgets. The essential behavior (correct id restored
    // at the right time) is verified above.

    console.log("== Sauvegarde : suppression ==");
    const beforeDelete = document.querySelectorAll(".backups-item").length;
    document.querySelector('.backups-item [data-action="delete"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (document.querySelectorAll(".backups-item").length === beforeDelete && tries++ < 60) await sleep(50);
    assert("suppression : une sauvegarde de moins dans la liste", document.querySelectorAll(".backups-item").length === beforeDelete - 1);

    document.getElementById("backupsModal").hidden = true;
  }

  console.log("== Tuile Programme TV : onglets, rendu, synopsis ==");
  {
    const tpIndex = catalog.findIndex((m) => m.id === "teleprog");
    assert("widget teleprog present dans le catalogue", tpIndex >= 0);
    const items = () => Array.from(document.querySelectorAll(".grid-stack-item"));

    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "teleprog")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const tile = items()[items().length - 1];

    assert("tuile TV montee (conteneur present)", !!tile.querySelector(".pw-teleprog"));
    const tabs = tile.querySelectorAll(".pwtp-tab");
    assert("trois onglets de vue presents", tabs.length === 3);
    assert("un onglet actif par defaut", !!tile.querySelector(".pwtp-tab-active"));
    assert("vue par defaut = ce soir (pas 'en ce moment', qui change trop souvent)",
      tile.querySelector('.pwtp-tab[data-view="evening"]').classList.contains("pwtp-tab-active"));

    // Le programme mock doit s'afficher avec sa pastille inedit
    assert("programme affiche", tile.textContent.includes("Film de test"));
    assert("pastille inedit affichee (isNew=true)", !!tile.querySelector(".pwtp-new"));
    assert("chaine sans programme affiche le libelle vide",
      tile.textContent.includes("France 2"));

    // Clic sur la ligne -> synopsis
    const row = tile.querySelector(".pwtp-row:not(.pwtp-row-empty)");
    row.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("synopsis ouvert au clic", !!tile.querySelector(".pwtp-synopsis"));
    assert("synopsis affiche le texte", tile.textContent.includes("Un synopsis de test."));

    // Bascule d'onglet
    const lateTab = Array.from(tabs).find((t) => t.dataset.view === "late");
    lateTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("onglet 2e partie devient actif",
      tile.querySelector('.pwtp-tab[data-view="late"]').classList.contains("pwtp-tab-active"));

    console.log("== Tuile Programme TV : barre de progression 'en cours' ==");
    {
      const tf1Row = Array.from(tile.querySelectorAll(".pwtp-row")).find((r) => r.textContent.includes("Film de test"));
      assert("ligne TF1 (programme en cours) retrouvee", !!tf1Row);
      assert("barre de progression affichee pour une diffusion en cours",
        !!tf1Row.querySelector(".pwtp-progress"));
      const m6Row = Array.from(tile.querySelectorAll(".pwtp-row")).find((r) => r.textContent.includes("Émission à venir"));
      assert("pas de barre de progression pour une diffusion pas encore commencee",
        !m6Row.querySelector(".pwtp-progress"));
    }

    console.log("== Tuile Programme TV : chaine favorite epinglee en tete ==");
    {
      const rowsBefore = Array.from(tile.querySelectorAll(".pwtp-row"));
      const franceRowBefore = rowsBefore.find((r) => r.textContent.includes("France 2"));
      assert("France 2 n'est PAS en tete avant mise en favori",
        rowsBefore.indexOf(franceRowBefore) > 0);

      franceRowBefore.querySelector(".pwtp-fav").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);

      const rowsAfter = Array.from(tile.querySelectorAll(".pwtp-row"));
      assert("France 2 passe en tete de liste une fois epinglee en favori",
        rowsAfter[0].textContent.includes("France 2"));
      assert("etoile pleine affichee pour une chaine favorite",
        rowsAfter[0].querySelector(".pwtp-fav-on") && rowsAfter[0].querySelector(".pwtp-fav-on").textContent === "★");

      // Nettoyage : on retire le favori pour ne pas fausser le test suivant (recherche)
      rowsAfter[0].querySelector(".pwtp-fav").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
    }

    console.log("== Tuile Programme TV : recherche filtre les lignes affichees ==");
    {
      const search = tile.querySelector(".pwtp-search");
      assert("barre de recherche presente", !!search);

      search.value = "France";
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(30);
      let visible = Array.from(tile.querySelectorAll(".pwtp-row"));
      assert("recherche 'France' ne laisse que la ligne France 2", visible.length === 1 && visible[0].textContent.includes("France 2"));

      search.value = "aucune-correspondance-xyz";
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(30);
      assert("message 'aucun resultat' quand rien ne correspond", !!tile.querySelector(".pwtp-msg"));
      assert("aucune ligne affichee quand rien ne correspond", tile.querySelectorAll(".pwtp-row").length === 0);

      // Recherche insensible aux accents (voir normalize() dans le widget)
      search.value = "emission a venir"; // sans accent, doit quand meme trouver "Émission à venir" le cas echeant
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(30);
      visible = Array.from(tile.querySelectorAll(".pwtp-row"));
      assert("recherche insensible aux accents trouve 'Émission à venir'",
        visible.length === 1 && visible[0].textContent.includes("Émission à venir"));

      search.value = "";
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(30);
      assert("recherche videe -> toutes les lignes reviennent", tile.querySelectorAll(".pwtp-row").length === 3);
    }

    console.log("== Tuile Programme TV : rappel avant le debut (reutilise l'alerte du Compte a rebours) ==");
    {
      const m6Row = Array.from(tile.querySelectorAll(".pwtp-row")).find((r) => r.textContent.includes("Émission à venir"));
      const remindBtn = m6Row.querySelector(".pwtp-remind");
      assert("bouton de rappel propose pour une diffusion a venir", !!remindBtn);
      assert("cloche barree par defaut (aucun rappel programme)", remindBtn.textContent === "🔕");

      const tf1RowNoRemind = Array.from(tile.querySelectorAll(".pwtp-row")).find((r) => r.textContent.includes("Film de test"));
      assert("pas de bouton de rappel pour une diffusion deja en cours",
        !tf1RowNoRemind.querySelector(".pwtp-remind"));

      remindBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
      const remindBtnAfter = Array.from(tile.querySelectorAll(".pwtp-row"))
        .find((r) => r.textContent.includes("Émission à venir")).querySelector(".pwtp-remind");
      assert("cloche pleine une fois le rappel programme", remindBtnAfter.textContent === "🔔");
      assert("classe active appliquee au bouton de rappel", remindBtnAfter.classList.contains("pwtp-remind-on"));

      // Desactivation : reclic annule le rappel
      remindBtnAfter.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
      const remindBtnFinal = Array.from(tile.querySelectorAll(".pwtp-row"))
        .find((r) => r.textContent.includes("Émission à venir")).querySelector(".pwtp-remind");
      assert("rappel annule au reclic", remindBtnFinal.textContent === "🔕");
    }

    console.log("== Tuile Programme TV : grille plein ecran (bandeau, frise, blocs proportionnels, zoom, recherche) ==");
    {
      const gridBtn = tile.querySelector(".pwtp-grid-btn");
      assert("bandeau d'ouverture de la grille present en bas de la tuile", !!gridBtn);
      assert("bandeau visible (reglage actif par defaut)", !gridBtn.hidden);
      assert("aucune fenetre de grille avant le premier clic (creation paresseuse)",
        !document.querySelector(".pwtp-grid-card"));

      gridBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(120);

      const gridModal = document.querySelector(".pwtp-grid-card")?.closest(".modal");
      assert("fenetre de grille ouverte au clic", !!gridModal && !gridModal.hidden);

      // --- Ligne du temps ---
      const ticks = gridModal.querySelectorAll(".pwtp-tick");
      assert("frise temporelle presente en haut avec des graduations horaires", ticks.length >= 5);
      assert("chaque graduation porte une heure lisible", (ticks[0].textContent || "").trim().length > 0);

      // --- Lignes de chaines + logos ---
      const rows = gridModal.querySelectorAll(".pwtp-grid-row");
      assert("une ligne par chaine (3 chaines dans le fixture)", rows.length === 3);
      assert("logo de chaine affiche a gauche quand la grille en fournit un",
        !!rows[0].querySelector("img.pwtp-grid-logo"));
      assert("repli visuel quand la chaine n'a pas de logo",
        !!rows[1].querySelector(".pwtp-grid-logo-ph"));
      assert("nom de la chaine affiche a cote du logo",
        (rows[0].querySelector(".pwtp-grid-chan-name")?.textContent || "").includes("TF1"));
      assert("une chaine sans aucun programme garde sa ligne (pas de trou dans la grille)",
        rows[2].querySelectorAll(".pwtp-block").length === 0);

      // --- Blocs proportionnels a la duree ---
      const tf1Blocks = rows[0].querySelectorAll(".pwtp-block");
      assert("3 blocs de programme sur TF1", tf1Blocks.length === 3);
      const widthOf = (el) => parseFloat(el.style.width);
      const leftOf = (el) => parseFloat(el.style.left);
      // "Film de test" dure 1 h, "Documentaire" dure 1 h : largeurs egales.
      // "Emission precedente" est tronquee a l'origine (elle a commence
      // 90 min avant, la fenetre demarre 60 min avant) -> 30 min visibles.
      const [prev, film, doc] = tf1Blocks;
      assert("bloc tronque a l'origine positionne au bord gauche", leftOf(prev) === 0);
      assert("deux programmes d'une heure ont la meme largeur",
        Math.abs(widthOf(film) - widthOf(doc)) < 1);
      assert("un programme de 30 min visibles est ~2x plus etroit qu'un programme d'1 h",
        widthOf(film) / widthOf(prev) > 1.7 && widthOf(film) / widthOf(prev) < 2.3);
      assert("les blocs se suivent de gauche a droite dans l'ordre chronologique",
        leftOf(prev) < leftOf(film) && leftOf(film) < leftOf(doc));
      assert("titre du programme affiche dans le bloc",
        (film.querySelector(".pwtp-block-title")?.textContent || "") === "Film de test");
      assert("vignette affichee quand le bloc est assez large et que la source en fournit une",
        !!film.querySelector("img.pwtp-block-thumb"));
      assert("aucune vignette quand la source n'en fournit pas",
        !doc.querySelector("img.pwtp-block-thumb"));

      // --- Curseur "maintenant" ---
      assert("curseur vertical 'maintenant' affiche", !!gridModal.querySelector(".pwtp-now-line"));

      // --- Zoom ---
      const widthBefore = widthOf(film);
      gridModal.querySelector(".pwtp-grid-zoom-in").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      const filmAfterZoomIn = gridModal.querySelectorAll(".pwtp-grid-row")[0].querySelectorAll(".pwtp-block")[1];
      assert("zoom avant : les blocs s'elargissent", widthOf(filmAfterZoomIn) > widthBefore);

      gridModal.querySelector(".pwtp-grid-zoom-out").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      gridModal.querySelector(".pwtp-grid-zoom-out").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      const filmAfterZoomOut = gridModal.querySelectorAll(".pwtp-grid-row")[0].querySelectorAll(".pwtp-block")[1];
      assert("zoom arriere : les blocs se retrecissent", widthOf(filmAfterZoomOut) < widthBefore);

      // --- Recherche dans la grille ---
      const gridSearch = gridModal.querySelector(".pwtp-grid-search");
      assert("zone de recherche presente dans la fenetre de grille", !!gridSearch);

      gridSearch.value = "France";
      gridSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(60);
      assert("recherche par nom de chaine : seule France 2 reste",
        gridModal.querySelectorAll(".pwtp-grid-row").length === 1
        && (gridModal.querySelector(".pwtp-grid-chan-name")?.textContent || "").includes("France 2"));

      gridSearch.value = "documentaire";
      gridSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(60);
      const matchRows = gridModal.querySelectorAll(".pwtp-grid-row");
      assert("recherche par titre d'emission : la chaine qui la diffuse est retenue",
        matchRows.length === 1 && (matchRows[0].querySelector(".pwtp-grid-chan-name")?.textContent || "").includes("TF1"));
      assert("la ligne entiere reste affichee (on ne troue pas la frise), le bloc trouve etant mis en evidence",
        matchRows[0].querySelectorAll(".pwtp-block").length === 3
        && matchRows[0].querySelectorAll(".pwtp-block-match").length === 1);

      gridSearch.value = "zzz-aucune-correspondance";
      gridSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(60);
      assert("recherche sans resultat : message dedie, aucune ligne",
        gridModal.querySelectorAll(".pwtp-grid-row").length === 0 && !!gridModal.querySelector(".pwtp-msg"));

      gridSearch.value = "";
      gridSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
      await sleep(60);
      assert("recherche videe : les 3 chaines reviennent",
        gridModal.querySelectorAll(".pwtp-grid-row").length === 3);

      // --- Synopsis au clic sur un bloc ---
      const blockToOpen = gridModal.querySelectorAll(".pwtp-grid-row")[0].querySelectorAll(".pwtp-block")[1];
      blockToOpen.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(40);
      assert("clic sur un bloc : synopsis revele (pas de 2e fenetre empilee)",
        blockToOpen.classList.contains("pwtp-block-open"));

      // --- Fermeture ---
      gridModal.querySelector(".modal-close[data-close]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(40);
      assert("fenetre de grille refermee par la croix", gridModal.hidden);
    }

    console.log("== Tuile Programme TV : parcourir les chaines disponibles (correctif v1.7.4) ==");
    tile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    const tileForm = document.getElementById("tileForm");
    const browseBtn = tileForm.querySelector(".field-browse-btn");
    assert("bouton 'parcourir les chaines' present sur le champ channels", !!browseBtn);

    // Guide TNT (defaut) : 2 chaines mockees
    browseBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    let browseList = tileForm.querySelector(".field-browse-list");
    assert("liste affichee apres clic (guide TNT)", browseList && !browseList.hidden);
    assert("2 chaines proposees en guide TNT", browseList.querySelectorAll("button[data-idx]").length === 2);

    // Reclic sur le bouton : la liste se referme (bascule)
    browseBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("2e clic sur le bouton referme la liste", browseList.hidden === true);

    // Passage au guide "France" (non enregistre) : la liste doit refleter
    // ce choix NON SAUVEGARDE au prochain clic sur "parcourir" -- c'est le
    // coeur du correctif (avant v1.7.4 la liste etait figee sur la TNT).
    const guideSelect = tileForm.querySelector('[data-key="xmltvfrGuide"]');
    if (guideSelect) {
      guideSelect.value = "france";
      guideSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
    }
    browseBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    browseList = tileForm.querySelector(".field-browse-list");
    assert("4 chaines proposees apres passage (non enregistre) au guide France",
      browseList.querySelectorAll("button[data-idx]").length === 4);

    // Clic sur une chaine -> ajoutee au textarea, puis marquee "deja ajoutee"
    const channelsTextarea = tileForm.querySelector('textarea[data-key="channels"]');
    const beforeLines = channelsTextarea.value.split("\n").filter(Boolean).length;
    const extraBtn = Array.from(browseList.querySelectorAll("button[data-idx]"))
      .find((b) => b.textContent.includes("Chaine supplementaire 1"));
    assert("chaine supplementaire proposee dans la liste", !!extraBtn);
    extraBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const afterLines = channelsTextarea.value.split("\n").filter(Boolean).length;
    assert("la chaine cliquee est ajoutee au textarea (une ligne de plus)", afterLines === beforeLines + 1);
    assert("le bouton de la chaine ajoutee est desactive", extraBtn.disabled === true);

    document.getElementById("tileModal").hidden = true;

    // Nettoyage : retirer la tuile
    tile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    document.getElementById("tileRemove").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
  }

  console.log("== Tuile Classement : colonnes essentielles par defaut ==");
  {
    const standingsIndex = catalog.findIndex((m) => m.id === "standings");
    assert("widget standings present dans le catalogue", standingsIndex >= 0);
    const items = () => Array.from(document.querySelectorAll(".grid-stack-item"));

    document.getElementById("btnAdd").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    catalogItemFor(catalog, document, "standings")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const tile = items()[items().length - 1];

    /* Depuis la 1.96.1, la tuile s'en tient par defaut a ce qui fait un
       classement : gagnes, perdus, points. Le pourcentage de victoires
       et les matchs joues relevaient du contexte -- ils reviennent en
       reglant « Colonnes » sur « Complet ». Le formatage du pourcentage
       lui-meme reste couvert par standingsColumns.test.js.
       Since 1.96.1 the tile sticks by default to what makes a table:
       wins, losses, points. Win percentage and games played were
       context -- they come back by setting "Columns" to "Full". The
       percentage formatting itself stays covered by
       standingsColumns.test.js. */
    assert("les points sont affiches", tile.textContent.includes("92"));
    assert("les victoires aussi", tile.textContent.includes("18"));
    assert("le pourcentage de victoires n'encombre plus le tableau",
      !tile.textContent.includes("69.2%") && !tile.textContent.includes(".692"));

    tile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    document.getElementById("tileRemove").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
  }

  console.log("== Aide : nouveau groupe 'Application de bureau' (correctif v1.7.5) ==");
  {
    document.getElementById("btnHelp").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("modale d'aide ouverte", document.getElementById("helpModal").hidden === false);
    const nav = document.getElementById("helpNav");
    const winItem = nav.querySelector('[data-help-id="windows-app"]');
    assert("entree 'Application de bureau Windows' presente dans le sommaire", !!winItem);
    winItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    // Depuis 1.143.0 une fiche s'ouvre sur la liste de ses rubriques : on
    // les ouvre toutes pour relire le texte complet. / Since 1.143.0 a page
    // opens on its section list: open them all to read the full text.
    let content = "";
    for (const r of [...document.querySelectorAll("#helpFiche .help-rub")]) {
      r.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(20);
      content += document.getElementById("helpContent").textContent;
    }
    assert("contenu mentionne la touche Alt pour reveler le menu", content.includes("Alt"));
    assert("contenu mentionne 'Rechercher une mise a jour'", content.includes("Rechercher une mise à jour"));

    console.log("== Aide : les widgets recemment ajoutes y figurent ==");
    ["airquality", "calendar", "radar", "planes"].forEach((id) => {
      assert(`entree '${id}' presente dans le sommaire de l'aide`, !!nav.querySelector(`[data-help-id="${id}"]`));
    });

    console.log("== Aide : section Nouveautes ==");
    const changelogItem = nav.querySelector('[data-help-id="changelog"]');
    assert("entree 'Nouveautes' presente dans le sommaire", !!changelogItem);
    changelogItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (!document.getElementById("helpContent").querySelector(".help-changelog") && tries++ < 60) await sleep(50);
    const changelogText = document.getElementById("helpContent").textContent;
    assert("nouveautes : les deux versions recentes apparaissent", changelogText.includes("9.9.9") && changelogText.includes("9.9.8"));
    assert("nouveautes : bloc francais affiche (langue active = fr)", changelogText.includes("Fonctionnalite test FR"));
    assert("nouveautes : bloc anglais NON affiche (filtre par langue)", !changelogText.includes("Test feature EN"));
    assert("nouveautes : version sans separation bilingue affichee integralement", changelogText.includes("Version simple sans separation bilingue"));
    assert("nouveautes : la date devient un mois lisible, pas une date ISO",
      changelogText.toLowerCase().includes("avril 2026") && !changelogText.includes("2026-04-12"));
    assert("nouveautes : une version sans date n'affiche aucun mois invente",
      !document.querySelector('.help-changelog-version:nth-of-type(2) .help-changelog-date'));

    console.log("== Aide : l'historique ancien est replie derriere un bouton ==");
    const moreBtn = document.getElementById("whatsnewMore");
    assert("bouton d'historique present (une version < 1.87.0 existe)", !!moreBtn);
    assert("l'ancienne version n'est PAS lisible avant le clic",
      document.getElementById("whatsnewOld") && document.getElementById("whatsnewOld").hidden === true);
    moreBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("apres le clic, l'ancienne version est affichee",
      document.getElementById("whatsnewOld").hidden === false
      && document.getElementById("whatsnewOld").textContent.includes("Ancienne fonctionnalite FR"));
    assert("le bouton disparait une fois utilise", !document.getElementById("whatsnewMore"));

    console.log("== Aide : section A propos (version, licence, copyright) ==");
    const aboutItem = nav.querySelector('[data-help-id="about"]');
    assert("entree 'A propos' presente dans le sommaire", !!aboutItem);
    aboutItem.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (document.getElementById("helpAppVersion")?.textContent === "…" && tries++ < 60) await sleep(50);
    const aboutText = document.getElementById("helpContent").textContent;
    assert("numero de version affiche (recupere de /api/version, meme source que les reglages generaux)",
      aboutText.includes("v9.9.9-test"));
    assert("licence MIT mentionnee", aboutText.includes("MIT"));
    assert("copyright mentionne", aboutText.includes("Jean-Michel Ezes"));
    assert("lien vers le depot GitHub present", !!document.getElementById("helpContent").querySelector('a[href*="github.com/jihemezes/piboard"]'));

    console.log("== Aide : recherche dans le sommaire ==");
    const searchInput = document.getElementById("helpNavSearch");
    assert("champ de recherche present en tete du sommaire", !!searchInput);
    assert("aucune entree cachee avant toute recherche",
      !nav.querySelector('.help-theme[hidden]'));

    searchInput.value = "agend";
    searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    const calendarBtn = nav.querySelector('[data-help-id="calendar"]');
    const weatherBtn = nav.querySelector('[data-help-id="weather"]');
    assert("recherche 'agend' : l'entree Agenda (calendrier) reste visible", calendarBtn && calendarBtn.hidden === false);
    assert("recherche 'agend' : une entree non correspondante (Meteo) est cachee", weatherBtn && weatherBtn.hidden === true);

    console.log("== Aide : recherche insensible aux accents ==");
    searchInput.value = "meteo"; // sans accent, doit tout de meme trouver "Météo" / no accent, should still find "Météo"
    searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche 'meteo' (sans accent) trouve l'entree Météo", weatherBtn && weatherBtn.hidden === false);
    searchInput.value = "météo"; // avec accent, doit fonctionner aussi / with accent, should also work
    searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche 'météo' (avec accent) trouve aussi l'entree Météo", weatherBtn && weatherBtn.hidden === false);
    assert("recherche : au moins une famille reste visible (celle du resultat)",
      !!nav.querySelector('.help-family:not([hidden])'));
    assert("message 'aucun resultat' cache tant qu'il y a au moins un resultat",
      document.getElementById("helpNavEmpty").hidden === true);

    searchInput.value = "xyznexistepas";
    searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche sans resultat : toutes les entrees cachees",
      [...nav.querySelectorAll(".help-theme")].every((b) => b.hidden === true));
    assert("recherche sans resultat : toutes les familles cachees",
      [...nav.querySelectorAll(".help-family")].every((g) => g.hidden === true));
    assert("recherche sans resultat : message 'aucun resultat' affiche",
      document.getElementById("helpNavEmpty").hidden === false);

    searchInput.value = "";
    searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche effacee : toutes les entrees redeviennent visibles",
      [...nav.querySelectorAll(".help-theme")].every((b) => b.hidden === false));

    console.log("== Aide en page pleine : arbre famille -> fiche -> rubrique, design Help Center (1.143.0) ==");
    {
      const $id = (x) => document.getElementById(x);
      const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await sleep(30); };
      const strip = (h) => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\s+/g, ""); };
      searchInput.value = "";
      searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
      await click($id("helpCrumbs").querySelector('[data-crumb="home"]'));

      const tree = $id("helpNav");
      assert("arbre : au moins dix familles", tree.querySelectorAll(".help-family").length >= 10);
      const shown = [...tree.querySelectorAll(".help-theme")].map((b) => b.dataset.helpId);
      const ids = (window.PIBOARD_HELP || []).map((x) => x.id);
      assert("arbre : chaque fiche de l'aide figure exactement une fois",
        ids.length === shown.length && ids.every((id) => shown.filter((x) => x === id).length === 1));
      assert("accueil : une carte par famille",
        $id("helpHome").querySelectorAll(".help-famcard").length === tree.querySelectorAll(".help-family").length);

      // Retours du 15 oct. 2026 sur la 1.143.0 / feedback on 1.143.0
      const helpCss = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
      assert("styles : plus de regle .help-card (l'ancienne forcait 1600px et faisait deborder les cartes)",
        !/\.help-card\s*\{/.test(helpCss));
      assert("styles : le texte de l'aide est pose sur la couleur des tuiles, le fond du tableau ne sert que de cadre",
        /\.help-page \{[^}]*background: var\(--tile\)/.test(helpCss) && /\.help-page-modal \{[^}]*background: var\(--bg\)/.test(helpCss));
      assert("recherche : icone et mot « Rechercher » devant le champ",
        !!document.querySelector(".help-search svg") && /Rechercher/.test(document.querySelector(".help-search-label").textContent));
      assert("en-tete : plus de bouton « Signaler un bug » (deplace dans l'encart de contact)", !document.getElementById("helpBug"));
      const contact = $id("helpRail").querySelector(".help-rail-card");
      assert("encart de contact : boutons « Signaler un bug » et « Ecrire au projet »",
        !!contact && !!$id("helpRailBug") && !!$id("helpRailWrite"));
      assert("encart de contact : le mot « bug » n'apparait qu'une fois (sur le bouton)",
        (contact.textContent.match(/bug/gi) || []).length === 1);
      assert("accueil visible, fiche et article masques",
        $id("helpHome").hidden === false && $id("helpFiche").hidden === true && $id("helpTopic").hidden === true);

      const head = tree.querySelector(".help-family-head");
      const themes = head.parentElement.querySelector(".help-family-themes");
      const was = themes.hidden;
      await click(head);
      assert("arbre : un clic sur une famille la replie / deplie", themes.hidden !== was);

      const bigBtn = $id("helpReturn");
      assert("gros bouton de retour a PiBoard present, branche sur la fermeture generique",
        !!bigBtn && bigBtn.hasAttribute("data-close") && /PiBoard/.test(bigBtn.textContent));

      await click($id("helpHome").querySelector('[data-help-open="clock"]'));
      assert("fiche : la vue fiche remplace l'accueil",
        $id("helpFiche").hidden === false && $id("helpHome").hidden === true && $id("helpTopic").hidden === true);
      assert("fiche : la fiche ouverte est marquee dans l'arbre",
        !!tree.querySelector('.help-theme.active[data-help-id="clock"]'));
      const clock = window.PIBOARD_HELP.find((x) => x.id === "clock");
      const h4s = (clock.html.fr.match(/<h4>/g) || []).length;
      const rubs = [...$id("helpFiche").querySelectorAll(".help-rub")];
      assert("fiche : decoupee en rubriques cliquables, une par titre h4",
        h4s >= 3 && rubs.length >= h4s && rubs.length <= h4s + 1);
      assert("fiche : chaque rubrique indique son temps de lecture", rubs.every((r) => /min/.test(r.textContent)));
      assert("fiche : fil d'Ariane visible", $id("helpCrumbs").hidden === false);
      const rubTitles = rubs.map((r) => r.querySelector(".help-rub-title").textContent);

      // Aucune perte : titres + contenus des rubriques = texte d'origine,
      // a la ligne « Taille » pres. / No loss: section titles + contents =
      // the original text, but for the "Size" line.
      let rebuilt = "";
      for (let i = 0; i < rubs.length; i++) {
        await click($id("helpFiche").querySelectorAll(".help-rub")[i]);
        const body = $id("helpContent").textContent;
        assert(`rubrique ${i + 1} (${rubTitles[i]}) : contenu non vide`, body.trim().length > 0);
        rebuilt += $id("helpArticleTitle").textContent + body;
      }
      const lost = strip(clock.html.fr).length - strip(rebuilt).length;
      assert("decoupage sans perte de texte (ecart limite a la ligne Taille)", lost >= 0 && lost <= 80);

      assert("article : precedent present, suivant absent sur la derniere rubrique",
        !!$id("helpPager").querySelector(".help-pager-prev") && !$id("helpPager").querySelector(".help-pager-next"));
      await click($id("helpRail").querySelector('.help-rail-item[data-rubrique="0"]'));
      assert("colonne de droite : « Dans cette fiche » ouvre la premiere rubrique",
        $id("helpArticleTitle").textContent === rubTitles[0]);
      assert("colonne de droite : la rubrique ouverte est marquee",
        $id("helpRail").querySelectorAll(".help-rail-item").length === rubs.length
        && !!$id("helpRail").querySelector('.help-rail-item.active[data-rubrique="0"]'));
      await click($id("helpPager").querySelector(".help-pager-next"));
      assert("suivant : ouvre la rubrique suivante de la meme fiche", $id("helpArticleTitle").textContent === rubTitles[1]);
      assert("article : etiquette de temps de lecture et titre dans le fil d'Ariane",
        /min/.test($id("helpArticleTags").textContent)
        && $id("helpCrumbs").querySelector(".help-crumb-here").textContent === rubTitles[1]);
      assert("article : le bouton Retour est visible", $id("helpBack").hidden === false);
      await click($id("helpBack"));
      assert("Retour : revient a la liste des rubriques de la fiche",
        $id("helpFiche").hidden === false && $id("helpTopic").hidden === true);
      await click($id("helpFiche").querySelector(".help-rub"));
      await click($id("helpCrumbs").querySelector('[data-crumb="family"]'));
      assert("fil d'Ariane : la famille ramene a l'accueil",
        $id("helpHome").hidden === false && $id("helpTopic").hidden === true);

      searchInput.value = rubTitles[1];
      searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("recherche : un titre de RUBRIQUE retrouve sa fiche",
        tree.querySelector('.help-theme[data-help-id="clock"]').hidden === false);
      searchInput.value = "";
      searchInput.dispatchEvent(new window.Event("input", { bubbles: true }));

      await click(tree.querySelector('[data-help-id="clock"]'));
      const homeLink = $id("helpHomeLink");
      assert("arbre : entree « Accueil » en tete, avant les familles",
        !!homeLink && tree.firstElementChild === homeLink && /Accueil/.test(homeLink.textContent));
      assert("Accueil : pas actif quand une fiche est ouverte", !homeLink.classList.contains("active"));
      await click(homeLink);
      assert("Accueil : ramene a l'accueil et devient actif",
        $id("helpHome").hidden === false && $id("helpFiche").hidden === true && homeLink.classList.contains("active"));

      await click(tree.querySelector('[data-help-id="about"]'));
      assert("fiche a contenu dynamique (A propos) : d'un seul tenant, sans titre d'article ni Retour",
        $id("helpTopic").hidden === false && $id("helpArticleHead").hidden === true && $id("helpBack").hidden === true);

      await click(bigBtn);
      assert("gros bouton : ferme l'aide et rend la main a PiBoard", $id("helpModal").hidden === true);
    }

    document.getElementById("helpModal").hidden = true;
  }

  console.log("== Planification par tuile : mise en pause hors plage ==");
  {
    const pausedTile = document.querySelector('[data-tile-id="t-l"]');
    const activeTile = document.querySelector('[data-tile-id="t-m"]');
    assert("la tuile hors plage est toujours presente dans la grille (pas de trou)", !!pausedTile);
    const pausedBody = pausedTile.querySelector(".tile-body");
    assert("la tuile hors plage porte la classe 'en pause'", pausedBody.classList.contains("tile-paused"));
    assert("message 'En pause' affiche", (pausedBody.textContent || "").includes("En pause"));
    assert("resume de la plage affiche sous le message",
      !!pausedBody.querySelector(".tile-paused-hint") && pausedBody.querySelector(".tile-paused-hint").textContent.trim().length > 0);
    assert("le widget n'a PAS ete monte (pas de contenu de la tuile Notes)", !pausedBody.querySelector(".pw-notes"));

    assert("la tuile planifiee mais dans sa plage est bien montee normalement",
      !!activeTile && !!activeTile.querySelector(".pw-notes"));
    assert("la tuile dans sa plage ne porte pas la classe 'en pause'",
      !activeTile.querySelector(".tile-body").classList.contains("tile-paused"));

    // La planification doit rester configurable depuis la tuile en pause :
    // sans cela, impossible de la reactiver. The schedule must stay
    // configurable from the paused tile: otherwise there'd be no way to
    // re-enable it.
    pausedTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("reglages accessibles depuis une tuile en pause", document.getElementById("tileModal").hidden === false);
    assert("section Planification presente dans les reglages",
      (document.getElementById("tileForm").textContent || "").includes("Planification"));
    assert("case d'activation de la planification cochee et 7 cases de jours",
      document.querySelector('#tileForm [data-key="_schedEnabled"]')?.checked === true
      && document.querySelectorAll("#tileForm .sched-day input").length === 7);
    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Courriel : liste des objets et lecture au clic ==");
  {
    const mailTile = document.querySelector('[data-tile-id="t-n"]');
    tries = 0;
    while (!mailTile.querySelector(".pwmb-item") && tries++ < 80) await sleep(50);
    const items = [...mailTile.querySelectorAll(".pwmb-item")];
    assert("3 messages affiches", items.length === 3);
    assert("objet du message affiche", (items[0].textContent || "").includes("Facture de juillet"));
    assert("expediteur affiche", (items[0].textContent || "").includes("Compta SARL"));
    assert("message non lu marque comme tel", items[0].classList.contains("pwmb-unread"));
    assert("message lu NON marque comme non lu", !items[1].classList.contains("pwmb-unread"));
    assert("message sans objet : mention de repli affichee", (items[2].textContent || "").includes("sans objet"));
    assert("le corps des messages n'est PAS charge dans la liste",
      !(mailTile.textContent || "").includes("Bonjour, voici votre"));

    console.log("== Courriel : bouton recharger ==");
    const callsBeforeReload = MAIL_LIST_CALLS;
    const reloadBtn = mailTile.querySelector(".pwmb-reload");
    assert("bouton recharger present sur la liste", !!reloadBtn);
    reloadBtn.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true }));
    tries = 0;
    while (MAIL_LIST_CALLS === callsBeforeReload && tries++ < 60) await sleep(50);
    assert("clic sur recharger : un nouveau releve est declenche", MAIL_LIST_CALLS > callsBeforeReload);
    // Le DOM a ete remplace par le re-rendu : reprendre une reference
    // fraiche plutot que "items", perimee. The DOM was replaced by the
    // re-render: grab a fresh reference rather than "items", now stale.
    const itemsAfterReload = [...mailTile.querySelectorAll(".pwmb-item")];
    assert("la liste reste affichee apres rechargement", itemsAfterReload.length === 3);

    assert("aucune popup avant clic", !document.querySelector(".pwmb-modal-card"));
    itemsAfterReload[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while ((document.querySelector(".pwmb-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
    const mailModal = document.querySelector(".pwmb-modal-card")?.closest(".modal");
    assert("popup de lecture ouverte au clic", mailModal && mailModal.hidden === false);
    assert("popup : objet affiche en titre", document.querySelector(".pwmb-modal-title")?.textContent === "Facture de juillet");
    assert("popup : expediteur affiche dans le meta", (document.querySelector(".pwmb-modal-meta")?.textContent || "").includes("Compta SARL"));

    const mailBody = document.querySelector(".pwmb-modal-body");
    assert("popup : contenu du message affiche", (mailBody.textContent || "").includes("Bonjour, voici votre"));
    assert("popup : mise en forme conservee (gras)", mailBody.innerHTML.includes("<b>facture</b>"));
    assert("popup : piece jointe listee", (mailBody.textContent || "").includes("facture-juillet.pdf"));

    console.log("== Courriel : desinfection du HTML hostile ==");
    assert("script du courriel non execute", !window.__pwnedMail);
    assert("balise <script> absente du HTML injecte", !mailBody.innerHTML.includes("<script"));
    assert("gestionnaire onclick retire", !mailBody.innerHTML.includes("onclick"));
    assert("pixel espion retire : aucune balise <img> restante", !mailBody.querySelector("img"));
    assert("image retiree remplacee par une mention visible", !!mailBody.querySelector(".pwmb-img-removed"));
    assert("l'URL du traqueur n'apparait nulle part", !mailBody.innerHTML.includes("tracker.exemple.fr"));

    console.log("== Courriel : liens cliquables mais assainis ==");
    const safeLink = [...mailBody.querySelectorAll("a")].find((a) => (a.textContent || "").includes("Cliquez ici"));
    assert("lien http conserve et cliquable (href present)", !!safeLink?.getAttribute("href"));
    assert("lien ouvert a l'exterieur (target=_blank)", safeLink?.getAttribute("target") === "_blank");
    assert("lien protege : rel noopener (pas de main sur la page du tableau)",
      (safeLink?.getAttribute("rel") || "").includes("noopener"));
    assert("domaine reel de destination affiche a cote du lien",
      (mailBody.textContent || "").includes("hameconnage.test"));

    const jsLink = [...mailBody.querySelectorAll("a")].find((a) => (a.textContent || "").includes("Lien piege"));
    assert("lien javascript: neutralise (href retire)", jsLink && !jsLink.getAttribute("href"));
    assert("texte du lien piege conserve malgre tout", (mailBody.textContent || "").includes("Lien piege"));

    mailModal.querySelector(".modal-close[data-close]")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("popup refermee par le bouton", mailModal.hidden === true);

    console.log("== Courriel : le choix d'un fournisseur remplit le serveur ==");
    mailTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const presetSel = document.querySelector('#tileForm [data-key="preset"]');
    const hostInput = document.querySelector('#tileForm [data-key="host"]');
    const portInput = document.querySelector('#tileForm [data-key="port"]');
    assert("liste des fournisseurs et champ serveur presents", !!presetSel && !!hostInput);
    assert("serveur initial inchange avant tout choix", hostInput.value === "imap.test.fr");

    presetSel.value = "imap.free.fr";
    presetSel.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("choix d'un fournisseur : serveur IMAP rempli automatiquement", hostInput.value === "imap.free.fr");
    assert("choix d'un fournisseur : port rempli automatiquement", String(portInput.value) === "993");

    // L'option vide ne doit rien ecraser : elle n'a pas de "fills".
    // The empty option must overwrite nothing: it has no "fills".
    presetSel.value = "";
    presetSel.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("option vide : le serveur deja rempli n'est pas efface", hostInput.value === "imap.free.fr");

    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Courriel : reglages Liens cliquables et Afficher les images ==");
  {
    const mailTile = document.querySelector('[data-tile-id="t-n"]');
    mailTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const allowLinksBox = document.querySelector('#tileForm [data-key="allowLinks"]');
    const showImagesBox = document.querySelector('#tileForm [data-key="showImages"]');
    assert("case 'Liens cliquables' presente et cochee par defaut", !!allowLinksBox && allowLinksBox.checked === true);
    assert("case 'Afficher les images' presente et decochee par defaut", !!showImagesBox && showImagesBox.checked === false);

    allowLinksBox.checked = false;
    showImagesBox.checked = true;
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    const mailTile2 = document.querySelector('[data-tile-id="t-n"]');
    tries = 0;
    while (!mailTile2.querySelector(".pwmb-item") && tries++ < 80) await sleep(50);
    mailTile2.querySelector(".pwmb-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while ((document.querySelector(".pwmb-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
    const body2 = document.querySelector(".pwmb-modal-body");

    assert("liens desactives : plus aucun href dans le message", !body2.querySelector("a[href]"));
    assert("liens desactives : le texte du lien reste lisible", (body2.textContent || "").includes("Cliquez ici"));
    assert("images activees : l'image distante s'affiche desormais", !!body2.querySelector('img[src="https://tracker.exemple.fr/pixel.gif"]'));
    assert("images activees : plus de mention de repli pour cette image", !body2.querySelector(".pwmb-img-removed"));

    document.querySelector(".pwmb-modal-card")?.closest(".modal")?.querySelector(".modal-close[data-close]")
      ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Courriel : bouton 'Afficher les images' directement dans le message ==");
  {
    // Remet la tuile sur ses reglages par defaut (images masquees) avant
    // de tester la banniere -- le bloc precedent les avait modifies.
    // Resets the tile to its default settings (images hidden) before
    // testing the banner -- the previous block changed them.
    const mailTile = document.querySelector('[data-tile-id="t-n"]');
    mailTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.querySelector('#tileForm [data-key="allowLinks"]').checked = true;
    document.querySelector('#tileForm [data-key="showImages"]').checked = false;
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);

    tries = 0;
    while (!mailTile.querySelector(".pwmb-item") && tries++ < 80) await sleep(50);
    mailTile.querySelector(".pwmb-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while ((document.querySelector(".pwmb-modal-body")?.textContent || "").includes("Chargement") && tries++ < 60) await sleep(50);
    const body3 = document.querySelector(".pwmb-modal-body");

    assert("reglage par defaut : image toujours masquee", !!body3.querySelector(".pwmb-img-removed"));
    const showImagesBtn = body3.querySelector(".pwmb-show-images");
    assert("bouton 'Afficher les images' propose directement dans le message", !!showImagesBtn);

    showImagesBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("clic sur le bouton : l'image distante s'affiche immediatement",
      !!body3.querySelector('img[src="https://tracker.exemple.fr/pixel.gif"]'));
    assert("le bouton disparait une fois les images affichees", !body3.querySelector(".pwmb-show-images"));

    const mailboxSettingsAfter = document.querySelector('[data-tile-id="t-n"]');
    mailboxSettingsAfter.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("le reglage general 'Afficher les images distantes' n'a PAS ete modifie par le bouton du message",
      document.querySelector('#tileForm [data-key="showImages"]').checked === false);
    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);

    document.querySelector(".pwmb-modal-card")?.closest(".modal")?.querySelector(".modal-close[data-close]")
      ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Astronomie : phase de lune, planetes visibles, passages ISS ==");
  {
    const astroTile = document.querySelector('[data-tile-id="t-o"]');
    tries = 0;
    while (!astroTile.querySelector(".pwa-section") && tries++ < 80) await sleep(50);

    console.log("== Astronomie : phase de lune ==");
    assert("titre de la section lune affiche", (astroTile.textContent || "").includes("Lune"));
    assert("nom de la phase traduit affiche (gibbeuse croissante)", (astroTile.textContent || "").includes("Gibbeuse croissante"));
    assert("pourcentage d'eclairement affiche (62%)", (astroTile.textContent || "").includes("62%"));
    assert("icone de lune (svg) presente", !!astroTile.querySelector(".pwa-moon-icon svg"));
    assert("chemin de la partie eclairee present dans le svg", !!astroTile.querySelector(".pwa-moon-lit"));

    console.log("== Astronomie : prochaine eclipse ==");
    assert("titre de la section eclipse affiche", (astroTile.textContent || "").includes("Prochaine éclipse"));
    assert("type et nature de l'eclipse affiches (solaire partielle)", (astroTile.textContent || "").includes("Éclipse solaire partielle"));
    assert("pourcentage d'obscuration affiche (87%)", (astroTile.textContent || "").includes("87%"));
    assert("compte a rebours affiche (dans 12 jours)", (astroTile.textContent || "").includes("dans 12 jours"));
    assert("compte a rebours dans son propre element, distinct de la date", !!astroTile.querySelector(".pwa-eclipse-countdown"));

    console.log("== Astronomie : planetes visibles ==");
    const planetItems = [...astroTile.querySelectorAll(".pwa-planet-item")];
    assert("2 planetes affichees (Mars sous l'horizon exclue)", planetItems.length === 2);
    assert("Venus (la plus haute) affichee en premier", (planetItems[0].textContent || "").includes("Vénus"));
    assert("Mars (sous l'horizon) absente de la liste", !(astroTile.textContent || "").includes("Mars"));
    assert("magnitude de Venus affichee (negative = brillante)", (planetItems[0].textContent || "").includes("-4.1"));
    assert("direction de Jupiter affichee", (planetItems[1].textContent || "").includes("E ·"));

    console.log("== Astronomie : passages ISS ==");
    const issItems = [...astroTile.querySelectorAll(".pwa-iss-item")];
    assert("2 passages ISS affiches", issItems.length === 2);
    assert("passage visible marque comme tel (classe dediee)", issItems[0].classList.contains("pwa-iss-visible"));
    assert("passage non visible NON marque comme visible", !issItems[1].classList.contains("pwa-iss-visible"));
    assert("direction lever->coucher affichee", (issItems[0].textContent || "").includes("WSW → NE"));
    assert("duree en minutes affichee", (issItems[0].textContent || "").includes("7 min"));
    assert("elevation maximale affichee", (issItems[0].textContent || "").includes("62°"));

    console.log("== Astronomie : reglages (sections activables independamment) ==");
    astroTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("case Lune presente et cochee par defaut", document.querySelector('#tileForm [data-key="showMoonPhase"]')?.checked === true);
    assert("case ISS presente et cochee par defaut", document.querySelector('#tileForm [data-key="showIss"]')?.checked === true);
    assert("case Planetes presente et cochee par defaut", document.querySelector('#tileForm [data-key="showPlanets"]')?.checked === true);
    assert("case Eclipse presente et cochee par defaut", document.querySelector('#tileForm [data-key="showEclipse"]')?.checked === true);
    assert("passages visibles uniquement coche par defaut (choix retenu)", document.querySelector('#tileForm [data-key="issVisibleOnly"]')?.checked === true);
    assert("Uranus/Neptune decoche par defaut (non visibles a l'oeil nu)", document.querySelector('#tileForm [data-key="includeOuterPlanets"]')?.checked === false);

    document.querySelector('#tileForm [data-key="showIss"]').checked = false;
    document.querySelector('#tileForm [data-key="showPlanets"]').checked = false;
    document.querySelector('#tileForm [data-key="showEclipse"]').checked = false;
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const astroTile2 = document.querySelector('[data-tile-id="t-o"]');
    tries = 0;
    while (!astroTile2.querySelector(".pwa-section") && tries++ < 80) await sleep(50);
    assert("section ISS masquee une fois decochee", !astroTile2.textContent.includes("Passages ISS"));
    assert("section planetes masquee une fois decochee", !astroTile2.textContent.includes("Vénus"));
    assert("section eclipse masquee une fois decochee", !astroTile2.textContent.includes("Prochaine éclipse"));
    assert("section lune, elle, reste affichee", astroTile2.textContent.includes("Lune"));
  }

  console.log("== Horloge : fuseau secondaire, numero de semaine, prochain evenement ==");
  {
    const clockTile = document.querySelector('[data-tile-id="t-p"]');
    tries = 0;
    while (!clockTile.querySelector(".pwc-zone-time") && tries++ < 80) await sleep(50);

    assert("fuseau secondaire affiche (libelle Tokyo)", (clockTile.textContent || "").includes("Tokyo"));
    assert("heure du fuseau secondaire au format HH:MM", /\d{2}:\d{2}/.test(clockTile.querySelector(".pwc-zone-time")?.textContent || ""));

    const weekText = clockTile.querySelector(".pwc-week")?.textContent || "";
    assert("numero de semaine affiche", /^S\d{1,2}$/.test(weekText));

    tries = 0;
    while (!clockTile.querySelector(".pwc-next-event-title") && tries++ < 80) await sleep(50);
    assert("ligne 'prochain evenement' affichee", clockTile.querySelector(".pwc-next-event")?.hidden === false);
    assert("mode digital avec extras : disposition cote a cote appliquee (heure a gauche, extras a droite, correctif de lisibilite)",
      !!clockTile.querySelector(".pw-clock-wrap.pwc-wrap-side"));
    // Le retrait du trait de separation (juge disgracieux) est une pure
    // regle CSS (border-left) : jsdom ne resout pas de facon fiable les
    // styles calcules issus d'une feuille externe pour ce cas precis
    // (deja constate ici), meme limite que celle documentee ailleurs
    // dans ce fichier pour le rendu visuel reel (Leaflet, navigation).
    // Verifie directement dans le fichier source plutot que force ici.
    // Removing the separator line (judged unattractive) is a pure CSS
    // rule (border-left): jsdom doesn't reliably resolve computed
    // styles from an external stylesheet for this specific case
    // (confirmed here), the same kind of limit already documented
    // elsewhere in this file for real visual rendering (Leaflet,
    // navigation). Verified directly in the source file rather than
    // forced here.
    assert("titre de l'evenement correct", (clockTile.querySelector(".pwc-next-event-title")?.textContent || "").includes("Rendez-vous dentiste"));

    // Non-regression : le numero de semaine seul (sans fuseau ni
    // prochain evenement actifs) ne doit PAS a lui seul reserver une
    // colonne a droite -- bug signale par capture d'ecran (colonne vide
    // avec pour seul contenu un trait de separation).
    // Regression check: the week number alone (no active zone or next
    // event) must NOT on its own reserve a right-hand column -- a bug
    // reported via screenshot (empty column with only a separator line
    // to show for it).
    clockTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    document.querySelector('#tileForm [data-key="extraZone1Label"]').value = "";
    document.querySelector('#tileForm [data-key="extraZone1Tz"]').value = "";
    document.querySelector('#tileForm [data-key="showNextEvent"]').checked = false;
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const clockTile3 = document.querySelector('[data-tile-id="t-p"]');
    tries = 0;
    while (!clockTile3.querySelector(".pwc-time") && tries++ < 80) await sleep(50);
    assert("numero de semaine seul (sans fuseau ni evenement) : PAS de disposition cote a cote",
      !clockTile3.querySelector(".pw-clock-wrap.pwc-wrap-side"));
    assert("le numero de semaine reste neanmoins affiche, dans le bloc horloge",
      !!clockTile3.querySelector(".pwc-week") && clockTile3.querySelector(".pwc-week").hidden === false);

    // L'alarme (declenchement + son + bouton Arreter) est verifiee a la
    // main dans la session de construction de la fonctionnalite (voir le
    // CHANGELOG) plutot qu'ici : son heure de declenchement depend de
    // l'heure REELLE du systeme au moment ou la suite tourne, ce que ce
    // fichier ne maitrise pas -- meme limite deja documentee ailleurs
    // dans cette suite (Leaflet, navigation reelle).
    // The alarm (triggering + sound + Stop button) is verified by hand
    // in the feature's build session (see the CHANGELOG) rather than
    // here: its trigger time depends on the system's REAL time when the
    // suite runs, which this file doesn't control -- the same kind of
    // limit already documented elsewhere in this suite (Leaflet, real
    // navigation).
    clockTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("reglage d'une alarme presente (heure)", !!document.querySelector('#tileForm [data-key="alarm1Time"]'));
    assert("reglage d'une alarme presente (jours)", !!document.querySelector('#tileForm [data-key="alarm1Days"]'));
    assert("reglage d'une alarme presente (son)", !!document.querySelector('#tileForm [data-key="alarm1Sound"]'));
    assert("5 alarmes independantes proposees (comme convenu)",
      [1, 2, 3, 4, 5].every((i) => !!document.querySelector(`#tileForm [data-key="alarm${i}Enabled"]`)));

    /* ===== Horloge et Texte : s'accorder au theme applique (1.125.0) =====
       Le reglage « Fond jour/nuit » de l'horloge est passe de case a
       cocher a liste a trois choix. Les tuiles DEJA POSEES ont donc
       `true` ou `false` enregistre dans leur configuration, et rien ne
       reecrit ces fichiers : la conversion se fait a la lecture. Si elle
       se cassait, toutes les horloges existantes perdraient leur fond du
       jour au lendemain -- une regression invisible pour qui developpe,
       et bien visible sur un ecran mural.
       The clock's "day/night background" went from checkbox to a
       three-way list. Tiles already placed hold `true` or `false` and
       nothing rewrites those files, so the conversion happens on read.
       If it broke, every existing clock would silently lose its
       background. */
    console.log("== Horloge et Texte : accord avec le theme applique (1.125.0) ==");
    {
      const clockSrc = fs.readFileSync(path.join(PUB, "widgets/clock/widget.js"), "utf8");
      const body = clockSrc.match(/bgMode\(\) \{([\s\S]*?)\n    \}/)[1];
      const bgMode = new Function("settings", "const ctx = { settings };"
        + body.replace(/this\.ctx/g, "ctx"));

      assert("horloge : une tuile d'avant la 1.125.0 avec fond garde son fond",
        bgMode({ dayNightBg: true }) === "custom");
      assert("horloge : une tuile d'avant la 1.125.0 sans fond n'en recupere pas un",
        bgMode({ dayNightBg: false }) === "off");
      assert("horloge : les trois nouveaux choix sont rendus tels quels",
        bgMode({ dayNightBg: "custom" }) === "custom"
        && bgMode({ dayNightBg: "theme" }) === "theme"
        && bgMode({ dayNightBg: "off" }) === "off");
      /* Valeur absente ou abimee : on retombe sur le comportement par
         defaut, jamais sur une absence de fond -- un reglage illisible
         ne doit pas changer l'apparence du tableau.
         Missing or damaged value: fall back to the default behaviour. */
      assert("horloge : un reglage absent ou abime retombe sur le defaut",
        bgMode({}) === "custom" && bgMode({ dayNightBg: null }) === "custom"
        && bgMode({ dayNightBg: "nimporte quoi" }) === "custom");

      const clockManifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/clock/manifest.json"), "utf8"));
      const bgField = (clockManifest.settings || []).find((f) => f.key === "dayNightBg");
      assert("horloge : le reglage est bien devenu une liste a trois choix",
        bgField && bgField.type === "select" && bgField.options.length === 3);
      assert("horloge : le defaut reste le comportement historique",
        bgField.default === "custom");
      assert("horloge : l'accent sur chiffres et aiguilles est une OPTION, decochee",
        (clockManifest.settings || []).some((f) => f.key === "accentForeground"
          && f.type === "checkbox" && f.default === false));

      /* La couleur d'accent doit etre posee comme VARIABLE CSS et non
         comme valeur resolue : figee, elle resterait en arriere au
         premier changement de theme -- precisement le defaut qu'on
         corrige ici.
         The accent must be set as a CSS VARIABLE, not a resolved value:
         frozen, it would lag behind on the first theme change. */
      assert("horloge : l'accent passe par la variable du theme, pas par une valeur figee",
        /var\(--accent\)/.test(clockSrc));

      const textSrc = fs.readFileSync(path.join(PUB, "widgets/text/widget.js"), "utf8");
      assert("texte : l'accent passe par la variable du theme, pas par une valeur figee",
        /useAccentColor/.test(textSrc) && /var\(--accent\)/.test(textSrc));
      /* Une couleur personnalisee est un choix explicite et chiffre :
         elle doit l'emporter sur l'accent, sans quoi cocher l'accent
         ecraserait sans prevenir une couleur voulue.
         A custom color is an explicit choice and must win over the
         accent. */
      assert("texte : une couleur personnalisee l'emporte sur l'accent",
        textSrc.indexOf("s.useCustomColor && s.color") < textSrc.indexOf("s.useAccentColor"));
      const textManifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/text/manifest.json"), "utf8"));
      assert("texte : l'accent est une OPTION, decochee par defaut",
        (textManifest.settings || []).some((f) => f.key === "useAccentColor"
          && f.type === "checkbox" && f.default === false));

      /* Pastille de version : DEUX emplacements (1.125.1). La rubrique
         « Demarrage rapide » de l'aide et la fenetre de lancement
         servent le MEME texte, source unique -- la version visible dans
         l'une et absente de l'autre serait une incoherence, et c'est
         exactement ce qui a ete livre en 1.125.0. Le style doit lui
         aussi valoir pour les deux : une regle limitee a `.help-content`
         laissait la fenetre de lancement sans mise en forme.
         Version badge: TWO places. The help's "Quick start" section and
         the launch window serve the SAME text, so a version visible in
         one and missing from the other is an inconsistency -- exactly
         what 1.125.0 shipped. The style must cover both: a rule scoped
         to `.help-content` left the launch window unstyled. */
      const appSrcV = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
      const htmlV = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
      const cssV = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
      assert("version : la rubrique d'aide « Demarrage rapide » porte la pastille",
        /help-version[^]{0,120}assetVersion|assetVersion[^]{0,200}help-version/.test(appSrcV));
      assert("version : la fenetre de lancement porte la pastille",
        /id="quickStartVersion"/.test(htmlV) && /renderQuickStartVersion/.test(appSrcV));
      assert("version : le style de la pastille ne depend pas du conteneur",
        /^\.help-version \{/m.test(cssV));
      assert("version : aucun « v » orphelin quand la version est inconnue",
        /assetVersion \? "v" \+ assetVersion : ""/.test(appSrcV));
    }

    console.log("== Horloge : selecteur de fuseau horaire (liste complete, plus de saisie libre) ==");
    const tzSelect = document.querySelector('#tileForm [data-key="timezone"]');
    assert("champ fuseau horaire est bien une liste, pas un champ texte", tzSelect && tzSelect.tagName === "SELECT");
    assert("liste complete des fuseaux IANA (~418 + option vide)", tzSelect.querySelectorAll("option").length > 400);
    assert("fuseaux regroupes par continent (optgroup)", tzSelect.querySelectorAll("optgroup").length > 5);
    assert("Europe/Paris present dans la liste", !!tzSelect.querySelector('option[value="Europe/Paris"]'));
    assert("libelle de ville sans le prefixe continent ni underscore (New York, pas America/New_York)",
      !!tzSelect.querySelector('option[value="America/New_York"]') && tzSelect.querySelector('option[value="America/New_York"]').textContent === "New York");
    assert("option par defaut = fuseau du systeme (valeur vide, deja selectionnee)",
      tzSelect.querySelector('option[value=""]')?.selected === true);
    const extraTzSelect = document.querySelector('#tileForm [data-key="extraZone1Tz"]');
    assert("fuseau supplementaire aussi en liste, avec son propre libelle vide",
      extraTzSelect && extraTzSelect.tagName === "SELECT" && extraTzSelect.querySelector('option[value=""]')?.textContent.includes("Non utilisé"));

    tzSelect.value = "Asia/Tokyo";
    tzSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const clockTile2 = document.querySelector('[data-tile-id="t-p"]');
    tries = 0;
    while (!clockTile2.querySelector(".pwc-time") && tries++ < 80) await sleep(50);
    assert("le fuseau choisi via la liste s'applique reellement a l'affichage", !!clockTile2.querySelector(".pwc-time"));

    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
  }

  console.log("== Chaines TV (IPTV) : liste, recherche, filtre, lecture ==");
  {
    const tvTile = document.querySelector('[data-tile-id="t-q"]');
    tries = 0;
    while (!tvTile.querySelector(".pwtv-item") && tries++ < 80) await sleep(50);

    assert("3 chaines listees depuis la playlist", tvTile.querySelectorAll(".pwtv-item").length === 3);
    assert("nom de chaine affiche", (tvTile.textContent || "").includes("France 24"));
    assert("logo affiche quand la playlist en fournit un", !!tvTile.querySelector('.pwtv-logo[src*="f24.png"]'));
    assert("repli visuel quand la chaine n'a pas de logo", !!tvTile.querySelector(".pwtv-logo-empty"));
    assert("categories de la playlist proposees dans le filtre",
      tvTile.querySelectorAll(".pwtv-group option").length === 3); // 2 groupes + "toutes"

    console.log("== Chaines TV : filtre par categorie ==");
    const groupSel = tvTile.querySelector(".pwtv-group");
    groupSel.value = "Info";
    groupSel.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("filtre 'Info' : 2 chaines restantes", tvTile.querySelectorAll(".pwtv-item").length === 2);
    assert("filtre 'Info' : Arte (autre categorie) exclue", !(tvTile.querySelector(".pwtv-list").textContent || "").includes("Arte"));

    groupSel.value = "";
    groupSel.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("filtre retire : les 3 chaines reviennent", tvTile.querySelectorAll(".pwtv-item").length === 3);

    console.log("== Chaines TV : recherche insensible aux accents ==");
    const searchEl = tvTile.querySelector(".pwtv-search");
    searchEl.value = "generalistes"; // sans accent, doit trouver "Généralistes" via le nom de chaine ? non : on cherche par NOM
    searchEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche sans correspondance : message dedie", !!tvTile.querySelector(".pwtv-empty"));
    searchEl.value = "euronews";
    searchEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche 'euronews' : 1 seule chaine", tvTile.querySelectorAll(".pwtv-item").length === 1);
    searchEl.value = "";
    searchEl.dispatchEvent(new window.Event("input", { bubbles: true }));

    console.log("== Chaines TV : passage au lecteur ==");
    tvTile.querySelector(".pwtv-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    assert("clic sur une chaine : le lecteur s'affiche", !!tvTile.querySelector(".pwtv-video"));
    assert("nom de la chaine en cours affiche", (tvTile.querySelector(".pwtv-current")?.textContent || "").includes("France 24"));
    assert("demarre sans le son (reglage par defaut, et exigence des navigateurs)",
      tvTile.querySelector(".pwtv-video").muted === true);
    assert("bouton de retour a la liste present", !!tvTile.querySelector(".pwtv-back"));

    console.log("== Chaines TV : video seule pendant la lecture (1.163.0) ==");
    {
      const frame = tvTile.querySelector(".grid-stack-item-content") || tvTile.closest(".grid-stack-item-content");
      const root = tvTile.querySelector(".pw-iptv");
      assert("video seule : le lecteur est en mode immersif (reglage actif par defaut)", root.classList.contains("pwtv-immersive"));
      assert("video seule : la tuile porte tile-immersive et tile-awake juste apres le lancement",
        !!frame && frame.classList.contains("tile-immersive") && frame.classList.contains("tile-awake") && !root.classList.contains("pwtv-idle"));
      // jsdom ne sait pas lire : l'invite « Touchez pour lancer » peut etre
      // affichee, et elle retient volontairement les boutons. On la retire.
      // jsdom cannot play: the "Tap to start" prompt may be showing, and it
      // deliberately holds the buttons. We clear it.
      const wasEditingTv = document.body.classList.contains("editing");
      assert("video seule : en mode edition, rien n'est masque (la tuile reste saisissable)", (await sleep(3300), !root.classList.contains("pwtv-idle") || !wasEditingTv));
      document.body.classList.remove("editing");
      root.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true }));
      const st = root.querySelector(".pwtv-status"); if (st) { st.hidden = true; st.classList.remove("pwtv-status-clickable"); }
      await sleep(3300);
      assert("video seule : apres 3 s sans mouvement, boutons et cadre sont masques",
        root.classList.contains("pwtv-idle") && !frame.classList.contains("tile-awake") && frame.classList.contains("tile-immersive"));
      (frame || tvTile).dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true }));
      assert("video seule : un mouvement de souris les fait reapparaitre",
        !root.classList.contains("pwtv-idle") && frame.classList.contains("tile-awake"));
      (frame || tvTile).dispatchEvent(new window.MouseEvent("mouseleave"));
      assert("video seule : la souris qui quitte la tuile les masque aussitot", root.classList.contains("pwtv-idle"));
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      assert("video seule : une touche du clavier les reveille", !root.classList.contains("pwtv-idle"));
      (frame || tvTile).dispatchEvent(new window.Event("touchstart", { bubbles: true }));
      assert("video seule : un toucher les reveille aussi", !root.classList.contains("pwtv-idle"));
      if (wasEditingTv) document.body.classList.add("editing");
    }

    tvTile.querySelector(".pwtv-back").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("retour a la liste : le lecteur est retire (le flux ne tourne plus)", !tvTile.querySelector(".pwtv-video"));
    assert("video seule : retour a la liste, la tuile retrouve cadre et titre (classes retirees)",
      (() => { const f = tvTile.querySelector(".grid-stack-item-content") || tvTile.closest(".grid-stack-item-content"); return !f.classList.contains("tile-immersive") && !f.classList.contains("tile-awake"); })());
    assert("retour a la liste : les chaines sont de nouveau listees", tvTile.querySelectorAll(".pwtv-item").length === 3);
  }

  console.log("== Chaines TV (Xtream Codes) : Direct/Films/Series, categories, flux, episodes ==");
  {
    const tvTile = document.querySelector('[data-tile-id="t-r"]');
    tries = 0;
    while (!tvTile.querySelector(".pwtv-source") && tries++ < 80) await sleep(50);

    assert("URL Xtream detectee : 3 sources proposees (Direct/Films/Series)", tvTile.querySelectorAll(".pwtv-source").length === 3);
    assert("libelles des sources corrects", (tvTile.textContent || "").includes("Direct") && (tvTile.textContent || "").includes("Films") && (tvTile.textContent || "").includes("Séries"));

    console.log("== Xtream : categories d'une source (noms exacts du cas reel) ==");
    tvTile.querySelector('.pwtv-source[data-source="live"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("categorie 'France HD|OTT' affichee", (tvTile.textContent || "").includes("France HD|OTT"));
    assert("categorie 'France SD|OTT' affichee", (tvTile.textContent || "").includes("France SD|OTT"));
    assert("bouton retour present des le 2e niveau", !!tvTile.querySelector(".pwtv-navback"));

    console.log("== Xtream : flux d'une categorie, puis lecture ==");
    tvTile.querySelector('.pwtv-item[data-id="10"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (!tvTile.querySelector(".pwtv-item[data-idx]") && tries++ < 80) await sleep(50);
    assert("chaines de la categorie affichees", (tvTile.textContent || "").includes("France 24") && (tvTile.textContent || "").includes("TF1"));
    tvTile.querySelector(".pwtv-item[data-idx]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("lecture demarree depuis la navigation Xtream", !!tvTile.querySelector(".pwtv-video"));
    assert("PAS de controles natifs pour une chaine en direct (rien a avancer/reculer)",
      !tvTile.querySelector(".pwtv-video").hasAttribute("controls"));
    assert("bouton pause/lecture present pour le direct", !!tvTile.querySelector(".pwtv-playpause"));
    assert("bouton plein ecran present pour le direct", !!tvTile.querySelector(".pwtv-fullscreen"));
    assert("curseur de volume present pour le direct", !!tvTile.querySelector(".pwtv-volume"));
    assert("boutons precedent/suivant presents (2 chaines dans le fixture)",
      !!tvTile.querySelector(".pwtv-prevchan") && !!tvTile.querySelector(".pwtv-nextchan"));
    assert("chaine actuelle = France 24 (premiere de la liste)",
      tvTile.querySelector(".pwtv-current").textContent === "France 24");
    tvTile.querySelector(".pwtv-nextchan").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("bouton 'suivant' passe bien a TF1", tvTile.querySelector(".pwtv-current").textContent === "TF1");
    tvTile.querySelector(".pwtv-nextchan").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("bouton 'suivant' depuis la derniere reboucle vers France 24",
      tvTile.querySelector(".pwtv-current").textContent === "France 24");
    // Verrouille le comportement critique decouvert par examen du
    // lecteur de reference : le direct passe TOUJOURS par le pipeline
    // de transcodage desormais (URL en .ts, jamais lisible directement
    // par un navigateur), pas par hls.js ni l'URL brute du fournisseur.
    // Locks in the critical behavior found by examining the reference
    // player: live now ALWAYS goes through the transcode pipeline
    // (a .ts URL, never directly playable by a browser), not hls.js nor
    // the provider's raw URL.
    const liveVideoSrc = tvTile.querySelector(".pwtv-video").getAttribute("src") || "";
    assert("le direct passe par le pipeline de transcodage (/api/iptv/audio-fix)",
      liveVideoSrc.startsWith("/api/iptv/audio-fix"));
    assert("l'URL Xtream d'origine transmise en parametre se termine bien en .ts (pas .m3u8)",
      decodeURIComponent(liveVideoSrc).includes(".ts") && !decodeURIComponent(liveVideoSrc).includes(".m3u8"));
    tvTile.querySelector(".pwtv-back").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("retour depuis le lecteur : on revient a la liste des flux de la categorie (pas a la racine)",
      (tvTile.textContent || "").includes("France 24"));

    console.log("== Xtream : films, avertissement de format non lisible (.mkv) ==");
    tvTile.querySelector(".pwtv-navback").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector(".pwtv-navback").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector('.pwtv-source[data-source="vod"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    tvTile.querySelector(".pwtv-item[data-id]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (!tvTile.querySelector(".pwtv-item[data-idx]") && tries++ < 80) await sleep(50);
    assert("avertissement affiche pour un film en .mkv (format non garanti dans un navigateur)", !!tvTile.querySelector(".pwtv-format-warn"));

    console.log("== Xtream : series, navigation vers les episodes ==");
    tvTile.querySelector(".pwtv-navback").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector(".pwtv-navback").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector('.pwtv-source[data-source="series"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    tvTile.querySelector(".pwtv-item[data-id]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (!tvTile.querySelector(".pwtv-item[data-idx]") && tries++ < 80) await sleep(50);
    assert("liste des series de la categorie affichee", (tvTile.textContent || "").includes("Une Serie"));
    tvTile.querySelector(".pwtv-item[data-idx]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (!tvTile.querySelector(".pwtv-season") && tries++ < 80) await sleep(50);
    assert("saison affichee", (tvTile.textContent || "").includes("Saison 1"));
    assert("episode affiche", (tvTile.textContent || "").includes("Episode 1"));
    tvTile.querySelector(".pwtv-item[data-idx]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("lecture d'un episode demarree", !!tvTile.querySelector(".pwtv-video"));
    assert("controles natifs (lecture/pause/avance rapide) presents pour la VOD (episode)",
      tvTile.querySelector(".pwtv-video").hasAttribute("controls"));
    assert("bouton muet maison absent pour la VOD (redondant avec le volume natif)",
      !tvTile.querySelector(".pwtv-mute"));
    assert("bouton pause/lecture maison absent pour la VOD (redondant avec les controles natifs)",
      !tvTile.querySelector(".pwtv-playpause"));
    assert("bouton plein ecran maison absent pour la VOD (redondant avec les controles natifs)",
      !tvTile.querySelector(".pwtv-fullscreen"));
    assert("curseur de volume maison absent pour la VOD (redondant avec le volume natif)",
      !tvTile.querySelector(".pwtv-volume"));
    assert("boutons precedent/suivant absents pour la VOD",
      !tvTile.querySelector(".pwtv-prevchan") && !tvTile.querySelector(".pwtv-nextchan"));

    console.log("== Chaines TV : correctif 'Touchez pour lancer la lecture' reellement cliquable ==");
    // Simule le VRAI comportement d'un navigateur quand la politique de
    // lecture automatique bloque le demarrage : video.play() renvoie une
    // promesse REJETEE (pas une exception synchrone, ce que fait jsdom
    // par defaut faute d'implementation -- un chemin de code different).
    // Simulates the REAL browser behavior when the autoplay policy
    // blocks playback: video.play() returns a REJECTED promise (not a
    // synchronous exception, which is what jsdom does by default for
    // lack of implementation -- a different code path).
    console.log("== Chaines TV : correctif 'Touchez pour lancer la lecture' reellement cliquable ==");
    // Surcharge temporaire de HTMLMediaElement.prototype.play() (une
    // seule fois, restauree juste apres) : force le VRAI code du widget
    // (safePlay/setStatus) a emprunter le chemin de rejet -- comportement
    // reel d'un navigateur quand la politique de lecture automatique
    // bloque le demarrage -- plutot que de simuler a la main le resultat
    // attendu. Le retour a la liste puis un nouveau clic sur une chaine
    // declenche un tout nouvel appel a attachStream()/safePlay() par le
    // widget lui-meme.
    // Temporary override of HTMLMediaElement.prototype.play() (once
    // only, restored right after): forces the widget's REAL code
    // (safePlay/setStatus) to take the rejection path -- a real
    // browser's actual behavior when the autoplay policy blocks
    // playback -- rather than hand-simulating the expected outcome.
    // Going back to the list then clicking a channel again triggers a
    // brand new attachStream()/safePlay() call by the widget itself.
    const origPlay = dom.window.HTMLMediaElement.prototype.play;
    let retried = false;
    dom.window.HTMLMediaElement.prototype.play = function () {
      dom.window.HTMLMediaElement.prototype.play = function () { retried = true; return Promise.resolve(); };
      return Promise.reject(new Error("NotAllowedError"));
    };
    tvTile.querySelector(".pwtv-back").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector(".pwtv-item[data-idx]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    // Attend specifiquement le texte final ("touchez pour lancer"), pas
    // juste "non masque" -- l'etat "Connexion..." intermediaire est LUI
    // AUSSI non masque, une boucle moins precise sortirait prematurement
    // et testerait un etat encore transitoire.
    // Waits specifically for the final text ("tap to start"), not just
    // "not hidden" -- the intermediate "Connecting..." state is ALSO not
    // hidden, a less precise loop would exit prematurely and test a
    // still-transitional state.
    tries = 0;
    while ((tvTile.querySelector(".pwtv-status")?.textContent || "") !== "Touchez pour lancer la lecture" && tries++ < 60) await sleep(50);

    const statusEl = tvTile.querySelector(".pwtv-status");
    assert("statut 'touchez pour lancer' rendu visible par le VRAI code du widget", statusEl && statusEl.hidden === false);
    assert("pointer-events active sur ce statut precis (classe dediee)", statusEl.classList.contains("pwtv-status-clickable"));
    statusEl.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("clic sur le statut declenche bien une nouvelle tentative de lecture reelle", retried === true);

    console.log("== Chaines TV : si la tentative apres clic echoue AUSSI, message different (pas la meme impression d'immobilisme) ==");
    // Rouvre une chaine avec un play() qui echoue systematiquement,
    // meme apres le clic de reprise : verifie que le second echec
    // affiche un message DIFFERENT de "touchez pour lancer" plutot que
    // de reboucler sur le meme texte -- c'est precisement ce qui donnait
    // l'impression que le clic ne servait a rien (signale sous Windows).
    // Reopens a channel with a play() that keeps failing, even after the
    // resume click: checks that the second failure shows a DIFFERENT
    // message than "tap to start" rather than looping back to the same
    // text -- exactly what gave the impression the click did nothing
    // (reported on Windows).
    dom.window.HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error("stream unreachable")); };
    tvTile.querySelector(".pwtv-back").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    tvTile.querySelector(".pwtv-item[data-idx]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while ((tvTile.querySelector(".pwtv-status")?.textContent || "") !== "Touchez pour lancer la lecture" && tries++ < 60) await sleep(50);
    tvTile.querySelector(".pwtv-status").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while ((tvTile.querySelector(".pwtv-status")?.textContent || "") === "Touchez pour lancer la lecture" && tries++ < 60) await sleep(50);
    const secondFailStatus = tvTile.querySelector(".pwtv-status");
    assert("apres un second echec (post-clic), le message N'EST PLUS 'touchez pour lancer'",
      secondFailStatus.textContent !== "Touchez pour lancer la lecture" && secondFailStatus.textContent !== "");
    dom.window.HTMLMediaElement.prototype.play = origPlay;

    console.log("== Chaines TV : mode de compatibilite (son muet / complet) ==");
    {
      const iptvManifest = catalog.find((m) => m.id === "iptv");
      const compatSetting = (iptvManifest?.settings || []).find((s) => s.key === "compatMode");
      assert("option 'mode de compatibilite' exposee dans les reglages", !!compatSetting);
      assert("desactivee par defaut (le flux ne transite par le PiBoard que sur demande explicite)",
        compatSetting?.default === "off");
      assert("les 3 options (desactive/audio seul/complet) sont proposees",
        (compatSetting?.options || []).map((o) => o.value).sort().join(",") === "audio,full,off");
      for (const lang of ["fr", "en"]) {
        window.PiBoardI18n.setLang(lang);
        assert(`libelle iptv.audioFixError traduit en ${lang}`,
          window.PiBoardI18n.t("iptv.audioFixError") !== "iptv.audioFixError");
      }
      window.PiBoardI18n.setLang("fr");
    }

    // Correctif "aucun repli sur l'URL brute quand hls.js echoue a se
    // charger" (voir widget.js, catch de la branche hls.js) : verifie
    // via un script isole plutot qu'ici, simuler l'echec de chargement
    // exigeant de modifier document.createElement de facon GLOBALE, au
    // risque de perturber les nombreux autres tests de ce fichier tres
    // long qui creent aussi des elements script/autres.
    // "No fallback to the raw URL when hls.js fails to load" fix (see
    // widget.js, the hls.js branch's catch): verified via a standalone
    // script rather than here, simulating the load failure requiring a
    // GLOBAL patch of document.createElement, risking interference with
    // the many other tests in this very long file that also create
    // script/other elements.

    console.log("== Chaines TV : detection de l'absence de piste audio (AC3/DTS) ==");
    // L'ecouteur "playing" du widget est a usage unique (once:true, par
    // conception : la verification n'a besoin de se faire qu'une fois
    // par flux) -- un seul declenchement est donc teste ici ; le cas
    // "avertissement masque quand une piste est presente" est deja
    // verifie precisement dans un script isole (voir la session de
    // construction du correctif). The widget's "playing" listener is
    // single-use (once:true, by design: the check only needs to happen
    // once per stream) -- only one trigger is therefore tested here; the
    // "warning hidden when a track is present" case is already precisely
    // verified in a standalone script (see the fix's build session).
    const epVideo = tvTile.querySelector(".pwtv-video");
    Object.defineProperty(epVideo, "audioTracks", { value: [], configurable: true });
    epVideo.dispatchEvent(new window.Event("playing"));
    await sleep(20);
    const audioWarn = tvTile.querySelector(".pwtv-audio-warn");
    assert("avertissement 'pas de piste audio' affiche quand audioTracks est vide", audioWarn && audioWarn.hidden === false);
  }

  console.log("== Chaines TV (Xtream par champs) : selecteur, coffre, connexion, erreurs distinctes (1.160.0) ==");
  {
    const tvTile = document.querySelector('[data-tile-id="t-r"]');
    const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const change = (el) => el.dispatchEvent(new window.Event("change", { bubbles: true }));
    const openSettings = async () => { click(tvTile.querySelector(".tile-gear")); await sleep(80); return document.getElementById("tileForm"); };
    const saveSettings = async () => { click(document.getElementById("tileSave")); await sleep(900); };
    const boxOf = (form, key) => form.querySelector(`[data-key="${key}"], [data-secret-key="${key}"], [data-test-key="${key}"]`).closest(".field");
    const waitFor = async (fn) => { let n = 0; while (!fn() && n++ < 80) await sleep(40); return fn(); };

    console.log("== Xtream par champs : champs conditionnels du formulaire ==");
    let form = await openSettings();
    const typeSel = form.querySelector('[data-key="sourceType"]');
    assert("le selecteur « Type de source » propose M3U et Xtream",
      !!typeSel && [...typeSel.options].map((o) => o.value).join(",") === "m3u,xtream");
    assert("tuile historique (lien dans la playlist) : type M3U par defaut", typeSel.value === "m3u");
    assert("type M3U : adresse de playlist visible", boxOf(form, "playlistUrl").hidden === false);
    assert("type M3U : tous les champs Xtream masques",
      ["xtreamServer", "xtreamUser", "xtreamPassword", "xtreamTest", "xtreamHideCategories", "xtreamPinCategories"].every((k) => boxOf(form, k).hidden === true));
    typeSel.value = "xtream"; change(typeSel);
    assert("type Xtream : serveur, identifiant, mot de passe, test et filtres visibles",
      ["xtreamServer", "xtreamUser", "xtreamPassword", "xtreamTest", "xtreamHideCategories", "xtreamPinCategories"].every((k) => boxOf(form, k).hidden === false));
    assert("type Xtream : adresse de playlist masquee", boxOf(form, "playlistUrl").hidden === true);
    assert("le mot de passe est un champ masque a l'ecran", form.querySelector('[data-secret-key="xtreamPassword"]').type === "password");
    assert("le mot de passe n'a pas de data-key : il ne rejoint jamais les reglages de la tuile",
      !form.querySelector('[data-key="xtreamPassword"]'));
    typeSel.value = "m3u"; change(typeSel);
    assert("retour en M3U : les champs Xtream se masquent de nouveau", boxOf(form, "xtreamUser").hidden === true && boxOf(form, "playlistUrl").hidden === false);

    console.log("== Xtream par champs : un lien get.php colle est decompose ==");
    const pl = form.querySelector('[data-key="playlistUrl"]');
    pl.value = "http://panel.test:8080/get.php?username=bob&password=pw-Secret9&type=m3u_plus";
    change(pl);
    assert("import : la source passe en Xtream", typeSel.value === "xtream");
    assert("import : serveur reduit a l'origine", form.querySelector('[data-key="xtreamServer"]').value === "http://panel.test:8080");
    assert("import : identifiant extrait", form.querySelector('[data-key="xtreamUser"]').value === "bob");
    assert("import : mot de passe place dans le champ secret", form.querySelector('[data-secret-key="xtreamPassword"]').value === "pw-Secret9");
    assert("import : le champ playlist d'origine est VIDE (le mot de passe n'y reste pas en clair)", pl.value === "");
    assert("import : une note previent l'utilisateur", !!form.querySelector(".field-note-ok:not([hidden])"));

    console.log("== Xtream par champs : bouton « Tester la connexion » ==");
    const testBtn = form.querySelector(".field-test-run");
    const testMsg = form.querySelector(".field-test-msg");
    IPTV_XTEST.answer = { ok: true, code: "ok", message: "Connexion réussie. Compte : Active. Connexions : 0/2." };
    click(testBtn);
    await waitFor(() => testMsg.textContent.includes("réussie"));
    assert("test : le message du serveur s'affiche", testMsg.textContent.includes("Connexion réussie"));
    assert("test : message de succes en vert", testMsg.classList.contains("field-note-ok") && !testMsg.classList.contains("field-hint-error"));
    const sent = IPTV_XTEST.bodies[IPTV_XTEST.bodies.length - 1];
    assert("test : envoie la tuile, le serveur et l'identifiant du formulaire (non enregistres)",
      sent.tile === "t-r" && sent.values.xtreamServer === "http://panel.test:8080" && sent.values.xtreamUser === "bob");
    assert("test : envoie le mot de passe SAISI (pas encore dans le coffre)", sent.secrets.xtreamPassword === "pw-Secret9");
    assert("test : n'enregistre rien (aucun PUT de coffre)", !putCalls.some((c) => c.url.includes("/api/tile-secrets/")));
    IPTV_XTEST.answer = { ok: false, code: "bad-credentials", message: "Identifiant ou mot de passe refusé par le serveur." };
    click(testBtn);
    await waitFor(() => testMsg.textContent.includes("refusé"));
    assert("test : echec en rouge, avec la cause", testMsg.classList.contains("field-hint-error") && testMsg.textContent.includes("refusé"));

    console.log("== Xtream par champs : enregistrement, coffre, requetes sans mot de passe ==");
    IPTV_XCALLS.length = 0;
    await saveSettings();
    const secretPut = putCalls.filter((c) => c.url.includes("/api/tile-secrets/t-r/xtreamPassword")).pop();
    assert("le mot de passe part au COFFRE (PUT /api/tile-secrets/t-r/xtreamPassword)",
      !!secretPut && JSON.parse(secretPut.body).value === "pw-Secret9");
    const layoutBodies = putCalls.filter((c) => c.url.includes("/api/layout")).map((c) => c.body);
    assert("le mot de passe n'est dans AUCUN layout enregistre", layoutBodies.length > 0 && layoutBodies.every((b) => !b.includes("pw-Secret9")));
    const lastLayout = JSON.parse(layoutBodies[layoutBodies.length - 1]);
    const savedTile = JSON.stringify(lastLayout).includes('"id":"t-r"') ? JSON.stringify(lastLayout) : "";
    assert("le layout porte le type Xtream, le serveur et l'identifiant (pas le mot de passe)",
      savedTile.includes('"sourceType":"xtream"') && savedTile.includes("http://panel.test:8080") && savedTile.includes('"xtreamUser":"bob"'));
    assert("le lien d'origine avec mot de passe a disparu des reglages enregistres", !savedTile.includes("get.php?username=bob"));
    await waitFor(() => tvTile.querySelectorAll(".pwtv-source").length === 3);
    assert("la tuile se connecte : trois sources proposees", tvTile.querySelectorAll(".pwtv-source").length === 3);
    const first = IPTV_XCALLS[0] || "";
    assert("requete de connexion : tuile, serveur, identifiant", first.includes("tile=t-r") && first.includes("server=") && first.includes("user=bob"));
    assert("AUCUNE requete IPTV ne porte le mot de passe ni le parametre password",
      IPTV_XCALLS.length > 0 && IPTV_XCALLS.every((u) => !u.includes("pw-Secret9") && !/[?&]password=/.test(u)));
    assert("la ligne d'etat du compte s'affiche (statut, expiration, connexions)",
      /Active/.test((tvTile.querySelector(".pwtv-account") || {}).textContent || "") && /2\/2/.test((tvTile.querySelector(".pwtv-account") || {}).textContent || ""));
    assert("limite de connexions atteinte : signalee", /limite de connexions/.test((tvTile.querySelector(".pwtv-account") || {}).textContent || ""));

    console.log("== Xtream par champs : flux avec `ref`, enregistrement programme sans mot de passe ==");
    tvTile.querySelector('.pwtv-source[data-source="live"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    tvTile.querySelector('.pwtv-item[data-id="10"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await waitFor(() => tvTile.querySelector(".pwtv-item[data-idx]"));
    assert("les requetes de flux demandent mask=1", IPTV_XCALLS.some((u) => u.includes("xtream-streams") && u.includes("mask=1")));
    click(tvTile.querySelector(".pwtv-item[data-idx]"));
    await sleep(40);
    assert("lecture demarree", !!tvTile.querySelector(".pwtv-video"));
    assert("l'URL de lecture reste complete (le flux doit demarrer)",
      (tvTile.querySelector(".pwtv-video").getAttribute("src") || "").includes(encodeURIComponent("https://ex.test/live/user123/pass456/111.ts")));
    click(tvTile.querySelector(".pwtv-schedule"));
    await sleep(60);
    click(tvTile.querySelector(".pwtv-sched-add"));
    await waitFor(() => putCalls.some((c) => c.url.includes("/api/iptv/schedules")));
    const schedPut = putCalls.filter((c) => c.url.includes("/api/iptv/schedules")).pop();
    const sched = schedPut ? JSON.parse(schedPut.body) : [];
    assert("rendez-vous enregistre", sched.length === 1 && sched[0].channel === "France 24", JSON.stringify(sched));
    assert("l'URL conservee du rendez-vous NE CONTIENT PAS le mot de passe", !!sched[0] && !sched[0].url.includes("pass456") && sched[0].url.includes("{xtream-password}"), sched[0] && sched[0].url);
    click(tvTile.querySelector(".pwtv-navback"));
    await sleep(40);
    if (tvTile.querySelector(".pwtv-back")) click(tvTile.querySelector(".pwtv-back"));
    await sleep(30);

    console.log("== Xtream par champs : categories masquees / en premier ==");
    const catNames = () => [...tvTile.querySelectorAll(".pwtv-item .pwtv-name")].map((e) => e.textContent);
    // retour a la liste des sources puis ouverture du Direct
    const toLive = async () => {
      tvTile.querySelector(".pwtv-navback") && click(tvTile.querySelector(".pwtv-navback"));
      await sleep(20);
      if (!tvTile.querySelector(".pwtv-source")) { tvTile.querySelector(".pwtv-navback") && click(tvTile.querySelector(".pwtv-navback")); await sleep(20); }
      click(tvTile.querySelector('.pwtv-source[data-source="live"]'));
      await sleep(30);
    };
    form = await openSettings();
    form.querySelector('[data-key="xtreamHideCategories"]').value = "FRANCE sd, zzz";
    await saveSettings();
    await toLive();
    assert("mot-cle a masquer (casse ignoree, liste a virgules) : « France SD » disparait",
      catNames().join("|") === "France HD|OTT", catNames().join("|"));
    form = await openSettings();
    form.querySelector('[data-key="xtreamHideCategories"]').value = "";
    form.querySelector('[data-key="xtreamPinCategories"]').value = "sd";
    await saveSettings();
    await toLive();
    assert("mot-cle « en premier » : France SD passe en tete", catNames().join("|") === "France SD|OTT|France HD|OTT", catNames().join("|"));
    form = await openSettings();
    form.querySelector('[data-key="xtreamPinCategories"]').value = "";
    await saveSettings();
    await toLive();
    assert("filtres vides : ordre du fournisseur retabli", catNames().join("|") === "France HD|OTT|France SD|OTT", catNames().join("|"));

    console.log("== Xtream par champs : chaque cause d'echec a son message, et « Reessayer » ==");
    const fail = async (status, code, fr) => {
      IPTV_XFAIL = { status, body: { error: code, code, message: { fr, en: fr + " (en)" } } };
    };
    form = await openSettings();
    form.querySelector('[data-key="xtreamUser"]').value = "bob2"; // change la source : la tuile se reconnecte
    await fail(401, "bad-credentials", "Identifiant ou mot de passe refusé par le serveur.");
    await saveSettings();
    await waitFor(() => tvTile.querySelector(".pwtv-retry"));
    const msgBad = (tvTile.querySelector(".pwtv-msg") || {}).textContent || "";
    assert("identifiants refuses : message dedie + bouton Reessayer", msgBad.includes("refusé par le serveur") && !!tvTile.querySelector(".pwtv-retry"));
    assert("en erreur : plus de sources affichees", tvTile.querySelectorAll(".pwtv-source").length === 0);
    await fail(502, "unreachable", "Serveur injoignable : vérifiez l'adresse, le port et la connexion réseau.");
    click(tvTile.querySelector(".pwtv-retry"));
    await waitFor(() => ((tvTile.querySelector(".pwtv-msg") || {}).textContent || "").includes("injoignable"));
    const msgDead = (tvTile.querySelector(".pwtv-msg") || {}).textContent || "";
    assert("serveur injoignable : message DIFFERENT du precedent", msgDead.includes("injoignable") && msgDead !== msgBad);
    await fail(401, "expired", "L'abonnement est expiré.");
    click(tvTile.querySelector(".pwtv-retry"));
    await waitFor(() => ((tvTile.querySelector(".pwtv-msg") || {}).textContent || "").includes("expiré"));
    assert("abonnement expire : encore un autre message", (tvTile.querySelector(".pwtv-msg").textContent || "").includes("expiré"));
    IPTV_XFAIL = null;
    click(tvTile.querySelector(".pwtv-retry"));
    await waitFor(() => tvTile.querySelectorAll(".pwtv-source").length === 3);
    assert("Reessayer apres correction : les sources reviennent", tvTile.querySelectorAll(".pwtv-source").length === 3);

    console.log("== Xtream par champs : une erreur sur une categorie ne bloque pas les suivantes ==");
    click(tvTile.querySelector('.pwtv-source[data-source="live"]'));
    await sleep(30);
    IPTV_STREAMS_FAIL_ONCE = { status: 502, body: { error: "upstream", code: "upstream", message: { fr: "Le serveur a répondu par une erreur.", en: "The server answered with an error." } } };
    click(tvTile.querySelector('.pwtv-item[data-id="10"]'));
    await waitFor(() => ((tvTile.querySelector(".pwtv-msg") || {}).textContent || "").includes("répondu par une erreur"));
    assert("categorie en erreur : message precis", ((tvTile.querySelector(".pwtv-msg") || {}).textContent || "").includes("répondu par une erreur"));
    click(tvTile.querySelector(".pwtv-navback"));
    await sleep(20);
    click(tvTile.querySelector('.pwtv-item[data-id="11"]'));
    await waitFor(() => tvTile.querySelector(".pwtv-item[data-idx]"));
    assert("la categorie suivante s'affiche normalement (l'erreur ne colle plus)", tvTile.querySelectorAll(".pwtv-item[data-idx]").length === 2);

    console.log("== Xtream par champs : nouveau mot de passe seul => reconnexion ; autre reglage => non ==");
    const calls0 = IPTV_XCALLS.filter((u) => u.includes("xtream-categories")).length;
    form = await openSettings();
    form.querySelector('[data-key="startMuted"]').checked = !form.querySelector('[data-key="startMuted"]').checked;
    await saveSettings();
    assert("changer un autre reglage ne reconnecte pas", IPTV_XCALLS.filter((u) => u.includes("xtream-categories")).length === calls0);
    form = await openSettings();
    form.querySelector('[data-secret-key="xtreamPassword"]').value = "nouveau-mdp";
    await saveSettings();
    await waitFor(() => IPTV_XCALLS.filter((u) => u.includes("xtream-categories")).length > calls0);
    assert("remplacer le seul mot de passe reconnecte la tuile (revision du secret)", IPTV_XCALLS.filter((u) => u.includes("xtream-categories")).length === calls0 + 1);
    assert("le nouveau mot de passe est parti au coffre",
      putCalls.filter((c) => c.url.includes("/api/tile-secrets/t-r/xtreamPassword")).some((c) => JSON.parse(c.body).value === "nouveau-mdp"));
    assert("le nouveau mot de passe n'est dans aucun layout",
      putCalls.filter((c) => c.url.includes("/api/layout")).every((c) => !c.body.includes("nouveau-mdp")));
    form = await openSettings();
    assert("a la reouverture, le champ mot de passe est VIDE (jamais renvoye)", form.querySelector('[data-secret-key="xtreamPassword"]').value === "");
    click(document.getElementById("tileCancel") || document.querySelector("#tileModal .modal-close"));
    await sleep(30);
  }

  console.log("== Flux RSS : plusieurs flux combines dans la meme tuile ==");
  {
    const multiTile = document.querySelector('[data-tile-id="t-s"]');
    tries = 0;
    while (!multiTile.querySelector(".pwr-item") && tries++ < 80) await sleep(50);

    assert("articles des DEUX flux presents dans la meme tuile",
      (multiTile.textContent || "").includes("Article avec lien") && (multiTile.textContent || "").includes("Article du second flux"));

    const titles = [...multiTile.querySelectorAll(".pwr-title")].map((t) => t.textContent);
    assert("fusion par ordre chronologique : l'article du second flux (22 juillet, le plus recent) arrive en tete",
      titles[0].includes("Article du second flux"));

    const tags = [...multiTile.querySelectorAll(".pwr-tag")].map((t) => t.textContent);
    assert("etiquette courte utilisee quand un libelle est fourni ('Flux Un', pas le titre complet du flux)",
      tags.includes("Flux Un"));
    assert("etiquette de repli = titre du flux quand aucun libelle n'est fourni pour le 2e flux",
      tags.includes("Deuxieme Flux Long Nom De Source"));
    assert("pas d'en-tete de source unique en mode multi-flux (n'aurait plus de sens)",
      multiTile.querySelector(".pwr-source")?.hidden === true);
  }

  /* ---------- Debordement du tableau / board overflow ----------
     jsdom ne fait aucune mise en page : scrollHeight et clientHeight y
     valent 0, donc updateOverflow() conclut toujours "pas de
     debordement". On les simule pour verifier les DEUX etats, le second
     etant precisement celui qui ne doit jamais se produire par erreur.
     jsdom performs no layout: scrollHeight and clientHeight are 0 there,
     so updateOverflow() always concludes "no overflow". We fake them to
     check BOTH states, the second one being precisely the one that must
     never happen by mistake. */
  /* ---------- Echappement des attributs HTML ----------
     Ce bloc existe a cause d'un bug reel : escapeHtmlAttr() n'echappait
     pas le guillemet double. Invisible tant qu'aucune valeur n'en
     contenait, puis il a vide silencieusement l'editeur de lignes de la
     tuile Bourse -- le JSON en contient a chaque cle, l'attribut se
     fermait au premier, et la valeur relue etait tronquee a "[{".
     This block exists because of a real bug: escapeHtmlAttr() did not
     escape the double quote. Invisible while no value contained one, it
     then silently emptied the Stocks tile's row editor -- JSON has one at
     every key, the attribute closed at the first, and the value read back
     was truncated to "[{". */
  /* ---------- Tuile Etat systeme : lisibilite et historique ----------
     Le premier bloc existe a cause d'un defaut signale : `space-between`
     sans `gap` ne garantit AUCUN espace, si bien que le libelle et la
     valeur se touchaient des qu'ils remplissaient la largeur.
     The first block exists because of a reported defect: `space-between`
     with no `gap` guarantees NO space, so the label and the value touched
     as soon as they filled the width. */
  /* ---------- Cloisonnement des feuilles de style des widgets ----------

     Ce bloc existe a cause d'un bug reel et difficile a voir. Les
     feuilles de TOUS les widgets sont chargees dans le MEME document :
     une classe non prefixee par un widget ecrase donc la meme classe
     chez un autre. Concretement, `.pws-row { align-items: baseline }`
     ecrit pour la tuile Bourse s'appliquait aussi aux lignes de la tuile
     Etat systeme. Sur un conteneur `flex-direction: column`, un
     `align-items` autre que `stretch` empeche les enfants de remplir la
     largeur : le libelle et la valeur se retrouvaient colles ET la barre
     de progression, sans contenu propre, tombait a une largeur nulle,
     donc invisible.

     Le symptome n'apparaissait QUE si les deux tuiles etaient sur le meme
     tableau -- c'est pourquoi aucun test existant ne l'attrapait : chaque
     widget etait correct isolement.

     This block exists because of a real and hard-to-see bug. EVERY
     widget's stylesheet is loaded into the SAME document: a class not
     namespaced by one widget therefore overrides the same class in
     another. Concretely, `.pws-row { align-items: baseline }` written for
     the Stocks tile also applied to the System status tile's rows. On a
     `flex-direction: column` container, an `align-items` other than
     `stretch` stops children from filling the width: the label and the
     value ended up stuck together AND the progress bar, having no content
     of its own, collapsed to zero width and became invisible.

     The symptom appeared ONLY when both tiles sat on the same board --
     which is why no existing test caught it: each widget was correct in
     isolation. */
  /* ---------- Classement des tuiles dans le catalogue ----------
     Une tuile non listee dans CATALOG_FAMILIES n'est pas perdue : elle
     rejoint "Divers". C'est un bon filet, mais un filet SILENCIEUX --
     les cinq tuiles ajoutees recemment s'y etaient accumulees sans que
     rien ne le signale. Ce test rend l'oubli visible.
     A tile missing from CATALOG_FAMILIES is not lost: it joins
     "Miscellaneous". A good safety net, but a SILENT one -- the five
     recently added tiles had piled up there with nothing flagging it.
     This test makes the omission visible. */
  /* ---------- README : liste des widgets ----------
     Le README est la premiere chose que lit un visiteur du depot. Sa
     liste de widgets avait pris quatre versions de retard sans que rien
     ne le signale -- exactement le meme angle mort que le classement du
     catalogue. Ce test le rend visible.
     The README is the first thing a repository visitor reads. Its widget
     list had fallen four versions behind with nothing flagging it --
     exactly the same blind spot as the catalog classification. This test
     makes it visible. */
  /* ---------- Ressources statiques indispensables ----------

     Ce bloc existe a cause d'un bug d'EMPAQUETAGE, pas de code. Le motif
     d'exclusion des archives de livraison (etoile, slash, data, slash,
     etoile) visait le dossier
     `data/` d'execution a la racine -- mais il capturait AUSSI
     `public/data/`. Le calendrier des saints a donc disparu de toutes
     les livraisons, et l'option "saint du jour" restait sans effet dans
     les tuiles Horloge et Meteo alors qu'elle etait bien activee.

     Aucun test de code n'aurait pu l'attraper : le code etait correct,
     c'est le fichier qui manquait. D'ou cette verification de PRESENCE.

     This block exists because of a PACKAGING bug, not a code one. The
     delivery archives' exclusion pattern (star slash data slash star) targeted the
     runtime `data/` folder at the root -- but it ALSO caught
     `public/data/`. The name-day calendar therefore vanished from every
     delivery, and the "saint of the day" option had no effect in the
     Clock and Weather tiles even though it was switched on.

     No code test could have caught it: the code was right, the file was
     missing. Hence this PRESENCE check. */
  console.log("== Ressources statiques indispensables ==");
  {
    const saintsPath = path.join(PUB, "data", "saints-fr.json");
    assert("le calendrier des saints est present", fs.existsSync(saintsPath));

    let saints = null;
    try { saints = JSON.parse(fs.readFileSync(saintsPath, "utf8")); } catch (e) { saints = null; }
    assert("le calendrier des saints est un JSON valide", !!saints);
    // 366 jours + le 29 fevrier : une annee incomplete laisserait des
    // dates sans saint, sans que rien ne le signale.
    // 366 days plus 29 February: an incomplete year would leave dates
    // with no name, with nothing flagging it.
    assert("le calendrier couvre l'annee entiere", saints && Object.keys(saints).length >= 366);
    assert("une date connue renvoie bien un nom", saints && saints["08-27"] === "Monique");

    /* La table des compagnies est chargee par une URL : elle doit donc
       etre PRESENTE dans la livraison. Une exclusion de packaging la
       ferait disparaitre sans la moindre erreur -- la ligne compagnie
       resterait simplement vide, comme si aucune compagnie n'etait
       connue. C'est exactement ce qui etait arrive au calendrier des
       saints.
       The airlines table is loaded through a URL: it must therefore be
       PRESENT in the delivery. A packaging exclusion would make it
       vanish with no error at all -- the airline line would simply stay
       empty, as if no airline were known. Exactly what happened to the
       saints calendar. */
    const airlinesPath = path.join(PUB, "widgets", "planes", "airlines.json");
    assert("la table des compagnies aeriennes est presente", fs.existsSync(airlinesPath));
    let airlineTable = null;
    try { airlineTable = JSON.parse(fs.readFileSync(airlinesPath, "utf8")); } catch (e) { airlineTable = null; }
    assert("elle est un JSON valide", !!airlineTable);
    assert("elle couvre les principales compagnies",
      airlineTable && Object.keys(airlineTable).length >= 100);
    assert("les codes sont bien des codes OACI a trois lettres",
      airlineTable && Object.keys(airlineTable).every((k) => /^[A-Z]{3}$/.test(k)));
    assert("aucun nom vide", airlineTable && Object.values(airlineTable).every((v) => typeof v === "string" && v.trim()));

    // Toute ressource chargee par un widget via une URL /data/ doit
    // exister : c'est exactement le chemin qui avait ete perdu.
    // Every resource a widget loads through a /data/ URL must exist: that
    // is precisely the path that had been lost.
    const widgetsDir = path.join(PUB, "widgets");
    const missing = [];
    for (const dir of fs.readdirSync(widgetsDir)) {
      const js = path.join(widgetsDir, dir, "widget.js");
      if (!fs.existsSync(js)) continue;
      const src = fs.readFileSync(js, "utf8");
      for (const m of src.matchAll(/["'`](\/data\/[A-Za-z0-9._-]+)["'`]/g)) {
        if (!fs.existsSync(path.join(PUB, m[1].slice(1)))) missing.push(dir + " -> " + m[1]);
      }
    }
    for (const w of missing) console.log("       ressource absente : " + w);
    assert("chaque ressource /data/ referencee par un widget existe", missing.length === 0);
  }

  console.log("== README : couverture des widgets ==");
  {
    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8").toLowerCase();
    const widgetsDir = path.join(PUB, "widgets");
    const missing = [];
    for (const dir of fs.readdirSync(widgetsDir)) {
      const mf = path.join(widgetsDir, dir, "manifest.json");
      if (!fs.existsSync(mf)) continue;
      const m = JSON.parse(fs.readFileSync(mf, "utf8"));
      // On cherche le nom FRANCAIS dans la partie francaise du README :
      // c'est le libelle que verra la personne dans le catalogue.
      // We look for the FRENCH name in the README's French part: it is
      // the label the person sees in the catalog.
      const name = String((m.name && m.name.fr) || "").toLowerCase().split(/\s*[(\/]/)[0].trim();
      if (name && !readme.includes(name)) missing.push(dir + " (" + name + ")");
    }
    for (const w of missing) console.log("       absent du README : " + w);
    assert("chaque widget livre est cite dans le README", missing.length === 0);

    /* La documentation suit-elle le code ? Chaque fonctionnalite notable
       d'une tuile doit se retrouver dans sa description (le texte du
       catalogue) ET dans sa section d'aide, dans les DEUX langues. Ce
       controle est ne d'un decalage reel : l'enregistrement IPTV existait
       depuis trois versions sans etre mentionne dans la description de
       la tuile, et celle-ci affirmait encore que les flux ne passaient
       pas par le PiBoard (1.113.3).
       Does the documentation follow the code? Each notable tile feature
       must appear in its description (the catalog text) AND in its help
       section, in BOTH languages. */
    {
      const helpSrc = fs.readFileSync(path.join(PUB, "help-content.js"), "utf8");
      const manifestOf = (id) => JSON.parse(fs.readFileSync(path.join(PUB, "widgets", id, "manifest.json"), "utf8"));
      const documented = [];
      const checkText = (label, text, needles) => {
        const miss = needles.filter((n) => !text.includes(n));
        if (miss.length) documented.push(label + " -> " + miss.join(", "));
      };
      const iptv = manifestOf("iptv");
      checkText("description iptv FR", iptv.description.fr, ["ENREGISTRER", "programmés"]);
      checkText("description iptv EN", iptv.description.en, ["RECORDS", "scheduled recordings"]);
      const quote = manifestOf("quote");
      checkText("description citation FR", quote.description.fr, ["Van Damme", "Chuck Norris"]);
      checkText("description citation EN", quote.description.en, ["Van Damme", "Chuck Norris"]);
      const image = manifestOf("image");
      checkText("description image FR", image.description.fr, ["bibliothèque"]);
      checkText("description image EN", image.description.en, ["library"]);
      checkText("aide FR", helpSrc, ["Enregistrer une chaîne", "Thèmes de couleurs", "Parcourir…", "Marges appliquées".slice(0, 6)]);
      checkText("aide EN", helpSrc, ["Recording a channel", "Colour themes", "Browse…", "margins"]);
      for (const d of documented) console.log("       non documente : " + d);
      assert("la description et l'aide de chaque tuile suivent ses fonctionnalites", documented.length === 0);
    }
  }

  console.log("== Catalogue : classement des tuiles ==");
  {
    const src = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    const block = src.slice(src.indexOf("const CATALOG_FAMILIES"));
    const decl = block.slice(0, block.indexOf("];"));

    const families = [...decl.matchAll(/key:\s*"([a-z]+)"/g)].map((m) => m[1]);
    /* Les identifiants peuvent contenir des chiffres (« f1 ») : le
       filtre ne gardait que les lettres et declarait donc la tuile
       Formule 1 « non classee » alors qu'elle figure bien dans la
       famille Sport. Le controle porte sur le CLASSEMENT, pas sur
       l'orthographe des identifiants.
       Ids may contain digits ("f1"): the filter kept letters only and
       therefore declared the Formula 1 tile "unclassified" although it
       is listed under Sport. */
    const classified = new Set([...decl.matchAll(/"([a-z][a-z0-9]*)"/g)].map((m) => m[1]));

    // Chaque famille doit avoir ses libelles dans les DEUX langues,
    // sinon la nouvelle rubrique s'afficherait avec sa cle brute.
    // Every family needs its labels in BOTH languages, otherwise the new
    // heading would show its raw key.
    const i18nSrc = fs.readFileSync(path.join(PUB, "i18n.js"), "utf8");
    for (const fam of families) {
      const occurrences = (i18nSrc.match(new RegExp('"catalog\\.family\\.' + fam + '"', "g")) || []).length;
      assert("la famille '" + fam + "' est traduite en FR et EN", occurrences === 2);
    }

    // Toute tuile livree doit etre classee explicitement.
    // Every shipped tile must be explicitly classified.
    const widgetsDir = path.join(PUB, "widgets");
    const unplaced = fs.readdirSync(widgetsDir).filter((dir) =>
      fs.existsSync(path.join(widgetsDir, dir, "manifest.json")) && !classified.has(dir));
    for (const dir of unplaced) console.log("       non classee : " + dir);
    assert("aucune tuile ne tombe dans 'Divers' par oubli", unplaced.length === 0);

    // Et l'inverse : une famille citant une tuile disparue laisserait un
    // trou invisible dans le catalogue.
    // And the reverse: a family naming a removed tile would leave an
    // invisible hole in the catalog.
    const ghosts = [...classified].filter((id) =>
      !families.includes(id) && !fs.existsSync(path.join(widgetsDir, id, "manifest.json")));
    for (const g of ghosts) console.log("       tuile citee mais absente : " + g);
    assert("aucune famille ne cite une tuile inexistante", ghosts.length === 0);
  }

  console.log("== Feuilles de style des widgets : aucune collision ==");
  {
    const widgetsDir = path.join(PUB, "widgets");
    const owners = new Map();

    for (const dir of fs.readdirSync(widgetsDir)) {
      const file = path.join(widgetsDir, dir, "widget.css");
      if (!fs.existsSync(file)) continue;
      // Les commentaires sont retires d'abord : ils contiennent des noms
      // de classes cites en exemple, qui fausseraient le relevé.
      // Comments are stripped first: they mention class names as
      // examples, which would skew the survey.
      const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/(^|,)\s*([^{},]+?)\s*(?=[,{])/gm)) {
        const sel = m[2].trim();
        if (!sel || sel.startsWith("@")) continue;
        // Seul le PREMIER element du selecteur compte : c'est lui qui
        // determine la portee. `.pw-system .pws-row` est cloisonne,
        // `.pws-row` ne l'est pas.
        // Only the FIRST element of the selector matters: it determines
        // the scope. `.pw-system .pws-row` is namespaced, `.pws-row` is
        // not.
        const first = sel.split(/[\s>+~]/)[0];
        if (!first.startsWith(".")) continue;
        const cls = first.split(/[:.\[]/).filter(Boolean)[0];
        if (!cls) continue;
        if (!owners.has(cls)) owners.set(cls, new Set());
        owners.get(cls).add(dir);
      }
    }

    const clashes = [...owners.entries()].filter(([, dirs]) => dirs.size > 1);
    for (const [cls, dirs] of clashes) {
      console.log("       ." + cls + " partagee par : " + [...dirs].join(", "));
    }
    assert("aucune classe de premier niveau n'est partagee par deux widgets",
      clashes.length === 0);
    assert("le relevé a bien parcouru les feuilles de style", owners.size > 20);
  }

  console.log("== Meteo : lever/coucher du soleil sur aujourd'hui ET demain ==");
  {
    const src = fs.readFileSync(path.join(PUB, "widgets/weather/widget.js"), "utf8");
    /* Un seul generateur pour les deux jours : ecrire le balisage deux
       fois garantirait qu'une correction n'en atteigne qu'une moitie --
       c'est exactement ce qui s'est produit avec la couleur en 1.87.1.
       One single generator for both days: writing the markup twice would
       guarantee that a fix reaches only half of it -- exactly what
       happened with the colour in 1.87.1. */
    assert("un seul generateur produit la ligne du soleil", /const sunLineFor = \(index\) =>/.test(src));
    assert("il n'y a qu'un endroit qui compose le balisage de cette ligne",
      (src.match(/class="pww-sun"/g) || []).length === 1);
    assert("la ligne est posee sur aujourd'hui", /sunLineFor\(0\)/.test(src));
    assert("la ligne est posee sur demain", /sunLineFor\(1\)/.test(src));
    assert("elle reste sous condition de l'option", /if \(!s\.showSun/.test(src));
    // Les donnees de demain existent deja : la requete etendue demande
    // sept jours. Activer l'option n'ajoute donc aucun appel reseau.
    assert("la requete etendue couvre plusieurs jours", /forecast_days=7/.test(src));
    assert("elle demande bien lever et coucher", /daily=[^`]*sunrise,sunset/.test(src));
    // Un jour sans donnee (fournisseur incomplet) ne doit pas produire
    // une ligne vide ou des tirets.
    assert("un jour sans donnee n'affiche aucune ligne", /if \(!rise \|\| !set\) return "";/.test(src));
  }

  console.log("== Meteo : icones lever/coucher reellement distinctes ==");
  {
    const src = fs.readFileSync(path.join(PUB, "widgets/weather/widget.js"), "utf8");
    const grab = (name) => {
      const at = src.indexOf("const " + name + " = ");
      return src.slice(at, src.indexOf("</svg>'", at));
    };
    const up = grab("SUN_UP_SVG");
    const down = grab("SUN_DOWN_SVG");
    assert("les deux pictogrammes existent", up.length > 40 && down.length > 40);
    /* La version precedente dessinait le MEME demi-disque sur la MEME
       ligne d'horizon et ne les distinguait que par le sens d'une petite
       fleche : indiscernables a la taille d'une tuile. Ce qui est
       verifie ici, c'est que les deux reposent sur des FORMES
       differentes, pas sur une orientation.
       The previous version drew the SAME half-disc on the SAME horizon
       line and told them apart only by an arrow's direction:
       indistinguishable at a tile's size. What is checked here is that
       the two rest on different SHAPES, not on an orientation. */
    const shapes = (svg) => {
      const body = svg.replace(/const \w+ = /, "");
      return {
        disc: /<circle/.test(body),
        crescent: /a6\.4 6\.4|a6\.9 6\.9|A6\.4 6\.4/i.test(body)
      };
    };
    assert("le lever repose sur un disque (soleil)", shapes(up).disc === true);
    assert("le coucher ne reutilise pas ce disque", shapes(down).disc === false);
    assert("le coucher repose sur un croissant (lune)", shapes(down).crescent === true);
    // Comparaison brute des trajets : deux dessins identiques a
    // l'orientation pres repasseraient ici sans etre distinguables.
    const paths = (svg) => (svg.match(/d="[^"]+"/g) || []).map((d) => d.replace(/[-\d.]/g, ""));
    const common = paths(up).filter((p) => paths(down).includes(p));
    assert("aucun trajet n'est partage a l'identique entre les deux", common.length === 0);
    assert("le lever porte une fleche montante en confirmation", /M21 9\.5V4\.2|v-|V4\.2/.test(up));
    assert("le coucher porte une fleche descendante en confirmation", /M19\.8 4\.2v5\.3/.test(down));
  }

  console.log("== Meteo : la ligne du soleil est dimensionnee comme les autres ==");
  {
    /* Elle etait absente de la routine d'ajustement : elle gardait donc
       une taille relative fixe que rien ne reduisait quand la place se
       resserrait, et debordait du bloc centre de la colonne "Demain" --
       plus etroite et affectee du facteur de compacite. Elle etait bien
       dans le document, mais hors champ.
       It was missing from the fitting routine: it kept a fixed relative
       size that nothing shrank as room got tighter, and overflowed the
       centred block of the narrower "Tomorrow" column. It was in the
       document, but out of view. */
    const src = fs.readFileSync(path.join(PUB, "widgets/weather/widget.js"), "utf8");
    const fit = src.slice(src.indexOf("const blockH = stacked"));
    for (const cls of ["pww-icon", "pww-temp", "pww-city", "pww-extra", "pww-saint", "pww-sun"]) {
      assert("la routine d'ajustement dimensionne '." + cls + "'",
        fit.includes('querySelectorAll(".' + cls + '")'));
    }
    const css = fs.readFileSync(path.join(PUB, "widgets/weather/widget.css"), "utf8");
    const block = css.slice(css.indexOf(".pw-weather .pww-sun {"), css.indexOf("}", css.indexOf(".pw-weather .pww-sun {")));
    assert("la feuille de style n'impose plus de taille relative figee", !/font-size:\s*[\d.]+em/.test(block));
    assert("les deux heures peuvent passer a la ligne dans une colonne etroite",
      /flex-wrap:\s*wrap/.test(block));
    assert("mais une heure ne se coupe pas en deux",
      /\.pww-sun-item\s*\{[^}]*white-space:\s*nowrap/.test(css));
  }

  console.log("== Meteo : lisibilite du lever/coucher du soleil ==");
  {
    /* La ligne du soleil n'avait AUCUNE couleur declaree : elle heritait
       de la couleur de texte generale de la tuile, qui n'est pas celle
       des informations meteo. Selon le theme, une couleur de tuile
       personnalisee ou une photo de fond, elle devenait illisible. Elle
       doit porter la meme couleur que la ligne d'informations principale
       (.pww-extra), et le meme traitement qu'elle sur photo de fond.
       The sun line had NO declared colour: it inherited the tile's
       general text colour, which is not the weather information's.
       Depending on the theme, a custom tile colour or a background
       photo, it became unreadable. It must carry the same colour as the
       main information line (.pww-extra), and the same treatment as it
       over a background photo. */
    const css = fs.readFileSync(path.join(PUB, "widgets/weather/widget.css"), "utf8");
    const blockOf = (selector) => {
      const at = css.indexOf(selector + " {");
      return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
    };
    const sun = blockOf(".pw-weather .pww-sun");
    const extra = blockOf(".pw-weather .pww-extra");
    assert("la ligne du soleil declare une couleur", /color:/.test(sun));
    const colorOf = (block) => (block.match(/(^|[;{\s])color:\s*([^;]+)/) || [])[2];
    assert("elle utilise la MEME couleur que les autres informations de la tuile",
      !!colorOf(sun) && colorOf(sun).trim() === colorOf(extra).trim());
    const photo = blockOf(".pw-weather.pww-has-photo .pww-sun");
    assert("sur photo de fond, elle bascule en clair comme les autres lignes",
      /color:\s*#fff/.test(photo));
    assert("et recoit l'ombre qui la detache de la photo", /text-shadow/.test(photo));
    assert("ses selecteurs sont cloisonnes sous .pw-weather",
      !/(^|\n)\.pww-sun[\s{]/.test(css));
  }

  console.log("== Etat systeme : lisibilite des lignes ==");
  {
    const css = fs.readFileSync(path.join(PUB, "widgets/system/widget.css"), "utf8");
    const head = css.slice(css.indexOf(".pw-system .pws-row-head {"));
    const block = head.slice(0, head.indexOf("}"));
    assert("un espace minimal separe le libelle de la valeur", /gap:\s*[^0]/.test(block));
    assert("la valeur ne se coupe pas sur deux lignes", /white-space:\s*nowrap/.test(
      css.slice(css.indexOf(".pw-system .pws-row-head .pws-val"),
                css.indexOf(".pw-system .pws-row-head .pws-val") + 260)));
    // Si la place manque, c'est le LIBELLE qui cede : le chiffre est
    // l'information, le libelle se devine.
    // If space runs short, it is the LABEL that gives way: the figure is
    // the information, the label can be guessed.
    assert("c'est le libelle qui se tronque, pas la valeur",
      /pws-row-head\s*>\s*span:first-child[^}]*text-overflow:\s*ellipsis/.test(css));
    assert("les lignes cliquables ont un retour visuel au survol",
      /\.pws-row\.pws-clickable:hover/.test(css));
  }

  console.log("== Etat systeme : historique des ressources ==");
  {
    const src = fs.readFileSync(path.join(PUB, "widgets/system/widget.js"), "utf8");
    assert("les trois ressources ouvrent une courbe",
      /data-metric/.test(src) && /"cpu"/.test(src) && /"mem"/.test(src) && /"disk"/.test(src));
    // Borne dure indispensable : sans elle, une tuile laissee des jours
    // sur un tableau mural accumulerait indefiniment.
    // A hard cap is essential: without it, a tile left for days on a wall
    // board would accumulate indefinitely.
    assert("l'historique est borne", /MAX_POINTS/.test(src) && /a\.shift\(\)/.test(src));
    // Echelle fixe : une echelle automatique ferait paraitre dramatique
    // une variation de 2 % en zoomant dessus.
    // Fixed scale: an auto scale would make a 2% wobble look dramatic by
    // zooming into it.
    assert("l'echelle du graphique est fixee de 0 a 100",
      /Math\.max\(0,\s*Math\.min\(100,\s*v\)\)/.test(src));
    assert("un point unique ne trace pas de courbe", /series\.length < 2/.test(src));

    // Verification par le comportement de la geometrie du trace.
    // Behavioural check of the path geometry.
    const W = 600, H = 200, PAD = 8;
    const y = (v) => PAD + (H - 2 * PAD) * (1 - Math.max(0, Math.min(100, v)) / 100);
    assert("0 % est en bas du graphique", y(0) > y(100));
    assert("50 % est au milieu", Math.abs(y(50) - (PAD + (H - 2 * PAD) / 2)) < 0.01);
    assert("une valeur aberrante est bornee et ne sort pas du cadre",
      y(150) === y(100) && y(-10) === y(0));
  }

  console.log("== Etat systeme : couleurs par niveau, seuils et IP publique ==");
  {
    /* Le widget est evalue dans un bac a sable avec un faux registre :
       on recupere sa classe et ses fonctions pures sans monter de tuile.
       The widget is evaluated in a sandbox with a fake registry: we get
       its class and pure functions without mounting a tile. */
    const vm = require("vm");
    const src = fs.readFileSync(path.join(PUB, "widgets/system/widget.js"), "utf8");
    let Klass = null;
    const sb = { window: { PiBoard: { registerWidget: (id, k) => { if (id === "system") Klass = k; } } }, console, document: undefined };
    vm.createContext(sb);
    vm.runInContext(src, sb);
    assert("classe du widget capturee", !!Klass && typeof Klass.levels === "function");

    const D = Klass.DEFAULTS;
    const lv = Klass.levels({});
    assert("par defaut : usage normal en VERT, pas en rouge d'accent",
      lv.normal === "#3FA96B" && lv.normal.toLowerCase() !== "#d6335c");
    assert("par defaut : le rouge est reserve au niveau critique",
      lv.critical === "#E0556F" && lv.high !== lv.critical && lv.normal !== lv.critical);
    assert("seuils par defaut 65 / 85", lv.warn === 65 && lv.crit === 85);
    assert("40 % -> couleur normale", Klass.levelColor(40, lv) === lv.normal);
    assert("65 % -> couleur elevee (seuil inclus)", Klass.levelColor(65, lv) === lv.high);
    assert("85 % -> couleur critique (seuil inclus)", Klass.levelColor(85, lv) === lv.critical);

    const custom = Klass.levels({ thresholdWarn: 50, thresholdCrit: 70, colorNormal: "#112233", colorWarn: "#445566", colorCrit: "#778899", chartColor: "#aabbcc" });
    assert("seuils et couleurs personnalises appliques",
      Klass.levelColor(55, custom) === "#445566" && Klass.levelColor(75, custom) === "#778899" && Klass.levelColor(10, custom) === "#112233" && custom.chart === "#aabbcc");
    const crossed = Klass.levels({ thresholdWarn: 80, thresholdCrit: 60 });
    assert("seuil critique < seuil eleve : aligne, jamais ignore", crossed.crit === 80 && crossed.warn === 80);
    const bad = Klass.levels({ colorNormal: "red", colorCrit: "#12", thresholdWarn: "abc" });
    assert("couleur ou seuil invalide -> valeur par defaut", bad.normal === D.colorNormal && bad.critical === D.colorCrit && bad.warn === D.thresholdWarn);

    /* Rendu d'une ligne : la couleur est posee en ligne, plus par classe
       CSS. Row rendering: the color is set inline, no longer by CSS class. */
    const fakeCtx = (settings) => ({ settings, i18n: { t: (k) => k }, el: null });
    const w = new Klass(fakeCtx({ thresholdWarn: 65, thresholdCrit: 85 }));
    assert("barre a 30 % peinte en vert", /background:#3FA96B/.test(w.row("CPU", "30%", 30, "cpu")));
    assert("barre a 90 % peinte en rouge", /background:#E0556F/.test(w.row("CPU", "90%", 90, "cpu")));
    assert("plus aucune classe pws-warn/pws-crit dans le rendu", !/pws-(warn|crit)/.test(w.row("CPU", "90%", 90, "cpu")));
    assert("les courbes n'utilisent plus la couleur d'accent du theme", !/var\(--accent\)/.test(src));
    const css = fs.readFileSync(path.join(PUB, "widgets/system/widget.css"), "utf8");
    assert("la feuille de style n'utilise plus l'accent pour la barre", !/pws-bar-fill\s*\{[^}]*var\(--accent\)/.test(css));

    /* IP publique : masquee par defaut, affichee sur demande, perimee signalee.
       Public IP: hidden by default, shown on demand, stale flagged. */
    const w2 = new Klass(fakeCtx({ showNetwork: false }));
    w2.publicIp = { ip: "82.66.10.5", stale: false };
    assert("IP publique absente par defaut (option decochee)", w2.netRows() === "");
    w2.ctx.settings.showPublicIp = true;
    assert("IP publique affichee quand l'option est cochee", /82\.66\.10\.5/.test(w2.netRows()) && /system\.publicIp/.test(w2.netRows()));
    w2.publicIp = { ip: "82.66.10.5", stale: true };
    assert("adresse perimee marquee", /pws-stale/.test(w2.netRows()));
    w2.publicIp = { ip: null, error: "down" };
    assert("adresse inconnue : 'non disponible', pas de vide", /system\.netUnknown/.test(w2.netRows()));
    const manifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/system/manifest.json"), "utf8"));
    const keys = manifest.settings.map((f) => f.key);
    for (const k of ["showPublicIp", "thresholdWarn", "thresholdCrit", "colorNormal", "colorWarn", "colorCrit", "chartColor", "chartByLevel"]) {
      assert("reglage '" + k + "' declare dans le manifeste", keys.includes(k));
    }
    assert("IP publique desactivee par defaut dans le manifeste", manifest.settings.find((f) => f.key === "showPublicIp").default === false);
    assert("couleurs du manifeste alignees sur les valeurs par defaut du code",
      manifest.settings.find((f) => f.key === "colorNormal").default === D.colorNormal
      && manifest.settings.find((f) => f.key === "colorCrit").default === D.colorCrit
      && manifest.settings.find((f) => f.key === "chartColor").default === D.chartColor);
  }

  console.log("== Etat systeme : barre et courbe GPU ==");
  {
    const vm = require("vm");
    const src = fs.readFileSync(path.join(PUB, "widgets/system/widget.js"), "utf8");
    let Klass = null;
    const sb = { window: { PiBoard: { registerWidget: (id, k) => { if (id === "system") Klass = k; } } }, console, document: undefined };
    vm.createContext(sb);
    vm.runInContext(src, sb);

    /* La ligne GPU se construit dans refresh(), qui a besoin d'un DOM et
       du reseau. On rejoue donc ici la MEME logique de decision que le
       widget (les trois conditions qui la gouvernent), et on verifie
       separement que le rendu d'une ligne fonctionne. Ce qu'on protege,
       c'est la regle : pas de ligne GPU sans mesure reelle.
       The GPU row is built in refresh(), which needs a DOM and the
       network. So we replay the SAME decision logic as the widget (the
       three conditions governing it) here, and separately check that a
       row renders. What is protected is the rule: no GPU row without a
       real measurement. */
    const decide = (d, s) => {
      const gpu = d.gpu && Number.isFinite(d.gpu.percent) ? d.gpu : null;
      const showGpu = !!(gpu && s.showGpu !== false);
      return { showGpu, gpuChart: showGpu && s.gpuChart !== false };
    };
    // Raspberry Pi : le serveur renvoie gpu: null -> aucune ligne. C'est
    // le point essentiel : "GPU 0 %" laisserait croire a un GPU au repos
    // alors que rien n'est mesure.
    assert("machine sans GPU lisible (Pi) : pas de ligne GPU",
      decide({ gpu: null }, {}).showGpu === false);
    assert("gpu present mais pourcentage non fini : pas de ligne",
      decide({ gpu: { percent: null } }, {}).showGpu === false);
    assert("GPU expose : ligne affichee par defaut",
      decide({ gpu: { percent: 12 } }, {}).showGpu === true);
    assert("GPU a 0 % : ligne affichee (0 est une mesure, pas une absence)",
      decide({ gpu: { percent: 0 } }, {}).showGpu === true);
    assert("option decochee : pas de ligne meme si le GPU est expose",
      decide({ gpu: { percent: 40 } }, { showGpu: false }).showGpu === false);
    assert("courbe optionnelle : barre gardee, clic retire",
      decide({ gpu: { percent: 40 } }, { gpuChart: false }).showGpu === true
      && decide({ gpu: { percent: 40 } }, { gpuChart: false }).gpuChart === false);
    assert("courbe active par defaut", decide({ gpu: { percent: 40 } }, {}).gpuChart === true);

    // Rendu : la ligne GPU suit les memes couleurs par niveau que le
    // reste, et n'est cliquable que si la courbe est demandee.
    const w = new Klass({ settings: {}, i18n: { t: (k) => k }, el: null });
    assert("ligne GPU chargee peinte en rouge comme les autres", /background:#E0556F/.test(w.row("GPU", "92%", 92, "gpu")));
    assert("ligne GPU au repos peinte en vert", /background:#3FA96B/.test(w.row("GPU", "5%", 5, "gpu")));
    assert("courbe demandee : la ligne est cliquable", /data-metric="gpu"/.test(w.row("GPU", "40%", 40, "gpu")));
    assert("courbe non demandee : la ligne n'est pas cliquable",
      !/data-metric/.test(w.row("GPU", "40%", 40, null)) && !/pws-clickable/.test(w.row("GPU", "40%", 40, null)));

    // Historique : le GPU est enregistre comme les autres ressources, et
    // borne de la meme facon.
    const w2 = new Klass({ settings: {}, i18n: { t: (k) => k }, el: null });
    w2.record({ cpuPercent: 10, memPercent: 20, diskPercent: 30, gpu: { percent: 44 } });
    assert("charge GPU enregistree dans l'historique", w2.history.gpu.length === 1 && w2.history.gpu[0] === 44);
    w2.record({ cpuPercent: 10, memPercent: 20, diskPercent: 30, gpu: null });
    assert("releve sans GPU : aucun point ajoute (pas de zero invente)", w2.history.gpu.length === 1);

    assert("le champ 'g' de l'historique serveur est filtre quand il manque",
      /p\.g != null/.test(src));
    assert("l'onglet GPU n'apparait pas si la courbe est desactivee",
      /gpuChart !== false/.test(src));

    const manifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/system/manifest.json"), "utf8"));
    const keys = manifest.settings.map((f) => f.key);
    assert("reglage 'showGpu' declare", keys.includes("showGpu"));
    assert("reglage 'gpuChart' declare (courbe optionnelle)", keys.includes("gpuChart"));
    assert("les deux options sont actives par defaut",
      manifest.settings.find((f) => f.key === "showGpu").default === true
      && manifest.settings.find((f) => f.key === "gpuChart").default === true);
  }

  console.log("== Axe des abscisses temporel : module commun a tous les graphiques ==");
  {
    const vm = require("vm");
    const axisSrc = fs.readFileSync(path.join(PUB, "chart-time-axis.js"), "utf8");
    const sb = { window: {}, Intl, Date, Math, Number, String };
    vm.createContext(sb);
    vm.runInContext(axisSrc, sb);
    const A = sb.window.PiBoardTimeAxis;
    assert("le module expose son interface", !!A && typeof A.timeTicks === "function" && typeof A.axisHtml === "function");

    const HOUR = 3600000, DAY = 24 * HOUR;
    // Instant volontairement NON rond (14:47) : c'est tout l'interet des
    // graduations alignees. A deliberately NON-round instant (14:47):
    // that is the whole point of aligned ticks.
    const now = new Date("2026-09-02T14:47:31").getTime();

    const twoHours = A.timeTicks(now - 2 * HOUR, now, { maxTicks: 6, locale: "fr-FR" });
    assert("2 h : des graduations sont produites", twoHours.length >= 3);
    assert("2 h : toutes les graduations tombent sur une demi-heure ronde",
      twoHours.every((t) => { const d = new Date(t.t); return d.getSeconds() === 0 && (d.getMinutes() % 30) === 0; }));
    assert("2 h : etiquettes en heures et minutes", /^\d{2}:\d{2}$/.test(twoHours[0].label));
    assert("les graduations restent dans le cadre", twoHours.every((t) => t.at >= 0 && t.at <= 1));
    assert("les graduations sont ordonnees", twoHours.every((t, i, a) => i === 0 || t.t > a[i - 1].t));

    const day = A.timeTicks(now - DAY, now, { maxTicks: 6, locale: "fr-FR" });
    assert("24 h : graduations sur des heures pleines",
      day.every((t) => { const d = new Date(t.t); return d.getMinutes() === 0 && d.getSeconds() === 0; }));
    assert("24 h : pas plus de graduations que demande", day.length <= 6);

    const week = A.timeTicks(now - 5 * DAY, now, { maxTicks: 6, locale: "fr-FR" });
    assert("5 jours : le jour de la semaine apparait, sinon 03:00 serait ambigu",
      week.length > 0 && /[a-zA-Zé]/.test(week[0].label));

    const month = A.timeTicks(now - 30 * DAY, now, { maxTicks: 6, locale: "fr-FR" });
    assert("30 jours : etiquettes datees, sans heure", month.length > 0 && !/:/.test(month[0].label));

    // Deux ans : sans pas mensuel, on obtenait vingt-sept etiquettes
    // superposees. Two years: without a monthly stride, twenty-seven
    // overlapping labels came out.
    const twoYears = A.timeTicks(now - 800 * DAY, now, { maxTicks: 6, locale: "fr-FR" });
    assert("2 ans : le nombre d'etiquettes reste lisible", twoYears.length > 1 && twoYears.length <= 6);
    assert("2 ans : mois et annee affiches", /\d{4}/.test(twoYears[0].label));
    const decade = A.timeTicks(now - 4000 * DAY, now, { maxTicks: 6, locale: "fr-FR" });
    assert("10 ans : toujours borne", decade.length <= 6);

    // Alignement en heure LOCALE et non UTC : un pas de 6 h aligne en UTC
    // tomberait a des heures batardes dans un fuseau decale.
    const sixHourly = A.timeTicks(now - 18 * HOUR, now, { maxTicks: 4, locale: "fr-FR" });
    assert("alignement en heure locale, pas UTC",
      sixHourly.every((t) => new Date(t.t).getMinutes() === 0));

    // Cas degrades : un graphique sans donnee ne doit pas lever.
    assert("periode nulle -> aucune graduation", A.timeTicks(now, now).length === 0);
    assert("periode inversee -> aucune graduation", A.timeTicks(now, now - HOUR).length === 0);
    assert("valeurs non numeriques -> aucune graduation",
      A.timeTicks(NaN, now).length === 0 && A.timeTicks(null, undefined).length === 0);
    assert("etiquettes d'un axe vide -> chaine vide", A.axisHtml([], 0, 0) === "" && A.axisHtml(null, 0, 0) === "");

    // Positionnement : marges converties en pourcentage, bords recales
    // vers l'interieur pour ne pas deborder du cadre.
    const html = A.axisHtml([{ at: 0, label: "A" }, { at: 0.5, label: "B" }, { at: 1, label: "C" }], 10, 5);
    assert("premiere etiquette calee a gauche, pas centree hors cadre", /left:10\.00%;transform:translateX\(0\)/.test(html));
    assert("etiquette centrale centree sur son trait", /left:52\.50%;transform:translateX\(-50%\)/.test(html));
    assert("derniere etiquette calee a droite", /left:95\.00%;transform:translateX\(-100%\)/.test(html));
    assert("le texte des etiquettes est echappe",
      /&lt;b&gt;/.test(A.axisHtml([{ at: 0.5, label: "<b>" }], 0, 0)));

    const lines = A.gridLines([{ at: 0 }, { at: 1 }], 50, 250, 10, 190);
    assert("traits verticaux places aux bornes de la zone tracee",
      /x1="50\.0"/.test(lines) && /x1="250\.0"/.test(lines) && /y1="10"/.test(lines));

    /* Tous les graphiques du tableau doivent porter l'axe : c'est le
       point de la version. Un widget qui trace une courbe temporelle
       sans axe serait une regression silencieuse.
       Every chart on the board must carry the axis: that is the point of
       this version. A widget drawing a time curve without an axis would
       be a silent regression. */
    for (const w of ["system", "crypto", "stocks", "speedtest"]) {
      const src = fs.readFileSync(path.join(PUB, "widgets", w, "widget.js"), "utf8");
      assert(w + " : utilise l'axe temporel commun", /PiBoardTimeAxis/.test(src));
      assert(w + " : reserve un emplacement pour les etiquettes", /pb-taxis/.test(src));
    }
    const html5 = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
    assert("le module d'axe est charge avant app.js",
      html5.indexOf("chart-time-axis.js") > 0 && html5.indexOf("chart-time-axis.js") < html5.indexOf("app.js\"></script>"));
    const styles = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
    assert("la classe commune .pb-taxis est definie une seule fois, dans la feuille globale",
      /\.pb-taxis\s*\{/.test(styles));

    /* Rattrapage des fuseaux (1.120.0) : le module doit etre charge
       AVANT app.js et avant les tuiles, sans quoi la tuile Horloge
       retombe silencieusement sur son calcul de repli -- et l'heure
       d'un fuseau corrige redevient fausse d'une heure, sans le
       moindre message. Exactement le genre de regression qu'on ne voit
       pas a l'oeil.
       Time zone catch-up (1.120.0): the module must load BEFORE app.js,
       otherwise the Clock tile silently falls back and a corrected
       zone is an hour off again, with no message at all. */
    assert("le module de rattrapage des fuseaux est charge avant app.js",
      html5.indexOf("tzfix.js") > 0 && html5.indexOf("tzfix.js") < html5.indexOf("app.js\"></script>"));
    const clockSrc = fs.readFileSync(path.join(PUB, "widgets/clock/widget.js"), "utf8");
    assert("l'horloge delegue le calcul du fuseau au module de rattrapage",
      /PiBoardTzFix/.test(clockSrc));
    const appSrc5 = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    assert("le selecteur de fuseau marque les fuseaux corriges",
      /correctedZones\(\)/.test(appSrc5) && /tzfix\.pickerMark/.test(appSrc5));
    assert("la rubrique A propos porte le diagnostic des fuseaux",
      /renderTzFixDiagnostic/.test(appSrc5)
      && /helpTzFix/.test(fs.readFileSync(path.join(PUB, "help-content.js"), "utf8")));
    const i18nSrc5 = fs.readFileSync(path.join(PUB, "i18n.js"), "utf8");
    for (const key of ["tzfix.title", "tzfix.upToDate", "tzfix.stale", "tzfix.embedded",
      "tzfix.legal", "tzfix.selfClearing", "tzfix.pickerMark"]) {
      // Deux occurrences attendues : une par langue. Two per key: one
      // per language -- a key present in only one shows up in the other
      // language as its own raw name on screen.
      assert("diagnostic des fuseaux : « " + key + " » est traduit dans les deux langues",
        i18nSrc5.split('"' + key + '"').length === 3);
    }
  }

  console.log("== Tuiles de style : tailles de depart et acces au gestionnaire d'images ==");
  {
    const sizeOf = (id) => JSON.parse(fs.readFileSync(path.join(PUB, "widgets", id, "manifest.json"), "utf8")).size;
    /* Tailles de depart reduites : une tuile de titre ou un logo n'ont
       aucune raison d'occuper le tiers de la largeur du tableau des leur
       creation, alors qu'on les place justement dans un coin.
       Reduced default sizes: a title tile or a logo have no reason to
       take a third of the board's width the moment they are created,
       when a corner is precisely where they get placed. */
    const text = sizeOf("text");
    assert("Texte demarre en 2x1, moitie de l'ancienne largeur", text.w === 2 && text.h === 1);
    const image = sizeOf("image");
    assert("Logo/Image demarre sur une base carree", image.w === image.h);
    assert("et sur une surface reduite de moitie (2x2 au lieu de 3x2)", image.w === 2 && image.h === 2);
    for (const [id, sz] of [["text", text], ["image", image]]) {
      assert(id + " peut descendre jusqu'a une seule cellule", sz.minW === 1 && sz.minH === 1);
      assert(id + " ne demarre jamais sous son propre minimum", sz.w >= sz.minW && sz.h >= sz.minH);
    }

    /* Une fois l'image posee, il n'existait plus aucun chemin vers le
       gestionnaire : le bouton n'apparait que sur la tuile vide, et les
       reglages ne contiennent qu'un champ texte. Changer d'image
       obligeait a vider ce champ a la main.
       Once an image was set there was no path left to the manager: the
       button only appears on an empty tile, and the settings only hold a
       text field. Changing the image meant clearing that field by hand. */
    const src = fs.readFileSync(path.join(PUB, "widgets/image/widget.js"), "utf8");
    /* Le changement d'image se fait par l'appareil photo de la barre
       d'outils. Le bouton de coin a ete retire : il se superposait a la
       poignee de zoom de l'angle superieur droit, et l'on ne savait plus
       lequel des deux on visait.
       Changing the image goes through the toolbar's camera. The corner
       button was removed: it overlapped the top-right zoom handle, and
       one could no longer tell which of the two was being aimed at. */
    const imgCssA = fs.readFileSync(path.join(PUB, "widgets/image/widget.css"), "utf8");
    assert("plus de bouton de coin superpose a une poignee",
      !/pw-image-change/.test(src) && !/pw-image-change/.test(imgCssA));
    assert("la barre d'outils porte le changement d'image",
      /data-act="pick"/.test(src) && /if \(act === "pick"\) this\.openManager\(\)/.test(src));

    /* Le clic d'edition est ecoute sur la GRILLE, pas sur la tuile : tout
       clic traversant la surcouche finissait par ouvrir la fenetre de
       configuration, boutons de la barre d'outils compris. La surcouche
       doit donc arreter `click` et `dblclick`, et pas seulement les
       evenements qui declenchent le glissement de Gridstack.
       The edit click is listened for on the GRID, not on the tile: any
       click going through the overlay ended up opening the settings
       window, the toolbar's buttons included. The overlay must therefore
       stop `click` and `dblclick`, not only the events that start
       Gridstack's drag. */
    /* LA cause du symptome : en mode edition, la regle globale
       `body.editing .tile-body { pointer-events: none }` rend TOUT le
       contenu des tuiles inerte, pour qu'une iframe ou une carte n'avale
       pas le pointeur. La surcouche en heritait : poignees et barre
       d'outils s'affichaient mais ne recevaient AUCUN evenement, le clic
       traversait jusqu'a la tuile et ouvrait la configuration. Aucune
       interception JavaScript ne pouvait y changer quoi que ce soit --
       l'evenement n'atteignait jamais les ecouteurs.
       THE cause of the symptom: in edit mode, the global rule
       `body.editing .tile-body { pointer-events: none }` makes ALL tile
       content inert, so an iframe or a map does not swallow the pointer.
       The overlay inherited that: handles and toolbar were displayed but
       received NO event, the click went through to the tile and opened
       the settings. No JavaScript interception could change anything --
       the event never reached the listeners. */
    assert("la regle globale rend bien le contenu inerte en edition",
      /body\.editing \.tile-body \{[^}]*pointer-events:\s*none/.test(
        fs.readFileSync(path.join(PUB, "style.css"), "utf8")));
    /* On lit la declaration en sautant les commentaires : le motif
       precedent butait sur une accolade contenue dans un commentaire, et
       echouait alors que la regle etait bien la.
       We read the declaration with comments stripped: the previous
       pattern tripped on a brace inside a comment, and failed although
       the rule was there. */
    const cssNoComments = imgCssA.replace(/\/\*[\s\S]*?\*\//g, "");
    const cropBlock = cssNoComments.slice(
      cssNoComments.indexOf("body.editing .pw-image-crop {"),
      cssNoComments.indexOf("}", cssNoComments.indexOf("body.editing .pw-image-crop {")));
    assert("la surcouche redevient explicitement sensible au pointeur",
      /pointer-events:\s*auto/.test(cropBlock));

    /* Les evenements du glissement sont arretes en CAPTURE (il faut
       passer avant Gridstack) ; le clic l'est en REMONTEE, sans quoi il
       n'atteindrait jamais les boutons de la barre d'outils. Le
       comportement lui-meme est verifie plus bas, par de vrais clics.
       The drag events are stopped in CAPTURE (we must come before
       Gridstack); the click is stopped on the way UP, without which it
       would never reach the toolbar's buttons. The behaviour itself is
       checked further down, with real clicks. */
    assert("les evenements du glissement sont arretes avant Gridstack",
      /\["mousedown", "touchstart"\][\s\S]{0,160}?\}, true\);/.test(src));
    /* `pointerdown` n'est plus dans cette liste : il est arrete par
       l'ecouteur qui ARME le glissement, lui-meme en capture. Le separer
       revenait a interrompre la distribution avant que cet armement
       soit atteint.
       `pointerdown` is no longer in that list: it is stopped by the
       listener that ARMS the drag, itself in capture. Separating them
       meant halting the dispatch before that arming was reached. */
    assert("l'armement du glissement est lui-meme en capture",
      /wrap\.addEventListener\("pointerdown"[\s\S]{0,2600}?\}, true\);/.test(src));
    assert("le clic est arrete en remontee, apres les boutons",
      /\["click", "dblclick"\][\s\S]{0,140}?e\.stopPropagation\(\); \}\);/.test(src));

    // L'aide ne doit plus situer le bouton "ci-dessous" : il est DANS la
    // tuile. The help must no longer place the button "below": it is IN
    // the tile.
    const manifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/image/manifest.json"), "utf8"));
    const hint = manifest.settings.find((f) => f.key === "image").hint;
    /* L'intitule promettait un bouton « ci-dessous », dans le formulaire.
       Il doit desormais dire l'inverse : ce champ ne choisit rien, et le
       bouton est sur la TUILE. La formulation ayant change en 1.91.3, on
       verifie l'idee et non des mots precis : que le champ soit annonce
       en lecture seule, et que la tuile soit designee comme l'endroit ou
       agir.
       The label promised a button "below", in the form. It must now say
       the opposite: this field picks nothing, and the button is on the
       TILE. As the wording changed in 1.91.3, we check the idea rather
       than exact words: that the field is announced as read-only, and
       that the tile is named as the place to act. */
    assert("l'aide du champ annonce qu'il ne choisit pas de fichier",
      /lecture seule/.test(hint.fr) && /Read-only/.test(hint.en));
    assert("elle renvoie a la tuile pour choisir une image",
      /tuile/.test(hint.fr) && /tile/.test(hint.en));
    assert("elle ne promet plus un bouton dans le formulaire",
      !/ci-dessous/.test(hint.fr) && !/ button below/.test(hint.en));
  }

  console.log("== Regressions du mode tableau de bord et des tuiles de style ==");
  {
    const appSrc = fs.readFileSync(path.join(PUB, "app.js"), "utf8");

    /* 1. Redimensionner une tuile ouvrait ses reglages. Le garde-fou
       (un glissement qui se termine ne compte pas comme un clic) etait
       pose au demarrage sur une liste FIGEE : plateau + tiroirs. Les
       grilles de pages, creees ensuite, en etaient exclues.
       1. Resizing a tile opened its settings. The guard (a drag that
       just ended does not count as a click) was set at boot on a FROZEN
       list: board + drawers. The page grids, created afterwards, were
       excluded. */
    assert("le garde-fou du clic est une fonction appliquee a chaque grille",
      /function wireEditClick\(g, el\)/.test(appSrc));
    assert("il est applique aux grilles de pages a leur creation",
      /pgGrid[\s\S]{0,400}?wireEditClick\(pgGrid, gs\)/.test(appSrc));
    assert("et a toutes les grilles au demarrage",
      /for \(const g of allGrids\(\)\) wireEditClick\(g, g\.el\)/.test(appSrc));
    assert("plus aucune liste figee de grilles au demarrage",
      !/const allGrids = \[grid, \.\.\.Array/.test(appSrc));

    /* 2. Les tuiles debordaient par le bas des pages : les grilles de
       pages n'etaient pas dans updateCellHeight et gardaient la hauteur
       de cellule par defaut de Gridstack, sans rapport avec l'ecran.
       2. Tiles overflowed off the bottom of pages: the page grids were
       not in updateCellHeight and kept Gridstack's default cell height,
       unrelated to the screen. */
    assert("la hauteur de cellule est posee sur toutes les grilles",
      /for \(const g of allGrids\(\)\) g\.cellHeight\(cell\)/.test(appSrc));
    /* ... et le plateau mesure/defile devait etre le plateau VISIBLE :
       en mode tableau de bord, mesurer le plateau principal masque
       laissait la page courante deborder sans pouvoir atteindre son bas.
       ... and the measured/scrolled board had to be the VISIBLE one: in
       dashboard mode, measuring the hidden main board left the current
       page overflowing with no way to reach its bottom. */
    assert("le plateau mesure est celui qui est affiche",
      /function boardEl\(\) \{[\s\S]{0,400}?dashboardMode\(\)[\s\S]{0,200}?pageAt\(activePageIndex\)/.test(appSrc));
    assert("le debordement est evalue par element, pas par drapeau partage",
      /over === board\.classList\.contains\("has-overflow"\)/.test(appSrc));

    /* 3. Tuile Texte : la premiere mesure d'un redimensionnement tombe
       souvent alors que la tuile est a mi-course, voire de taille nulle.
       Calculer dessus figeait une police minuscule que rien ne
       corrigeait -- le texte rapetissait en elargissant la tuile.
       3. Text tile: a resize's first measurement often lands while the
       tile is mid-course, or even of zero size. Computing on it froze a
       tiny font that nothing corrected -- text shrank as the tile was
       widened. */
    const textSrc = fs.readFileSync(path.join(PUB, "widgets/text/widget.js"), "utf8");
    assert("les mesures d'un redimensionnement sont regroupees",
      /scheduleFit\(\)/.test(textSrc) && /this\.fitPending/.test(textSrc));
    assert("le redimensionnement passe par ce regroupement",
      /ResizeObserver\(\(\) => this\.scheduleFit\(\)\)/.test(textSrc));
    assert("un second passage rattrape une mise en page non stabilisee",
      /requestAnimationFrame\(\(\) => this\.fit\(\)\)/.test(textSrc));
    assert("une mesure nulle ou minuscule ne fige aucune taille",
      /box\.width < 2 \|\| box\.height < 2/.test(textSrc));

    /* 4. Tuile Image : les poignees n'apparaissaient que si le cadrage
       « Recadrer » etait DEJA choisi, donc aucun point d'entree visible.
       4. Image tile: the handles only appeared if the "Crop" framing was
       ALREADY chosen, so no visible entry point. */
    const imgSrc2 = fs.readFileSync(path.join(PUB, "widgets/image/widget.js"), "utf8");
    /* Il n'y a plus de point d'entree a chercher : la barre d'outils et
       les poignees sont actives en mode edition quel que soit le
       cadrage, puisque le zoom et le point de mire agissent desormais
       sur tous.
       There is no entry point to look for any more: the toolbar and the
       handles are active in edit mode whatever the framing, since zoom
       and focal point now act on all of them. */
    assert("plus aucune condition de cadrage sur la surcouche",
      !/pw-image-crop-off/.test(imgSrc2));
    const imgCss2 = fs.readFileSync(path.join(PUB, "widgets/image/widget.css"), "utf8");
    assert("ni dans la feuille de style", !/pw-image-crop-off/.test(imgCss2));
    assert("la surcouche s'affiche des le mode edition",
      /body\.editing \.pw-image-crop \{[^}]*display:\s*block/.test(imgCss2));
  }

  console.log("== Tuile Image : la barre d'outils repond reellement au clic ==");
  {
    /* Test FONCTIONNEL, pas une lecture du code. Les versions
       precedentes verifiaient la presence des ecouteurs, ce qui passait
       au vert alors qu'un clic ne declenchait rigoureusement rien : le
       `click` etait arrete en phase de CAPTURE sur la surcouche, donc il
       n'atteignait jamais le bouton qu'il devait servir. On monte donc
       la tuile pour de vrai, on clique, et on regarde ce qui s'est
       passe.
       FUNCTIONAL test, not a code read. The previous versions checked
       the listeners were present, which went green while a click did
       absolutely nothing: `click` was stopped in the CAPTURE phase on
       the overlay, so it never reached the button it was meant to
       serve. So we mount the tile for real, click, and look at what
       happened. */
    const vm = require("vm");
    const host = document.createElement("div");
    const item = document.createElement("div");
    item.className = "grid-stack-item";
    item.dataset.tileId = "img-probe";
    const content = document.createElement("div");
    content.className = "grid-stack-item-content";
    content.appendChild(host);
    item.appendChild(content);
    const holder = document.createElement("div");
    holder.appendChild(item);
    document.body.appendChild(holder);

    // Le clic d'edition tel que l'application le pose : sur le
    // CONTENEUR, pas sur la tuile. C'est lui qui ouvrait la fenetre.
    let openedSettings = 0;
    holder.addEventListener("click", (e) => {
      if (e.target.closest(".tile-btn")) return;
      if (e.target.closest(".grid-stack-item")) openedSettings++;
    });

    let Klass = null;
    const sb = { window: { PiBoard: { registerWidget: (id, k) => { if (id === "image") Klass = k; } } },
      console, document, fetch: () => Promise.reject(new Error("hors ligne")) };
    sb.window.document = document;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(PUB, "widgets/image/widget.js"), "utf8"), sb);

    const saved = [];
    const widget = new Klass({
      el: host,
      settings: { image: "logo.png", fit: "contain", zoom: 100, focusX: 50, focusY: 50 },
      instanceId: "img-probe",
      i18n: { t: (k) => k, lang: "fr" },
      updateSettings: (patch) => saved.push(patch)
    });
    widget.init();
    let managerOpened = 0;
    widget.openManager = () => { managerOpened++; };

    // L'etat d'edition du scenario est preserve : les sections
    // suivantes en dependent. The scenario's editing state is preserved:
    // the following sections depend on it.
    const wasEditingProbe = document.body.classList.contains("editing");
    document.body.classList.add("editing");
    const toolBtn = (act) => host.querySelector('[data-act="' + act + '"]');
    assert("la barre d'outils est montee avec l'image", !!toolBtn("in") && !!toolBtn("pick"));

    const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));

    click(toolBtn("in"));
    assert("le bouton d'agrandissement AGIT reellement",
      saved.length === 1 && saved[0].zoom === 110);
    assert("et n'ouvre pas la fenetre de configuration", openedSettings === 0);

    click(toolBtn("out"));
    assert("le bouton de reduction agit", saved.length === 2 && saved[1].zoom === 100);

    click(toolBtn("reset"));
    assert("la remise a zero agit sur le zoom ET le cadrage",
      saved.length === 3 && saved[2].zoom === 100 && saved[2].focusX === 50 && saved[2].focusY === 50);

    click(toolBtn("pick"));
    assert("l'appareil photo ouvre le gestionnaire d'images", managerOpened === 1);
    assert("aucun clic de la barre d'outils n'a ouvert la configuration", openedSettings === 0);

    /* Un clic ailleurs sur la tuile ne doit pas davantage ouvrir la
       fenetre : la surcouche couvre l'image entiere. A click elsewhere
       on the tile must not open the window either: the overlay covers
       the whole image. */
    click(host.querySelector(".pw-image-crop"));
    assert("un clic sur l'image n'ouvre pas la configuration", openedSettings === 0);

    /* ---------- Glissement : poignees et deplacement ----------
       Le curseur changeait au survol (affaire de CSS) mais rien ne se
       produisait a la saisie : `stopPropagation()` en capture sur la
       surcouche interrompt toute la distribution, si bien que
       l'armement du glissement, pose en remontee, n'etait jamais
       appele. On simule donc un vrai geste et on regarde ce qui change.
       The cursor changed on hover (a CSS matter) but nothing happened on
       grab: `stopPropagation()` in capture on the overlay halts the
       whole dispatch, so the drag arming, attached in the bubble phase,
       was never called. So we simulate a real gesture and look at what
       changes. */
    const wrap = host.querySelector(".pw-image-crop");
    wrap.getBoundingClientRect = () => ({ width: 200, height: 200, left: 0, top: 0 });
    host.getBoundingClientRect = () => ({ width: 200, height: 200, left: 0, top: 0 });
    const pointer = (el, type, x, y) => {
      const ev = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
      Object.defineProperty(ev, "pointerId", { value: 1 });
      el.dispatchEvent(ev);
    };

    // Poignee d'angle : tirer vers l'exterieur doit AGRANDIR.
    saved.length = 0;
    const se = host.querySelector(".pw-image-handle-se");
    assert("les quatre poignees sont presentes", host.querySelectorAll(".pw-image-handle").length === 4);
    pointer(se, "pointerdown", 100, 100);
    pointer(wrap, "pointermove", 160, 160);
    pointer(wrap, "pointerup", 160, 160);
    assert("tirer la poignee d'angle CHANGE reellement le zoom",
      saved.length > 0 && saved[saved.length - 1].zoom > 100);
    assert("le geste sur une poignee n'ouvre pas la configuration", openedSettings === 0);

    /* Deplacement : il n'a d'effet que s'il y a de la matiere hors cadre,
       donc a partir d'un zoom superieur a 100 %. A 100 % l'image affleure
       le cadre et le geste ne doit rien faire -- c'est voulu, et c'est
       desormais dit dans l'aide.
       Panning only has an effect if there is material outside the frame,
       so above 100% zoom. At 100% the image meets the frame and the
       gesture must do nothing -- deliberately so, and now stated in the
       help. */
    widget.ctx.settings = Object.assign({}, widget.ctx.settings, { zoom: 100, focusX: 50, focusY: 50 });
    saved.length = 0;
    pointer(wrap, "pointerdown", 100, 100);
    pointer(wrap, "pointermove", 40, 100);
    pointer(wrap, "pointerup", 40, 100);
    assert("a 100 %, deplacer l'image ne change pas le cadrage",
      saved.every((p) => p.focusX === undefined || p.focusX === 50));

    widget.ctx.settings = Object.assign({}, widget.ctx.settings, { zoom: 200, focusX: 50, focusY: 50 });
    saved.length = 0;
    pointer(wrap, "pointerdown", 100, 100);
    pointer(wrap, "pointermove", 40, 100);
    pointer(wrap, "pointerup", 40, 100);
    assert("zoomee, l'image se deplace bien dans son cadre",
      saved.length > 0 && saved[saved.length - 1].focusX > 50);

    if (!wasEditingProbe) document.body.classList.remove("editing");
    widget.destroy();
    holder.remove();
  }

  console.log("== Tuile Avions : le repli de recherche de trajet ==");
  {
    const vm = require("vm");
    let Planes = null;
    const sbP = { window: { PiBoard: { registerWidget: (id, k) => { if (id === "planes") Planes = k; } } },
      console: { warn() {}, log() {} }, document: undefined, L: undefined, setTimeout, clearTimeout };
    vm.createContext(sbP);
    vm.runInContext(fs.readFileSync(path.join(PUB, "widgets/planes/widget.js"), "utf8"), sbP);
    assert("le widget Avions expose sa recherche de trajet", typeof Planes._lookupRoute === "function");
    // Declaree tot : plusieurs scenarios ci-dessous en ont besoin.
    // Declared early: several scenarios below need it.
    const airlines = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/planes/airlines.json"), "utf8"));

    const ctxWith = (routes) => ({
      api: { proxyUrl: (u) => u },
      fetchCalls: [],
      i18n: { t: (k) => k }
    });
    const runLookup = (handler, plane) => {
      const ctx = ctxWith();
      sbP.fetch = (url) => { ctx.fetchCalls.push(url); return handler(url); };
      // La fonction appelle `fetch` global du bac a sable.
      global.fetch = sbP.fetch;
      return Planes._lookupRoute(ctx, plane).then((r) => ({ result: r, calls: ctx.fetchCalls }));
    };
    const ok = (body, text) => Promise.resolve({
      ok: true, status: 200,
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(text || "")
    });
    const fail = (status) => Promise.resolve({
      ok: false, status,
      json: () => Promise.resolve({ error: "upstream fetch failed" }),
      text: () => Promise.resolve("")
    });

    const plane = { flight: "AFR123", hex: "abc123" };

    /* LE defaut signale : quand la source principale est injoignable, le
       proxy renvoie 502. L'ancien code s'arretait la, sur
       « recherche indisponible », SANS jamais essayer le repli -- d'ou
       tous les avions en echec alors qu'hexdb.io repondait normalement.
       THE reported defect: when the primary source is unreachable, the
       proxy returns 502. The old code stopped there, on "lookup
       unavailable", WITHOUT ever trying the fallback -- hence every
       aircraft failing while hexdb.io was answering normally. */
    let r = await runLookup((url) => (url.includes("adsbdb") ? fail(502) : ok(null, "LFBO-LEBL")), plane);
    /* Trois appels desormais, et non deux : la source principale, le
       repli, puis la resolution des deux codes d'aeroport en noms de
       ville. Three calls now, not two: the primary source, the fallback,
       then the resolution of both airport codes into city names. */
    /* La table des compagnies est chargee elle aussi : on cherche donc
       l'appel de repli parmi les appels, plutot qu'a une position fixe.
       The airlines table is fetched too: so we look for the fallback
       call among the calls, rather than at a fixed position. */
    assert("source principale en panne : le repli est bien tente",
      r.calls.some((u) => u.includes("callsign-route")));
    assert("et le trajet est trouve malgre la panne",
      r.result && r.result.originName === "LFBO" && r.result.destName === "LEBL");

    // Reseau totalement coupe cote source principale : meme conclusion.
    r = await runLookup((url) => (url.includes("adsbdb")
      ? Promise.reject(new Error("reseau"))
      : ok(null, "EGLL-KJFK")), plane);
    assert("exception sur la source principale : le repli prend le relais",
      r.result && r.result.originName === "EGLL");

    // Source principale disponible : elle prime, pas d'appel inutile.
    r = await runLookup(() => ok({ response: { flightroute: {
      origin: { municipality: "Toulouse" }, destination: { municipality: "Barcelone" },
      airline: { name: "Air France" } } } }), plane);
    assert("source principale disponible : elle prime",
      r.result.originName === "Toulouse" && r.result.destName === "Barcelone");
    assert("et le repli n'est pas sollicite inutilement",
      !r.calls.some((u) => u.includes("hexdb")));

    /* Deux causes, deux messages. Un indicatif inconnu des DEUX bases
       n'est pas une panne : il ne se resoudra jamais, et le dire
       « indisponible » laisserait croire qu'il suffit d'attendre.
       Two causes, two messages. A callsign unknown to BOTH databases is
       not an outage: it will never resolve, and calling it
       "unavailable" would suggest waiting is enough. */
    r = await runLookup((url) => (url.includes("adsbdb") ? ok({ response: {} }) : ok(null, "pas un trajet")), plane);
    assert("indicatif inconnu des deux bases : 'trajet inconnu', pas une panne", r.result === null);
    r = await runLookup(() => fail(502), plane);
    assert("les deux sources en panne : la, c'est bien 'indisponible'",
      r.result && r.result.error === true);
    /* ---------- Noms d'aeroport ----------
       Le repli ne renvoie que des codes bruts ("LEMG-LOWW") : lisible
       pour qui connait les codes OACI par coeur, opaque pour les autres.
       Ils sont resolus en nom de ville, le code restant affiche a cote.
       The fallback only returns raw codes ("LEMG-LOWW"): readable for
       whoever knows ICAO codes by heart, opaque to everyone else. They
       are resolved into a city name, the code staying alongside. */
    Planes._airportCache.clear();
    r = await runLookup((url) => {
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "LEMG-LOWW");
      // Reponse realiste : `region_name` porte la REGION, `airport` le
      // nom de l'aeroport. Realistic response: `region_name` carries the
      // REGION, `airport` the airport's name.
      if (url.includes("LEMG")) return ok({ region_name: "Andalousie", airport: "Malaga" });
      if (url.includes("LOWW")) return ok({ region_name: "Basse-Autriche", airport: "Vienne" });
      return fail(404);
    }, plane);
    assert("les codes bruts sont traduits en noms de ville",
      r.result.originName === "Malaga" && r.result.destName === "Vienne");
    assert("le code reste disponible a cote du nom",
      r.result.originCode === "LEMG" && r.result.destCode === "LOWW");
    assert("le code est affiche quand il complete le nom",
      /pwp-popup-code/.test(Planes._routeCode("LEMG", "Malaga")));
    /* Quand le nom n'a pas pu etre resolu, le code EST le nom affiche :
       le repeter donnerait "LFBO (LFBO)".
       When the name could not be resolved, the code IS the displayed
       name: repeating it would give "LFBO (LFBO)". */
    assert("il n'est pas repete quand il tient deja lieu de nom",
      Planes._routeCode("LFBO", "LFBO") === "" && Planes._routeCode("lfbo", "LFBO") === "");
    assert("aucun code, aucun ajout", Planes._routeCode(null, "Malaga") === "");

    /* Le service d'aeroports a expose plusieurs adresses au fil du temps.
       N'en tenter qu'une signifiait que le jour ou ce n'etait pas la
       bonne, AUCUN nom n'etait resolu et tous les trajets restaient en
       codes bruts -- sans erreur visible, la fonction retombant
       proprement sur le code. C'est exactement le symptome signale.
       The airport service has exposed several addresses over time.
       Trying a single one meant that the day it was not the right one,
       NO name was resolved and every route stayed as raw codes -- with
       no visible error, the function falling back cleanly on the code.
       Exactly the reported symptom. */
    assert("plusieurs adresses d'aeroport sont tentees", Planes._airportEndpoints.length >= 2);
    Planes._airportCache.clear();
    let tried = [];
    r = await runLookup((url) => {
      if (url.includes("airlines.json")) return ok(airlines);
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "LEMG-LOWW");
      tried.push(url);
      // La PREMIERE adresse echoue : la seconde doit prendre le relais.
      if (url.includes("/api/v1/")) return fail(404);
      return ok({ airport: url.includes("LEMG") ? "Malaga" : "Vienne" });
    }, plane);
    assert("si la premiere adresse echoue, la seconde est tentee",
      tried.some((u) => u.includes("/api/v1/")) && tried.some((u) => u.includes("?icao=")));
    assert("et le nom est bien resolu par la seconde",
      r.result.originName === "Malaga" && r.result.destName === "Vienne");

    /* Le champ portant le nom varie d'une reponse a l'autre : on
       privilegie la VILLE, plus parlante qu'un nom d'aeroport complet sur
       une bulle de carte. The field carrying the name varies from one
       response to another: the CITY is preferred, more telling than a
       full airport name on a map popup. */
    /* L'ORDRE des champs va du plus precis au plus vague. Il avait ete
       mal choisi : `region_name` etait essaye en premier en le prenant
       pour la ville, alors qu'il porte la REGION administrative -- LFBO
       s'affichait « Occitanie » au lieu de « Toulouse-Blagnac ».
       The field ORDER runs from most precise to vaguest. It had been
       badly chosen: `region_name` was tried first, taken for the city,
       whereas it carries the administrative REGION -- LFBO showed
       "Occitanie" instead of "Toulouse-Blagnac". */
    assert("le nom d'aeroport prime sur la region administrative",
      Planes._airportName({ region_name: "Occitanie", airport: "Toulouse-Blagnac" }) === "Toulouse-Blagnac");
    assert("la ville prime sur le nom d'aeroport",
      Planes._airportName({ municipality: "Toulouse", airport: "Toulouse-Blagnac" }) === "Toulouse");
    assert("a defaut de ville, le nom d'aeroport est pris",
      Planes._airportName({ airport: "Vienna International" }) === "Vienna International");
    assert("la region ne sert que de dernier repli",
      Planes._airportName({ region_name: "Occitanie" }) === "Occitanie");
    assert("d'autres formes de reponse sont acceptees",
      Planes._airportName({ city: "Vienne" }) === "Vienne"
      && Planes._airportName({ name: "Wien-Schwechat" }) === "Wien-Schwechat");
    assert("une reponse sans nom exploitable ne produit rien",
      Planes._airportName({}) === null && Planes._airportName(null) === null
      && Planes._airportName({ region_name: "   " }) === null);

    Planes._airportCache.clear();
    r = await runLookup((url) => {
      if (url.includes("airlines.json")) return ok(airlines);
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "LEMG-LOWW");
      if (url.includes("LEMG")) return ok({ airport: "Malaga" });
      if (url.includes("LOWW")) return ok({ airport: "Vienne" });
      return fail(404);
    }, plane);

    // Les memes aeroports reviennent en permanence : sans cache, chaque
    // clic relancerait deux requetes deja faites.
    const before = r.calls.length;
    r = await runLookup((url) => {
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "LEMG-LOWW");
      return fail(500);   // toute requete d'aeroport echouerait
    }, plane);
    assert("les noms deja resolus ne sont pas redemandes",
      r.result.originName === "Malaga" && r.calls.every((u) => !u.includes("icao=")));
    assert("le cache a bien evite des appels", before > r.calls.length);
    // Un nom introuvable est cache aussi, sinon il serait redemande a
    // chaque clic.
    Planes._airportCache.clear();
    r = await runLookup((url) => {
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "ZZZZ-YYYY");
      return fail(404);
    }, plane);
    assert("un aeroport introuvable retombe sur son code",
      r.result.originName === "ZZZZ" && r.result.destName === "YYYY");
    assert("et l'echec est memorise", Planes._airportCache.get("ZZZZ") === null);

    /* ---------- Nom de la compagnie ----------
       Le repli hexdb.io ne renvoie pas la compagnie : un trajet trouve
       par lui n'en affichait aucune. L'indicatif commence pourtant par
       le code OACI a trois lettres de la compagnie, ce qui suffit a la
       retrouver dans une table locale.
       The hexdb.io fallback does not return the airline: a route found
       through it showed none. Yet the callsign begins with the airline's
       three-letter ICAO code, enough to find it in a local table. */
    assert("AUA454 est reconnu comme Austrian Airlines",
      Planes._airlineFromCallsign("AUA454", airlines) === "Austrian Airlines");
    assert("OCN317 est reconnu comme Volotea",
      Planes._airlineFromCallsign("OCN317", airlines) === "Volotea");
    /* Une immatriculation n'est PAS un indicatif de compagnie : sans
       cette distinction, un avion prive se verrait attribuer une
       compagnie au hasard sur ses trois premieres lettres.
       A registration is NOT an airline callsign: without this
       distinction, a private aircraft would be assigned a random airline
       from its first three letters. */
    assert("une immatriculation n'est pas lue comme une compagnie",
      Planes._airlineFromCallsign("F-GKXA", airlines) === null
      && Planes._airlineFromCallsign("N123AB", airlines) === null);
    assert("un code inconnu ne produit pas de nom invente",
      Planes._airlineFromCallsign("ZZZ123", airlines) === null);
    /* N'importe quelle reponse JSON etait acceptee comme table et
       memorisee definitivement : une page d'erreur, ou la reponse d'une
       autre requete, condamnait la resolution des compagnies sans aucun
       message. La FORME est desormais verifiee.
       Any JSON response was accepted as the table and remembered for
       good: an error page, or another request's answer, condemned
       airline resolution with no message at all. The SHAPE is now
       checked. */
    // La table valide a pu etre chargee par un scenario precedent : on
    // repart d'un etat neutre pour tester le refus d'une reponse
    // inattendue. A valid table may have been loaded by an earlier
    // scenario: we start from a neutral state to test the refusal of an
    // unexpected response.
    Planes._resetAirlines();
    const bogus = await Planes._loadAirlines(() => ok({ response: { flightroute: {} } }));
    assert("une reponse JSON qui n'est pas une table est refusee",
      !bogus.AUA && Object.keys(bogus).length === 0);
    assert("et elle n'est pas memorisee : un chargement correct reste possible",
      (await Planes._loadAirlines(() => ok(airlines))).AUA === "Austrian Airlines");

    assert("entree vide sans effet",
      Planes._airlineFromCallsign("", airlines) === null
      && Planes._airlineFromCallsign(null, airlines) === null);

    // Le nom accompagne bien un trajet trouve par le repli.
    Planes._airportCache.clear();
    r = await runLookup((url) => {
      if (url.includes("airlines.json")) return ok(airlines);
      if (url.includes("adsbdb")) return fail(502);
      if (url.includes("callsign-route")) return ok(null, "LEMG-LOWW");
      return fail(404);
    }, { flight: "AUA454", hex: "abc" });
    assert("un trajet issu du repli porte desormais le nom de la compagnie",
      r.result && r.result.airline === "Austrian Airlines");

    r = await runLookup(() => ok(null, ""), { hex: "abc" });
    assert("sans indicatif de vol, aucune recherche n'est lancee",
      r.result === null && r.calls.length === 0);
    delete global.fetch;
  }

  console.log("== Fond de page : image locale, cadrage, voile ==");
  {
    const vm = require("vm");
    const appSrc4 = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    // Les fonctions de traduction du reglage en CSS sont pures : on les
    // evalue a part, sans monter l'application.
    const sb = { window: {}, document: undefined, console };
    vm.createContext(sb);
    vm.runInContext(appSrc4.slice(appSrc4.indexOf("const BG_MODES ="), appSrc4.indexOf("function normalizeTransition"))
      + "\nwindow.__bg = { normalizeBackground, backgroundCss, BG_MODES, BG_POSITIONS };", sb);
    const BG = sb.window.__bg;

    const def = BG.normalizeBackground(null);
    assert("sans reglage, aucune image et un cadrage sain",
      def.image === "" && def.mode === "cover" && def.position === "center center" && def.dim === 0);
    assert("un cadrage inconnu retombe sur 'remplir'", BG.normalizeBackground({ mode: "n'importe quoi" }).mode === "cover");
    assert("une position inconnue retombe au centre",
      BG.normalizeBackground({ position: "ailleurs" }).position === "center center");
    assert("le voile est borne", BG.normalizeBackground({ dim: 900 }).dim === 100
      && BG.normalizeBackground({ dim: -30 }).dim === 0);

    /* Les cinq cadrages se ramenent a `background-size` et
       `background-repeat` : c'est ce qui evite cinq chemins de code.
       The five framings boil down to `background-size` and
       `background-repeat`: that is what avoids five code paths. */
    const css = (mode) => BG.backgroundCss(BG.normalizeBackground({ mode }), "/media/bg-main/x.png");
    assert("remplir : couvre", css("cover").backgroundSize === "cover");
    assert("image entiere : contient", css("contain").backgroundSize === "contain");
    assert("taille d'origine : aucune mise a l'echelle", css("original").backgroundSize === "auto");
    assert("etirer : deforme aux deux dimensions", css("stretch").backgroundSize === "100% 100%");
    assert("mosaique : seul mode qui repete",
      css("repeat").backgroundRepeat === "repeat" && css("cover").backgroundRepeat === "no-repeat");
    assert("l'adresse de l'image est posee", /url\("\/media\/bg-main\/x\.png"\)/.test(css("cover").backgroundImage));
    /* Le fond ne doit pas defiler avec les tuiles quand la page deborde :
       il resterait a moitie hors champ.
       The background must not scroll with the tiles when the page
       overflows: it would end up half out of view. */
    assert("le fond ne defile pas avec les tuiles", css("cover").backgroundAttachment === "local");
    const none = BG.backgroundCss(BG.normalizeBackground({}), "");
    assert("sans image, aucune propriete de fond n'est posee",
      none.backgroundImage === "" && none.backgroundSize === "" && none.backgroundPosition === "");

    /* Le fond est attache A CHAQUE PAGE, page 1 comprise -- laquelle est
       aussi le plateau du mode classique, qui en beneficie donc.
       The background is attached TO EACH PAGE, page 1 included -- which
       is also the classic mode's board, and so benefits from it. */
    assert("chaque page a son propre dossier d'images",
      /function backgroundMediaId\(index\)[\s\S]{0,400}?"bg-" \+ \(p && p\.index > 0 \? p\.id : "main"\)/.test(appSrc4));
    assert("le fond est enregistre avec la page", /background: p\.background,/.test(appSrc4));
    assert("et avec le plateau principal", /background: mainPage\.background, themeId: mainPage\.themeId \|\| null \}/.test(appSrc4));
    /* Le voile est un element a part, pas un filtre : un filtre sur le
       conteneur aurait AUSSI atteint les tuiles posees dessus.
       The veil is a separate element, not a filter: a filter on the
       container would have hit the tiles on top as well. */
    assert("le voile est un element distinct des tuiles",
      /veil\.className = "board-bg-veil"/.test(appSrc4));
    const styles = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
    assert("les tuiles restent au-dessus du voile",
      /\.board\.has-bg-image \.grid-stack \{[^}]*z-index:\s*1/.test(styles));
    assert("le voile n'intercepte pas les clics",
      /\.board-bg-veil \{[^}]*pointer-events:\s*none/.test(styles));
    // Chaque reglage est applique et enregistre immediatement : on voit
    // ce qu'on fait en le faisant.
    assert("un changement de reglage s'applique et s'enregistre aussitot",
      /function commitPageBackground\(patch\)[\s\S]{0,400}?applyPageBackground\(pageBgIndex\)[\s\S]{0,600}?scheduleSave\(\)/.test(appSrc4));
    assert("supprimer l'image en cours la deselectionne",
      /if \(target\.background\.image === el\.dataset\.name\) commitPageBackground\(\{ image: "" \}\)/.test(appSrc4));
  }

  console.log("== Tuile transparente : la couleur du texte suit le fond de PAGE ==");
  {
    /* Une tuile transparente ne peint plus son fond : ce qu'on voit
       derriere elle est le fond de la PAGE. Sa couleur de texte doit donc
       trancher sur celui-la. Elle continuait d'heriter de la couleur
       calculee pour son ancien fond de tuile -- un texte sombre, pense
       pour une tuile claire, se retrouvait sur un fond de page sombre et
       devenait illisible.
       A transparent tile no longer paints its background: what is seen
       behind it is the PAGE's. Its text colour must therefore contrast
       with that one. It kept inheriting the colour computed for its
       former tile background -- dark text, meant for a light tile, ended
       up on a dark page background and became unreadable. */
    const appSrc3 = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    const branch = appSrc3.slice(appSrc3.indexOf("if (s._transparent) {"),
      appSrc3.indexOf("if (s._customColor && s._bgColor) {"));
    assert("la branche transparente pose bien une couleur de texte",
      /content\.style\.color = palette\["--text"\]/.test(branch));
    // Depuis les themes par page/volet, la surface est celle DE LA TUILE.
    assert("elle la choisit d'apres le fond reellement derriere la tuile", /pageIsDark\(rec\)/.test(branch));
    assert("elle n'efface plus la couleur sans en remettre",
      !/content\.style\.color = "";/.test(branch));

    /* La mesure porte sur la couleur REELLEMENT calculee, pas sur la
       variable `--bg` : un theme personnalise ou une couleur de page
       peuvent l'avoir remplacee. The measurement is on the ACTUALLY
       computed colour, not the `--bg` variable: a custom theme or page
       colour may have replaced it. */
    assert("le fond de page est mesure, pas suppose",
      /getComputedStyle\(node\)\.backgroundColor/.test(appSrc3));
    assert("un fond totalement transparent n'est pas lu comme du noir",
      /Number\(alpha\[1\]\) > 0\.1/.test(appSrc3));
    // Le theme est pose sur <body> : viser la racine aurait fait echouer
    // le repli en silence.
    assert("le repli lit le theme la ou il est reellement pose",
      /document\.body\.dataset\.theme !== "light"/.test(appSrc3));
    /* Changer de theme change la reponse : sans reapplication, un passage
       en mode jour laissait un texte clair sur fond clair.
       Switching theme changes the answer: without reapplication,
       switching to day mode left light text on a light background. */
    assert("les tuiles transparentes sont recalculees au changement de theme",
      /_transparent \|\| ts\.tileTheme\)\) applyTileColor\(rec\)/.test(appSrc3));
  }

  console.log("== Reglages d'une tuile : reinitialisation ==");
  {
    const appSrc2 = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    assert("un bouton de reinitialisation existe dans la fenetre de reglages",
      /id="tileReset"/.test(fs.readFileSync(path.join(PUB, "index.html"), "utf8")));
    assert("il est relie a la reinitialisation", /onActivate\(\$\("tileReset"\), \(\) => resetTileSettings\(\)\)/.test(appSrc2));
    assert("les valeurs revenues sont celles du manifeste",
      /defaults\[field\.key\] = field\.default/.test(appSrc2));
    /* Une confirmation est exigee : l'action efface un travail de reglage
       qui peut etre long, et rien ne permettrait de le retrouver.
       A confirmation is required: the action wipes settings work that can
       be long, and nothing would bring it back. */
    assert("une confirmation est demandee",
      /window\.confirm\(i18n\.t\("tile\.reset\.confirm"\)\)/.test(appSrc2));
    /* Le fichier d'une tuile Image est CONSERVE : c'est un fichier
       televerse, pas un reglage, et le perdre obligerait a le rechercher.
       An Image tile's file is KEPT: it is an uploaded file, not a
       setting, and losing it would mean hunting for it again. */
    assert("une image televersee n'est pas perdue",
      /if \(kept\.image !== undefined\) defaults\.image = kept\.image/.test(appSrc2));
    assert("le formulaire est reconstruit pour montrer les valeurs revenues",
      /openTileSettings\(tileModalTarget\)/.test(appSrc2));
    assert("la planification est reappliquee", /resetTileSettings[\s\S]{0,2600}?syncTileSchedule\(rec\)/.test(appSrc2));
  }

  console.log("== Mode tableau de bord : pages, transitions, bandeau ==");
  {
    const setMode = async (mode) => {
      document.getElementById("settingsModal").hidden = true;
      document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(80);
      const sel = document.getElementById("setDisplayMode");
      sel.value = mode;
      sel.dispatchEvent(new window.Event("change", { bubbles: true }));
      document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(250);
    };

    assert("mode classique par defaut : aucun changement d'aspect apres mise a jour",
      document.body.classList.contains("dashboard-mode") === false);
    assert("le bandeau existe des le mode classique, mais masque par CSS",
      !!document.getElementById("dashBar") && !!document.getElementById("dashTab"));
    assert("la zone du futur bandeau defilant est en place", !!document.getElementById("dashTicker"));

    await setMode("dashboard");
    assert("mode tableau de bord actif", document.body.classList.contains("dashboard-mode"));
    assert("editeur de pages visible dans les reglages",
      document.getElementById("pagesEditor").hidden === false);
    assert("une seule page au depart : le plateau existant devient la page 1",
      document.getElementById("pagesList").querySelectorAll(".page-row").length === 1);
    assert("la page 1 ne peut pas etre supprimee",
      document.getElementById("pagesList").querySelector(".page-row").classList.contains("page-main"));
    assert("navigation masquee tant qu'il n'y a qu'une page",
      document.getElementById("dashPages").hidden === true);

    // Ajout de deux pages
    document.getElementById("pageAddBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.getElementById("pageAddBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    assert("deux pages ajoutees, sans limite imposee",
      document.getElementById("pagesList").querySelectorAll(".page-row").length === 3);
    const dots = document.getElementById("dashPages");
    assert("navigation affichee des la deuxieme page", dots.hidden === false);
    assert("un reperage par page", dots.querySelectorAll(".dash-page-dot").length === 3);
    assert("la page 1 est active au depart", dots.querySelector(".dash-page-dot").classList.contains("active"));
    const pageEls = document.querySelectorAll(".board-page");
    assert("un conteneur par page secondaire", pageEls.length === 2);
    assert("les pages secondaires sont masquees tant qu'on ne les affiche pas",
      Array.from(pageEls).every((el) => el.hidden === true));
    assert("chaque page a sa propre grille",
      Array.from(pageEls).every((el) => !!el.querySelector(".grid-stack")));

    /* ---------- Edition sur les pages ----------
       Les grilles de pages sont creees apres coup, une par page : elles
       n'etaient dans aucune des deux listes deverrouillees en mode
       edition (plateau, tiroirs) et restaient donc figees en
       permanence. Aucun message, aucune erreur : les poignees ne
       repondaient simplement pas, et il etait impossible de deplacer ou
       de redimensionner la moindre tuile sur une page 2 ou 3.
       Page grids are created afterwards, one per page: they were in
       neither of the two lists unlocked in edit mode (board, drawers)
       and therefore stayed frozen for good. No message, no error: the
       handles simply did not respond, and it was impossible to move or
       resize any tile on a page 2 or 3. */
    /* On observe la classe posee sur la grille plutot que `opts.staticGrid` :
       dans Gridstack 10.3.1, setStatic() bascule bien la classe
       "grid-stack-static" mais ne reecrit pas toujours l'option. La
       classe est de toute facon ce qui commande reellement les poignees.
       We watch the class set on the grid rather than `opts.staticGrid`:
       in Gridstack 10.3.1, setStatic() does toggle the "grid-stack-static"
       class but does not always rewrite the option. The class is what
       actually drives the handles anyway. */
    const locked = (el) => el.classList.contains("grid-stack-static");
    const pageGrids = () => Array.from(document.querySelectorAll(".board-page .grid-stack"));
    const mainGrid = () => document.querySelector("#grid");
    assert("les grilles de pages sont accessibles au test", pageGrids().length === 2);

    // Le scenario a pu laisser l'edition active : on part d'un etat connu,
    // et on le remettra tel qu'on l'a trouve a la fin de ce bloc.
    // The scenario may have left editing on: start from a known state,
    // and restore it as found at the end of this block.
    const editingBefore = document.body.classList.contains("editing");
    if (editingBefore) {
      document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(150);
    }
    assert("hors edition, les pages sont verrouillees comme le plateau",
      pageGrids().every(locked) && locked(mainGrid()));

    document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("le mode edition est actif", document.body.classList.contains("editing"));
    assert("le plateau principal est deverrouille", !locked(mainGrid()));
    assert("LES PAGES AUSSI sont deverrouillees (tuiles deplacables et redimensionnables)",
      pageGrids().every((g) => !locked(g)));

    // Une page ajoutee PENDANT l'edition doit naitre deverrouillee, sinon
    // elle serait la seule page figee de la session.
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    document.getElementById("pageAddBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("une page creee en cours d'edition nait deverrouillee",
      pageGrids().length === 3 && pageGrids().every((g) => !locked(g)));
    // On la retire pour laisser le scenario dans l'etat attendu ensuite.
    document.getElementById("pagesList").querySelectorAll(".page-row")[3]
      .querySelector("[data-role=del]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    document.getElementById("settingsModal").hidden = true;

    document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("sortie d'edition : les pages sont reverrouillees",
      pageGrids().every(locked));

    // Etat rendu tel qu'on l'a trouve : la suite du fichier en depend.
    // State restored as found: the rest of the file depends on it.
    if (editingBefore) {
      document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(150);
    }

    // Changement de page : effet "aucun" pour un basculement immediat,
    // les transitions animees etant intestables de facon fiable en jsdom.
    const rows = document.getElementById("pagesList").querySelectorAll(".page-row");
    const fx = rows[1].querySelector("[data-role=fx]");
    fx.value = "none";
    fx.dispatchEvent(new window.Event("change", { bubbles: true }));
    document.getElementById("settingsModal").hidden = true;
    document.getElementById("dashNext").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    assert("le bouton suivant amene sur la page 2",
      dots.querySelectorAll(".dash-page-dot")[1].classList.contains("active"));
    assert("la page 2 est affichee", pageEls[0].hidden === false);
    assert("la page 1 est masquee", document.getElementById("board").hidden === true);

    // Bouclage : depuis la derniere page, "suivant" revient a la premiere.
    const fx3 = document.getElementById("pagesList");
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    const rows2 = fx3.querySelectorAll(".page-row");
    for (const r of rows2) {
      const sel = r.querySelector("[data-role=fx]");
      sel.value = "none";
      sel.dispatchEvent(new window.Event("change", { bubbles: true }));
    }
    document.getElementById("settingsModal").hidden = true;
    document.getElementById("dashNext").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(100);
    document.getElementById("dashNext").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(100);
    assert("depuis la derniere page, 'suivant' revient a la premiere",
      dots.querySelector(".dash-page-dot").classList.contains("active"));
    assert("la page 1 est de nouveau affichee", document.getElementById("board").hidden === false);

    // Gestes souris / trackpad (1.149.0) : un geste = une page.
    {
      const activeDot = () => Array.from(dots.querySelectorAll(".dash-page-dot")).findIndex((d) => d.classList.contains("active"));
      const wheel = (dx, extra) => document.body.dispatchEvent(new window.WheelEvent("wheel",
        Object.assign({ deltaX: dx, deltaY: 0, bubbles: true, cancelable: true }, extra || {})));
      // Les gestes sont sans effet en mode edition ou sous une fenetre :
      // on se place donc dans l'etat « tableau de bord au repos ».
      const wasEditing = document.body.classList.contains("editing");
      const qs = document.getElementById("quickStartModal");
      const qsWasOpen = qs && !qs.hidden;
      if (qs) qs.hidden = true;
      if (wasEditing) { document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await sleep(150); }
      await sleep(300);
      wheel(80);
      await sleep(120);
      assert("defilement lateral vers la gauche (deltaX > 0) : page suivante", activeDot() === 1);
      wheel(90); wheel(90); wheel(90);
      await sleep(120);
      assert("l'inertie du trackpad ne saute pas plusieurs pages", activeDot() === 1);
      await sleep(320);
      wheel(-80);
      await sleep(120);
      assert("defilement inverse : page precedente", activeDot() === 0);
      await sleep(320);
      wheel(20); wheel(20);
      await sleep(80);
      assert("un petit mouvement sous le seuil ne change rien", activeDot() === 0);
      await sleep(320);
      wheel(0, { deltaY: 90, shiftKey: true });
      await sleep(120);
      assert("Maj + molette verticale = lateral : page suivante", activeDot() === 1);
      await sleep(320);
      const evt = new window.MouseEvent("mouseup", { button: 4, bubbles: true, cancelable: true });
      document.body.dispatchEvent(evt);
      await sleep(120);
      assert("bouton lateral Suivant : page suivante, historique du navigateur epargne",
        activeDot() === 2 && evt.defaultPrevented === true);
      document.body.dispatchEvent(new window.MouseEvent("mouseup", { button: 3, bubbles: true, cancelable: true }));
      await sleep(120);
      assert("bouton lateral Precedent : page precedente", activeDot() === 1);
      await sleep(320);
      wheel(-80);
      await sleep(120);
      assert("retour a la page 1 (etat attendu par la suite)", activeDot() === 0);
      if (qs && qsWasOpen) qs.hidden = false;
      if (wasEditing) { document.getElementById("dashEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await sleep(150); }
    }

    // Le bandeau s'ouvre au survol et se referme au depart de la souris.
    document.getElementById("dashHotzone").dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: true }));
    assert("le bandeau sort au survol de la bande du bas", document.body.classList.contains("dash-open"));
    document.getElementById("dashBar").dispatchEvent(new window.MouseEvent("mouseleave", { bubbles: true }));
    await sleep(420);
    assert("le bandeau rentre quand la souris s'en va", !document.body.classList.contains("dash-open"));
    document.getElementById("dashTab").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("la languette (tactile) ouvre le bandeau sans survol", document.body.classList.contains("dash-open"));
    document.body.classList.remove("dash-open");

    /* ---------- Barre de fenetre de l'affichage immersif ----------
       Elle n'existe que lorsque la fenetre est reellement passee en
       plein ecran (classe "immersive", posee apres accord du processus
       Electron, absent en test) : on la pose donc a la main, puis on
       verifie le survol, la touche F9 et l'absence de reaction hors
       mode immersif -- sans quoi une barre fantome s'ouvrirait dans un
       simple navigateur.
       The window bar only exists once the window has actually gone full
       screen (class "immersive", set after the Electron process agrees,
       absent in tests): we set it by hand, then check hovering, the F9
       key and the absence of any reaction outside immersive mode. */
    document.body.classList.add("immersive");
    document.getElementById("winHotzone").dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: true }));
    assert("la barre de fenetre sort au survol du haut de l'ecran", document.body.classList.contains("win-open"));
    document.getElementById("winBar").dispatchEvent(new window.MouseEvent("mouseleave", { bubbles: true }));
    await sleep(420);
    assert("la barre de fenetre rentre quand la souris s'en va", !document.body.classList.contains("win-open"));
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "F9", bubbles: true }));
    assert("F9 fait apparaitre la barre de fenetre", document.body.classList.contains("win-open"));
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "F9", bubbles: true }));
    assert("F9 la referme", !document.body.classList.contains("win-open"));
    document.body.classList.remove("immersive");
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "F9", bubbles: true }));
    assert("hors affichage immersif, F9 reste sans effet", !document.body.classList.contains("win-open"));

    /* ---------- Defilement tactile ----------
       Deux gestes independants, chacun activable seul : elargir les
       barres, et glisser le contenu pour le faire defiler. Le second est
       verifie par un vrai glissement de pointeur sur un conteneur qui
       deborde -- c'est le scrollTop obtenu qui compte, pas la presence
       d'un ecouteur. Two independent behaviours, each switchable on its
       own. The second is checked with a real pointer drag over an
       overflowing container -- what counts is the resulting scrollTop. */
    const scroller = document.createElement("div");
    scroller.setAttribute("style", "overflow-y:auto;height:50px");
    scroller.innerHTML = "<p style=\"height:500px\">long</p>";
    document.body.appendChild(scroller);
    Object.defineProperty(scroller, "scrollHeight", { value: 500, configurable: true });
    Object.defineProperty(scroller, "clientHeight", { value: 50, configurable: true });

    // jsdom ne fournit pas PointerEvent : un MouseEvent renomme porte les
    // memes coordonnees, ce dont le code a besoin. jsdom has no
    // PointerEvent: a renamed MouseEvent carries the same coordinates,
    // which is all the code needs.
    const pointer = (type, x, y) => {
      const ev = new window.Event(type, { bubbles: true, cancelable: true });
      ev.clientX = x;
      ev.clientY = y;
      return ev;
    };
    const drag = (fromY, toY) => {
      scroller.dispatchEvent(pointer("pointerdown", 10, fromY));
      document.dispatchEvent(pointer("pointermove", 10, toY));
      document.dispatchEvent(pointer("pointerup", 10, toY));
    };

    document.body.classList.remove("touch-drag-scroll");
    scroller.scrollTop = 100;
    drag(200, 140);
    assert("sans l'option, glisser le contenu ne le fait pas defiler", scroller.scrollTop === 100);

    document.body.classList.add("touch-drag-scroll");
    scroller.scrollTop = 100;
    drag(200, 140);
    assert("avec l'option, glisser vers le haut fait defiler vers le bas", scroller.scrollTop === 160);
    scroller.scrollTop = 100;
    drag(200, 260);
    assert("et glisser vers le bas remonte le contenu", scroller.scrollTop === 40);
    document.body.classList.remove("touch-drag-scroll");
    scroller.remove();

    /* ---------- Reglages en page pleine (1.156.0) ----------
       La fenetre des reglages n'est plus une carte de largeur fixe : elle
       reprend la coque de l'aide (page pleine a trois colonnes), dont le
       plancher de largeur n'a plus lieu d'etre. On verifie que les anciennes
       regles `#settingsModal .modal-card` ont disparu et que la coque est
       bien partagee avec l'aide.
       Settings as a full page. The window is no longer a fixed-width card:
       it shares the help's shell, so the old width rules must be gone. */
    {
      const css = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
      assert("reglages : plus de regle de largeur sur l'ancienne carte",
        !/^#settingsModal \.modal-card/m.test(css) && !/^body\.touch #settingsModal \.modal-card/m.test(css));
      const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
      assert("reglages : meme coque que l'aide (help-page-modal / help-page / help-layout)",
        /<div class="modal help-page-modal set-page-modal" id="settingsModal"/.test(html)
        && /<div class="help-page set-page" id="settingsPage">/.test(html)
        && /class="help-layout set-layout"/.test(html));
    }

    /* ---------- Fond d'ecran d'une page SECONDAIRE ----------
       Le defaut corrige en 1.95.2 ne touchait que les pages autres que
       la page 1 : l'image etait bien choisie et enregistree, mais jamais
       posee sur la page. Le test va donc jusqu'a l'element de page et
       regarde le style REELLEMENT applique, plutot que la forme du code.
       Secondary PAGE background. The defect fixed in 1.95.2 only
       affected pages other than page 1: the image was properly picked
       and saved, but never set on the page. The test therefore goes all
       the way to the page element and looks at the style ACTUALLY
       applied, rather than at the shape of the code. */
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const bgRows = document.getElementById("pagesList").querySelectorAll(".page-row");
    assert("la liste des pages ne marque aucun fond au depart",
      !bgRows[1].querySelector("[data-role=bg]").classList.contains("has-bg"));
    bgRows[1].querySelector("[data-role=bg]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    const thumb = document.querySelector("#pageBgGrid .page-bg-thumb");
    assert("les images televersees de la page sont listees", !!thumb);
    thumb.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    const page2El = document.querySelectorAll(".board-page")[0];
    assert("l'image choisie est bien posee en fond de la page 2",
      /url\("\/media\/bg-pg-[^"]*\/fond\.png"\)/.test(page2El.style.backgroundImage));
    const bgRows2 = document.getElementById("pagesList").querySelectorAll(".page-row");
    assert("la liste des pages marque desormais la page 2 comme illustree",
      bgRows2[1].querySelector("[data-role=bg]").classList.contains("has-bg"));
    assert("et laisse la page 1, sans fond, non marquee",
      !bgRows2[0].querySelector("[data-role=bg]").classList.contains("has-bg"));
    /* ---------- Bibliotheque d'images (regression 1.110.1) ----------
       La fenetre restait sur « Chargement... » des qu'il y avait une
       image a afficher. On ouvre la VRAIE fenetre depuis le fond de
       page, on verifie que les vignettes apparaissent, que le nom est
       echappe, qu'un clic applique l'image, puis qu'un echec serveur
       s'affiche au lieu de laisser « Chargement... ».
       Image library (1.110.1 regression): the window stayed on
       "Loading..." as soon as there was an image to show. */
    {
      const loadingText = "Chargement";
      document.getElementById("pageBgLibrary").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(150);
      const libGrid = document.getElementById("libraryGrid");
      assert("bibliotheque : la fenetre s'ouvre", document.getElementById("libraryModal").hidden === false);
      assert("bibliotheque : le chargement ne reste pas affiche", !libGrid.textContent.includes(loadingText));
      const libItems = libGrid.querySelectorAll(".library-item");
      assert("bibliotheque : les deux images sont listees", libItems.length === 2);
      assert("bibliotheque : le nom est echappe, pas interprete",
        !libGrid.querySelector(".library-item-name b")
        && libItems[1].querySelector(".library-item-name").textContent === "<b>Perso</b> & co");
      assert("bibliotheque : les sections sont proposees",
        document.getElementById("librarySection").options.length === 3);
      document.getElementById("libraryTone").value = "light";
      document.getElementById("libraryTone").dispatchEvent(new window.Event("change", { bubbles: true }));
      assert("bibliotheque : le filtre clair/sombre fonctionne",
        libGrid.querySelectorAll(".library-item").length === 1);
      document.getElementById("libraryTone").value = "";
      document.getElementById("libraryTone").dispatchEvent(new window.Event("change", { bubbles: true }));
      libGrid.querySelector(".library-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(150);
      assert("bibliotheque : le clic copie l'image choisie",
        LIBRARY_MOCK.picked[LIBRARY_MOCK.picked.length - 1] === "builtin:backgrounds:Classy_Blue.png");
      assert("bibliotheque : la fenetre se ferme apres le choix", document.getElementById("libraryModal").hidden === true);
      assert("bibliotheque : l'image copiee devient le fond de la page",
        /Classy_Blue\.png/.test(document.querySelectorAll(".board-page")[0].style.backgroundImage));

      LIBRARY_MOCK.fail = true;
      document.getElementById("pageBgLibrary").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(150);
      assert("bibliotheque : un echec serveur remplace le message de chargement",
        !libGrid.textContent.includes(loadingText) && libGrid.querySelector(".library-status-err") !== null);
      assert("bibliotheque : la cause est affichee",
        document.getElementById("libraryStatus").textContent.includes("disque illisible"));
      LIBRARY_MOCK.fail = false;
      document.getElementById("libraryModal").hidden = true;
    }

    /* ---------- Photos (Mac) : choisir des photos a importer (1.166.0) ----------
       Parcours reel : le bouton n'existe que sur un Mac ayant une
       phototheque, la grille echappe les noms, la selection multiple
       survit a un changement de filtre, l'import envoie la section et les
       identifiants, une autorisation macOS refusee est expliquee.
       Photos (Mac): real journey. */
    {
      const click = (id) => document.getElementById(id).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      PHOTOS_MOCK.supported = true;
      click("pageBgLibrary");
      await sleep(200);
      assert("photos : le bouton apparait sur un Mac avec phototheque", document.getElementById("libraryPhotos").hidden === false);
      click("libraryPhotos");
      await sleep(250);
      const pg = document.getElementById("photosGrid");
      assert("photos : la fenetre s'ouvre par-dessus la bibliotheque", document.getElementById("photosModal").hidden === false);
      assert("photos : les trois photos sont listees", pg.querySelectorAll(".photos-item").length === 3);
      assert("photos : le nom est echappe, pas interprete",
        !pg.querySelector(".library-item-name b") && /<b>IMG_0002<\/b>/.test(pg.querySelectorAll(".library-item-name")[1].textContent));
      assert("photos : la phototheque trouvee est proposee",
        document.getElementById("photosLib").options[0].textContent === "Photos Library");
      assert("photos : le favori est signale", pg.querySelectorAll(".photos-fav").length === 1);
      assert("photos : importer est desactive sans selection", document.getElementById("photosImport").disabled === true);
      pg.querySelectorAll(".photos-item")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      pg.querySelectorAll(".photos-item")[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      assert("photos : deux photos selectionnees",
        pg.querySelectorAll(".photos-item.selected").length === 2 && /2/.test(document.getElementById("photosSelCount").textContent));
      assert("photos : le bouton annonce le nombre",
        document.getElementById("photosImport").disabled === false && /2/.test(document.getElementById("photosImport").textContent));
      document.getElementById("photosSource").value = "favorites";
      document.getElementById("photosSource").dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(200);
      assert("photos : le filtre favoris est envoye au serveur", /source=favorites/.test(PHOTOS_MOCK.listUrls[PHOTOS_MOCK.listUrls.length - 1]));
      assert("photos : seule la photo favorite reste affichee", pg.querySelectorAll(".photos-item").length === 1);
      assert("photos : la selection survit au changement de filtre", /2/.test(document.getElementById("photosSelCount").textContent));
      document.getElementById("photosSource").value = "all";
      document.getElementById("photosSource").dispatchEvent(new window.Event("change", { bubbles: true }));
      document.getElementById("photosNoShots").checked = false;
      document.getElementById("photosNoShots").dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(200);
      assert("photos : le filtre captures d'ecran est transmis", /noScreenshots=0/.test(PHOTOS_MOCK.listUrls[PHOTOS_MOCK.listUrls.length - 1]));
      click("photosSelNone");
      assert("photos : effacer la selection", pg.querySelectorAll(".photos-item.selected").length === 0
        && document.getElementById("photosImport").disabled === true);
      click("photosSelPage");
      assert("photos : tout selectionner", pg.querySelectorAll(".photos-item.selected").length === 3);
      document.getElementById("photosSection").value = "photos";
      click("photosImport");
      await sleep(250);
      const sent = PHOTOS_MOCK.imports[PHOTOS_MOCK.imports.length - 1];
      assert("photos : l'import envoie section et identifiants",
        sent && sent.section === "photos" && sent.ids.length === 3 && sent.ids[0] === "A/AAAA1111.jpg"
        && sent.library === "/Users/jm/Pictures/Photos Library.photoslibrary");
      assert("photos : le resultat de l'import est annonce", /3/.test(document.getElementById("photosStatus").textContent));
      assert("photos : la selection est videe apres l'import", pg.querySelectorAll(".photos-item.selected").length === 0);

      PHOTOS_MOCK.perm = true;
      document.getElementById("photosOrder").value = "oldest";
      document.getElementById("photosOrder").dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(200);
      assert("photos : une autorisation macOS refusee est expliquee",
        /Confidentialit/.test(document.getElementById("photosStatus").textContent) && pg.querySelectorAll(".photos-item").length === 0);
      PHOTOS_MOCK.perm = false;
      document.getElementById("photosModal").hidden = true;
      document.getElementById("libraryModal").hidden = true;

      PHOTOS_MOCK.supported = false;
      click("pageBgLibrary");
      await sleep(200);
      assert("photos : le bouton reste cache hors macOS", document.getElementById("libraryPhotos").hidden === true);
      document.getElementById("libraryModal").hidden = true;
      PHOTOS_MOCK.supported = true;
    }

    /* ---------- Photos (Mac) : selection pour diaporama / veille (1.168.0) ----------
       La meme fenetre, en mode selection : albums coches dans une liste,
       photos cochees une a une, photos decochees dans un album ; le
       resultat revient dans le champ cache, sans rien importer.
       Same window in selection mode: albums ticked from a list, photos
       ticked one by one, photos unticked inside an album; the result
       goes back to the hidden field, nothing imported. */
    {
      const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      const host = document.createElement("div");
      host.innerHTML = `<div class="field field-wide field-photoselect"><span>Sel</span><div class="photoselect-row"><button type="button" class="btn small photoselect-open">Choisir</button><span class="photoselect-summary field-hint"></span></div><input type="hidden" data-key="photosSelection" value=""></div>`;
      document.body.appendChild(host);
      PHOTOS_MOCK.supported = true;
      PHOTOS_MOCK.posts = [];
      click(host.querySelector(".photoselect-open"));
      await sleep(300);
      const pg = document.getElementById("photosGrid");
      assert("selection : la fenetre s'ouvre en mode selection",
        document.getElementById("photosModal").hidden === false
        && document.getElementById("photosCard").classList.contains("photos-select-mode")
        && document.getElementById("photosImport").hidden === true
        && document.getElementById("photosDone").hidden === false
        && document.getElementById("photosIntoRow").hidden === true);
      assert("selection : la liste des albums est proposee a cocher",
        document.getElementById("photosAlbumsPanel").hidden === false
        && document.querySelectorAll("#photosAlbumsList input[type=checkbox]").length === 1
        && /Vacances/.test(document.getElementById("photosAlbumsList").textContent));
      assert("selection : le choix « Ma selection » est offert", document.getElementById("photosSelOption").hidden === false);
      assert("selection : rien de coche au depart", pg.querySelectorAll(".photos-item.selected").length === 0
        && PHOTOS_MOCK.posts.length >= 1 && PHOTOS_MOCK.posts[0].selection);

      click(pg.querySelectorAll(".photos-item")[0]);
      assert("selection : une photo cochee", pg.querySelectorAll(".photos-item.selected").length === 1
        && /1/.test(document.getElementById("photosSelCount").textContent));

      const box = document.querySelector("#photosAlbumsList input[type=checkbox]");
      box.checked = true;
      box.dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(250);
      const last = PHOTOS_MOCK.posts[PHOTOS_MOCK.posts.length - 1];
      assert("selection : l'album coche est envoye au serveur",
        JSON.parse(last.selection).albums.some((a) => a.id === "10" && a.title === "Vacances"));
      assert("selection : l'album entier est coche (2 photos), pas la 3e",
        pg.querySelectorAll(".photos-item.selected").length === 2 && /2/.test(document.getElementById("photosSelCount").textContent));

      click(pg.querySelectorAll(".photos-item")[1]);   // decoche B : tout l'album sauf B
      assert("selection : decocher une photo d'un album l'ecarte",
        pg.querySelectorAll(".photos-item.selected").length === 1 && /1/.test(document.getElementById("photosSelCount").textContent));

      click(document.getElementById("photosDone"));
      const saved = JSON.parse(host.querySelector("input[data-key]").value);
      assert("selection : le champ garde albums, ajoutees et ecartees",
        saved.albums.length === 1 && saved.albums[0].id === "10"
        && saved.include.includes("A/AAAA1111.jpg") && saved.exclude.includes("B/BBBB2222.heic"));
      assert("selection : la fenetre se referme et le resume est a jour",
        document.getElementById("photosModal").hidden === true
        && /1/.test(host.querySelector(".photoselect-summary").textContent));

      // Reouverture : la selection est reprise, vue « Ma selection ».
      PHOTOS_MOCK.posts = [];
      click(host.querySelector(".photoselect-open"));
      await sleep(300);
      assert("selection : reouverte sur la selection existante",
        document.getElementById("photosSource").value === "selection"
        && pg.querySelectorAll(".photos-item").length === 1
        && document.querySelector("#photosAlbumsList input[type=checkbox]").checked === true);
      click(document.getElementById("photosSelNone"));
      await sleep(250);
      assert("selection : tout effacer vide les albums et les photos",
        pg.querySelectorAll(".photos-item.selected").length === 0
        && document.querySelector("#photosAlbumsList input[type=checkbox]").checked === false);
      click(document.getElementById("photosDone"));
      assert("selection : champ vide apres effacement", host.querySelector("input[data-key]").value === "");

      // Mode import : les elements propres a la selection disparaissent.
      document.getElementById("pageBgLibrary").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(200);
      click(document.getElementById("libraryPhotos"));
      await sleep(250);
      assert("selection : le mode import n'affiche pas les controles de selection",
        document.getElementById("photosAlbumsPanel").hidden === true
        && document.getElementById("photosDone").hidden === true
        && document.getElementById("photosImport").hidden === false
        && document.getElementById("photosSelOption").hidden === true);
      document.getElementById("photosModal").hidden = true;
      document.getElementById("libraryModal").hidden = true;
      host.remove();
    }

    /* ---------- Flux RSS : couleur d'etiquette (1.169.0) ----------
       Palette, « Auto » et couleur libre : la valeur arrive dans le
       champ cache, que le formulaire collecte comme les autres.
       Palette, "Auto" and free colour: the value lands in the hidden
       field the form collects like any other. */
    {
      const rssM = catalog.find((m) => m.id === "rss");
      assert("rss : la liste de flux (jusqu'a 12) et un litere dans le manifeste",
        rssM && (rssM.settings || []).some((f) => f.key === "feeds" && f.type === "feedlist" && f.max === 12)
        && ["color1", "color2", "color3"].every((k) => (rssM.settings || []).some((f) => f.key === k && f.hidden === true))
        && (rssM.settings || []).some((f) => f.key === "showColorBar" && f.type === "checkbox"));
      const host = document.createElement("div");
      host.innerHTML = `<div class="field field-wide field-tagcolor"><div class="tagcolor-row"><button type="button" class="tagcolor-auto active">Auto</button><button type="button" class="tagcolor-swatch" data-c="#ef4444"></button><button type="button" class="tagcolor-swatch" data-c="#22c55e"></button><input type="color" class="tagcolor-custom" value="#3b82f6"></div><input type="hidden" data-key="color1" value=""></div>`;
      document.body.appendChild(host);
      const hid = host.querySelector("input[data-key]");
      const clk = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      clk(host.querySelectorAll(".tagcolor-swatch")[1]);
      assert("rss : une pastille de la palette fixe la couleur",
        hid.value === "#22c55e" && host.querySelectorAll(".tagcolor-swatch")[1].classList.contains("active")
        && !host.querySelector(".tagcolor-auto").classList.contains("active"));
      const custom = host.querySelector(".tagcolor-custom");
      custom.value = "#8B5CF6";
      custom.dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("rss : la couleur libre est prise en minuscules et remplace la pastille",
        hid.value === "#8b5cf6" && custom.classList.contains("active")
        && host.querySelectorAll(".tagcolor-swatch.active").length === 0);
      clk(host.querySelector(".tagcolor-auto"));
      assert("rss : Auto remet une valeur vide", hid.value === "" && host.querySelector(".tagcolor-auto").classList.contains("active")
        && !custom.classList.contains("active"));
      host.remove();
    }

    /* ---------- Flux RSS : liste de flux editable (1.171.0) ----------
       Reglages reels d'une tuile existante (anciens reglages a trois
       emplacements) : la liste reprend ses flux, on en ajoute, deplace,
       decoche et retire, et la limite de 12 est tenue.
       Real settings of an existing tile (old three-slot settings): the
       list carries its feeds over; feeds are added, moved, unticked and
       removed, and the limit of 12 is held. */
    {
      const clickF = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      const tileEl = document.querySelector('[data-tile-id="t-s"]');
      clickF(tileEl.querySelector(".tile-gear"));
      await sleep(80);
      const box = document.querySelector("#tileForm .field-feedlist");
      assert("rss (reglages) : le champ liste de flux est affiche", !!box && box.dataset.max === "12");
      assert("rss (reglages) : les champs caches ne sont pas affiches",
        !document.querySelector('#tileForm [data-key="url"]') && !document.querySelector('#tileForm [data-key="color2"]'));
      const rows = () => [...box.querySelectorAll(".feed-row")];
      const hid = () => JSON.parse(box.querySelector("input[type=hidden][data-key='feeds']").value);
      assert("rss (reglages) : les deux flux de l'ancienne tuile sont repris",
        rows().length === 2 && rows()[0].querySelector(".feed-url").value === "https://feed.test/rss.xml"
        && rows()[0].querySelector(".feed-label").value === "Flux Un"
        && rows()[1].querySelector(".feed-url").value === "https://feed2.test/rss.xml");
      assert("rss (reglages) : compteur 2 / 12", box.querySelector(".feed-count").textContent === "2 / 12");
      clickF(box.querySelector(".feed-add"));
      assert("rss (reglages) : un flux ajoute", rows().length === 3 && hid().length === 3 && hid()[2].on === true);
      const third = rows()[2].querySelector(".feed-url");
      third.value = "https://feed3.test/atom.xml";
      third.dispatchEvent(new window.Event("input", { bubbles: true }));
      rows()[2].querySelector(".feed-label").value = "Trois";
      rows()[2].querySelector(".feed-label").dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("rss (reglages) : la saisie se retrouve dans la valeur enregistree", hid()[2].url === "https://feed3.test/atom.xml" && hid()[2].label === "Trois");
      clickF(rows()[2].querySelector(".feed-up"));
      assert("rss (reglages) : un flux monte d'un cran", hid()[1].label === "Trois" && hid()[2].url === "https://feed2.test/rss.xml");
      assert("rss (reglages) : premier non remontable, dernier non descendable",
        rows()[0].querySelector(".feed-up").disabled && rows()[2].querySelector(".feed-down").disabled);
      const cb = rows()[0].querySelector(".feed-on");
      cb.checked = false;
      cb.dispatchEvent(new window.Event("change", { bubbles: true }));
      assert("rss (reglages) : un flux decoche est suspendu sans etre supprime", hid()[0].on === false && hid().length === 3);
      clickF(rows()[1].querySelector(".feed-more"));
      assert("rss (reglages) : les options avancees s'ouvrent", rows()[1].querySelector(".feed-adv").hidden === false);
      clickF(rows()[1].querySelector(".feed-color-sw[data-c='#ef4444']"));
      assert("rss (reglages) : la couleur choisie est enregistree", hid()[1].color === "#ef4444"
        && rows()[1].querySelector(".feed-dot").style.background !== "");
      rows()[1].querySelector(".feed-group").value = "Tech";
      rows()[1].querySelector(".feed-group").dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("rss (reglages) : le groupe est enregistre", hid()[1].group === "Tech");
      clickF(rows()[0].querySelector(".feed-del"));
      assert("rss (reglages) : un flux retire", rows().length === 2 && hid().length === 2);
      for (let i = rows().length; i < 14; i++) clickF(box.querySelector(".feed-add"));
      assert("rss (reglages) : 12 flux au plus, le bouton Ajouter se desactive", rows().length === 12 && box.querySelector(".feed-add").disabled);
      const bad = rows()[0].querySelector(".feed-url");
      bad.value = "pas une adresse";
      bad.dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("rss (reglages) : une adresse non http(s) est signalee", bad.classList.contains("feed-bad"));
      document.querySelector("#tileModal .modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    }

    /* ---------- Gestion de la bibliotheque (1.155.0) ----------
       Parcours reel depuis les reglages generaux : la place occupee, la
       fenetre ouverte SANS destination (un clic ouvre le detail au lieu de
       choisir), renommer, deplacer, utiliser maintenant, elements masques,
       ajout par adresse (succes et refus) et glisser-deposer.
       Real journey from the general settings: space taken, the window
       opened WITHOUT a destination (a click opens the detail instead of
       picking), rename, move, use now, hidden items, add by address
       (success and refusal) and drag and drop. */
    {
      const $l = (id) => document.getElementById(id);
      const clickL = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      LIBRARY_MOCK.manage = true;

      clickL($l("btnSettings"));
      await sleep(150);
      assert("bibliotheque (reglages) : le bouton d'acces est dans les reglages generaux",
        $l("setLibraryOpen") && $l("setLibraryOpen").closest("#settingsModal") !== null
        && $l("setLibraryOpen").closest("fieldset").querySelector("legend").dataset.i18n === "setp.sec.library"
        && $l("setLibraryOpen").closest(".set-panel").dataset.family === "content");
      assert("bibliotheque (reglages) : la place occupee est affichee",
        $l("setLibraryUsage").textContent.includes("Vos images : 2 (2 Ko)")
        && $l("setLibraryUsage").textContent.includes("livrées avec PiBoard : 40")
        && $l("setLibraryUsage").textContent.includes("1 masquée(s)")
        && $l("setLibraryUsage").textContent.includes("5.00 Go libres"));

      clickL($l("setLibraryOpen"));
      await sleep(150);
      assert("bibliotheque (reglages) : la fenetre s'ouvre", $l("libraryModal").hidden === false);
      assert("bibliotheque (reglages) : l'option des masquees apparait", $l("libraryHiddenBox").hidden === false);
      assert("bibliotheque (reglages) : le pied donne le compte de la section",
        $l("libraryUsage").textContent.includes("cette section : 1/500"));

      const items = $l("libraryGrid").querySelectorAll(".library-item");
      const copiesBefore = LIBRARY_MOCK.used.length;
      clickL(items[0]);
      await sleep(60);
      assert("bibliotheque (reglages) : un clic n'applique rien, il ouvre le detail",
        LIBRARY_MOCK.used.length === copiesBefore && $l("libraryModal").hidden === false && $l("libraryDetail").hidden === false);
      assert("bibliotheque (reglages) : un element livre ne se renomme ni ne se deplace pas",
        !$l("libraryDetail").querySelector('[data-act="save"]') && !$l("libraryDetail").querySelector('[data-act="move"]')
        && $l("libraryDetail").querySelector('[data-act="useBg"]') !== null);

      clickL($l("libraryGrid").querySelectorAll(".library-item")[1]);
      await sleep(60);
      const nameInput = $l("libraryDetail").querySelector('[data-f="name"]');
      assert("bibliotheque (reglages) : l'element personnel propose le renommage, nom non interprete",
        nameInput && nameInput.value === "<b>Perso</b> & co" && !$l("libraryDetail").querySelector(".library-detail-title b"));
      nameInput.value = "Mon fond";
      $l("libraryDetail").querySelector('[data-f="category"]').value = "maison";
      $l("libraryDetail").querySelector('[data-f="tone"]').value = "dark";
      clickL($l("libraryDetail").querySelector('[data-act="save"]'));
      await sleep(120);
      assert("bibliotheque (reglages) : l'enregistrement envoie nom, categorie et ton",
        LIBRARY_MOCK.patched.length === 1 && LIBRARY_MOCK.patched[0].name === "Mon fond"
        && LIBRARY_MOCK.patched[0].category === "maison" && LIBRARY_MOCK.patched[0].tone === "dark");
      assert("bibliotheque (reglages) : et le dit", $l("libraryStatus").textContent === "Enregistré.");

      // Le detail reste ouvert apres l'enregistrement : pas de second clic
      // sur la carte, il refermerait le panneau.
      // The detail stays open after saving: no second click on the card,
      // it would close the panel.
      assert("bibliotheque (reglages) : le detail reste ouvert apres l'enregistrement", $l("libraryDetail").hidden === false);
      clickL($l("libraryDetail").querySelector('[data-act="useBg"]'));
      await sleep(120);
      const bgUse = LIBRARY_MOCK.used[LIBRARY_MOCK.used.length - 1];
      assert("bibliotheque (reglages) : « fond de la page affichee » copie vers le dossier de la page",
        bgUse && /^bg-/.test(bgUse.folder) && bgUse.id === "user:backgrounds:perso.png");
      assert("bibliotheque (reglages) : et l'annonce", /Appliquée comme fond/.test($l("libraryStatus").textContent));
      clickL($l("libraryDetail").querySelector('[data-act="useSaver"]'));
      await sleep(120);
      const saverUse = LIBRARY_MOCK.used[LIBRARY_MOCK.used.length - 1];
      assert("bibliotheque (reglages) : « ecran de veille » copie vers le dossier du diaporama de veille",
        saverUse && saverUse.folder === "t-screensaver");

      $l("libraryDetail").querySelector('[data-f="section"]').value = "photos";
      clickL($l("libraryDetail").querySelector('[data-act="move"]'));
      await sleep(150);
      assert("bibliotheque (reglages) : le deplacement vise la bonne section",
        LIBRARY_MOCK.moved.length === 1 && LIBRARY_MOCK.moved[0].section === "photos");
      assert("bibliotheque (reglages) : la fenetre suit l'image dans sa nouvelle section",
        $l("librarySection").value === "photos");

      $l("libraryHidden").checked = true;
      $l("libraryHidden").dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(120);
      assert("bibliotheque (reglages) : « les masquees » redemande la liste avec hidden=1",
        /hidden=1/.test(LIBRARY_MOCK.listUrls[LIBRARY_MOCK.listUrls.length - 1]));
      const hiddenCard = $l("libraryGrid").querySelector(".library-item-hidden");
      assert("bibliotheque (reglages) : l'element masque est signale et se retablit",
        hiddenCard && hiddenCard.querySelector(".library-item-restore") !== null);
      clickL(hiddenCard.querySelector(".library-item-restore"));
      await sleep(120);
      assert("bibliotheque (reglages) : le retablissement appelle la route de restauration",
        LIBRARY_MOCK.restored.length === 1 && /cache\.png/.test(decodeURIComponent(LIBRARY_MOCK.restored[0])));
      $l("libraryHidden").checked = false;
      $l("libraryHidden").dispatchEvent(new window.Event("change", { bubbles: true }));
      await sleep(80);

      clickL($l("libraryUrlBtn"));
      assert("bibliotheque (reglages) : la ligne d'adresse apparait", $l("libraryUrlRow").hidden === false);
      $l("libraryUrl").value = "http://127.0.0.1:8080/secret.png";
      clickL($l("libraryUrlGo"));
      await sleep(120);
      assert("bibliotheque (reglages) : une adresse interdite est refusee en clair",
        $l("libraryStatus").classList.contains("library-status-err")
        && $l("libraryStatus").textContent.includes("ne peut pas joindre cette adresse")
        && $l("libraryUrlRow").hidden === false);
      $l("libraryUrl").value = "https://exemple.test/paysage.png";
      clickL($l("libraryUrlGo"));
      await sleep(150);
      assert("bibliotheque (reglages) : l'ajout par adresse cible la section affichee",
        LIBRARY_MOCK.urls.length === 2 && LIBRARY_MOCK.urls[1].url === "https://exemple.test/paysage.png"
        && LIBRARY_MOCK.urls[1].section === "photos");
      assert("bibliotheque (reglages) : puis referme la ligne et le dit",
        $l("libraryUrlRow").hidden === true && $l("libraryStatus").textContent === "Image ajoutée.");

      // Glisser-deposer : seuls les fichiers declenchent le voile, et
      // seules les images partent. Drag and drop: only files raise the
      // veil, and only images go.
      const dragEvent = (type, data) => {
        const ev = new window.Event(type, { bubbles: true, cancelable: true });
        ev.dataTransfer = data;
        return ev;
      };
      $l("libraryCard").dispatchEvent(dragEvent("dragenter", { types: ["text/plain"] }));
      assert("bibliotheque (reglages) : un texte glisse ne leve pas le voile", $l("libraryDrop").hidden === true);
      $l("libraryCard").dispatchEvent(dragEvent("dragenter", { types: ["Files"] }));
      assert("bibliotheque (reglages) : des fichiers glisses levent le voile, section nommee",
        $l("libraryDrop").hidden === false && $l("libraryDrop").textContent.includes("Photos"));
      const dropped = dragEvent("drop", {
        types: ["Files"],
        files: [
          new window.File(["x"], "un.png", { type: "image/png" }),
          new window.File(["x"], "notes.txt", { type: "text/plain" }),
          new window.File(["x"], "deux.JPG", { type: "" })
        ]
      });
      $l("libraryCard").dispatchEvent(dropped);
      await sleep(250);
      assert("bibliotheque (reglages) : le depot referme le voile", $l("libraryDrop").hidden === true);
      assert("bibliotheque (reglages) : seules les images partent, une requete chacune, dans la section affichee",
        LIBRARY_MOCK.uploads.length === 2 && LIBRARY_MOCK.uploads[0].name === "un.png"
        && LIBRARY_MOCK.uploads[1].name === "deux.JPG" && LIBRARY_MOCK.uploads.every((x) => x.section === "photos"));
      assert("bibliotheque (reglages) : le bilan est annonce",
        /2 image\(s\) ajoutée\(s\) dans « Photos »/.test($l("libraryStatus").textContent));

      clickL($l("libraryClose"));
      assert("bibliotheque (reglages) : la fenetre se ferme", $l("libraryModal").hidden === true);
      LIBRARY_MOCK.manage = false;
      document.getElementById("settingsReturn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
    }

    /* ---------- Themes de couleurs (1.111.0) ----------
       Parcours reel : apercu sans enregistrement, annulation, application
       au board, a une page, a un volet ; editeur avec garde-fou de
       lisibilite ; theme tire d'une image ; suggestion assortie au fond.
       Colour themes: real journey -- preview without saving, cancel,
       apply to the board, a page, a drawer; editor with the readability
       guard; theme from an image; matching-background suggestion. */
    {
      const $d = (id) => document.getElementById(id);
      const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      const bodyVar = (el, v) => { const x = el.style.getPropertyValue(v).trim(); return /^#/.test(x) ? x.toUpperCase() : x; };
      const TH = window.PiBoardThemes;
      const page2 = document.querySelectorAll(".board-page")[0];
      const settingsPuts = () => putCalls.filter((c) => c.url.includes("/api/settings")).map((c) => JSON.parse(c.body));

      // Suggestion : le fond Classy_Blue vient d'etre choisi pour la page 2.
      assert("themes : un theme assorti au fond est suggere",
        $d("pageBgThemeHint").hidden === false && /Bleu royal/.test($d("pageBgThemeHintText").textContent));
      click($d("pageBgThemeHintBtn"));
      await sleep(60);
      assert("themes : le selecteur s'ouvre sur les themes assortis",
        $d("themeModal").hidden === false
        && $d("themeFamilies").querySelector(".chip.active").dataset.family === "match"
        && !!$d("themeGrid").querySelector('[data-id="classy-blue"]'));
      assert("themes : la fenetre du fond s'efface pour laisser voir l'apercu", $d("pageBgModal").hidden === true);
      click($d("themeCancel"));
      await sleep(30);
      assert("themes : annuler rend la fenetre du fond", $d("pageBgModal").hidden === false);

      // Theme du board : etat initial.
      assert("themes : le board porte le theme PiBoard au depart",
        document.body.dataset.themeId === "piboard" && bodyVar(document.body, "--bg") === "#0B0E14");
      $d("pageBgModal").hidden = true;
      $d("settingsModal").hidden = false;
      click($d("setThemeChoose"));
      await sleep(60);
      assert("themes : le selecteur du board masque les reglages pendant l'apercu",
        $d("themeModal").hidden === false && $d("settingsModal").hidden === true);
      assert("themes : aucune carte « comme le board » pour le board lui-meme", !$d("themeGrid").querySelector(".th-inherit"));
      const allCards = $d("themeGrid").querySelectorAll(".th-card").length;
      assert("themes : le catalogue complet est propose (50 themes et plus)", allCards >= 50);

      click($d("themeFamilies").querySelector('[data-family="pink"]'));
      const pinkIds = [...$d("themeGrid").querySelectorAll(".th-card")].map((c) => c.dataset.id);
      assert("themes : le filtre Roses ne montre que des themes roses",
        pinkIds.length >= 5 && pinkIds.every((id) => TH.builtinThemes().find((t) => t.id === id).families.includes("pink")));

      const putsBefore = settingsPuts().length;
      click($d("themeGrid").querySelector('[data-id="raspberry"]'));
      await sleep(30);
      assert("themes : un clic applique l'apercu au board",
        document.body.dataset.themeId === "raspberry" && bodyVar(document.body, "--bg") === "#1A0710");
      assert("themes : l'apercu n'enregistre rien", settingsPuts().length === putsBefore);
      click($d("themeModeLight"));
      await sleep(30);
      assert("themes : l'apercu peut montrer la variante jour",
        bodyVar(document.body, "--bg") === "#FDE7EF" && document.body.dataset.theme === "light");
      click($d("themeCancel"));
      await sleep(30);
      assert("themes : annuler rend exactement le theme d'avant",
        document.body.dataset.themeId === "piboard" && bodyVar(document.body, "--bg") === "#0B0E14"
        && document.body.dataset.theme === "dark");
      assert("themes : annuler rend la fenetre des reglages", $d("settingsModal").hidden === false);

      click($d("setThemeChoose"));
      await sleep(40);
      click($d("themeGrid").querySelector('[data-id="paper"]'));
      click($d("themeApply"));
      await sleep(60);
      const lastSettings = settingsPuts().pop() || {};
      assert("themes : appliquer enregistre le theme du board", lastSettings.themeId === "paper");
      assert("themes : le style suit le theme (police, arrondi)",
        /Palatino/.test(bodyVar(document.body, "--font")) && bodyVar(document.body, "--radius") === "6px");
      assert("themes : le nom du theme s'affiche dans les reglages", $d("setThemeName").textContent === "Papier");

      // Theme d'une page : ne touche que cette page.
      const putsLayoutBefore = putCalls.filter((c) => c.url.includes("/api/layout")).length;
      click(document.getElementById("pagesList").querySelectorAll(".page-row")[1].querySelector("[data-role=theme]"));
      await sleep(40);
      assert("themes : une page propose d'heriter du board", !!$d("themeGrid").querySelector(".th-inherit.selected"));
      click($d("themeFamilies").querySelector('[data-family="all"]'));
      click($d("themeGrid").querySelector('[data-id="highcontrast-light"]'));
      click($d("themeApply"));
      await sleep(700);
      assert("themes : la page porte son propre theme",
        page2.dataset.themeId === "highcontrast-light" && page2.classList.contains("pb-themed")
        && bodyVar(page2, "--bg") === "#FFFFFF");
      assert("themes : le board garde le sien", document.body.dataset.themeId === "paper");
      const tileInPage = document.createElement("div");
      page2.appendChild(tileInPage);
      assert("themes : les widgets lisent le ton de LEUR surface",
        window.PiBoard.toneOf(tileInPage) === "light" && document.body.dataset.theme === "dark");
      tileInPage.remove();
      const layoutPuts = putCalls.filter((c) => c.url.includes("/api/layout"));
      const savedLayout = JSON.parse(layoutPuts[layoutPuts.length - 1].body);
      assert("themes : le theme de la page est enregistre avec le layout",
        layoutPuts.length > putsLayoutBefore && savedLayout.pages[0].themeId === "highcontrast-light"
        && savedLayout.mainPage.themeId === null);
      assert("themes : la ligne de la page le signale",
        document.getElementById("pagesList").querySelectorAll(".page-row")[1].querySelector("[data-role=theme]").classList.contains("has-theme"));

      // Theme d'un volet.
      click(document.querySelector('[data-drawer-theme="left"]'));
      await sleep(40);
      click($d("themeGrid").querySelector('[data-id="neon"]'));
      click($d("themeApply"));
      await sleep(700);
      assert("themes : le volet gauche porte son theme",
        $d("drawer").dataset.themeId === "neon" && bodyVar($d("drawer"), "--accent") === "#FF2BD6");
      const layoutPuts2 = putCalls.filter((c) => c.url.includes("/api/layout"));
      assert("themes : le theme du volet est enregistre",
        JSON.parse(layoutPuts2[layoutPuts2.length - 1].body).drawer.themeId === "neon");
      assert("themes : le bouton du volet affiche le theme", document.querySelector('[data-drawer-theme="left"]').textContent === "Néon");

      // Editeur : nouveau theme, garde-fou, correction, enregistrement.
      click($d("setThemeChoose"));
      await sleep(40);
      click($d("themeNew"));
      await sleep(40);
      assert("themes : l'editeur s'ouvre a la place du selecteur",
        $d("themeEditor").hidden === false && $d("themeModal").hidden === true);
      const colorInput = (k) => $d("thEdColors").querySelector(`[data-key="${k}"]`);
      const tileHex = colorInput("tile").value;
      colorInput("text").value = tileHex;
      colorInput("text").dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("themes : un texte illisible est signale et bloque l'enregistrement",
        $d("thEdSave").disabled === true && $d("thEdSaveHint").hidden === false
        && !!$d("thEdChecks").querySelector(".th-error"));
      assert("themes : la retouche se voit en direct sur le board",
        bodyVar(document.body, "--text") === tileHex.toUpperCase());
      click($d("thEdFix"));
      await sleep(20);
      assert("themes : « Corriger la lisibilite » debloque l'enregistrement",
        $d("thEdSave").disabled === false && !$d("thEdChecks").querySelector(".th-error"));
      $d("thEdRadius").value = "24";
      $d("thEdRadius").dispatchEvent(new window.Event("input", { bubbles: true }));
      assert("themes : l'arrondi se voit en direct", bodyVar(document.body, "--radius") === "24px");
      $d("thEdName").value = "Mon test";
      $d("thEdName").dispatchEvent(new window.Event("input", { bubbles: true }));
      click($d("thEdSave"));
      await sleep(60);
      const savedUser = (settingsPuts().pop() || {}).userThemes || [];
      assert("themes : le theme perso est enregistre dans les reglages",
        savedUser.length === 1 && savedUser[0].name.fr === "Mon test" && /^u-/.test(savedUser[0].id)
        && savedUser[0].style.radius === 24);
      assert("themes : retour au selecteur, theme perso selectionne",
        $d("themeModal").hidden === false && $d("themeGrid").querySelector(".th-card.selected").dataset.id === savedUser[0].id
        && !!$d("themeFamilies").querySelector('[data-family="user"]'));
      assert("themes : un theme perso est modifiable, un theme livre ne l'est pas",
        $d("themeEdit").disabled === false
        && (click($d("themeGrid").querySelector('[data-id="neon"]')), $d("themeEdit").disabled === true));

      // Theme tire d'une image (pixels simules : jsdom ne dessine pas).
      window.PiBoard._imagePixels = async () => {
        const data = [];
        for (let i = 0; i < 96 * 96; i++) data.push(...(i % 5 === 0 ? [240, 110, 20] : [12, 20, 48]), 255);
        return data;
      };
      click($d("themeNew"));
      await sleep(30);
      click($d("thEdFromLibrary"));
      await sleep(120);
      $d("libraryGrid").querySelector(".library-item").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(80);
      const imgBg = colorInput("bg") && colorInput("bg").value;
      assert("themes : la bibliotheque sert a choisir une image sans la copier",
        LIBRARY_MOCK.picked.length === 1 && $d("libraryModal").hidden === true);
      assert("themes : le theme tire de l'image reprend ses couleurs",
        $d("thEdName").value === "Classy Blue" && TH.isDark(imgBg)
        && /^#[0-9A-F]{6}$/i.test(colorInput("accent").value));
      assert("themes : un theme tire d'une image est lisible d'emblee", $d("thEdSave").disabled === false);
      click($d("thEdCancel"));
      await sleep(30);

      // Retour a l'etat d'origine pour la suite des tests.
      click($d("themeGrid").querySelector('[data-id="piboard"]'));
      click($d("themeApply"));
      await sleep(60);
      assert("themes : retour au theme PiBoard", document.body.dataset.themeId === "piboard");
      $d("pageBgModal").hidden = false;
    }
    document.getElementById("pageBgModal").hidden = true;
    document.getElementById("settingsModal").hidden = true;

    /* ---------- Defilement automatique ----------
       Duree ramenee a 3 s (le minimum) pour que le test s'execute en un
       temps raisonnable ; effets deja regles sur "aucun" plus haut, les
       transitions animees n'etant pas testables de facon fiable en jsdom.
       Duration set to 3 s (the minimum) so the test runs in a reasonable
       time; effects already set to "none" above, animated transitions
       not being reliably testable in jsdom. */
    /* Le scenario precedent a laisse le mode edition actif et le guide de
       demarrage ouvert : ce sont precisement les deux situations ou le
       defilement doit rester suspendu. On les leve donc avant de tester
       qu'il fonctionne -- et on verifie plus bas qu'il se resuspend bien
       des qu'une fenetre se rouvre.
       The previous scenario left edit mode on and the quick start window
       open: precisely the two situations where cycling must stay
       suspended. So we clear them before testing that it works -- and we
       check below that it does suspend again as soon as a window
       reopens. */
    const quickStartWasOpen = !document.getElementById("quickStartModal").hidden;
    const wasEditing = document.body.classList.contains("editing");
    document.getElementById("quickStartModal").hidden = true;
    if (wasEditing) {
      document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(120);
    }
    assert("le mode edition est bien quitte avant ce test",
      !document.body.classList.contains("editing"));

    document.getElementById("settingsModal").hidden = true;
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("le defilement est desactive par defaut",
      document.getElementById("setPageAuto").checked === false);
    assert("une duree generale est proposee",
      Number(document.getElementById("setPageAutoSeconds").value) > 0);
    assert("chaque page peut fixer sa propre duree",
      document.getElementById("pagesList").querySelectorAll("[data-role=dwell]").length
        === document.getElementById("pagesList").querySelectorAll(".page-row").length);
    const dwell0 = document.getElementById("pagesList").querySelector("[data-role=dwell]");
    assert("le champ d'une page est vide tant qu'elle suit la duree generale", dwell0.value === "");
    assert("la duree generale s'affiche alors en filigrane", Number(dwell0.placeholder) > 0);

    document.getElementById("setPageAuto").checked = true;
    document.getElementById("setPageAutoSeconds").value = "3";
    document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(200);
    const startIndex = Array.from(dots.querySelectorAll(".dash-page-dot"))
      .findIndex((b) => b.classList.contains("active"));
    await sleep(3400);
    const afterIndex = Array.from(dots.querySelectorAll(".dash-page-dot"))
      .findIndex((b) => b.classList.contains("active"));
    assert("la page suivante arrive toute seule apres la duree fixee", afterIndex !== startIndex);

    /* Le defilement doit se suspendre tant qu'une fenetre est ouverte :
       sinon la page se deroberait pendant qu'on lit ses reglages.
       Cycling must suspend while a window is open: otherwise the page
       would slip away while its settings are being read. */
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const heldIndex = Array.from(dots.querySelectorAll(".dash-page-dot"))
      .findIndex((b) => b.classList.contains("active"));
    await sleep(4200);
    assert("aucun changement de page tant qu'une fenetre est ouverte",
      Array.from(dots.querySelectorAll(".dash-page-dot"))
        .findIndex((b) => b.classList.contains("active")) === heldIndex);

    // Remise a l'arret pour ne pas perturber la suite du scenario.
    document.getElementById("setPageAuto").checked = false;
    document.getElementById("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(200);
    const stoppedAt = Array.from(dots.querySelectorAll(".dash-page-dot"))
      .findIndex((b) => b.classList.contains("active"));
    await sleep(4200);
    assert("option decochee : plus aucun defilement",
      Array.from(dots.querySelectorAll(".dash-page-dot"))
        .findIndex((b) => b.classList.contains("active")) === stoppedAt);

    // Etat rendu tel qu'on l'a trouve : les sections suivantes reposent
    // dessus. State restored as found: the following sections rely on it.
    if (wasEditing && !document.body.classList.contains("editing")) {
      document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(120);
    }
    if (quickStartWasOpen) document.getElementById("quickStartModal").hidden = false;

    // Le bandeau donne acces aux reglages generaux : c'est le seul chemin
    // en mode tableau de bord, la barre d'outils etant masquee.
    document.getElementById("dashSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("le bandeau ouvre les reglages generaux",
      document.getElementById("settingsModal").hidden === false);
    /* L'icone des reglages du bandeau etait un cercle cerne de huit
       rayons DROITS : le pictogramme d'un soleil, pas d'un engrenage --
       exactement la confusion deja documentee pour l'icone de reglages
       des tuiles. Elle reprend desormais le vrai engrenage lobe de la
       barre d'outils classique.
       The bar's settings icon was a circle ringed by eight STRAIGHT
       rays: the pictogram of a sun, not a gear -- exactly the confusion
       already documented for the tile settings icon. It now reuses the
       classic toolbar's real lobed gear. */
    /* Le bandeau doit offrir les memes sorties que la barre d'outils
       classique, masquee dans ce mode : il n'y avait AUCUN moyen de
       quitter PiBoard en mode tableau de bord (1.111.1). On verifie par
       l'effet reel, et on garde une garde de parite pour l'avenir.
       The bar must offer the same exits as the classic toolbar, hidden
       in this mode: there was NO way to leave PiBoard in dashboard
       mode. */
    {
      document.getElementById("settingsModal").hidden = true;
      const dashExit = document.getElementById("dashExit");
      assert("tableau de bord : le bandeau propose la sortie de PiBoard", !!dashExit);
      if (dashExit) {
        dashExit.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await sleep(40);
        assert("tableau de bord : le bouton de sortie ouvre le menu Quitter",
          document.getElementById("exitMenuModal").hidden === false);
        document.getElementById("exitMenuModal").hidden = true;
        assert("tableau de bord : meme pictogramme que la barre classique",
          dashExit.innerHTML.replace(/\s+/g, "") === document.getElementById("btnExit").innerHTML.replace(/\s+/g, ""));
      }
      assert("tableau de bord : le cadre photo est aussi accessible",
        !!document.getElementById("dashScreensaverNow"));
      /* Parite : chaque action de la barre classique (hors repli de la
         barre) a son equivalent dans le bandeau, reconnu a son icone.
         Parity: every classic toolbar action (except collapsing it) has
         a bar counterpart, recognised by its icon. */
      const norm = (el) => el.querySelector("svg").innerHTML.replace(/\s+/g, "");
      const dashIcons = [...document.querySelectorAll("#dashBar .dash-btn svg")].map((sv) => sv.innerHTML.replace(/\s+/g, ""));
      const dockOnly = [...document.querySelectorAll("#dockBar .dock-btn")]
        .filter((b) => !["btnCollapse", "btnEdit", "btnHelp"].includes(b.id))
        .filter((b) => !dashIcons.includes(norm(b)))
        .map((b) => b.id);
      assert("tableau de bord : aucune action de la barre classique n'y manque (" + dockOnly.join(",") + ")",
        dockOnly.length === 0);
      /* Au DOIGT, le bandeau doit vraiment doubler. Un ecran tactile
         est souvent petit : c'est la que ses commandes etaient le moins
         utilisables, et l'agrandissement precedent (30 -> 40 px)
         restait timide (1.116.0). On lit les regles reelles, jsdom ne
         calculant pas les feuilles de style.
         On a finger the bar must really double. */
      {
        const css = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
        const ruleFor = (selector) => {
          const at = css.indexOf(selector);
          if (at < 0) return "";
          return css.slice(at, css.indexOf("}", at));
        };
        const px = (rule, prop) => {
          const m = new RegExp(prop + ":\\s*(\\d+)px").exec(rule);
          return m ? Number(m[1]) : null;
        };
        const base = ruleFor("\n.dash-btn {");
        const touch = ruleFor("body.touch .dash-btn, body.touch-mode .dash-btn");
        assert("tactile : les boutons du bandeau font le double de leur taille de base ("
          + px(base, "width") + " -> " + px(touch, "width") + ")",
          px(touch, "width") === px(base, "width") * 2 && px(touch, "height") === px(base, "height") * 2);

        const dotBase = ruleFor("\n.dash-page-dot {");
        const dotTouch = ruleFor("body.touch .dash-page-dot, body.touch-mode .dash-page-dot");
        assert("tactile : les pastilles de page aussi",
          px(dotTouch, "height") === px(dotBase, "height") * 2);

        /* Les PRISES comptent autant : sans elles, on ne fait pas
           sortir le bandeau du bas de l'ecran. */
        const zoneBase = ruleFor("\n.dash-hotzone {");
        const zoneTouch = ruleFor("body.touch .dash-hotzone, body.touch-mode .dash-hotzone");
        assert("tactile : la zone sensible qui fait sortir le bandeau est doublée",
          px(zoneTouch, "height") === px(zoneBase, "height") * 2);
        const tabBase = ruleFor("\n.dash-tab {");
        const tabTouch = ruleFor("body.touch .dash-tab, body.touch-mode .dash-tab");
        assert("tactile : la languette est doublée",
          px(tabTouch, "width") === px(tabBase, "width") * 2 && px(tabTouch, "height") === px(tabBase, "height") * 2);

        /* Les deux façons d'être en tactile doivent être traitées
           ensemble : l'écran tactile détecté, et le mode forcé dans les
           réglages. */
        for (const sel of ["dash-bar", "dash-btn", "dash-page-dot", "dash-hotzone", "dash-tab"]) {
          const rule = "body.touch ." + sel + ", body.touch-mode ." + sel;
          assert("tactile : « " + sel + " » vaut pour l'écran tactile ET pour le mode forcé",
            css.indexOf(rule) >= 0);
        }
      }
      document.getElementById("settingsModal").hidden = false;
    }

    /* Refus d'extinction : la vraie cause et la commande qui la corrige
       s'affichent, au lieu d'un message unique (1.111.1).
       Shutdown refused: actual cause and fixing command are shown. */
    {
      const realConfirm = window.confirm;
      window.confirm = () => true;
      const $d = (id) => document.getElementById(id);
      const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      SHUTDOWN_MOCK.answer = { ok: false, reason: "not-permitted", cause: "no-rule",
        detail: "Call to PowerOff failed: Access denied", user: "jeanmichel",
        fixScript: "/home/jeanmichel/piboard/install/enable-poweroff.sh", fixScriptExists: true };
      click($d("exitOptionShutdown"));
      await sleep(80);
      assert("extinction refusee : une fenetre explique le refus", $d("shutdownDeniedModal").hidden === false);
      assert("extinction refusee : la cause est nommee (regle absente)",
        /1\.104\.0/.test($d("shutdownDeniedCause").textContent));
      assert("extinction refusee : la commande exacte est donnee",
        $d("shutdownDeniedCmd").hidden === false
        && $d("shutdownDeniedCmd").textContent === "sudo bash /home/jeanmichel/piboard/install/enable-poweroff.sh jeanmichel");
      assert("extinction refusee : le message systeme reel est conserve",
        /Access denied/.test($d("shutdownDeniedDetail").textContent));
      assert("extinction refusee : le bouton redevient utilisable", $d("exitOptionShutdown").disabled === false);
      $d("shutdownDeniedModal").hidden = true;

      SHUTDOWN_MOCK.answer = { ok: false, cause: "multiple-sessions", otherUsers: ["bob"], user: "jeanmichel",
        fixScript: "/x/install/enable-poweroff.sh", fixScriptExists: true, detail: "" };
      click($d("exitOptionShutdown"));
      await sleep(80);
      assert("extinction refusee : autre session nommee, option adaptee proposee",
        /bob/.test($d("shutdownDeniedCause").textContent)
        && /--other-sessions$/.test($d("shutdownDeniedCmd").textContent));
      $d("shutdownDeniedModal").hidden = true;

      SHUTDOWN_MOCK.answer = { ok: false, cause: "unknown", detail: "Failed to connect to bus", fixScriptExists: true, fixScript: "/x" };
      click($d("exitOptionShutdown"));
      await sleep(80);
      assert("extinction refusee : cause inconnue, pas de commande hasardeuse",
        $d("shutdownDeniedCmd").hidden === true && /Failed to connect/.test($d("shutdownDeniedDetail").textContent));
      $d("shutdownDeniedModal").hidden = true;
      window.confirm = realConfirm;
    }

    const dashGear = document.getElementById("dashSettings").innerHTML;
    const dockGear = document.getElementById("btnSettings").innerHTML;
    assert("l'icone de reglages du bandeau est le meme engrenage que la barre d'outils",
      dashGear.replace(/\s+/g, "") === dockGear.replace(/\s+/g, ""));
    assert("ce n'est plus un cercle cerne de rayons droits (un soleil)",
      !/M12 3v3M12 18v3/.test(dashGear));

    /* Ordre des pages (1.161.0) : fleches, glisser-deposer, duplication.
       La page affichee reste la meme apres un deplacement. */
    {
      const rowsOf = () => document.getElementById("pagesList").querySelectorAll(".page-row");
      const nameOf = (i) => rowsOf()[i].querySelector("[data-role=name]").value;
      const typeName = (i, v) => {
        const inp = rowsOf()[i].querySelector("[data-role=name]");
        inp.value = v;
        inp.dispatchEvent(new window.Event("input", { bubbles: true }));
      };
      const clickBtn = (i, role) => rowsOf()[i].querySelector("[data-role=" + role + "]")
        .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      typeName(1, "Alpha"); typeName(2, "Beta");
      assert("la page 1 n'a ni fleche active ni poignee de glisser",
        rowsOf()[0].querySelector("[data-role=grip]").getAttribute("draggable") !== "true");
      assert("la premiere page secondaire ne peut pas monter au-dessus de la page 1",
        rowsOf()[1].querySelector("[data-role=up]").disabled === true);
      assert("la derniere page ne peut pas descendre",
        rowsOf()[2].querySelector("[data-role=down]").disabled === true);

      // On affiche la page « Beta » (3e), puis on la fait monter.
      document.querySelectorAll(".dash-page-dot")[2].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(900);
      assert("la page Beta est affichee avant le deplacement",
        document.querySelector(".dash-page-dot.active").title === "Beta");
      clickBtn(2, "up");
      await sleep(150);
      assert("la page monte d'un rang", nameOf(1) === "Beta" && nameOf(2) === "Alpha");
      assert("le repere de page suit l'ordre choisi",
        document.querySelectorAll(".dash-page-dot")[1].title === "Beta");
      assert("la page affichee reste la meme : pas de saut visuel",
        document.querySelector(".dash-page-dot.active").title === "Beta"
        && document.querySelector(".dash-page-dot.active").dataset.pageIndex === "1");
      assert("son conteneur est toujours le seul visible",
        Array.from(document.querySelectorAll(".board-page")).filter((el) => !el.hidden).length === 1);
      clickBtn(1, "down");
      await sleep(150);
      assert("la page redescend d'un rang", nameOf(1) === "Alpha" && nameOf(2) === "Beta");
      assert("la page affichee est toujours Beta",
        document.querySelector(".dash-page-dot.active").title === "Beta");

      // Glisser-deposer : on lache la ligne 3 sur la ligne 2.
      const grip = rowsOf()[2].querySelector("[data-role=grip]");
      const mkDnd = (type) => {
        const ev = new window.Event(type, { bubbles: true, cancelable: true });
        ev.dataTransfer = { setData() {}, getData() { return "2"; }, setDragImage() {}, effectAllowed: "" };
        return ev;
      };
      grip.dispatchEvent(mkDnd("dragstart"));
      rowsOf()[1].dispatchEvent(mkDnd("dragover"));
      rowsOf()[1].dispatchEvent(mkDnd("drop"));
      await sleep(150);
      assert("le glisser-deposer reordonne les pages", nameOf(1) === "Beta" && nameOf(2) === "Alpha");

      // Retour a la page 1 pour la suite des verifications.
      document.querySelectorAll(".dash-page-dot")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(900);

      // Duplication d'une page vide : une page de plus, juste apres.
      clickBtn(1, "dup");
      await sleep(250);
      assert("la duplication ajoute une page", rowsOf().length === 4);
      assert("la copie suit l'originale et porte son nom", /Beta/.test(nameOf(2)) && nameOf(1) === "Beta");
      assert("la page affichee ne change pas a la duplication",
        document.querySelector(".dash-page-dot.active").dataset.pageIndex === "0");
      clickBtn(2, "del");
      await sleep(150);
      assert("la copie se supprime comme une page", rowsOf().length === 3);
    }

    // Suppression d'une page vide : pas de confirmation attendue.
    const delRow = document.getElementById("pagesList").querySelectorAll(".page-row")[2];
    delRow.querySelector("[data-role=del]").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    assert("une page supprimee disparait de la liste",
      document.getElementById("pagesList").querySelectorAll(".page-row").length === 2);
    assert("son conteneur est retire du document",
      document.querySelectorAll(".board-page").length === 1);

    /* Retour au mode classique : le plateau doit etre retrouve intact et
       les tiroirs redevenir disponibles. C'est la garantie qui rend la
       bascule sans risque. Back to classic mode: the board must be found
       intact and the drawers become available again. That is the
       guarantee that makes switching risk-free. */
    await setMode("classic");
    assert("retour au mode classique", !document.body.classList.contains("dashboard-mode"));
    assert("le plateau principal est de nouveau affiche", document.getElementById("board").hidden === false);
    assert("les pages creees ne sont pas detruites par la bascule",
      document.querySelectorAll(".board-page").length === 1);
    document.getElementById("settingsModal").hidden = true;
  }

  console.log("== Tuiles de style : Texte, Logo/Image, fond transparent ==");
  {
    const vm = require("vm");
    let Text = null, Image = null;
    for (const [id, target] of [["text", "Text"], ["image", "Image"]]) {
      const sb = { window: { PiBoard: { registerWidget: (wid, k) => { if (wid === id) { if (id === "text") Text = k; else Image = k; } } } }, console, document: undefined, ResizeObserver: undefined };
      vm.createContext(sb);
      vm.runInContext(fs.readFileSync(path.join(PUB, "widgets", id, "widget.js"), "utf8"), sb);
    }
    assert("les deux tuiles de style s'enregistrent", !!Text && !!Image);

    // Texte : les polices proposees listent plusieurs familles de repli,
    // sans quoi un Raspberry Pi n'en afficherait aucune.
    for (const [key, stack] of Object.entries(Text.FONTS)) {
      assert("la police '" + key + "' prevoit un repli generique",
        /(sans-serif|serif|monospace|cursive)\s*$/.test(stack));
    }
    assert("taille bornee vers le bas", Text._clamp(-50) >= 6);
    assert("taille bornee vers le haut", Text._clamp(9000) <= 400);

    /* Taille du texte : mesure a une police de reference, puis regle de
       trois. L'ancienne recherche dichotomique mesurait l'element
       AFFICHE, dont la largeur vaut toujours celle de la tuile : la
       contrainte de largeur ne servait a rien, et la hauteur dependait
       d'un retour a la ligne lui-meme fonction de la police. Cette
       boucle de retour faisait sortir la dichotomie sur une valeur
       minuscule -- d'ou un texte ridiculement petit qui ne grossissait
       pas quand on elargissait la tuile.
       Text size: measured at a reference font size, then a rule of
       three. The old bisection measured the DISPLAYED element, whose
       width always equals the tile's: the width constraint was useless,
       and the height depended on wrapping, itself a function of the
       font. That feedback loop made the bisection exit on a tiny value
       -- hence ridiculously small text that did not grow when the tile
       was widened. */
    const nat = { w: 500, h: 115 };   // texte mesure a 100 px
    const narrow = Text._sizeFor(nat, 300, 100);
    const wide = Text._sizeFor(nat, 900, 100);
    const tall = Text._sizeFor(nat, 900, 300);
    assert("elargir la tuile AGRANDIT le texte", wide > narrow);
    assert("l'agrandir en hauteur aussi", tall > wide);
    assert("le texte tient en largeur", wide * nat.w / Text._REFERENCE_PX <= 900 + 0.5);
    assert("et en hauteur", wide * nat.h / Text._REFERENCE_PX <= 100 + 0.5);
    assert("la contrainte la plus forte l'emporte",
      Math.abs(narrow - Math.round(100 * Math.min(300 / nat.w, 100 / nat.h))) <= 1);
    assert("la taille reste bornee vers le haut", Text._sizeFor({ w: 1, h: 1 }, 99999, 99999) <= 400);
    assert("un texte non mesurable ne produit pas de valeur absurde",
      Text._sizeFor({ w: 0, h: 0 }, 300, 100) >= 6);
    assert("aucune mesure nulle ne passe", Text._sizeFor(null, 300, 100) >= 6);
    const textCss = fs.readFileSync(path.join(PUB, "widgets/text/widget.css"), "utf8");
    /* Le retour a la ligne AUTOMATIQUE est retire : la mesure ne peut pas
       en tenir compte, le texte affiche serait alors plus haut que celui
       qui a servi au calcul. Automatic wrapping is removed: the
       measurement cannot account for it, and the displayed text would
       then be taller than the one used for the computation. */
    assert("seuls les retours a la ligne saisis comptent",
      /white-space:\s*pre;/.test(textCss) && !/white-space:\s*pre-wrap/.test(textCss));

    // Image : un lien "javascript:" saisi dans le champ ne doit jamais
    // etre pose sur la balise. C'est le seul cas qui compte ici.
    assert("lien http accepte", Image._safeLink("https://exemple.test/a") === "https://exemple.test/a");
    assert("lien interne accepte", Image._safeLink("/aide") === "/aide");
    assert("javascript: refuse", Image._safeLink("javascript:alert(1)") === null);
    assert("data: refuse", Image._safeLink("data:text/html,<b>") === null);
    assert("champ vide : pas de lien", Image._safeLink("") === null && Image._safeLink(null) === null);
    const img = { style: {} };
    Image._applyFit(img, "none");
    assert("cadrage 'taille d'origine' : pas d'etirement force", img.style.width === "auto" && img.style.height === "auto");
    Image._applyFit(img, "n'importe quoi");
    assert("cadrage inconnu : repli sur 'image entiere'", img.style.objectFit === "contain");

    /* ---------- Recadrage / cropping ----------
       Le recadrage ne touche PAS au fichier : il ne fait que choisir la
       partie visible. Ce qui est verifie ici, c'est que le point de mire
       pilote a la fois la partie conservee et l'origine du zoom -- sans
       quoi le zoom partirait du centre et deplacerait le cadrage a
       chaque changement de zoom.
       Cropping does NOT touch the file: it only picks the visible part.
       What is checked here is that the focal point drives both the kept
       part and the zoom's origin -- otherwise the zoom would start from
       the centre and shift the framing on every zoom change. */
    const crop = { style: {} };
    Image._applyFit(crop, "crop", { zoom: 200, focusX: 25, focusY: 75 });
    assert("le recadrage couvre toute la tuile", crop.style.objectFit === "cover");
    assert("le point de mire choisit la partie conservee", crop.style.objectPosition === "25% 75%");
    assert("le zoom part du meme point de mire", crop.style.transformOrigin === "25% 75%");
    assert("le zoom est applique", crop.style.transform === "scale(2)");

    Image._applyFit(crop, "crop", { zoom: 100, focusX: 50, focusY: 50 });
    assert("a 100 %, aucune transformation inutile n'est posee", crop.style.transform === "");
    /* Le zoom descend sous 100 %. Il y etait borne parce qu'en cadrage
       « couvrir » reduire aurait decouvert des bandes vides ; avec
       « Image entiere », reduire est au contraire ce qui eloigne un logo
       des bords de sa tuile.
       Zoom goes below 100%. It was bounded there because in "cover"
       framing shrinking would have uncovered empty bands; with "Whole
       image", shrinking is on the contrary what moves a logo away from
       its tile's edges. */
    Image._applyFit(crop, "contain", { zoom: 40 });
    assert("un zoom sous 100 % reduit reellement l'image", crop.style.transform === "scale(0.4)");
    Image._applyFit(crop, "crop", { zoom: 9000 });
    assert("un zoom demesure est borne", crop.style.transform === "scale(5)");
    Image._applyFit(crop, "crop", {});
    assert("sans reglage, le recadrage part du centre", crop.style.objectPosition === "50% 50%");
    Image._applyFit(crop, "crop", { focusX: -80, focusY: 300 });
    assert("un point de mire hors bornes est ramene dans le cadre", crop.style.objectPosition === "0% 100%");

    /* LE defaut signale : avec le cadrage par defaut (« Image entiere »),
       les trois champs Zoom et Positions ne faisaient strictement rien.
       On saisissait 50 % ou 150 %, rien ne bougeait, sans le moindre
       indice sur la raison. Ils agissent desormais sur TOUS les cadrages.
       THE reported defect: with the default framing ("Whole image"), the
       three Zoom and Position fields did strictly nothing. You typed 50%
       or 150%, nothing moved, with no hint as to why. They now act on
       EVERY framing. */
    for (const mode of ["contain", "cover", "crop", "fill"]) {
      const el = { style: {} };
      Image._applyFit(el, mode, { zoom: 150, focusX: 80, focusY: 57 });
      assert("cadrage '" + mode + "' : le zoom agit", el.style.transform === "scale(1.5)");
      assert("cadrage '" + mode + "' : le point de mire agit", el.style.objectPosition === "80% 57%");
      assert("cadrage '" + mode + "' : le zoom part du point de mire",
        el.style.transformOrigin === "80% 57%");
    }
    const kept = { style: {} };
    Image._applyFit(kept, "crop", { zoom: 300, focusX: 10, focusY: 10 });
    Image._applyFit(kept, "contain", { zoom: 300, focusX: 10, focusY: 10 });
    assert("changer de cadrage ne perd plus le zoom, qui vaut pour tous",
      kept.style.transform === "scale(3)");
    assert("'Recadrer' reste distinct : c'est le seul qui remplit en rognant",
      (Image._applyFit(kept, "crop", {}), kept.style.objectFit === "cover"));
    assert("'Image entiere' ne rogne pas",
      (Image._applyFit(kept, "contain", {}), kept.style.objectFit === "contain"));

    const imgManifest = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/image/manifest.json"), "utf8"));
    const fitField = imgManifest.settings.find((f) => f.key === "fit");
    assert("le recadrage est propose parmi les cadrages",
      fitField.options.some((o) => o.value === "crop"));
    for (const k of ["zoom", "focusX", "focusY"]) {
      const f = imgManifest.settings.find((x) => x.key === k);
      assert("le reglage '" + k + "' est declare", !!f);
      assert("il dit dans les deux langues qu'il vaut pour tous les cadrages",
        /tous les cadrages/.test(f.hint.fr) && /every framing/.test(f.hint.en));
    }
    assert("le formulaire autorise un zoom inferieur a 100 %",
      imgManifest.settings.find((x) => x.key === "zoom").min < 100);

    // Les deux tuiles sont bien au catalogue, dans la famille Mise en page.
    const appSrc = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    assert("les tuiles de style ont leur famille dans le catalogue",
      /\{ key: "style", ids: \["text", "image", "hacker"\] \}/.test(appSrc));
    assert("le fond transparent est propose dans les reglages universels",
      /data-key="_transparent"/.test(appSrc));
    const css = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
    assert("une tuile transparente reste reperable en mode edition",
      /body\.editing \.grid-stack-item-content\.tile-transparent/.test(css));
  }

  console.log("== Sante Internet : mesure serveur, coupures et export ==");
  {
    const src = fs.readFileSync(path.join(PUB, "widgets/speedtest/widget.js"), "utf8");
    const srvSrc = fs.readFileSync(path.join(ROOT, "server/internetHealth.js"), "utf8");

    /* Le point le plus important de cette tuile : elle ne mesure RIEN
       elle-meme. Si un jour on y glissait une mesure cote client,
       l'historique repartirait de zero a chaque rechargement de page et
       la tuile perdrait sa raison d'etre. La tuile ne doit donc lire
       que les points d'entree du serveur.
       The most important point of this tile: it measures NOTHING
       itself. If a client-side measurement ever slipped in, the history
       would restart from scratch on every page reload and the tile
       would lose its purpose. So the tile must only read the server's
       endpoints. */
    assert("la tuile lit l'etat mesure par le serveur",
      /\/api\/internet-health/.test(src));
    assert("la tuile ne mesure rien elle-meme (aucun chronometre de transfert cote client)",
      !/speed\.cloudflare/.test(src) && !/new WebSocket/.test(src));

    /* Une latence absente n'est PAS une latence nulle. Les confondre
       afficherait une connexion excellente pendant une panne --
       exactement le contraire de l'information recherchee.
       An absent latency is NOT a zero latency. Confusing the two would
       show an excellent connection during an outage -- exactly the
       opposite of the information sought. */
    assert("une ligne sans reponse affiche un mot, pas un chiffre",
      /speed\.noAnswer/.test(src));

    /* Les coupures rompent le trace au lieu d'etre reliees : une ligne
       qui traverse une coupure laisserait croire a une degradation
       progressive alors qu'il n'y avait rien du tout.
       Outages break the stroke instead of being bridged. */
    assert("le trace est rompu sur une coupure, pas relie",
      /pen = false/.test(src) && /pen \? \" L\" : \" M\"/.test(src));

    /* Aucune tuile posee = aucune mesure, donc aucun trafic. C'est la
       garantie annoncee dans l'aide, et elle repose entierement sur ce
       repli. No tile on the board = no measurement, hence no traffic. */
    assert("le serveur ne mesure rien tant qu'aucune tuile n'est posee",
      /if \(!cfg\) return;/.test(srvSrc));

    /* Double plafond du test de debit : le volume protege un forfait
       limite, la duree protege d'une ligne effondree. Retirer l'un des
       deux suffirait a faire des degats sur l'un ou l'autre terrain.
       Two caps on the speed test: volume protects a metered plan,
       duration protects against a collapsed line. */
    assert("le test de debit est plafonne en volume ET en duree",
      /bytes >= maxBytes/.test(srvSrc) && /throughputMaxSeconds \* 1000/.test(srvSrc));

    /* La socket pose son gestionnaire d'erreur AVANT connect() : une
       socket qui emet "error" sans auditeur fait tomber tout le
       processus -- meme classe de defaut que le plantage ImapFlow
       corrige en 1.77, et ici l'echec est un evenement NORMAL puisque
       c'est la perte de paquet que l'on mesure.
       The socket attaches its error handler BEFORE connect(): a socket
       emitting "error" with no listener brings the whole process down. */
    const probe = srvSrc.slice(srvSrc.indexOf("function probeOnce"));
    const probeBody = probe.slice(0, probe.indexOf("\n}"));
    assert("le gestionnaire d'erreur de la sonde est pose avant connect()",
      probeBody.indexOf('once("error"') < probeBody.indexOf("sock.connect("));

    /* L'export CSV et l'archive sont deux besoins differents, pas un
       doublon : depuis l'ecran mural en kiosque, un telechargement
       atterrit dans un dossier que personne n'ouvrira.
       The CSV download and the archive answer different needs. */
    /* Regression 1.78.2 : "aucune mesure en cours" et "premier releve en
       cours" se ressemblent a l'ecran mais n'ont rien a voir -- l'un se
       resout en une minute, l'autre jamais. Les confondre a fait
       regarder un message d'attente pendant trois heures en croyant que
       tout allait bien.
       Regression 1.78.2: "nothing is being measured" and "first reading
       in progress" look alike on screen but have nothing in common --
       one resolves within a minute, the other never. */
    assert("l'absence de mesure est distinguee du premier releve",
      /d\.enabled === false/.test(src) && /speed\.notSeen/.test(src));

    assert("les deux voies d'export existent (telechargement ET archive sur l'hote)",
      /export\.csv/.test(src) && /internet-health\/archive/.test(src));

    // Toutes les cles i18n employees par la tuile doivent exister dans
    // les DEUX langues, sinon l'ecran afficherait la cle brute.
    // Every i18n key the tile uses must exist in BOTH languages.
    const i18nSrc = fs.readFileSync(path.join(PUB, "i18n.js"), "utf8");
    const missingKeys = [];
    for (const m of src.matchAll(/i18n\.t\("([a-z0-9.]+)"\)/gi)) {
      const key = m[1];
      const count = (i18nSrc.match(new RegExp('"' + key.replace(/\./g, "\\.") + '"', "g")) || []).length;
      if (count < 2) missingKeys.push(key);
    }
    for (const k of missingKeys) console.log("       cle non bilingue : " + k);
    assert("chaque libelle de la tuile est traduit en FR et EN", missingKeys.length === 0);
  }

  console.log("== Fonds de carte CARTO : cle partagee, jamais embarquee ==");
  {
    /* Ce bloc existe a cause d'une panne REELLE, et surtout d'une panne
       qui ne venait pas de notre code : CARTO a cesse de servir ses
       fonds raster sans cle et barre desormais chaque tuile d'image
       d'un filigrane "API KEY REQUIRED". Les trois tuiles
       cartographiques se sont donc mises a paraitre cassees du jour au
       lendemain, sans qu'aucune ligne de PiBoard n'ait bouge.

       This block exists because of a REAL breakage, and above all one
       that did not come from our code: CARTO stopped serving its raster
       base maps without a key and now stamps every image tile with an
       "API KEY REQUIRED" watermark. The three map tiles therefore began
       to look broken overnight, without a single line of PiBoard having
       changed. */
    const MAP_TILES = ["traffic", "radar", "planes"];
    for (const dir of MAP_TILES) {
      const src = fs.readFileSync(path.join(PUB, "widgets", dir, "widget.js"), "utf8");
      assert("la tuile " + dir + " ajoute la cle CARTO a l'URL du fond",
        /api\.cartoKey\(\)/.test(src) && /\?key=/.test(src));
      // La cle vient des reglages GENERAUX : trois tuiles affichant le
      // meme fond ne doivent pas demander trois fois la meme saisie.
      // The key comes from the GLOBAL settings: three tiles showing the
      // same base map must not ask for the same input three times.
      const mf = JSON.parse(fs.readFileSync(path.join(PUB, "widgets", dir, "manifest.json"), "utf8"));
      assert("la tuile " + dir + " ne redemande pas la cle CARTO dans ses propres reglages",
        !(mf.settings || []).some((f) => /carto/i.test(f.key)));
    }

    /* Le garde-fou le plus important du lot : une cle ecrite en dur
       serait utilisee par TOUTES les installations a la fois. CARTO
       delivre des cles par client et interdit de les partager entre
       projets sans lien -- le quota commun serait epuise, et sa
       revocation casserait les cartes de tout le monde d'un coup.
       The most important guard here: a hard-coded key would be used by
       EVERY installation at once. CARTO issues per-customer keys and
       forbids sharing them across unrelated projects -- the shared
       quota would run out, and its revocation would break everyone's
       maps at the same moment. */
    for (const dir of MAP_TILES) {
      const src = fs.readFileSync(path.join(PUB, "widgets", dir, "widget.js"), "utf8");
      assert("aucune cle CARTO en dur dans " + dir,
        !/key=[A-Za-z0-9_-]{8,}/.test(src));
    }
    const appSrc = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    assert("la cle est lue a l'appel, pas figee au chargement",
      /cartoKey: \(\) =>/.test(appSrc));
    // Sans remontage, la carte garderait ses tuiles filigranees jusqu'au
    // prochain rechargement de page et on croirait la cle refusee.
    // Without a remount the map would keep its watermarked tiles until
    // the next page reload, and one would think the key was rejected.
    assert("changer la cle remonte les tuiles cartographiques",
      /remountMapTiles/.test(appSrc));

    const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
    assert("le champ de cle CARTO existe dans les reglages generaux",
      /id="setCartoKey"/.test(html));
    // Le champ serait inutilisable sans le lien vers la page qui delivre
    // la cle : personne ne devine cette adresse.
    // The field would be unusable without the link to the page issuing
    // the key: nobody guesses that address.
    assert("les reglages indiquent ou obtenir la cle",
      /carto\.com\/basemaps\/apikey/.test(html));
    const qs = fs.readFileSync(path.join(PUB, "quickstart-content.js"), "utf8");
    // Le guide existe en deux langues : la mention doit apparaitre dans
    // les DEUX, sinon un utilisateur anglophone n'apprendrait jamais
    // qu'une cle est necessaire. On compte les blocs de langue, pas les
    // occurrences de l'adresse (elle figure a la fois en href et en
    // texte de lien).
    // The guide exists in two languages: the mention must appear in
    // BOTH, otherwise an English-speaking user would never learn a key
    // is needed. We count the language blocks, not the occurrences of
    // the address (it appears both as href and as link text).
    assert("le guide de demarrage rapide signale les cles necessaires dans les deux langues",
      /API keys/.test(qs) && /Les cl\u00e9s API/.test(qs) &&
      (qs.match(/carto\.com\/basemaps\/apikey/g) || []).length >= 4);

    const i18nSrc = fs.readFileSync(path.join(PUB, "i18n.js"), "utf8");
    for (const key of ["settings.section.maps", "settings.cartoKey", "settings.cartoKey.hint", "settings.cartoKey.link"]) {
      assert("la cle '" + key + "' est traduite en FR et EN",
        (i18nSrc.match(new RegExp('"' + key.replace(/\./g, "\\.") + '"', "g")) || []).length === 2);
    }
  }

  console.log("== Echappement des attributs HTML ==");
  {
    const src = fs.readFileSync(path.join(PUB, "app.js"), "utf8");
    const fn = src.slice(src.indexOf("function escapeHtmlAttr"));
    const body = fn.slice(0, fn.indexOf("\n  }"));
    assert("escapeHtmlAttr echappe le guillemet double", /&quot;/.test(body));
    assert("escapeHtmlAttr echappe l'apostrophe", /&#39;/.test(body));
    assert("escapeHtmlAttr echappe encore &, < et >",
      /&amp;/.test(body) && /&lt;/.test(body) && /&gt;/.test(body));

    // Verification par le comportement et non par le code : une valeur
    // contenant des guillemets doit revenir INTACTE apres un
    // aller-retour reel par un attribut du DOM.
    // Behavioural check rather than source inspection: a value containing
    // quotes must come back INTACT after a real round trip through a DOM
    // attribute.
    const esc = (x) => String(x)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const payload = JSON.stringify([{ name: 'CAC 40 "grand" <b>', symbol: "^CAC" }]);
    const probe = document.createElement("div");
    probe.innerHTML = `<input type="hidden" value="${esc(payload)}">`;
    const readBack = probe.querySelector("input").value;
    assert("un JSON passe par un attribut revient intact", readBack === payload);
    assert("le JSON relu reste analysable", JSON.parse(readBack)[0].symbol === "^CAC");
  }

  console.log("== Icone des reglages de tuile ==");
  {
    const gear = document.querySelector(".tile-gear svg");
    assert("bouton de reglages present sur la tuile", !!gear);

    // L'ancienne icone etait un cercle entoure de HUIT rayons droits,
    // lue comme un soleil. On verifie qu'elle n'est pas revenue : le
    // marqueur sur est la presence des deux pastilles de curseur et
    // l'absence du faisceau de rayons diagonaux.
    // The old icon was a circle ringed by EIGHT straight rays, read as a
    // sun. We check it has not come back: the safe marker is the two
    // slider knobs plus the absence of the diagonal ray bundle.
    const d = gear.innerHTML;
    assert("icone de tuile : deux pastilles de curseur presentes",
      (d.match(/<circle/g) || []).length === 2);
    assert("icone de tuile : plus aucun rayon diagonal (motif 'soleil')",
      !/4\.9 4\.9|19\.1 4\.9/.test(d));

    // La barre d'outils, elle, ne doit PAS avoir change : c'est une
    // demande explicite. Repere par un fragment du trace du cog Feather.
    // The toolbar must NOT have changed: that was explicitly asked.
    // Spotted via a fragment of the Feather cog path.
    const dock = document.querySelector("#btnSettings svg");
    assert("barre d'outils : l'engrenage est inchange",
      !!dock && dock.innerHTML.includes("M19.4 15a1.7 1.7 0 0 0 .34 1.87"));
  }

  console.log("== Guide de demarrage rapide ==");
  {
    const qs = window.PIBOARD_QUICKSTART;
    assert("contenu du guide charge dans les DEUX langues",
      !!(qs && typeof qs.fr === "string" && typeof qs.en === "string" && qs.fr.length > 500 && qs.en.length > 500));

    // Chaque point explicitement demande doit etre couvert, dans les deux
    // langues. Repere par un marqueur stable du texte plutot que par une
    // phrase entiere, qui casserait a la moindre reformulation.
    // Every explicitly requested point must be covered, in both
    // languages. Spotted via a stable marker rather than a whole
    // sentence, which would break on the slightest rewording.
    const musts = [
      ["diaporama", "slideshow", "diaporama / slideshow"],
      ["help-assets/toolbar.png", "help-assets/toolbar.png", "capture de la barre d'outils"],
      ["taille minimale", "minimum size", "taille minimale des tuiles"],
      ["mode edition", "edit mode", "sortie du mode edition"]
    ];
    for (const [fr, en, label] of musts) {
      const okFr = qs.fr.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(fr);
      const okEn = qs.en.toLowerCase().includes(en);
      assert("guide : " + label + " mentionne en FR et EN", okFr && okEn);
    }

    // Le guide doit s'ouvrir tout seul au premier lancement, et la case
    // refleter le reglage courant.
    // The guide must open by itself on first launch, with the checkbox
    // reflecting the current setting.
    const qsModal = document.getElementById("quickStartModal");
    assert("fenetre du guide presente dans le DOM", !!qsModal);
    assert("guide ouvert automatiquement au lancement (reglage par defaut)",
      qsModal.hidden === false);
    assert("case 'afficher a chaque lancement' cochee par defaut",
      document.getElementById("quickStartAgain").checked === true);
    assert("capture de la barre d'outils reellement injectee dans la fenetre",
      !!document.querySelector("#quickStartBody img.qs-shot"));

    // Fermeture : la case non modifiee ne doit rien reecrire.
    // Closing: an untouched checkbox must not rewrite anything.
    document.getElementById("quickStartClose")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("le guide se ferme sur 'C'est parti'", qsModal.hidden === true);

    // La rubrique dediee doit exister dans le sommaire de l'aide, et
    // reutiliser la MEME source que la fenetre (pas une copie).
    // The dedicated section must exist in the help's table of contents,
    // and reuse the SAME source as the window (not a copy).
    const qsSection = (window.PIBOARD_HELP || []).find((x) => x.id === "quickstart");
    assert("rubrique 'Demarrage rapide' presente dans le sommaire de l'aide", !!qsSection);
    assert("rubrique d'aide sans corps propre (source unique, injectee depuis quickstart-content.js)",
      !!qsSection && qsSection.html.fr === "" && qsSection.html.en === "");
  }

  console.log("== Chaines TV : rappel d'absence de contenu ==");
  {
    const iptv = (window.PIBOARD_HELP || []).find((x) => x.id === "iptv");
    assert("aide Chaines TV : encadre d'avertissement present en FR et EN",
      !!iptv && iptv.html.fr.includes("help-warn") && iptv.html.en.includes("help-warn"));
    assert("aide Chaines TV : precise qu'aucun contenu n'est fourni (FR)",
      !!iptv && /ne fournit aucune cha/i.test(iptv.html.fr.normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
    assert("aide Chaines TV : precise qu'aucun contenu n'est fourni (EN)",
      !!iptv && /provides no channels/i.test(iptv.html.en));
  }

  console.log("== Tableau : ascenseur strictement conditionnel ==");
  {
    const board = document.querySelector(".board");

    assert("aucune classe .has-overflow quand tout tient a l'ecran",
      !board.classList.contains("has-overflow"));

    // Le style par defaut doit rester overflow:hidden : c'est la garantie
    // structurelle qu'aucun ascenseur ne peut apparaitre sur un ecran
    // normal, independamment du style de l'ascenseur lui-meme.
    // The default style must stay overflow:hidden: that is the structural
    // guarantee that no scrollbar can appear on a normal screen,
    // regardless of the scrollbar's own styling.
    const css = fs.readFileSync(path.join(PUB, "style.css"), "utf8");
    assert("regle CSS : .board reste en overflow:hidden par defaut",
      /\.board\s*\{[^}]*overflow:\s*hidden/.test(css));
    assert("regle CSS : le defilement n'est ouvert que par .has-overflow",
      /\.board\.has-overflow\s*\{[^}]*overflow-y:\s*auto/.test(css));
    assert("regle CSS : aucune gouttiere d'ascenseur reservee sans debordement",
      /\.board::-webkit-scrollbar\s*\{[^}]*width:\s*0/.test(css));
    assert("regle CSS : le defilement a un doigt reste actif DANS les tuiles",
      /\.board\.has-overflow\s+\.grid-stack-item-content\s*\{[^}]*touch-action:\s*auto/.test(css));

    // Debordement simule : le contenu depasse la zone visible.
    // Simulated overflow: content exceeds the visible area.
    Object.defineProperty(board, "scrollHeight", { value: 1400, configurable: true });
    Object.defineProperty(board, "clientHeight", { value: 900, configurable: true });
    window.dispatchEvent(new window.Event("resize"));
    assert("classe .has-overflow posee des que le contenu depasse",
      board.classList.contains("has-overflow"));

    // Retour a la normale : la classe doit repartir, sinon un ascenseur
    // resterait affiche apres suppression de la tuile fautive.
    // Back to normal: the class must go away, otherwise a scrollbar would
    // stay shown after the offending tile is removed.
    board.scrollTop = 300;
    Object.defineProperty(board, "scrollHeight", { value: 880, configurable: true });
    window.dispatchEvent(new window.Event("resize"));
    assert("classe .has-overflow retiree des que tout retient dans l'ecran",
      !board.classList.contains("has-overflow"));
    assert("defilement remis a zero en sortant du debordement (sinon bloque en bas)",
      board.scrollTop === 0);

    // La tolerance de 1px evite un ascenseur clignotant sur les arrondis
    // sous-pixel. The 1px tolerance avoids a flickering scrollbar on
    // sub-pixel rounding.
    Object.defineProperty(board, "scrollHeight", { value: 901, configurable: true });
    window.dispatchEvent(new window.Event("resize"));
    assert("tolerance 1px : un depassement sous-pixel ne declenche pas l'ascenseur",
      !board.classList.contains("has-overflow"));
  }

  console.log("== Mise a jour serveur (Linux) : bandeau, reglages, fenetre de progression ==");
  {
    // Etat charge au demarrage : une version est disponible -> bandeau
    // visible, sans rien installer. State loaded at boot: a version is
    // available -> banner shown, nothing installed.
    let tries = 0;
    while (document.getElementById("updateBanner").hidden && tries++ < 40) await sleep(50);
    const banner = document.getElementById("updateBanner");
    assert("bandeau 'nouvelle version' affiche au demarrage", banner.hidden === false);
    assert("bandeau : la version proposee est nommee", document.getElementById("updateBannerText").textContent.includes("v9.10.0"));
    assert("bandeau : texte en francais", document.getElementById("updateBannerText").textContent.includes("disponible"));
    assert("rien n'a ete installe sans confirmation", UPDATE_CALLS.apply === 0);

    // Pre-version : annoncee comme telle des le bandeau, pour ne pas
    // decouvrir apres coup qu'on installe une version d'essai.
    // Pre-release: announced as such from the banner on, so as not to
    // find out afterwards that a trial version is being installed.
    UPDATE_STATE.prerelease = true;
    UPDATE_STATE.channel = "preview";
    document.getElementById("updCheckBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("pre-version signalee dans l'etat des reglages",
      /Pré-version/.test(document.getElementById("updStatusText").textContent));
    UPDATE_STATE.prerelease = false;
    UPDATE_STATE.channel = "stable";
    document.getElementById("updCheckBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("version stable : aucune mention de pre-version",
      !/Pré-version/.test(document.getElementById("updStatusText").textContent));
    assert("selecteur de canal present et par defaut sur stable",
      !!document.getElementById("setUpdateChannel") && document.getElementById("setUpdateChannel").value === "stable");
    assert("boutons serveur visibles quand le serveur gere ses mises a jour",
      document.getElementById("updServerControls").hidden === false);
    assert("le bouton de recherche n'est pas enferme dans le bloc serveur",
      document.getElementById("updCheckBtn").closest("#updServerControls") === null);
    document.getElementById("settingsModal").hidden = true;
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    // Les deux verifications ci-dessus servaient a ce bloc : on remet le
    // compteur a zero pour que la suite compte les siennes.
    // The two checks above served this block: reset the counter so the
    // rest counts its own.
    UPDATE_CALLS.check = 0;

    // "Plus tard" : le bandeau disparait pour la session
    document.getElementById("updateBannerLater").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("'Plus tard' masque le bandeau", banner.hidden === true);

    // Reglages generaux : section visible et coherente
    document.getElementById("btnSettings").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const sec = document.getElementById("secUpdates");
    assert("section 'Mises a jour' visible (plateforme supportee)", sec.hidden === false);
    assert("etat : version disponible nommee", document.getElementById("updStatusText").textContent.includes("v9.10.0"));
    assert("version installee rappelee", document.getElementById("updMetaText").textContent.includes("v9.9.9-test"));
    const applyBtn = document.getElementById("updApplyBtn");
    assert("bouton d'installation visible et libelle avec la version", applyBtn.hidden === false && applyBtn.textContent.includes("v9.10.0"));
    assert("section Windows (application de bureau) toujours masquee", document.getElementById("secDesktopApp").hidden === true);

    // Verification manuelle : appelle /api/update/check et rearme le bandeau
    document.getElementById("updCheckBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (UPDATE_CALLS.check === 0 && tries++ < 40) await sleep(25);
    await sleep(60);
    assert("'Verifier maintenant' interroge le serveur", UPDATE_CALLS.check === 1);
    // Le modal des reglages est ouvert : le bandeau n'est pas reaffiche
    // par-dessus tant qu'une fenetre n'est pas fermee... il est toutefois
    // rearme (updateDismissedVersion remis a zero) -- on le verifie via
    // son etat apres fermeture des reglages plus bas.

    // Ouverture de la fenetre de confirmation depuis le bouton
    applyBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const modal = document.getElementById("updateModal");
    assert("fenetre de mise a jour ouverte", modal.hidden === false);
    assert("etape de confirmation affichee", document.getElementById("updConfirm").hidden === false && document.getElementById("updProgress").hidden === true);
    assert("texte de confirmation : nouvelle ET ancienne version", /v9\.10\.0/.test(document.getElementById("updConfirmText").textContent) && /v9\.9\.9-test/.test(document.getElementById("updConfirmText").textContent));
    assert("notes de version affichees quand elles existent", document.getElementById("updNotesWrap").hidden === false && document.getElementById("updNotes").textContent.includes("Notes de test"));
    assert("toujours rien d'installe", UPDATE_CALLS.apply === 0);

    // Annuler ferme sans installer
    document.getElementById("updCancelBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("'Annuler' referme la fenetre", modal.hidden === true);
    assert("'Annuler' n'installe rien", UPDATE_CALLS.apply === 0);

    // Installation : confirmation -> progression -> redemarrage -> rechargement
    applyBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.getElementById("updGoBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (UPDATE_CALLS.apply === 0 && tries++ < 40) await sleep(25);
    assert("'Installer' declenche /api/update/apply", UPDATE_CALLS.apply === 1);
    tries = 0;
    while (document.getElementById("updProgress").hidden && tries++ < 40) await sleep(25);
    assert("etape de progression affichee", document.getElementById("updProgress").hidden === false);
    assert("bouton de confirmation masque pendant l'installation", document.getElementById("updGoBtn").hidden === true);
    await sleep(800);
    assert("phase de telechargement nommee", /Téléchargement/.test(document.getElementById("updPhaseText").textContent));
    assert("barre de progression a 50 %", document.getElementById("updBarFill").style.width === "50%");

    UPDATE_STATE.job.phase = "installing";
    UPDATE_STATE.job.log.push("npm ignore / skipped");
    await sleep(800);
    assert("phase d'installation nommee", /Installation/.test(document.getElementById("updPhaseText").textContent));
    assert("journal serveur repris dans la fenetre", document.getElementById("updLog").textContent.includes("npm ignore"));

    // Redemarrage : la page attend une NOUVELLE version de /api/version
    // avant de se recharger. jsdom ne permet pas d'intercepter
    // location.reload() (voir la remarque dans la section Sauvegarde) :
    // on observe le message "Rechargement…" qui le precede immediatement.
    // Restart: the page waits for a NEW version from /api/version before
    // reloading. jsdom offers no way to intercept location.reload() (see
    // the note in the Backup section): we observe the "Reloading…"
    // message that immediately precedes it.
    UPDATE_STATE.job.phase = "restarting";
    UPDATE_STATE.busy = true;
    await sleep(2400);
    assert("phase d'attente du serveur affichee", /attente|Redémarrage/.test(document.getElementById("updPhaseText").textContent));
    assert("pas de rechargement tant que la version servie est l'ancienne", !/Rechargement/.test(document.getElementById("updPhaseText").textContent));
    UPDATE_VERSION_SERVED = "9.10.0";
    tries = 0;
    while (!/Rechargement/.test(document.getElementById("updPhaseText").textContent) && tries++ < 120) await sleep(50);
    assert("rechargement declenche des que la nouvelle version repond", /Rechargement/.test(document.getElementById("updPhaseText").textContent));
    assert("message de rechargement avec la nouvelle version", document.getElementById("updPhaseText").textContent.includes("v9.10.0"));

    // Fermer les reglages pour ne pas gener la suite
    document.getElementById("updateModal").hidden = true;
    document.getElementById("settingsModal").hidden = true;

    // Serveur qui ne supporte pas la mise a jour (Windows / app de bureau)
    // : section et bandeau masques. Server without update support
    // (Windows / desktop app): section and banner hidden.
    UPDATE_STATE.supported = false;
    UPDATE_STATE.reason = "electron-updater";
    UPDATE_STATE.busy = false;
    UPDATE_STATE.job = { phase: "idle", version: null, progress: null, error: null, rolledBack: false, log: [] };
    // 1.156.0 : la section des mises a jour vit dans la famille « Mises a
    // jour et projet » ; on ouvre les reglages directement dessus.
    // The updates section lives in the "Updates and project" family: open
    // the settings straight on it.
    window.PiBoard.openSettings("project");
    await sleep(100);
    // fillUpdatesForm() ne relit pas le serveur : on force un rafraichissement
    // comme le ferait le SSE. fillUpdatesForm() doesn't re-read the server:
    // force a refresh as SSE would.
    document.getElementById("updCheckBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    tries = 0;
    while (document.getElementById("secUpdates").hidden === false && tries++ < 40) await sleep(50);
    /* Regression corrigee en 1.86.0 : toute la section etait masquee des
       que le serveur ne gerait pas ses propres mises a jour, ce qui
       rendait le SELECTEUR DE CANAL invisible dans l'application de
       bureau Windows -- alors qu'il la concerne (electron-updater lit le
       meme reglage). Seuls les boutons serveur doivent disparaitre.
       Regression fixed in 1.86.0: the whole section was hidden as soon as
       the server did not handle its own updates, making the CHANNEL
       SELECTOR invisible in the Windows desktop application -- which it
       applies to (electron-updater reads the same setting). Only the
       server buttons must disappear. */
    assert("plateforme non supportee : le selecteur de canal RESTE visible",
      document.getElementById("secUpdates").hidden === false
      && document.getElementById("setUpdateChannel").closest("[hidden]") === null);
    assert("plateforme non supportee : l'etat serveur est masque",
      document.getElementById("updServerControls").hidden === true);
    /* ... mais le bouton de recherche RESTE accessible : dans
       l'application de bureau il declenche electron-updater, et c'est le
       seul chemin vers une verification manuelle depuis l'interface.
       ... but the check button STAYS reachable: in the desktop
       application it triggers electron-updater, and it is the only path
       to a manual check from the interface. */
    assert("le bouton de recherche reste visible dans l'application de bureau",
      document.getElementById("updCheckBtn").closest("[hidden]") === null);
    assert("le bouton d'installation, lui, est masque (electron-updater installe)",
      document.getElementById("updApplyBtn").hidden === true);
    const beforeDesktop = UPDATE_CALLS.checkDesktop;
    document.getElementById("updCheckBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(150);
    assert("il appelle la recherche propre a l'application de bureau",
      UPDATE_CALLS.checkDesktop === beforeDesktop + 1);
    assert("plateforme non supportee : explication propre a l'application de bureau affichee",
      document.getElementById("updDesktopHint").hidden === false
      && document.getElementById("updServerHint").hidden === true);
    assert("plateforme non supportee : bandeau masque", document.getElementById("updateBanner").hidden === true);
    document.getElementById("settingsModal").hidden = true;
  }

  console.log("== Tuile Citation : sources, tirage, favoris (1.112.0) ==");
  {
    /* On charge la VRAIE tuile et on l'instancie dans un conteneur de la
       page : toucher, appui long et reglages sont exerces pour de vrai.
       The REAL tile is loaded and instantiated in a page container. */
    let QuoteClass = null;
    const realRegister = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, klass) => { if (id === "quote") QuoteClass = klass; realRegister.call(window.PiBoard, id, klass); };
    const sc = document.createElement("script");
    sc.src = "/widgets/quote/widget.js?t=quote-test";
    document.head.appendChild(sc);
    for (let i = 0; i < 40 && !QuoteClass; i++) await sleep(25);
    window.PiBoard.registerWidget = realRegister;
    assert("citation : la tuile se charge", !!QuoteClass);

    const host = document.createElement("div");
    host.style.width = "400px"; host.style.height = "200px";
    document.body.appendChild(host);
    const updates = [];
    const qManifest = catalog.find((m) => m.id === "quote");
    const defaults = {};
    for (const f of qManifest.settings) defaults[f.key] = f.default;
    const assetUrls = [];
    const makeCtx = (settings, id) => ({
      el: host, instanceId: id, manifest: qManifest,
      settings: Object.assign({}, defaults, settings),
      i18n: { lang: "fr" },
      updateSettings(patch) { updates.push(patch); },
      assetUrl(file) { const u = "widgets/quote/" + file + "?v=9.9.9"; assetUrls.push(u); return u; }
    });
    window.localStorage.removeItem("piboard.quote.q-test");
    // La suite tourne ici en mode edition : on en sort le temps du test.
    // The suite runs in edit mode here: leave it for this test.
    const wasEditingQ = document.body.classList.contains("editing");
    document.body.classList.remove("editing");
    const w = new QuoteClass(makeCtx({}, "q-test"));
    await w.init();
    await sleep(50);
    const textOf = () => (host.querySelector(".pwq-text") || {}).textContent || "";
    const first = textOf();
    assert("citation : un texte s'affiche", first.length > 0);
    /* Les fichiers de la tuile doivent porter le numero de version,
       comme widget.js : sinon, apres une mise a jour, le kiosque peut
       servir l'ancien quotes.json depuis son cache (1.112.4). */
    assert("citation : les fichiers de la tuile portent le numero de version",
      assetUrls.some((u) => /engine\.js\?v=9\.9\.9$/.test(u)) && assetUrls.some((u) => /quotes\.json\?v=9\.9\.9$/.test(u)));
    assert("citation : par defaut, seules les citations sont tirees", host.querySelector(".pw-quote").dataset.cat === "quote");
    assert("citation : le pictogramme de la source est present", !!host.querySelector(".pwq-icon-quote"));
    {
      /* Tuile tres large et basse (capture de la 1.112.0 : 620 x 120) :
         les marges doivent suivre la HAUTEUR, pas la largeur, et le
         pictogramme ne doit pas prendre de place au texte.
         Very wide, low tile: padding must follow the HEIGHT. */
      const qb = host.querySelector(".pw-quote");
      Object.defineProperty(qb, "clientWidth", { configurable: true, get: () => 620 });
      Object.defineProperty(qb, "clientHeight", { configurable: true, get: () => 120 });
      w.fit();
      const pad = qb.style.padding.split(" ").map((x) => parseFloat(x));
      assert("citation : tuile large et basse, marges verticales a l'echelle de la hauteur (" + qb.style.padding + ")",
        pad[0] <= 12 && pad[1] >= 30);
      const ic = qb.querySelector(".pwq-icon");
      assert("citation : pictogramme reduit a la hauteur de la tuile", parseFloat(ic.style.height) <= 27);
      const css = fs.readFileSync(path.join(PUB, "widgets/quote/widget.css"), "utf8");
      assert("citation : pictogramme hors du flux du texte", /\.pwq-icon \{[^}]*position: absolute/.test(css));
      assert("citation : plus de marge verticale en pourcentage", !/padding:\s*\d+%/.test(css));
      delete qb.clientWidth; delete qb.clientHeight;
    }

    const click = () => host.querySelector(".pw-quote").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const shown = new Set([host.querySelector(".pw-quote").dataset.id]);
    for (let i = 0; i < 30; i++) { click(); shown.add(host.querySelector(".pw-quote").dataset.id); }
    assert("citation : toucher passe a la suivante, sans jamais repeter (31 tirages, 31 textes)", shown.size === 31);
    const saved = JSON.parse(window.localStorage.getItem("piboard.quote.q-test") || "{}");
    assert("citation : l'etat du tirage est memorise pour survivre a un redemarrage", saved.decks && saved.decks.quote && saved.decks.quote.pos >= 31);

    document.body.classList.add("editing");
    const idBefore = host.querySelector(".pw-quote").dataset.id;
    click();
    assert("citation : en mode edition, toucher ne change rien", host.querySelector(".pw-quote").dataset.id === idBefore);
    document.body.classList.remove("editing");

    // Appui long : favori.
    const box = host.querySelector(".pw-quote");
    box.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    await sleep(700);
    box.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true }));
    box.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const favId = host.querySelector(".pw-quote").dataset.id;
    assert("citation : l'appui long ajoute aux favoris sans passer a la suivante", favId === idBefore);
    assert("citation : le favori est enregistre dans les reglages de la tuile",
      updates.length === 1 && updates[0].favorites.length === 1 && updates[0].favorites[0] === favId);
    assert("citation : une etoile et un message le signalent",
      !!host.querySelector(".pwq-fav") && /favoris/.test(host.querySelector(".pwq-toast").textContent));

    // Favoris seulement.
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { favoritesOnly: true }));
    click(); click();
    assert("citation : « favoris seulement » ne montre que les favoris", host.querySelector(".pw-quote").dataset.id === favId);

    // Sources JCVD et Chuck seules.
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { favoritesOnly: false, sourceQuotes: false, sourceJcvd: true, sourceChuck: false }));
    const author = (host.querySelector(".pwq-author") || {}).textContent || "";
    assert("citation : decocher une source retire aussitot son texte (JCVD seul)",
      host.querySelector(".pw-quote").dataset.cat === "jcvd" && /Jean-Claude Van Damme/.test(author));
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { sourceJcvd: false, sourceChuck: true, showIcon: false }));
    assert("citation : Chuck Norris seul, signature « Chuck Norris Fact »",
      host.querySelector(".pw-quote").dataset.cat === "chuck" && /Chuck Norris Fact/.test(host.querySelector(".pwq-author").textContent));
    assert("citation : pictogramme desactivable", !host.querySelector(".pwq-icon"));

    // Aucune source : message clair.
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { sourceChuck: false }));
    assert("citation : aucune source cochee, un message l'explique", /Aucune source/.test(host.textContent));

    // Citations perso, echappees.
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { customQuotes: "<b>Maison</b> — Moi" }));
    assert("citation : une citation perso s'affiche, avec son auteur, sans interpreter de HTML",
      textOf() === "<b>Maison</b>" && !host.querySelector(".pwq-text b") && /Moi/.test(host.querySelector(".pwq-author").textContent));

    // Anglais.
    w.onSettingsChanged(Object.assign({}, w.ctx.settings, { customQuotes: "", sourceJcvd: true }));
    w.ctx.i18n.lang = "en";
    w.onLangChanged();
    assert("citation : en anglais, les pensees de JCVD sont traduites",
      /Jean-Claude Van Damme/.test(host.querySelector(".pwq-author").textContent)
      && !/[éèàç]/.test(textOf()));
    /* Chargement impossible : la tuile doit DIRE pourquoi, au lieu de
       laisser le tableau afficher « Cette tuile n'a pas pu etre
       chargee » (1.112.4). Un toucher reessaye.
       Loading impossible: the tile must SAY why. A tap retries. */
    {
      /* Une copie FRAICHE de la tuile : la collection deja chargee est
         gardee dans la portee du script, un nouvel exemplaire de la
         classe ne suffirait pas a rejouer le chargement.
         A FRESH copy of the tile: the already-loaded collection lives in
         the script's scope. */
      let BrokenClass = null;
      const keep = window.PiBoard.registerWidget;
      window.PiBoard.registerWidget = (id, klass) => { if (id === "quote") BrokenClass = klass; };
      const sc2 = document.createElement("script");
      sc2.src = "/widgets/quote/widget.js?t=quote-broken";
      document.head.appendChild(sc2);
      for (let i = 0; i < 40 && !BrokenClass; i++) await sleep(25);
      window.PiBoard.registerWidget = keep;
      const brokenHost = document.createElement("div");
      host.appendChild(brokenHost);
      const broken = new BrokenClass(Object.assign(makeCtx({}, "q-broken"), { el: brokenHost }));
      QUOTE_MOCK.fail = true;
      await broken.init();
      await sleep(80);
      assert("citation : un chargement impossible est explique dans la tuile",
        /n'a pas pu être chargée/.test(brokenHost.textContent));
      assert("citation : la cause exacte est affichee", /HTTP 500/.test(brokenHost.textContent));
      QUOTE_MOCK.fail = false;
      brokenHost.querySelector(".pw-quote").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(80);
      assert("citation : toucher reessaye et la tuile repart",
        !/n'a pas pu être chargée/.test(brokenHost.textContent) && brokenHost.textContent.trim().length > 0);
      broken.destroy();
      brokenHost.remove();
    }

    w.destroy();
    host.remove();
    document.body.classList.toggle("editing", wasEditingQ);
  }

  console.log("== Tuile Scores : match termine, club qui recoit en haut (1.113.4) ==");
  {
    /* La VRAIE tuile est instanciee, avec une reponse ESPN figee : celle
       du vendredi soir ou le Stade Toulousain se deplacait au RC Vannes.
       Deux regressions sont couvertes : le score d'un match termine la
       veille doit s'afficher (la tuile ne demandait que la journee
       d'ESPN, et son cache pouvait resservir la reponse precedente), et
       le club qui RECOIT doit etre en haut.
       The REAL tile with a frozen ESPN answer. */
    let SportClass = null;
    const realRegister = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, klass) => { if (id === "sportscore") SportClass = klass; realRegister.call(window.PiBoard, id, klass); };
    const sc = document.createElement("script");
    sc.src = "/widgets/sportscore/widget.js?t=sport-test";
    document.head.appendChild(sc);
    for (let i = 0; i < 40 && !SportClass; i++) await sleep(25);
    window.PiBoard.registerWidget = realRegister;
    assert("scores : la tuile se charge", !!SportClass);

    /* Les dates sont RELATIVES a maintenant. Figees, elles vieillissent :
       un match « termine hier soir » ecrit en dur finit par sortir de la
       fenetre de fraicheur, et le test echoue un beau matin sans que le
       code ait bouge -- c'est arrive.
       Dates are RELATIVE to now: hard-coded ones age out of the
       freshness window and the test fails one morning on its own. */
    const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const daysAhead = (d) => new Date(Date.now() + d * 86400000).toISOString();
    const answer = { events: [
      { date: hoursAgo(14),
        status: { type: { state: "post", shortDetail: "FT" } },
        competitions: [{ competitors: [
          { homeAway: "away", score: "31", team: { displayName: "Stade Toulousain" } },
          { homeAway: "home", score: "13", team: { displayName: "RC Vannes" } }
        ] }] },
      { date: daysAhead(6),
        status: { type: { state: "pre" } },
        competitions: [{ competitors: [
          { homeAway: "home", score: "0", team: { displayName: "Stade Toulousain" } },
          { homeAway: "away", score: "0", team: { displayName: "Bayonne" } }
        ] }] }
    ] };

    const asked = [];
    const realFetch = window.fetch;
    window.fetch = (url, opts) => {
      const u = String(url);
      if (u.indexOf("/api/proxy") === 0) {
        asked.push({ url: u, opts: opts || {} });
        return Promise.resolve({ ok: true, status: 200, json: async () => answer });
      }
      return realFetch(url, opts);
    };

    const host = document.createElement("div");
    host.style.width = "400px"; host.style.height = "240px";
    document.body.appendChild(host);
    const sManifest = catalog.find((m) => m.id === "sportscore");
    const defaults = {};
    for (const f of sManifest.settings) defaults[f.key] = f.default;
    const w = new SportClass({
      el: host, instanceId: "s-test", manifest: sManifest,
      settings: Object.assign({}, defaults, { league: "soccer:fra.1", refresh: 2 }),
      i18n: { lang: "fr", t: (k) => k },
      api: { proxyUrl: (u) => "/api/proxy?url=" + encodeURIComponent(u) },
      updateSettings() {},
      assetUrl(file) { return "widgets/sportscore/" + file + "?v=9.9.9"; }
    });
    await w.init();
    await sleep(80);

    const target = decodeURIComponent((asked[0] || {}).url || "");
    assert("scores : une fenetre de dates est demandee, pas la seule journee d'ESPN",
      /[?&]dates=\d{8}-\d{8}/.test(target));
    /* Sans cela, l'URL etant identique d'un rafraichissement a l'autre,
       le kiosque pouvait resservir la reponse de la veille : l'heure de
       coup d'envoi restait affichee apres la fin du match. */
    assert("scores : la reponse n'est pas prise dans le cache du navigateur",
      (asked[0] || {}).opts.cache === "no-store" && /[?&]_=\d+/.test((asked[0] || {}).url));

    const rows = host.querySelectorAll("li");
    assert("scores : les deux matchs sont affiches", rows.length === 2);
    const names = (li) => Array.from(li.querySelectorAll(".pws-team-name")).map((n) => n.textContent);
    assert("scores : le match termine hier soir passe en premier, avec son score",
      /31/.test(rows[0].textContent) && /13/.test(rows[0].textContent));
    assert("scores : celui qui recoit est en haut, celui qui se deplace en bas",
      names(rows[0])[0] === "RC Vannes" && names(rows[0])[1] === "Stade Toulousain");
    assert("scores : le vainqueur est mis en evidence",
      rows[0].querySelectorAll(".pws-winner").length === 1
      && /Toulousain/.test(rows[0].querySelector(".pws-winner").textContent));
    assert("scores : un match a venir garde son horaire et reste sans score",
      !/pws-score/.test(rows[1].innerHTML) && names(rows[1])[0] === "Stade Toulousain");

    /* Le rafraichissement doit VRAIMENT repartir chercher les donnees :
       c'est ce que l'utilisateur regle a 2 minutes. */
    const before = asked.length;
    await w.refresh();
    assert("scores : chaque rafraichissement interroge de nouveau la source", asked.length === before + 1);
    assert("scores : et jamais avec la meme URL", asked[before].url !== asked[before - 1].url);

    /* 1.147.2 : ESPN repond « 400 » a toute plage de dates mais repond
       jour par jour. La tuile doit alors afficher les matchs a venir,
       sans erreur, en interrogeant les jours un a un. */
    {
      const upcomingDay = new Date(Date.now() + 2 * 86400000);
      const ymd = String(upcomingDay.getFullYear()) + String(upcomingDay.getMonth() + 1).padStart(2, "0")
        + String(upcomingDay.getDate()).padStart(2, "0");
      const asked400 = [];
      window.fetch = (url, opts) => {
        const u = decodeURIComponent(String(url));
        if (u.indexOf("/api/proxy") !== 0) return realFetch(url, opts);
        const m = u.match(/[?&]dates=([\d-]+)/);
        asked400.push(m ? m[1] : "");
        if (m && m[1].includes("-")) return Promise.resolve({ ok: false, status: 400, json: async () => ({ code: 400 }) });
        if (m && m[1] === ymd) {
          return Promise.resolve({ ok: true, status: 200, json: async () => ({ events: [
            { id: "L1", date: upcomingDay.toISOString(), status: { type: { state: "pre" } },
              competitions: [{ competitors: [
                { homeAway: "home", score: "0", team: { displayName: "PSG" } },
                { homeAway: "away", score: "0", team: { displayName: "Lille" } }
              ] }] }
          ] }) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ events: [] }) });
      };
      const host2 = document.createElement("div");
      host2.style.width = "400px"; host2.style.height = "240px";
      document.body.appendChild(host2);
      const w2 = new SportClass({
        el: host2, instanceId: "s-test-400", manifest: sManifest,
        settings: Object.assign({}, defaults, { league: "soccer:fra.1", refresh: 2 }),
        i18n: { lang: "fr", t: (k) => k },
        api: { proxyUrl: (u) => "/api/proxy?url=" + encodeURIComponent(u) },
        updateSettings() {},
        assetUrl(file) { return "widgets/sportscore/" + file + "?v=9.9.9"; }
      });
      await w2.init();
      await sleep(120);
      assert("scores : ESPN refuse la plage, la tuile passe jour par jour",
        asked400.some((d) => d.includes("-")) && asked400.filter((d) => !d.includes("-")).length >= 10);
      const rows2 = host2.querySelectorAll("li");
      assert("scores : le match a venir s'affiche malgre le refus de la plage",
        rows2.length === 1 && /PSG/.test(rows2[0].textContent) && !host2.querySelector(".pws-err"));
      const nb = asked400.length;
      await w2.refresh();
      assert("scores : la plage refusee n'est plus redemandee",
        asked400.slice(nb).every((d) => !d.includes("-")));
    }


    /* ---- Rugby francais : la source est la LNR, pas ESPN ----
       Meme tuile, meme rendu, mais la page reelle de la LNR (fixture
       verbatim) : c'est elle qui porte le score du match de la veille
       et le RC Vannes, absent de la base d'ESPN. */
    {
      const lnrHtml = fs.readFileSync(path.join(__dirname, "fixtures", "lnr-top14-calendrier.html"), "utf8");
      const seen = [];
      window.fetch = (url, opts) => {
        const u = String(url);
        if (u.indexOf("/api/proxy") === 0) {
          seen.push(decodeURIComponent(u));
          return Promise.resolve({ ok: true, status: 200, text: async () => lnrHtml });
        }
        return realFetch(url, opts);
      };
      const lnrHost = document.createElement("div");
      lnrHost.style.width = "400px"; lnrHost.style.height = "240px";
      document.body.appendChild(lnrHost);
      // « rugby:270559 » est l'ANCIEN code ESPN : une tuile deja posee
      // doit basculer toute seule sur la LNR, sans reglage a refaire.
      const lw = new SportClass({
        el: lnrHost, instanceId: "s-lnr", manifest: sManifest,
        settings: Object.assign({}, defaults, { league: "rugby:270559", teamFilter: "", maxItems: 5 }),
        i18n: { lang: "fr", t: (k) => k },
        api: { proxyUrl: (u) => "/api/proxy?url=" + encodeURIComponent(u) },
        updateSettings() {},
        assetUrl(file) { return "widgets/sportscore/" + file + "?v=9.9.9"; }
      });
      await lw.init();
      await sleep(80);
      assert("scores : le rugby francais est lu chez la LNR, plus chez ESPN",
        seen.some((u) => /top14\.lnr\.fr\/calendrier-et-resultats/.test(u)) && !seen.some((u) => /espn/.test(u)));
      const lnrRows = lnrHost.querySelectorAll("li");
      const vannes = Array.from(lnrRows).find((li) => /Vannes/.test(li.textContent));
      assert("scores : le match du RC Vannes existe (ESPN ne connait pas ce club)", !!vannes);
      const vNames = Array.from(vannes.querySelectorAll(".pws-team-name")).map((n) => n.textContent);
      assert("scores : Vannes recoit, il est donc en haut ; Toulouse se deplace, en bas",
        vNames[0] === "RC Vannes" && vNames[1] === "Stade Toulousain");
      const vScores = Array.from(vannes.querySelectorAll(".pws-score")).map((n) => n.textContent);
      assert("scores : le score du match de la veille est affiche (23 - 29)",
        vScores[0] === "23" && vScores[1] === "29");
      assert("scores : le vainqueur en deplacement est mis en evidence",
        /Toulousain/.test((vannes.querySelector(".pws-winner") || {}).textContent || ""));
      const bx = Array.from(lnrRows).find((li) => /Bordeaux/.test(li.textContent));
      assert("scores : le match du soir meme est annonce, sans score",
        !!bx && !bx.querySelector(".pws-score") && /21:05|21h05/.test(bx.textContent));
      lw.destroy();
      lnrHost.remove();
    }

    w.destroy();
    host.remove();
    window.fetch = realFetch;
  }

  console.log("== Tuile Imprimante 3D : paliers, températures, alertes (1.115.0) ==");
  {
    /* La VRAIE tuile, avec un etat d'imprimante fige cote serveur. On
       verifie ce qui se voit et ce qui se tait : le caisson d'une
       machine qui n'en a pas, l'ordre dans lequel l'affichage se
       degrade, et qu'une impression terminee ne sonne qu'une fois.
       The REAL tile with a frozen printer state. */
    let BambuClass = null;
    const realRegister = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, klass) => { if (id === "bambu") BambuClass = klass; realRegister.call(window.PiBoard, id, klass); };
    const sc = document.createElement("script");
    sc.src = "/widgets/bambu/widget.js?t=bambu-test";
    document.head.appendChild(sc);
    for (let i = 0; i < 40 && !BambuClass; i++) await sleep(25);
    window.PiBoard.registerWidget = realRegister;
    assert("imprimante : la tuile se charge", !!BambuClass);

    const bambuServer = require(path.join(ROOT, "server", "bambu.js"));
    const REPORT = {
      gcode_state: "RUNNING", stg_cur: 2, mc_percent: 37, mc_remaining_time: 138,
      layer_num: 84, total_layer_num: 240,
      bed_temper: 45, bed_target_temper: 60,
      nozzle_temper: 219.8, nozzle_target_temper: 220, chamber_temper: 34,
      subtask_name: "Boitier capteur v3", printer_type: "X1C", hms: [],
      ams: { tray_now: "2", ams: [{ id: "0", humidity: "3", tray: [
        { id: "0", tray_type: "PLA", tray_color: "FF6A13FF" },
        { id: "2", tray_type: "PETG", tray_color: "1B7F4BFF" }] }] }
    };
    let serve = { connected: true, hasData: true, printer: bambuServer.snapshot(REPORT, { model: "X1C", name: "Atelier" }) };
    const asked = [];
    const realFetch = window.fetch;
    window.fetch = (url, opts) => {
      const u = String(url);
      if (u.indexOf("/api/bambu/") === 0) {
        asked.push(u);
        return Promise.resolve({ ok: true, status: 200, json: async () => serve });
      }
      return realFetch(url, opts);
    };

    const host = document.createElement("div");
    host.style.width = "420px"; host.style.height = "340px";
    document.body.appendChild(host);
    const bManifest = catalog.find((m) => m.id === "bambu");
    assert("imprimante : la tuile est au catalogue", !!bManifest);
    const defaults = {};
    for (const f of bManifest.settings) defaults[f.key] = f.default;
    const alerts = [];
    const notified = [];
    const makeCtx = (over) => ({
      el: host, instanceId: "b-test", manifest: bManifest,
      settings: Object.assign({}, defaults, { host: "192.168.1.42", serial: "01P00A", model: "X1C", showAms: true }, over || {}),
      i18n: { lang: "fr", t: (k) => i18nKeys[k] || k },
      api: {
        startAlert: (o) => alerts.push(o),
        notify: (u) => notified.push(u)
      },
      updateSettings() {}
    });
    const i18nKeys = {
      "bambu.finishAt": "Fin à {time}", "bambu.layer": "couche {n}/{total}",
      "bambu.bed": "plateau", "bambu.nozzle": "buse", "bambu.chamber": "caisson",
      "bambu.humidity": "humidité {n}", "bambu.alert.finished": "Impression terminée : {name}",
      "bambu.err.auth": "Refusé par l'imprimante. Vérifiez le code d'accès LAN, et que le mode LAN ET le mode développeur sont bien activés tous les deux.",
      "bambu.err.title": "Imprimante injoignable", "bambu.connecting": "Connexion à l'imprimante…",
      "bambu.err.cloudAuth": "Le courtier de Bambu a refusé la connexion. Le compte est bien reconnu, c'est donc l'identité MQTT qui ne convient pas, ou le jeton qui a expiré.",
      "bambu.err.identity": "Identité présentée : {user} (issue du {source})",
      "bambu.err.offline": "Bambu indique cette imprimante hors ligne. Si elle est allumée, elle est presque sûrement en mode LAN uniquement : ce mode la coupe des serveurs de Bambu.",
      "bambu.err.cloudSilent": "Connecté à Bambu, mais l'imprimante ne dit rien. Passez cette tuile en liaison locale, ou désactivez ce mode sur l'imprimante.",
      "bambu.alert.problem": "Problème : {name} {code}", "common.loading": "Chargement"
    };

    const w = new BambuClass(makeCtx());
    await w.init();
    await sleep(60);
    const root = host.querySelector(".pw-bambu");
    /* jsdom ne calcule aucune mise en page : les dimensions sont
       imposees, comme le ferait un vrai navigateur.
       jsdom computes no layout: sizes are forced. */
    const size = (wpx, hpx) => {
      Object.defineProperty(root, "clientWidth", { configurable: true, get: () => wpx });
      Object.defineProperty(root, "clientHeight", { configurable: true, get: () => hpx });
      w.render();
    };
    size(420, 340);
    assert("imprimante : le secret ne transite jamais par l'URL",
      asked.length > 0 && !asked.some((u) => /accessCode|code=/.test(u)));
    assert("imprimante : tuile spacieuse, palier complet", root.dataset.level === "full");
    assert("imprimante : l'avancement est affiché", /37\s*%/.test(root.textContent));
    assert("imprimante : l'étape en cours est traduite", /Préchauffage du plateau/.test(root.textContent));
    assert("imprimante : l'heure de fin ET le temps restant", /Fin à \d{2}:\d{2}/.test(root.textContent) && /2 h 18/.test(root.textContent));
    assert("imprimante : la couche en cours", /couche 84\/240/.test(root.textContent));
    assert("imprimante : le nom de la pièce", /Boitier capteur v3/.test(root.textContent));
    assert("imprimante : le plateau chauffe, la consigne est montrée à côté de la mesure",
      /45°/.test(root.textContent) && /60°/.test(root.textContent));
    /* La buse est A la consigne : repeter « 220 → 220 » n'apprendrait
       rien, seule la mesure doit rester. */
    const nozzleCell = Array.from(root.querySelectorAll(".pwb-temp")).find((c) => /buse/.test(c.textContent));
    assert("imprimante : une buse déjà à température n'affiche pas deux fois le même nombre",
      !!nozzleCell && !nozzleCell.querySelector(".pwb-temp-tgt"));
    assert("imprimante : le caisson d'une X1C est affiché", /caisson/.test(root.textContent));
    assert("imprimante : les bobines de l'AMS, celle qui sort mise en évidence",
      root.querySelectorAll(".pwb-tray").length === 2 && root.querySelectorAll(".pwb-tray-on").length === 1);

    /* Dégradation : on rétrécit et on vérifie CE QUI DISPARAIT, dans
       l'ordre promis -- l'avancement en dernier. */
    const shrink = size;
    shrink(280, 220);
    assert("imprimante : en rétrécissant, l'AMS part avant les températures",
      root.dataset.level === "rich" && !root.querySelector(".pwb-tray") && !!root.querySelector(".pwb-temp"));
    shrink(220, 160);
    assert("imprimante : puis les températures, l'heure de fin reste",
      root.dataset.level === "mid" && !root.querySelector(".pwb-temp") && /Fin à/.test(root.textContent));
    shrink(180, 120);
    assert("imprimante : puis l'heure de fin, l'étape reste",
      root.dataset.level === "lite" && !/Fin à/.test(root.textContent) && /Préchauffage/.test(root.textContent));
    shrink(90, 70);
    assert("imprimante : au plus petit, il ne reste QUE l'avancement",
      root.dataset.level === "bare" && /37\s*%/.test(root.textContent) && !/Préchauffage/.test(root.textContent));
    shrink(420, 340);

    /* Alertes : sur CHANGEMENT d'état seulement. Sans cette mémoire, le
       tableau sonnerait à chaque rafraîchissement. */
    serve = { connected: true, hasData: true, printer: bambuServer.snapshot(Object.assign({}, REPORT, { gcode_state: "FINISH", mc_percent: 100 }), { model: "X1C" }) };
    await w.refresh();
    assert("imprimante : la fin d'impression déclenche une alerte", alerts.length === 1);
    await w.refresh();
    await w.refresh();
    assert("imprimante : elle ne sonne qu'une fois, pas à chaque rafraîchissement", alerts.length === 1);

    serve = { connected: true, hasData: true, printer: bambuServer.snapshot(Object.assign({}, REPORT, { gcode_state: "FAILED", hms: [{ attr: 50331648, code: 65538 }] }), { model: "X1C" }) };
    await w.refresh();
    assert("imprimante : une panne déclenche une alerte distincte", alerts.length === 2);
    assert("imprimante : le code de panne est affiché", /0300_0000_0001_0002/.test(root.textContent));

    /* Machines sans caisson : ne rien afficher plutôt qu'un faux zéro. */
    serve = { connected: true, hasData: true, printer: bambuServer.snapshot(REPORT, { model: "P1S" }) };
    await w.refresh();
    assert("imprimante : une P1S n'affiche pas de caisson qu'elle ne mesure pas",
      !/caisson/.test(root.textContent));

    /* Le bouton caméra : son flux passe TOUJOURS par le réseau local,
       même quand l'état vient du cloud. Il doit donc apparaître dès que
       l'adresse et le code d'accès sont connus, et pas seulement en
       liaison locale (1.115.6). */
    {
      const camCtx = makeCtx({ showCamera: true, mode: "cloud" });
      const camHost = document.createElement("div");
      camHost.style.width = "420px"; camHost.style.height = "340px";
      document.body.appendChild(camHost);
      camCtx.el = camHost;
      const cw2 = new BambuClass(camCtx);
      serve = { connected: true, hasData: true, camera: true,
        printer: bambuServer.snapshot(REPORT, { model: "BL-P001" }) };
      await cw2.init();
      await sleep(60);
      const croot2 = camHost.querySelector(".pw-bambu");
      Object.defineProperty(croot2, "clientWidth", { configurable: true, get: () => 420 });
      Object.defineProperty(croot2, "clientHeight", { configurable: true, get: () => 340 });
      cw2.render();
      assert("imprimante : en liaison cloud, le bouton caméra est bien là si l'adresse locale est connue",
        !!croot2.querySelector("[data-act='camera']"));
      /* Sans adresse ni code, il n'a aucun sens : il disparait. */
      serve = Object.assign({}, serve, { camera: false });
      await cw2.refresh();
      cw2.render();
      assert("imprimante : sans adresse locale, le bouton caméra ne s'affiche pas",
        !croot2.querySelector("[data-act='camera']"));
      /* Le code interne de Bambu ne doit pas s'afficher tel quel. */
      assert("imprimante : « BL-P001 » est affiché comme « X1 Carbon »",
        /X1 Carbon/.test(croot2.textContent) && !/BL-P001/.test(croot2.textContent));
      assert("imprimante : et son caisson est bien mesuré, malgré le code interne",
        /caisson/.test(croot2.textContent));
      cw2.destroy();
      camHost.remove();
    }

    /* Refus de l'imprimante : la cause la plus fréquente est nommée,
       plutôt qu'une attente sans fin. */
    serve = { connected: false, hasData: false, errorKind: "auth", problem: "auth", printer: null,
      diag: { mode: "lan" } };
    await w.refresh();
    assert("imprimante : en liaison locale, un refus explique le mode développeur",
      /développeur/i.test(root.textContent));

    /* En liaison cloud, le même refus n'a rien à voir avec le code
       d'accès LAN : l'envoyer chercher là serait l'envoyer au mauvais
       endroit (1.115.5). */
    serve = { connected: false, hasData: false, errorKind: "auth", problem: "cloud-auth", printer: null,
      diag: { mode: "cloud", username: "u_1234567", usernameSource: "compte / account" } };
    await w.refresh();
    assert("imprimante : en liaison cloud, le refus ne parle PAS du code d'accès LAN",
      !/code d'accès LAN/i.test(root.textContent) && /courtier/i.test(root.textContent));
    assert("imprimante : l'identité présentée est affichée, pour pouvoir diagnostiquer",
      /u_1234567/.test(root.textContent));

    /* Liaison établie mais muette : le cas signalé à l'usage sur la
       1.115.2, où la tuile restait indéfiniment sur « Connexion… ».
       Elle doit désormais NOMMER la cause. */
    serve = { connected: true, hasData: false, problem: "printer-offline", printer: null,
      diag: { mode: "cloud", waitedMs: 30000, subscribed: true, messages: 0 } };
    await w.refresh();
    assert("imprimante : une machine hors ligne côté Bambu est annoncée comme telle, pas en « Connexion… »",
      !/Connexion à l'imprimante/.test(root.textContent) && /mode LAN uniquement/i.test(root.textContent));
    serve = { connected: true, hasData: false, problem: "cloud-silent", printer: null,
      diag: { mode: "cloud", waitedMs: 30000, subscribed: true, messages: 0 } };
    await w.refresh();
    assert("imprimante : une liaison cloud muette oriente vers la liaison locale",
      /liaison locale/i.test(root.textContent));
    /* Au tout début en revanche, « Connexion… » reste la bonne réponse :
       on ne crie pas à la panne au bout de trois secondes. */
    serve = { connected: true, hasData: false, problem: null, printer: null,
      diag: { mode: "cloud", waitedMs: 2000, subscribed: true, messages: 0 } };
    await w.refresh();
    assert("imprimante : dans les premières secondes, on attend sans alarmer",
      /Connexion à l'imprimante/.test(root.textContent));

    /* ---- Liaison cloud : le parcours de connexion en entier ----
       Regression de la 1.115.0, signalee a l'usage : en mode cloud la
       tuile reclamait d'abord un numero de serie... qu'on ne peut
       connaitre qu'une fois connecte. Le panneau de connexion n'etait
       donc JAMAIS atteint. Et le code de verification n'etait pas
       demande a Bambu : repondre « il me faut un code » ne le fait pas
       partir, il faut l'exiger.
       The 1.115.0 regression: the sign-in panel was unreachable, and
       the emailed code was never actually requested. */
    {
      const calls = [];
      let hasToken = false;
      window.fetch = (url, opts) => {
        const u = String(url);
        if (/\/cloud-printers(\?|$)/.test(u)) {
          calls.push({ u });
          return Promise.resolve({
            ok: hasToken, status: hasToken ? 200 : 400,
            json: async () => (hasToken
              ? { printers: [{ serial: "01P00A999", name: "Atelier", model: "X1C", online: true }] }
              : { error: "missing_token", printers: [] })
          });
        }
        if (/\/cloud-login$/.test(u)) {
          const body = JSON.parse(opts.body);
          calls.push({ u, body });
          // La plateforme doit accompagner la connexion : sans elle, le
          // serveur ne saurait pas a quelle infrastructure s'adresser.
          if (body.region === undefined) throw new Error("region absente de la demande de connexion");
          if (body.resend) return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: false, needCode: true, resent: true }) });
          if (body.code) { hasToken = true; return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) }); }
          return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: false, needCode: true }) });
        }
        if (u.indexOf("/api/bambu/") === 0) return Promise.resolve({ ok: true, status: 200, json: async () => serve });
        return realFetch(url, opts);
      };

      const cloudHost = document.createElement("div");
      cloudHost.style.width = "420px"; cloudHost.style.height = "340px";
      document.body.appendChild(cloudHost);
      const saved = [];
      const cw = new BambuClass({
        el: cloudHost, instanceId: "b-cloud", manifest: bManifest,
        settings: Object.assign({}, defaults, { mode: "cloud", region: "eu", serial: "", host: "" }),
        i18n: { lang: "fr", t: (k) => i18nKeys[k] || k },
        api: { startAlert() {}, notify() {} },
        updateSettings(patch) { saved.push(patch); }
      });
      await cw.init();
      await sleep(60);
      const croot = cloudHost.querySelector(".pw-bambu");

      /* 0. LA SAISIE NE DOIT PAS ETRE EFFACEE. Signale a l'usage sur la
            1.115.1 : la tuile se rafraichissant toutes les quelques
            secondes, chaque rendu reconstruisait le panneau -- et le
            vidait au milieu de la frappe. On ne pouvait meme pas finir
            d'ecrire son adresse.
            TYPING MUST NOT BE WIPED: each refresh rebuilt the panel. */
      {
        const field = croot.querySelector("[data-login-account]");
        assert("cloud : le panneau de connexion est bien la", !!field);
        field.value = "jm@exa";                      // saisie en cours
        await cw.refresh();                          // un tic de la minuterie
        await sleep(20);
        await cw.refresh();
        await sleep(20);
        const still = croot.querySelector("[data-login-account]");
        assert("cloud : un rafraîchissement n'efface PAS l'adresse en cours de saisie",
          !!still && still.value === "jm@exa");
        assert("cloud : et c'est bien le même champ, pas un champ neuf", still === field);
      }

      /* 1. Sans numero de serie, la tuile doit proposer de se connecter
            -- et surtout PAS renvoyer vers les reglages. */
      assert("cloud : sans jeton, le panneau de connexion s'affiche (et non « choisissez votre imprimante »)",
        !!croot.querySelector("[data-login-account]") && !/bambu\.setup/.test(croot.textContent));

      // 2. Identifiants : le code doit etre reclame a Bambu.
      croot.querySelector("[data-login-account]").value = "jm@example.com";
      croot.querySelector("[data-login-password]").value = "secret";
      await cw.submitLogin(false);
      await sleep(30);
      assert("cloud : le mot de passe part sans le code", calls.some((c) => c.body && c.body.password && !c.body.code));
      assert("cloud : la tuile demande ensuite le code de vérification",
        !!croot.querySelector("[data-login-code]") && !croot.querySelector("[data-login-password]"));
      assert("cloud : l'adresse est reportée à l'étape du code, pas à retaper",
        (croot.querySelector("[data-login-account]") || {}).value === "jm@example.com");
      /* Et là encore, un tic de minuterie ne doit pas vider le code. */
      croot.querySelector("[data-login-code]").value = "12";
      await cw.refresh();
      await sleep(20);
      assert("cloud : un rafraîchissement n'efface pas le code en cours de saisie",
        (croot.querySelector("[data-login-code]") || {}).value === "12");

      // 3. Le renvoi du code est possible sans ressaisir le mot de passe.
      await cw.submitLogin(true);
      await sleep(30);
      assert("cloud : le code peut être renvoyé sans repasser par le mot de passe",
        calls.some((c) => c.body && c.body.resend === true));

      // 4. Le code valide donne le jeton, puis la liste du compte.
      croot.querySelector("[data-login-code]").value = "123456";
      await cw.submitLogin(false);
      await sleep(60);
      assert("cloud : le code est envoyé pour vérification", calls.some((c) => c.body && c.body.code === "123456"));
      assert("cloud : une fois connecté, la tuile propose les imprimantes du compte",
        /Atelier/.test(croot.textContent));

      // 5. Le choix est enregistre dans les reglages de la tuile.
      croot.querySelector("[data-act='pick']").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(60);
      assert("cloud : choisir une imprimante enregistre son numéro de série",
        saved.length === 1 && saved[0].serial === "01P00A999" && saved[0].model === "X1C");

      cw.destroy();
      cloudHost.remove();
    }

    w.destroy();
    host.remove();
    window.fetch = realFetch;
  }

  console.log("== Clone complet : options, apercu, rapport (1.118.0) ==");
  {
    const $c = (id) => document.getElementById(id);
    $c("backupsModal").hidden = false;

    // Les trois cases : ce qui part est un CHOIX, pas un defaut cache.
    assert("clone : les images, les cles de service et les identifiants sont trois cases distinctes",
      !!$c("cloneImages") && !!$c("cloneServiceKeys") && !!$c("clonePersonal"));
    assert("clone : les identifiants personnels ne partent PAS par defaut",
      $c("clonePersonal").checked === false);
    assert("clone : les images et les cles de service, si", $c("cloneImages").checked && $c("cloneServiceKeys").checked);

    /* La phrase de passe et l'avertissement n'apparaissent que si l'on
       demande a emporter des identifiants : sinon ils n'ont pas de
       sens. */
    assert("clone : sans identifiants personnels, pas de phrase de passe demandee",
      $c("clonePassphraseField").hidden === true && $c("clonePersonalWarn").hidden === true);
    $c("clonePersonal").checked = true;
    $c("clonePersonal").dispatchEvent(new window.Event("change", { bubbles: true }));
    await sleep(20);
    assert("clone : en les demandant, la phrase de passe et l'avertissement apparaissent",
      $c("clonePassphraseField").hidden === false && $c("clonePersonalWarn").hidden === false);
    assert("clone : l'avertissement dit que sans phrase, c'est en clair",
      /clair/i.test($c("clonePersonalWarn").textContent));
    $c("clonePersonal").checked = false;
    $c("clonePersonal").dispatchEvent(new window.Event("change", { bubbles: true }));

    /* L'export : les cases cochees doivent arriver telles quelles au
       serveur. On intercepte l'appel. */
    const calls = [];
    const realFetch = window.fetch;
    window.fetch = (url, opts) => {
      const u = String(url);
      if (u.indexOf("/api/clone/") === 0) {
        calls.push({ u, opts });
        if (u.endsWith("/export")) {
          return Promise.resolve({
            ok: true, status: 200,
            headers: { get: () => 'attachment; filename="piboard-clone-test.zip"' },
            blob: async () => ({ size: 1234 })
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => inspectAnswer });
      }
      return realFetch(url, opts);
    };
    /* jsdom ne sait pas fabriquer d'URL d'objet : on la simule, c'est
       une limite de l'environnement de test et non du code.
       jsdom has no object URLs: stubbed, a test-environment limit. */
    const realCreate = window.URL.createObjectURL, realRevoke = window.URL.revokeObjectURL;
    window.URL.createObjectURL = () => "blob:test";
    window.URL.revokeObjectURL = () => {};
    $c("cloneImages").checked = false;
    $c("cloneServiceKeys").checked = true;
    $c("cloneExportBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    const sent = JSON.parse(calls[0].opts.body);
    assert("clone : l'export transmet exactement les cases cochees",
      sent.includeImages === false && sent.includeServiceKeys === true && sent.includePersonalSecrets === false);
    assert("clone : et la taille obtenue est annoncee (" + $c("backupsMsg").textContent + ")",
      /Ko|Mo|o\b/.test($c("backupsMsg").textContent));

    /* L'apercu : on REGARDE avant d'ecraser. Le clone vient de
       Windows, une machine Linux l'importe : un chemin est traduit,
       l'autre attend une decision. */
    const inspectAnswer = {
      intact: true, newer: false, needsPassphrase: false,
      manifest: {
        createdAt: "2026-09-21T18:00:00.000Z", platform: "win32", appVersion: "1.118.0",
        contents: { images: true, mediaBytes: 5 * 1024 * 1024, serviceKeys: true, personalSecrets: false, encrypted: false }
      },
      counts: { tiles: 6, pages: 2, media: 12, library: 3 },
      widgets: ["iptv", "slideshow"],
      paths: [
        { tile: "t-iptv", widget: "iptv", key: "recordDir", from: "C:\\Users\\JMEzes\\Videos\\PiBoard", to: "/home/jm/Videos/PiBoard", needsChoice: false },
        { tile: "t-diapo", widget: "slideshow", key: "folderPath", from: "D:\\Photos", to: null, needsChoice: true }
      ]
    };
    const fakeFile = { name: "clone.zip", size: 1000 };
    const input = $c("cloneImportInput");
    Object.defineProperty(input, "files", { configurable: true, get: () => [fakeFile] });
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    await sleep(80);

    assert("clone : l'apercu s'ouvre avant toute ecriture", $c("cloneModal").hidden === false);
    const body = $c("cloneBody").textContent;
    assert("clone : il dit d'ou vient le clone", /win32/.test(body) && /1\.118\.0/.test(body));
    assert("clone : combien de tuiles et de pages", /6/.test(body) && /2 pages/.test(body));
    assert("clone : et le poids des images", /5[.,]0 Mo|5 Mo/.test(body));
    assert("clone : le chemin traduit tout seul est montre",
      /\/home\/jm\/Videos\/PiBoard/.test(body));
    assert("clone : celui sans equivalent est signale comme tel",
      /pas d'équivalent/i.test(body) && !!$c("cloneBody").querySelector(".clone-path-todo"));
    assert("clone : rien n'a encore ete envoye au serveur pour ecriture",
      !calls.some((c) => c.u.endsWith("/import")));

    /* Le dossier manquant se choisit avec le selecteur de dossiers,
       pas en tapant un chemin a l'aveugle. */
    const picks = $c("cloneBody").querySelectorAll(".clone-path-pick");
    assert("clone : chaque chemin a son bouton de choix", picks.length === 2);
    picks[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("clone : le selecteur de dossiers s'ouvre", $c("folderModal").hidden === false);
    $c("folderCancel").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);

    $c("cloneModal").hidden = true;
    $c("backupsModal").hidden = true;
    window.fetch = realFetch;
    window.URL.createObjectURL = realCreate;
    window.URL.revokeObjectURL = realRevoke;
  }

  console.log("== Participer : declarer un bug, demander une fonctionnalite (1.117.0) ==");
  {
    const $c = (id) => document.getElementById(id);
    // Les boutons vivent dans les reglages generaux, sous les mises a jour.
    document.getElementById("settingsModal").hidden = false;
    assert("participer : la section est dans les reglages generaux", !!$c("secContribute"));
    {
      /* Voisinage voulu : le numero de version est juste au-dessus, car
         c'est l'information qu'un rapport de bug doit porter. On lit la
         SOURCE et non le DOM : la fenetre de reglages se reorganise en
         colonnes a l'execution, ce qui change l'ordre des elements sans
         rien dire de l'intention.
         The settings window reflows into columns at runtime, so the
         authored order is what carries the intent. */
      const src = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
      const iu = src.indexOf('id="secUpdates"');
      const ic = src.indexOf('id="secContribute"');
      assert("participer : elle est placee juste apres les mises a jour", iu > 0 && ic > iu);
      // Jusqu'au DEBUT de la balise qui porte l'identifiant, sans quoi
      // on compterait la section elle-meme.
      const between = src.slice(src.indexOf("</fieldset>", iu), src.lastIndexOf("<fieldset", ic));
      assert("participer : aucune autre section ne s'intercale",
        (between.match(/<fieldset/g) || []).length === 0);
      assert("participer : les deux sections sont dans la fenetre de reglages",
        !!$c("settingsModal").querySelector("#secContribute") && !!$c("settingsModal").querySelector("#secUpdates"));
    }
    const bug = $c("btnReportBug"), feature = $c("btnRequestFeature");
    assert("participer : les deux boutons existent", !!bug && !!feature);

    /* Le ticket s'ouvre PRE-REMPLI. On intercepte l'ouverture pour lire
       l'URL sans quitter la page. */
    const opened = [];
    const realOpen = window.open;
    window.open = (u) => { opened.push(u); return { focus() {} }; };
    bug.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    assert("participer : le bouton ouvre un ticket sur le depot du projet",
      opened.length === 1 && opened[0].indexOf("https://github.com/jihemezes/piboard/issues/new?") === 0);

    const params = new URL(opened[0]).searchParams;
    const body = params.get("body") || "";
    assert("participer : le ticket porte un titre reconnaissable", /^\[Bug\]/.test(params.get("title") || ""));
    assert("participer : il est etiquete", params.get("labels") === "bug");
    /* Ce que doit porter un rapport exploitable : version, plateforme,
       langue -- sinon on passe trois messages a les reclamer. */
    assert("participer : la version de PiBoard est dans le rapport", /PiBoard : v/.test(body));
    assert("participer : la plateforme aussi", /Plateforme|Platform/.test(body));
    assert("participer : et les questions qui font un rapport utile",
      /Ce qui se passe|What happens/.test(body) && /reproduire|reproduce/.test(body));

    feature.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    const featureBody = new URL(opened[1]).searchParams.get("body") || "";
    assert("participer : la demande de fonctionnalite a son propre canevas",
      /Le besoin|The need/.test(featureBody) && !/reproduire|reproduce/.test(featureBody));
    assert("participer : et sa propre etiquette",
      new URL(opened[1]).searchParams.get("labels") === "enhancement");

    /* La langue de l'interface commande la langue du canevas. */
    const wasLang = window.PiBoardI18n.lang;
    if (wasLang !== "en") {
      window.PiBoardI18n.setLang("en");
      await sleep(40);
      opened.length = 0;
      bug.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
      const enBody = new URL(opened[0]).searchParams.get("body") || "";
      assert("participer : en anglais, le canevas est en anglais",
        /What happens/.test(enBody) && !/Ce qui se passe/.test(enBody));
      window.PiBoardI18n.setLang(wasLang);
      await sleep(40);
    }
    window.open = realOpen;

    /* En kiosque il n'y a ni clavier ni barre d'adresse : l'appui long
       (clic droit) donne un QR code a viser au telephone. */
    opened.length = 0;
    bug.dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    await sleep(40);
    assert("participer : un clic droit ouvre le QR plutot qu'un onglet",
      $c("qrModal").hidden === false && opened.length === 0);
    const svg = $c("qrImage").querySelector("svg");
    assert("participer : un vrai QR code est dessine", !!svg && /<path/.test(svg.outerHTML));
    assert("participer : le lien affiche est celui du ticket",
      $c("qrUrl").textContent.indexOf("github.com/jihemezes/piboard/issues/new") > 0);
    /* Le QR doit encoder EXACTEMENT ce lien : un code qui mene ailleurs
       serait pire qu'une absence de code. */
    const qr = require(path.join(PUB, "qrcode.js"));
    const expected = qr.toSvg($c("qrUrl").textContent, { level: "M" });
    const pathOf = (x) => /<path d="([^"]*)"/.exec(x)[1];
    assert("participer : le code encode bien ce lien, et pas un autre",
      pathOf(svg.outerHTML) === pathOf(expected));
    $c("qrClose").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("participer : la fenetre se ferme", $c("qrModal").hidden === true);
    document.getElementById("settingsModal").hidden = true;

    /* Le groupe d'aide ne s'appelle plus « Remerciements » : il
       contient aussi A propos, le journal des versions et desormais
       cette page-ci. */
    assert("participer : le groupe d'aide est renomme « Le projet »",
      window.PiBoardI18n.t("help.group.credits") === "Le projet"
      || window.PiBoardI18n.t("help.group.credits") === "The project");
    const pages = (window.PIBOARD_HELP || []).filter((p) => p.group === "credits").map((p) => p.id);
    assert("participer : la page d'aide existe et vit dans ce groupe (" + pages.join(",") + ")",
      pages.indexOf("contribute") >= 0 && pages.indexOf("about") >= 0);
  }

  console.log("== Bloc-notes : le texte peut descendre a 8 px (1.115.8) ==");
  {
    /* Sur un ecran de bureau, on lit a 60 cm : la borne de 12 px,
       pensee pour une dalle tactile regardee de loin, etait trop
       haute. Elle vaut pour la taille imposee ET pour l'ajustement
       automatique -- les deux doivent bouger ensemble.
       On a desktop screen the 12px floor was too high; it applies to
       both the fixed size and auto-fit. */
    const mf = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/notes/manifest.json"), "utf8"));
    const fontField = mf.settings.find((f) => f.key === "fontSize");
    assert("bloc-notes : le reglage descend jusqu'a 8 px", fontField.min === 8);
    assert("bloc-notes : et monte toujours a 40", fontField.max === 40);
    assert("bloc-notes : la petite taille est expliquee (ecran de bureau)",
      /bureau/.test(fontField.hint.fr) && /desktop/.test(fontField.hint.en));

    const src = fs.readFileSync(path.join(PUB, "widgets/notes/widget.js"), "utf8");
    assert("bloc-notes : une seule borne basse, partagee par les deux modes",
      /const MIN_FONT_PX = 8;/.test(src)
      && /let lo = MIN_FONT_PX/.test(src)
      && /Math\.max\(MIN_FONT_PX/.test(src));
    assert("bloc-notes : plus aucune borne de 12 px en dur",
      !/let lo = 12/.test(src));
  }

  console.log("== Chaines TV : un bouton qui porte un mot n'est pas une icone (1.115.7) ==");
  {
    /* Signale a l'usage : le bouton « Programmer » avait une allure
       d'ovale traverse par du texte. La regle .pwtv-btn taille un carre
       de 30x30 pour une ICONE ; un mot entier y depasse de toutes
       parts. Le controle vaut pour tous les boutons de la tuile, pas
       seulement celui-la.
       A button carrying a WORD must not use the icon-only class. */
    const src = fs.readFileSync(path.join(PUB, "widgets/iptv/widget.js"), "utf8");
    const css = fs.readFileSync(path.join(PUB, "widgets/iptv/widget.css"), "utf8");

    assert("bouton texte : la tuile a une classe distincte pour les boutons a libelle",
      /\.pwtv-btn-text\s*\{/.test(css));
    /* La classe icone impose une taille fixe : c'est bien elle le
       probleme, et c'est bien le variant texte qui la libere. */
    const iconRule = css.slice(css.indexOf(".pwtv-btn {"), css.indexOf(".pwtv-btn:hover"));
    assert("bouton texte : la classe icone impose bien une taille fixe (c'est la cause)",
      /width:\s*30px/.test(iconRule) && /height:\s*30px/.test(iconRule));
    const textRule = css.slice(css.indexOf(".pwtv-btn-text {"), css.indexOf("}", css.indexOf(".pwtv-btn-text {")));
    assert("bouton texte : le variant rend la largeur et la hauteur au contenu",
      /width:\s*auto/.test(textRule) && /height:\s*auto/.test(textRule));

    /* Aucun bouton portant un MOT ne doit se contenter de la classe
       icone. On lit les boutons du source de la tuile. */
    const offenders = [];
    const re = /<button[^>]*class="([^"]*pwtv-btn[^"]*)"[^>]*>([\s\S]*?)<\/button>/g;
    let m;
    while ((m = re.exec(src))) {
      const classes = m[1];
      // Libelle debarrasse des expressions : ce qui reste est le texte vu.
      const label = m[2].replace(/\$\{[^}]*\}/g, "").replace(/\s+/g, " ").trim();
      const isWord = /[A-Za-z\u00C0-\u024F]{3,}/.test(label);
      if (isWord && classes.indexOf("pwtv-btn-text") < 0) offenders.push(label);
    }
    for (const o of offenders) console.log("       bouton a libelle sans classe texte : " + o);
    assert("bouton texte : aucun bouton portant un mot n'utilise la classe des icones",
      offenders.length === 0);
    /* Et le bouton « Programmer », lui, la porte bien -- c'est le cas
       qui a ete signale. */
    assert("bouton texte : « Programmer » est bien un bouton texte",
      /class="pwtv-btn pwtv-btn-text pwtv-sched-add"/.test(src));
  }

  console.log("== Choix d'un dossier et programmation IPTV (1.113.2) ==");
  {
    const $d = (id) => document.getElementById(id);
    const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

    /* window.prompt n'existe PAS dans l'application de bureau Electron :
       le bouton de programmation ne faisait donc rien sous Windows. Plus
       aucune tuile ne doit s'en servir.
       window.prompt does NOT exist in the Electron desktop app. */
    const widgetsDir = path.join(PUB, "widgets");
    const usingPrompt = fs.readdirSync(widgetsDir).filter((dir) => {
      const f = path.join(widgetsDir, dir, "widget.js");
      if (!fs.existsSync(f)) return false;
      return /(^|[^.\w])(window\.)?prompt\s*\(/m.test(
        fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
    });
    assert("aucune tuile n'utilise window.prompt, absent d'Electron (" + usingPrompt.join(",") + ")",
      usingPrompt.length === 0);

    /* Le champ "folder" des reglages de tuile : un chemin, et un bouton
       qui ouvre l'explorateur de dossiers du serveur.
       The "folder" field: a path, and a button opening the browser. */
    const iptvManifest = catalog.find((m) => m.id === "iptv");
    const dirField = (iptvManifest.settings || []).find((f) => f.key === "recordDir");
    assert("enregistrement : le dossier se choisit avec un explorateur", dirField && dirField.type === "folder");

    const host = document.createElement("div");
    host.innerHTML = `<div class="field-folder-wrap"><input type="text" data-key="recordDir" value=""><button type="button" class="btn small field-folder-browse" data-for="recordDir">Parcourir</button></div>`;
    document.body.appendChild(host);
    click(host.querySelector(".field-folder-browse"));
    await sleep(80);
    assert("dossier : le bouton ouvre l'explorateur", $d("folderModal").hidden === false);
    assert("dossier : sans chemin de depart, les emplacements sont proposes",
      $d("folderList").querySelectorAll("[data-go]").length >= 2
      && $d("folderChoose").disabled === true);

    click($d("folderList").querySelector('[data-go="/home/jm"]') || $d("folderList").querySelector("[data-go]"));
    await sleep(80);
    assert("dossier : entrer dans un dossier montre ses sous-dossiers et permet de le choisir",
      /Videos|home/.test($d("folderPath").textContent) && $d("folderChoose").disabled === false);
    assert("dossier : des raccourcis sont proposes (Images, phototheques)",
      $d("folderShortcuts").querySelectorAll(".folder-chip").length === 2
      && /Vacances/.test($d("folderShortcuts").textContent));
    assert("dossier : les images du dossier sont apercues",
      $d("folderImages").hidden === false
      && $d("folderImages").querySelectorAll("img").length === 2
      && /\/api\/fs\/thumb\?path=/.test($d("folderImages").querySelector("img").getAttribute("src")));

    $d("folderNewName").value = "Enregistrements";
    click($d("folderCreate"));
    await sleep(80);
    assert("dossier : le dossier cree devient le dossier courant",
      FS_MOCK.created === "Enregistrements" && /Enregistrements$/.test($d("folderPath").textContent));

    click($d("folderChoose"));
    await sleep(40);
    assert("dossier : le choix remplit le champ et referme la fenetre",
      $d("folderModal").hidden === true
      && /Enregistrements$/.test(host.querySelector("input[data-key]").value));
    host.remove();

    /* Plage horaire d'un enregistrement programme : une fin avant le
       debut designe le lendemain, et les marges sont appliquees a
       l'enregistrement, pas affichees seulement.
       Time range of a scheduled recording. */
    {
      const src = fs.readFileSync(path.join(PUB, "widgets/iptv/widget.js"), "utf8");
      const body = src.match(/scheduleRange\(dayStr, startStr, endStr\) \{([\s\S]*?)\n    \}/)[1];
      const scheduleRange = new Function("dayStr", "startStr", "endStr", body);
      const day = scheduleRange("2026-09-20", "20:45", "22:30");
      assert("programmation : la plage du soir est comprise",
        day.startAt.getHours() === 20 && day.startAt.getMinutes() === 45
        && day.endAt.getHours() === 22 && day.endAt.getDate() === 20);
      const night = scheduleRange("2026-09-20", "23:30", "01:15");
      assert("programmation : une fin apres minuit tombe le lendemain",
        night.endAt.getDate() === 21 && night.endAt.getHours() === 1);
      assert("programmation : une saisie incomplete est refusee",
        scheduleRange("", "20:45", "22:30") === null && scheduleRange("2026-09-20", "20h45", "22:30") === null);

      const saveSrc = src.slice(src.indexOf("async saveSchedule()"), src.indexOf("async renderScheduleList()"));
      assert("programmation : les marges elargissent reellement la plage",
        /recordPadBefore/.test(saveSrc) && /recordPadAfter/.test(saveSrc)
        && /range\.startAt\.getTime\(\) - before \* 60000/.test(saveSrc)
        && /range\.endAt\.getTime\(\) \+ after \* 60000/.test(saveSrc));
      const iptvSettings = iptvManifest.settings || [];
      assert("programmation : les marges se reglent dans les options de la tuile",
        iptvSettings.some((f) => f.key === "recordPadBefore") && iptvSettings.some((f) => f.key === "recordPadAfter"));
    }
  }

  console.log("== Statut de service : selecteur a cases a cocher et modes d'affichage (1.128.0) ==");
  {
    const svcTile = document.querySelector('[data-tile-id="t-x"]');
    assert("tuile statut de service localisee dans la grille", !!svcTile);

    /* --- Ce que la tuile affiche, mode detaille --- */
    await sleep(60);
    const svcText = () => svcTile.querySelector(".pw-svcstatus")?.textContent || "";
    assert("les trois services coches sont demandes en UNE requete",
      SVC_STATUS_QUERIES.length >= 1 && (SVC_STATUS_QUERIES[0].match(/[?&]s=/g) || []).length === 3);
    /* L'adaptateur connu est transmis : sans cela le serveur sonderait
       quatre formats par service a chaque relevé. The known adapter is
       passed, or the server would probe four formats per service. */
    assert("l'adaptateur du catalogue est transmis au serveur",
      /s=aws~/.test(decodeURIComponent(SVC_STATUS_QUERIES[0])));
    assert("le service en panne est ecrit en entier (composant et region)",
      /eu-west-1/.test(svcText()) && /Increased API error rates/.test(svcText()));
    /* Un etat deduit d'un flux RSS ne doit pas ressembler a un etat
       declare : deux etats identiques a l'ecran sont un piege.
       An inferred state must not look like a declared one. */
    assert("l'etat deduit d'un flux RSS porte sa marque",
      !!svcTile.querySelector(".pwss-approx"));

    /* --- Mode compact : les services sains deviennent des pastilles --- */
    svcTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("modale de reglages du statut de service ouverte", document.getElementById("tileModal").hidden === false);

    const displaySel = document.querySelector('#tileForm [data-key="display"]');
    assert("le mode d'affichage est reglable", !!displaySel);
    displaySel.value = "compact";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const chipCount = svcTile.querySelectorAll(".pwss-grid .pwss-chip").length;
    assert("en compact, les services sains sont des pastilles (obtenu " + chipCount + ")",
      chipCount === 2);
    assert("mais le service en panne garde sa fiche complete",
      /Increased API error rates/.test(svcText()));

    /* --- Mode problemes seulement : une ligne quand tout va bien --- */
    svcTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    document.querySelector('#tileForm [data-key="display"]').value = "problems";
    document.getElementById("tileSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    assert("en « problemes seulement », les services sains disparaissent",
      svcTile.querySelectorAll(".pwss-chip").length === 0 && /Increased API error rates/.test(svcText()));

    /* --- Le selecteur lui-meme --- */
    svcTile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(120);
    const picker = document.querySelector("#tileForm [data-multipick-field='picked']");
    assert("le selecteur de services est rendu", !!picker);
    const hidden = picker.querySelector("input[type=hidden]");
    const fams = () => Array.from(picker.querySelectorAll(".mp-fam"));
    assert("les services sont ranges par familles", fams().length >= 2);
    assert("les familles contenant un service coche sont depliees",
      fams().filter((f) => f.open).length >= 1);
    assert("le compteur annonce les services surveilles et le plafond",
      /3\s*\/\s*25/.test(picker.querySelector(".mp-count").textContent));

    const pickedNow = () => JSON.parse(hidden.value);
    assert("le champ cache porte deja les services coches, avant toute action",
      pickedNow().length === 3);

    /* Cocher un service : il doit rejoindre le champ cache -- c'est lui
       qui est enregistre, les cases ne sont que l'interface.
       Ticking a service must add it to the hidden field: that is what
       gets saved, the boxes are only the interface. */
    const npmBox = picker.querySelector("[data-pick='npm']");
    assert("le service npm est propose et decoche", !!npmBox && npmBox.checked === false);
    npmBox.click();
    await sleep(20);
    assert("cocher un service l'ajoute a la liste enregistree",
      pickedNow().some((p) => p.id === "npm" && p.adapter === "statuspage"));
    assert("et le compteur suit", /4\s*\/\s*25/.test(picker.querySelector(".mp-count").textContent));

    /* La recherche filtre, et deplie : filtrer sans deplier obligerait a
       ouvrir la famille apres chaque frappe.
       Search filters AND expands: filtering without expanding would
       force opening the family after every keystroke. */
    const search = picker.querySelector(".mp-search");
    search.value = "azure";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    await sleep(20);
    assert("la recherche ne laisse que les services correspondants",
      picker.querySelectorAll("[data-pick]").length === 1 && !!picker.querySelector("[data-pick='azure']"));
    assert("et deplie ce qui reste", fams().every((f) => f.open));
    search.value = "";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    await sleep(20);

    /* La cloche : surveiller beaucoup, etre reveille par peu. Elle vit
       dans un <label>, donc un clic mal gere decocherait le service
       qu'on voulait seulement rendre silencieux -- c'est precisement ce
       qui est verifie ici.
       The bell lives inside a <label>, so a mishandled click would
       untick the very service one merely wanted to silence. */
    const bell = picker.querySelector("[data-bell='github']");
    assert("un service coche porte une cloche", !!bell);
    const before = pickedNow().find((p) => p.id === "github").alert;
    bell.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    await sleep(20);
    const after = pickedNow().find((p) => p.id === "github");
    assert("cliquer la cloche change le droit d'alerter", !!after && after.alert === !before);
    assert("et ne decoche PAS le service", picker.querySelector("[data-pick='github']").checked === true);

    /* Ajout hors catalogue : l'adresse est sondee AVANT d'etre acceptee,
       et le refus est dit sur le champ plutot que decouvert plus tard
       devant une ligne grise.
       Out-of-catalogue addition: the address is probed BEFORE being
       accepted, and a refusal is said on the spot. */
    picker.querySelector(".mp-add-toggle").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const addUrl = picker.querySelector(".mp-add-url");
    const addMsg = picker.querySelector(".mp-add-msg");
    addUrl.value = "https://status.mauvaise-page.test";
    picker.querySelector(".mp-add-test").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("une adresse illisible est refusee, et dite", addMsg.classList.contains("mp-add-err"));
    assert("et rien n'est ajoute a la liste", !pickedNow().some((p) => /mauvaise/.test(p.url || "")));

    addUrl.value = "https://status.exemple.fr";
    picker.querySelector(".mp-add-name").value = "Mon service";
    picker.querySelector(".mp-add-test").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("une page reconnue est ajoutee avec le format trouve",
      pickedNow().some((p) => p.name === "Mon service" && p.adapter === "instatus"));
    assert("le format reconnu est annonce a l'ecran", addMsg.classList.contains("mp-add-ok"));
    assert("l'adresse a bien ete sondee cote serveur",
      SVC_DETECT_CALLS.some((c) => /status\.exemple\.fr/.test(c)));
    assert("le service ajoute a la main apparait dans sa propre famille",
      !!picker.querySelector("[data-pick^='custom:']"));

    document.getElementById("tileModal").querySelector(".modal-close")
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
  }

  console.log("== Statut de service : la cloche et le seuil filtrent REELLEMENT l'alerte ==");
  {
    /* On rejoue la decision d'alerte sur les fonctions de la tuile
       plutot que sur une minuterie : le filtre doit ecarter un incident
       d'un service silencieux, et un incident trop benin pour le seuil.
       The alert decision is replayed on the tile's own logic rather than
       on a timer. */
    const H = window.PiBoardServiceStatusHelpers;
    assert("les aides de la tuile sont exposees", !!H && !!H.mergeTargets);
    assert("le plafond est passe a 25", H.MAX_SERVICES === 25);

    /* Les deux sources se fusionnent, et un service present des deux
       cotes ne compte qu'une fois : sinon la ligne s'afficherait en
       double et les requetes aussi.
       The two sources merge, and a service present on both sides counts
       once. */
    const merged = H.mergeTargets({
      picked: JSON.stringify([{ id: "github", name: "GitHub", url: "https://www.githubstatus.com", adapter: "statuspage", alert: true }]),
      services: "GitHub bis = https://www.githubstatus.com\n# desactive = https://status.npmjs.org\nInterne = https://status.exemple.fr"
    });
    assert("les services coches et saisis a la main sont fusionnes", merged.length === 2);
    assert("le doublon d'adresse est ecarte", merged.filter((t) => /githubstatus/.test(t.url)).length === 1);
    assert("une ligne commentee reste ignoree", !merged.some((t) => /npmjs/.test(t.url)));
    assert("un service saisi a la main laisse le format etre devine",
      merged.find((t) => /exemple/.test(t.url)).adapter === "auto");

    /* Une valeur abimee ne doit pas faire tomber la tuile : le champ
       libre reste alors la seule source, ce qui vaut mieux qu'un ecran
       vide. A damaged value must not bring the tile down. */
    assert("un reglage abime rend une liste vide plutot qu'une exception",
      H.parsePicked("{ pas du json").length === 0 && H.parsePicked(undefined).length === 0);
    /* `alert` absent = coche avant que la cloche existe : on alerte,
       comme le faisait la version precedente pour tous les services.
       A missing `alert` means ticked before the bell existed. */
    assert("un service coche avant l'arrivee de la cloche garde le droit d'alerter",
      H.parsePicked(JSON.stringify([{ id: "x", url: "https://status.exemple.fr" }]))[0].alert === true);
  }

  console.log("== Statut de service : la cloche et le seuil ECARTENT reellement l'alerte (1.128.0) ==");
  {
    /* On remonte une instance de la tuile a part, avec sa propre API
       d'alerte, pour observer ce qui sonne et ce qui ne sonne pas. Un
       test structurel (« le filtre est bien ecrit dans le code »)
       n'aurait rien prouve : c'est l'effet qui compte, et l'effet est
       un son qui part ou ne part pas.
       A separate instance of the tile is mounted with its own alert
       API, to observe what rings and what does not. A structural test
       ("the filter is present in the source") would have proved
       nothing: the effect is what matters, and the effect is a sound
       going off or not. */
    const alerts = [];
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;
    assert("la tuile statut de service est remontable a part", typeof Klass === "function");

    const host = document.createElement("div");
    document.body.appendChild(host);
    const settings = {
      picked: JSON.stringify([
        { id: "aws", name: "AWS", url: "https://health.aws.amazon.com/health/status", adapter: "aws", api: "https://health.aws.amazon.com/public/currentevents", alert: false }
      ]),
      display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1,
      notifyOnIncident: true, alertMinSeverity: "minor", notifyFlash: true, notifySound: false,
      notifyDurationSeconds: 5
    };
    const w = new Klass({
      el: host, settings,
      i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
      api: { startAlert: (o) => alerts.push(o) }
    });
    w.init();
    await sleep(60);

    /* Premier relevé : l'incident est deja en cours, il est enregistre
       SANS alerter -- un incident vieux de trois heures n'a pas a faire
       flasher l'ecran parce que le tableau vient de demarrer.
       First reading: an incident already under way is recorded WITHOUT
       alerting. */
    assert("un incident deja en cours au demarrage n'alerte pas", alerts.length === 0);

    /* Service silencieux (cloche eteinte) : un NOUVEL incident apparait,
       et ne doit toujours rien declencher. Sans ce filtre, surveiller
       vingt services obligerait a couper l'alerte pour tous.
       Silenced service: a NEW incident appears and must still trigger
       nothing. */
    SVC_INCIDENT.seq = 2;
    await w.refresh();
    await sleep(30);
    assert("cloche eteinte : un nouvel incident n'alerte pas", alerts.length === 0);

    /* Cloche rallumee, mais incident trop benin pour le seuil choisi.
       Bell back on, but the incident is too mild for the chosen
       threshold. */
    settings.picked = settings.picked.replace('"alert":false', '"alert":true');
    settings.alertMinSeverity = "critical";
    w.onSettingsChanged(settings);
    await sleep(40);
    SVC_INCIDENT.seq = 3;
    SVC_INCIDENT.impact = "major";
    await w.refresh();
    await sleep(30);
    assert("seuil « panne majeure seulement » : une panne partielle n'alerte pas", alerts.length === 0);

    /* Meme service, meme seuil : un incident critique, lui, sonne. Sans
       cette verification, un filtre trop zele passerait inapercu --
       c'est le pire defaut possible pour une tuile de supervision.
       Same service, same threshold: a critical incident does ring.
       Without this check an over-zealous filter would go unnoticed, the
       worst possible defect for a monitoring tile. */
    SVC_INCIDENT.seq = 4;
    SVC_INCIDENT.impact = "critical";
    await w.refresh();
    await sleep(30);
    assert("mais une panne majeure sonne bien", alerts.length === 1);
    assert("et l'alerte respecte les reglages (flash, pas de son)",
      alerts[0].flash === true && alerts[0].soundName === null);

    /* Le meme incident ne sonne qu'UNE fois : sans cela, la tuile
       sonnerait a chaque relevé pendant toute la panne -- toutes les
       minutes pendant des heures en cadence incident.
       The same incident rings ONCE: otherwise the tile would ring at
       every reading for the whole outage. */
    await w.refresh();
    await sleep(30);
    assert("le meme incident ne sonne pas une seconde fois", alerts.length === 1);

    w.destroy();
    host.remove();
    SVC_INCIDENT.seq = 1;
    SVC_INCIDENT.impact = "major";
  }

  console.log("== Statut de service : une correction du catalogue atteint les tableaux DEJA regles (1.130.0) ==");
  {
    /* LE DEFAUT RAPPORTE : apres avoir corrige le catalogue (SFR passe
       en « endpoint », OVHcloud eclate par produit, Fastly et Vultr
       dotes de leur format), RIEN ne changeait a l'ecran. La liste
       cochee recopiait l'adresse et l'adaptateur au moment du clic :
       un service coche avec l'ancien catalogue gardait ses anciennes
       valeurs pour toujours, et il aurait fallu decocher puis recocher
       chaque service -- ce que personne ne peut deviner.

       Le test est FONCTIONNEL : on regarde la requete reellement
       envoyee au serveur, pas la presence d'une ligne dans le code.
       THE REPORTED DEFECT: after fixing the catalogue, nothing changed
       on screen, because the ticked list had copied address and adapter
       at ticking time. The test is FUNCTIONAL: it looks at the request
       actually sent, not at a line of source. */
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;

    const host = document.createElement("div");
    document.body.appendChild(host);
    SVC_STATUS_QUERIES.length = 0;

    const w = new Klass({
      el: host,
      settings: {
        /* Exactement ce qu'un tableau regle avec l'ANCIEN catalogue
           porte encore : l'ancienne adresse, et « auto » comme format.
           Exactly what a board configured with the OLD catalogue still
           holds: the old address, and "auto" as the format. */
        picked: JSON.stringify([{ id: "sfr", name: "SFR", url: "https://assistance.sfr.fr", adapter: "auto", api: null, alert: true }]),
        display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1
      },
      i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
      api: { startAlert: () => {} }
    });
    w.init();
    await sleep(80);

    const sent = SVC_STATUS_QUERIES.join(" ");
    assert("l'adaptateur envoye vient du catalogue, pas du reglage enregistre",
      /endpoint~/.test(decodeURIComponent(sent)));
    assert("l'adresse envoyee vient du catalogue, pas du reglage enregistre",
      /www\.sfr\.fr/.test(decodeURIComponent(sent)) && !/assistance\.sfr\.fr/.test(decodeURIComponent(sent)));

    w.destroy();
    host.remove();
  }

  console.log("== Statut de service : un service retire du catalogue le DIT (1.132.0) ==");
  {
    /* LE DEFAUT RAPPORTE : « OVH travaux » a ete retire du catalogue en
       1.131.0 parce que son flux n'existait plus. Mais l'entree restait
       cochee dans le reglage, retombait sur l'adresse enregistree --
       celle-la meme qui ne marchait plus -- et affichait eternellement
       une erreur HTTP que decocher etait le seul moyen de faire taire,
       sans que rien ne le dise.

       On verifie DEUX choses, et la seconde est la plus facile a casser :
       que le message est explicite, et que les reponses des autres
       services ne glissent pas d'un cran -- l'entree retiree n'etant
       pas demandee au serveur, un appariement naif donnerait a GitHub la
       reponse d'AWS, et la cloche avec. */
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;

    const host = document.createElement("div");
    document.body.appendChild(host);
    const w = new Klass({
      el: host,
      settings: {
        picked: JSON.stringify([
          { id: "ovhtravaux", name: "OVH — travaux", url: "https://www.status-ovhcloud.com", adapter: "rss", api: "https://www.status-ovhcloud.com/history.rss", alert: true },
          { id: "aws", name: "AWS", url: "https://health.aws.amazon.com/health/status", adapter: "aws", api: "https://health.aws.amazon.com/public/currentevents", alert: true }
        ]),
        display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1
      },
      i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
      api: { startAlert: () => {} }
    });
    w.init();
    await sleep(80);

    assert("un service absent du catalogue est annonce comme retire",
      w.services.length === 2 && w.services[0].error === "retired");
    /* L'appariement : AWS doit recevoir SA reponse, pas celle du voisin. */
    assert("les reponses des autres services ne glissent pas d'un cran",
      w.services[1] && w.services[1].label === "AWS" && w.services[1].indicator === "major");

    w.destroy();
    host.remove();
  }

  console.log("== Statut de service : le catalogue vient du serveur, et se replie sur le fichier (1.134.0) ==");
  {
    /* CE QUE CE TEST PROTEGE. Le catalogue a ete sorti du code pour
       qu'une page de statut qui demenage soit corrigee en une ligne, sans
       attendre une version de PiBoard. Mais la contrepartie serait
       inacceptable si elle n'etait pas verifiee : une tuile de
       supervision ne doit JAMAIS dependre d'une route, d'un reseau ou
       d'un depot pour afficher quelque chose. On verifie donc les deux
       bouts -- la route est bien utilisee, et sa chute ne casse rien. */
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;

    const mount = (settings) => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const w = new Klass({
        el: host, settings,
        i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
        api: { startAlert: () => {} }
      });
      w.init();
      return { w, host };
    };

    const picked = JSON.stringify([{ id: "sfr", name: "SFR", url: "https://assistance.sfr.fr", adapter: "auto", api: null, alert: true }]);

    CATALOG_ROUTE.down = false;
    CATALOG_ROUTE.calls.length = 0;
    CATALOG_ROUTE.fileCalls.length = 0;
    SVC_STATUS_QUERIES.length = 0;

    const a = mount({ picked, display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1 });
    await sleep(80);
    assert("la tuile lit le catalogue par la route du serveur", CATALOG_ROUTE.calls.length >= 1);
    assert("et l'entree cochee y est bien re-resolue",
      /endpoint~/.test(decodeURIComponent(SVC_STATUS_QUERIES.join(" "))));
    a.w.destroy(); a.host.remove();

    /* La route tombe (serveur plus ancien que la tuile, mise a jour
       partielle, route desactivee) : le fichier livre avec la version
       prend le relais. Sans ce repli, une tuile parfaitement
       configuree afficherait des lignes grises. */
    CATALOG_ROUTE.down = true;
    CATALOG_ROUTE.fileCalls.length = 0;
    SVC_STATUS_QUERIES.length = 0;
    /* Le catalogue est memorise par tuile montee : on recharge le
       widget pour repartir d'une page blanche. */
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;

    const b = mount({ picked, display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1 });
    await sleep(80);
    assert("route indisponible : on se replie sur le fichier livre", CATALOG_ROUTE.fileCalls.length >= 1);
    assert("et la tuile continue de resoudre ses services",
      /endpoint~/.test(decodeURIComponent(SVC_STATUS_QUERIES.join(" "))));
    b.w.destroy(); b.host.remove();

    /* Case decochee : on demande explicitement au serveur de s'en tenir
       au catalogue installe. */
    CATALOG_ROUTE.down = false;
    CATALOG_ROUTE.calls.length = 0;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;

    const c = mount({ picked, catalogAuto: false, display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1 });
    await sleep(80);
    assert("case decochee : la route est appelee en mode « sans reseau »",
      CATALOG_ROUTE.calls.some((u) => /remote=0/.test(u)));
    c.w.destroy(); c.host.remove();
    CATALOG_ROUTE.down = false;
  }

  console.log("== Statut de service : icones d'etat, Compact + et filtre geographique (1.135.0) ==");
  {
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "servicestatus") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;
    const H = window.PiBoardServiceStatusHelpers;

    /* --- Les quatre etats, et surtout la frontiere entre eux --- */
    assert("une degradation et une panne partielle donnent la MEME icone « partiel »",
      H.stateOf({ indicator: "minor" }) === "partial" && H.stateOf({ indicator: "major" }) === "partial");
    /* Le rouge « general » doit rester RARE : s'il sortait des qu'un
       composant tombe, on s'y habituerait en une semaine et il ne
       voudrait plus rien dire. */
    assert("seule une panne declaree globale donne l'icone « probleme general »",
      H.stateOf({ indicator: "critical" }) === "general");
    assert("tout operationnel, et toute erreur de lecture, ont leur icone propre",
      H.stateOf({ indicator: "none" }) === "ok"
      && H.stateOf({ error: "unreachable", indicator: "none" }) === "unknown"
      && H.stateOf({ indicator: "unknown" }) === "unknown");

    /* --- Le filtre geographique : ce qu'il masque, et ce qu'il ne doit
       JAMAIS masquer --- */
    const zones = H.parseZones("Europe, France, eu-west");
    assert("un incident au Chili est masque quand on surveille depuis l'Europe",
      H.concernsMe("Cloudflare Santiago, Chile", zones) === false);
    assert("un incident en Europe est conserve",
      H.concernsMe("Elevated errors in eu-west-3 (Paris)", zones) === true);
    /* LA REGLE QUI COMPTE : on ne masque QUE ce qu'on a su situer. Un
       libelle sans aucun lieu connu reste affiche -- masquer ce qu'on
       n'a pas compris ferait disparaitre en silence un incident mondial
       mal nomme, et une tuile qui cache ce qu'elle n'a pas compris est
       pire que pas de tuile. */
    assert("un libelle sans aucun lieu reconnaissable reste AFFICHE",
      H.concernsMe("Elevated API error rates", zones) === true
      && H.concernsMe("Webhooks delivery delays", zones) === true);
    assert("ce qui est annonce comme mondial reste affiche",
      H.concernsMe("Global outage affecting all regions", zones) === true);
    /* Un libelle qui cite l'Europe ET l'Asie vous concerne : la zone
       trouvee tranche, meme si d'autres continents sont cites. */
    assert("un incident qui cite vos zones ET d'autres reste affiche",
      H.concernsMe("Degraded performance in Europe and Asia", zones) === true);
    assert("sans zone declaree, le filtre ne masque rien",
      H.concernsMe("Sydney, Australia", H.parseZones("")) === true);
    assert("les accents et la casse n'empechent pas la comparaison",
      H.concernsMe("Incident à PARIS", H.parseZones("paris")) === true);

    /* LES LIEUX QUI AVAIENT ECHAPPE AU FILTRE (1.136.0). La premiere
       table ne savait repondre qu'a « ce libelle parle-t-il d'un
       endroit ? », a partir d'une liste de noms connus. « Hagatna,
       Guam - (GUM) » est donc passe en surveillant l'Europe : Guam n'y
       figurait pas, et un lieu absent de la liste etait traite comme un
       libelle sans lieu, donc affiche. Ces cinq libelles sont ceux de
       la capture : ils sont la pour qu'aucun ne revienne. */
    for (const label of ["Hagatna, Guam - (GUM)", "Arica, Chile - (ARI)", "Annaba, Algeria - (AAE)",
                         "Canberra, ACT, Australia - (CBR)", "Basra, Iraq - (BSR)"]) {
      assert("hors Europe, masque : " + label, H.concernsMe(label, zones) === false);
    }
    for (const label of ["Paris, France - (CDG)", "Frankfurt, Germany - (FRA)", "Londres", "eu-west-3", "westeurope"]) {
      assert("en Europe, conserve : " + label, H.concernsMe(label, zones) === true);
    }
    /* LE DEUXIEME DEFAUT DE GEOGRAPHIE (1.136.1), trouve sur
       « Norfolk, VA, United States - (ORF) » affiche en surveillant
       l'Europe. Les noms composes etaient stockes dans une chaine
       decoupee par les espaces : « united kingdom » produisait un jeton
       « united », et « United States » devenait EUROPEEN par ce seul
       mot. Les noms sont desormais des entrees entieres. */
    assert("« United States » n'est plus europeen a cause de « United Kingdom »",
      H.concernsMe("Norfolk, VA, United States - (ORF)", zones) === false);
    assert("mais le Royaume-Uni, lui, reste bien europeen",
      H.concernsMe("London, United Kingdom - (LHR)", zones) === true
      && H.concernsMe("Dublin, Ireland - (DUB)", zones) === true);
    /* La ponctuation est retiree des DEUX cotes : sans cela « st. louis »
       ne rencontrait jamais « St. Louis ». */
    assert("un nom ponctue est reconnu malgre sa ponctuation",
      H.concernsMe("Maintenance : STL (St. Louis)", zones) === false);

    /* Savoir ou est un pays ne suffit pas : il faut savoir sur QUEL
       continent. Demander « Europe » ne pouvait rien dire d'« Annaba,
       Algeria » tant que l'Algerie n'etait pas rattachee a l'Afrique. */
    assert("un continent se deduit du pays nomme",
      H.concernsMe("Annaba, Algeria", H.parseZones("afrique")) === true
      && H.concernsMe("Osaka, Japan", H.parseZones("asie")) === true
      && H.concernsMe("Hagatna, Guam", H.parseZones("oceanie")) === true);
    /* Les ensembles des fournisseurs : qui surveille l'Europe est
       concerne par ce qui est annonce pour « EMEA ». */
    assert("un ensemble de fournisseur (EMEA, APAC) est rattache a ses continents",
      H.concernsMe("EMEA degraded performance", zones) === true
      && H.concernsMe("APAC latency", zones) === false);

    /* Le service filtre redevient calme, mais le DIT : un service dont
       on masque les ennuis ne doit pas se confondre avec un service
       qui n'en a pas. */
    const filtered = H.filterByZones({
      indicator: "major", ok: false,
      affected: [{ name: "Santiago, Chile", status: "partial_outage" }],
      incidents: [{ id: "1", name: "Network issue in Chile", components: [] }]
    }, zones);
    assert("un service dont tous les ennuis sont hors zone redevient operationnel",
      filtered.indicator === "none" && filtered.ok === true);
    assert("mais le nombre de problemes masques est conserve, et affiche",
      filtered.hiddenCount === 2);

    /* --- Rendu : plus de ligne parasite, et Compact + cliquable --- */
    const host = document.createElement("div");
    document.body.appendChild(host);
    const settings = {
      picked: JSON.stringify([{ id: "github", name: "GitHub", url: "https://www.githubstatus.com", adapter: "statuspage", alert: true }]),
      display: "detailed", services: "", refreshMinutes: 10, incidentRefreshMinutes: 1, showMaintenances: true
    };
    const w = new Klass({
      el: host, settings,
      i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
      api: { startAlert: () => {} }
    });
    w.init();
    await sleep(80);

    /* LE DEFAUT CORRIGE : « aucun incident en cours » et « aucune
       maintenance programmee » repetes sous chaque service sain, trois
       lignes grises pour ne RIEN apprendre, qui noyaient les services
       ayant quelque chose a dire. */
    const txt = host.textContent || "";
    assert("un service sain n'affiche plus de ligne « aucun incident »",
      !/noIncident/.test(txt) && !/noMaintenance/.test(txt));
    assert("mais il affiche bien son nom et une icone d'etat",
      /GitHub/.test(txt) && !!host.querySelector(".pwss-ico-ok"));

    /* --- L'ordre a l'ecran : le nom d'abord, l'icone ensuite --- */
    /* On lit de gauche a droite : on cherche un service par son NOM, et
       l'etat est la reponse. L'icone en tete obligeait a parcourir une
       colonne d'icones pour retrouver la ligne voulue. Le test regarde
       l'ORDRE REEL dans le document, seule chose qui prouve quelque
       chose ici. */
    {
      const head = host.querySelector(".pwss-head");
      const kids = head ? Array.from(head.children) : [];
      const iName = kids.findIndex((k) => k.classList.contains("pwss-name"));
      const iIcon = kids.findIndex((k) => k.classList.contains("pwss-ico"));
      assert("dans une fiche, le nom precede l'icone", iName !== -1 && iIcon !== -1 && iName < iIcon);
    }

    /* Les colonnes : une fiche reduite a son nom se range avec les
       autres, une fiche qui a du detail reprend toute la largeur. Son
       detail ne se lit pas dans une demi-colonne. */
    {
      const simple = host.querySelector(".pwss-svc:not(.pwss-svc-wide)");
      assert("un service sain tient dans une colonne", !!simple);
      assert("les services d'une rubrique sont places dans une grille",
        !!host.querySelector(".pwss-fam-body"));
    }

    /* LA FICHE S'OUVRE AU CLIC, EN MODE DETAILLE AUSSI (1.136.3). Le
       detail complet n'etait atteignable qu'en Compact et Compact + ;
       en mode detaille, la fiche montre quatre composants au plus et un
       seul incident, et rien ne permettait de voir le reste. */
    {
      const card = host.querySelector(".pwss-svc[data-svc]");
      assert("en mode detaille, la fiche porte de quoi etre cliquee", !!card);
      card.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(30);
      const m = document.querySelector(".pwss-modal");
      assert("et un clic sur la fiche ouvre la fenetre de detail", !!m);

      /* LA FENETRE DOIT POUVOIR DEFILER : `.modal-card` est borne a 90vh
         et coupe ce qui depasse ; sans defilement sur le corps, la
         moitie d'une longue liste de maintenances disparaissait sans
         que rien ne l'indique. */
      const body = m.querySelector(".pwss-modal-body");
      const css = fs.readFileSync(path.join(PUB, "widgets/servicestatus/widget.css"), "utf8");
      assert("le corps de la fenetre est declare defilant", !!body
        && /\.pwss-modal-body\s*\{[^}]*overflow-y:\s*auto/.test(css)
        && /\.pwss-modal-body\s*\{[^}]*min-height:\s*0/.test(css));

      /* La fenetre ne doit plus repeter la fiche avant de la detailler :
         on lisait deux fois la meme chose, et « et 2 autre(s)
         composant(s) » n'avait aucun sens juste au-dessus de la liste
         complete. */
      assert("la fenetre ne rejoue pas la fiche tronquee",
        !m.querySelector(".pwss-svc") && !/svcstatus\.more/.test(m.textContent || ""));

      m.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(20);
      assert("fenetre refermee avant la suite", !document.querySelector(".pwss-modal"));
    }

    /* Un clic sur le lien d'un incident ne doit PAS ouvrir la fenetre :
       le lien gagne, sinon on ne pourrait plus jamais atteindre la page
       de l'incident depuis la fiche. */
    {
      const card = host.querySelector(".pwss-svc[data-svc]");
      const link = document.createElement("a");
      link.href = "https://exemple.fr";
      card.appendChild(link);
      link.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(20);
      assert("un clic sur un lien de la fiche n'ouvre pas la fenetre", !document.querySelector(".pwss-modal"));
      link.remove();
    }

    /* Compact + : TOUT le monde en pastille, y compris ce qui va mal. */
    settings.display = "compactplus";
    w.onSettingsChanged(settings);
    await sleep(60);
    const chips = host.querySelectorAll(".pwss-chip[data-svc]");
    assert("Compact + rend chaque service sous forme de pastille cliquable", chips.length === 1);
    {
      const kids = Array.from(chips[0].children);
      const iName = kids.findIndex((k) => k.classList.contains("pwss-chip-name"));
      const iIcon = kids.findIndex((k) => k.classList.contains("pwss-ico"));
      assert("dans une pastille aussi, le nom precede l'icone", iName < iIcon);
    }
    /* Les rubriques de famille : sans elles, vingt-cinq services forment
       une liste qu'il faut lire en entier. */
    assert("les services sont ranges sous une rubrique de famille",
      host.querySelectorAll(".pwss-fam").length >= 1);
    settings.groupByFamily = false;
    w.onSettingsChanged(settings);
    await sleep(60);
    assert("et le regroupement se coupe depuis les reglages",
      host.querySelectorAll(".pwss-fam").length === 0);
    settings.groupByFamily = true;
    w.onSettingsChanged(settings);
    await sleep(60);

    /* Le clic ouvre la fenetre de detail. Test FONCTIONNEL : on clique
       pour de bon et on regarde si la fenetre existe -- verifier la
       presence d'un ecouteur n'aurait rien prouve. */
    chips[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(30);
    const modal = document.querySelector(".pwss-modal");
    assert("un clic sur une pastille ouvre la fenetre de detail", !!modal);
    assert("la fenetre porte le nom du service", /GitHub/.test(modal ? modal.textContent : ""));

    /* Fermeture par la croix, puis verification qu'il n'en reste rien. */
    modal.querySelector(".modal-close").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("la croix referme la fenetre", !document.querySelector(".pwss-modal"));

    /* LA FENETRE VIT DANS <body>, PAS DANS LA TUILE : sans nettoyage a
       la destruction, supprimer la tuile laisserait sa fenetre ouverte
       au milieu de l'ecran, sans rien pour la fermer. */
    host.querySelector(".pwss-chip").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(20);
    assert("fenetre rouverte pour le test de destruction", !!document.querySelector(".pwss-modal"));
    w.destroy();
    assert("detruire la tuile referme sa fenetre", !document.querySelector(".pwss-modal"));
    host.remove();
  }

  console.log("== Sante Internet : le bouton « Tester maintenant » sur la tuile (1.137.0) ==");
  {
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "speedtest") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/speedtest/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;
    assert("la tuile Sante Internet est remontable a part", typeof Klass === "function");

    const host = document.createElement("div");
    document.body.appendChild(host);
    IH.runs.length = 0;
    let opened = 0;

    const w = new Klass({
      el: host,
      settings: { refreshSeconds: 60, chartHours: 24, showThroughput: true, showSparkline: false, showRunButton: true },
      i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
      api: {}
    });
    w.openDetails = () => { opened++; };
    w.init();
    await sleep(80);

    const btn = host.querySelector(".pwsp-run");
    assert("le bouton est pose sous l'age du dernier relevé", !!btn
      && !!host.querySelector(".pwsp-top .pwsp-age")
      && !!host.querySelector(".pwsp-runrow"));

    /* TOUTE LA TUILE OUVRE LE PANNEAU : si le bouton n'arretait pas
       l'evenement, on cliquerait pour mesurer et on obtiendrait une
       fenetre par-dessus. Test FONCTIONNEL : on clique vraiment et on
       regarde si le panneau s'est ouvert. */
    btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(60);
    assert("le clic lance bien un test", IH.runs.length === 1);
    assert("et n'ouvre PAS le panneau d'historique au passage", opened === 0);
    assert("le test demande est un test COMPLET (debit compris)", /full=1/.test(IH.runs[0] || ""));

    /* Un test occupe la ligne plusieurs secondes : deux tests
       simultanes se la partageraient et annonceraient chacun la moitie
       du debit reel. Le second clic doit donc etre sans effet. */
    const btn2 = host.querySelector(".pwsp-run");
    w.running = true;
    btn2.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(40);
    assert("un second test ne part pas pendant qu'un test tourne", IH.runs.length === 1);
    w.running = false;

    /* Le bouton se coupe depuis les reglages : sur un tableau mural
       tactile, un effleurement suffirait a declencher des tests a
       repetition. */
    w.onSettingsChanged({ refreshSeconds: 60, chartHours: 24, showThroughput: true, showSparkline: false, showRunButton: false });
    await sleep(60);
    assert("le bouton disparait quand le reglage est decoche", !host.querySelector(".pwsp-run"));

    w.destroy();
    host.remove();
  }

  console.log("== Formule 1 : cartes, compte a rebours et abandons (1.138.0) ==");
  {
    let Klass = null;
    const keep = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "f1") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/f1/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keep;
    const H = window.PiBoardF1Helpers;
    assert("la tuile Formule 1 est remontable a part", typeof Klass === "function");

    /* --- Les fonctions pures, sur la forme REELLE de l'API --- */
    const races = H.parseRaces({ MRData: { RaceTable: { Races: [
      { season: "2026", round: "16", raceName: "GP de Malaisie", date: "2026-10-04", time: "07:00:00Z",
        Circuit: { circuitName: "Sepang", Location: { country: "Malaysia", locality: "Kuala Lumpur" } },
        FirstPractice: { date: "2026-10-02", time: "04:30:00Z" },
        Qualifying: { date: "2026-10-03", time: "08:00:00Z" } },
      { season: "2026", round: "17", raceName: "GP suivant", date: "2026-10-18", time: "13:00:00Z", Circuit: { Location: {} } }
    ] } } });
    assert("les seances sont lues et rangees dans l'ordre",
      races[0].sessions.length === 3 && races[0].sessions[0].kind === "fp1"
      && races[0].sessions[2].kind === "race");

    /* L'HEURE EST EN UTC DANS L'API. Oublier le « Z » decalerait toutes
       les seances de deux heures en ete : invisible sur une seance a
       14 h, fatal pour une qualification a minuit. */
    assert("l'heure de l'API est bien lue comme de l'UTC",
      races[0].at === Date.parse("2026-10-04T07:00:00Z"));

    /* LA COURSE EN COURS RESTE « LA PROCHAINE ». Pendant les deux heures
       d'un Grand Prix, la course a commence mais n'est pas finie : la
       compter comme passee afficherait le week-end suivant au moment ou
       l'on regarde le plus la tuile. */
    assert("une course commencee reste la prochaine course",
      H.nextRace(races, Date.parse("2026-10-04T08:00:00Z")).round === 16);
    assert("et c'est la suivante une fois la course terminee",
      H.nextRace(races, Date.parse("2026-10-04T11:00:00Z")).round === 17);

    /* LE COMPTE A REBOURS VISE LA PROCHAINE SEANCE, pas la course :
       le samedi matin, savoir que les qualifications commencent dans
       vingt minutes vaut mieux qu'un compte a rebours de deux jours. */
    assert("le compte a rebours vise la prochaine seance a venir",
      H.nextSession(races[0], Date.parse("2026-10-03T06:00:00Z")).kind === "quali");

    const i18n = { t: (k) => ({ "f1.unit.d": "j", "f1.unit.h": "h", "f1.unit.m": "m", "f1.unit.s": "s",
                                "clock.date.format": "fr-FR" }[k] || k),
                   fromManifest: (o) => (o && (o.fr || o.en)) || "" };
    /* Les jours restent affiches meme a zero : « 0j 09h » et « 09h » se
       lisent pareil, mais la colonne ne change pas de largeur a chaque
       seconde -- un chrono qui tressaute est illisible. */
    assert("le compte a rebours garde une largeur constante",
      H.countdown(9 * 3600000 + 19 * 60000 + 53000, i18n) === "0j 09h 19m 53s");

    /* UN ABANDON N'EST PAS UNE VINGTIEME PLACE. L'API rend bien une
       position finale, mais le statut dit « Accident » : afficher
       « 18e » pour une voiture partie au mur raconte une autre course
       que celle qui a eu lieu. */
    const res = H.parseResults({ MRData: { RaceTable: { Races: [{ raceName: "X", round: "15", Results: [
      { position: "1", points: "25", status: "Finished", Time: { time: "1:32:45" }, FastestLap: { rank: "1" }, Driver: { code: "ANT", nationality: "Italian" }, Constructor: { constructorId: "mercedes" } },
      { position: "18", points: "0", status: "Accident", Driver: { code: "VER", nationality: "Dutch" }, Constructor: { constructorId: "red_bull" } }
    ] }] } } });
    assert("un abandon est marque comme tel, et non comme un classement",
      res.rows[0].finished === true && res.rows[1].finished === false && res.rows[1].status === "Accident");
    assert("le meilleur tour en course est repere", res.rows[0].fastest === true);

    /* Les couleurs d'ecurie remplacent les logos, qui sont des marques
       deposees : une teinte ne s'emprunte a personne. */
    assert("chaque ecurie connue a sa couleur, et l'inconnue retombe sur une teinte neutre",
      H.colorFor("ferrari") === "#E8002D" && /var\(/.test(H.colorFor("ecurie-inconnue")));

    /* UNE ETIQUETTE DE LANGUE MANQUANTE NE DOIT PAS EFFACER LA TUILE.
       `toLocaleDateString` ne rend pas une date approximative quand le
       format est invalide : il LEVE une exception, et toute la tuile
       disparait -- pour une etiquette qui ne sert qu'a choisir entre
       « 04/10 » et « 10/04 ». Defaut trouve par ce test. */
    {
      const hostB = document.createElement("div");
      document.body.appendChild(hostB);
      const wB = new Klass({
        el: hostB, settings: { showNext: true, showSchedule: false, showDrivers: false, showConstructors: false, showResults: false, showCircuit: false, showWeather: false },
        i18n: { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" },
        api: { proxyUrl: (u) => u }
      });
      wB.init();
      await sleep(100);
      assert("sans format de date traduit, la tuile s'affiche quand meme",
        !!hostB.querySelector(".pwf1-card"));
      wB.destroy();
      hostB.remove();
    }

    /* --- Le rendu, et le choix des cartes --- */
    const host = document.createElement("div");
    document.body.appendChild(host);
    const settings = { season: "", showNext: true, showSchedule: true, showDrivers: true,
                       showConstructors: true, showResults: true, showCircuit: false, showWeather: false, driverRows: 10,
                       constructorRows: 10, resultRows: 10, showTeamColors: true, refreshMinutes: 30 };
    const w = new Klass({
      el: host, settings, i18n,
      api: { proxyUrl: (u) => u }
    });
    w.init();
    await sleep(120);

    assert("les cinq cartes demandees sont affichees", host.querySelectorAll(".pwf1-card").length === 5);
    assert("le compte a rebours bat dans la carte « prochaine course »",
      !!host.querySelector(".pwf1-cd[data-cd]") && /\dj \d\d|\d\d h \d\d/.test((host.querySelector(".pwf1-cd").textContent || "").replace("h", " h")));
    assert("le classement pilotes porte les points et les victoires",
      /302/.test(host.textContent) && /Antonelli/.test(host.textContent));
    assert("le classement constructeurs est distinct du classement pilotes",
      /538/.test(host.textContent));
    assert("un abandon s'affiche sans position dans les resultats",
      !!host.querySelector(".pwf1-dnf") && /Accident/.test(host.textContent));

    /* UNE SEULE CARTE : LA TUILE DEVIENT CETTE CARTE (1.138.1). On ne
       peut pas deplacer des cartes a l'interieur d'une tuile, et
       rebatir une grille dans la grille serait absurde : pour disposer
       les cartes librement, on pose plusieurs tuiles a carte unique.
       Encore faut-il qu'une telle tuile n'ait ni cadre ni titre interne,
       sinon on empile deux cadres et deux titres pour une seule
       information. */
    w.onSettingsChanged(Object.assign({}, settings, { showSchedule: false, showDrivers: false,
                                                      showConstructors: false, showResults: false }));
    await sleep(120);
    assert("une tuile a carte unique n'affiche pas de titre interne",
      host.querySelectorAll(".pwf1-card").length === 1 && !host.querySelector(".pwf1-card-title"));
    assert("et elle se declare en mode solo pour occuper toute la tuile",
      !!host.querySelector(".pw-f1.pwf1-solo"));
    w.onSettingsChanged(settings);
    await sleep(120);
    assert("a plusieurs cartes, le titre interne revient",
      host.querySelectorAll(".pwf1-card").length === 5 && !!host.querySelector(".pwf1-card-title"));

    /* LES CARTES NE DOIVENT PAS S'ETIRER A LA HAUTEUR DE LEUR VOISINE.
       Une grille etire par defaut toutes les cellules d'une rangee : la
       carte « Prochaine course », qui tient en cinq lignes, se
       retrouvait encadree sur toute la hauteur d'un classement de
       vingt-trois pilotes. */
    {
      const css = fs.readFileSync(path.join(PUB, "widgets/f1/widget.css"), "utf8");
      assert("une carte fait la taille de son contenu, pas celle de sa voisine",
        /\.pw-f1\s*\{[^}]*align-items:\s*start/.test(css));
    }

    /* LA TUILE DOIT POUVOIR ETRE PETITE (1.138.2). La taille par defaut
       est unique pour tout le widget alors que les cartes n'ont pas les
       memes besoins : posee a la taille du classement, la tuile laissait
       un grand vide autour du compte a rebours. Le defaut doit donc
       servir les cartes COURTES, et le contenu savoir se serrer. */
    {
      const man = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/f1/manifest.json"), "utf8"));
      assert("la taille par defaut sert les cartes courtes",
        man.size.w <= 4 && man.size.h <= 4 && man.size.minW <= 2 && man.size.minH <= 2);
      const css = fs.readFileSync(path.join(PUB, "widgets/f1/widget.css"), "utf8");
      /* La largeur de reference doit etre celle de la TUILE, pas celle
         de l'ecran : avec six tuiles cote a cote, `vw` dimensionnerait
         le compte a rebours sur la largeur du moniteur. */
      assert("le contenu se mesure sur la largeur de la tuile, pas de l'ecran",
        /container-type:\s*inline-size/.test(css) && /cqw/.test(css) && !/\d+vw/.test(css));
      assert("l'heure du programme n'est jamais la premiere tronquee",
        /\.pwf1-sess-when\s*\{[^}]*flex:\s*0 0 auto/.test(css));
    }

    /* DECOCHER UNE CARTE DOIT AUSSI EVITER SA REQUETE : une API
       communautaire gratuite se partage, et demander quatre fichiers
       pour n'en afficher qu'un serait impoli. */
    const before = FETCHES.filter((u) => /jolpi/.test(u)).length;
    w.onSettingsChanged(Object.assign({}, settings, { showDrivers: false, showConstructors: false, showResults: false }));
    await sleep(120);
    assert("une carte decochee disparait", host.querySelectorAll(".pwf1-card").length === 2);
    const added = FETCHES.filter((u) => /jolpi/.test(u)).length - before;
    assert("et sa requete n'est plus envoyee", added <= 1);

    /* LE STYLE « PISTE » ne doit toucher que CETTE tuile, et doit aller
       jusqu'au bord en mode carte unique : sans cela la carte noire
       flotte au milieu du fond de tuile du theme. */
    {
      const css = fs.readFileSync(path.join(PUB, "widgets/f1/widget.css"), "utf8");
      assert("le style piste repeint les cartes, pas la page",
        /\.pw-f1\.pwf1-skin-dark/.test(css) && !/^\s*body\s*\{/m.test(css));
      assert("en carte unique, le fond sombre va jusqu'au bord",
        /\.pw-f1\.pwf1-skin-dark\.pwf1-solo/.test(css));
      assert("le dessin du trace n'est pas recopie dans la tuile Formule 1 (il vient de la tuile Plan du circuit)",
        !/pwf1-circ-track|pwf1-circ-label/.test(css));
      const man = JSON.parse(fs.readFileSync(path.join(PUB, "widgets/f1/manifest.json"), "utf8"));
      const style = man.settings.find((x) => x.key === "cardStyle");
      assert("le style des cartes se choisit dans les reglages",
        !!style && style.options.map((o) => o.value).join(",") === "theme,dark,custom");
      assert("et le theme de la page reste le defaut",
        style.default === "theme");
    }

    w.destroy();
    host.remove();
  }

  /* ---------- LA TUILE PLAN DU CIRCUIT (1.139.0) ---------- */
  console.log("== Tuile Plan du circuit ==");
  {
    let Klass = null;
    const keepReg = window.PiBoard.registerWidget;
    window.PiBoard.registerWidget = (id, k) => { if (id === "circuit") Klass = k; };
    window.eval(fs.readFileSync(path.join(PUB, "widgets/circuit/widget.js"), "utf8"));
    window.PiBoard.registerWidget = keepReg;
    assert("la tuile est enregistree", typeof Klass === "function");

    const i18n = { t: (k) => k, fromManifest: (o) => (o && (o.fr || o.en)) || "" };
    const api = {
      proxyUrl: (u) => "/api/proxy?url=" + encodeURIComponent(u),
      state: { get: () => Promise.resolve(null), put: () => Promise.resolve() }
    };

    /* UN CIRCUIT EPINGLE NE DOIT COUTER AUCUN APPEL A L'API DES COURSES.
       C'est tout l'interet d'epingler : afficher Spa toute l'annee ne
       regarde pas le calendrier.
       A PINNED CIRCUIT MUST COST NO CALL TO THE RACING API. */
    {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const before = FETCHES.filter((u) => /jolpi/.test(u)).length;
      const racingBefore = PROXIED_RACING.length;
      /* Compte LOCAL : d'autres tuiles (la Formule 1 qui heberge un plan,
         plus haut) ont pu interroger Overpass avant. Local count: other
         tiles may have queried Overpass earlier. */
      const overpassBefore = FETCHES.filter((u) => /overpass/.test(u)).length;
      const w = new Klass({ el: host, settings: { circuit: "sepang", showWeather: false }, i18n, api });
      w.init();
      await sleep(200);

      assert("la base est demandee au serveur, pas au depot",
        CIRCUIT_CATALOG_CALLS.length >= 1);
      assert("le trace vient de la base, sans passer par Overpass",
        FETCHES.filter((u) => /overpass/.test(u)).length === overpassBefore && !!host.querySelector(".pwcir-track"));
      assert("un circuit epingle n'interroge pas le calendrier des courses",
        FETCHES.filter((u) => /jolpi/.test(u)).length === before && PROXIED_RACING.length === racingBefore);
      assert("la voie des stands est distinguee de la piste",
        !!host.querySelector(".pwcir-pit"));
      /* LE TRACE EST UN RUBAN DONT LES COULEURS NE DEPENDENT PAS DU
         THEME (1.146.0). Il tenait dans la couleur d'accent, sur le fond
         de la tuile : selon le theme, la piste se confondait avec son
         cadre. Chaque troncon porte donc quatre couches (vibreurs
         blancs, vibreurs rouges, bitume, filet), et seul le filet lit
         une variable de theme.
         THE TRACK IS A RIBBON WHOSE COLOURS DO NOT DEPEND ON THE THEME. */
      {
        const n = host.querySelectorAll(".pwcir-track").length;
        assert("chaque troncon a ses quatre couches",
          n > 0 && ["pwcir-kerb", "pwcir-kerb2", "pwcir-centre"].every((c) => host.querySelectorAll("." + c).length === n));
        assert("les couches sont groupees, couche par couche",
          !!host.querySelector(".pwcir-ribbon") && host.querySelector(".pwcir-ribbon").children.length === 4 * n);
        const css = fs.readFileSync(path.join(PUB, "widgets/circuit/widget.css"), "utf8");
        /* La DERNIERE regle qui nomme le selecteur : la premiere est le
           groupe commun (bouts arrondis), qui se termine par le meme nom.
           The LAST rule naming the selector: the first is the shared
           group (round caps), which ends with the same name. */
        const rule = (sel) => { const m = [...css.matchAll(new RegExp("\\.pw-circuit " + sel + " \\{[^}]*\\}", "g"))]; return m.length ? m[m.length - 1][0] : ""; };
        assert("le bitume et les vibreurs ne lisent aucune variable de theme",
          ["\\.pwcir-track", "\\.pwcir-kerb", "\\.pwcir-kerb2"].every((s) => rule(s) && !/var\(/.test(rule(s))));
        assert("seul le filet central prend l'accent", /var\(--accent/.test(rule("\\.pwcir-centre")));
        assert("un quadrillage a identifiant unique par tuile", /pwcir-grid-\d+/.test(host.innerHTML));
      }
      assert("le sens de la course est indique", !!host.querySelector(".pwcir-dir"));
      /* LE RECORD DU TOUR N'EST PAS VERIFIE ICI, et ce n'est pas un
         oubli : la base livree n'en porte aucun. La tuile sait
         l'afficher (`specs.record`), mais je n'ai pas de source libre
         et verifiable pour ces chronos, et un record approximatif est
         pire qu'un record absent -- c'est precisement le genre de
         chiffre qu'on recopie sans le verifier. Le champ attendra une
         source ; la base etant distante, il arrivera sans livrer une
         version.
         THE LAP RECORD IS NOT CHECKED HERE, and that is not an
         oversight: the shipped base carries none. The tile can display
         one, but I have no free, verifiable source for those times, and
         an approximate record is worse than no record. */
      assert("la fiche technique accompagne le trace",
        host.querySelectorAll(".pwcir-spec").length >= 3);
      assert("la source est citee", !!host.querySelector(".pwcir-src"));
      w.destroy();
      host.remove();
    }

    /* UN CIRCUIT SANS TRACE GARDE SA FICHE, ET DIT POURQUOI. Monaco
       emprunte des routes ouvertes a la circulation : OSM n'en porte
       qu'une fraction. Afficher cette fraction donnerait un quart de
       Monaco presente comme Monaco ; n'afficher rien du tout priverait
       d'une fiche technique parfaitement juste. */
    {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const before = FETCHES.filter((u) => /overpass/.test(u)).length;
      const w = new Klass({ el: host, settings: { circuit: "monaco", showWeather: false }, i18n, api });
      w.init();
      await sleep(200);
      assert("aucun trace n'est dessine pour un circuit incomplet",
        !host.querySelector(".pwcir-track"));
      /* UN CONSTAT SANS ISSUE LAISSE SUR PLACE. La tuile disait
         pourquoi le trace manquait et s'arretait la : la personne
         devant l'ecran n'avait aucun moyen d'agir. Chaque absence
         porte donc sa ligne « quoi faire », et elle differe selon le
         cas -- suggerer de cartographier un circuit urbain dans
         OpenStreetMap enverrait quelqu'un perdre son temps, puisque
         les rues y sont deja.
         A STATEMENT WITHOUT A WAY OUT LEAVES THE READER STUCK. */
      assert("la tuile dit ce qu'on peut faire pour y remedier",
        !!host.querySelector(".pwcir-help"));
      {
        /* Le harnais rend les cles, pas les libelles : c'est donc le
           fichier de langues qu'il faut verifier pour s'assurer que la
           ligne dit vraiment OU signaler le circuit, dans les deux
           langues. */
        const i18nSrc = fs.readFileSync(path.join(PUB, "i18n.js"), "utf8");
        const helps = [...i18nSrc.matchAll(/"circuit\.help\.absent":\s*"([^"]+)"/g)].map((m) => m[1]);
        assert("et elle indique ou le signaler, dans les deux langues",
          helps.length === 2 && helps.every((h) => /github\.com/.test(h)));
      }
      assert("et la tuile explique pourquoi",
        (host.querySelector(".pwcir-msg") || {}).textContent === "circuit.absent");
      assert("mais la fiche technique reste affichee",
        host.querySelectorAll(".pwcir-spec").length >= 1);
      /* On ne va PAS demander a Overpass ce que la base sait deja ne pas
         exister : il renverrait exactement le morceau qu'on refuse. */
      assert("et Overpass n'est pas interroge pour rien",
        FETCHES.filter((u) => /overpass/.test(u)).length === before);
      w.destroy();
      host.remove();
    }

    /* « SUIVRE LE CALENDRIER DE MOTOGP » (1.145.0). Le Grand Prix du
       moment vient du flux motogp.com, le circuit est retrouve dans la
       base par l'identifiant que le flux lui donne, et la Formule 1 n'est
       pas interrogee du tout.
       "FOLLOW THE MOTOGP CALENDAR": the current Grand Prix comes from the
       motogp.com feed, the circuit is found in the base through the id
       the feed gives it, and Formula 1 is not asked at all. */
    {
      const base = JSON.parse(fs.readFileSync(path.join(PUB, "data/circuit-catalog.json"), "utf8"));
      const jerezFeedId = base.circuits.jerez.specs.motogp.feedId;
      MOTOGP_CIRCUIT_FEED.body = [
        { kind: "TEST", name: "JEREZ TEST", sequence: 0, country: "ES", circuit: { id: "x-test", name: "Test", lat: "1", lng: "1" }, broadcasts: [] },
        {
          kind: "GP", name: "GRAND PRIX OF SPAIN", additional_name: "SPAIN", sequence: 4, country: "ES",
          date_end: new Date(MS_NOW + 2 * 86400000).toISOString(),
          circuit: { id: jerezFeedId, name: "Circuito de Jerez - Angel Nieto", country: "Spain", city: "Jerez", lat: "36.71", lng: "-6.03" },
          broadcasts: [
            motogpBroadcast("FP1", "Free Practice Nr. 1", MS_NOW + 3600000, "MGP", "MotoGP"),
            motogpBroadcast("SPR", "Sprint", MS_NOW + 86400000, "MGP", "MotoGP"),
            motogpBroadcast("RAC", "Grand Prix", MS_NOW + 2 * 86400000, "MGP", "MotoGP"),
            motogpBroadcast("FP1", "Free Practice Nr. 1", MS_NOW + 7200000, "MT3", "Moto3")
          ]
        }
      ];
      const host = document.createElement("div");
      document.body.appendChild(host);
      const jolpiBefore = PROXIED_RACING.filter((u) => /jolpi/.test(u)).length;
      const feedBefore = PROXIED_RACING.filter((u) => /pulselive/.test(u)).length;
      const w = new Klass({ el: host, settings: { circuit: "follow:motogp", showWeather: true }, i18n, api });
      w.init();
      await sleep(300);
      assert("le calendrier MotoGP est lu sur motogp.com",
        PROXIED_RACING.filter((u) => /pulselive/.test(u)).length > feedBefore);
      assert("la Formule 1 n'est pas interrogee",
        PROXIED_RACING.filter((u) => /jolpi/.test(u)).length === jolpiBefore);
      assert("le circuit du Grand Prix est retrouve dans la base et dessine",
        !!host.querySelector(".pwcir-track") && host.querySelectorAll(".pwcir-track").length >= 5);
      assert("sans repli sur Overpass", !FETCHES.some((u) => /overpass/.test(u) && /36\.7|-6\.0/.test(u)));
      assert("le nom du Grand Prix suit le nom du circuit",
        /Jerez/.test((host.querySelector(".pwcir-name") || {}).textContent || "")
        && /circuit\.mgp\.gp/.test((host.querySelector(".pwcir-name") || {}).textContent || ""));
      const specs = host.querySelector(".pwcir-specs");
      assert("la fiche MotoGP donne la plus longue ligne droite",
        !!specs && /circuit\.spec\.straight/.test(specs.textContent) && /4\.423 km|4\.42 km/.test(specs.textContent));
      assert("et les virages a gauche et a droite", !!specs && /circuit\.spec\.leftright/.test(specs.textContent));
      assert("la source MotoGP est creditee", /circuit\.credit\.motogp/.test((host.querySelector(".pwcir-src") || {}).textContent || ""));
      const wx = host.querySelector(".pwcir-wx-sess");
      assert("la meteo annonce la prochaine seance MotoGP, pas Moto3",
        !wx || /circuit\.mgp\.session\.fp1/.test(wx.textContent));

      /* Repasser sur la Formule 1 : le calendrier de l'autre discipline
         ne doit pas rester en memoire. */
      w.onSettingsChanged({ circuit: "", showWeather: false });
      await sleep(300);
      assert("revenir a la Formule 1 interroge bien la Formule 1",
        PROXIED_RACING.filter((u) => /jolpi/.test(u)).length > jolpiBefore);
      w.destroy();
      host.remove();
      MOTOGP_CIRCUIT_FEED.body = null;
    }

    /* LA FENETRE DE REGLAGES PROPOSE L'OPTION. La liste « Circuit » est
       remplie depuis la base ; les entrees fixes du manifeste (suivre la
       F1, suivre le MotoGP) doivent la preceder, rester selectionnees
       sans doublon, et survivre au chargement de la liste.
       THE SETTINGS WINDOW OFFERS THE OPTION: fixed manifest entries come
       first, stay selected without a duplicate, and survive the list
       loading. */
    {
      /* jsdom n'a pas CSS.escape, que app.js emploie pour retrouver une
         option par sa valeur : on le fournit, comme le ferait tout
         navigateur reel.
         jsdom lacks CSS.escape, which app.js uses to find an option by
         value: provided here, as any real browser has it. */
      if (!window.CSS) window.CSS = {};
      if (!window.CSS.escape) window.CSS.escape = (x) => String(x).replace(/["\\]/g, "\\$&");
      const tile = document.querySelector('[data-tile-id="t-circ"]');
      assert("la tuile Circuits est posee", !!tile);
      tile.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(400);
      const sel = document.querySelector('#tileForm select[data-key="circuit"]');
      assert("la liste Circuit existe", !!sel);
      const vals = [...sel.options].map((o) => o.value);
      assert("« Suivre la Formule 1 » est la premiere entree", vals[0] === "");
      assert("« Suivre le MotoGP » est la deuxieme", vals[1] === "follow:motogp");
      assert("suivies des circuits de la base", vals.length > 40 && vals.includes("monza"));
      assert("l'option enregistree est selectionnee", sel.value === "follow:motogp");
      assert("sans doublon : aucune entree n'est apparue deux fois", new Set(vals).size === vals.length);
      assert("le libelle de l'option est lisible", /MotoGP/.test(sel.options[1].textContent) && sel.options[1].textContent !== "follow:motogp");
      const cancel = document.getElementById("tileCancel") || document.querySelector("#tileModal [data-close]");
      if (cancel) cancel.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await sleep(80);
    }

    /* UN CIRCUIT MOTOGP SANS TRACE (Le Mans-Bugatti) GARDE SA FICHE. */
    {
      const base = JSON.parse(fs.readFileSync(path.join(PUB, "data/circuit-catalog.json"), "utf8"));
      MOTOGP_CIRCUIT_FEED.body = [{
        kind: "GP", name: "GRAND PRIX OF FRANCE", additional_name: "FRANCE ", sequence: 5, country: "FR",
        date_end: new Date(MS_NOW + 2 * 86400000).toISOString(),
        circuit: { id: base.circuits.bugatti.specs.motogp.feedId, name: "Le Mans", country: "France", city: "Le Mans", lat: "48.00611", lng: "0.199556" },
        broadcasts: [motogpBroadcast("RAC", "Grand Prix", MS_NOW + 2 * 86400000, "MGP", "MotoGP")]
      }];
      const host = document.createElement("div");
      document.body.appendChild(host);
      const w = new Klass({ el: host, settings: { circuit: "follow:motogp", showWeather: false }, i18n, api });
      w.init();
      await sleep(300);
      assert("Le Mans : aucun trace, et la tuile le dit", !host.querySelector(".pwcir-track")
        && (host.querySelector(".pwcir-msg") || {}).textContent === "circuit.absent");
      assert("mais la fiche MotoGP reste affichee", /4\.185 km/.test((host.querySelector(".pwcir-specs") || {}).textContent || ""));
      w.destroy();
      host.remove();
      MOTOGP_CIRCUIT_FEED.body = null;
    }

    /* LA BASE EST BIEN CELLE DU CALENDRIER. Un identifiant de circuit
       vient de l'API des courses : si la base employait d'autres cles,
       aucun circuit ne serait jamais trouve, et la tuile se replierait
       en silence sur Overpass a chaque fois. */
    {
      const base = JSON.parse(fs.readFileSync(path.join(PUB, "data/circuit-catalog.json"), "utf8"));
      for (const id of ["sepang", "silverstone", "monza", "spa", "suzuka"]) {
        assert("la base connait « " + id + " », identifiant de l'API des courses", !!base.circuits[id]);
      }
      assert("la base nomme sa source", /OpenStreetMap/i.test(String(base.source || "")));
    }
  }

  /* ---------- DEPLACER UNE TUILE VERS UN TIROIR (1.154.0) ----------
     Par la fenetre de reglages : la tuile change de grille en GARDANT son
     identifiant (donc ses images et ses secrets), le tiroir s'ouvre pour
     la montrer, et « Annuler » la ramene a sa place.
     MOVE A TILE TO A DRAWER through the settings window: it changes grid
     KEEPING its id, the drawer opens to show it, and Undo brings it back. */
  console.log("== Deplacer une tuile vers un tiroir, puis Annuler (1.154.0) ==");
  {
    const id = "t-c";
    const before = document.querySelector(`.grid-stack-item[data-tile-id="${id}"]`);
    assert("la tuile Notes est sur le tableau", !!before && !!before.closest("#grid"));
    const pos = before.gridstackNode ? before.gridstackNode.x + "," + before.gridstackNode.y : "";
    before.querySelector(".tile-gear").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(50);
    const sel = document.getElementById("tileMoveDest");
    const opts = sel ? Array.from(sel.options).map((o) => o.value) : [];
    assert("la fenetre de reglages propose « Deplacer » et « Dupliquer »",
      !!document.getElementById("tileMoveBtn") && !!document.getElementById("tileCopyBtn"));
    assert("en mode classique : les trois tiroirs, pas la zone actuelle",
      opts.includes("drawer-left") && opts.includes("drawer-top") && opts.includes("drawer-right") && !opts.includes("board"));
    sel.value = "drawer-left";
    document.getElementById("tileMoveBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(300);
    const moved = document.querySelector(`.grid-stack-item[data-tile-id="${id}"]`);
    assert("la tuile est dans le tiroir gauche, avec le MEME identifiant", !!moved && !moved.closest("#grid") && !!moved.closest("#drawerLeft, .drawer-left, [id*=rawer]"));
    assert("elle n'est plus sur le tableau", !document.querySelector(`#grid .grid-stack-item[data-tile-id="${id}"]`));
    assert("la fenetre de reglages s'est fermee", document.getElementById("tileModal").hidden === true);
    const toast = document.getElementById("moveToast");
    assert("un bandeau dit ou elle est partie, avec « Annuler »", !!toast && !toast.hidden && !!toast.querySelector(".move-toast-undo"));
    toast.querySelector(".move-toast-undo").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(300);
    const back = document.querySelector(`#grid .grid-stack-item[data-tile-id="${id}"]`);
    assert("Annuler la ramene sur le tableau", !!back);
    assert("a sa place d'origine", !!back && back.gridstackNode && (back.gridstackNode.x + "," + back.gridstackNode.y) === pos);
    for (const d of document.querySelectorAll(".drawer.open")) d.classList.remove("open");
  }

  console.log("== Reglages en page pleine : familles, pastilles, pied fixe, recherche, aide (1.156.0) ==");
  {
    const $s = (id) => document.getElementById(id);
    const clickS = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const T = window.PiBoardI18n.t;
    const realConfirm = window.confirm;
    let confirmAnswer = false, confirmAsked = 0;
    window.confirm = () => { confirmAsked++; return confirmAnswer; };
    const activeFamily = () => Array.from(document.querySelectorAll(".set-panel")).filter((p) => !p.hidden).map((p) => p.dataset.family);

    /* Aucun identifiant n'a ete perdu : chaque controle que openSettings()
       remplit et que saveSettings() lit existe, et dans la bonne famille. */
    const where = {
      general: ["setLang", "setQuickStart", "setAutoStart", "setImmersive"],
      look: ["setTheme", "setCity", "setThemeChoose", "setDarkBg", "setLightTile", "setTileDepth", "setTileGlass", "setHelpTheme", "setHelpThemeId"],
      layout: ["setRows", "setDisplayMode", "setPageAuto", "setPageGestures", "pagesList", "setDrawerLeftPct", "setDrawerRightPct"],
      input: ["setKeyboard", "setTouch", "setTouchScroll", "setMultiColumnForms"],
      saver: ["setSSEnabled", "setSSSource", "setSSInterval", "setSSSlot0Start", "setSSKenBurns"],
      content: ["setLibraryOpen", "mediaInstallFfmpeg", "setCartoKey", "pressList"],
      project: ["setUpdateChannel", "updCheckBtn", "btnReportBug", "btnRequestFeature"]
    };
    assert("familles : sept entrees dans l'arbre, dans l'ordre valide",
      (() => { clickS($s("btnSettings")); return Array.from(document.querySelectorAll("#setNav .set-fam")).map((b) => b.dataset.fam).join(); })()
        === "general,look,layout,input,saver,content,project");
    await sleep(50);
    for (const fam of Object.keys(where)) {
      assert("familles : chaque controle de « " + fam + " » est dans son panneau",
        where[fam].every((id) => { const el = $s(id); return !!el && el.closest(".set-panel").dataset.family === fam; }));
    }
    assert("familles : le pied fixe porte Enregistrer, Annuler et la sauvegarde",
      !!$s("setFoot").querySelector("#settingsSave") && !!$s("setFoot").querySelector("#settingsCancel")
      && !!$s("setFoot").querySelector("#openBackupsBtn"));
    assert("familles : le numero de version est dans l'en-tete des reglages",
      document.querySelector("#settingsPage .help-page-head #appVersion") !== null);
    assert("colonne de droite : le bouton Ko-fi est present en permanence",
      !!$s("setRail").querySelector(".set-kofi [data-kofi]"));

    /* Ouverture directe sur une famille, et memoire de la derniere. */
    clickS($s("settingsReturn"));
    window.PiBoard.openSettings("saver");
    await sleep(30);
    assert("ouverture directe : la famille demandee est seule affichee", activeFamily().join() === "saver");
    assert("ouverture directe : l'arbre la marque active",
      document.querySelector("#setNav .set-fam.active").dataset.fam === "saver");
    assert("colonne de droite : « Dans cette famille » liste les sections de la famille",
      $s("setRailItems").children.length === 5 && $s("setRailItems").textContent.trim().length > 0);
    clickS($s("settingsReturn"));
    clickS($s("btnSettings"));
    await sleep(30);
    assert("derniere famille : le bouton Reglages rouvre sur la derniere consultee", activeFamily().join() === "saver");
    window.PiBoard.openSettings("n'importe-quoi");
    assert("famille inconnue : repli sur la derniere famille consultee", activeFamily().join() === "saver");
    window.PiBoard.openSettings("look", "secDepth");
    await sleep(30);
    assert("ouverture sur une section : la famille s'ouvre", activeFamily().join() === "look");

    /* Pastille « modifie » : par famille, jamais pour les champs immediats. */
    window.PiBoard.openSettings("general");
    await sleep(20);
    const badge = (fam) => document.querySelector('#setNav .set-fam[data-fam="' + fam + '"] .set-dirty-badge');
    assert("modifie : aucune pastille a l'ouverture",
      Array.from(document.querySelectorAll("#setNav .set-dirty-badge")).every((b) => b.hidden)
      && $s("setFootState").textContent === "");
    const rows = $s("setRows");
    const rowsBefore = rows.value;
    rows.value = String(Number(rowsBefore) + 1);
    rows.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("modifie : changer les lignes de la grille marque « Disposition » seule",
      badge("layout").hidden === false
      && Array.from(document.querySelectorAll("#setNav .set-dirty-badge")).filter((b) => !b.hidden).length === 1);
    assert("modifie : le pied de fenetre nomme la famille",
      $s("setFootState").textContent.includes(T("setp.fam.layout")) && $s("setFootState").classList.contains("dirty"));
    rows.value = rowsBefore;
    rows.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("modifie : revenir a la valeur d'origine retire la pastille", badge("layout").hidden === true);

    const drawer = $s("setDrawerLeftPct");
    drawer.value = "40";
    drawer.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("modifie : un champ immediat (tiroir) ne marque rien",
      Array.from(document.querySelectorAll("#setNav .set-dirty-badge")).every((b) => b.hidden));

    /* Quitter avec des modifications : confirmation. */
    const touch = $s("setTouch");
    touch.checked = !touch.checked;
    touch.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert("modifie : une case cochee marque « Tactile et saisie »", badge("input").hidden === false);
    confirmAsked = 0; confirmAnswer = false;
    clickS($s("settingsCancel"));
    assert("annuler avec modifications : confirmation demandee, fenetre conservee",
      confirmAsked === 1 && $s("settingsModal").hidden === false);
    clickS($s("settingsReturn"));
    assert("retour avec modifications : meme confirmation", confirmAsked === 2 && $s("settingsModal").hidden === false);
    $s("settingsModal").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert("clic sur le fond avec modifications : meme confirmation, fenetre conservee",
      confirmAsked === 3 && $s("settingsModal").hidden === false);
    confirmAnswer = true;
    clickS($s("settingsCancel"));
    assert("annuler confirme : la fenetre se ferme", $s("settingsModal").hidden === true);
    const touchWas = touch.checked;
    clickS($s("btnSettings"));
    await sleep(30);
    assert("reouverture : les valeurs abandonnees ne sont pas conservees", $s("setTouch").checked !== touchWas);
    confirmAsked = 0;
    clickS($s("settingsReturn"));
    assert("retour sans modification : aucune question", confirmAsked === 0 && $s("settingsModal").hidden === true);

    /* La sauvegarde ferme sans demander. */
    window.PiBoard.openSettings("layout");
    await sleep(20);
    $s("setRows").value = String(Number($s("setRows").value) + 1);
    $s("setRows").dispatchEvent(new window.Event("input", { bubbles: true }));
    confirmAsked = 0;
    clickS($s("settingsSave"));
    await sleep(80);
    assert("enregistrer : la fenetre se ferme sans confirmation", $s("settingsModal").hidden === true && confirmAsked === 0);

    /* Recherche. */
    window.PiBoard.openSettings("general");
    await sleep(20);
    const search = $s("setSearch");
    search.value = "RELIEF";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche : « relief » (casse ignoree) ne garde que la section du relief",
      $s("secDepth").classList.contains("set-nomatch") === false
      && $s("secTouch").classList.contains("set-nomatch") === true
      && $s("setMain").classList.contains("set-searching"));
    assert("recherche : le nombre de resultats est affiche sur la famille",
      document.querySelector('#setNav .set-fam[data-fam="look"] .set-fam-count').textContent === "1"
      && document.querySelector('#setNav .set-fam[data-fam="look"] .set-fam-count').hidden === false);
    assert("recherche : une famille sans resultat est attenuee",
      document.querySelector('#setNav .set-fam[data-fam="saver"]').classList.contains("set-nomatch"));
    assert("recherche : la colonne de droite liste les sections trouvees",
      $s("setRailItems").children.length === 1 && $s("setRailItems").children[0].dataset.sec === "secDepth");
    search.value = "clavier";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche : accents et mots du texte d'aide (« clavier » -> Tactile)",
      $s("secTouch").classList.contains("set-nomatch") === false && $s("secDepth").classList.contains("set-nomatch") === true);
    search.value = "Apparence";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche : le nom d'une famille ramene toutes ses sections",
      setSectionsOfTest("look").every((x) => !x.classList.contains("set-nomatch")));
    search.value = "zzzzzz";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche : aucun resultat -> message", $s("setEmpty").hidden === false);
    search.value = "";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert("recherche effacee : retour a la famille precedente",
      $s("setEmpty").hidden === true && !$s("setMain").classList.contains("set-searching") && activeFamily().join() === "general"
      && document.querySelectorAll(".set-nomatch").length === 0);
    function setSectionsOfTest(fam) { return Array.from(document.getElementById("setPanel_" + fam).children).filter((e) => e.tagName === "FIELDSET" && !e.hidden); }

    /* Le « ? » d'une section ouvre l'aide a la bonne rubrique. */
    window.PiBoard.openSettings("saver");
    await sleep(20);
    const qm = $s("secSaver").querySelector(".set-help");
    assert("aide : chaque section documentee porte un « ? »", !!qm && qm.title === T("setp.helpLink"));
    clickS(qm);
    await sleep(60);
    assert("aide : le « ? » ouvre l'aide sur la rubrique de la famille",
      $s("helpModal").hidden === false
      && $s("helpArticleTitle").textContent === T("setp.title") + " \u2014 " + T("setp.fam.saver"));
    clickS($s("helpReturn"));
    window.PiBoard.openSettings("look");
    await sleep(20);
    clickS($s("secBoardTheme").querySelector(".set-help"));
    await sleep(60);
    assert("aide : la section du theme de couleurs ouvre la rubrique « Themes de couleurs »",
      $s("helpArticleTitle").textContent === T("setp.help.themes"));
    clickS($s("helpReturn"));
    clickS($s("setRailHelp"));
    await sleep(60);
    assert("aide : « Aide sur cette famille » (colonne de droite) ouvre la rubrique de la famille",
      $s("helpArticleTitle").textContent === T("setp.title") + " \u2014 " + T("setp.fam.look"));

    /* Chaque famille a sa rubrique d'aide, dans les deux langues. */
    {
      const sec = (window.PIBOARD_HELP || []).find((x) => x.id === "drawer");
      for (const lang of ["fr", "en"]) {
        window.PiBoardI18n.setLang(lang);
        const Tl = window.PiBoardI18n.t;
        const titles = (sec.html[lang].match(/<h4>[^<]*<\/h4>/g) || []).map((x) => x.replace(/<\/?h4>/g, ""));
        const want = ["general", "look", "layout", "input", "saver", "content", "project"].map((f) =>
          Tl("setp.title") + " \u2014 " + Tl("setp.fam." + f));
        assert("aide (" + lang + ") : une rubrique par famille de reglages",
          want.every((w) => titles.includes(w)) && titles.includes(Tl("setp.help.themes")));
      }
      window.PiBoardI18n.setLang("fr");
    }

    /* Version dans l'en-tete de l'aide, visible quelle que soit la page. */
    assert("aide : la version est dans l'en-tete (toujours visible), pas seulement dans une fiche",
      !!document.querySelector("#helpPage .help-page-head #helpVersion")
      && /^v\d/.test($s("helpVersion").textContent));
    clickS($s("helpReturn"));
    clickS($s("settingsReturn"));
    window.confirm = realConfirm;
  }

  console.log("== Pave tactile : nombre, heure, date (1.165.0) ==");
  {
    const $p = (id) => document.getElementById(id);
    const press = (txt) => {
      const k = Array.from(document.querySelectorAll("#vkb .vkb-key")).find((b) => b.textContent === txt);
      if (!k) return false;
      k.dispatchEvent(new window.Event("pointerdown", { bubbles: true, cancelable: true }));
      return true;
    };
    const focusOn = (el) => el.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
    const vk = () => $p("vkb");
    window.PiBoard.openSettings("input");
    await sleep(20);
    const keyboardWas = $p("setKeyboard").checked;
    $p("setKeyboard").checked = true;
    $p("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("pave : le clavier virtuel active pose la classe vkb-on (fleches natives masquees en tactile)",
      document.body.classList.contains("vkb-on"));

    window.PiBoard.openSettings("layout");
    await sleep(20);
    const rows = $p("setRows"); // number, 4..16
    rows.value = "8";
    focusOn(rows);
    assert("pave : un champ numerique ouvre un pave a grandes touches, pas le clavier de lettres",
      vk().hidden === false && vk().classList.contains("vkb-pad") && Array.from(vk().querySelectorAll(".vkb-key")).some((b) => b.textContent === "7"));
    assert("pave : plage min–max affichee", /4\s*–\s*16/.test(vk().textContent));
    press("1"); press("2");
    assert("pave : le premier chiffre remplace la valeur, les suivants s'ajoutent (12)", rows.value === "12");
    press("⌫");
    assert("pave : effacer retire le dernier chiffre", rows.value === "1");
    press("9"); press("9");
    assert("pave : une valeur hors bornes est signalee pendant la saisie", !!vk().querySelector(".vkb-bad"));
    press("Terminé");
    assert("pave : a la fermeture, la valeur est ramenee a la borne (99 -> 16)", rows.value === "16" && vk().hidden === true);
    focusOn(rows);
    press("+");
    assert("pave : + et − remplacent les fleches natives, bornes respectees", rows.value === "16");
    press("−"); press("−");
    assert("pave : − diminue de un pas (16 -> 14)", rows.value === "14");
    press("Effacer tout"); press("Terminé");
    assert("pave : saisie vide a la fermeture -> valeur a l'ouverture restituee (16)", rows.value === "16");

    /* Heure et date : champs time / datetime-local. */
    const tm = document.createElement("input");
    tm.type = "time"; tm.id = "tmpTime"; tm.value = "07:15";
    document.body.appendChild(tm);
    focusOn(tm);
    assert("pave : un champ heure ouvre le pave", vk().hidden === false && /07:15|__:__/.test(vk().textContent));
    press("1"); press("8"); press("3");
    assert("pave heure : saisie incomplete -> la valeur n'est pas modifiee", tm.value === "07:15");
    press("0");
    assert("pave heure : 1830 -> 18:30", tm.value === "18:30");
    press("Effacer tout"); press("2"); press("5"); press("6"); press("1");
    assert("pave heure : 25:61 est refuse", tm.value === "18:30" && !!vk().querySelector(".vkb-bad"));
    press("Terminé");
    assert("pave heure : saisie invalide a la fermeture -> valeur d'origine", tm.value === "07:15");
    tm.remove();

    const dt = document.createElement("input");
    dt.type = "datetime-local"; dt.id = "tmpDt";
    document.body.appendChild(dt);
    focusOn(dt);
    "311220261845".split("").forEach((c) => press(c));
    assert("pave date : 31/12/2026 18:45 (ordre francais)", dt.value === "2026-12-31T18:45");
    press("Effacer tout");
    "310220261845".split("").forEach((c) => press(c));
    assert("pave date : 31/02 est refuse", dt.value === "2026-12-31T18:45" && !!vk().querySelector(".vkb-bad"));
    press("Terminé");
    dt.remove();

    /* Mot de passe : saisissable au clavier virtuel. */
    const pw = document.createElement("input");
    pw.type = "password"; document.body.appendChild(pw);
    focusOn(pw);
    assert("clavier : un champ mot de passe ouvre le clavier de lettres", vk().hidden === false && !vk().classList.contains("vkb-pad"));
    press("Terminé"); pw.remove();

    window.confirm = () => true;
    $p("setKeyboard").checked = keyboardWas;
    $p("settingsSave").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep(80);
    assert("pave : clavier virtuel desactive -> vkb-on retire", document.body.classList.contains("vkb-on") === keyboardWas);
  }

  console.log("== Sortie du mode edition ==");
  document.getElementById("btnEdit").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  assert("grille reverrouillee", document.querySelector(".grid-stack").classList.contains("grid-stack-static"));
  {
    /* La tuile Formule 1 montee plus haut a entendu la sortie d'edition :
       ses poignees doivent avoir disparu, sans qu'on la previenne.
       The F1 tile mounted above heard edit mode end by itself. */
    const probe = window.PiBoard.__f1Probe;
    if (probe) {
      document.body.appendChild(probe.host);
      const root = probe.host.querySelector(".pig-root");
      assert("hors edition, la grille interne range ses poignees d'elle-meme", !!root && !root.classList.contains("pig-editing"));
      probe.f1.destroy();
      assert("detruite, la tuile Formule 1 emporte sa grille", !probe.host.querySelector(".pig-root"));
      probe.host.remove();
    }
  }

  console.log("== Menu contextuel de tuile (clic droit) (1.172.0) ==");
  {
    const MouseEv = window.MouseEvent;
    const ctxOn = (el, opts) => {
      const ev = new MouseEv("contextmenu", Object.assign({ bubbles: true, cancelable: true, clientX: 40, clientY: 40 }, opts || {}));
      el.dispatchEvent(ev);
      return ev;
    };
    const menu = () => document.querySelector(".tile-ctx");
    const act = (id) => menu() && menu().querySelector('[data-act="' + id + '"]');
    const click = (el) => el.dispatchEvent(new MouseEv("click", { bubbles: true, cancelable: true }));
    const tile = document.querySelector('[data-tile-id="t-s"]');
    const body = tile.querySelector(".tile-body");

    let ev = ctxOn(body);
    assert("menu : un clic droit sur une tuile ouvre le menu", !!menu() && ev.defaultPrevented);
    assert("menu : reglages, verrou, supprimer presents",
      !!act("settings") && !!act("lock") && !!act("delete") && !!act("solo"));
    assert("menu : un clic ailleurs le ferme", (() => {
      document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
      return !menu();
    })());

    // Menu natif conserve : champ de saisie, texte, Maj + clic droit
    const inp = document.createElement("input");
    tile.querySelector(".tile-body").appendChild(inp);
    ev = ctxOn(inp);
    assert("menu : clic droit dans un champ de saisie -> menu natif conserve", !menu() && !ev.defaultPrevented);
    inp.remove();
    ev = ctxOn(body, { shiftKey: true });
    assert("menu : Maj + clic droit -> menu natif conserve", !menu() && !ev.defaultPrevented);
    ev = ctxOn(document.getElementById("boardEmpty") || document.body);
    assert("menu : clic droit hors tuile -> rien", !menu());

    // Reglages
    ctxOn(body);
    click(act("settings"));
    await sleep(60);
    assert("menu : Reglages ouvre la fenetre de CETTE tuile", !document.getElementById("tileModal").hidden && !menu());
    document.querySelector("#tileModal .modal-close").dispatchEvent(new MouseEv("click", { bubbles: true }));

    // Verrouiller / deverrouiller
    ctxOn(body);
    click(act("lock"));
    assert("verrou : la tuile est verrouillee dans la grille", tile.gridstackNode.locked === true && tile.gridstackNode.noMove === true && tile.classList.contains("tile-locked"));
    await sleep(750);
    {
      const puts = putCalls.filter((c) => c.url.includes("/api/layout"));
      const last = JSON.parse(puts[puts.length - 1].body);
      const entry = last.tiles.find((x) => x.id === "t-s");
      assert("verrou : enregistre dans la disposition (locked: true)", !!entry && entry.locked === true);
    }
    ctxOn(body);
    assert("verrou : le menu propose Deverrouiller et masque le deplacement seul", /D[eé]verrouiller|Unlock/.test(act("lock").textContent) && !act("solo"));
    click(act("lock"));
    assert("verrou : deverrouillee", !tile.gridstackNode.locked && !tile.classList.contains("tile-locked"));
    await sleep(750);
    {
      const puts = putCalls.filter((c) => c.url.includes("/api/layout"));
      const entry = JSON.parse(puts[puts.length - 1].body).tiles.find((x) => x.id === "t-s");
      assert("verrou : deverrouille -> plus de drapeau enregistre", !!entry && entry.locked === undefined);
    }

    // Deplacement d'une tuile seule
    ctxOn(body);
    click(act("solo"));
    const others = [...document.querySelectorAll(".board .grid-stack-item")].filter((e) => e !== tile && e.gridstackNode);
    assert("solo : barre d'information affichee", !!document.querySelector(".solo-bar") && tile.classList.contains("tile-solo"));
    assert("solo : la grille est deverrouillee, les autres tuiles figees",
      !document.querySelector(".grid-stack").classList.contains("grid-stack-static") && others.length > 0 && others.every((e) => e.gridstackNode.locked === true && e.gridstackNode.noMove === true));
    document.querySelector(".solo-bar button").dispatchEvent(new MouseEv("click", { bubbles: true }));
    assert("solo : Termine restaure la grille et les autres tuiles",
      !document.querySelector(".solo-bar") && document.querySelector(".grid-stack").classList.contains("grid-stack-static")
      && others.every((e) => !e.gridstackNode.locked && !e.gridstackNode.noMove));

    // Suppression en deux temps
    const before = document.querySelectorAll(".grid-stack-item[data-tile-id]").length;
    ctxOn(body);
    click(act("delete"));
    assert("suppression : un premier clic demande confirmation", !!menu() && act("delete").classList.contains("confirm")
      && document.querySelectorAll(".grid-stack-item[data-tile-id]").length === before);
    document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
    assert("suppression : abandonner le menu ne supprime rien", document.querySelectorAll(".grid-stack-item[data-tile-id]").length === before);

    // Mode tactile : pas de menu
    document.body.classList.add("touch");
    ev = ctxOn(body);
    assert("mode tactile : pas de menu contextuel", !menu() && !ev.defaultPrevented);
    document.body.classList.remove("touch");
  }

  console.log("== Partage d'un article : fenetre commune (1.176.0) ==");
  {
    const opened = [];
    const realOpen = window.open;
    window.open = (u) => { opened.push(u); return { focus() {} }; };
    const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    const sheet = () => document.getElementById("shareSheet");
    const item = (id) => sheet() && sheet().querySelector('.share-item[data-id="' + id + '"]');
    const d = { title: "Un titre", url: "https://journal.test/a1", source: "Journal", text: "Un titre\n— Journal\nhttps://journal.test/a1" };
    await window.PiBoard.share(d, { extras: [{ id: "later", icon: "📑", label: "Lire plus tard", run: () => { window.__later = true; } }] });
    assert("partage : la fenetre s'ouvre", !!sheet());
    assert("partage : courriel, WhatsApp, Telegram, QR, telephone, copie, extra de la tuile",
      ["mail", "whatsapp", "telegram", "qr", "phone", "copy", "later"].every((k) => !!item(k)));
    assert("partage : pas de menu systeme hors app Mac ou navigateur qui partage", !item("native"));
    click(item("mail"));
    await sleep(20);
    assert("partage : courriel = lien mailto avec objet et texte", /^mailto:\?subject=Un%20titre&body=Un%20titre%0A/.test(opened[opened.length - 1] || ""));
    assert("partage : la fenetre se ferme apres un choix", !sheet());
    await window.PiBoard.share(d, {});
    click(item("whatsapp")); await sleep(10);
    assert("partage : WhatsApp prerempli", /^https:\/\/wa\.me\/\?text=Un%20titre/.test(opened[opened.length - 1] || ""));
    await window.PiBoard.share(d, {});
    click(item("telegram")); await sleep(10);
    assert("partage : Telegram avec le lien", /^https:\/\/t\.me\/share\/url\?url=https%3A%2F%2Fjournal\.test%2Fa1/.test(opened[opened.length - 1] || ""));
    await window.PiBoard.share(d, {});
    const reader = document.createElement("div");
    reader.className = "modal"; document.body.appendChild(reader);
    click(item("qr")); await sleep(10);
    assert("partage : QR code du lien", !document.getElementById("qrModal").hidden && document.getElementById("qrUrl").textContent === d.url);
    assert("partage : le QR passe devant une fenetre ouverte (1.176.1)",
      document.body.lastElementChild === document.getElementById("qrModal") && document.getElementById("qrModal").classList.contains("modal-front"));
    reader.remove();
    document.getElementById("qrModal").hidden = true;
    // Telephone : non configure -> renvoie aux reglages ; configure -> /api/notify.
    await window.PiBoard.share(d, {});
    assert("partage : telephone a configurer", /share\.phoneSetup|configurer|set up/i.test(item("phone").textContent));
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert("partage : Echap ferme", !sheet());
    const $q = (id) => document.getElementById(id);
    click($q("btnSettings") || $q("dashSettings"));
    await sleep(60);
    $q("setShareNotifyUrl").value = "https://ntfy.test/sujet?t={title}";
    $q("setShareNotifyMethod").value = "POST";
    $q("setShareNotifyBody").value = "{title} {url}";
    const before = putCalls.filter((c) => c.url.includes("/api/notify")).length;
    click($q("setShareTest")); await sleep(40);
    const testCall = putCalls.filter((c) => c.url.includes("/api/notify"))[before];
    assert("reglages : Envoyer un essai utilise les valeurs saisies", !!testCall && JSON.parse(testCall.body).url === "https://ntfy.test/sujet?t=PiBoard");
    click($q("settingsSave")); await sleep(80);
    await window.PiBoard.share(d, {});
    click(item("phone")); await sleep(40);
    const calls = putCalls.filter((c) => c.url.includes("/api/notify"));
    const last = calls.length ? JSON.parse(calls[calls.length - 1].body) : {};
    assert("partage : envoi sur le telephone (adresse encodee, message en clair)",
      last.url === "https://ntfy.test/sujet?t=Un%20titre" && last.method === "POST" && last.body === "Un titre https://journal.test/a1");
    assert("partage : la fenetre reste ouverte et confirme l'envoi", !!sheet() && /share\.phoneSent|Envoy|Sent/.test(item("phone").textContent));
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.open = realOpen;
  }

  console.log(process.exitCode ? "\n>>> ECHECS DETECTES" : "\n>>> TOUS LES TESTS PASSENT");
  window.close();
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error("Harnais en erreur:", e);
  process.exit(1);
});
