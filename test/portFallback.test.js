/* Port interne avec repli (1.185.0) : port prefere tente d'abord, puis les
   suivants, puis un port libre ; EACCES (winnat Windows) traite comme un
   port occupe ; erreur non prevue relancee. Vrais sockets sur 127.0.0.1. */
"use strict";
const assert = require("assert");
const net = require("net");
const F = require("../server/portFallback");

function listenReal(port) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(port, "127.0.0.1", () => resolve({ server: srv, port: srv.address().port }));
  });
}

(async () => {
  // Port prefere : env > reglage > 8090 ; valeurs invalides ignorees.
  assert.deepStrictEqual(F.preferredPort({}, {}), { port: 8090, source: "default" });
  assert.deepStrictEqual(F.preferredPort({}, { serverPort: 9100 }), { port: 9100, source: "settings" });
  assert.deepStrictEqual(F.preferredPort({ PIBOARD_PORT: "8200" }, { serverPort: 9100 }), { port: 8200, source: "env" });
  assert.strictEqual(F.preferredPort({ PIBOARD_PORT: "abc" }, { serverPort: 80 }).port, 8090, "port < 1024 refuse");
  assert.deepStrictEqual(F.candidates(65534, 10), [65534, 65535, 0], "pas au-dela de 65535");

  // 1. Port libre : obtenu tel quel, pas de repli.
  const probe = await listenReal(0);
  const free = probe.port; await new Promise((r) => probe.server.close(r));
  let r = await F.listenWithFallback(listenReal, free);
  assert.strictEqual(r.port, free); assert.strictEqual(r.fallback, false);
  await new Promise((x) => r.server.close(x));

  // 2. Port occupe (EADDRINUSE) : repli sur un autre port, tentative notee.
  const busy = await listenReal(0);
  r = await F.listenWithFallback(listenReal, busy.port);
  assert.notStrictEqual(r.port, busy.port);
  assert.strictEqual(r.fallback, true);
  assert.deepStrictEqual(r.attempts[0], { port: busy.port, code: "EADDRINUSE" });
  // 8090 est retente au demarrage suivant : une fois libere, il est repris.
  await new Promise((x) => r.server.close(x));
  await new Promise((x) => busy.server.close(x));
  r = await F.listenWithFallback(listenReal, busy.port);
  assert.strictEqual(r.port, busy.port, "port prefere repris des qu'il est libre");
  await new Promise((x) => r.server.close(x));

  // 3. EACCES simule (plage reservee par winnat) sur 8090-8092 : 8093 retenu.
  const tried = [];
  const fake = (port) => {
    tried.push(port);
    if (port >= 8090 && port <= 8092) return Promise.reject(Object.assign(new Error("listen EACCES: permission denied 127.0.0.1:" + port), { code: "EACCES" }));
    return Promise.resolve({ port });
  };
  r = await F.listenWithFallback(fake, 8090);
  assert.strictEqual(r.port, 8093);
  assert.deepStrictEqual(tried, [8090, 8091, 8092, 8093]);
  assert.strictEqual(r.attempts.length, 3);

  // 4. Toute la plage reservee : port 0 (le systeme choisit).
  r = await F.listenWithFallback((p) => (p === 0 ? Promise.resolve({ port: 54321 }) : Promise.reject(Object.assign(new Error("x"), { code: "EACCES" }))), 8090);
  assert.strictEqual(r.port, 54321); assert.strictEqual(r.attempts.length, 10);

  // 5. Erreur non prevue : relancee sans repli.
  let n = 0;
  await assert.rejects(F.listenWithFallback(() => { n++; return Promise.reject(Object.assign(new Error("bad host"), { code: "ENOTFOUND" })); }, 8090), /bad host/);
  assert.strictEqual(n, 1);

  // 6. Message d'echec : rappel winnat sous Windows seulement.
  const e = Object.assign(new Error("listen EACCES"), { code: "EACCES" });
  assert.ok(F.failureMessage(e, "win32").includes("net start winnat"));
  assert.ok(!F.failureMessage(e, "linux").includes("winnat"));

  console.log("portFallback.test.js : OK");
})().catch((e) => { console.error(e); process.exit(1); });
