/* Partie 1/4 : police blocs / block font */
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

/* Partie 2/4 : textes inventes / made-up texts */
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
    () => ({ prompt: "root@kali:~# ", cmd: `nxc smb ${ip().replace(/\d+$/, "0")}/24 -u ${pick(USERS)} -p '${pick(WORDS)}${rnd(99)}!' --shares`,
      out: Array.from({ length: 3 + rnd(3) }, () => `SMB  ${ip().padEnd(15)} 445  ${pick(HOSTS).padEnd(12)} ${pick(["[+] " + DOMAIN.toUpperCase() + "\\" + pick(USERS), "[*] Windows Server 2022 (signing:True)", "ADMIN$  READ", "SYSVOL  READ", "Backups READ,WRITE"])}`) }),
    () => ({ prompt: "root@kali:~# ", cmd: `ffuf -u https://${pick(WORDS)}.${DOMAIN}/FUZZ -w raft-medium-directories.txt -mc 200,301,403`,
      out: Array.from({ length: 4 + rnd(3) }, () => `${pick(["admin", "backup", "api", ".git", "uploads", "debug", "internal", "old"]).padEnd(12)} [Status: ${pick(["200", "301", "403"])}, Size: ${rnd(9000)}, Words: ${rnd(900)}]`) }),
    () => ({ prompt: "root@kali:~# ", cmd: `john --wordlist=rockyou.txt --format=NT ntds.hashes`,
      out: [`Loaded ${50 + rnd(400)} password hashes with no different salts (NT [MD4 256/256 AVX2 8x3])`, ...Array.from({ length: 2 + rnd(3) }, () => `${(pick(WORDS) + rnd(99) + "!").padEnd(18)} (${pick(USERS)})`), `${rnd(9)}g 0:00:0${rnd(9)}:${10 + rnd(49)} DONE`] }),
    () => ({ prompt: "root@kali:~# ", cmd: `sqlmap -u "https://shop.${DOMAIN}/item?id=7" --batch --dbs`,
      out: ["[INFO] testing connection to the target URL", "[INFO] GET parameter 'id' appears to be 'MySQL >= 5.0.12 AND time-based blind' injectable", "available databases [3]:", "[*] information_schema", "[*] shop", "[*] " + pick(WORDS)] }),
    () => ({ prompt: "root@kali:~# ", cmd: `gobuster dns -d ${DOMAIN} -w subdomains-top1million-5000.txt -q`,
      out: Array.from({ length: 4 }, () => `Found: ${pick(["vpn", "mail", "dev", "staging", "jenkins", "gitlab", "sso", "intranet"])}.${DOMAIN}`) }),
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

  /* Extraits de code « pentest » credibles mais inoffensifs : reconnaissance,
     analyse de sorties d'outils, cassage de hachages sur liste de mots fictive,
     squelettes de modules. Aucun n'est une attaque fonctionnelle.
     Credible but harmless "pentest" snippets. */
  const CODE = [
    { lang: "python", file: "recon.py", src: `#!/usr/bin/env python3
import asyncio, ipaddress

PORTS = [21, 22, 80, 88, 135, 389, 443, 445, 1433, 3389, 5985]

async def probe(host, port, sem):
    async with sem:
        try:
            r, w = await asyncio.wait_for(asyncio.open_connection(host, port), 1.5)
            banner = (await asyncio.wait_for(r.read(64), 1)).decode(errors="ignore")
            w.close()
            print(f"[+] {host}:{port:<5} open  {banner.strip()[:40]}")
        except Exception:
            pass

async def main(cidr):
    sem = asyncio.Semaphore(512)
    jobs = [probe(str(h), p, sem) for h in ipaddress.ip_network(cidr).hosts() for p in PORTS]
    await asyncio.gather(*jobs)

asyncio.run(main("10.13.37.0/24"))` },
    { lang: "python", file: "kerberoast_parse.py", src: `from impacket.krb5.asn1 import TGS_REP
from pyasn1.codec.der import decoder

def to_hashcat(user, realm, spn, rep):
    tkt = decoder.decode(rep, asn1Spec=TGS_REP())[0]["ticket"]
    etype = int(tkt["enc-part"]["etype"])
    cipher = bytes(tkt["enc-part"]["cipher"]).hex()
    return f"$krb5tgs\${etype}$*{user}\${realm}\${spn}*\${cipher[:32]}\${cipher[32:]}"

for spn in ["MSSQLSvc/sql01.corp.example:1433", "HTTP/intranet.corp.example"]:
    print("[*] requesting TGS for", spn)
    print(to_hashcat("svc_sql", "CORP.EXAMPLE", spn, fetch(spn))[:96] + "...")` },
    { lang: "python", file: "crack.py", src: `import hashlib, itertools, sys

target = "5f4dcc3b5aa765d61d8327deb882cf99"
rules = [str.lower, str.capitalize, lambda w: w + "2026", lambda w: w + "!"]

with open("wordlist.txt", encoding="latin-1") as fh:
    for n, word in enumerate(fh, 1):
        for rule in rules:
            cand = rule(word.strip())
            if hashlib.md5(cand.encode()).hexdigest() == target:
                print(f"\\n[+] cracked after {n} words: {cand}")
                sys.exit(0)
        if n % 100000 == 0:
            print(f"\\r[*] {n:,} words tried", end="")` },
    { lang: "bash", file: "recon.sh", src: `#!/usr/bin/env bash
set -euo pipefail
T=corp.example
mkdir -p loot/$T && cd loot/$T

subfinder -d $T -silent | anew subs.txt
cat subs.txt | dnsx -silent -a -resp | tee resolved.txt
cat subs.txt | httpx -silent -title -tech-detect -status-code > web.txt
naabu -list subs.txt -top-ports 1000 -silent | anew ports.txt
nuclei -l web.txt -severity medium,high,critical -o nuclei.txt
echo "[+] $(wc -l < subs.txt) subdomains, $(wc -l < ports.txt) open ports"` },
    { lang: "bash", file: "ad_enum.sh", src: `#!/usr/bin/env bash
DC=10.13.37.10; D=corp.example; U=jdoe

nxc smb 10.13.37.0/24 --gen-relay-list relay.txt
nxc ldap $DC -u $U -p "$PASS" --users --groups > ldap.txt
GetUserSPNs.py $D/$U:"$PASS" -dc-ip $DC -request -outputfile tgs.hash
GetNPUsers.py $D/ -usersfile users.txt -no-pass -dc-ip $DC > asrep.hash
bloodhound-python -d $D -u $U -p "$PASS" -ns $DC -c All --zip
echo "[+] collection done: $(ls *.zip)"` },
    { lang: "c", file: "xor_decode.c", src: `#include <stdio.h>
#include <string.h>

/* decode a config blob found in the sample */
static const unsigned char blob[] = {
    0x1b, 0x2e, 0x3f, 0x7a, 0x30, 0x35, 0x2e, 0x7a,
    0x34, 0x35, 0x3c, 0x7a, 0x2e, 0x32, 0x3f, 0x7a
};

int main(void) {
    unsigned char key = 0x5a, out[sizeof blob + 1];
    for (size_t i = 0; i < sizeof blob; i++)
        out[i] = blob[i] ^ key;
    out[sizeof blob] = 0;
    printf("[+] key 0x%02x -> \\"%s\\"\\n", key, out);
    return 0;
}` },
    { lang: "go", file: "portscan.go", src: `package main

import (
    "fmt"
    "net"
    "sync"
    "time"
)

func main() {
    var wg sync.WaitGroup
    sem := make(chan struct{}, 1024)
    for p := 1; p <= 65535; p++ {
        wg.Add(1); sem <- struct{}{}
        go func(port int) {
            defer wg.Done(); defer func() { <-sem }()
            c, err := net.DialTimeout("tcp", fmt.Sprintf("10.13.37.20:%d", port), 800*time.Millisecond)
            if err == nil { fmt.Printf("[+] %d/tcp open\\n", port); c.Close() }
        }(p)
    }
    wg.Wait()
}` },
    { lang: "rust", file: "ntlm.rs", src: `use md4::{Digest, Md4};

fn nt_hash(password: &str) -> String {
    let utf16: Vec<u8> = password.encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    hex::encode(Md4::digest(&utf16))
}

fn main() {
    let target = "8846f7eaee8fb117ad06bdd830b7586c";
    for word in include_str!("wordlist.txt").lines() {
        if nt_hash(word) == target {
            println!("[+] NT hash match: {word}");
            break;
        }
    }
}` },
    { lang: "ruby", file: "auxiliary_check.rb", src: `class MetasploitModule < Msf::Auxiliary
  include Msf::Exploit::Remote::HttpClient
  include Msf::Auxiliary::Scanner

  def initialize(info = {})
    super(update_info(info,
      'Name'        => 'Example Appliance Version Scanner',
      'Description' => 'Reports the firmware version exposed by the login page.',
      'License'     => MSF_LICENSE))
    register_options([Opt::RPORT(443), OptBool.new('SSL', [true, 'Use TLS', true])])
  end

  def run_host(ip)
    res = send_request_cgi('uri' => '/login', 'method' => 'GET')
    return unless res && res.body =~ /fw-(\\d+\\.\\d+\\.\\d+)/
    print_good("#{ip} - firmware #{$1}")
    report_note(host: ip, type: 'appliance.version', data: $1)
  end
end` },
    { lang: "lua", file: "http-banner.nse", src: `local http = require "http"
local shortport = require "shortport"
local stdnse = require "stdnse"

description = [[Grabs the Server header and page title.]]
categories = {"discovery", "safe"}

portrule = shortport.http

action = function(host, port)
  local r = http.get(host, port, "/")
  if not r or not r.status then return nil end
  local title = r.body and r.body:match("<title>(.-)</title>") or "-"
  return stdnse.format_output(true, {
    "status: " .. r.status,
    "server: " .. (r.header["server"] or "?"),
    "title:  " .. title })
end` },
    { lang: "asm", file: "decoder.asm", src: `; x86-64 -- XOR string decoder (NASM)
section .data
    msg  db 0x32,0x3f,0x36,0x36,0x35,0x76,0x7a,0x2d,0x35,0x28,0x36,0x3e,0x5a
    len  equ $ - msg
section .text
global _start
_start:
    xor  rcx, rcx
.loop:
    xor  byte [msg + rcx], 0x5a
    inc  rcx
    cmp  rcx, len
    jne  .loop
    mov  rax, 1          ; sys_write
    mov  rdi, 1
    lea  rsi, [msg]
    mov  rdx, len
    syscall
    mov  rax, 60         ; sys_exit
    xor  rdi, rdi
    syscall` },
    { lang: "powershell", file: "Find-Kerberoastable.ps1", src: `# audit: comptes de service avec SPN et mot de passe ancien
Get-ADUser -LDAPFilter "(&(servicePrincipalName=*)(!(samAccountName=krbtgt)))" \`
    -Properties servicePrincipalName, pwdLastSet, adminCount |
  Select-Object SamAccountName, adminCount,
    @{ n = 'PwdAgeDays'; e = { ((Get-Date) - [datetime]::FromFileTime($_.pwdLastSet)).Days } },
    @{ n = 'SPN'; e = { $_.servicePrincipalName -join ';' } } |
  Sort-Object PwdAgeDays -Descending |
  Format-Table -AutoSize` },
    { lang: "javascript", file: "xss_probe.js", src: `// collect reflected parameters on the in-scope app
const scope = "https://app.corp.example";
const marker = "pb" + Math.random().toString(36).slice(2, 8);

for (const path of ["/search", "/profile", "/help"]) {
  for (const p of ["q", "id", "redirect", "lang"]) {
    const url = \`\${scope}\${path}?\${p}=\${marker}\`;
    const body = await (await fetch(url)).text();
    if (body.includes(marker)) {
      const ctx = body.slice(body.indexOf(marker) - 30, body.indexOf(marker) + 30);
      console.log("[reflected]", path, p, JSON.stringify(ctx));
    }
  }
}` },
    { lang: "sql", file: "sqlmap_dump.sql", src: `-- sqlmap -u "https://shop.corp.example/item?id=7" --dbms=mysql --dump -T users
-- [INFO] the back-end DBMS is MySQL >= 8.0
-- [INFO] fetching columns for table 'users' in database 'shop'
SELECT id, email, role, password_hash
FROM shop.users
WHERE role IN ('admin', 'support')
ORDER BY last_login DESC
LIMIT 25;
-- [INFO] table 'shop.users' dumped to CSV file
-- [INFO] 25 entries, hashes recognised as bcrypt (\$2y\$)` }
  ];
  const CODE_LANGS = ["python", "bash", "c", "go", "rust", "ruby", "lua", "asm", "powershell", "javascript", "sql"];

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
    const code = CODE.filter((c) => c.lang !== "powershell").sort(() => Math.random() - 0.5);
    for (const c of code) {
      parts.push(c.src);
      const t = pick(TERMINAL)();
      parts.push(t.prompt + t.cmd + "\n" + t.out.join("\n"));
    }
    return parts.join("\n\n") + "\n\n";
  }

  window.PiBoardHackerCorpus = { rnd, pick, hex, HEX, ip, port, HOSTS, USERS, PROCS, WORDS, TERMINAL, CODE, CODE_LANGS, TITLES, BANNERS, TASKS, CITIES, SHA, typerText };
})();

/* Partie 3/4 : composants / components (1.190.0)

   Chaque composant est une petite fenetre de l'ecran de hacker. Il se
   decrit par un type (catalogue ci-dessous) et des options. Un composant
   rend un objet { el, step(dt), stop() } :
     - mode « anime » : step(dt) est appele par la boucle de la tuile, et
       chaque composant n'avance qu'a SA cadence (Lente, Normale, Vive),
       toujours moderee -- au plus quelques lignes par seconde ;
     - mode « statique » : le contenu est tire une fois a la creation,
       fige, et step() ne fait rien. Il est retire a chaque affichage de
       la tuile.

   TOUT EST INVENTE : outils cyber connus (Wireshark, Nmap, Metasploit,
   Hashcat, BloodHound, Mimikatz/Rubeus, Burp, Splunk, Snort, Shodan,
   Aircrack-ng, htop...) IMITES par du texte. Rien n'est lance, rien de
   la machine n'est lu.

   Each component is a small window. Animated: advances at ITS pace,
   always moderate. Static: drawn once, frozen, redrawn at each display.
   Everything is made up: well-known cyber tools IMITATED as text. */
