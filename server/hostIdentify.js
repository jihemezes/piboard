/* ============================================================
   PiBoard - server/hostIdentify.js  (1.183.0)
   Bouton « Identifier » de la tuile Analyse reseau : devine ce qu'est un
   appareil a partir d'indices recueillis sur le reseau LOCAL, en lecture
   seule, et propose un type et un nom que l'utilisateur valide.
   "Identify" button of the Network scan tile: guesses what a device is
   from clues gathered on the LOCAL network, read-only, and proposes a
   type and a name the user confirms.

   Indices / clues:
     - fabricant de la puce (OUI de la MAC) et nom d'hote, nom mDNS, NetBIOS
     - ports caracteristiques (Tuya 6668, ESPHome 6053, Chromecast 8008,
       imprimante 9100/631, Sonos 1400, Yeelight 55443...), titre et
       serveur des pages web
     - API locales ouvertes sans mot de passe : Shelly (/shelly,
       /rpc/Shelly.GetDeviceInfo), Tasmota (Status 0), Chromecast
       (/setup/eureka_info), Roku (/query/device-info)
     - annonces UPnP / SSDP (« bonjour » des TV, enceintes, box,
       imprimantes) : fabricant, modele, type d'appareil
     - empreintes APPRISES : quand l'utilisateur fixe un type, la
       combinaison fabricant + ports + nom est retenue et proposee pour
       un appareil semblable (data/netFingerprints.json)
   Rien n'est jamais ecrit sur l'appareil : uniquement des lectures.
   Nothing is ever written to the device: reads only.

   Les regles sont PURES (infer) pour etre testees sans reseau.
   Rules are PURE (infer) so they can be tested without a network.
   ============================================================ */
"use strict";

const http = require("http");
const dgram = require("dgram");
const store = require("./store");
const hostTools = require("./hostTools");

const IDENTIFY_PORTS = [22, 80, 139, 443, 445, 515, 548, 554, 631, 990, 1400, 1883, 3389, 5000, 5001, 6053, 6668,
  7000, 8008, 8009, 8060, 8080, 8123, 8443, 8883, 9100, 9999, 32400, 55443, 62078];
const FP_KEY = "netFingerprints";

/* ---------- Lectures HTTP locales / local HTTP reads ---------- */

function httpGet(ip, port, path, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const req = http.get({ host: ip, port, path, timeout: timeoutMs || 1500, headers: { "User-Agent": "PiBoard", Connection: "close" } }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (d) => { body += d; if (body.length > 65536) { req.destroy(); finish({ status: res.statusCode, body }); } });
        res.on("end", () => finish({ status: res.statusCode, body }));
        res.on("error", () => finish(null));
      });
      req.on("timeout", () => { req.destroy(); finish(null); });
      req.on("error", () => finish(null));
    } catch (e) { finish(null); }
  });
}
async function httpJson(ip, port, path, timeoutMs) {
  const r = await httpGet(ip, port, path, timeoutMs);
  if (!r || r.status !== 200) return null;
  try { return JSON.parse(r.body); } catch (e) { return null; }
}
function xmlTag(xml, tag) {
  const m = new RegExp("<" + tag + "[^>]*>([^<]{1,200})</" + tag + ">", "i").exec(String(xml || ""));
  return m ? m[1].trim() : null;
}

/* ---------- SSDP (UPnP) ----------
   Une requete M-SEARCH sur le groupe multicast ; les reponses sont
   gardees 2 minutes, pour qu'une identification en serie n'interroge
   pas le reseau a chaque appareil.
   One M-SEARCH on the multicast group; answers are kept 2 minutes so a
   batch identification does not query the network for every device. */
