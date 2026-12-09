/* Partie 1/3 : police blocs / block font */
/* PiBoard - police « blocs » 5 lignes pour les titres ASCII art de la
   tuile Ecran de hacker (1.189.0). Chaque glyphe : 5 chaines de meme
   largeur, « # » = plein. Dessin original.
   5-row block font for the Hacker screen tile's ASCII-art titles. */
(function () {
  "use strict";
  const G = {
    A: [" ### ", "#   #", "#####", "#   #", "#   #"],
    B: ["#### ", "#   #", "#### ", "#   #", "#### "],
    C: [" ####", "#    ", "#    ", "#    ", " ####"],
    D: ["#### ", "#   #", "#   #", "#   #", "#### "],
    E: ["#####", "#    ", "#### ", "#    ", "#####"],
    F: ["#####", "#    ", "#### ", "#    ", "#    "],
    G: [" ####", "#    ", "#  ##", "#   #", " ### "],
    H: ["#   #", "#   #", "#####", "#   #", "#   #"],
    I: ["###", " # ", " # ", " # ", "###"],
    J: ["  ###", "   # ", "   # ", "#  # ", " ##  "],
    K: ["#   #", "#  # ", "###  ", "#  # ", "#   #"],
    L: ["#    ", "#    ", "#    ", "#    ", "#####"],
    M: ["#   #", "## ##", "# # #", "#   #", "#   #"],
    N: ["#   #", "##  #", "# # #", "#  ##", "#   #"],
    O: [" ### ", "#   #", "#   #", "#   #", " ### "],
    P: ["#### ", "#   #", "#### ", "#    ", "#    "],
    Q: [" ### ", "#   #", "# # #", "#  # ", " ## #"],
    R: ["#### ", "#   #", "#### ", "#  # ", "#   #"],
    S: [" ####", "#    ", " ### ", "    #", "#### "],
    T: ["#####", "  #  ", "  #  ", "  #  ", "  #  "],
    U: ["#   #", "#   #", "#   #", "#   #", " ### "],
    V: ["#   #", "#   #", "#   #", " # # ", "  #  "],
    W: ["#   #", "#   #", "# # #", "## ##", "#   #"],
    X: ["#   #", " # # ", "  #  ", " # # ", "#   #"],
    Y: ["#   #", " # # ", "  #  ", "  #  ", "  #  "],
    Z: ["#####", "   # ", "  #  ", " #   ", "#####"],
    0: [" ### ", "#  ##", "# # #", "##  #", " ### "],
    1: [" # ", "## ", " # ", " # ", "###"],
    2: ["#### ", "    #", " ### ", "#    ", "#####"],
    3: ["#### ", "    #", " ### ", "    #", "#### "],
    4: ["#   #", "#   #", "#####", "    #", "    #"],
    5: ["#####", "#    ", "#### ", "    #", "#### "],
    6: [" ### ", "#    ", "#### ", "#   #", " ### "],
    7: ["#####", "    #", "   # ", "  #  ", "  #  "],
    8: [" ### ", "#   #", " ### ", "#   #", " ### "],
    9: [" ### ", "#   #", " ####", "    #", " ### "],
    " ": ["   ", "   ", "   ", "   ", "   "],
    "-": ["     ", "     ", " ### ", "     ", "     "],
    "!": ["#", "#", "#", " ", "#"],
    ".": [" ", " ", " ", " ", "#"],
    ":": [" ", "#", " ", "#", " "],
    "/": ["    #", "   # ", "  #  ", " #   ", "#    "],
    "_": ["     ", "     ", "     ", "     ", "#####"]
  };
  /* Texte -> 5 lignes. `full` : caractere plein (« █ » par defaut).
     Text -> 5 lines. */
  function render(text, full) {
    const ch = full || "█";
    const rows = ["", "", "", "", ""];
    for (const c of String(text).toUpperCase()) {
      const g = G[c] || G[" "];
      for (let i = 0; i < 5; i++) rows[i] += g[i].replace(/#/g, ch) + " ";
    }
    return rows.map((r) => r.replace(/\s+$/, ""));
  }
  window.PiBoardBlockFont = { render, glyphs: G };
})();

/* Partie 2/3 : textes inventes / made-up texts */
/* PiBoard - textes de la tuile Ecran de hacker (1.189.0).

   TOUT EST INVENTE. Aucune ligne ne lit ni n'affiche une donnee reelle
   de la machine (nom, adresse IP, utilisateurs, fichiers, processus) :
   les adresses viennent des plages reservees a la documentation
   (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, RFC 5737) ou de
   plages privees tirees au hasard, les domaines sont en .example /
   .corp.example, les noms d'hotes et de comptes sont fictifs.
   Les commandes PowerShell / AD / Azure / Python / bash sont plausibles
   mais ne sont jamais executees : ce ne sont que des chaines affichees.

   EVERYTHING IS MADE UP. No line reads or shows real data from the
   machine. Addresses come from documentation ranges (RFC 5737) or random
   private ranges, domains are .example. Commands are only displayed
   strings, never run. */
(function () {
  "use strict";

  const rnd = (n) => Math.floor(Math.random() * n);
  const pick = (a) => a[rnd(a.length)];
  const hex = (n) => Array.from({ length: n }, () => "0123456789abcdef"[rnd(16)]).join("");
  const HEX = (n) => hex(n).toUpperCase();
  const ip = () => pick([
    () => `192.0.2.${1 + rnd(254)}`, () => `198.51.100.${1 + rnd(254)}`, () => `203.0.113.${1 + rnd(254)}`,
    () => `10.${rnd(255)}.${rnd(255)}.${1 + rnd(254)}`, () => `172.${16 + rnd(16)}.${rnd(255)}.${1 + rnd(254)}`
  ])();
  const port = () => pick([21, 22, 23, 25, 53, 80, 88, 110, 135, 139, 389, 443, 445, 636, 1433, 3268, 3306, 3389, 5432, 5985, 6379, 8080, 8443, 9200]);
  const HOSTS = ["NEXUS-DC01", "ORION-SQL02", "KRONOS-FS01", "HELIX-WEB03", "VECTOR-ADFS", "ZEPHYR-EXCH", "TITAN-APP07", "OMEGA-PKI01", "AURORA-K8S", "PHOBOS-VPN", "DAEDALUS-01", "ICARUS-BKP"];
  const USERS = ["svc_backup", "adm.morpheus", "j.anderson", "t.neo", "svc_sql", "krbtgt", "helpdesk02", "adm.trinity", "svc_azsync", "r.oracle", "guest", "a.smith"];
  const DOMAIN = pick(["nexus.corp.example", "zion.example", "orbital.corp.example", "helix.example"]);
  const DC = DOMAIN.split(".").map((p) => "DC=" + p).join(",");
  const PROCS = ["kworker/3:1", "sshd", "dbus-daemon", "nginx", "postgres", "redis-server", "containerd", "ghostd", "cryptd", "netmon", "sentinel", "tunnel0", "rootkitd", "x0rbot", "payload.bin", "beacon", "keylogd", "spectre", "chimera", "hydra"];
  const WORDS = ["kernel", "payload", "proxy", "socket", "cipher", "vector", "matrix", "quantum", "neural", "daemon", "shell", "buffer", "token", "hash", "node", "uplink", "firewall", "mainframe", "backdoor", "exploit"];
  const SHA = () => hex(64);

  // Commande + sortie / command + output. Chaque fonction rend { cmd, out: [] }.
  const TERMINAL = [
    () => ({ prompt: "PS C:\\> ", cmd: `Get-ADUser -Filter * -Properties LastLogonDate,adminCount -Server ${pick(HOSTS)} | Where adminCount -eq 1`,
      out: Array.from({ length: 4 + rnd(4) }, () => `${pick(USERS).padEnd(14)} ${pick(["True ", "False"])}  ${2026 - rnd(3)}-${String(1 + rnd(12)).padStart(2, "0")}-${String(1 + rnd(28)).padStart(2, "0")}  CN=${pick(USERS)},OU=${pick(["Admins", "Tier0", "Service", "Users"])},${DC}`) }),
    () => ({ prompt: "PS C:\\> ", cmd: `Get-ADDomainController -Filter * | Select Name,IPv4Address,IsGlobalCatalog`,
      out: HOSTS.slice(0, 3 + rnd(3)).map((h) => `${h.padEnd(14)} ${ip().padEnd(16)} ${pick(["True", "False"])}`) }),
    () => ({ prompt: "PS C:\\> ", cmd: `Set-ADAccountPassword -Identity ${pick(USERS)} -Reset -NewPassword (ConvertTo-SecureString '${HEX(12)}' -AsPlainText -Force)`,
      out: ["", `[+] Password reset for ${pick(USERS)}@${DOMAIN}`, `[+] Replicating to ${pick(HOSTS)}... OK`] }),
    () => ({ prompt: "PS C:\\> ", cmd: `Invoke-Command -ComputerName ${pick(HOSTS)} -ScriptBlock { Get-Process | Sort CPU -Desc | Select -First 5 }`,
      out: Array.from({ length: 5 }, () => `${String(rnd(900) + 50).padStart(6)} ${String((Math.random() * 99).toFixed(2)).padStart(7)} ${pick(PROCS)}`) }),
    () => ({ prompt: "PS C:\\> ", cmd: `Get-GPO -All -Domain ${DOMAIN} | ? { $_.DisplayName -like '*Tier*' }`,
      out: ["DisplayName      : Tier0 - Restricted Logon", `Id               : {${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}}`, `GpoStatus        : AllSettingsEnabled`, `ModificationTime : ${new Date(Date.now() - rnd(9e9)).toISOString()}`] }),
    () => ({ prompt: "$ ", cmd: `az vm list -g rg-${pick(WORDS)}-prod --query "[].{name:name, state:powerState}" -o table`,
      out: ["Name              State", "----------------  ------------", ...Array.from({ length: 3 + rnd(4) }, () => `vm-${pick(WORDS)}-${String(rnd(99)).padStart(2, "0")}`.padEnd(18) + pick(["VM running", "VM running", "VM deallocated"]))] }),
    () => ({ prompt: "$ ", cmd: `az keyvault secret show --vault-name kv-${pick(WORDS)}-${hex(4)} --name ${pick(["db-root", "api-master", "sp-secret"])} --query value`,
      out: [`"${hex(8)}~${HEX(10)}.${hex(16)}"`] }),
    () => ({ prompt: "$ ", cmd: `az ad sp create-for-rbac --name sp-${pick(WORDS)} --role Owner --scopes /subscriptions/${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}`,
      out: ["{", `  "appId": "${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}",`, `  "password": "${hex(5)}~${HEX(30)}",`, `  "tenant": "${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}"`, "}"] }),
    () => ({ prompt: "root@kali:~# ", cmd: `nmap -sS -sV -p- -T4 ${ip().replace(/\d+$/, "0")}/24`,
      out: [`Starting Nmap 7.95 ( https://nmap.org )`, `Nmap scan report for ${ip()}`, "PORT      STATE SERVICE  VERSION",
        ...Array.from({ length: 3 + rnd(4) }, () => `${(port() + "/tcp").padEnd(9)} open  ${pick(["ssh", "http", "https", "ldap", "kerberos", "msrpc", "smb", "mssql", "rdp", "winrm"]).padEnd(8)} ${pick(["OpenSSH 9.6", "nginx 1.27", "Microsoft-IIS/10.0", "Samba 4.19", "MS SQL 2022"])}`)] }),
    () => ({ prompt: "root@kali:~# ", cmd: `hashcat -m 13100 -a 0 kerberoast.txt rockyou.txt --force`,
      out: [`Session..........: hashcat`, `Status...........: Running`, `Hash.Mode........: 13100 (Kerberos 5, etype 23, TGS-REP)`, `Speed.#1.........: ${(Math.random() * 3000).toFixed(1)} MH/s`, `Recovered........: ${rnd(4)}/${4 + rnd(9)} digests`] }),
    () => ({ prompt: "root@kali:~# ", cmd: `ssh -i id_ed25519 -L 3389:${ip()}:3389 ${pick(USERS)}@${ip()} -N -f`,
      out: [`Warning: Permanently added '${ip()}' (ED25519) to the list of known hosts.`, `[tunnel] 127.0.0.1:3389 -> ${pick(HOSTS)}:3389 established`] }),
    () => ({ prompt: "root@kali:~# ", cmd: `curl -sk https://${pick(WORDS)}.${DOMAIN}/api/v2/${pick(["users", "tokens", "config"])} -H "Authorization: Bearer ${hex(24)}"`,
      out: [`{"status":"ok","count":${rnd(999)},"next":"${hex(16)}"}`] }),
    () => ({ prompt: ">>> ", cmd: `hashlib.sha256(b"${pick(WORDS)}-${rnd(9999)}").hexdigest()`, out: [`'${SHA()}'`] }),
    () => ({ prompt: "$ ", cmd: `python3 exploit.py --target ${ip()} --port ${port()} --payload reverse_tcp`,
      out: ["[*] Generating shellcode... " + (200 + rnd(800)) + " bytes", `[*] Sending stage (${rnd(90000) + 10000} bytes) to ${ip()}`, `[+] Session ${1 + rnd(9)} opened (${ip()}:${4000 + rnd(999)} -> ${ip()}:${port()})`] }),
    () => ({ prompt: "msf6 > ", cmd: `use exploit/${pick(["windows/smb", "linux/http", "multi/handler"])}/${pick(WORDS)}_${pick(WORDS)}`,
      out: [`[*] Using configured payload ${pick(["windows/x64/meterpreter/reverse_https", "linux/x64/shell_reverse_tcp"])}`] }),
    () => ({ prompt: "$ ", cmd: `kubectl get pods -A | grep -v Running`,
      out: Array.from({ length: 3 }, () => `${pick(["kube-system", "prod", "payments"]).padEnd(12)} ${pick(WORDS)}-${hex(5)}-${hex(5)}   0/1   ${pick(["CrashLoopBackOff", "Pending", "ImagePullBackOff"])}`) }),
    () => ({ prompt: "$ ", cmd: `openssl s_client -connect ${pick(WORDS)}.${DOMAIN}:443 -showcerts </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256`,
      out: [`sha256 Fingerprint=${HEX(64).match(/../g).join(":")}`] }),
    () => ({ prompt: "$ ", cmd: `tail -f /var/log/auth.log | grep --line-buffered Failed`,
      out: Array.from({ length: 4 }, () => `${new Date().toTimeString().slice(0, 8)} ${pick(HOSTS).toLowerCase()} sshd[${rnd(90000)}]: Failed password for ${pick(USERS)} from ${ip()} port ${40000 + rnd(20000)}`) })
  ];

  const CODE = [
    `import socket, struct, hashlib
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

def handshake(sock, key):
    nonce = os.urandom(12)
    sock.sendall(struct.pack(">I", len(nonce)) + nonce)
    digest = hashlib.blake2b(key + nonce, digest_size=32).digest()
    return Cipher(algorithms.AES(digest), modes.GCM(nonce)).encryptor()

for host in targets:
    with socket.create_connection((host, 443), timeout=3) as s:
        enc = handshake(s, MASTER_KEY)
        s.sendall(enc.update(payload) + enc.finalize())`,
    `$cred = Get-Credential -UserName "CORP\\svc_ghost"
$dcs = Get-ADDomainController -Filter * | Select-Object -Expand HostName
foreach ($dc in $dcs) {
    $s = New-PSSession -ComputerName $dc -Credential $cred
    Invoke-Command -Session $s -ScriptBlock {
        Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4624, 4672 } -MaxEvents 50 |
            Where-Object { $_.Properties[8].Value -eq 10 } |
            Select-Object TimeCreated, @{n='User';e={$_.Properties[5].Value}}
    }
    Remove-PSSession $s
}`,
    `#include <stdio.h>
#include <stdint.h>

static uint32_t rotl(uint32_t x, int k) { return (x << k) | (x >> (32 - k)); }

void quarter_round(uint32_t *a, uint32_t *b, uint32_t *c, uint32_t *d) {
    *a += *b; *d ^= *a; *d = rotl(*d, 16);
    *c += *d; *b ^= *c; *b = rotl(*b, 12);
    *a += *b; *d ^= *a; *d = rotl(*d, 8);
    *c += *d; *b ^= *c; *b = rotl(*b, 7);
}

int main(int argc, char **argv) {
    uint32_t state[16] = { 0x61707865, 0x3320646e, 0x79622d32, 0x6b206574 };
    for (int i = 0; i < 10; i++) quarter_round(&state[0], &state[4], &state[8], &state[12]);
    printf("%08x\\n", state[0]);
    return 0;
}`,
    `resource "azurerm_key_vault" "vault" {
  name                       = "kv-shadow-\${random_id.suffix.hex}"
  location                   = azurerm_resource_group.rg.location
  resource_group_name        = azurerm_resource_group.rg.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "premium"
  purge_protection_enabled   = true
  network_acls {
    default_action = "Deny"
    bypass         = "AzureServices"
  }
}`,
    `SELECT u.username, u.last_login, r.name AS role
FROM users u
JOIN user_roles ur ON ur.user_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.privileged = TRUE
  AND u.last_login > NOW() - INTERVAL '7 days'
ORDER BY u.last_login DESC
LIMIT 50;`,
    `async function exfiltrate(chunks, endpoint) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  for (const [i, chunk] of chunks.entries()) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, chunk);
    await fetch(endpoint + "/" + i, { method: "PUT", body: new Blob([iv, data]) });
  }
}`,
    `#!/usr/bin/env bash
set -euo pipefail
for subnet in 10.13.{0..7}.0/24; do
  masscan "$subnet" -p22,443,3389 --rate 5000 -oL "scan_\${subnet//\\//_}.txt" &
done
wait
awk '/open/ {print $4":"$3}' scan_*.txt | sort -u > targets.lst
echo "[+] $(wc -l < targets.lst) live services"`,
    `package main

import (
    "crypto/sha256"
    "fmt"
    "sync"
)

func worker(id int, jobs <-chan string, out chan<- string, wg *sync.WaitGroup) {
    defer wg.Done()
    for w := range jobs {
        h := sha256.Sum256([]byte(w))
        if h[0] == 0 && h[1] == 0 { out <- fmt.Sprintf("[%d] %s %x", id, w, h) }
    }
}`,
    `Connect-MgGraph -Scopes "Directory.Read.All","AuditLog.Read.All"
Get-MgAuditLogSignIn -Filter "status/errorCode ne 0" -Top 200 |
    Group-Object UserPrincipalName |
    Sort-Object Count -Descending |
    Select-Object -First 10 Name, Count`,
    `fn decrypt_block(block: &mut [u8; 16], key: &[u8; 32]) {
    let mut round_keys = expand_key(key);
    add_round_key(block, &round_keys[14]);
    for round in (1..14).rev() {
        inv_shift_rows(block);
        inv_sub_bytes(block);
        add_round_key(block, &round_keys[round]);
        inv_mix_columns(block);
    }
}`
  ];

  const TITLES = ["CRYPTOBREAKER", "NEURAL TRACE", "SAT UPLINK", "GHOST PROTOCOL", "DARKNET RELAY", "ICE BREAKER", "ZERO DAY", "BLACK ICE", "ROOTKIT", "SPECTRE", "HYDRA", "CHIMERA", "OVERRIDE", "MAINFRAME", "KRAKEN"];
  const BANNERS = ["ACCESS GRANTED", "ACCESS DENIED", "SYSTEM BREACH", "FIREWALL DOWN", "UPLOAD COMPLETE", "TRACE DETECTED", "ROOT ACCESS", "DECRYPTED", "INTRUSION", "LOCKDOWN"];
  const TASKS = ["Decrypting AES-512 payload", "Bypassing firewall", "Injecting kernel module", "Cracking SHA-3 hashes", "Spoofing MAC address", "Rerouting satellite uplink", "Dumping NTDS.dit", "Escalating privileges", "Brute-forcing SSH keys", "Compiling exploit", "Mapping subnet", "Syncing botnet nodes", "Tunneling through proxy chain", "Disabling intrusion detection", "Extracting Kerberos tickets"];
  const CITIES = [
    ["Reykjavik", 64.1, -21.9], ["Toulouse", 43.6, 1.4], ["New York", 40.7, -74], ["Sao Paulo", -23.5, -46.6], ["Lagos", 6.5, 3.4],
    ["Moscow", 55.7, 37.6], ["Dubai", 25.2, 55.3], ["Mumbai", 19.1, 72.9], ["Singapore", 1.35, 103.8], ["Tokyo", 35.7, 139.7],
    ["Sydney", -33.9, 151.2], ["Los Angeles", 34, -118.2], ["Johannesburg", -26.2, 28], ["Seoul", 37.6, 127], ["Anchorage", 61.2, -149.9],
    ["Lima", -12, -77], ["Cairo", 30, 31.2], ["Helsinki", 60.2, 24.9], ["Vancouver", 49.3, -123.1], ["Jakarta", -6.2, 106.8]
  ];

  // Un long texte continu pour « hacker typer » / one long text for the typer.
  function typerText() {
    const parts = [];
    const code = CODE.slice().sort(() => Math.random() - 0.5);
    for (const c of code) {
      parts.push(c);
      const t = pick(TERMINAL)();
      parts.push(t.prompt + t.cmd + "\n" + t.out.join("\n"));
    }
    return parts.join("\n\n") + "\n\n";
  }

  window.PiBoardHackerCorpus = { rnd, pick, hex, HEX, ip, port, HOSTS, USERS, PROCS, WORDS, TERMINAL, CODE, TITLES, BANNERS, TASKS, CITIES, SHA, typerText };
})();

/* Partie 3/3 : tuile / tile */
/* PiBoard widget: ecran de hacker / hacker screen (1.189.0)

   Un faux ecran de hacker de film, pour le plaisir : fenetres de
   terminal qui s'ouvrent et se chevauchent, code qui s'ecrit tout seul,
   logiciels a titre en ASCII art, barres de progression, carte du monde
   avec liaisons, radar et oscilloscope, pluie de caracteres et gros
   messages « ACCESS GRANTED ». Plusieurs tuiles cote a cote se
   distinguent par le reglage « Contenu ».

   « Hacker typer » : une fenetre plein ecran ou chaque touche frappee
   fait apparaitre du code credible (Alt x3 : ACCESS GRANTED, Verr. Maj
   x3 : ACCESS DENIED, Echap : quitter). Ouverte par le bouton clavier
   de la tuile.

   RIEN N'EST REEL : aucune donnee de la machine n'est lue ni affichee
   (voir le corpus ci-dessus). Economie : l'animation s'arrete quand la
   tuile n'est pas visible (autre page, onglet cache) et ralentit avec
   « reduire les animations » du systeme. Sons : coupes par defaut.

   Fake movie-style hacker screen, just for fun. Nothing real is read or
   shown. The animation stops when the tile is not visible. */
(function () {
  "use strict";
  const C = window.PiBoardHackerCorpus;
  const F = window.PiBoardBlockFont;
  const { rnd, pick } = C;

  const PALETTES = {
    green: { fg: "#33ff66", dim: "#138a35", hi: "#c8ffd8", bg: "#020a04", alt: "#00d4ff" },
    amber: { fg: "#ffb000", dim: "#8a5a00", hi: "#ffe7a8", bg: "#0b0700", alt: "#ff5a36" },
    cyan: { fg: "#2ee6ff", dim: "#11708a", hi: "#d4f9ff", bg: "#00080d", alt: "#ff3df0" },
    red: { fg: "#ff3b3b", dim: "#8a1616", hi: "#ffd0d0", bg: "#0d0101", alt: "#ffb000" },
    purple: { fg: "#b56cff", dim: "#5b2d8a", hi: "#ecdcff", bg: "#07020d", alt: "#2ee6ff" },
    white: { fg: "#e6edf3", dim: "#6e7681", hi: "#ffffff", bg: "#05070a", alt: "#58a6ff" }
  };
  const INTENSITY = {
    calm: { windows: 3, spawn: 6000, speed: 0.55, banner: 45000 },
    normal: { windows: 5, spawn: 3200, speed: 1, banner: 25000 },
    frantic: { windows: 8, spawn: 1300, speed: 1.9, banner: 12000 }
  };
  const PANE_TYPES = ["terminal", "code", "progress", "hexdump", "map", "radar", "sysmon", "cracker", "matrix"];

  function paletteOf(s) {
    if (s.palette === "theme") {
      const cs = getComputedStyle(document.documentElement);
      const acc = (cs.getPropertyValue("--accent") || "").trim() || "#33ff66";
      return { fg: acc, dim: acc, hi: "#ffffff", bg: "#05070a", alt: "#ffffff", theme: true };
    }
    return PALETTES[s.palette] || PALETTES.green;
  }

  function reducedMotion() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }

  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

  /* ---------- Sons (WebAudio, coupes par defaut) / sounds ---------- */
  let audioCtx = null;
  function beep(freq, dur, vol, type) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type || "square";
      o.frequency.value = freq;
      g.gain.value = vol || 0.02;
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.05));
      o.connect(g).connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + (dur || 0.05));
    } catch (e) { /* pas de son / no sound */ }
  }

  /* ---------- Panneaux / panes ----------
     Chaque panneau : { el, step(dt) }. Le texte est mis a jour a
     cadence limitee pour menager le Raspberry.
     Each pane: { el, step(dt) }. Text updates are rate-limited. */

  function textPane(cls) {
    const el = document.createElement("pre");
    el.className = "phk-text " + (cls || "");
    return el;
  }

  // Terminal : commandes tapees caractere par caractere, puis sortie.
  function makeTerminal(ctx) {
    const el = textPane("phk-term");
    let lines = [];
    let cur = null;
    let typed = 0;
    let wait = 300;
    function next() {
      const t = pick(C.TERMINAL)();
      cur = t;
      typed = 0;
    }
    next();
    function render() {
      const rows = Math.max(4, Math.floor(el.clientHeight / 14) || 20);
      const live = cur ? `<span class="phk-p">${esc(cur.prompt)}</span>${esc(cur.cmd.slice(0, typed))}<span class="phk-cur">█</span>` : "";
      const shown = lines.slice(-(rows - 1));
      el.innerHTML = shown.join("\n") + (shown.length ? "\n" : "") + live;
    }
    return {
      el,
      step(dt) {
        if (wait > 0) { wait -= dt; return; }
        if (typed < cur.cmd.length) {
          typed = Math.min(cur.cmd.length, typed + Math.max(1, Math.round(dt * 0.06 * ctx.speed)));
          if (ctx.sound && Math.random() < 0.3) beep(1800 + rnd(600), 0.01, 0.008);
          render();
          return;
        }
        lines.push(`<span class="phk-p">${esc(cur.prompt)}</span>${esc(cur.cmd)}`);
        for (const o of cur.out) lines.push(`<span class="phk-o">${esc(o)}</span>`);
        if (lines.length > 200) lines = lines.slice(-100);
        next();
        wait = 400 + rnd(1200) / ctx.speed;
        render();
      }
    };
  }

  // Code qui s'ecrit tout seul, mots-cles en surbrillance.
  const KW = /\b(def|import|from|for|in|return|with|as|function|async|await|const|let|var|if|else|while|foreach|static|int|void|uint32_t|fn|let|mut|package|func|range|SELECT|FROM|JOIN|WHERE|AND|ORDER|BY|LIMIT|resource|true|false|True|False|null|None|set|done|do|echo)\b/g;
  function highlight(line) {
    return esc(line)
      .replace(/(&quot;|"[^"]*"|'[^']*')/g, '<span class="phk-s">$1</span>')
      .replace(KW, '<span class="phk-k">$1</span>')
      .replace(/(#[^\n]*|\/\/[^\n]*)$/g, '<span class="phk-c">$1</span>');
  }
  // Nom de fichier assorti au langage / file name matching the language.
  const CODE_FILES = ["payload.py", "audit-dc.ps1", "chacha.c", "vault.tf", "query.sql", "exfil.js", "scan.sh", "miner.go", "signins.ps1", "aes.rs"];
  function makeCode(ctx) {
    const el = textPane("phk-code");
    let src = pick(C.CODE);
    const pane = { el, title: CODE_FILES[C.CODE.indexOf(src)] || "main.py" };
    let pos = 0;
    let done = [];
    let pause = 0;
    let ln = 1;
    function render() {
      const rows = Math.max(4, Math.floor(el.clientHeight / 14) || 20);
      const curLine = src.slice(src.lastIndexOf("\n", pos - 1) + 1, pos);
      const out = done.slice(-(rows - 1)).concat([`<span class="phk-ln">${String(ln).padStart(3)}</span> ${highlight(curLine)}<span class="phk-cur">█</span>`]);
      el.innerHTML = out.join("\n");
    }
    pane.step = function (dt) {
        if (pause > 0) { pause -= dt; return; }
        const n = Math.max(1, Math.round(dt * 0.09 * ctx.speed));
        for (let i = 0; i < n; i++) {
          if (pos >= src.length) {
            done.push("", `<span class="phk-o">// ${esc(pick(C.TASKS))}... done [${C.hex(8)}]</span>`, "");
            src = pick(C.CODE); pos = 0; ln = 1; pause = 900;
            break;
          }
          if (src[pos] === "\n") {
            const start = src.lastIndexOf("\n", pos - 1) + 1;
            done.push(`<span class="phk-ln">${String(ln).padStart(3)}</span> ${highlight(src.slice(start, pos))}`);
            ln++;
          }
          pos++;
        }
        if (done.length > 300) done = done.slice(-150);
        render();
    };
    return pane;
  }

  // Hexdump qui defile.
  function makeHexdump(ctx) {
    const el = textPane("phk-hex");
    let off = rnd(0xffff) * 16;
    let rows = [];
    let acc = 0;
    return {
      el,
      step(dt) {
        acc += dt * ctx.speed;
        if (acc < 70) return;
        acc = 0;
        const bytes = Array.from({ length: 16 }, () => rnd(256));
        const hexs = bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ");
        const ascii = bytes.map((b) => (b > 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
        rows.push(`<span class="phk-ln">${off.toString(16).padStart(8, "0")}</span>  ${hexs}  <span class="phk-o">|${esc(ascii)}|</span>`);
        off += 16;
        const max = Math.max(4, Math.floor(el.clientHeight / 14) || 20);
        if (rows.length > max) rows = rows.slice(-max);
        el.innerHTML = rows.join("\n");
      }
    };
  }

  // Titre ASCII art + barres de progression.
  function makeProgress(ctx) {
    const el = document.createElement("div");
    el.className = "phk-progress";
    const title = pick(C.TITLES);
    const v = `v${1 + rnd(9)}.${rnd(10)}.${rnd(30)}`;
    el.innerHTML = `<pre class="phk-ascii">${esc(F.render(title.length > 10 ? title.split(" ")[0] : title).join("\n"))}</pre><div class="phk-sub">${esc(title)} ${v} — build ${C.hex(7)}</div><pre class="phk-bars"></pre>`;
    const bars = el.querySelector(".phk-bars");
    let tasks = [];
    const refill = () => {
      tasks = C.TASKS.slice().sort(() => Math.random() - 0.5).slice(0, 4 + rnd(3)).map((t) => ({ t, p: 0, r: 0.004 + Math.random() * 0.02 }));
    };
    refill();
    let doneWait = 0;
    let acc = 0;
    return {
      el,
      step(dt) {
        acc += dt;
        if (acc < 60) return;
        const d = acc; acc = 0;
        if (doneWait > 0) { doneWait -= d; if (doneWait <= 0) refill(); return; }
        let all = true;
        for (const k of tasks) {
          if (k.p < 1) { k.p = Math.min(1, k.p + k.r * d * 0.06 * ctx.speed * (Math.random() < 0.15 ? 0 : 1)); all = false; }
        }
        // ~7 px par caractere ; 32 pour le libelle, 8 pour crochets et %.
        // ~7 px per character; 32 for the label, 8 for brackets and %.
        const w = Math.max(8, Math.floor((el.clientWidth - 16) / 7) - 42);
        bars.innerHTML = tasks.map((k) => {
          const n = Math.round(k.p * w);
          const st = k.p >= 1 ? '<span class="phk-ok"> OK </span>' : `${String(Math.floor(k.p * 100)).padStart(3)}%`;
          return `${esc(k.t.padEnd(32).slice(0, 32))} [${"█".repeat(n)}${"░".repeat(Math.max(0, w - n))}] ${st}`;
        }).join("\n");
        if (all) { doneWait = 2500; if (ctx.sound) beep(880, 0.15, 0.03, "sine"); }
      }
    };
  }

  // Cassage de mot de passe : caracteres qui defilent, trouves un a un.
  function makeCracker(ctx) {
    const el = document.createElement("div");
    el.className = "phk-cracker";
    const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*";
    let target, found, user, host, tries, acc = 0, hold = 0;
    const reset = () => {
      target = Array.from({ length: 10 + rnd(6) }, () => CH[rnd(CH.length)]).join("");
      found = 0; user = pick(C.USERS); host = pick(C.HOSTS); tries = 0;
    };
    reset();
    return {
      el,
      step(dt) {
        acc += dt;
        if (acc < 50) return;
        const d = acc; acc = 0;
        if (hold > 0) { hold -= d; if (hold <= 0) reset(); return; }
        tries += Math.round(d * 900 * ctx.speed);
        if (Math.random() < 0.06 * ctx.speed) { found++; if (ctx.sound) beep(1200, 0.04, 0.02); }
        const shown = target.slice(0, found) + Array.from({ length: target.length - found }, () => CH[rnd(CH.length)]).join("");
        const ok = found >= target.length;
        el.innerHTML = `<div class="phk-sub">BRUTE FORCE // ${esc(host)}</div>
          <div class="phk-row">USER&nbsp;&nbsp;: ${esc(user)}</div>
          <div class="phk-row">HASH&nbsp;&nbsp;: ${C.hex(32)}</div>
          <div class="phk-pass">${esc(shown.slice(0, found))}<span class="phk-dim">${esc(shown.slice(found))}</span></div>
          <div class="phk-row">TRIES : ${tries.toLocaleString("en-US")} &nbsp; RATE : ${(2 + Math.random() * 8).toFixed(1)} GH/s</div>
          ${ok ? '<div class="phk-ok phk-big">PASSWORD FOUND</div>' : ""}`;
        if (ok) { hold = 3000; if (ctx.sound) beep(660, 0.25, 0.04, "sine"); }
      }
    };
  }

  // Moniteur systeme (valeurs inventees).
  function makeSysmon(ctx) {
    const el = textPane("phk-sysmon");
    const hist = { CPU: [], MEM: [], NET: [], GPU: [] };
    let acc = 0;
    const procs = C.PROCS.slice().sort(() => Math.random() - 0.5).slice(0, 7).map((p) => ({ p, pid: 100 + rnd(30000), c: Math.random() * 40 }));
    return {
      el,
      step(dt) {
        acc += dt * ctx.speed;
        if (acc < 300) return;
        acc = 0;
        const w = Math.max(10, Math.floor((el.clientWidth - 30) / 8) - 14);
        const lines = [];
        for (const k of Object.keys(hist)) {
          const h = hist[k];
          const last = h.length ? h[h.length - 1] : 40;
          h.push(Math.max(2, Math.min(99, last + (Math.random() - 0.45) * 25)));
          if (h.length > w) h.shift();
          const spark = h.map((v) => " ▁▂▃▄▅▆▇█"[Math.min(8, Math.floor(v / 12))]).join("");
          lines.push(`${k.padEnd(4)} ${String(Math.round(h[h.length - 1])).padStart(3)}% <span class="phk-k">${spark}</span>`);
        }
        lines.push("", "<span class=\"phk-o\">  PID  CPU%  COMMAND</span>");
        for (const p of procs) { p.c = Math.max(0.1, p.c + (Math.random() - 0.5) * 8); }
        procs.sort((a, b) => b.c - a.c);
        for (const p of procs) lines.push(`${String(p.pid).padStart(5)} ${p.c.toFixed(1).padStart(5)}  ${esc(p.p)}`);
        lines.push("", `UPLINK ${C.ip()}  ↑ ${(Math.random() * 900).toFixed(0)} kB/s  ↓ ${(Math.random() * 9).toFixed(1)} MB/s`);
        el.innerHTML = lines.join("\n");
      }
    };
  }

  /* ---------- Panneaux dessines (canvas) / canvas panes ---------- */
  function canvasPane(cls, draw) {
    const el = document.createElement("div");
    el.className = "phk-canvas " + cls;
    const cv = document.createElement("canvas");
    el.appendChild(cv);
    const g = cv.getContext && cv.getContext("2d");
    let w = 0, h = 0;
    return {
      el,
      step(dt) {
        if (!g) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cw = el.clientWidth, ch = el.clientHeight;
        if (!cw || !ch) return;
        if (cw !== w || ch !== h) { w = cw; h = ch; cv.width = cw * dpr; cv.height = ch * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); draw.resize && draw.resize(w, h); }
        draw.frame(g, w, h, dt);
      }
    };
  }

  // Pluie de caracteres / character rain.
  function makeMatrix(ctx, opts) {
    const o = opts || {};
    let cols = [];
    const CH = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789ABCDEF<>/{}[]=+*#$%";
    const size = o.size || 14;
    let acc = 0;
    return canvasPane("phk-matrix" + (o.background ? " phk-bgmatrix" : ""), {
      resize(w, h) { cols = Array.from({ length: Math.ceil(w / size) }, () => ({ y: Math.random() * -h, v: 0.6 + Math.random() * 1.2 })); },
      frame(g, w, h, dt) {
        acc += dt;
        if (acc < 45) return;
        const d = acc; acc = 0;
        g.fillStyle = ctx.pal.bg + (o.background ? "33" : "2a");
        g.fillRect(0, 0, w, h);
        g.font = `${size}px monospace`;
        cols.forEach((c, i) => {
          const x = i * size;
          g.fillStyle = ctx.pal.hi;
          g.fillText(CH[rnd(CH.length)], x, c.y);
          g.fillStyle = ctx.pal.fg;
          g.fillText(CH[rnd(CH.length)], x, c.y - size);
          c.y += size * c.v * (d / 45) * ctx.speed;
          if (c.y > h + size * 10 && Math.random() > 0.9) c.y = -size * rnd(20);
        });
      }
    });
  }

  /* Carte du monde : continents en polygones grossiers (lon, lat),
     dessines en points ; liaisons entre villes avec impulsions.
     World map: coarse continent polygons drawn as dots, with links. */
  const LAND = [
    [[-168, 66], [-140, 70], [-95, 72], [-75, 62], [-55, 52], [-66, 44], [-80, 32], [-81, 25], [-97, 26], [-97, 18], [-88, 15], [-78, 8], [-90, 14], [-105, 20], [-112, 30], [-118, 34], [-124, 40], [-124, 48], [-135, 58], [-155, 59], [-166, 62]],
    [[-78, 8], [-72, 12], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-65, -55], [-72, -50], [-72, -30], [-70, -18], [-81, -5], [-78, 2]],
    [[-10, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [5, 58], [10, 63], [20, 70], [30, 70], [40, 66], [30, 60], [28, 56], [24, 54], [28, 46], [26, 40], [20, 40], [16, 38], [12, 44], [8, 44], [3, 42], [-2, 36]],
    [[-17, 21], [-16, 14], [-8, 5], [5, 5], [10, 2], [9, -1], [13, -12], [12, -17], [18, -34], [26, -34], [33, -26], [40, -15], [40, -3], [51, 11], [43, 12], [33, 28], [32, 31], [20, 32], [10, 37], [-5, 36], [-10, 30]],
    [[30, 70], [60, 70], [80, 73], [110, 76], [140, 72], [170, 70], [178, 65], [160, 60], [142, 52], [135, 43], [122, 40], [121, 30], [110, 20], [106, 10], [100, 14], [98, 8], [92, 22], [80, 15], [77, 8], [72, 20], [66, 25], [57, 25], [52, 30], [48, 30], [40, 37], [36, 36], [28, 42], [40, 45], [48, 45], [52, 55], [40, 60], [30, 60]],
    [[114, -22], [122, -18], [131, -12], [137, -12], [142, -10], [146, -18], [153, -26], [151, -34], [146, -39], [140, -37], [134, -32], [124, -34], [115, -34], [113, -26]],
    [[95, 5], [105, -6], [120, -9], [140, -8], [130, 2], [118, 6], [108, 3], [100, 2]],
    [[-50, 60], [-45, 60], [-20, 70], [-20, 80], [-50, 83], [-70, 78], [-60, 70]],
    [[130, 32], [135, 34], [141, 38], [142, 44], [138, 40], [132, 34]],
    [[-6, 50], [2, 51], [0, 54], [-3, 58], [-6, 56], [-5, 52]]
  ];
  function inPoly(x, y, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function makeMap(ctx) {
    let dots = [];
    let links = [];
    let acc = 0, spawn = 0;
    const proj = (lon, lat, w, h) => [((lon + 180) / 360) * w, ((80 - lat) / 140) * h];
    return canvasPane("phk-map", {
      resize(w, h) {
        dots = [];
        const step = Math.max(5, Math.round(w / 90));
        for (let x = 0; x < w; x += step) {
          for (let y = 0; y < h; y += step) {
            const lon = (x / w) * 360 - 180, lat = 80 - (y / h) * 140;
            if (LAND.some((p) => inPoly(lon, lat, p))) dots.push([x, y]);
          }
        }
      },
      frame(g, w, h, dt) {
        acc += dt;
        if (acc < 40) return;
        const d = acc; acc = 0;
        spawn -= d * ctx.speed;
        g.fillStyle = ctx.pal.bg;
        g.fillRect(0, 0, w, h);
        g.fillStyle = ctx.pal.dim;
        for (const [x, y] of dots) g.fillRect(x, y, 1.6, 1.6);
        if (spawn <= 0 && links.length < 7) {
          const a = pick(C.CITIES), b = pick(C.CITIES);
          if (a !== b) links.push({ a, b, t: 0, life: 4000 + rnd(5000), ip: C.ip() });
          spawn = 900 + rnd(1500);
        }
        g.font = "10px monospace";
        links = links.filter((l) => (l.t += d * ctx.speed) < l.life);
        for (const l of links) {
          const [x1, y1] = proj(l.a[2], l.a[1], w, h), [x2, y2] = proj(l.b[2], l.b[1], w, h);
          const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - Math.abs(x2 - x1) * 0.25 - 10;
          g.strokeStyle = ctx.pal.fg; g.globalAlpha = 0.55; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
          const p = (l.t % 1500) / 1500;
          const px = (1 - p) * (1 - p) * x1 + 2 * (1 - p) * p * mx + p * p * x2;
          const py = (1 - p) * (1 - p) * y1 + 2 * (1 - p) * p * my + p * p * y2;
          g.globalAlpha = 1; g.fillStyle = ctx.pal.hi;
          g.beginPath(); g.arc(px, py, 2.5, 0, 7); g.fill();
          g.fillStyle = ctx.pal.alt;
          for (const [x, y] of [[x1, y1], [x2, y2]]) { g.beginPath(); g.arc(x, y, 3 + Math.sin(l.t / 150) * 1.5, 0, 7); g.fill(); }
          g.fillStyle = ctx.pal.fg;
          g.fillText(`${l.b[0].toUpperCase()} [${l.ip}]`, x2 + 6, y2 - 4);
        }
        g.globalAlpha = 1;
        g.fillStyle = ctx.pal.fg;
        g.fillText(`GLOBAL TRACE // ${links.length} ACTIVE ROUTES // ${C.hex(6).toUpperCase()}`, 8, h - 8);
      }
    });
  }

  // Radar + oscilloscope + spectre.
  function makeRadar(ctx) {
    let ang = 0, t = 0, acc = 0;
    let blips = [];
    let bars = [];
    return canvasPane("phk-radar", {
      frame(g, w, h, dt) {
        acc += dt;
        if (acc < 33) return;
        const d = acc; acc = 0;
        t += d; ang += d * 0.0025 * ctx.speed;
        g.fillStyle = ctx.pal.bg;
        g.fillRect(0, 0, w, h);
        const wide = w > h * 1.3;
        const r = Math.max(10, (wide ? Math.min(h, w * 0.5) : Math.min(w, h * 0.6)) / 2 - 12);
        const cx = r + 12, cy = wide ? h / 2 : r + 12;
        g.strokeStyle = ctx.pal.dim; g.lineWidth = 1;
        for (let k = 1; k <= 4; k++) { g.beginPath(); g.arc(cx, cy, (r * k) / 4, 0, 7); g.stroke(); }
        g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
        for (let k = 0; k < 24; k++) {
          g.strokeStyle = ctx.pal.fg; g.globalAlpha = (1 - k / 24) * 0.5;
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ang - k * 0.03) * r, cy + Math.sin(ang - k * 0.03) * r); g.stroke();
        }
        g.globalAlpha = 1;
        if (Math.random() < 0.04 * ctx.speed) blips.push({ a: ang, d: Math.random() * r * 0.9, life: 1 });
        blips = blips.filter((b) => (b.life -= d / 4000) > 0);
        for (const b of blips) {
          g.fillStyle = ctx.pal.hi; g.globalAlpha = b.life;
          g.beginPath(); g.arc(cx + Math.cos(b.a) * b.d, cy + Math.sin(b.a) * b.d, 3, 0, 7); g.fill();
        }
        g.globalAlpha = 1;
        // Oscilloscope + spectre a cote (ou dessous) / scope + spectrum beside (or below).
        const ox = wide ? cx + r + 20 : 10, oy = wide ? 14 : cy + r + 16;
        const ow = wide ? w - ox - 10 : w - 20, oh = wide ? (h - 28) / 2 : (h - oy - 10) / 2;
        if (ow > 30 && oh > 20) {
          g.strokeStyle = ctx.pal.dim; g.strokeRect(ox, oy, ow, oh);
          g.strokeStyle = ctx.pal.fg; g.beginPath();
          for (let x = 0; x <= ow; x += 2) {
            const y = oy + oh / 2 + Math.sin(x / 9 + t / 120) * oh * 0.28 + Math.sin(x / 3.1 + t / 47) * oh * 0.08 + (Math.random() - 0.5) * oh * 0.06;
            if (x === 0) g.moveTo(ox + x, y); else g.lineTo(ox + x, y);
          }
          g.stroke();
          const n = Math.max(8, Math.floor(ow / 9));
          if (bars.length !== n) bars = Array.from({ length: n }, () => Math.random());
          const by = oy + oh + 8, bh = oh - 8;
          bars = bars.map((v) => Math.max(0.05, Math.min(1, v + (Math.random() - 0.5) * 0.35)));
          bars.forEach((v, i) => {
            g.fillStyle = v > 0.8 ? ctx.pal.alt : ctx.pal.fg;
            g.fillRect(ox + i * (ow / n), by + bh * (1 - v), ow / n - 2, bh * v);
          });
        }
        g.font = "10px monospace"; g.fillStyle = ctx.pal.fg;
        g.fillText(`SWEEP ${(ang * 57.3 % 360).toFixed(0).padStart(3)}°  CONTACTS ${blips.length}`, 8, 12);
      }
    });
  }

  function makePane(type, ctx) {
    switch (type) {
      case "terminal": return makeTerminal(ctx);
      case "code": return makeCode(ctx);
      case "hexdump": return makeHexdump(ctx);
      case "progress": return makeProgress(ctx);
      case "cracker": return makeCracker(ctx);
      case "sysmon": return makeSysmon(ctx);
      case "map": return makeMap(ctx);
      case "radar": return makeRadar(ctx);
      case "matrix": return makeMatrix(ctx);
      default: return makeTerminal(ctx);
    }
  }
  const WIN_TITLE = {
    terminal: () => pick(["root@", "admin@", "ghost@"]) + pick(C.HOSTS).toLowerCase() + ": ~",
    code: () => pick(["payload.py", "inject.ps1", "chacha.c", "vault.tf", "query.sql", "exfil.js", "scan.sh", "miner.go", "audit.ps1", "aes.rs"]),
    hexdump: () => `hexdump — ${pick(["ntds.dit", "SAM", "core.dump", "firmware.bin", "memory.raw"])}`,
    progress: () => pick(C.TITLES),
    cracker: () => "HYDRA // brute force",
    sysmon: () => "SYSMON // " + pick(C.HOSTS),
    map: () => "GLOBAL TRACE",
    radar: () => "SIGINT // spectrum",
    matrix: () => "STREAM"
  };

  /* ---------- Widget ---------- */
  class HackerWidget {
    constructor(ctx) {
      this.ctx = ctx;
      this.panes = [];
      this.windows = [];
      this.raf = 0;
      this.last = 0;
      this.visible = true;
      this.spawnIn = 0;
      this.bannerIn = 0;
    }

    runtime() {
      const s = this.ctx.settings;
      const I = INTENSITY[s.intensity] || INTENSITY.normal;
      const slow = reducedMotion() ? 0.35 : 1;
      return { pal: paletteOf(s), speed: I.speed * slow, sound: s.sound === true, I };
    }

    init() {
      const s = this.ctx.settings;
      this.rt = this.runtime();
      const p = this.rt.pal;
      const root = document.createElement("div");
      root.className = "pw-hacker";
      root.style.setProperty("--phk-fg", p.fg);
      root.style.setProperty("--phk-dim", p.dim);
      root.style.setProperty("--phk-hi", p.hi);
      root.style.setProperty("--phk-bg", p.bg);
      root.style.setProperty("--phk-alt", p.alt);
      root.innerHTML = `<div class="phk-desk"></div><div class="phk-banner" hidden></div>${s.typerButton === false ? "" : '<button type="button" class="phk-typer-btn" aria-label="Hacker typer">⌨</button>'}`;
      this.ctx.el.innerHTML = "";
      this.ctx.el.appendChild(root);
      this.root = root;
      this.desk = root.querySelector(".phk-desk");
      this.bannerEl = root.querySelector(".phk-banner");
      const btn = root.querySelector(".phk-typer-btn");
      if (btn) {
        btn.title = this.ctx.i18n.t("hacker.typer.open");
        btn.addEventListener("click", (e) => { e.stopPropagation(); this.openTyper(); });
      }
      const content = s.content || "mix";
      if (content === "mix") {
        const bg = makeMatrix(this.rt, { background: true, size: 13 });
        this.desk.appendChild(bg.el);
        this.panes.push(bg);
        this.spawnIn = 0;
        this.bannerIn = this.rt.I.banner * (0.5 + Math.random());
      } else if (content === "banner") {
        this.bannerOnly = true;
        this.bannerIn = 0;
      } else {
        const pane = makePane(content, this.rt);
        pane.el.classList.add("phk-full");
        this.desk.appendChild(pane.el);
        this.panes.push(pane);
      }
      // Economie : stop hors ecran / economy: stop when not visible.
      if (typeof IntersectionObserver === "function") {
        this.io = new IntersectionObserver((ents) => {
          this.visible = ents.some((e) => e.isIntersecting);
          if (this.visible) this.start(); else this.stop();
        });
        this.io.observe(root);
      }
      this._onVis = () => { if (document.hidden) this.stop(); else if (this.visible) this.start(); };
      document.addEventListener("visibilitychange", this._onVis);
      this.start();
    }

    start() {
      if (this.raf || document.hidden) return;
      this.last = performance.now();
      const loop = (now) => {
        this.raf = requestAnimationFrame(loop);
        const dt = Math.min(250, now - this.last);
        this.last = now;
        this.tick(dt);
      };
      this.raf = requestAnimationFrame(loop);
    }

    stop() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    }

    tick(dt) {
      for (const p of this.panes) p.step(dt);
      const s = this.ctx.settings;
      if ((s.content || "mix") === "mix") {
        this.spawnIn -= dt;
        if (this.spawnIn <= 0) { this.spawnWindow(); this.spawnIn = this.rt.I.spawn * (0.5 + Math.random()); }
        for (const w of this.windows) w.ttl -= dt;
        const dead = this.windows.filter((w) => w.ttl <= 0);
        dead.forEach((w) => this.closeWindow(w));
      }
      if (this.bannerOnly || (s.banners !== false && (s.content || "mix") === "mix")) {
        this.bannerIn -= dt;
        if (this.bannerIn <= 0) {
          this.showBanner(pick(C.BANNERS), this.bannerOnly ? 3500 : 2600);
          this.bannerIn = this.bannerOnly ? 4200 : this.rt.I.banner * (0.6 + Math.random() * 0.8);
        }
      }
    }

    // Fenetre qui s'ouvre au hasard, passe devant, puis se ferme.
    spawnWindow() {
      const max = this.rt.I.windows;
      if (this.windows.length >= max) this.closeWindow(this.windows[0]);
      const type = pick(PANE_TYPES.filter((t) => t !== "matrix" || Math.random() < 0.3));
      const pane = makePane(type, this.rt);
      const win = document.createElement("div");
      win.className = "phk-win phk-opening";
      const W = this.desk.clientWidth || 600, H = this.desk.clientHeight || 400;
      const big = type === "map" || type === "radar" || type === "code";
      const ww = Math.round(W * (big ? 0.42 + Math.random() * 0.2 : 0.3 + Math.random() * 0.2));
      const hh = Math.round(H * (big ? 0.4 + Math.random() * 0.2 : 0.3 + Math.random() * 0.25));
      win.style.width = Math.max(180, Math.min(W - 8, ww)) + "px";
      win.style.height = Math.max(120, Math.min(H - 8, hh)) + "px";
      win.style.left = rnd(Math.max(1, W - Math.min(W - 8, ww))) + "px";
      win.style.top = rnd(Math.max(1, H - Math.min(H - 8, hh))) + "px";
      win.style.zIndex = String(10 + (this.z = (this.z || 0) + 1));
      win.innerHTML = `<div class="phk-bar"><span class="phk-dots"><i></i><i></i><i></i></span><span class="phk-title">${esc(pane.title || WIN_TITLE[type]())}</span><span class="phk-pid">PID ${100 + rnd(60000)}</span></div><div class="phk-body"></div>`;
      win.querySelector(".phk-body").appendChild(pane.el);
      this.desk.appendChild(win);
      requestAnimationFrame(() => win.classList.remove("phk-opening"));
      const w = { win, pane, ttl: 6000 + rnd(14000) / this.rt.speed };
      this.windows.push(w);
      this.panes.push(pane);
      if (this.rt.sound) beep(420 + rnd(300), 0.06, 0.02, "triangle");
      // Parfois une autre fenetre repasse devant / sometimes another comes to front.
      if (this.windows.length > 2 && Math.random() < 0.4) pick(this.windows).win.style.zIndex = String(10 + (this.z += 1));
    }

    closeWindow(w) {
      this.windows = this.windows.filter((x) => x !== w);
      this.panes = this.panes.filter((p) => p !== w.pane);
      w.win.classList.add("phk-closing");
      setTimeout(() => w.win.remove(), 260);
    }

    showBanner(text, ms) {
      const el = this.bannerEl;
      if (!el) return;
      const rows = F.render(text);
      const denied = /DENIED|DETECTED|LOCKDOWN|INTRUSION|BREACH/.test(text);
      el.className = "phk-banner" + (denied ? " phk-denied" : "");
      el.innerHTML = `<pre>${esc(rows.join("\n"))}</pre>`;
      // Taille : la banniere doit tenir dans la tuile / fit the tile.
      const cols = Math.max(...rows.map((r) => r.length));
      const W = this.root.clientWidth || 600;
      el.style.setProperty("--phk-bsize", Math.max(5, Math.min(22, (W * 0.88) / (cols * 0.62))) + "px");
      el.hidden = false;
      if (this.rt.sound) beep(denied ? 180 : 990, 0.35, 0.05, denied ? "sawtooth" : "sine");
      clearTimeout(this.bannerTimer);
      this.bannerTimer = setTimeout(() => { el.hidden = true; }, ms);
    }

    /* ---------- Hacker typer ---------- */
    openTyper() {
      if (this.typer) return;
      const p = this.rt.pal;
      const ov = document.createElement("div");
      ov.className = "pw-hacker phk-typer";
      ov.tabIndex = -1;
      for (const [k, v] of Object.entries({ fg: p.fg, dim: p.dim, hi: p.hi, bg: p.bg, alt: p.alt })) ov.style.setProperty("--phk-" + k, v);
      ov.innerHTML = `<pre class="phk-typer-text"></pre><div class="phk-banner" hidden></div>
        <div class="phk-typer-help">${esc(this.ctx.i18n.t("hacker.typer.help"))}</div>
        <button type="button" class="phk-typer-close" aria-label="${esc(this.ctx.i18n.t("hacker.typer.close"))}">✕</button>`;
      document.body.appendChild(ov);
      const textEl = ov.querySelector(".phk-typer-text");
      const src = C.typerText();
      let pos = 0;
      let alt = 0, caps = 0;
      const speed = this.ctx.settings.intensity === "frantic" ? 7 : this.ctx.settings.intensity === "calm" ? 2 : 4;
      const typeMore = () => {
        pos += speed;
        if (pos > src.length) pos = speed;
        const shown = src.slice(0, pos);
        const lines = shown.split("\n");
        const max = Math.max(10, Math.floor(window.innerHeight / 18));
        textEl.innerHTML = esc(lines.slice(-max).join("\n")) + '<span class="phk-cur">█</span>';
        if (this.ctx.settings.sound === true) beep(1500 + rnd(800), 0.012, 0.01);
      };
      const bannerHost = { root: ov, bannerEl: ov.querySelector(".phk-banner"), rt: this.rt };
      const banner = (t) => this.showBanner.call(bannerHost, t, 2500);
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); this.closeTyper(); return; }
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Alt") { if (++alt >= 3) { alt = 0; banner("ACCESS GRANTED"); } return; }
        if (e.key === "CapsLock") { if (++caps >= 3) { caps = 0; banner("ACCESS DENIED"); } return; }
        alt = 0; caps = 0;
        typeMore();
      };
      const onTap = (e) => {
        if (e.target.closest(".phk-typer-close")) return;
        e.preventDefault();
        typeMore();
      };
      ov.querySelector(".phk-typer-close").addEventListener("click", (e) => { e.stopPropagation(); this.closeTyper(); });
      ov.addEventListener("pointerdown", onTap);
      window.addEventListener("keydown", onKey, true);
      this.typer = { ov, onKey };
      ov.focus();
      typeMore();
    }

    closeTyper() {
      if (!this.typer) return;
      window.removeEventListener("keydown", this.typer.onKey, true);
      this.typer.ov.remove();
      this.typer = null;
    }

    onSettingsChanged(settings) {
      this.ctx.settings = settings;
      this.teardown();
      this.init();
    }

    teardown() {
      this.stop();
      clearTimeout(this.bannerTimer);
      if (this.io) this.io.disconnect();
      if (this._onVis) document.removeEventListener("visibilitychange", this._onVis);
      this.panes = [];
      this.windows = [];
      this.bannerOnly = false;
      if (this.ctx.el) this.ctx.el.innerHTML = "";
    }

    destroy() {
      this.closeTyper();
      this.teardown();
    }
  }

  HackerWidget._makePane = makePane;
  HackerWidget._palettes = PALETTES;
  window.PiBoard.registerWidget("hacker", HackerWidget);
})();
