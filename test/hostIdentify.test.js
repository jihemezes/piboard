/* Bouton « Identifier » (1.183.0) : regles pures, SSDP, empreintes apprises. */
"use strict";
const assert = require("assert");
const h = require("../server/hostIdentify");
let n = 0;
const ok = (name, cond) => { assert.ok(cond, name); n++; console.log("  OK   " + name); };
const inf = (ev, l) => h.infer(Object.assign({ ports: [], http: {} }, ev), l || {});

let r = inf({ vendor: "Espressif Inc.", ports: [80], shelly: { model: "SNPL-00112EU", gen: 2, app: "PlugS", name: "Prise salon" } });
ok("Shelly Plug : prise, modele et nom", r.type === "plug" && /Shelly PlugS/.test(r.model) && r.suggestedName === "Prise salon" && r.confidence >= 95);
r = inf({ vendor: "Espressif Inc.", ports: [80], shelly: { type: "SHBDUO-1" } });
ok("Shelly Duo : eclairage", r.type === "light");
r = inf({ vendor: "Tuya Smart Inc.", ports: [6668] });
ok("Tuya : port 6668 + fabricant concordants", r.type === "iot" && r.confidence > 70 && r.evidence.some((e) => e.key === "clue.vendor.tuya"));
r = inf({ vendor: "OVERKIZ" });
ok("Overkiz : box domotique Somfy / Cozytouch", r.type === "hub" && /TaHoma/.test(r.model));
r = inf({ vendor: "Espressif Inc.", hostname: "roborock-vacuum-a15" });
ok("nom d'hote : robot aspirateur", r.type === "vacuum");
r = inf({ vendor: "moobox CO., Ltd." });
ok("Moobox seul : aucune proposition", r.type === null && r.confidence === 0);
r = inf({ vendor: "HP Inc.", ports: [80, 631, 9100], http: { 80: { title: "HP LaserJet M15w" } } });
ok("imprimante : ports + titre web", r.type === "printer" && r.model === "HP LaserJet M15w");
r = inf({ ports: [8008, 8009], chromecast: { name: "Salon TV", model: "Chromecast" } });
ok("Chromecast nomme TV", r.type === "tv" && r.suggestedName === "Salon TV");
r = inf({ ports: [1400], ssdp: { manufacturer: "Sonos, Inc.", modelName: "Sonos One", friendlyName: "Cuisine", deviceType: "urn:schemas-upnp-org:device:ZonePlayer:1" } });
ok("Sonos via UPnP", r.type === "speaker" && r.suggestedName === "Cuisine");
r = inf({ isGateway: true, vendor: "Sagemcom" });
ok("passerelle = box", r.type === "router" && r.confidence >= 95);
r = inf({ ports: [990, 8883], vendor: "Bambu Lab" });
ok("Bambu Lab : imprimante 3D", r.type === "printer3d");

console.log("== SSDP ==");
const sd = h.parseSsdpResponse("HTTP/1.1 200 OK\r\nSERVER: Linux UPnP/1.0 Sonos/70.3\r\nLOCATION: http://192.168.1.40:1400/xml/device_description.xml\r\nST: upnp:rootdevice\r\n\r\n");
ok("reponse SSDP lue", /Sonos/.test(sd.server) && /1400/.test(sd.location));
ok("balise XML lue", h.xmlTag("<root><friendlyName>Salon</friendlyName></root>", "friendlyName") === "Salon");

console.log("== empreintes apprises ==");
const ev = { vendor: "Espressif Inc.", ports: [80, 6053], hostname: "esp-clim-12ab34" };
const sig = h.signature(ev);
ok("signature stable sans numero de serie", sig === h.signature({ vendor: "Espressif Inc.", ports: [6053, 80], hostname: "esp-clim-99ff00" }));
let L = h.learn({ sigs: {}, vendors: {} }, sig, "Espressif Inc.", "aircon", "2026-11-29T10:00:00.000Z");
r = inf(ev, L);
ok("empreinte apprise proposee en premier", r.type === "aircon" && r.evidence.some((e) => e.key === "clue.learned"));
L = h.learn(L, "autre|80|", "Espressif Inc.", "aircon");
r = inf({ vendor: "Espressif Inc.", ports: [443] }, L);
ok("fabricant appris apres 2 choix", r.type === "aircon" && r.evidence.some((e) => e.key === "clue.learnedVendor"));
ok("prefixe de nom", h.namePrefix("shelly1pm-A8032AB12345.local") === "shelly" || h.namePrefix("shellyplus1pm-a8032ab12345.local") === "shellyplus");
console.log(`\nhostIdentify : ${n} verifications OK`);