let ssdpCache = { at: 0, byIp: null, pending: null };
function parseSsdpResponse(text) {
  const out = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (m) out[m[1].toLowerCase()] = m[2].trim().slice(0, 300);
  }
  return { server: out.server || null, location: out.location || null, st: out.st || null, usn: out.usn || null };
}
function ssdpDiscover(timeoutMs) {
  if (ssdpCache.byIp && Date.now() - ssdpCache.at < 120000) return Promise.resolve(ssdpCache.byIp);
  if (ssdpCache.pending) return ssdpCache.pending;
  ssdpCache.pending = new Promise((resolve) => {
    const byIp = {};
    let sock;
    const end = () => {
      try { sock.close(); } catch (e) { /* noop */ }
      ssdpCache = { at: Date.now(), byIp, pending: null };
      resolve(byIp);
    };
    try {
      sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      sock.on("message", (msg, rinfo) => {
        const r = parseSsdpResponse(msg.toString("utf8"));
        const list = byIp[rinfo.address] || (byIp[rinfo.address] = []);
        if (list.length < 12 && !list.some((x) => x.location === r.location && x.st === r.st)) list.push(r);
      });
      sock.on("error", end);
      sock.bind(0, () => {
        const q = Buffer.from("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n");
        try { sock.send(q, 1900, "239.255.255.250"); setTimeout(() => { try { sock.send(q, 1900, "239.255.255.250"); } catch (e) { /* noop */ } }, 300); } catch (e) { /* noop */ }
        setTimeout(end, timeoutMs || 2500);
      });
    } catch (e) { setTimeout(end, 0); }
  });
  return ssdpCache.pending;
}
/* Description UPnP de l'appareil (sur l'appareil lui-meme uniquement).
   Device UPnP description (on the device itself only). */
async function ssdpDescription(ip, entries) {
  const out = { server: null, friendlyName: null, manufacturer: null, modelName: null, modelNumber: null, deviceType: null };
  for (const e of entries || []) {
    if (!out.server && e.server) out.server = e.server;
    if (out.friendlyName || !e.location) continue;
    let u;
    try { u = new URL(e.location); } catch (err) { continue; }
    if (u.protocol !== "http:" || u.hostname !== ip) continue;
    const r = await httpGet(ip, Number(u.port) || 80, u.pathname + u.search, 1500);
    if (!r || r.status !== 200) continue;
    out.friendlyName = xmlTag(r.body, "friendlyName");
    out.manufacturer = xmlTag(r.body, "manufacturer");
    out.modelName = xmlTag(r.body, "modelName");
    out.modelNumber = xmlTag(r.body, "modelNumber");
    out.deviceType = xmlTag(r.body, "deviceType");
  }
  return out.server || out.friendlyName ? out : null;
}

/* ---------- Collecte des indices / gathering clues ---------- */

async function gather(host) {
  const ip = host.ip;
  const ev = {
    vendor: host.vendor || null, hostname: host.hostname || null, mac: host.mac || null,
    isGateway: !!host.isGateway, mdns: null, netbios: null, ports: [], http: {},
    shelly: null, tasmota: null, chromecast: null, roku: null, ssdp: null
  };
  const [scan, mdns, nb, ssdpAll] = await Promise.all([
    hostTools.scanPorts(ip, IDENTIFY_PORTS, { timeoutMs: 800 }).catch(() => null),
    hostTools.mdnsName(ip).catch(() => null),
    hostTools.netbiosName(ip).catch(() => null),
    ssdpDiscover(2500).catch(() => ({}))
  ]);
  ev.mdns = mdns || null;
  ev.netbios = nb && nb.name ? nb.name : (typeof nb === "string" ? nb : null);
  if (scan) {
    ev.ports = scan.open.map((r) => r.port);
    for (const r of scan.open) if (r.http) ev.http[r.port] = { title: r.http.title || null, server: r.http.server || null, cert: r.http.cert ? r.http.cert.subject : null };
  }
  const has = (p) => ev.ports.includes(p);
  const tasks = [];
  if (has(80)) {
    tasks.push(httpJson(ip, 80, "/shelly", 1500).then((j) => { if (j && (j.type || j.model || j.gen)) ev.shelly = Object.assign({}, ev.shelly, j); }));
    tasks.push(httpJson(ip, 80, "/rpc/Shelly.GetDeviceInfo", 1500).then((j) => { if (j && (j.model || j.app)) ev.shelly = Object.assign({}, ev.shelly, j); }));
    tasks.push(httpJson(ip, 80, "/cm?cmnd=Status%200", 1500).then((j) => { if (j && j.Status) ev.tasmota = { deviceName: j.Status.DeviceName || null, friendlyName: Array.isArray(j.Status.FriendlyName) ? j.Status.FriendlyName[0] : j.Status.FriendlyName || null, module: j.StatusFWR ? j.StatusFWR.Hardware || null : null, version: j.StatusFWR ? j.StatusFWR.Version || null : null }; }));
  }
  if (has(8008)) tasks.push(httpJson(ip, 8008, "/setup/eureka_info", 1500).then((j) => { if (j && j.name) ev.chromecast = { name: j.name, model: j.model_name || null }; }));
  if (has(8060)) tasks.push(httpGet(ip, 8060, "/query/device-info", 1500).then((r) => { if (r && r.status === 200) ev.roku = { model: xmlTag(r.body, "model-name"), name: xmlTag(r.body, "friendly-device-name") }; }));
  const entries = ssdpAll && ssdpAll[ip];
  if (entries && entries.length) tasks.push(ssdpDescription(ip, entries).then((d) => { ev.ssdp = d; }));
  await Promise.all(tasks.map((p) => p.catch(() => null)));
  return ev;
}

