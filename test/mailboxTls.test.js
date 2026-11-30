/* Tuile Courriel (1.184.0) : chiffrement, certificat de confiance,
   erreurs precises. Faux serveur IMAP local avec STARTTLS et certificat
   auto-signe, comme un NAS Synology. */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const net = require("net");
const tls = require("tls");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "piboard-mail-"));
process.env.PIBOARD_DATA = tmp;
const tileSecrets = require("../server/tileSecrets");
const mailbox = require("../server/mailbox");

let failed = 0;
const check = (label, cond, detail) => { if (cond) console.log("  OK   " + label); else { failed++; console.log("  FAIL " + label + (detail ? " -- " + detail : "")); } };
const fx = (n) => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8").replace(/^[^-]*(?=-----BEGIN)/, "");
let certName = "a";

/* Faux serveur IMAP minimal / minimal fake IMAP server */
function fakeImap() {
  return net.createServer((raw) => {
    let sock = raw;
    let buf = "";
    let tlsOn = false;
    const send = (l) => sock.write(l + "\r\n");
    const onLine = (line) => {
      const m = /^(\S+)\s+(\S+)(.*)$/.exec(line);
      if (!m) return;
      const [, tag, cmdRaw, rest] = m;
      const cmd = cmdRaw.toUpperCase();
      if (cmd === "CAPABILITY") { send("* CAPABILITY IMAP4rev1" + (tlsOn ? "" : " STARTTLS")); send(tag + " OK done"); }
      else if (cmd === "STARTTLS") {
        send(tag + " OK begin TLS");
        raw.removeAllListeners("data");
        const t = new tls.TLSSocket(raw, { isServer: true, key: fx("imap-" + certName + ".key"), cert: fx("imap-" + certName + ".crt") });
        sock = t; tlsOn = true; buf = "";
        t.on("data", onData);
        t.on("error", () => {});
      } else if (cmd === "LOGIN") {
        if (/"?jmezes"?\s+"?bonmotdepasse"?/.test(rest)) send(tag + " OK logged in");
        else send(tag + " NO [AUTHENTICATIONFAILED] Authentication failed.");
      } else if (cmd === "SELECT" || cmd === "EXAMINE") {
        if (/INBOX/i.test(rest)) { send("* FLAGS (\\Seen)"); send("* 2 EXISTS"); send("* OK [UIDVALIDITY 1] ok"); send("* OK [UIDNEXT 3] ok"); send(tag + " OK [READ-ONLY] done"); }
        else send(tag + " NO [NONEXISTENT] Mailbox doesn't exist");
      } else if (cmd === "FETCH" || cmd === "UID") {
        send(tag + " OK done");
      } else if (cmd === "STATUS") {
        send("* STATUS INBOX (UNSEEN 1)"); send(tag + " OK done");
      } else if (cmd === "LOGOUT") { send("* BYE"); send(tag + " OK bye"); sock.end(); }
      else send(tag + " OK done");
    };
    const onData = (d) => {
      buf += d.toString("utf8");
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); onLine(line); }
    };
    raw.on("data", onData);
    raw.on("error", () => {});
    send("* OK [CAPABILITY IMAP4rev1 STARTTLS] Dovecot ready.");
  });
}

(async () => {
  const srv = fakeImap();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  const base = { host: "127.0.0.1", port, user: "jmezes", folder: "INBOX" };
  tileSecrets.set("t1", "imapPassword", "bonmotdepasse");

  console.log("== Synology : certificat auto-signe ==");
  let r = await mailbox.testConnection("t1", Object.assign({}, base, { security: "starttls", certCheck: "strict" }));
  check("verification stricte : certificat refuse, cause precise", !r.ok && r.code === "cert" && r.steps.some((s) => s.k === "cert" && !s.ok), JSON.stringify(r));
  let err = null;
  try { await mailbox.listHeaders("t1", Object.assign({}, base, { security: "starttls", certCheck: "strict" })); } catch (e) { err = e; }
  check("la tuile recoit le code « cert »", err && (err.pbCode || mailbox.errorCode(err)) === "cert", err && (err.code + " " + err.message));

  r = await mailbox.testConnection("t1", Object.assign({}, base, { security: "starttls", certCheck: "pin" }));
  check("faire confiance : test reussi, 2 messages", r.ok && r.steps.some((s) => s.k === "folder" && s.v.total === 2), JSON.stringify(r));
  const pin = mailbox._pins.getPin("t1");
  check("certificat memorise par son empreinte", pin && /^[0-9A-F:]{95}$/.test(pin.fp) && /synologya/.test(pin.subject), JSON.stringify(pin));
  const list = await mailbox.listHeaders("t1", Object.assign({}, base, { security: "starttls", certCheck: "pin" })).catch((e) => e);
  check("lecture de la boite avec le certificat de confiance", list && !(list instanceof Error) && list.total === 2, String(list && list.message));

  certName = "b";
  err = null;
  try { await mailbox.listHeaders("t1", Object.assign({}, base, { security: "starttls", certCheck: "pin" })); } catch (e) { err = e; }
  check("certificat change : connexion bloquee (certchanged)", err && err.pbCode === "certchanged", err && err.message);
  r = await mailbox.testConnection("t1", Object.assign({}, base, { security: "starttls", certCheck: "pin" }));
  check("nouveau test : le nouveau certificat est approuve", r.ok && mailbox._pins.getPin("t1").fp !== pin.fp);

  console.log("== erreurs precises ==");
  r = await mailbox.testConnection("t1", Object.assign({}, base, { security: "starttls", certCheck: "pin" }), "mauvais");
  check("mot de passe refuse : code auth", !r.ok && r.code === "auth", JSON.stringify(r));
  r = await mailbox.testConnection("t1", Object.assign({}, base, { folder: "Inexistant", security: "starttls", certCheck: "pin" }));
  check("dossier introuvable : code folder", !r.ok && r.code === "folder", JSON.stringify(r));
  r = await mailbox.testConnection("t1", Object.assign({}, base, { port: 1, security: "starttls" }));
  check("port ferme : code refused", !r.ok && r.code === "refused", JSON.stringify(r));
  r = await mailbox.testConnection("t1", Object.assign({}, base, { security: "none" }));
  check("sans chiffrement sur le reseau local : autorise", r.ok, JSON.stringify(r));
  err = null;
  try { await mailbox.listHeaders("t1", Object.assign({}, base, { host: "imap.example.com", security: "none" })); } catch (e) { err = e; }
  check("sans chiffrement vers Internet : refuse", err && err.pbCode === "insecure", err && err.message);
  check("auto : 993 = SSL/TLS, 143 = STARTTLS si propose", mailbox.securityOf({ port: 993 }) === "tls" && mailbox.securityOf({ port: 143 }) === "starttls-opt");

  srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `\n${failed} ECHEC(S)` : "\nmailboxTls : tous les tests OK");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
