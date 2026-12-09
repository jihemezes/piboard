/* Mises a jour de l'application de bureau (1.190.0).
   1. Verification manuelle qui ne repondait jamais : une verification
      precedente bloquee est abandonnee, une verification sans reponse le
      dit au bout de 45 s, et la suivante repart de zero.
   2. macOS : paquet non modifiable -> autorisation demandee dans un
      processus a part (osascript), puis relance garantie par un script
      detache. electron et electron-updater sont simules. */
"use strict";
const assert = require("assert");
const Module = require("module");
const EventEmitter = require("events");
const { execFileSync } = require("child_process");

/* ---------- Faux electron / electron-updater ---------- */
const dialogs = [];
const appEvents = new EventEmitter();
const appCalls = [];
const fakeApp = Object.assign(appEvents, { isPackaged: true, getVersion: () => "1.189.0", whenReady: () => Promise.resolve(),
  relaunch: () => appCalls.push("relaunch"), quit: () => appCalls.push("quit") });
const fakeDialog = {
  answer: 0,
  showMessageBox(a, b) { const o = b || a; dialogs.push(o); return Promise.resolve({ response: this.answer }); }
};
const updater = new EventEmitter();
updater.checkForUpdatesPromise = null;
updater.calls = 0;
updater.mode = "hang";
updater.checkForUpdates = function () {
  if (this.checkForUpdatesPromise) return this.checkForUpdatesPromise; // comme electron-updater
  this.calls++;
  const p = this.mode === "hang" ? new Promise(() => {}) : Promise.resolve().then(() => { this.checkForUpdatesPromise = null; this.emit("update-not-available", { version: "1.189.0" }); });
  this.checkForUpdatesPromise = p;
  return p;
};
updater.setFeedURL = () => {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === "electron") return { app: fakeApp, dialog: fakeDialog };
  if (req === "electron-updater") return { autoUpdater: updater };
  return origLoad.call(this, req, ...rest);
};

// Temps et minuteries pilotes / driven time and timers.
let now = 1_000_000;
const realNow = Date.now;
Date.now = () => now;
const timers = [];
const realSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms) => { const t = { fn, at: now + (ms || 0), done: false }; timers.push(t); return t; };
global.clearTimeout = (t) => { if (t) t.done = true; };
function advance(ms) {
  now += ms;
  for (const t of timers.slice()) if (!t.done && t.at <= now) { t.done = true; t.fn(); }
}
const flush = () => new Promise((r) => realSetTimeout(r, 0));

