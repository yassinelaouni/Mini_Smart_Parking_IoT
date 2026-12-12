const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const mqtt = require("mqtt");
const { WebSocket } = require("ws");
const { createBroker } = require("../broker");
const { startServer } = require("../src/service");
const { createSimulator } = require("../simulator");
const { createStore } = require("../src/store");
async function until(fn, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error("Condition non atteinte");
}
test("MQTT → Fog → REST/WebSocket → commande → acquittement", async (t) => {
  const broker = await createBroker(0, "127.0.0.1");
  const mqttUrl = `mqtt://127.0.0.1:${broker.port}`;
  const fog = await startServer({
    port: 0,
    mqttUrl,
    dbPath: ":memory:",
    simulation: true,
    optionalGuards: true,
    staleMs: 450,
    commandTimeoutMs: 350,
    apiKey: "test-key",
  });
  let sim = createSimulator({ mqttUrl, intervalMs: 80, optionalGuards: true, autoCloseMs: 650 });
  const publisher = mqtt.connect(mqttUrl, { protocolVersion: 4 });
  const base = `http://127.0.0.1:${fog.port}`;
  async function api(route, body) {
    const response = await fetch(base + route, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-api-key": "test-key" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }
  t.after(async () => {
    if (sim) await sim.close();
    await new Promise((r) => publisher.end(false, {}, r));
    await fog.close();
    await broker.close();
  });
  await until(
    () => fog.snapshot().summary.libres === 2 && fog.snapshot().access.online,
  );
  await t.test("authentification et validation REST", async () => {
    assert.equal((await fetch(base + "/api/state")).status, 401);
    assert.equal(
      (await api("/api/barrier", { action: "INVALID" })).status,
      400,
    );
    assert.equal(
      (
        await api("/api/simulation", {
          type: "place",
          id: "bad",
          etat: "LIBRE",
        })
      ).status,
      400,
    );
  });
  await t.test("WebSocket reçoit un état réel initial", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${fog.port}/ws?token=test-key`);
    const data = await new Promise((resolve, reject) => {
      ws.once("message", (d) => resolve(JSON.parse(d)));
      ws.once("error", reject);
    });
    assert.equal(data.summary.total, 2);
    ws.close();
  });
  await t.test("ouverture acquittée et fermeture automatique", async () => {
    assert.equal((await api("/api/barrier", { action: "OPEN" })).status, 202);
    await until(
      () =>
        fog.snapshot().access.barrier === "OPEN" &&
        !fog.snapshot().pending.length,
    );
    assert.ok(fog.snapshot().history.some((e) => e.type === "command_ack"));
    await until(() => fog.snapshot().access.barrier === "CLOSED");
  });
  await t.test("parking complet : refus mobile et badge", async () => {
    for (const id of ["P17-1", "P17-2"])
      await api("/api/simulation", { type: "place", id, etat: "OCCUPEE" });
    await until(() => fog.snapshot().summary.full);
    assert.equal((await api("/api/barrier", { action: "OPEN" })).status, 409);
    await api("/api/simulation", { type: "badge", uid: "DEADBEEF" });
    await until(() =>
      fog.snapshot().history.some((e) => e.type === "badge_denied"),
    );
    assert.equal(fog.snapshot().access.barrier, "CLOSED");
  });
  await t.test("badge inconnu refusé et badge autorisé ouvre", async () => {
    await api("/api/simulation", { type: "reset" });
    await until(() => fog.snapshot().summary.libres === 2);
    await api("/api/simulation", { type: "badge", uid: "FFFFFFFF" });
    await until(() =>
      fog.snapshot().history.some((e) => e.detail.uid === "FFFFFFFF"),
    );
    assert.equal(fog.snapshot().access.barrier, "CLOSED");
    await api("/api/simulation", { type: "badge", uid: "DEADBEEF" });
    await until(() => fog.snapshot().access.barrier === "OPEN");
    await api("/api/barrier", { action: "CLOSE" });
    await until(
      () =>
        fog.snapshot().access.barrier === "CLOSED" &&
        !fog.snapshot().pending.length,
    );
  });
  await t.test(
    "perte de télémétrie détectée et ouverture bloquée",
    async () => {
      await sim.close();
      sim = null;
      await until(
        () =>
          fog.snapshot().summary.horsLigne === 2 &&
          !fog.snapshot().access.online,
      );
      assert.equal((await api("/api/barrier", { action: "OPEN" })).status, 503);
    },
  );
  await t.test("délai de commande sans faux acquittement", async () => {
    function sendState() {
      for (const id of ["P17-1", "P17-2"])
        publisher.publish(
          `parking/17/places/${id}/state`,
          JSON.stringify({ etat: "LIBRE", distance: 120 }),
        );
      publisher.publish(
        "parking/17/access/state",
        JSON.stringify({
          online: true,
          barrier: "CLOSED",
          bootId: "timeout-test",
        }),
      );
    }
    sendState();
    await until(
      () => fog.snapshot().summary.libres === 2 && fog.snapshot().access.online,
    );
    assert.equal((await api("/api/barrier", { action: "OPEN" })).status, 202);
    await until(() =>
      fog.snapshot().history.some((e) => e.type === "command_timeout"),
    );
    assert.equal(fog.snapshot().access.barrier, "CLOSED");
  });
});
test("mode matériel : simulation interdite, anciens états retained et mesures invalides ignorés", async (t) => {
  const broker = await createBroker(0, "127.0.0.1");
  const mqttUrl = `mqtt://127.0.0.1:${broker.port}`;
  const publisher = mqtt.connect(mqttUrl, { protocolVersion: 4 });
  await new Promise(resolve => publisher.once("connect", resolve));
  await new Promise(resolve => publisher.publish("parking/17/places/P17-1/state", JSON.stringify({ etat: "LIBRE", distance: 100 }), { retain: true, qos: 1 }, resolve));
  const fog = await startServer({ port: 0, mqttUrl, dbPath: ":memory:", simulation: false });
  t.after(async () => { await new Promise(r => publisher.end(false, {}, r)); await fog.close(); await broker.close(); });
  await until(() => fog.snapshot().mqtt);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(fog.snapshot().summary.horsLigne, 2);
  publisher.publish("parking/17/places/P17-1/state", JSON.stringify({ etat: "LIBRE", distance: "invalid" }));
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(fog.snapshot().summary.horsLigne, 2);
  const response = await fetch(`http://127.0.0.1:${fog.port}/api/simulation`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "reset" }) });
  assert.equal(response.status, 403);
  publisher.publish("parking/17/places/P17-1/state", JSON.stringify({ etat: "LIBRE", distance: 100 }));
  await until(() => fog.snapshot().summary.libres === 1);
});

test("historique SQLite conservé après redémarrage", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "parking-test-"));
  const filename = path.join(directory, "parking.sqlite");
  const store = await createStore(filename);
  store.add("badge", "Accès refusé", { uid: "FFFFFFFF" });
  store.close();
  const reopened = await createStore(filename);
  assert.equal(reopened.list()[0].detail.uid, "FFFFFFFF");
  reopened.close();
  fs.unlinkSync(filename);
  fs.rmdirSync(directory);
});
