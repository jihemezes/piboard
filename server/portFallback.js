/* ============================================================
   PiBoard - server/portFallback.js (1.185.0)

   Port interne avec repli. Le port prefere (8090 par defaut) reste
   toujours tente en premier. S'il est refuse, on essaie les 9 suivants,
   puis un port libre attribue par le systeme.

   Pourquoi : sous Windows, le service NAT de Hyper-V / WSL / Docker
   (« winnat ») reserve au demarrage des plages de ports TCP qui changent
   d'un redemarrage a l'autre. Un port reserve renvoie EACCES (« permission
   denied ») meme sur 127.0.0.1 alors que personne ne l'utilise : PiBoard
   refusait alors de demarrer. EADDRINUSE (port occupe) et EPERM sont
   traites de la meme facon, sur les trois systemes.

   Internal port with fallback. The preferred port (8090 by default) is
   always tried first; if refused, the next 9, then a system-assigned free
   port. Windows' winnat service reserves TCP port ranges at boot that move
   between reboots: a reserved port gives EACCES even on 127.0.0.1.
   Module pur : la fonction d'ecoute est injectee (testable sans reseau).
   Pure module: the listen function is injected.
   ============================================================ */
"use strict";

const DEFAULT_PORT = 8090;
const SPAN = 10;
const RETRY_CODES = new Set(["EACCES", "EADDRINUSE", "EPERM", "EADDRNOTAVAIL"]);

function validPort(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null;
}

/* Port prefere : variable PIBOARD_PORT (service systemd, --port), sinon
   reglage « Port interne prefere », sinon 8090.
   Preferred port: PIBOARD_PORT env, else the setting, else 8090. */
function preferredPort(env, settings) {
  const fromEnv = validPort(env && env.PIBOARD_PORT);
  if (fromEnv) return { port: fromEnv, source: "env" };
  const fromSet = validPort(settings && settings.serverPort);
  if (fromSet) return { port: fromSet, source: "settings" };
  return { port: DEFAULT_PORT, source: "default" };
}

function candidates(preferred, span) {
  const list = [];
  const n = span || SPAN;
  for (let i = 0; i < n; i++) {
    const p = preferred + i;
    if (p <= 65535) list.push(p);
  }
  list.push(0); // le systeme choisit / system picks
  return list;
}

/* listenFn(port) -> Promise<{ port, ... }>, rejette avec err.code.
   Renvoie le resultat de listenFn complete de { preferred, fallback,
   attempts: [{ port, code }] }. Une erreur non prevue (ex. ENOTFOUND sur
   l'hote) est relancee aussitot, sans repli.
   An unexpected error is rethrown at once, without fallback. */
async function listenWithFallback(listenFn, preferred, opts) {
  const o = opts || {};
  const attempts = [];
  const list = candidates(preferred, o.span);
  let lastErr = null;
  for (const port of list) {
    try {
      const r = await listenFn(port);
      return Object.assign({}, r, { preferred, fallback: attempts.length > 0, attempts });
    } catch (e) {
      const code = (e && e.code) || "ERROR";
      if (!RETRY_CODES.has(code)) throw e;
      attempts.push({ port, code });
      lastErr = e;
      if (typeof o.log === "function") o.log(port, code);
    }
  }
  const err = new Error((lastErr && lastErr.message) || "no port available");
  err.code = (lastErr && lastErr.code) || "ENOPORT";
  err.attempts = attempts;
  throw err;
}

/* Message clair pour l'utilisateur quand rien n'a marche (ne devrait
   pas arriver puisque le port 0 est tente en dernier).
   Plain message when everything failed. */
function failureMessage(err, platformId) {
  const lines = [String((err && err.message) || err)];
  if (platformId === "win32" && err && (err.code === "EACCES" || err.code === "EPERM")) {
    lines.push(
      "",
      "Windows a reserve ce port (service winnat de Hyper-V / WSL / Docker). Dans PowerShell administrateur :",
      "  net stop winnat",
      "  net start winnat",
      "",
      "Windows reserved this port (winnat service of Hyper-V / WSL / Docker). In an administrator PowerShell:",
      "  net stop winnat",
      "  net start winnat"
    );
  }
  return lines.join("\n");
}

module.exports = { DEFAULT_PORT, SPAN, RETRY_CODES, validPort, preferredPort, candidates, listenWithFallback, failureMessage };