(async () => {
  console.log("== Verification qui ne repond jamais ==");
  const U = require("../electron/updater");
  U.initAutoUpdate(() => null);
  advance(8000); // verification du demarrage... qui reste suspendue
  assert.strictEqual(updater.calls, 1, "verification de demarrage lancee");
  assert.ok(updater.checkForUpdatesPromise, "et suspendue");

  // Avant 1.190.0 : la verification manuelle recevait la meme promesse, en silence.
  advance(60000);
  updater.mode = "ok";
  U.checkForUpdatesManually(null);
  await flush();
  assert.strictEqual(updater.calls, 2, "la verification bloquee (> 30 s) est abandonnee, une vraie verification part");
  assert.ok(/a jour|up to date/i.test(dialogs.pop().message), "et l'utilisateur a une reponse");
  advance(60000);
  assert.strictEqual(dialogs.length, 0, "chien de garde desarme apres la reponse");

  // Verification manuelle qui ne repond pas : message au bout de 45 s.
  updater.mode = "hang";
  U.checkForUpdatesManually(null);
  advance(44000);
  assert.strictEqual(dialogs.length, 0);
  advance(2000);
  const d = dialogs.pop();
  assert.ok(d && /Pas de reponse/.test(d.message), "pas de reponse : on le dit");
  assert.strictEqual(updater.checkForUpdatesPromise, null, "la suivante repartira de zero");
  updater.mode = "ok";
  const before = updater.calls;
  U.checkForUpdatesManually(null);
  await flush();
  assert.strictEqual(updater.calls, before + 1, "nouvelle verification sans relancer PiBoard");
  assert.ok(/a jour/.test(dialogs.pop().message));
  console.log("  OK");

  console.log("== Repli : delai ==");
  const F = require("../electron/updateFallback");
  let gotSignal = null;
  await F.findFallback({ currentVersion: "1.0.0", yml: "latest-mac.yml", fetch: (u, o) => { gotSignal = o.signal; return Promise.resolve({ ok: true, json: async () => [] }); } });
  assert.ok(gotSignal && typeof gotSignal.aborted === "boolean", "la requete a l'API GitHub a un delai");
  console.log("  OK");

  console.log("== macOS : paquet non modifiable ==");
  const M = require("../electron/macInstall");
  assert.strictEqual(M.bundlePath("/Applications/PiBoard.app/Contents/MacOS/PiBoard"), "/Applications/PiBoard.app");
  assert.strictEqual(M.bundlePath("/usr/bin/node"), null, "hors paquet .app : rien a faire");
  const fsW = (denied) => ({ constants: { W_OK: 2 }, accessSync: (p) => { if (denied.includes(p)) throw new Error("EACCES"); } });
  assert.strictEqual(M.isWritable("/Applications/PiBoard.app", fsW([])), true);
  assert.strictEqual(M.isWritable("/Applications/PiBoard.app", fsW(["/Applications/PiBoard.app/Contents"])), false, "Contents appartenant a root");
  assert.strictEqual(M.isWritable("/Applications/PiBoard.app", fsW(["/Applications"])), false, "dossier parent non modifiable");

  const script = M.ownershipScript("/Applications/Pi \"B\" 'x'.app", 501, 20, "Mot de passe \"svp\"");
  assert.ok(script.startsWith('do shell script "/usr/sbin/chown -R 501:20 '), script);
  assert.ok(/with administrator privileges$/.test(script));
  assert.ok(script.includes('with prompt "Mot de passe \\"svp\\""'), "invite echappee");
  // Le chemin est bien protege pour le shell / path safely quoted for the shell.
  const shPart = script.slice('do shell script "'.length, script.indexOf('" with prompt')).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  const echoed = execFileSync("/bin/sh", ["-c", shPart.replace("/usr/sbin/chown -R 501:20 ", "printf %s ")]).toString();
  assert.strictEqual(echoed, "/Applications/Pi \"B\" 'x'.app", "aucune injection possible par le nom du dossier");

  function fakeSpawn(code, stderr) {
    const calls = [];
    const fn = (cmd, args) => {
      calls.push({ cmd, args });
      const c = new EventEmitter();
      c.stderr = new EventEmitter();
      realSetTimeout(() => { if (stderr) c.stderr.emit("data", stderr); c.emit("close", code); }, 1);
      c.unref = () => { c.unrefed = true; };
      return c;
    };
    fn.calls = calls;
    return fn;
  }
  let sp = fakeSpawn(0);
  let r = await M.fixOwnership("/Applications/PiBoard.app", { spawn: sp, uid: 501, gid: 20, prompt: "P" });
  assert.deepStrictEqual(r, { ok: true });
  assert.strictEqual(sp.calls[0].cmd, "/usr/bin/osascript", "mot de passe demande par un processus a part, pas par PiBoard");
  sp = fakeSpawn(1, "execution error: User canceled. (-128)");
  r = await M.fixOwnership("/Applications/PiBoard.app", { spawn: sp, uid: 501, gid: 20 });
  assert.ok(!r.ok && r.cancelled, "Annuler reconnu");

  const rs = M.relaunchScript(4242, "/Applications/PiBoard.app");
  execFileSync("/bin/sh", ["-n", "-c", rs]); // syntaxe valide / valid syntax
  assert.ok(/kill -0 "\$pid"/.test(rs) && /pgrep -x ShipIt/.test(rs) && /open "\$app"/.test(rs), "attend PiBoard, puis ShipIt, puis rouvre");
  sp = fakeSpawn(0);
  assert.strictEqual(M.scheduleRelaunch("/Applications/PiBoard.app", { spawn: sp, pid: 77 }), true);
  assert.strictEqual(sp.calls[0].cmd, "/bin/sh");
  assert.ok(sp.calls[0].args[1].includes("pid=77"));
  console.log("  OK");

  console.log("== Linux .deb : installation sans figer PiBoard ==");
  const D = require("../electron/linuxDebInstall");
  assert.strictEqual(D.isDeb("linux", {}), true);
  assert.strictEqual(D.isDeb("linux", { APPIMAGE: "/home/jm/PiBoard.AppImage" }), false, "AppImage non concernee");
  assert.strictEqual(D.isDeb("darwin", {}), false);
  const c = D.command("/tmp/x; rm -rf ~/piboard.deb");
  assert.strictEqual(c.cmd, "pkexec");
  assert.deepStrictEqual(c.args.slice(0, 3), ["--disable-internal-agent", "/bin/sh", "-c"]);
  assert.strictEqual(c.args[c.args.length - 1], "/tmp/x; rm -rf ~/piboard.deb", "fichier passe en argument, jamais dans le script");
  // Le script recoit bien le fichier en $1 / the script gets the file as $1.
  const echoed2 = execFileSync("/bin/sh", ["-c", c.args[3].replace('dpkg -i "$1" || apt-get install -f -y', 'printf %s "$1"'), c.args[4], c.args[5]]).toString();
  assert.strictEqual(echoed2, "/tmp/x; rm -rf ~/piboard.deb");
  sp = fakeSpawn(0);
  r = await D.install("/tmp/p.deb", { spawn: sp });
  assert.ok(r.ok && sp.calls[0].cmd === "pkexec", "pkexec lance de facon ASYNCHRONE (spawn, pas spawnSync)");
  r = await D.install("/tmp/p.deb", { spawn: fakeSpawn(126) });
  assert.ok(!r.ok && r.cancelled, "fenetre de mot de passe fermee");
  r = await D.install("/tmp/p.deb", { spawn: fakeSpawn(1, "dpkg: error") });
  assert.ok(!r.ok && /dpkg: error/.test(r.error));

  // Branchement dans updater.js (plateforme du test : Linux, pas AppImage).
  assert.strictEqual(U._internals.IS_DEB, true);
  assert.strictEqual(updater.autoInstallOnAppQuit, false, "pas d'installation figeante a la fermeture");
  let installed = null;
  D.install = async (file) => { installed = file; return { ok: true }; };
  let quitAndInstallCalled = false;
  updater.quitAndInstall = () => { quitAndInstallCalled = true; };
  fakeDialog.answer = 0;
  dialogs.length = 0;
  updater.emit("update-downloaded", { version: "1.189.1", downloadedFile: "/home/jm/.cache/piboard-updater/pending/PiBoard.deb" });
  await flush(); await flush(); await flush();
  assert.ok(/pret a etre installe/.test(dialogs[0].message) && /mot de passe/.test(dialogs[0].detail), "l'utilisateur est prevenu du mot de passe");
  assert.strictEqual(installed, "/home/jm/.cache/piboard-updater/pending/PiBoard.deb", "PiBoard installe lui-meme le paquet");
  assert.strictEqual(quitAndInstallCalled, false, "jamais le quitAndInstall bloquant d'electron-updater");
  assert.deepStrictEqual(appCalls, ["relaunch", "quit"], "puis se relance sur la nouvelle version");
  // Annulation du mot de passe : rien ne se ferme, aucun message.
  appCalls.length = 0; dialogs.length = 0;
  D.install = async () => ({ ok: false, cancelled: true, code: 126 });
  updater.emit("update-downloaded", { version: "1.189.1", downloadedFile: "/tmp/p.deb" });
  await flush(); await flush(); await flush();
  assert.strictEqual(appCalls.length, 0); assert.strictEqual(dialogs.length, 1, "seulement la question initiale");
  // Echec : message avec la commande a taper.
  dialogs.length = 0;
  D.install = async () => ({ ok: false, code: 1, error: "dpkg: dependency problems" });
  updater.emit("update-downloaded", { version: "1.189.1", downloadedFile: "/tmp/p.deb" });
  await flush(); await flush(); await flush();
  assert.ok(/Installation impossible/.test(dialogs[1].message) && /sudo dpkg -i '\/tmp\/p.deb'/.test(dialogs[1].detail));
  console.log("  OK");

  Date.now = realNow;
  console.log("desktopUpdater.test.js : OK");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
