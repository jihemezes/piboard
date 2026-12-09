/* ============================================================
   PiBoard - electron/macInstall.js (1.190.0)

   MISE A JOUR SUR MAC : NE PLUS RESTER FIGE PENDANT LE MOT DE PASSE.

   Constat (Jean-Michel, Mac mini) : au moment d'installer une mise a
   jour, macOS demandait le mot de passe administrateur ; pendant qu'il
   le tapait, PiBoard ne se fermait pas, macOS proposait de « Forcer a
   quitter », et apres l'avoir force PiBoard ne redemarrait pas.

   Cause : Squirrel.Mac (le moteur d'installation d'Electron sous macOS)
   remplace l'application en place. Si le paquet /Applications/PiBoard.app
   n'est PAS modifiable par l'utilisateur -- typiquement apres une
   precedente installation faite avec les droits administrateur, qui
   laisse le paquet appartenir a « root » --, Squirrel doit demander une
   autorisation. Cette demande se fait DANS le processus de PiBoard, sur
   son fil principal : l'application est bloquee le temps de la saisie,
   macOS la croit plantee et propose de la forcer. Forcer a quitter tue
   PiBoard avant que l'installateur (ShipIt) soit lance : pas
   d'installation, pas de relance.

   Remede :
     1. Avant d'installer, on verifie que le paquet est modifiable. S'il
        ne l'est pas, on explique et on demande le mot de passe UNE fois,
        dans un processus a part (osascript, « with administrator
        privileges ») qui ne bloque pas PiBoard, pour rendre le paquet a
        l'utilisateur (chown). Ensuite, et pour toutes les mises a jour
        suivantes, Squirrel n'a plus besoin d'aucune autorisation.
     2. Un petit script detache attend la fin de PiBoard puis celle de
        ShipIt, et relance PiBoard s'il ne l'a pas ete : la relance ne
        depend plus du bon deroulement de Squirrel.

   MAC UPDATE: NO LONGER FROZEN DURING THE PASSWORD. When the app bundle
   is not writable by the user (root-owned after an earlier privileged
   install), Squirrel.Mac asks for authorization ON PiBoard's main thread:
   the app freezes, macOS offers to force quit, and force quitting kills
   it before ShipIt runs -- no install, no relaunch. Fix: give the bundle
   back to the user once, through a separate osascript process (password
   asked once, PiBoard stays responsive), and a detached script relaunches
   PiBoard after ShipIt finishes.
   ============================================================ */
"use strict";

const path = require("path");
const fsDefault = require("fs");
const { spawn: spawnDefault } = require("child_process");

/* Paquet .app a partir de l'executable :
   /Applications/PiBoard.app/Contents/MacOS/PiBoard -> /Applications/PiBoard.app */
function bundlePath(execPath) {
  const p = path.resolve(String(execPath || ""), "..", "..", "..");
  return /\.app$/i.test(p) ? p : null;
}

/* Modifiable par l'utilisateur ? Le paquet ET son dossier Contents (ou
   Squirrel ecrit), et le dossier parent (ou il renomme l'ancien).
   Writable by the user? The bundle, its Contents folder and the parent. */
function isWritable(bundle, fs) {
  const f = fs || fsDefault;
  if (!bundle) return true; // pas un .app (developpement) : rien a faire
  try {
    for (const p of [bundle, path.join(bundle, "Contents"), path.dirname(bundle)]) f.accessSync(p, f.constants.W_OK);
    return true;
  } catch (e) {
    return false;
  }
}

// Chaine AppleScript entre guillemets / AppleScript quoted string.
function asString(s) {
  return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}
// Argument shell entre apostrophes / shell single-quoted argument.
function shQuote(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

/* Commande osascript qui rend le paquet a l'utilisateur, avec la
   fenetre de mot de passe standard de macOS.
   osascript command giving the bundle back to the user. */
function ownershipScript(bundle, uid, gid, prompt) {
  const sh = `/usr/sbin/chown -R ${Number(uid)}:${Number(gid)} ${shQuote(bundle)}`;
  return `do shell script ${asString(sh)} with prompt ${asString(prompt)} with administrator privileges`;
}

/* Lance osascript dans un processus a part : PiBoard reste reactif.
   Resout { ok: true } ou { ok: false, cancelled, error }.
   Runs osascript in a separate process: PiBoard stays responsive. */
function fixOwnership(bundle, opts) {
  const o = opts || {};
  const spawn = o.spawn || spawnDefault;
  const uid = o.uid != null ? o.uid : process.getuid();
  const gid = o.gid != null ? o.gid : process.getgid();
  const script = ownershipScript(bundle, uid, gid, o.prompt || "PiBoard");
  return new Promise((resolve) => {
    let err = "";
    let child;
    try {
      child = spawn("/usr/bin/osascript", ["-e", script], { stdio: ["ignore", "ignore", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e.message || e) });
      return;
    }
    if (child.stderr) child.stderr.on("data", (d) => { err += String(d); });
    child.on("error", (e) => resolve({ ok: false, error: String(e.message || e) }));
    child.on("close", (code) => {
      // -128 : l'utilisateur a clique « Annuler » / user cancelled.
      if (code === 0) resolve({ ok: true });
      else resolve({ ok: false, cancelled: /-128|cancel/i.test(err), error: err.trim() || "exit " + code });
    });
  });
}

/* Script detache de relance : attend la fin de PiBoard (pid), puis celle
   de ShipIt (installation, 10 min au plus), puis rouvre PiBoard s'il ne
   tourne pas deja (Squirrel l'a peut-etre relance lui-meme).
   Detached relaunch script: waits for PiBoard, then ShipIt, then reopens
   PiBoard unless it already runs. */
function relaunchScript(pid, bundle) {
  return [
    `pid=${Number(pid)}`,
    `app=${shQuote(bundle)}`,
    "i=0; while kill -0 \"$pid\" 2>/dev/null && [ $i -lt 600 ]; do sleep 1; i=$((i+1)); done",
    "sleep 2",
    "i=0; while /usr/bin/pgrep -x ShipIt >/dev/null 2>&1 && [ $i -lt 600 ]; do sleep 1; i=$((i+1)); done",
    "sleep 3",
    "/usr/bin/pgrep -f \"$app/Contents/MacOS/\" >/dev/null 2>&1 || /usr/bin/open \"$app\""
  ].join("\n");
}

function scheduleRelaunch(bundle, opts) {
  const o = opts || {};
  const spawn = o.spawn || spawnDefault;
  if (!bundle) return false;
  try {
    const child = spawn("/bin/sh", ["-c", relaunchScript(o.pid != null ? o.pid : process.pid, bundle)], { detached: true, stdio: "ignore" });
    if (child && typeof child.unref === "function") child.unref();
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = { bundlePath, isWritable, ownershipScript, fixOwnership, relaunchScript, scheduleRelaunch, shQuote };