/* ---------- Regles / rules ---------- */

const NAME_RULES = [
  [/shelly/i, "plug", "Shelly"], [/tasmota|sonoff/i, "plug", null], [/esphome/i, "iot", "ESPHome"], [/wled/i, "light", "WLED"],
  [/iphone/i, "phone", "iPhone"], [/ipad/i, "tablet", "iPad"], [/apple-?tv/i, "media", "Apple TV"], [/homepod/i, "assistant", "HomePod"],
  [/macbook|laptop|portable|thinkpad|latitude|zenbook|surface/i, "laptop", null], [/imac|mac-?mini|mac-?studio|desktop|^pc[-_]|-pc\b|workstation/i, "computer", null],
  [/galaxy-?watch|apple-?watch|watch/i, "watch", null], [/android|galaxy|pixel|redmi|oneplus|huawei|honor|oppo|xiaomi-?\d|phone|smartphone/i, "phone", null],
  [/tab\b|tablet|tablette/i, "tablet", null], [/playstation|ps[45]\b|xbox|nintendo/i, "console", null],
  [/roborock|rockrobo|roomba|dreame|ecovacs|deebot|vacuum|aspirateur|viomi|eufy-?robo/i, "vacuum", null],
  [/bravia|webos|tizen|android-?tv|freebox-?player|player|tv\b|-tv|television|smart-?tv/i, "tv", null],
  [/chromecast|fire-?tv|roku|shield|kodi|libreelec|osmc/i, "media", null],
  [/sonos|bose|denon|heos|marantz|yamaha|speaker|enceinte/i, "speaker", null], [/echo|alexa|google-?home|nest-?(mini|audio|hub)/i, "assistant", null],
  [/printer|imprimante|epson|canon|brother|laserjet|deskjet|officejet|envy|kyocera|xerox/i, "printer", null], [/bambu|prusa|octoprint|klipper|creality/i, "printer3d", null],
  [/cam\b|camera|ipcam|ezviz|tapo-?c|reolink|hikvision|dahua|arlo|wyze/i, "camera", null], [/ring-?|doorbell|sonnette|visiophone|interphone/i, "doorbell", null],
  [/nuki|serrure|lock/i, "lock", null], [/alarm|alarme|verisure|ajax/i, "alarm", null],
  [/clim|aircon|daikin|mitsubishi|airwell|fujitsu|panasonic-?ac|toshiba-?ac|midea|hvac/i, "aircon", null],
  [/netatmo|tado|thermostat|nest-?(thermostat|learning)|ecobee|radiateur|chaudiere|boiler/i, "heating", null],
  [/volet|shutter|blind|store|tahoma|somfy/i, "shutter", null], [/plug|prise|outlet|socket/i, "plug", null],
  [/bulb|lamp|lampe|light|ampoule|yeelight|lifx|nanoleaf|hue-?(bulb|light)|led/i, "light", null],
  [/linky|envoy|enphase|solar|solaire|onduleur|inverter|powerwall|zendure|ecoflow/i, "energy", null],
  [/tesla|zappi|wallbox|borne|charger|easee|renault|peugeot|vw-|bmw/i, "car", null],
  [/washer|dryer|lave|seche|frigo|fridge|oven|four|dishwasher|miele|bosch-?hc|homeconnect/i, "appliance", null],
  [/sensor|capteur|sonde|meteo|weather/i, "sensor", null],
  [/homeassistant|home-?assistant|hassio|jeedom|domoticz|zigbee|deconz|conbee|dirigera|tradfri|hue-?bridge|philips-?hue/i, "hub", null],
  [/raspberry|raspberrypi|rpi|umbrel|proxmox|ubuntu|debian|server|serveur/i, "server", null],
  [/diskstation|synology|qnap|nas\b|truenas|unraid/i, "nas", null],
  [/livebox|freebox|bbox|sfr-?box|box\b|router|routeur|fritz|gateway/i, "router", null],
  [/unifi|deco|repeater|repeteur|extender|switch|access-?point|\bap-|mesh|orbi|eero/i, "network", null]
];

