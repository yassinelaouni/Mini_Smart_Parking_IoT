const http = require("node:http");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const express = require("express");
const { setupApi, fail } = require("./api");
const mqtt = require("mqtt");
const { WebSocketServer, WebSocket } = require("ws");
const { createStore } = require("./store");

async function startServer(options = {}) {
  const config = {
    port: Number(process.env.PORT) || 3000,
    mqttUrl: process.env.MQTT_URL || "mqtt://127.0.0.1:1883",
    prefix: process.env.MQTT_PREFIX || "parking/17",
    simulation: process.env.SIMULATION === "1",
    optionalGuards: process.env.OPTIONAL_GUARDS === "1",
    staleMs: Number(process.env.STALE_MS) || 7000,
    commandTimeoutMs: Number(process.env.COMMAND_TIMEOUT_MS) || 5000,
    apiKey: process.env.API_KEY || "",
    dbPath:
      process.env.DB_PATH ||
      path.join(__dirname, "..", "storage", "parking.sqlite"),
    ...options,
  };
  const store = await createStore(config.dbPath);
  const spots = ["P1", "P2"].map((id) => ({
    id,
    etat: "HORS_LIGNE",
    state: "Hors ligne",
    distance: null,
    maj: null,
  }));
  const access = {
    online: false,
    barrier: "INCONNUE",
    lastSeen: null,
    bootId: null,
  };
  let pending = null; // Une seule commande à la fois.
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const client = mqtt.connect(config.mqttUrl, {
    clientId: `fog-17-${randomUUID().slice(0, 8)}`,
    protocolVersion: 4,
    reconnectPeriod: 1000,
  });
  let closing = false;
  // 1. Compter les places pour le LCD et le téléphone.
  function summary() {
    const total = spots.length;
    const freeIds = spots.filter(p => p.etat === "LIBRE").map(p => p.id);
    const libres = freeIds.length;
    const occupees = spots.filter(p => p.etat === "OCCUPEE").length;
    const horsLigne = total - libres - occupees;
    return {
      total, libres, occupees, horsLigne, freeIds,
      full: occupees === total,
      available: horsLigne === 0 && libres > 0,
    };
  }

  function snapshot() {
    return {
      type: "snapshot",
      mode: config.simulation ? "simulation" : "materiel",
      mqtt: client.connected,
      commandPending: Boolean(pending),
      spots,
      summary: summary(),
      access,
      time: new Date().toISOString(),
    };
  }
  function broadcast() {
    const payload = JSON.stringify(snapshot());
    for (const socket of wss.clients)
      if (socket.readyState === WebSocket.OPEN) socket.send(payload);
  }
  function publishSummary() {
    if (client.connected)
      client.publish(
        `${config.prefix}/summary`,
        JSON.stringify({ ...summary(), serverTime: Date.now() }),
        { retain: true, qos: 1 },
      );
  }
  function refreshParking() {
    publishSummary();
    broadcast();
  }
  // 2. Transmettre la commande du téléphone au servo via MQTT.
  function requestBarrier(action) {
    if (!["OPEN", "CLOSE"].includes(action))
      fail(400, "Action attendue : OPEN ou CLOSE");
    if (!client.connected || !access.online)
      fail(503, "Le nœud accès est hors ligne");
    if (pending) fail(409, "Une commande attend déjà son acquittement");
    if (config.optionalGuards && action === "OPEN" && !summary().available)
      fail(409, "Ouverture refusée : parking complet ou capteurs hors ligne");
    const command = {
      id: randomUUID(),
      action,
      source: "mobile",
      bootId: access.bootId,
      issuedAt: Date.now(),
      ttlMs: config.commandTimeoutMs,
    };
    const timer = setTimeout(() => {
      pending = null;
      store.add(
        "command_timeout",
        "Commande non acquittée par la barrière",
        command,
      );
      broadcast();
    }, config.commandTimeoutMs);
    pending = { command, timer };
    store.add(
      "command",
      action === "OPEN" ? "Ouverture demandée" : "Fermeture demandée",
      command,
    );
    client.publish(`${config.prefix}/access/command`, JSON.stringify(command), {
      qos: 1,
      retain: false,
    });
    broadcast();
    return command;
  }
  // 3. Les ESP32 envoient les mesures, la position et les confirmations.
  function updateSpot(spot, data) {
    if (!["LIBRE", "OCCUPEE", "HORS_LIGNE"].includes(data.etat)) return;
    if (
      data.etat !== "HORS_LIGNE" &&
      (typeof data.distance !== "number" ||
        !Number.isFinite(data.distance) ||
        data.distance < 0 ||
        data.distance > 500)
    )
      return;
    const previous = spot.etat;
    Object.assign(spot, {
      etat: data.etat,
      state: {
        LIBRE: "Libre",
        OCCUPEE: "Occupée",
        HORS_LIGNE: "Hors ligne",
      }[data.etat],
      distance: data.etat === "HORS_LIGNE" ? null : data.distance,
      maj: new Date().toISOString(),
    });
    if (previous !== spot.etat)
      store.add("place", `${spot.id} : ${spot.state}`, { ...spot });
    refreshParking();
  }

  function updateAccess(data) {
    if (
      typeof data.online !== "boolean" ||
      !["OPEN", "CLOSED", "INCONNUE"].includes(data.barrier) ||
      typeof data.bootId !== "string" ||
      data.bootId.length > 64
    )
      return;
    const previous = access.barrier;
    const wasOnline = access.online;
    Object.assign(access, {
      online: data.online,
      barrier: data.barrier,
      lastSeen: new Date().toISOString(),
      bootId: data.bootId,
    });
    if (previous !== access.barrier || wasOnline !== access.online)
      store.add(
        "barrier",
        `Barrière : ${access.online ? access.barrier : "hors ligne"}`,
      );
    broadcast();
  }

  function confirmCommand(data) {
    if (!pending || pending.command.id !== data.id || typeof data.ok !== "boolean") return;
    clearTimeout(pending.timer);
    pending = null;
    store.add(
      data.ok ? "command_ack" : "command_rejected",
      data.ok
        ? "Commande exécutée par la barrière"
        : `Commande refusée : ${String(data.reason || "interverrouillage").slice(0, 100)}`,
      { id: data.id },
    );
    broadcast();
  }

  const accessTopic = config.prefix + "/access/state";
  const ackTopic = config.prefix + "/access/ack";
  client.on("connect", () => {
    client.subscribe(
      [
        `${config.prefix}/places/+/state`,
        accessTopic,
        ackTopic,
      ],
      { qos: 1 },
    );
    store.add("mqtt", "Fog connecté au broker");
    refreshParking();
  });
  client.on("error", (err) => console.error("MQTT :", err.message));
  client.on("offline", () => {
    spots.forEach((p) =>
      Object.assign(p, { etat: "HORS_LIGNE", state: "Hors ligne" }),
    );
    access.online = false;
    if (!closing) {
      store.add("mqtt", "Connexion au broker perdue");
      broadcast();
    }
  });
  client.on("message", (topic, payload, packet) => {
    if (closing) return;
    try {
      if (packet.retain) return; // Ignorer les anciens états du broker.
      const data = JSON.parse(payload.toString());
      const spot = spots.find(
        (p) => topic === `${config.prefix}/places/${p.id}/state`,
      );
      if (spot) updateSpot(spot, data);
      else if (topic === accessTopic) updateAccess(data);
      else if (topic === ackTopic) confirmCommand(data);
    } catch (err) {
      console.error("Message MQTT ignoré :", err.message);
    }
  });
  const staleTimer = setInterval(
    () => {
      // Sans nouvelle mesure, le capteur passe hors ligne.
      for (const spot of spots)
        if (
          spot.etat !== "HORS_LIGNE" &&
          Date.now() - Date.parse(spot.maj) > config.staleMs
        ) {
          Object.assign(spot, {
            etat: "HORS_LIGNE",
            state: "Hors ligne",
            distance: null,
          });
          store.add("offline", `${spot.id} : capteur hors ligne`);
        }
      if (
        access.online &&
        Date.now() - Date.parse(access.lastSeen) > config.staleMs
      ) {
        access.online = false;
        store.add("offline", "Nœud accès hors ligne");
      }
      refreshParking();
    },
    Math.min(1000, config.staleMs / 2),
  );
  // 4. API REST et connexion WebSocket du téléphone.
  setupApi({ app, server, wss, config, client, spots, summary, snapshot, requestBarrier });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, "0.0.0.0", resolve);
    });
  } catch (err) {
    closing = true;
    clearInterval(staleTimer);
    await new Promise((resolve) => client.end(true, {}, resolve));
    wss.close();
    store.close();
    throw err;
  }
  return {
    port: server.address().port,
    snapshot: () => {
      return { ...snapshot(), pending: pending ? [pending.command] : [], history: store.list(20) };
    },
    async close() {
      closing = true;
      clearInterval(staleTimer);
      if (pending) clearTimeout(pending.timer);
      for (const socket of wss.clients) socket.terminate();
      await new Promise((resolve) => client.end(false, {}, resolve));
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      store.close();
    },
  };
}
module.exports = { startServer };
