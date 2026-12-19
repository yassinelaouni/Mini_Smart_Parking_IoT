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
test("Places → MQTT → Fog → téléphone → barrière", async (t) => {
  const broker = await createBroker(0, "127.0.0.1");
  const mqttUrl = "mqtt://127.0.0.1:" + broker.port;
  const fog = await startServer({
    port: 0, mqttUrl, dbPath: ":memory:", simulation: true, staleMs: 600, adminToken: "test", cooldownMs: 0, debounceMs: 0,
  });
  const sim = createSimulator({ mqttUrl, intervalMs: 80 });
  const base = "127.0.0.1:" + fog.port;
  const ws = new WebSocket("ws://" + base + "/ws");
  const observer = mqtt.connect(mqttUrl);
  const commands = [];
  observer.on("message", (topic, message) => commands.push(JSON.parse(message)));
  let state;
  let error, admin, events;
  ws.on("message", (message) => {
    const data = JSON.parse(message);
    if (data.type === "snapshot") state = data;
    else if (data.type === "admin") admin = true;
    else if (data.type === "audit") events = data.events;
    else error = data.error;
  });
  let stopped = false;
  t.after(async () => {
    ws.close();
    observer.end(true);
    if (!stopped) await sim.close();
    await fog.close();
    await broker.close();
  });

  await new Promise(resolve => observer.subscribe("parking/17/access/command", resolve));
  await until(() => state?.summary.libres === 2 && state.access.online);
  function post(action) {
    return fetch("http://" + base + "/api/barrier", {
      method: "POST", headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
  }
  assert.equal((await fetch("http://" + base + "/api/audit")).status, 403);
  ws.send('{"action":"OPEN"}');
  await until(() => error);
  assert.match(error, /administrateur/);
  error = null;
  ws.send('{"type":"auth","token":"test"}');
  await until(() => admin);
  assert.equal((await post("INVALID")).status, 400);
  ws.send('{"action":"OPEN"}');
  await until(() => state.access.barrier === "OPEN");
  for (const id of ["P1", "P2"])
    sim.simulate({ type: "place", id, etat: "OCCUPEE" });
  await until(() => state.summary.full);
  assert.equal((await post("CLOSE")).status, 202);
  await until(() => state.access.barrier === "CLOSED" && commands.length === 2);
  ws.send('{"action":"OPEN"}');
  await until(() => error);
  assert.match(error, /occupées/);
  ws.send('{"type":"audit","filter":"TENTATIVE","source":"Mobile"}');
  await until(() => events);
  assert.equal(events[0].detail.result, "DENIED");
  assert.ok(events.every(e => e.type === "TENTATIVE" && e.detail.source === "Mobile"));
  ws.send('{"action":"OPEN","reason":"SORTIE"}');
  await until(() => state.access.barrier === "OPEN" && commands.length === 3);
  sim.simulate({ type: "place", id: "P1", etat: "LIBRE" });
  sim.simulate({ type: "place", id: "P2", etat: "HORS_LIGNE" });
  await until(() => state.summary.horsLigne === 1);
  assert.equal((await post("OPEN")).status, 409);
  assert.deepEqual(commands, [{ action: "OPEN" }, { action: "CLOSE" }, {action:"OPEN",reason:"SORTIE"}]);
  await sim.close();
  stopped = true;
  await until(() => !state.access.online && state.summary.horsLigne === 2);
  assert.equal((await post("OPEN")).status, 503);
});
test("mode matériel : simulation interdite, états retained reçus et mesures invalides ignorées", async (t) => {
  const broker = await createBroker(0, "127.0.0.1");
  const mqttUrl = `mqtt://127.0.0.1:${broker.port}`;
  const publisher = mqtt.connect(mqttUrl, { protocolVersion: 4 });
  await new Promise(resolve => publisher.once("connect", resolve));
  await new Promise(resolve => publisher.publish("parking/17/places/P1/state", JSON.stringify({ etat: "LIBRE", distance: 100 }), { retain: true, qos: 1 }, resolve));
  const fog = await startServer({ port: 0, mqttUrl, dbPath: ":memory:", simulation: false, staleMs: 500 });
  t.after(async () => { await new Promise(r => publisher.end(false, {}, r)); await fog.close(); await broker.close(); });
  await until(() => fog.snapshot().mqtt);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(fog.snapshot().summary.horsLigne, 1);
    publisher.publish("parking/17/places/P1/state", JSON.stringify({ etat: "LIBRE", distance: "invalid" }));
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(fog.snapshot().summary.horsLigne, 1);
  const response = await fetch(`http://127.0.0.1:${fog.port}/api/simulation`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "reset" }) });
  assert.equal(response.status, 403);
  publisher.publish("parking/17/places/P1/state", JSON.stringify({ etat: "LIBRE", distance: 100 }));
  await until(() => fog.snapshot().summary.libres === 1);
  await until(() => fog.snapshot().summary.horsLigne === 2);
});

test("historique SQLite conservé après redémarrage", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "parking-test-"));
  const filename = path.join(directory, "parking.sqlite");
  const store = await createStore(filename);
  store.add("barrier", "Barrière ouverte", { action: "OPEN" });
  store.close();
  const reopened = await createStore(filename);
  assert.equal(reopened.list()[0].detail.action, "OPEN");
  reopened.close();
  fs.unlinkSync(filename);
  fs.rmdirSync(directory);
});

test("Une rafale de commandes admin est bloquée et journalisée", async t => {
  const broker = await createBroker(0, "127.0.0.1");
  const mqttUrl = "mqtt://127.0.0.1:" + broker.port;
  const fog = await startServer({port: 0, mqttUrl, dbPath: ":memory:", adminToken: "test"});
  const sim = createSimulator({mqttUrl, intervalMs: 80});
  t.after(async () => { await sim.close(); await fog.close(); await broker.close(); });
  await until(() => fog.snapshot().access.online);
  const base = "http://127.0.0.1:" + fog.port;
  const headers = { Authorization: "Bearer test", "Content-Type": "application/json" };
  const request = {method:"POST", headers, body: JSON.stringify({action:"CLOSE"})};
  assert.equal((await fetch(base + "/api/barrier", request)).status, 202);
  assert.equal((await fetch(base + "/api/barrier", request)).status, 429);
  const events = await (await fetch(base + "/api/audit?type=TENTATIVE", {headers})).json();
  assert.equal(events[0].detail.result, "RATE_LIMITED");
});