const VENDOR_RULES = [
  [/espressif/i, "iot", 30, "vendor.espressif", "ESP8266 / ESP32"], [/tuya/i, "iot", 35, "vendor.tuya", "Tuya / Smart Life"], [/overkiz/i, "hub", 70, "vendor.overkiz", "Somfy TaHoma / Cozytouch"],
  [/somfy/i, "hub", 65, null], [/signify|philips lighting/i, "light", 60, null], [/sonos/i, "speaker", 85, null],
  [/synology/i, "nas", 85, null], [/qnap/i, "nas", 85, null], [/raspberry/i, "server", 70, null], [/ubiquiti/i, "network", 70, null],
  [/avm gmbh/i, "router", 60, null], [/sagemcom|freebox|arcadyan|technicolor|zte|huawei technologies/i, "router", 45, null],
  [/nintendo/i, "console", 80, null], [/sony interactive/i, "console", 85, null], [/amazon/i, "assistant", 45, null],
  [/google/i, "media", 35, null], [/roborock|rockrobo/i, "vacuum", 85, null], [/irobot/i, "vacuum", 85, null], [/ecovacs/i, "vacuum", 85, null],
  [/dreame/i, "vacuum", 80, null], [/daikin/i, "aircon", 80, null], [/netatmo/i, "heating", 60, null], [/tado/i, "heating", 80, null],
  [/bambu/i, "printer3d", 90, null], [/brother|seiko epson|canon/i, "printer", 65, null], [/hikvision|dahua|reolink|ezviz/i, "camera", 80, null],
  [/ring llc/i, "doorbell", 75, null], [/tesla/i, "car", 80, null], [/wallbox|easee|myenergi/i, "car", 80, null], [/enphase/i, "energy", 80, null],
  [/allterco|shelly/i, "plug", 55, null], [/itead|sonoff/i, "plug", 50, null], [/yeelight|lifx|nanoleaf/i, "light", 80, null],
  [/nuki/i, "lock", 85, null], [/withings/i, "sensor", 50, null], [/bsh hausger|miele|whirlpool/i, "appliance", 75, null],
  [/apple/i, "phone", 25, null], [/samsung/i, "phone", 20, null], [/xiaomi/i, "iot", 25, null], [/tp-link|tp link/i, "network", 35, null],
  [/intel|realtek|dell|lenovo|hewlett|asustek|micro-star|gigabyte/i, "computer", 35, null]
];

function vendorKey(v) {
  return String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 2).join(" ");
}
/* Prefixe d'un nom (sans numero de serie) / a name's prefix (no serial) */
function namePrefix(n) {
  const s = String(n || "").toLowerCase().replace(/\.local\.?$/, "").replace(/\.lan\.?$/, "");
  const m = /^[a-z]+(?:[-_][a-z]+)*/.exec(s.replace(/[-_]?[0-9a-f]{4,}$/i, ""));
  return m ? m[0].slice(0, 24) : "";
}
function signature(ev) {
  return [vendorKey(ev.vendor), (ev.ports || []).slice().sort((a, b) => a - b).join(","), namePrefix(ev.mdns || ev.hostname)].join("|");
}