(function () {
  "use strict";
  const C = window.PiBoardHackerCorpus;
  const F = window.PiBoardBlockFont;
  const { rnd, pick } = C;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const span = (cls, t) => `<span class="${cls}">${esc(t)}</span>`;
  const pad = (s, n) => String(s).padEnd(n).slice(0, n);
  const lpad = (s, n) => String(s).padStart(n).slice(-n);
  const now = () => new Date();
  const hms = (d) => (d || now()).toTimeString().slice(0, 8);

  /* Cadences : lignes (ou evenements) par seconde, et caracteres par
     seconde pour ce qui se tape. Volontairement moderees.
     Paces: lines (or events) per second, and characters per second for
     what is typed. Deliberately moderate. */
  const PACE = {
    slow: { lines: 0.5, chars: 10, frame: 1 / 6 },
    normal: { lines: 1, chars: 18, frame: 1 / 3 },
    fast: { lines: 2.5, chars: 30, frame: 1 }
  };
  const paceOf = (c) => PACE[c.speed] || PACE.normal;

  /* ---------- Donnees inventees supplementaires / extra made-up data ---------- */
  const PROTO = {
    tcp: () => ({ p: "TCP", info: `${C.port()} → ${40000 + rnd(20000)} [${pick(["SYN", "SYN, ACK", "ACK", "PSH, ACK", "FIN, ACK", "RST"])}] Seq=${rnd(9e5)} Win=${pick([64240, 65535, 502, 1024])}`, cls: "pw-tcp" }),
    dns: () => ({ p: "DNS", info: `Standard query ${pick(["", "response "])}0x${C.hex(4)} ${pick(["A", "AAAA", "TXT", "SRV", "PTR"])} ${pick(["_ldap._tcp.dc._msdcs", "update", "cdn", "login", "vault"])}.${pick(["nexus.corp.example", "zion.example"])}`, cls: "pw-dns" }),
    http: () => ({ p: "HTTP", info: `${pick(["GET", "POST", "PUT"])} /${pick(["api/v2/login", "admin", "wp-login.php", "upload", "graphql", ".git/config"])} HTTP/1.1`, cls: "pw-http" }),
    tls: () => ({ p: "TLSv1.3", info: pick(["Client Hello", "Server Hello, Change Cipher Spec", "Application Data", "Encrypted Alert"]), cls: "pw-tls" }),
    smb: () => ({ p: "SMB2", info: `${pick(["Negotiate Protocol", "Session Setup", "Tree Connect", "Create Request File", "Read Response"])} ${pick(["\\\\IPC$", "\\\\SYSVOL", "\\\\ADMIN$", "\\\\C$"])}`, cls: "pw-smb" }),
    krb: () => ({ p: "KRB5", info: `${pick(["AS-REQ", "AS-REP", "TGS-REQ", "TGS-REP", "KRB Error: KRB5KDC_ERR_PREAUTH_REQUIRED"])} ${pick(C.USERS)}`, cls: "pw-krb" }),
    ldap: () => ({ p: "LDAP", info: `${pick(["bindRequest", "searchRequest", "searchResEntry"])}(${rnd(99)}) "${pick(["CN=Users", "CN=Domain Admins", "OU=Tier0"])},DC=corp,DC=example"`, cls: "pw-ldap" }),
    arp: () => ({ p: "ARP", info: `Who has ${C.ip()}? Tell ${C.ip()}`, cls: "pw-arp" })
  };
  const SIEM_RULES = ["Brute force detected", "Impossible travel", "Kerberoasting activity", "DCSync attempt", "New admin account created", "PowerShell encoded command", "Suspicious LSASS access", "Mass file encryption", "Outbound beacon detected", "Golden ticket suspected", "Port scan from internal host", "MFA fatigue attack", "Privilege escalation", "Pass-the-hash", "Malware hash match"];
  const SNORT = ["ET SCAN Nmap Scripting Engine User-Agent", "ET EXPLOIT Possible Log4j RCE", "ET POLICY SMBv1 Session Setup", "GPL ATTACK_RESPONSE id check returned root", "ET TROJAN Cobalt Strike Beacon", "ET WEB_SERVER SQL Injection Attempt", "ET DNS Query to .onion proxy domain", "ET HUNTING Suspicious PowerShell in HTTP"];
  const CVE_VENDORS = ["Exchange Server", "FortiOS", "Ivanti Connect Secure", "Apache Struts", "OpenSSH", "Citrix NetScaler", "Windows Kerberos", "VMware vCenter", "Confluence", "PAN-OS", "Jenkins", "GitLab", "Linux kernel", "Chrome V8", "SharePoint"];
  const CVE_KINDS = ["Remote Code Execution", "Privilege Escalation", "Authentication Bypass", "Path Traversal", "Heap Overflow", "SSRF", "Deserialization", "Use-After-Free", "SQL Injection", "Info Disclosure"];
  const SSIDS = ["FreeWifi_secure", "Livebox-7A3F", "SFR_9C2E", "CORP-GUEST", "AndroidAP", "Bbox-41D0", "NEXUS-IOT", "DIRECT-HP-Print", "eduroam", "Hidden-5G"];
  const ZONES = [["TOULOUSE", 1], ["LONDON", 0], ["NEW YORK", -5], ["LOS ANGELES", -8], ["MOSCOW", 3], ["DUBAI", 4], ["MUMBAI", 5.5], ["SINGAPORE", 8], ["TOKYO", 9], ["SYDNEY", 11], ["SAO PAULO", -3], ["REYKJAVIK", 0]];
  const MSF_MODULES = ["exploit/windows/smb/ms17_010_eternalblue", "auxiliary/scanner/smb/smb_version", "exploit/multi/http/log4shell_header_injection", "post/windows/gather/credentials/credential_collector", "auxiliary/gather/kerberos_enumusers", "exploit/linux/http/fortinet_authentication_bypass", "post/multi/manage/shell_to_meterpreter"];
  const HASHMODES = { ntlm: ["1000", "NTLM"], tgs: ["13100", "Kerberos 5, etype 23, TGS-REP"], asrep: ["18200", "Kerberos 5, etype 23, AS-REP"], sha256: ["1400", "SHA2-256"], bcrypt: ["3200", "bcrypt $2*$, Blowfish (Unix)"], wpa: ["22000", "WPA-PBKDF2-PMKID+EAPOL"] };

  /* ---------- Briques communes / shared building blocks ---------- */

  // Texte qui defile ligne a ligne / line-by-line stream.
  function stream(c, o) {
    const el = document.createElement("pre");
    el.className = "phk-text " + (o.cls || "");
    let lines = [];
    let acc = 0;
    const rows = () => Math.max(3, Math.floor((el.clientHeight || 200) / 14) - (o.header ? 1 : 0));
    const render = () => {
      const keep = rows();
      if (lines.length > keep * 3) lines = lines.slice(-keep * 2);
      el.innerHTML = (o.header ? `<span class="phk-hd">${o.header()}</span>\n` : "") + lines.slice(-keep).join("\n");
    };
    const fill = () => { for (let i = 0; i < 60; i++) lines.push(o.line(i)); render(); };
    if (c.mode === "static") fill();
    else { for (let i = 0; i < (o.prefill || 4); i++) lines.push(o.line(i)); render(); }
    let n = lines.length;
    return {
      el,
      step(dt) {
        if (c.mode === "static") return;
        acc += dt * paceOf(c).lines * (o.rate || 1) / 1000;
        if (acc < 1) return;
        const k = Math.min(3, Math.floor(acc));
        acc -= k;
        for (let i = 0; i < k; i++) lines.push(o.line(n++));
        render();
      }
    };
  }

  // Ce qui se tape caractere par caractere / typed character by character.
  function typer(c, o) {
    const el = document.createElement("pre");
    el.className = "phk-text " + (o.cls || "");
    let done = [];
    let cur = o.next();
    let pos = 0;
    let wait = 0;
    let acc = 0;
    const rows = () => Math.max(3, Math.floor((el.clientHeight || 200) / 14));
    const render = (cursor) => {
      const keep = rows();
      if (done.length > keep * 3) done = done.slice(-keep * 2);
      const live = cur ? o.live(cur, pos) + (cursor ? '<span class="phk-cur">█</span>' : "") : "";
      const shown = done.slice(-(keep - 1));
      el.innerHTML = shown.join("\n") + (shown.length ? "\n" : "") + live;
    };
    const finish = () => { done.push(...o.finish(cur)); cur = o.next(); pos = 0; };
    if (c.mode === "static") {
      for (let i = 0; i < 14; i++) finish();
      pos = Math.floor(o.len(cur) * 0.4);
      render(false);
    } else render(true);
    return {
      el,
      step(dt) {
        if (c.mode === "static") return;
        if (wait > 0) { wait -= dt; return; }
        acc += dt * paceOf(c).chars / 1000;
        if (acc < 1) return;
        const k = Math.floor(acc);
        acc -= k;
        pos += k;
        if (pos >= o.len(cur)) { finish(); wait = 900 + rnd(1600) / (paceOf(c).lines); }
        render(true);
      }
    };
  }

  // Panneau canvas, image par image a cadence moderee / canvas pane.
  function canvasPane(c, cls, draw) {
    const el = document.createElement("div");
    el.className = "phk-canvas " + cls;
    const cv = document.createElement("canvas");
    el.appendChild(cv);
    const g = cv.getContext && cv.getContext("2d");
    let w = 0, h = 0, acc = 1e9, t = 0, drawn = false;
    const period = 1000 / Math.min(12, Math.max(2, 12 * paceOf(c).frame * 3)); // 4 a 12 images/s
    const frame = (dt) => {
      if (!g) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = el.clientWidth, ch = el.clientHeight;
      if (!cw || !ch) return;
      if (cw !== w || ch !== h) { w = cw; h = ch; cv.width = cw * dpr; cv.height = ch * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); if (draw.resize) draw.resize(w, h); drawn = false; }
      draw.frame(g, w, h, dt, t);
      drawn = true;
    };
    return {
      el,
      step(dt) {
        if (c.mode === "static") { if (!drawn) { t = 5000 + rnd(20000); frame(16); } return; }
        acc += dt; t += dt;
        if (acc < period) return;
        const d = Math.min(acc, 500); acc = 0;
        frame(d);
      }
    };
  }

  // Panneau HTML redessine a cadence / HTML pane redrawn at a pace.
  function htmlPane(c, cls, draw, periodMs) {
    const el = document.createElement("div");
    el.className = "phk-html " + cls;
    let acc = 1e9;
    let first = true;
    const state = {};
    return {
      el,
      step(dt) {
        if (c.mode === "static") { if (first) { draw(el, state, true); first = false; } return; }
        acc += dt;
        const p = (periodMs || 1000) / Math.max(0.4, paceOf(c).lines);
        if (acc < p && !first) return;
        acc = 0; first = false;
        draw(el, state, false);
      }
    };
  }

  const sev = () => pick(["low", "low", "medium", "medium", "high", "critical"]);
  const sevSpan = (s) => `<span class="phk-sev phk-sev-${s}">${s.toUpperCase().padEnd(8)}</span>`;

  /* ---------- Catalogue des composants / component catalogue ----------
     cat : famille dans la fenetre « Ajouter » ; w/h : taille par defaut
     (cases de 48) ; opts : options propres, decrites pour la fenetre de
     reglages du composant ; make(c) : fabrique.
     cat: family in the "Add" window; w/h: default size (48-grid);
     opts: own options for the component's settings window. */
  const TYPES = {};
  const def = (id, d) => { TYPES[id] = Object.assign({ id }, d); };

  /* --- Terminaux --- */
  def("terminal", {
    cat: "term", w: 18, h: 14,
    opts: [{ k: "shell", type: "select", def: "mix", values: ["mix", "kali", "bash", "python", "azure", "powershell"] }],
    title: (c) => (c.o.shell === "powershell" ? "Windows PowerShell" : (pick(["root@", "admin@", "ghost@"]) + pick(C.HOSTS).toLowerCase() + ": ~")),
    make(c) {
      const want = c.o.shell || "mix";
      const ok = (t) => (want === "mix" && (!/PS /.test(t.prompt) || Math.random() < 0.15))
        || (want === "powershell" && /PS /.test(t.prompt)) || (want === "bash" && t.prompt === "$ ")
        || (want === "azure" && /^az |kubectl/.test(t.cmd)) || (want === "kali" && /kali|msf/.test(t.prompt))
        || (want === "python" && /^>>>|python3/.test(t.prompt + t.cmd));
      const next = () => { for (let i = 0; i < 40; i++) { const t = pick(C.TERMINAL)(); if (ok(t)) return t; } return pick(C.TERMINAL)(); };
      return typer(c, {
        cls: "phk-term", next, len: (t) => t.cmd.length,
        live: (t, p) => span("phk-p", t.prompt) + esc(t.cmd.slice(0, p)),
        finish: (t) => [span("phk-p", t.prompt) + esc(t.cmd), ...t.out.map((x) => span("phk-o", x))]
      });
    }
  });
  const KW = /\b(def|import|class|end|local|then|nil|require|mov|xor|inc|cmp|jne|syscall|section|global|use|async|from|for|in|return|with|as|function|async|await|const|let|var|if|else|while|foreach|static|int|void|uint32_t|fn|mut|package|func|range|SELECT|FROM|JOIN|WHERE|AND|ORDER|BY|LIMIT|resource|true|false|True|False|null|None|set|done|do|echo)\b/g;
  const hl = (line) => esc(line).replace(/(&quot;[^&]*&quot;|'[^']*')/g, '<span class="phk-s">$1</span>').replace(KW, '<span class="phk-k">$1</span>').replace(/(#[^\n]*|\/\/[^\n]*)$/, '<span class="phk-c">$1</span>');
  def("code", {
    cat: "term", w: 18, h: 16,
    opts: [{ k: "lang", type: "select", def: "mix", values: ["mix"].concat(C.CODE_LANGS) }],
    title: (c) => { const l = c.o.lang && c.o.lang !== "mix" ? c.o.lang : null; const pool = C.CODE.filter((x) => !l || x.lang === l); return (pick(pool.length ? pool : C.CODE)).file; },
    make(c) {
      /* « Mélange » : PowerShell reste rare (peu utilisé en vrai pentest).
         "Mix": PowerShell stays rare. */
      const mix = !c.o.lang || c.o.lang === "mix";
      const pool = C.CODE.filter((x) => (mix ? (x.lang !== "powershell" || Math.random() < 0.15) : x.lang === c.o.lang));
      let ln = 0;
      const next = () => { const s = pick(pool.length ? pool : C.CODE).src.split("\n"); return { lines: s, i: 0 }; };
      // Le « courant » est une ligne de code / the current item is one line.
      let blk = next();
      const nextLine = () => {
        if (blk.i >= blk.lines.length) { blk = next(); ln = 0; return { t: "", end: true }; }
        return { t: blk.lines[blk.i++] };
      };
      return typer(c, {
        cls: "phk-code", next: nextLine, len: (x) => Math.max(1, x.t.length),
        live: (x, p) => span("phk-ln", lpad(ln + 1, 3)) + " " + hl(x.t.slice(0, p)),
        finish: (x) => { ln++; return [span("phk-ln", lpad(ln, 3)) + " " + hl(x.t)]; }
      });
    }
  });
  def("hexdump", {
    cat: "term", w: 16, h: 12,
    title: () => `hexdump — ${pick(["ntds.dit", "SAM", "core.dump", "firmware.bin", "memory.raw", "lsass.dmp"])}`,
    make(c) {
      let off = rnd(0xffff) * 16;
      return stream(c, {
        cls: "phk-hex", rate: 3,
        line: () => {
          const b = Array.from({ length: 16 }, () => rnd(256));
          const l = span("phk-ln", off.toString(16).padStart(8, "0")) + "  " + b.map((x) => x.toString(16).padStart(2, "0")).join(" ") + "  " + span("phk-o", "|" + b.map((x) => (x > 32 && x < 127 ? String.fromCharCode(x) : ".")).join("") + "|");
          off += 16;
          return l;
        }
      });
    }
  });
  def("tcpdump", {
    cat: "net", w: 20, h: 10,
    title: () => "tcpdump -i eth0 -nn",
    make(c) {
      return stream(c, {
        cls: "phk-tcpdump", rate: 1.5,
        line: () => `${span("phk-ln", hms() + "." + String(rnd(999999)).padStart(6, "0"))} IP ${C.ip()}.${C.port()} > ${C.ip()}.${40000 + rnd(9999)}: ${pick(["Flags [S]", "Flags [P.]", "Flags [.]", "UDP", "Flags [F.]"])}, length ${rnd(1500)}`
      });
    }
  });

  /* --- Reseau --- */
  def("wireshark", {
    cat: "net", w: 24, h: 14,
    opts: [{ k: "proto", type: "select", def: "all", values: ["all", "tcp", "dns", "http", "tls", "smb", "krb", "ldap"] }],
    title: (c) => `Wireshark · ${pick(["eth0", "Ethernet 2", "Wi-Fi", "tun0"])}${c.o.proto && c.o.proto !== "all" ? " · " + c.o.proto : ""}`,
    make(c) {
      let no = 1 + rnd(90000);
      let t0 = Math.random() * 400;
      const protos = Object.keys(PROTO);
      return stream(c, {
        cls: "phk-wire", rate: 2,
        header: () => span("phk-hd2", `${pad("No.", 7)}${pad("Time", 11)}${pad("Source", 16)}${pad("Destination", 16)}${pad("Proto", 8)}Info`),
        line: () => {
          const p = PROTO[c.o.proto && c.o.proto !== "all" ? c.o.proto : pick(protos)]();
          t0 += Math.random() * 0.3;
          return `<span class="${p.cls}">${pad(no++, 7)}${pad(t0.toFixed(6), 11)}${pad(C.ip(), 16)}${pad(C.ip(), 16)}${pad(p.p, 8)}${esc(p.info)}</span>`;
        }
      });
    }
  });
  def("nmap", {
    cat: "net", w: 18, h: 14,
    opts: [{ k: "target", type: "text", def: "" }],
    title: () => "Nmap 7.95 — scan",
    make(c) {
      const target = String(c.o.target || "").trim() || C.ip().replace(/\d+$/, "0") + "/24";
      let host = null;
      const SERV = [["22/tcp", "ssh", "OpenSSH 9.6"], ["53/tcp", "domain", "Microsoft DNS"], ["80/tcp", "http", "nginx 1.27"], ["88/tcp", "kerberos-sec", "Microsoft Kerberos"], ["135/tcp", "msrpc", "Microsoft RPC"], ["389/tcp", "ldap", "Active Directory LDAP"], ["443/tcp", "https", "Microsoft IIS 10.0"], ["445/tcp", "microsoft-ds", "SMBv3"], ["1433/tcp", "ms-sql-s", "SQL Server 2022"], ["3389/tcp", "ms-wbt-server", "Microsoft Terminal Services"], ["5985/tcp", "wsman", "WinRM"], ["8080/tcp", "http-proxy", "Jetty 12"]];
      return stream(c, {
        cls: "phk-nmap", rate: 1,
        header: () => span("phk-hd2", `nmap -sS -sV -T4 ${esc(target)}`),
        line: () => {
          if (!host || Math.random() < 0.18) {
            host = C.ip();
            return span("phk-k", `Nmap scan report for ${pick(C.HOSTS).toLowerCase()}.corp.example (${host})`) + "\n" + span("phk-o", "PORT      STATE SERVICE        VERSION");
          }
          const s = pick(SERV);
          const st = pick(["open", "open", "open", "filtered"]);
          return `${pad(s[0], 10)}${st === "open" ? span("phk-ok", pad(st, 6)) : span("phk-dim", pad(st, 6))}${pad(s[1], 15)}${esc(s[2])}`;
        }
      });
    }
  });
  def("shodan", {
    cat: "net", w: 18, h: 14,
    opts: [{ k: "query", type: "text", def: "" }],
    title: () => "SHODAN — search",
    make(c) {
      const q = String(c.o.query || "").trim() || pick(['port:3389 country:"FR"', "product:\"MikroTik\"", 'http.title:"Login" org:"Example"', "vuln:CVE-2024-3400", "has_screenshot:true port:5900"]);
      return stream(c, {
        cls: "phk-shodan", rate: 0.5, prefill: 2,
        header: () => span("phk-hd2", "Query: " + esc(q) + "   Results: " + (1000 + rnd(90000)).toLocaleString("en-US")),
        line: () => [
          span("phk-k", C.ip()) + "  " + span("phk-o", pick(["OVH SAS", "Example Telecom", "Hetzner Online", "Free SAS", "Amazon.com"]) + " · " + pick(["France", "Germany", "Netherlands", "United States"])),
          `  ${pick(["HTTP/1.1 200 OK", "SSH-2.0-OpenSSH_8.2p1", "RFB 003.008", "220 FTP server ready", "HTTP/1.1 401 Unauthorized"])}  ${span("phk-dim", "port " + C.port())}`,
          "  " + (Math.random() < 0.4 ? span("phk-bad", "⚠ Vulns: CVE-20" + (19 + rnd(7)) + "-" + (1000 + rnd(48000))) : span("phk-dim", "Last seen " + (1 + rnd(28)) + " days ago"))
        ].join("\n")
      });
    }
  });
  def("aircrack", {
    cat: "net", w: 22, h: 12,
    title: () => "airodump-ng wlan0mon",
    make(c) {
      return htmlPane(c, "phk-air", (el, st) => {
        if (!st.nets) st.nets = SSIDS.slice().sort(() => Math.random() - 0.5).slice(0, 6 + rnd(4)).map((s) => ({ s, b: Array.from({ length: 6 }, () => C.HEX(2)).join(":"), pwr: -30 - rnd(60), ch: 1 + rnd(13), beacons: rnd(900), data: rnd(300), enc: pick(["WPA2", "WPA2", "WPA3", "WEP", "OPN"]) }));
        st.tick = (st.tick || 0) + 1;
        for (const n of st.nets) { n.beacons += rnd(12); n.data += rnd(5); n.pwr = Math.max(-95, Math.min(-20, n.pwr + rnd(5) - 2)); }
        const hs = st.tick > 6 && st.nets[0];
        el.innerHTML = `<pre class="phk-text">${span("phk-hd2", ` CH ${lpad(st.nets[st.tick % st.nets.length].ch, 2)} ][ Elapsed: ${st.tick * 2} s ][ ${hs ? "WPA handshake: " + hs.b : ""}`)}\n\n${span("phk-o", ` BSSID              PWR  Beacons  #Data  CH  ENC   ESSID`)}\n` +
          st.nets.map((n) => ` ${n.b}  ${lpad(n.pwr, 3)}  ${lpad(n.beacons, 7)}  ${lpad(n.data, 5)}  ${lpad(n.ch, 2)}  ${pad(n.enc, 5)} ${esc(n.s)}`).join("\n") + "</pre>";
      }, 2000);
    }
  });
  def("topology", {
    cat: "net", w: 18, h: 14,
    title: () => "NETWORK TOPOLOGY",
    make(c) {
      let nodes = [], links = [], pkts = [];
      return canvasPane(c, "phk-topo", {
        resize(w, h) {
          const n = 9 + rnd(6);
          nodes = Array.from({ length: n }, (_, i) => ({ x: 20 + Math.random() * (w - 40), y: 18 + Math.random() * (h - 36), name: i === 0 ? "GW" : pick(C.HOSTS).split("-")[0], hot: false }));
          links = [];
          nodes.forEach((a, i) => { if (i) links.push([i, rnd(i)]); if (i > 2 && Math.random() < 0.3) links.push([i, rnd(i)]); });
        },
        frame(g, w, h, dt) {
          g.clearRect(0, 0, w, h);
          g.strokeStyle = c.pal.dim; g.lineWidth = 1;
          for (const [a, b] of links) { g.beginPath(); g.moveTo(nodes[a].x, nodes[a].y); g.lineTo(nodes[b].x, nodes[b].y); g.stroke(); }
          if (Math.random() < 0.15 * paceOf(c).lines) { const l = pick(links); pkts.push({ l, p: 0, r: Math.random() < 0.5 }); }
          pkts = pkts.filter((k) => (k.p += dt / 1500) < 1);
          g.fillStyle = c.pal.hi;
          for (const k of pkts) { const [a, b] = k.r ? [k.l[1], k.l[0]] : k.l; g.beginPath(); g.arc(nodes[a].x + (nodes[b].x - nodes[a].x) * k.p, nodes[a].y + (nodes[b].y - nodes[a].y) * k.p, 2.2, 0, 7); g.fill(); }
          g.font = "9px monospace";
          for (const n of nodes) {
            if (Math.random() < 0.004) n.hot = !n.hot;
            g.fillStyle = n.hot ? c.pal.alt : c.pal.fg;
            g.fillRect(n.x - 4, n.y - 4, 8, 8);
            g.fillText(n.name, n.x + 6, n.y - 5);
          }
        }
      });
    }
  });

  /* --- Attaque / offensive (imitations) --- */
  def("metasploit", {
    cat: "attack", w: 20, h: 14,
    title: () => "msfconsole",
    make(c) {
      const next = () => {
        const m = pick(MSF_MODULES);
        const r = C.ip();
        return pick([
          { prompt: "msf6 > ", cmd: "use " + m, out: [`[*] Using configured payload ${pick(["windows/x64/meterpreter/reverse_https", "linux/x64/shell_reverse_tcp", "cmd/unix/reverse_bash"])}`] },
          { prompt: `msf6 ${m.split("/")[0]}(${m.split("/").pop()}) > `, cmd: "set RHOSTS " + r, out: ["RHOSTS => " + r] },
          { prompt: `msf6 ${m.split("/")[0]}(${m.split("/").pop()}) > `, cmd: "run", out: [`[*] Started reverse TCP handler on ${C.ip()}:${4000 + rnd(999)}`, `[*] ${r}:${C.port()} - Sending stage (${rnd(90000) + 100000} bytes)`, `[+] Meterpreter session ${1 + rnd(9)} opened (${C.ip()} -> ${r})`] },
          { prompt: "meterpreter > ", cmd: pick(["sysinfo", "getuid", "hashdump", "ps"]), out: [`Computer        : ${pick(C.HOSTS)}`, `OS              : Windows Server 2022 (10.0 Build 20348)`, `Meterpreter     : x64/windows`] },
          { prompt: "msf6 > ", cmd: "sessions -l", out: ["Active sessions", "===============", ...Array.from({ length: 2 + rnd(3) }, (_, i) => `  ${i + 1}   meterpreter x64/windows  ${pick(["NT AUTHORITY\\SYSTEM", "CORP\\" + pick(C.USERS)])} @ ${pick(C.HOSTS)}  ${C.ip()}`)] }
        ]);
      };
      return typer(c, {
        cls: "phk-msf", next, len: (t) => t.cmd.length,
        live: (t, p) => span("phk-p", t.prompt) + esc(t.cmd.slice(0, p)),
        finish: (t) => [span("phk-p", t.prompt) + esc(t.cmd), ...t.out.map((x) => (/^\[\+\]/.test(x) ? span("phk-ok", x) : span("phk-o", x)))]
      });
    }
  });
  def("hashcat", {
    cat: "attack", w: 18, h: 14,
    opts: [{ k: "hash", type: "select", def: "tgs", values: Object.keys(HASHMODES) }],
    title: () => "hashcat",
    make(c) {
      const [m, name] = HASHMODES[c.o.hash] || HASHMODES.tgs;
      return htmlPane(c, "phk-hashcat", (el, st, stat) => {
        if (!st.total) { st.total = 4 + rnd(12); st.rec = stat ? rnd(st.total) : 0; st.prog = stat ? Math.random() : 0; st.cracked = []; st.t = 0; }
        st.t++;
        if (!stat) { st.prog = Math.min(1, st.prog + 0.004 + Math.random() * 0.01); if (Math.random() < 0.12 && st.rec < st.total) { st.rec++; st.cracked.push(`${C.hex(10)}…:${pick(["Summer2026!", "Welcome1", "P@ssw0rd!", "Toulouse31", "Azerty123", "Admin!2026"])}`); } if (st.prog >= 1) { st.prog = 0; st.rec = 0; st.cracked = []; } }
        const bar = Math.round(st.prog * 30);
        el.innerHTML = `<pre class="phk-text">${st.cracked.slice(-4).map((x) => span("phk-ok", x)).join("\n")}${st.cracked.length ? "\n\n" : ""}` +
          `Session..........: hashcat\nStatus...........: ${span("phk-k", st.prog >= 0.999 ? "Exhausted" : "Running")}\nHash.Mode........: ${m} (${esc(name)})\nHash.Target......: ${pick(["kerberoast.txt", "ntds.hashes", "capture.hc22000", "dump.txt"])}\n` +
          `Speed.#1.........: ${(200 + Math.random() * 3000).toFixed(1)} MH/s (${(40 + rnd(50))}.${rnd(99)}ms)\nRecovered........: ${st.rec}/${st.total} (${Math.round((st.rec / st.total) * 100)}%) Digests\n` +
          `Progress.........: ${(st.prog * 14344384).toFixed(0)}/14344384 (${(st.prog * 100).toFixed(2)}%)\n[${"█".repeat(bar)}${"░".repeat(30 - bar)}]\nHardware.Mon.#1..: Temp: ${55 + rnd(25)}c Fan: ${40 + rnd(50)}% Util: ${80 + rnd(20)}%</pre>`;
      }, 1500);
    }
  });
  def("kerberos", {
    cat: "attack", w: 20, h: 14,
    opts: [{ k: "tool", type: "select", def: "mix", values: ["mix", "mimikatz", "rubeus"] }],
    title: (c) => (c.o.tool === "rubeus" ? "Rubeus.exe" : c.o.tool === "mimikatz" ? "mimikatz 2.2.0 x64" : "Kerberos toolkit"),
    make(c) {
      const next = () => {
        const tool = c.o.tool && c.o.tool !== "mix" ? c.o.tool : pick(["mimikatz", "rubeus"]);
        const u = pick(C.USERS);
        if (tool === "mimikatz") return pick([
          { prompt: "mimikatz # ", cmd: "privilege::debug", out: ["Privilege '20' OK"] },
          { prompt: "mimikatz # ", cmd: "sekurlsa::logonpasswords", out: [`Authentication Id : 0 ; ${rnd(999999)} (00000000:${C.hex(8)})`, `User Name         : ${u}`, `Domain            : CORP`, `Logon Server      : ${pick(C.HOSTS)}`, `         * NTLM     : ${C.hex(32)}`, `         * SHA1     : ${C.hex(40)}`] },
          { prompt: "mimikatz # ", cmd: `lsadump::dcsync /domain:corp.example /user:${pick(["krbtgt", u])}`, out: [`[DC] 'corp.example' will be the domain`, `[DC] '${pick(C.HOSTS)}.corp.example' will be the DC server`, `Hash NTLM: ${C.hex(32)}`] },
          { prompt: "mimikatz # ", cmd: "kerberos::list", out: [`[00000000] - 0x00000012 - aes256_cts_hmac_sha1`, `   Server Name       : krbtgt/CORP.EXAMPLE @ CORP.EXAMPLE`, `   Client Name       : ${u} @ CORP.EXAMPLE`] }
        ]);
        return pick([
          { prompt: "C:\\Tools> ", cmd: "Rubeus.exe kerberoast /outfile:hashes.txt", out: ["[*] Action: Kerberoasting", `[*] Found ${2 + rnd(9)} user(s) with an SPN set`, `[*] SamAccountName : svc_${pick(["sql", "backup", "web", "iis"])}`, `[*] Hash written to hashes.txt`] },
          { prompt: "C:\\Tools> ", cmd: `Rubeus.exe asktgt /user:${u} /rc4:${C.hex(32)} /ptt`, out: ["[*] Action: Ask TGT", `[*] Using rc4_hmac hash: ${C.hex(32)}`, "[+] TGT request successful!", "[+] Ticket successfully imported!"] },
          { prompt: "C:\\Tools> ", cmd: "Rubeus.exe triage", out: [" -------------------------------------------------------", " | LUID     | UserName                | Service        |", ...Array.from({ length: 3 }, () => ` | 0x${C.hex(6)} | ${pad(pick(C.USERS) + " @ CORP", 23)} | ${pad(pick(["krbtgt/CORP", "cifs/" + pick(C.HOSTS), "ldap/" + pick(C.HOSTS)]), 14)} |`)] }
        ]);
      };
      return typer(c, {
        cls: "phk-krb", next, len: (t) => t.cmd.length,
        live: (t, p) => span("phk-p", t.prompt) + esc(t.cmd.slice(0, p)),
        finish: (t) => [span("phk-p", t.prompt) + esc(t.cmd), ...t.out.map((x) => (/\[\+\]|NTLM|SHA1/.test(x) ? span("phk-k", x) : span("phk-o", x)))]
      });
    }
  });
  def("bloodhound", {
    cat: "attack", w: 22, h: 16,
    opts: [{ k: "target", type: "text", def: "DOMAIN ADMINS@CORP.EXAMPLE" }],
    title: () => "BloodHound — shortest path",
    make(c) {
      let nodes = [], step = 0, acc = 0;
      const KIND = { user: "👤", group: "👥", computer: "🖥", domain: "🏛" };
      return canvasPane(c, "phk-bh", {
        resize(w, h) {
          const target = String(c.o.target || "DOMAIN ADMINS@CORP.EXAMPLE").toUpperCase();
          const chain = [["user", pick(C.USERS).toUpperCase() + "@CORP"], ["group", pick(["HELPDESK", "IT-SUPPORT", "SQL-ADMINS"]) + "@CORP"], ["computer", pick(C.HOSTS) + ".CORP"], ["user", pick(["ADM.MORPHEUS", "ADM.TRINITY", "SVC_BACKUP"]) + "@CORP"], ["group", target]];
          const edges = ["MemberOf", "AdminTo", "HasSession", "MemberOf"];
          nodes = chain.map(([k, n], i) => ({ k, n, e: edges[i], x: 30 + (i * (w - 60)) / (chain.length - 1), y: h / 2 + Math.sin(i * 1.7) * h * 0.22 }));
          // Noeuds secondaires / extra nodes
          for (let i = 0; i < 7; i++) nodes.push({ k: pick(["user", "computer", "group"]), n: pick(C.USERS).toUpperCase(), x: Math.random() * w, y: 14 + Math.random() * (h - 28), extra: true, to: rnd(5) });
          step = c.mode === "static" ? 5 : 0;
        },
        frame(g, w, h, dt) {
          acc += dt;
          if (acc > 1800 / paceOf(c).lines && c.mode !== "static") { acc = 0; step = (step + 1) % 8; }
          g.clearRect(0, 0, w, h);
          g.font = "9px monospace";
          g.lineWidth = 1;
          for (const n of nodes.filter((x) => x.extra)) {
            const m = nodes[n.to];
            g.strokeStyle = c.pal.dim; g.globalAlpha = 0.5;
            g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(m.x, m.y); g.stroke();
            g.globalAlpha = 0.7; g.fillStyle = c.pal.dim; g.fillText(KIND[n.k] + " " + n.n, n.x + 4, n.y);
          }
          g.globalAlpha = 1;
          for (let i = 0; i < 4; i++) {
            const a = nodes[i], b = nodes[i + 1];
            const on = i < step;
            g.strokeStyle = on ? c.pal.alt : c.pal.dim; g.lineWidth = on ? 2 : 1;
            g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
            g.fillStyle = on ? c.pal.alt : c.pal.dim;
            g.fillText(a.e, (a.x + b.x) / 2 - 16, (a.y + b.y) / 2 - 4);
          }
          for (let i = 0; i < 5; i++) {
            const n = nodes[i];
            const on = i <= step;
            g.fillStyle = i === 4 ? "#ff3b3b" : on ? c.pal.hi : c.pal.fg;
            g.beginPath(); g.arc(n.x, n.y, i === 4 ? 9 : 7, 0, 7); g.fill();
            g.fillStyle = c.pal.fg;
            g.fillText(KIND[n.k] + " " + n.n, Math.min(w - 120, n.x - 20), n.y + (i % 2 ? -12 : 18));
          }
          if (step >= 4) { g.fillStyle = c.pal.alt; g.font = "bold 11px monospace"; g.fillText("PATH TO DOMAIN ADMINS FOUND", 8, 14); }
        }
      });
    }
  });
  def("burp", {
    cat: "attack", w: 24, h: 12,
    title: () => "Burp Suite — HTTP history",
    make(c) {
      let n = 1 + rnd(500);
      return stream(c, {
        cls: "phk-burp", rate: 1,
        header: () => span("phk-hd2", `${pad("#", 5)}${pad("Host", 28)}${pad("Method", 7)}${pad("URL", 26)}${pad("Status", 7)}Length`),
        line: () => {
          const st = pick([200, 200, 302, 401, 403, 500]);
          return `${pad(n++, 5)}${pad("https://" + pick(["app", "api", "sso", "portal", "intranet"]) + ".corp.example", 28)}${pad(pick(["GET", "POST", "PUT"]), 7)}${pad(pick(["/login", "/api/v2/users?id=1'", "/admin/config", "/upload.php", "/graphql", "/../../etc/passwd", "/oauth/token"]), 26)}${st >= 400 ? span("phk-bad", pad(st, 7)) : pad(st, 7)}${rnd(90000)}`;
        }
      });
    }
  });
  def("cracker", {
    cat: "attack", w: 16, h: 10,
    title: () => "HYDRA // brute force",
    make(c) {
      const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*";
      return htmlPane(c, "phk-cracker", (el, st, stat) => {
        // Nouveau mot de passe a casser (au debut, ou apres 3 tours d'affichage du resultat).
        if (!st.target || st.hold === 0) {
          st.target = Array.from({ length: 10 + rnd(6) }, () => CH[rnd(CH.length)]).join("");
          st.found = stat ? rnd(st.target.length) : 0; st.user = pick(C.USERS); st.host = pick(C.HOSTS); st.tries = rnd(1e6); st.hold = -1;
        }
        if (st.hold > 0) { st.hold--; return; }
        if (!stat) { st.tries += rnd(4e6); if (Math.random() < 0.35) st.found++; }
        const ok = st.found >= st.target.length;
        const shown = st.target.slice(0, st.found) + Array.from({ length: Math.max(0, st.target.length - st.found) }, () => CH[rnd(CH.length)]).join("");
        el.innerHTML = `<div class="phk-sub">BRUTE FORCE // ${esc(st.host)}</div><div class="phk-row">USER&nbsp;&nbsp;: ${esc(st.user)}</div><div class="phk-row">HASH&nbsp;&nbsp;: ${C.hex(32)}</div>
          <div class="phk-pass">${esc(shown.slice(0, st.found))}<span class="phk-dim">${esc(shown.slice(st.found))}</span></div>
          <div class="phk-row">TRIES : ${st.tries.toLocaleString("en-US")}</div>${ok ? '<div class="phk-ok phk-big">PASSWORD FOUND</div>' : ""}`;
        if (ok && !stat) st.hold = 4;
      }, 700);
    }
  });

  /* --- Defense / supervision --- */
  def("siem", {
    cat: "defense", w: 24, h: 14,
    opts: [{ k: "minSev", type: "select", def: "low", values: ["low", "medium", "high", "critical"] }],
    title: () => pick(["Splunk — Security Alerts", "SIEM // live alerts", "Microsoft Sentinel — Incidents"]),
    make(c) {
      const order = ["low", "medium", "high", "critical"];
      const min = order.indexOf(c.o.minSev || "low");
      return stream(c, {
        cls: "phk-siem", rate: 0.6,
        header: () => span("phk-hd2", `${pad("Time", 10)}${pad("Severity", 10)}${pad("Rule", 32)}${pad("Host", 14)}Src`),
        line: () => {
          let s = sev();
          while (order.indexOf(s) < min) s = sev();
          return `${pad(hms(), 10)}${sevSpan(s)}  ${pad(pick(SIEM_RULES), 32)}${pad(pick(C.HOSTS), 14)}${C.ip()}`;
        }
      });
    }
  });
  def("ids", {
    cat: "defense", w: 24, h: 12,
    title: () => pick(["Snort — alerts", "Suricata eve.json"]),
    make(c) {
      return stream(c, {
        cls: "phk-ids", rate: 0.7,
        line: () => `${span("phk-ln", new Date().toISOString().slice(5, 19).replace("T", "-"))} [**] [1:${2000000 + rnd(30000)}:${1 + rnd(9)}] ${esc(pick(SNORT))} [**] [Priority: ${1 + rnd(3)}] {TCP} ${C.ip()}:${C.port()} -> ${C.ip()}:${C.port()}`
      });
    }
  });
  def("cve", {
    cat: "defense", w: 20, h: 12,
    title: () => "CVE FEED // NVD",
    make(c) {
      return stream(c, {
        cls: "phk-cve", rate: 0.35, prefill: 6,
        line: () => {
          const score = (4 + Math.random() * 6).toFixed(1);
          const s = score >= 9 ? "critical" : score >= 7 ? "high" : "medium";
          return `${span("phk-k", "CVE-2026-" + (10000 + rnd(50000)))}  ${sevSpan(s)} ${score}  ${esc(pick(CVE_VENDORS))} — ${esc(pick(CVE_KINDS))}${Math.random() < 0.25 ? "  " + span("phk-bad", "[EXPLOITED]") : ""}`;
        }
      });
    }
  });
  def("sysmon", {
    cat: "defense", w: 16, h: 12,
    title: () => "SYSMON // " + pick(C.HOSTS),
    make(c) {
      const hist = { CPU: [], MEM: [], NET: [], GPU: [] };
      const procs = C.PROCS.slice().sort(() => Math.random() - 0.5).slice(0, 6).map((p) => ({ p, pid: 100 + rnd(30000), c: Math.random() * 40 }));
      return htmlPane(c, "phk-sysmon", (el) => {
        const w = Math.max(8, Math.floor((el.clientWidth - 30) / 7) - 14);
        const lines = [];
        for (const k of Object.keys(hist)) {
          const h = hist[k];
          if (!h.length) for (let i = 0; i < w; i++) h.push(20 + Math.random() * 60);
          h.push(Math.max(2, Math.min(99, h[h.length - 1] + (Math.random() - 0.45) * 22)));
          while (h.length > w) h.shift();
          lines.push(`${pad(k, 4)} ${lpad(Math.round(h[h.length - 1]), 3)}% ${span("phk-k", h.map((v) => " ▁▂▃▄▅▆▇█"[Math.min(8, Math.floor(v / 12))]).join(""))}`);
        }
        lines.push("", span("phk-o", "  PID  CPU%  COMMAND"));
        for (const p of procs) p.c = Math.max(0.1, p.c + (Math.random() - 0.5) * 8);
        procs.sort((a, b) => b.c - a.c);
        for (const p of procs) lines.push(`${lpad(p.pid, 5)} ${lpad(p.c.toFixed(1), 5)}  ${esc(p.p)}`);
        el.innerHTML = `<pre class="phk-text">${lines.join("\n")}</pre>`;
      }, 1200);
    }
  });
  def("htop", {
    cat: "defense", w: 22, h: 14,
    title: () => "htop — " + pick(C.HOSTS).toLowerCase(),
    make(c) {
      const cores = 4 + 4 * rnd(3);
      const procs = Array.from({ length: 14 }, () => ({ pid: 100 + rnd(60000), u: pick(["root", "www-data", "postgres", "ghost", "svc_sql"]), c: Math.random() * 60, m: Math.random() * 12, cmd: pick(C.PROCS) + (Math.random() < 0.5 ? " --" + pick(C.WORDS) : "") }));
      return htmlPane(c, "phk-htop", (el) => {
        const bw = Math.max(6, Math.floor((el.clientWidth / 2 - 40) / 7));
        const bars = [];
        for (let i = 0; i < cores; i += 2) {
          const one = (k) => { const v = Math.random(); const n = Math.round(v * bw); return `${lpad(k, 2)}[${span("phk-ok", "|".repeat(n))}${" ".repeat(bw - n)}${lpad((v * 100).toFixed(1), 5)}%]`; };
          bars.push(one(i) + "  " + one(i + 1));
        }
        const mem = Math.random() * 0.6 + 0.3;
        bars.push(`Mem[${span("phk-k", "|".repeat(Math.round(mem * bw * 2)))}${" ".repeat(Math.max(0, bw * 2 - Math.round(mem * bw * 2)))}${(mem * 64).toFixed(1)}G/64G]`);
        for (const p of procs) { p.c = Math.max(0, p.c + (Math.random() - 0.5) * 12); }
        procs.sort((a, b) => b.c - a.c);
        el.innerHTML = `<pre class="phk-text">${bars.join("\n")}\n\n${span("phk-hd2", "  PID USER       CPU% MEM%  Command")}\n${procs.map((p) => `${lpad(p.pid, 5)} ${pad(p.u, 10)} ${lpad(p.c.toFixed(1), 4)} ${lpad(p.m.toFixed(1), 4)}  ${esc(p.cmd)}`).join("\n")}</pre>`;
      }, 1500);
    }
  });

  /* --- Visuels / visuals --- */
  def("progress", {
    cat: "visual", w: 18, h: 12,
    opts: [{ k: "app", type: "text", def: "" }],
    title: (c) => String(c.o.app || "").trim() || pick(C.TITLES),
    make(c) {
      const title = (String(c.o.app || "").trim() || pick(C.TITLES)).toUpperCase();
      return htmlPane(c, "phk-progress", (el, st, stat) => {
        if (!st.tasks || st.tasks.every((k) => k.p >= 1) && st.wait-- <= 0) {
          st.tasks = C.TASKS.slice().sort(() => Math.random() - 0.5).slice(0, 4 + rnd(3)).map((t) => ({ t, p: stat ? Math.random() : 0, r: 0.02 + Math.random() * 0.06 }));
          st.wait = 3;
        }
        if (!stat) for (const k of st.tasks) if (k.p < 1 && Math.random() > 0.15) k.p = Math.min(1, k.p + k.r);
        const w = Math.max(8, Math.floor((el.clientWidth - 16) / 7) - 42);
        const word = title.split(" ")[0].slice(0, 10);
        el.innerHTML = `<pre class="phk-ascii">${esc(F.render(word).join("\n"))}</pre><div class="phk-sub">${esc(title)} v${1 + rnd(9)}.${rnd(10)}</div><pre class="phk-bars">${st.tasks.map((k) => {
          const n = Math.round(k.p * w);
          return `${esc(pad(k.t, 32))} [${"█".repeat(n)}${"░".repeat(Math.max(0, w - n))}] ${k.p >= 1 ? '<span class="phk-ok">OK</span>' : lpad(Math.floor(k.p * 100), 3) + "%"}`;
        }).join("\n")}</pre>`;
      }, 600);
    }
  });
  def("ascii", {
    cat: "visual", w: 20, h: 8,
    opts: [{ k: "text", type: "text", def: "" }, { k: "blink", type: "checkbox", def: false }],
    title: () => "banner",
    make(c) {
      const text = (String(c.o.text || "").trim() || pick(C.TITLES)).toUpperCase().slice(0, 24);
      const el = document.createElement("div");
      el.className = "phk-asciicomp" + (c.o.blink === true ? " phk-blinkslow" : "");
      el.innerHTML = `<pre>${esc(F.render(text).join("\n"))}</pre>`;
      const fit = () => {
        const pre = el.firstChild;
        const cols = Math.max(...F.render(text).map((r) => r.length));
        const fs = Math.max(4, Math.min((el.clientWidth * 0.95) / (cols * 0.62), (el.clientHeight * 0.85) / 5.2));
        pre.style.fontSize = fs + "px";
      };
      let last = "";
      return { el, step() { const k = el.clientWidth + "x" + el.clientHeight; if (k !== last) { last = k; fit(); } } };
    }
  });
  def("matrix", {
    cat: "visual", w: 12, h: 16,
    opts: [{ k: "charset", type: "select", def: "katakana", values: ["katakana", "binary", "hex", "latin"] }],
    title: () => "STREAM",
    make(c) {
      const SETS = { katakana: "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789", binary: "01", hex: "0123456789ABCDEF", latin: "ABCDEFGHIJKLMNOPQRSTUVWXYZ<>/{}[]=+*#$%" };
      return matrixPane(c, SETS[c.o.charset] || SETS.katakana, 13, false);
    }
  });
  def("map", {
    cat: "visual", w: 24, h: 14,
    opts: [{ k: "labels", type: "checkbox", def: true }],
    title: () => "GLOBAL TRACE",
    make(c) { return mapPane(c, c.o.labels !== false); }
  });
  def("radar", {
    cat: "visual", w: 18, h: 14,
    opts: [{ k: "scope", type: "checkbox", def: true }],
    title: () => "SIGINT // radar",
    make(c) { return radarPane(c, c.o.scope !== false); }
  });
  def("sdr", {
    cat: "visual", w: 18, h: 14,
    title: () => `SDR — ${(88 + Math.random() * 1600).toFixed(3)} MHz`,
    make(c) {
      let rows = [];
      let peaks = [];
      return canvasPane(c, "phk-sdr", {
        resize(w) { peaks = Array.from({ length: 3 + rnd(4) }, () => ({ x: Math.random() * w, a: 0.4 + Math.random() * 0.6, wv: 3 + Math.random() * 10 })); rows = []; },
        frame(g, w, h) {
          const sh = Math.floor(h * 0.3);
          const line = new Float32Array(Math.ceil(w / 2));
          for (let i = 0; i < line.length; i++) {
            let v = Math.random() * 0.25;
            for (const p of peaks) v += p.a * Math.exp(-((i * 2 - p.x) ** 2) / (2 * p.wv * p.wv));
            line[i] = Math.min(1, v);
          }
          for (const p of peaks) { p.x += (Math.random() - 0.5) * 2; if (Math.random() < 0.01) p.a = 0.3 + Math.random() * 0.7; }
          rows.unshift(line);
          if (rows.length > h - sh) rows.pop();
          g.clearRect(0, 0, w, h);
          g.strokeStyle = c.pal.fg; g.beginPath();
          for (let i = 0; i < line.length; i++) { const y = sh - line[i] * (sh - 6); if (i) g.lineTo(i * 2, y); else g.moveTo(0, y); }
          g.stroke();
          rows.forEach((r, y) => { for (let i = 0; i < r.length; i += 2) { const v = r[i]; if (v < 0.3) continue; g.globalAlpha = v; g.fillStyle = v > 0.75 ? c.pal.hi : v > 0.5 ? c.pal.fg : c.pal.dim; g.fillRect(i * 2, sh + y, 4, 1); } });
          g.globalAlpha = 1;
        }
      });
    }
  });
  def("globe", {
    cat: "visual", w: 14, h: 14,
    title: () => "ORBITAL TRACK",
    make(c) {
      let rot = Math.random() * 6;
      let sats = Array.from({ length: 4 }, () => ({ inc: Math.random() * 1.2, ph: Math.random() * 6, sp: 0.3 + Math.random() }));
      return canvasPane(c, "phk-globe", {
        frame(g, w, h, dt) {
          rot += dt * 0.00025 * paceOf(c).lines;
          g.clearRect(0, 0, w, h);
          const r = Math.min(w, h) * 0.38, cx = w / 2, cy = h / 2;
          g.strokeStyle = c.pal.dim; g.lineWidth = 1;
          g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
          for (let la = -60; la <= 60; la += 30) { const y = cy - Math.sin(la * Math.PI / 180) * r; const rr = Math.cos(la * Math.PI / 180) * r; g.beginPath(); g.ellipse(cx, y, rr, rr * 0.18, 0, 0, 7); g.stroke(); }
          for (let lo = 0; lo < 180; lo += 30) { const a = lo * Math.PI / 180 + rot; g.beginPath(); g.ellipse(cx, cy, Math.abs(Math.cos(a)) * r, r, 0, 0, 7); g.stroke(); }
          for (const s of sats) {
            s.ph += dt * 0.0006 * s.sp * paceOf(c).lines;
            const x = cx + Math.cos(s.ph) * r * 1.25, y = cy + Math.sin(s.ph) * r * 1.25 * Math.sin(s.inc + 0.3);
            g.fillStyle = c.pal.hi; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
            g.strokeStyle = c.pal.fg; g.globalAlpha = 0.3; g.beginPath(); g.ellipse(cx, cy, r * 1.25, r * 1.25 * Math.abs(Math.sin(s.inc + 0.3)), 0, 0, 7); g.stroke(); g.globalAlpha = 1;
          }
        }
      });
    }
  });
  def("clocks", {
    cat: "visual", w: 20, h: 6,
    opts: [{ k: "zones", type: "text", def: "" }],
    title: () => "WORLD CLOCK // UTC",
    make(c) {
      const wanted = String(c.o.zones || "").toUpperCase().split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      const zones = wanted.length ? ZONES.filter((z) => wanted.some((w) => z[0].includes(w))) : ZONES.slice().sort(() => Math.random() - 0.5).slice(0, 4);
      return htmlPane(c, "phk-clocks", (el) => {
        const u = Date.now();
        el.innerHTML = (zones.length ? zones : ZONES.slice(0, 4)).map(([n, off]) => {
          const d = new Date(u + off * 3600000);
          return `<div class="phk-clock"><div class="phk-clock-t">${d.toISOString().slice(11, 19)}</div><div class="phk-clock-n">${esc(n)}</div></div>`;
        }).join("");
      }, 1000);
    }
  });
  def("countdown", {
    cat: "visual", w: 16, h: 6,
    opts: [{ k: "minutes", type: "number", def: 15, min: 1, max: 999 }, { k: "label", type: "text", def: "" }],
    title: () => "T-MINUS",
    make(c) {
      const total = Math.max(1, Number(c.o.minutes) || 15) * 60000;
      let end = Date.now() + total * (c.mode === "static" ? 0.37 : 1);
      const label = String(c.o.label || "").trim() || pick(["PAYLOAD DETONATION", "SELF-DESTRUCT", "SATELLITE UPLINK", "TRACE COMPLETE IN", "SYSTEM WIPE"]);
      return htmlPane(c, "phk-countdown", (el, st, stat) => {
        let left = end - Date.now();
        if (left <= 0) { end = Date.now() + total; left = total; }
        const s = Math.floor(left / 1000);
        const t = `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
        el.innerHTML = `<div class="phk-cd-l">${esc(label.toUpperCase())}</div><div class="phk-cd-t${left < 60000 ? " phk-cd-hot" : ""}">${stat ? t : t}</div>`;
      }, 1000);
    }
  });

  /* ---------- Canvas partages (fond et composants) / shared canvases ---------- */
  function matrixPane(c, chars, size, background) {
    let cols = [];
    return canvasPane(c, "phk-matrix" + (background ? " phk-bgmatrix" : ""), {
      resize(w, h) { cols = Array.from({ length: Math.ceil(w / size) }, () => ({ y: Math.random() * h, v: 0.5 + Math.random() })); },
      frame(g, w, h, dt) {
        g.fillStyle = "rgba(0,0,0,0.12)";
        g.fillRect(0, 0, w, h);
        g.font = `${size}px monospace`;
        cols.forEach((col, i) => {
          g.fillStyle = c.pal.hi;
          g.fillText(chars[rnd(chars.length)], i * size, col.y);
          g.fillStyle = c.pal.fg;
          g.fillText(chars[rnd(chars.length)], i * size, col.y - size);
          // Chute moderee : environ 3 a 10 lignes par seconde / moderate fall.
          col.y += size * col.v * (dt / 1000) * 6 * paceOf(c).frame * 3;
          if (col.y > h + size * 8 && Math.random() > 0.9) col.y = -size * rnd(15);
        });
      }
    });
  }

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
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
    }
    return r;
  }
  function landDots(w, h, step) {
    const out = [];
    for (let x = 0; x < w; x += step) for (let y = 0; y < h; y += step) {
      const lon = (x / w) * 360 - 180, lat = 80 - (y / h) * 140;
      if (LAND.some((p) => inPoly(lon, lat, p))) out.push([x, y]);
    }
    return out;
  }
  function mapPane(c, labels, background) {
    let dots = [], links = [], spawn = 0;
    const proj = (lon, lat, w, h) => [((lon + 180) / 360) * w, ((80 - lat) / 140) * h];
    return canvasPane(c, "phk-map" + (background ? " phk-bgmap" : ""), {
      resize(w, h) { dots = landDots(w, h, Math.max(5, Math.round(w / 90))); links = []; if (c.mode === "static") for (let i = 0; i < 5; i++) { const a = pick(C.CITIES), b = pick(C.CITIES); if (a !== b) links.push({ a, b, t: rnd(2000), life: 9e9, ip: C.ip() }); } },
      frame(g, w, h, dt) {
        g.clearRect(0, 0, w, h);
        g.fillStyle = c.pal.dim;
        for (const [x, y] of dots) g.fillRect(x, y, 1.6, 1.6);
        if (background) return;
        spawn -= dt * paceOf(c).lines;
        if (spawn <= 0 && links.length < 6) { const a = pick(C.CITIES), b = pick(C.CITIES); if (a !== b) links.push({ a, b, t: 0, life: 6000 + rnd(6000), ip: C.ip() }); spawn = 1800 + rnd(2500); }
        g.font = "10px monospace";
        links = links.filter((l) => (l.t += dt) < l.life);
        for (const l of links) {
          const [x1, y1] = proj(l.a[2], l.a[1], w, h), [x2, y2] = proj(l.b[2], l.b[1], w, h);
          const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - Math.abs(x2 - x1) * 0.25 - 10;
          g.strokeStyle = c.pal.fg; g.globalAlpha = 0.55;
          g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
          const p = (l.t % 2500) / 2500;
          g.globalAlpha = 1; g.fillStyle = c.pal.hi;
          g.beginPath(); g.arc((1 - p) * (1 - p) * x1 + 2 * (1 - p) * p * mx + p * p * x2, (1 - p) * (1 - p) * y1 + 2 * (1 - p) * p * my + p * p * y2, 2.5, 0, 7); g.fill();
          g.fillStyle = c.pal.alt;
          for (const [x, y] of [[x1, y1], [x2, y2]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
          if (labels) { g.fillStyle = c.pal.fg; g.fillText(`${l.b[0].toUpperCase()} [${l.ip}]`, x2 + 6, y2 - 4); }
        }
        g.globalAlpha = 1;
      }
    });
  }
  function radarPane(c, scope) {
    let ang = Math.random() * 6, t = 0, blips = [], bars = [];
    return canvasPane(c, "phk-radar", {
      frame(g, w, h, dt) {
        t += dt; ang += dt * 0.0012 * paceOf(c).lines;
        g.clearRect(0, 0, w, h);
        const wide = scope && w > h * 1.3;
        const r = Math.max(10, (scope ? (wide ? Math.min(h, w * 0.5) : Math.min(w, h * 0.6)) : Math.min(w, h)) / 2 - 10);
        const cx = scope ? r + 10 : w / 2, cy = scope && !wide ? r + 10 : h / 2;
        g.strokeStyle = c.pal.dim; g.lineWidth = 1;
        for (let k = 1; k <= 4; k++) { g.beginPath(); g.arc(cx, cy, (r * k) / 4, 0, 7); g.stroke(); }
        g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
        for (let k = 0; k < 20; k++) { g.strokeStyle = c.pal.fg; g.globalAlpha = (1 - k / 20) * 0.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ang - k * 0.03) * r, cy + Math.sin(ang - k * 0.03) * r); g.stroke(); }
        g.globalAlpha = 1;
        if (Math.random() < 0.03) blips.push({ a: ang, d: Math.random() * r * 0.9, life: 1 });
        blips = blips.filter((b) => (b.life -= dt / 5000) > 0);
        for (const b of blips) { g.fillStyle = c.pal.hi; g.globalAlpha = b.life; g.beginPath(); g.arc(cx + Math.cos(b.a) * b.d, cy + Math.sin(b.a) * b.d, 3, 0, 7); g.fill(); }
        g.globalAlpha = 1;
        if (!scope) return;
        const ox = wide ? cx + r + 16 : 8, oy = wide ? 10 : cy + r + 12;
        const ow = wide ? w - ox - 8 : w - 16, oh = wide ? (h - 24) / 2 : (h - oy - 8) / 2;
        if (ow < 30 || oh < 16) return;
        g.strokeStyle = c.pal.dim; g.strokeRect(ox, oy, ow, oh);
        g.strokeStyle = c.pal.fg; g.beginPath();
        for (let x = 0; x <= ow; x += 2) { const y = oy + oh / 2 + Math.sin(x / 9 + t / 300) * oh * 0.28 + Math.sin(x / 3.1 + t / 140) * oh * 0.08; if (x) g.lineTo(ox + x, y); else g.moveTo(ox, y); }
        g.stroke();
        const n = Math.max(8, Math.floor(ow / 9));
        if (bars.length !== n) bars = Array.from({ length: n }, () => Math.random());
        bars = bars.map((v) => Math.max(0.05, Math.min(1, v + (Math.random() - 0.5) * 0.2)));
        bars.forEach((v, i) => { g.fillStyle = v > 0.8 ? c.pal.alt : c.pal.fg; g.fillRect(ox + i * (ow / n), oy + oh + 6 + (oh - 6) * (1 - v), ow / n - 2, (oh - 6) * v); });
      }
    });
  }

  /* ---------- Fonds de la tuile / tile backgrounds ---------- */
  function background(kind, c) {
    if (kind === "matrix") return matrixPane(c, "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789", 13, true);
    if (kind === "worldmap") return mapPane(c, false, true);
    if (kind === "hex" || kind === "circuit" || kind === "stars") {
      let stars = [], traces = [];
      return canvasPane(c, "phk-bg-" + kind, {
        resize(w, h) {
          stars = Array.from({ length: Math.round((w * h) / 3500) }, () => ({ x: Math.random() * w, y: Math.random() * h, z: 0.3 + Math.random() }));
          traces = Array.from({ length: Math.round(w / 40) }, () => { const pts = [[rnd(w), rnd(h)]]; for (let i = 0; i < 6; i++) { const [x, y] = pts[pts.length - 1]; pts.push(Math.random() < 0.5 ? [x + (rnd(2) ? 1 : -1) * (20 + rnd(60)), y] : [x, y + (rnd(2) ? 1 : -1) * (20 + rnd(60))]); } return { pts, p: Math.random() }; });
        },
        frame(g, w, h, dt) {
          g.clearRect(0, 0, w, h);
          if (kind === "stars") {
            for (const s of stars) { s.x -= s.z * dt * 0.006; if (s.x < 0) s.x = w; g.globalAlpha = s.z * 0.7; g.fillStyle = c.pal.fg; g.fillRect(s.x, s.y, s.z * 1.6, s.z * 1.6); }
          } else if (kind === "hex") {
            const r = 16, hh = r * Math.sqrt(3);
            g.strokeStyle = c.pal.dim; g.lineWidth = 1;
            for (let y = 0, row = 0; y < h + hh; y += hh / 2, row++) for (let x = (row % 2) * r * 1.5; x < w + r * 2; x += r * 3) {
              g.globalAlpha = 0.25 + 0.2 * Math.sin((x + y) / 80 + Date.now() / 4000);
              g.beginPath(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k; g[k ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); g.stroke();
            }
          } else {
            g.lineWidth = 1;
            for (const t of traces) {
              g.strokeStyle = c.pal.dim; g.globalAlpha = 0.45; g.beginPath(); t.pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y)); g.stroke();
              g.globalAlpha = 0.9; g.fillStyle = c.pal.dim; for (const [x, y] of [t.pts[0], t.pts[t.pts.length - 1]]) g.fillRect(x - 2, y - 2, 4, 4);
              t.p = (t.p + dt / 6000) % 1;
              const seg = t.p * (t.pts.length - 1), i = Math.floor(seg), f = seg - i;
              const [x1, y1] = t.pts[i], [x2, y2] = t.pts[i + 1];
              g.globalAlpha = 1; g.fillStyle = c.pal.fg; g.beginPath(); g.arc(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 1.8, 0, 7); g.fill();
            }
          }
          g.globalAlpha = 1;
        }
      });
    }
    return null; // gradient / black : CSS
  }

  // Familles de la fenetre « Ajouter » / families of the "Add" window.
  const CATS = ["term", "net", "attack", "defense", "visual"];

  window.PiBoardHackerComponents = { TYPES, CATS, PACE, background, esc };
})();

/* Partie 4/4 : la tuile / the tile (1.190.0)

   L'ECRAN DE HACKER DEVIENT UN ECRAN COMPOSE. Jusqu'en 1.189.x la tuile
   ouvrait et fermait des fenetres au hasard. Desormais, comme les cartes
   des tuiles Formule 1 et MotoGP, on CHOISIT les fenetres -- les
   « composants » -- leur taille et leur place. Differences voulues avec
   la grille interne de la F1 (innergrid.js) :
     - grille fine de 48 x 48 (aimantee, ou libre si on coupe l'aimant) ;
     - les composants PEUVENT se chevaucher, avec un ordre d'empilement
       (premier plan, arriere-plan, monter, descendre) et une option
       « toujours au premier plan » ;
     - un meme composant peut etre pose plusieurs fois : chaque exemplaire
       a sa graine, qui varie legerement teinte, bordure et titre ;
     - chaque composant : contenu anime (a SA cadence, toujours moderee)
       ou statique (tire une fois, renouvele a chaque affichage), couleur
       propre, options propres.
   La composition est enregistree dans le reglage `components` de la
   tuile (tableau), modifie uniquement en mode edition.

   THE HACKER SCREEN BECOMES A COMPOSED SCREEN: like the F1/MotoGP cards,
   one now CHOOSES the windows ("components"), their size and place. Fine
   48x48 grid (snapping or free), overlaps allowed with a stacking order
   and an "always on top" option, the same component may be added several
   times (each copy has its own seed: slightly different hue, border and
   title), each component animated (at its own moderate pace) or static
   (drawn once, renewed at each display), own colour and options. Stored
   in the tile's `components` setting, edited only in edit mode. */
(function () {
  "use strict";
  const C = window.PiBoardHackerCorpus;
  const F = window.PiBoardBlockFont;
  const K = window.PiBoardHackerComponents;
  const { rnd, pick } = C;
  const esc = K.esc;

  const GRID = 48;
  const MIN = 4;
  const TOP_Z = 1000;

  const PALETTES = {
    green: { fg: "#33ff66", dim: "#138a35", hi: "#c8ffd8", bg: "#020a04", alt: "#00d4ff" },
    amber: { fg: "#ffb000", dim: "#8a5a00", hi: "#ffe7a8", bg: "#0b0700", alt: "#ff5a36" },
    cyan: { fg: "#2ee6ff", dim: "#11708a", hi: "#d4f9ff", bg: "#00080d", alt: "#ff3df0" },
    red: { fg: "#ff3b3b", dim: "#8a1616", hi: "#ffd0d0", bg: "#0d0101", alt: "#ffb000" },
    purple: { fg: "#b56cff", dim: "#5b2d8a", hi: "#ecdcff", bg: "#07020d", alt: "#2ee6ff" },
    white: { fg: "#e6edf3", dim: "#6e7681", hi: "#ffffff", bg: "#05070a", alt: "#58a6ff" }
  };
  const PALETTE_KEYS = Object.keys(PALETTES);

  function themeAccent() {
    try { return (getComputedStyle(document.documentElement).getPropertyValue("--accent") || "").trim() || "#33ff66"; } catch (e) { return "#33ff66"; }
  }
  // Une couleur libre (#rrggbb) donne une palette complete / a free colour gives a full palette.
  function fromHex(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const mix = (k, t) => "#" + [r, g, b].map((v) => Math.round(v + (t - v) * k).toString(16).padStart(2, "0")).join("");
    return { fg: "#" + m[1], dim: mix(0.55, 0), hi: mix(0.7, 255), bg: mix(0.95, 0), alt: "#ffffff" };
  }
  function paletteOf(key, tileKey) {
    const k = key || "tile";
    if (k === "tile") return paletteOf(tileKey || "green", "green");
    if (k === "theme") return fromHex(themeAccent()) || PALETTES.green;
    return PALETTES[k] || fromHex(k) || PALETTES.green;
  }

  /* Graine -> petites variations : teinte, bordure, coins.
     Seed -> small variations: hue, border, corners. */
  function variant(seed) {
    const s = Math.abs(Number(seed) || 0);
    return { hue: (s % 25) - 12, border: s % 4, glow: (s >> 3) % 3 };
  }

  function reducedMotion() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }

  /* ---------- Compositions toutes faites / ready-made layouts ----------
     [type, x, y, w, h, options supplementaires]. */
  const PRESETS = {
    soc: [["siem", 0, 0, 30, 16], ["map", 30, 0, 18, 14], ["ids", 0, 16, 26, 12], ["htop", 26, 14, 22, 18], ["cve", 0, 28, 24, 12], ["clocks", 24, 32, 24, 8], ["radar", 0, 40, 14, 8, { scope: false }], ["countdown", 14, 40, 10, 8]],
    pentest: [["nmap", 0, 0, 20, 18], ["bloodhound", 20, 0, 28, 20], ["kerberos", 0, 18, 22, 16], ["hashcat", 22, 20, 18, 16], ["terminal", 26, 34, 22, 14, { shell: "kali" }], ["metasploit", 0, 34, 24, 14], ["ascii", 34, 20, 14, 6, { text: "PWNED" }]],
    movie: [["terminal", 2, 2, 22, 18], ["code", 20, 6, 22, 20], ["progress", 6, 22, 20, 14], ["cracker", 28, 28, 18, 12], ["map", 0, 34, 26, 14], ["hexdump", 30, 0, 18, 12], ["radar", 36, 14, 12, 12, { scope: false }]],
    wall: [["wireshark", 0, 0, 30, 16], ["sdr", 30, 0, 18, 16], ["topology", 0, 16, 18, 16], ["globe", 18, 16, 12, 16], ["aircrack", 30, 16, 18, 16], ["shodan", 0, 32, 24, 16], ["tcpdump", 24, 32, 24, 16]],
    single: [["terminal", 0, 0, 48, 48]]
  };

  let seedCounter = Math.floor(Math.random() * 1e6);
  function newComp(type, x, y, w, h, o) {
    const T = K.TYPES[type];
    const opts = {};
    for (const d of (T && T.opts) || []) opts[d.k] = d.def;
    return {
      id: "c" + Date.now().toString(36) + (seedCounter++).toString(36),
      type, x, y, w: w || (T && T.w) || 16, h: h || (T && T.h) || 12, z: 1,
      top: false, color: "tile", mode: "anim", speed: "normal", seed: seedCounter * 7919 % 100003,
      title: "", o: Object.assign(opts, o || {})
    };
  }
  function fromPreset(name) {
    const list = (PRESETS[name] || PRESETS.soc).map(([t, x, y, w, h, o], i) => Object.assign(newComp(t, x, y, w, h, o), { z: i + 1 }));
    return list;
  }

  /* Reprise des tuiles 1.189 (reglage `content`) : la composition la plus
     proche de ce qu'elles montraient.
     1.189 tiles (`content` setting): the closest composition. */
  function legacyComponents(s) {
    const c = s.content;
    if (!c || c === "mix") return fromPreset("movie");
    if (c === "banner") return [Object.assign(newComp("ascii", 0, 16, 48, 16), { o: { text: "ACCESS GRANTED", blink: true } })];
    if (K.TYPES[c]) return [newComp(c, 0, 0, 48, 48)];
    return fromPreset("movie");
  }

  // Geometrie pure / pure geometry.
  function clampComp(c) {
    const w = Math.max(MIN, Math.min(GRID, Number(c.w) || 12));
    const h = Math.max(MIN, Math.min(GRID, Number(c.h) || 12));
    return Object.assign({}, c, { w, h, x: Math.max(0, Math.min(GRID - w, Number(c.x) || 0)), y: Math.max(0, Math.min(GRID - h, Number(c.y) || 0)) });
  }
  /* Normalise SUR PLACE : les composants affiches gardent leur objet.
     Normalises IN PLACE: mounted components keep their object. */
  function normalize(list) {
    const out = (Array.isArray(list) ? list : []).filter((c) => c && K.TYPES[c.type]);
    for (const c of out) { Object.assign(c, clampComp(c)); if (!c.o || typeof c.o !== "object") c.o = {}; }
    // Ordre d'empilement compact 1..n / compact stacking order.
    out.slice().sort((a, b) => (a.z || 0) - (b.z || 0)).forEach((c, i) => { c.z = i + 1; });
    return out;
  }
  function restack(list, id, how) {
    const order = list.slice().sort((a, b) => a.z - b.z);
    const i = order.findIndex((c) => c.id === id);
    if (i < 0) return list;
    const [c] = order.splice(i, 1);
    const j = how === "front" ? order.length : how === "back" ? 0 : how === "up" ? Math.min(order.length, i + 1) : Math.max(0, i - 1);
    order.splice(j, 0, c);
    order.forEach((x, k) => { x.z = k + 1; });
    return list;
  }

  const MESSAGES = {
    granted: "ACCESS GRANTED", denied: "ACCESS DENIED", root: "ROOT ACCESS", intrusion: "INTRUSION", breach: "SYSTEM BREACH",
    firewall: "FIREWALL DOWN", trace: "TRACE DETECTED", upload: "UPLOAD COMPLETE", lockdown: "LOCKDOWN", decrypted: "DECRYPTED"
  };
  const ALARM = /DENIED|INTRUSION|BREACH|TRACE|LOCKDOWN|DETECTED|ALERT|WARNING/;

  /* Sons (WebAudio), coupes par defaut / sounds, off by default. */
  let audioCtx = null;
  function beep(freq, dur, vol, type) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || "square"; o.frequency.value = freq; g.gain.value = vol || 0.02;
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.05));
      o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + (dur || 0.05));
    } catch (e) { /* pas de son / no sound */ }
  }

  class HackerWidget {
    constructor(ctx) {
      this.ctx = ctx;
      this.live = new Map(); // id -> { comp, win, pane }
      this.raf = 0;
      this.visible = true;
      this.editing = false;
      this.snap = true;
    }

    t(k) { return this.ctx.i18n.t(k); }

    components() {
      const s = this.ctx.settings;
      if (!Array.isArray(s.components)) s.components = legacyComponents(s);
      s.components = normalize(s.components);
      return s.components;
    }

    // Le tableau lui-meme est transmis : les composants affiches restent
    // les memes objets. The array itself is passed: same objects.
    save() {
      const list = this.components();
      if (typeof this.ctx.updateSettings === "function") this.ctx.updateSettings({ components: list });
      this.ctx.settings.components = list;
    }

    init() {
      const s = this.ctx.settings;
      const pal = paletteOf(s.palette, "green");
      const root = document.createElement("div");
      root.className = "pw-hacker phk-bg-" + (s.background || "matrix");
      for (const [k, v] of Object.entries(pal)) root.style.setProperty("--phk-" + k, v);
      root.innerHTML = `<div class="phk-backdrop"></div><div class="phk-desk"></div><div class="phk-banner" hidden></div>
        ${s.typerButton === false ? "" : `<button type="button" class="phk-typer-btn phk-ctl" aria-label="${esc(this.t("hacker.typer.open"))}" title="${esc(this.t("hacker.typer.open"))}">⌨</button>`}`;
      this.ctx.el.innerHTML = "";
      this.ctx.el.appendChild(root);
      this.root = root;
      this.desk = root.querySelector(".phk-desk");
      this.bannerEl = root.querySelector(".phk-banner");
      const btn = root.querySelector(".phk-typer-btn");
      if (btn) btn.addEventListener("click", (e) => { e.stopPropagation(); this.openTyper(); });

      // Fond / background
      const bgKind = s.background || "matrix";
      const bg = K.background(bgKind, { mode: "anim", speed: "slow", o: {}, pal });
      if (bg) { root.querySelector(".phk-backdrop").appendChild(bg.el); this.bg = bg; }

      for (const c of this.components()) this.mount(c);

      /* En edition, les gestes sur nos commandes ne doivent pas atteindre
         la tuile (Gridstack la deplacerait). Gestures on our controls must
         not reach the tile. */
      /* En édition, TOUT geste sur un composant ou la barre d'outils reste dans
         la tuile (sinon Gridstack déplace la tuile et le clic ouvre ses réglages).
         While editing, every gesture on a component or the toolbar stays here. */
      this.stopper = (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        if (t.closest(".phk-ctl") || (this.editing && t.closest(".phk-win, .phk-toolbar"))) e.stopPropagation();
      };
      for (const ev of ["mousedown", "touchstart", "pointerdown", "click", "dblclick"]) root.addEventListener(ev, this.stopper);
      this._onEdit = (e) => this.setEditing(!!(e && e.detail && e.detail.editing));
      document.addEventListener("piboard:editing", this._onEdit);
      this.setEditing(!!(document.body && document.body.classList.contains("editing")) && s.__screensaver !== true);

      this.armMessage();
      if (typeof IntersectionObserver === "function") {
        this.io = new IntersectionObserver((ents) => { this.visible = ents.some((x) => x.isIntersecting); if (this.visible) this.start(); else this.stop(); });
        this.io.observe(root);
      }
      this._onVis = () => { if (document.hidden) this.stop(); else if (this.visible) this.start(); };
      document.addEventListener("visibilitychange", this._onVis);
      this.start();
    }

    /* ---------- Composants affiches / mounted components ---------- */
    runtimeOf(c) {
      const s = this.ctx.settings;
      const slow = reducedMotion();
      return { mode: c.mode === "static" ? "static" : "anim", speed: slow ? "slow" : (c.speed || "normal"), o: c.o || {}, pal: paletteOf(c.color, s.palette) };
    }

    mount(c) {
      const T = K.TYPES[c.type];
      const rt = this.runtimeOf(c);
      let pane;
      try { pane = T.make(rt); } catch (e) { console.warn("[piboard/hacker]", c.type, e); return; }
      const v = variant(c.seed);
      const win = document.createElement("div");
      win.className = `phk-win phk-v${v.border} phk-g${v.glow}`;
      win.dataset.id = c.id;
      for (const [k, val] of Object.entries(rt.pal)) win.style.setProperty("--phk-" + k, val);
      if (c.color === "tile" || !c.color) win.style.filter = v.hue ? `hue-rotate(${v.hue}deg)` : "";
      const title = String(c.title || "").trim() || (T.title ? T.title(rt) : c.type);
      win.innerHTML = `<div class="phk-bar"><span class="phk-dots"><i></i><i></i><i></i></span><span class="phk-title">${esc(title)}</span>${c.top ? '<span class="phk-pin" title="📌">📌</span>' : ""}
          <span class="phk-tools phk-ctl">
            <button type="button" data-a="settings" title="${esc(this.t("hacker.c.settings"))}">⚙</button>
            <button type="button" data-a="front" title="${esc(this.t("hacker.c.front"))}">⤒</button>
            <button type="button" data-a="up" title="${esc(this.t("hacker.c.up"))}">↑</button>
            <button type="button" data-a="down" title="${esc(this.t("hacker.c.down"))}">↓</button>
            <button type="button" data-a="back" title="${esc(this.t("hacker.c.back"))}">⤓</button>
            <button type="button" data-a="dup" title="${esc(this.t("hacker.c.dup"))}">⧉</button>
            <button type="button" data-a="del" title="${esc(this.t("hacker.c.del"))}">✕</button>
          </span></div><div class="phk-body"></div><div class="phk-resize phk-ctl"></div>`;
      win.querySelector(".phk-body").appendChild(pane.el);
      win.querySelector(".phk-bar").classList.add("phk-ctl-bar");
      this.desk.appendChild(win);
      const rec = { comp: c, win, pane };
      this.live.set(c.id, rec);
      this.place(rec);
      // Gestes d'edition / editing gestures
      win.querySelector(".phk-bar").addEventListener("pointerdown", (e) => {
        if (!this.editing || e.target.closest("button")) return;
        this.startGesture(e, c.id, "move");
      });
      win.querySelector(".phk-resize").addEventListener("pointerdown", (e) => { if (this.editing) this.startGesture(e, c.id, "resize"); });
      win.querySelector(".phk-tools").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-a]");
        if (!b || !this.editing) return;
        e.preventDefault();
        this.action(c.id, b.dataset.a);
      });
    }

    unmount(id) {
      const r = this.live.get(id);
      if (!r) return;
      if (r.pane.stop) r.pane.stop();
      r.win.remove();
      this.live.delete(id);
    }

    remount(id) {
      const c = this.components().find((x) => x.id === id);
      this.unmount(id);
      if (c) this.mount(c);
    }

    place(rec) {
      const c = rec.comp;
      const st = rec.win.style;
      st.left = (c.x / GRID) * 100 + "%";
      st.top = (c.y / GRID) * 100 + "%";
      st.width = (c.w / GRID) * 100 + "%";
      st.height = (c.h / GRID) * 100 + "%";
      st.zIndex = String((c.top ? TOP_Z : 10) + c.z);
    }

    placeAll() { for (const r of this.live.values()) this.place(r); }

    action(id, a) {
      const list = this.components();
      const c = list.find((x) => x.id === id);
      if (!c) return;
      if (a === "settings") { this.openComponentSettings(id); return; }
      if (a === "del") { this.ctx.settings.components = list.filter((x) => x.id !== id); this.unmount(id); }
      else if (a === "dup") {
        const d = Object.assign(newComp(c.type, c.x + 2, c.y + 2, c.w, c.h, c.o), { color: c.color, mode: c.mode, speed: c.speed, top: c.top, title: "", z: list.length + 1 });
        list.push(clampComp(d));
        this.mount(list[list.length - 1]);
      } else { restack(list, id, a); }
      this.ctx.settings.components = normalize(this.ctx.settings.components);
      // Les enregistrements vivants pointent vers les nouveaux objets.
      for (const x of this.ctx.settings.components) { const r = this.live.get(x.id); if (r) r.comp = x; }
      this.placeAll();
      this.save();
    }

    /* ---------- Glisser / redimensionner (grille 48, aimant optionnel) ---------- */
    startGesture(e, id, mode) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const box = this.desk.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const rec = this.live.get(id);
      if (!rec) return;
      this.drag = { id, mode, from: Object.assign({}, rec.comp), sx: e.clientX, sy: e.clientY, cw: box.width / GRID, ch: box.height / GRID };
      rec.win.classList.add("phk-dragging");
      this.onMove = (ev) => {
        const d = this.drag;
        if (!d) return;
        ev.preventDefault();
        let dx = (ev.clientX - d.sx) / d.cw, dy = (ev.clientY - d.sy) / d.ch;
        const q = (v) => (this.snap ? Math.round(v) : Math.round(v * 4) / 4);
        dx = q(dx); dy = q(dy);
        const f = d.from;
        const next = d.mode === "move" ? clampComp(Object.assign({}, f, { x: f.x + dx, y: f.y + dy })) : clampComp(Object.assign({}, f, { w: Math.min(GRID - f.x, f.w + dx), h: Math.min(GRID - f.y, f.h + dy) }));
        Object.assign(rec.comp, { x: next.x, y: next.y, w: next.w, h: next.h });
        this.place(rec);
      };
      this.onUp = () => {
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onUp);
        window.removeEventListener("pointercancel", this.onUp);
        rec.win.classList.remove("phk-dragging");
        const f = this.drag.from;
        this.drag = null;
        const c = rec.comp;
        if (c.x !== f.x || c.y !== f.y || c.w !== f.w || c.h !== f.h) this.save();
      };
      window.addEventListener("pointermove", this.onMove);
      window.addEventListener("pointerup", this.onUp);
      window.addEventListener("pointercancel", this.onUp);
    }

    /* ---------- Mode edition : barre d'outils / edit mode toolbar ---------- */
    setEditing(on) {
      this.editing = !!on;
      if (!this.root) return;
      this.root.classList.toggle("phk-editing", this.editing);
      let bar = this.root.querySelector(".phk-toolbar");
      if (this.editing && !bar) {
        bar = document.createElement("div");
        bar.className = "phk-toolbar phk-ctl";
        bar.innerHTML = `<button type="button" data-a="add">＋ ${esc(this.t("hacker.add"))}</button>
          <button type="button" data-a="presets">▦ ${esc(this.t("hacker.presets"))}</button>
          <label><input type="checkbox" data-a="snap" ${this.snap ? "checked" : ""}> ${esc(this.t("hacker.snap"))}</label>`;
        bar.addEventListener("click", (e) => {
          const b = e.target.closest("button[data-a]");
          if (!b) return;
          if (b.dataset.a === "add") this.openPicker();
          if (b.dataset.a === "presets") this.openPresets();
        });
        bar.querySelector('[data-a="snap"]').addEventListener("change", (e) => { this.snap = e.target.checked; this.root.classList.toggle("phk-free", !this.snap); });
        this.root.appendChild(bar);
      } else if (!this.editing && bar) {
        bar.remove();
        this.closePanel();
      }
    }

    /* Fenetres flottantes (ajout, dispositions, reglages d'un composant) :
       posees sur la page, pas dans la tuile (une petite tuile n'aurait pas
       la place). Floating windows live on the page, not in the tile. */
    openPanel(html, cls) {
      this.closePanel();
      const p = document.createElement("div");
      p.className = "pw-hacker phk-panel " + (cls || "");
      const pal = paletteOf(this.ctx.settings.palette, "green");
      for (const [k, v] of Object.entries(pal)) p.style.setProperty("--phk-" + k, v);
      p.innerHTML = `<div class="phk-panel-box">${html}</div>`;
      p.addEventListener("click", (e) => { if (e.target === p) this.closePanel(); });
      document.body.appendChild(p);
      this.panel = p;
      return p;
    }

    closePanel() {
      if (this.panel) { this.panel.remove(); this.panel = null; }
    }

    openPicker() {
      const cats = K.CATS.map((cat) => {
        const items = Object.values(K.TYPES).filter((T) => T.cat === cat).map((T) =>
          `<button type="button" class="phk-pick" data-type="${T.id}"><b>${esc(this.t("hacker.t." + T.id))}</b><small>${esc(this.t("hacker.d." + T.id))}</small></button>`).join("");
        return `<h4>${esc(this.t("hacker.cat." + cat))}</h4><div class="phk-picks">${items}</div>`;
      }).join("");
      const p = this.openPanel(`<div class="phk-panel-h">${esc(this.t("hacker.add"))}<button type="button" class="phk-close">✕</button></div><div class="phk-panel-b">${cats}</div>`, "phk-picker");
      p.querySelector(".phk-close").addEventListener("click", () => this.closePanel());
      p.querySelectorAll(".phk-pick").forEach((b) => b.addEventListener("click", () => {
        const list = this.components();
        const n = list.length;
        const T = K.TYPES[b.dataset.type];
        const c = clampComp(Object.assign(newComp(T.id, (n * 3) % 24, (n * 3) % 24), { z: n + 1 }));
        list.push(c);
        this.mount(c);
        this.save();
        this.closePanel();
      }));
    }

    openPresets() {
      const items = Object.keys(PRESETS).map((k) => `<button type="button" class="phk-pick" data-p="${k}"><b>${esc(this.t("hacker.p." + k))}</b><small>${esc(this.t("hacker.pd." + k))}</small></button>`).join("");
      const p = this.openPanel(`<div class="phk-panel-h">${esc(this.t("hacker.presets"))}<button type="button" class="phk-close">✕</button></div>
        <div class="phk-panel-b"><p class="phk-note">${esc(this.t("hacker.presets.warn"))}</p><div class="phk-picks">${items}</div></div>`, "phk-presets");
      p.querySelector(".phk-close").addEventListener("click", () => this.closePanel());
      p.querySelectorAll(".phk-pick").forEach((b) => b.addEventListener("click", () => {
        // Deux temps : on confirme avant de remplacer / two steps: confirm before replacing.
        if (!b.classList.contains("phk-confirm")) {
          p.querySelectorAll(".phk-confirm").forEach((x) => { x.classList.remove("phk-confirm"); x.querySelector("small").textContent = this.t("hacker.pd." + x.dataset.p); });
          b.classList.add("phk-confirm");
          b.querySelector("small").textContent = this.t("hacker.presets.confirm");
          return;
        }
        this.applyPreset(b.dataset.p);
        this.closePanel();
      }));
    }

    applyPreset(name) {
      for (const id of Array.from(this.live.keys())) this.unmount(id);
      this.ctx.settings.components = fromPreset(name);
      for (const c of this.components()) this.mount(c);
      this.save();
    }

    openComponentSettings(id) {
      const c = this.components().find((x) => x.id === id);
      if (!c) return;
      const T = K.TYPES[c.type];
      const sel = (k, cur, values, lbl) => `<label class="phk-f"><span>${esc(lbl)}</span><select data-k="${k}">${values.map((v) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(this.t("hacker.v." + v) !== "hacker.v." + v ? this.t("hacker.v." + v) : v)}</option>`).join("")}</select></label>`;
      const isCustom = !!fromHex(c.color) && !PALETTES[c.color];
      const colorVals = ["tile", "theme", ...PALETTE_KEYS, "custom"];
      const own = (T.opts || []).map((d) => {
        const lbl = this.t("hacker.o." + c.type + "." + d.k);
        const cur = c.o[d.k] != null ? c.o[d.k] : d.def;
        if (d.type === "select") return sel("o." + d.k, cur, d.values, lbl);
        if (d.type === "checkbox") return `<label class="phk-f phk-fc"><input type="checkbox" data-k="o.${d.k}" ${cur ? "checked" : ""}> <span>${esc(lbl)}</span></label>`;
        if (d.type === "number") return `<label class="phk-f"><span>${esc(lbl)}</span><input type="number" data-k="o.${d.k}" value="${esc(cur)}" min="${d.min || 0}" max="${d.max || 9999}"></label>`;
        return `<label class="phk-f"><span>${esc(lbl)}</span><input type="text" data-k="o.${d.k}" value="${esc(cur || "")}" placeholder="${esc(this.t("hacker.auto"))}"></label>`;
      }).join("");
      const p = this.openPanel(`<div class="phk-panel-h">${esc(this.t("hacker.t." + c.type))}<button type="button" class="phk-close">✕</button></div>
        <div class="phk-panel-b phk-form">
          <label class="phk-f"><span>${esc(this.t("hacker.f.title"))}</span><input type="text" data-k="title" value="${esc(c.title || "")}" placeholder="${esc(this.t("hacker.auto"))}"></label>
          ${sel("mode", c.mode, ["anim", "static"], this.t("hacker.f.mode"))}
          ${sel("speed", c.speed, ["slow", "normal", "fast"], this.t("hacker.f.speed"))}
          ${sel("colorSel", isCustom ? "custom" : (c.color || "tile"), colorVals, this.t("hacker.f.color"))}
          <label class="phk-f phk-custom" ${isCustom ? "" : "hidden"}><span>${esc(this.t("hacker.f.custom"))}</span><input type="color" data-k="customColor" value="${esc(isCustom ? c.color : "#33ff66")}"></label>
          <label class="phk-f phk-fc"><input type="checkbox" data-k="top" ${c.top ? "checked" : ""}> <span>${esc(this.t("hacker.f.top"))}</span></label>
          ${own ? `<h4>${esc(this.t("hacker.f.own"))}</h4>${own}` : ""}
          <div class="phk-actions"><button type="button" class="phk-ok">${esc(this.t("hacker.ok"))}</button><button type="button" class="phk-cancel">${esc(this.t("hacker.cancel"))}</button></div>
        </div>`, "phk-csettings");
      const colorSel = p.querySelector('[data-k="colorSel"]');
      colorSel.addEventListener("change", () => { p.querySelector(".phk-custom").hidden = colorSel.value !== "custom"; });
      p.querySelector(".phk-close").addEventListener("click", () => this.closePanel());
      p.querySelector(".phk-cancel").addEventListener("click", () => this.closePanel());
      p.querySelector(".phk-ok").addEventListener("click", () => {
        const val = (k) => { const el = p.querySelector(`[data-k="${k}"]`); return el ? (el.type === "checkbox" ? el.checked : el.value) : undefined; };
        c.title = String(val("title") || "").slice(0, 60);
        c.mode = val("mode") === "static" ? "static" : "anim";
        c.speed = ["slow", "normal", "fast"].includes(val("speed")) ? val("speed") : "normal";
        const cs = val("colorSel");
        c.color = cs === "custom" ? (fromHex(val("customColor")) ? val("customColor") : "tile") : cs;
        c.top = !!val("top");
        for (const d of T.opts || []) {
          let v = val("o." + d.k);
          if (d.type === "number") v = Math.max(d.min || 0, Math.min(d.max || 9999, Number(v) || d.def));
          if (d.type === "text") v = String(v || "").slice(0, 80);
          c.o[d.k] = v;
        }
        this.closePanel();
        this.remount(id);
        this.save();
      });
    }

    /* ---------- Messages minutes / timed messages ---------- */
    messagesList() {
      const s = this.ctx.settings;
      const out = [];
      for (const [k, text] of Object.entries(MESSAGES)) if (s["msg_" + k] !== false) out.push(text);
      for (const x of String(s.customMessages || "").split(/[,;\n]/)) { const t = x.trim().toUpperCase().slice(0, 22); if (t) out.push(t); }
      return out;
    }

    armMessage() {
      const s = this.ctx.settings;
      const every = Math.max(0.5, Number(s.messageEvery) || 5) * 60000;
      // Un peu de hasard : entre 70 % et 130 % de l'intervalle / some randomness.
      this.msgIn = s.messages === false ? Infinity : every * (0.7 + Math.random() * 0.6);
    }

    showBanner(text, ms) {
      const el = this.bannerEl;
      if (!el || !this.root) return;
      const rows = F.render(text);
      const alarm = ALARM.test(text);
      el.className = "phk-banner" + (alarm ? " phk-denied" : "");
      el.innerHTML = `<pre>${esc(rows.join("\n"))}</pre>`;
      const cols = Math.max(...rows.map((r) => r.length));
      const W = this.root.clientWidth || 600;
      el.style.setProperty("--phk-bsize", Math.max(5, Math.min(22, (W * 0.88) / (cols * 0.62))) + "px");
      el.hidden = false;
      // Alerte : les bordures des composants clignotent en rouge / alarm: borders flash red.
      if (alarm && this.ctx.settings.messageAlert !== false) this.root.classList.add("phk-alarm");
      if (this.ctx.settings.sound === true) beep(alarm ? 180 : 990, 0.35, 0.05, alarm ? "sawtooth" : "sine");
      clearTimeout(this.bannerTimer);
      this.bannerTimer = setTimeout(() => { el.hidden = true; if (this.root) this.root.classList.remove("phk-alarm"); }, ms);
    }

    /* ---------- Boucle / loop ---------- */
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
      if (this.bg) this.bg.step(dt);
      for (const r of this.live.values()) { try { r.pane.step(dt); } catch (e) { /* un composant n'arrete pas les autres */ } }
      this.msgIn -= dt;
      if (this.msgIn <= 0) {
        const list = this.messagesList();
        if (list.length) this.showBanner(pick(list), Math.max(1, Number(this.ctx.settings.messageDuration) || 3) * 1000);
        this.armMessage();
      }
    }

    /* ---------- Hacker typer (inchange / unchanged) ---------- */
    openTyper() {
      if (this.typer) return;
      const pal = paletteOf(this.ctx.settings.palette, "green");
      const ov = document.createElement("div");
      ov.className = "pw-hacker phk-typer";
      ov.tabIndex = -1;
      for (const [k, v] of Object.entries(pal)) ov.style.setProperty("--phk-" + k, v);
      ov.innerHTML = `<pre class="phk-typer-text"></pre><div class="phk-banner" hidden></div>
        <div class="phk-typer-help">${esc(this.t("hacker.typer.help"))}</div>
        <button type="button" class="phk-typer-close" aria-label="${esc(this.t("hacker.typer.close"))}">✕</button>`;
      document.body.appendChild(ov);
      const textEl = ov.querySelector(".phk-typer-text");
      const src = C.typerText();
      let pos = 0, alt = 0, caps = 0;
      const speed = 4;
      const typeMore = () => {
        pos += speed;
        if (pos > src.length) pos = speed;
        const lines = src.slice(0, pos).split("\n");
        const max = Math.max(10, Math.floor(window.innerHeight / 18));
        textEl.innerHTML = esc(lines.slice(-max).join("\n")) + '<span class="phk-cur">█</span>';
        if (this.ctx.settings.sound === true) beep(1500 + rnd(800), 0.012, 0.01);
      };
      const host = { root: ov, bannerEl: ov.querySelector(".phk-banner"), ctx: this.ctx };
      const banner = (t) => this.showBanner.call(host, t, 2500);
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); this.closeTyper(); return; }
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Alt") { if (++alt >= 3) { alt = 0; banner("ACCESS GRANTED"); } return; }
        if (e.key === "CapsLock") { if (++caps >= 3) { caps = 0; banner("ACCESS DENIED"); } return; }
        alt = 0; caps = 0;
        typeMore();
      };
      ov.querySelector(".phk-typer-close").addEventListener("click", (e) => { e.stopPropagation(); this.closeTyper(); });
      ov.addEventListener("pointerdown", (e) => { if (e.target.closest(".phk-typer-close")) return; e.preventDefault(); typeMore(); });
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
      const editing = this.editing;
      this.teardown();
      this.init();
      this.setEditing(editing);
    }

    teardown() {
      this.stop();
      clearTimeout(this.bannerTimer);
      if (this.io) this.io.disconnect();
      if (this._onVis) document.removeEventListener("visibilitychange", this._onVis);
      if (this._onEdit) document.removeEventListener("piboard:editing", this._onEdit);
      if (this.onUp) { window.removeEventListener("pointermove", this.onMove); window.removeEventListener("pointerup", this.onUp); window.removeEventListener("pointercancel", this.onUp); }
      this.closePanel();
      for (const id of Array.from(this.live.keys())) this.unmount(id);
      this.bg = null;
      if (this.ctx.el) this.ctx.el.innerHTML = "";
      this.root = null;
    }

    destroy() {
      this.closeTyper();
      this.teardown();
    }
  }

  HackerWidget._palettes = PALETTES;
  HackerWidget._presets = PRESETS;
  HackerWidget._normalize = normalize;
  HackerWidget._restack = restack;
  HackerWidget._legacy = legacyComponents;
  HackerWidget._variant = variant;
  HackerWidget._fromHex = fromHex;
  HackerWidget.GRID = GRID;
  window.PiBoard.registerWidget("hacker", HackerWidget);
})();
