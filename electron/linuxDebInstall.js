/* ============================================================
   PiBoard - electron/linuxDebInstall.js (1.189.1)

   MISE A JOUR DU PAQUET .deb SOUS LINUX : NE PLUS FIGER PiBoard.

   Constat (Jean-Michel, PC Linux) : a l'installation d'une mise a jour,
   la fenetre de mot de passe s'ouvrait, et pendant la saisie le bureau
   annoncait que PiBoard ne repondait plus et proposait de le « forcer a
   quitter ». Force, PiBoard se fermait... et ne redemarrait pas.

   Cause : pour un paquet .deb, electron-updater installe avec
   `pkexec dpkg -i` lance par spawnSync, c'est-a-dire en BLOQUANT le
   processus principal de PiBoard jusqu'a la fin de la commande -- donc
   pendant toute la saisie du mot de passe. La fenetre ne repond plus,
   le bureau propose de la tuer ; tuee, elle emporte la commande
   d'installation, et la relance prevue apres l'installation n'arrive
   jamais.

   Remede : PiBoard fait lui-meme l'installation, avec un processus
   ASYNCHRONE (pkexec /bin/sh -c 'dpkg -i "$1" || apt-get install -f -y').
   La fenetre reste reactive pendant le mot de passe et l'installation
   (dpkg remplace les fichiers de /opt/PiBoard sous l'application en
   cours d'execution, ce que Linux permet), puis PiBoard se relance
   lui-meme sur la nouvelle version. L'installation automatique a la
   fermeture d'electron-updater est coupee pour le .deb : elle figerait
   la fermeture de la meme facon. L'AppImage (remplacee sans mot de
   passe) n'est pas concernee.

   .deb UPDATE ON LINUX: NO LONGER FREEZING PiBoard. electron-updater
   installs a .deb with `pkexec dpkg -i` through spawnSync, BLOCKING the
   main process during the whole password prompt: the desktop offers to
   force quit, which kills the install and the planned relaunch. PiBoard
   now installs itself with an ASYNCHRONOUS pkexec, stays responsive,
   then relaunches on the new version.
   ============================================================ */
"use strict";

const { spawn: spawnDefault } = require("child_process");

// .deb (et non AppImage) : l'AppImage definit APPIMAGE.
function isDeb(platformId, env) {
  return platformId === "linux" && !((env || process.env).APPIMAGE);
}

/* La commande : le fichier est passe en argument ($1), jamais colle dans
   le texte du script -- aucun nom de fichier ne peut injecter de commande.
   The file is passed as an argument, never pasted into the script text. */
function command(file) {
  return {
    cmd: "pkexec",
    args: ["--disable-internal-agent", "/bin/sh", "-c", 'dpkg -i "$1" || apt-get install -f -y', "piboard-update", String(file)]
  };
}

/* Resout { ok } ou { ok: false, cancelled, error }. pkexec renvoie 126
   quand on ferme la fenetre de mot de passe, 127 si l'autorisation est
   refusee.
   pkexec exits 126 when the password window is dismissed, 127 when
   authorization is refused. */
function install(file, opts) {
  const o = opts || {};
  const spawn = o.spawn || spawnDefault;
  const { cmd, args } = command(file);
  return new Promise((resolve) => {
    let out = "";
    let child;
    try {
      child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e.message || e) });
      return;
    }
    const keep = (d) => { out = (out + String(d)).slice(-4000); };
    if (child.stdout) child.stdout.on("data", keep);
    if (child.stderr) child.stderr.on("data", keep);
    child.on("error", (e) => resolve({ ok: false, error: String(e.message || e) }));
    child.on("close", (code) => {
      if (code === 0) resolve({ ok: true, output: out });
      else resolve({ ok: false, cancelled: code === 126, denied: code === 127, code, error: out.trim() || "exit " + code });
    });
  });
}

module.exports = { isDeb, command, install };