function shellyType(model) {
  const m = String(model || "").toUpperCase();
  if (/PLUG/.test(m)) return "plug";
  if (/BULB|DUO|RGBW|DIMMER|VINTAGE|LED/.test(m)) return "light";
  if (/HT|H&T|DW|FLOOD|SMOKE|MOTION|SENSE|GAS/.test(m)) return "sensor";
  if (/EM|3EM|PRO3EM/.test(m)) return "energy";
  if (/ROLLER|SHUTTER|2PM|25/.test(m)) return "shutter";
  if (/TRV|THERM/.test(m)) return "heating";
  return "plug";
}

/* Calcule les propositions a partir des indices / computes proposals from clues */
function infer(ev, learned) {
  const cands = [];
  const evidence = [];
  const add = (type, score, model, clue) => {
    cands.push({ type, score, model: model || null });
    if (clue) evidence.push({ type, text: clue.text, key: clue.key || null, vars: clue.vars || null });
  };
  const has = (p) => (ev.ports || []).includes(p);
  const titles = Object.values(ev.http || {}).map((h) => [h.title, h.server].filter(Boolean).join(" ")).join(" ");

  if (ev.shelly) {
    const model = ev.shelly.model || ev.shelly.type || ev.shelly.app || "";
    add(shellyType(model + " " + (ev.shelly.app || "")), 95, "Shelly " + String(ev.shelly.app || ev.shelly.model || ev.shelly.type || "").trim(), { key: "clue.shellyApi", vars: { model } });
  }
  if (ev.tasmota) {
    const n = [ev.tasmota.deviceName, ev.tasmota.friendlyName].filter(Boolean).join(" ");
    const byName = NAME_RULES.find(([re]) => re.test(n));
    add(byName ? byName[1] : "plug", 85, "Tasmota" + (ev.tasmota.deviceName ? " · " + ev.tasmota.deviceName : ""), { key: "clue.tasmotaApi", vars: { name: n || "?" } });
  }
  if (ev.chromecast) {
    const n = ev.chromecast.name + " " + (ev.chromecast.model || "");
    const t = /nest|home|mini|audio/i.test(n) ? "assistant" : /tv/i.test(n) ? "tv" : "media";
    add(t, 90, ev.chromecast.model || "Chromecast", { key: "clue.chromecast", vars: { name: ev.chromecast.name } });
  }
  if (ev.roku) add("media", 90, ev.roku.model || "Roku", { key: "clue.roku", vars: { name: ev.roku.name || ev.roku.model || "Roku" } });
  if (ev.ssdp) {
    const s = ev.ssdp;
    const all = [s.deviceType, s.manufacturer, s.modelName, s.friendlyName, s.server].filter(Boolean).join(" ");
    let t = null, sc = 80;
    if (/InternetGatewayDevice|WANDevice/i.test(all)) t = "router";
    else if (/Printer/i.test(s.deviceType || "")) t = "printer";
    else if (/sonos|speaker|heos|bose/i.test(all)) t = "speaker";
    else if (/MediaRenderer|DIAL|tv|bravia|webos|tizen|samsung|lg electronics|philips tv|panasonic/i.test(all)) t = /tv|bravia|webos|tizen|samsung|lg electronics/i.test(all) ? "tv" : "media";
    else if (/hue|bridge/i.test(all)) t = "hub";
    else if (/MediaServer|synology|qnap|diskstation/i.test(all)) { t = /synology|qnap|diskstation/i.test(all) ? "nas" : "server"; }
    else if (/camera|ipcam|onvif/i.test(all)) t = "camera";
    else { const r = NAME_RULES.find(([re]) => re.test(all)); if (r) { t = r[1]; sc = 70; } }
    const model = [s.manufacturer, s.modelName || s.modelNumber].filter(Boolean).join(" ") || s.friendlyName || null;
    if (t) add(t, sc, model, { key: "clue.ssdp", vars: { what: [s.friendlyName, model].filter(Boolean).join(" — ") || s.server } });
    else if (model) evidence.push({ type: null, key: "clue.ssdpInfo", vars: { what: model } });
  }
  // Ports caracteristiques / telltale ports
  if (has(6668)) add("iot", 70, "Tuya", { key: "clue.port", vars: { port: 6668, what: "Tuya (Smart Life)" } });
  if (has(6053)) add("iot", 70, "ESPHome", { key: "clue.port", vars: { port: 6053, what: "ESPHome" } });
  if (has(55443)) add("light", 85, "Yeelight", { key: "clue.port", vars: { port: 55443, what: "Yeelight" } });
  if (has(9999)) add("plug", 55, "TP-Link Kasa", { key: "clue.port", vars: { port: 9999, what: "TP-Link Kasa" } });
  if (has(1400)) add("speaker", 80, "Sonos", { key: "clue.port", vars: { port: 1400, what: "Sonos" } });
  if (has(8008) || has(8009)) add("media", 65, "Google Cast", { key: "clue.port", vars: { port: has(8009) ? 8009 : 8008, what: "Google Cast" } });
  if (has(8060)) add("media", 70, "Roku", { key: "clue.port", vars: { port: 8060, what: "Roku" } });
  if (has(9100) || has(631) || has(515)) add("printer", 80, null, { key: "clue.port", vars: { port: has(9100) ? 9100 : has(631) ? 631 : 515, what: "IPP / JetDirect" } });
  if (has(990) && has(8883)) add("printer3d", 85, "Bambu Lab", { key: "clue.port", vars: { port: "990 + 8883", what: "Bambu Lab" } });
  if (has(8123)) add("hub", 80, "Home Assistant", { key: "clue.port", vars: { port: 8123, what: "Home Assistant" } });
  if (has(32400)) add("server", 60, "Plex", { key: "clue.port", vars: { port: 32400, what: "Plex" } });
  if (has(62078)) add("phone", 65, "iPhone / iPad", { key: "clue.port", vars: { port: 62078, what: "Apple (iPhone / iPad)" } });
  if (has(7000) && !has(62078)) add("media", 45, "AirPlay", { key: "clue.port", vars: { port: 7000, what: "AirPlay" } });
  if (has(3389)) add("computer", 65, "Windows", { key: "clue.port", vars: { port: 3389, what: "Bureau à distance Windows / Windows Remote Desktop" } });
  if (has(548)) add("computer", 50, "Mac", { key: "clue.port", vars: { port: 548, what: "AFP (Mac)" } });
  if (has(445) && !has(5000) && !has(5001)) add("computer", 40, null, { key: "clue.port", vars: { port: 445, what: "SMB" } });
  if (has(554)) add("camera", 60, null, { key: "clue.port", vars: { port: 554, what: "RTSP" } });
  if ((has(5000) || has(5001)) && /synology|diskstation/i.test(titles)) add("nas", 92, "Synology", { key: "clue.web", vars: { what: "Synology DSM" } });
  if (has(1883) && !ev.shelly && !ev.tasmota) add("iot", 35, null, { key: "clue.port", vars: { port: 1883, what: "MQTT" } });
  // Pages web / web pages
  if (titles) {
    const r = NAME_RULES.find(([re]) => re.test(titles));
    if (r) add(r[1], 75, r[2] || (Object.values(ev.http || {}).map((h) => h.title).filter(Boolean)[0] || "").slice(0, 40) || null, { key: "clue.web", vars: { what: titles.slice(0, 80) } });
    if (/esphome/i.test(titles)) add("iot", 75, "ESPHome", null);
  }
  // Noms / names
  for (const [label, n] of [["mDNS", ev.mdns], ["NetBIOS", ev.netbios], ["DNS", ev.hostname]]) {
    if (!n) continue;
    const r = NAME_RULES.find(([re]) => re.test(n));
    if (r) add(r[1], 60, r[2], { key: "clue.name", vars: { how: label, name: n } });
  }
  if (ev.isGateway) add("router", 95, null, { key: "clue.gateway" });
  // Fabricant / vendor
  if (ev.vendor) {
    const r = VENDOR_RULES.find(([re]) => re.test(ev.vendor));
    if (r) add(r[1], r[2], r[4] || null, { key: r[3] ? "clue." + r[3] : "clue.vendor", vars: { vendor: ev.vendor } });
  }
  // Empreintes apprises / learned fingerprints
  const sig = signature(ev);
  const lf = learned || {};
  if (lf.sigs && lf.sigs[sig]) add(lf.sigs[sig].type, 93, null, { key: "clue.learned", vars: { n: lf.sigs[sig].n || 1 } });
  const vk = vendorKey(ev.vendor);
  if (vk && lf.vendors && lf.vendors[vk]) {
    const best = Object.entries(lf.vendors[vk]).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 2) add(best[0], 62, null, { key: "clue.learnedVendor", vars: { vendor: ev.vendor, n: best[1] } });
  }

  // Agregation : meilleur score par type, +8 par indice concordant (max 98)
  // Aggregation: best score per type, +8 per agreeing clue (max 98)
  const byType = new Map();
  for (const c of cands) {
    const cur = byType.get(c.type);
    if (!cur) byType.set(c.type, { type: c.type, score: c.score, model: c.model, modelScore: c.model ? c.score : -1, count: 1 });
    else {
      cur.count++;
      cur.score = Math.max(cur.score, c.score);
      if (c.model && c.score > cur.modelScore) { cur.model = c.model; cur.modelScore = c.score; }
    }
  }
  const ranked = [...byType.values()].map((x) => ({ type: x.type, model: x.model, confidence: Math.min(98, x.score + 8 * (x.count - 1)) }))
    .sort((a, b) => b.confidence - a.confidence);
  const best = ranked[0] || null;
  const friendly = (ev.shelly && ev.shelly.name) || (ev.tasmota && (ev.tasmota.friendlyName || ev.tasmota.deviceName)) ||
    (ev.chromecast && ev.chromecast.name) || (ev.roku && ev.roku.name) || (ev.ssdp && ev.ssdp.friendlyName) || null;
  const suggestedName = String(friendly || (best && best.model) || "").replace(/\s+/g, " ").trim().slice(0, 40) || null;
  return {
    type: best ? best.type : null,
    model: best ? best.model : null,
    confidence: best ? best.confidence : 0,
    alternatives: ranked.slice(1, 4),
    suggestedName,
    evidence,
    sig
  };
}

/* ---------- Empreintes apprises / learned fingerprints ---------- */

function loadLearned() {
  const raw = store.read(FP_KEY, null) || {};
  return { sigs: raw.sigs && typeof raw.sigs === "object" ? raw.sigs : {}, vendors: raw.vendors && typeof raw.vendors === "object" ? raw.vendors : {} };
}
/* Retient le type choisi pour cette empreinte. Remembers the type chosen for this fingerprint. */
function learn(learned, sig, vendor, type, now) {
  const next = { sigs: Object.assign({}, learned.sigs), vendors: Object.assign({}, learned.vendors) };
  if (!type || typeof sig !== "string" || sig.length > 200) return next;
  const prev = next.sigs[sig];
  next.sigs[sig] = { type, n: prev && prev.type === type ? (prev.n || 1) + 1 : 1, at: now || new Date().toISOString() };
  const vk = vendorKey(vendor);
  if (vk) {
    const v = Object.assign({}, next.vendors[vk] || {});
    v[type] = (v[type] || 0) + 1;
    next.vendors[vk] = v;
  }
  const keys = Object.keys(next.sigs);
  if (keys.length > 2000) {
    keys.sort((a, b) => String(next.sigs[a].at).localeCompare(String(next.sigs[b].at))).slice(0, keys.length - 2000).forEach((k) => delete next.sigs[k]);
  }
  return next;
}
function saveLearned(l) { store.write(FP_KEY, l); }

async function identify(host) {
  const ev = await gather(host);
  const out = infer(ev, loadLearned());
  out.at = new Date().toISOString();
  out.clues = { ports: ev.ports, mdns: ev.mdns, netbios: ev.netbios, ssdp: ev.ssdp ? ev.ssdp.friendlyName || ev.ssdp.modelName || null : null };
  return out;
}

module.exports = {
  IDENTIFY_PORTS, NAME_RULES, VENDOR_RULES,
  infer, signature, namePrefix, vendorKey, shellyType, parseSsdpResponse, xmlTag,
  loadLearned, learn, saveLearned, identify, gather
};
