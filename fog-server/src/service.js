const http = require("node:http");
const path = require("node:path");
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
    staleMs: Number(process.env.STALE_MS) || 7000,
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
  };
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 8192 });
  const client = mqtt.connect(config.mqttUrl, {
    protocolVersion: 4,
    reconnectPeriod: 1000,
  });
  let closing = false;
  // 1. Compter les places pour le téléphone.
  function summary() {
    const total = spots.length;
    const freeIds = [];
    let occupees = 0;
    for (const spot of spots) {
      if (spot.etat === "LIBRE") freeIds.push(spot.id);
      if (spot.etat === "OCCUPEE") occupees++;
    }
    const libres = freeIds.length;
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
  // REST et WebSocket utilisent la même règle.
  function requestBarrier(action) {
    if (action !== "OPEN" && action !== "CLOSE")
      fail(400, "Action attendue : OPEN ou CLOSE");
    if (!client.connected || !access.online)
      fail(503, "Le nœud accès est hors ligne");

    const parking = summary();
    if (action === "OPEN" && parking.full)
      fail(409, "Ouverture refusée : les deux places sont occupées");
    if (action === "OPEN" && parking.horsLigne > 0)
      fail(409, "Ouverture refusée : capteur hors ligne");

    // Une commande ne doit jamais être rejouée à la reconnexion.
    const command = { action };
    client.publish(config.prefix + "/access/command", JSON.stringify(command), {
      qos: 1, retain: false,
    });
    store.add("command", action, command);
    return command;
  }

  function updateSpot(spot, data) {
    if (!["LIBRE", "OCCUPEE", "HORS_LIGNE"].includes(data.etat)) return;
    const offline = data.etat === "HORS_LIGNE";
    if (!offline) {
      if (!Number.isFinite(data.distance)) return;
      if (data.distance < 0 || data.distance > 500) return;
    }

    const labels = { LIBRE: "Libre", OCCUPEE: "Occupée", HORS_LIGNE: "Hors ligne" };
    const previous = spot.etat;
    spot.etat = data.etat;
    spot.state = labels[data.etat];
    spot.distance = offline ? null : data.distance;
    spot.maj = new Date().toISOString();
    if (previous !== spot.etat)
      store.add("place", `${spot.id} : ${spot.state}`, { ...spot });
    broadcast();
  }

  function updateAccess(data) {
    if (
      typeof data.online !== "boolean" ||
      !["OPEN", "CLOSED", "INCONNUE"].includes(data.barrier)
    )
      return;
    const previous = access.barrier;
    const wasOnline = access.online;
    access.online = data.online;
    access.barrier = data.barrier;
    access.lastSeen = new Date().toISOString();
    if (previous !== access.barrier || wasOnline !== access.online)
      store.add(
        "barrier",
        `Barrière : ${access.online ? access.barrier : "hors ligne"}`,
      );
    broadcast();
  }

  const accessTopic = config.prefix + "/access/state";
  client.on("connect", () => {
    client.subscribe(
      [
        `${config.prefix}/places/+/state`,
        accessTopic,
      ],
      { qos: 1 },
    );
    store.add("mqtt", "Fog connecté au broker");
    broadcast();
  });
  client.on("error", (err) => console.error("MQTT :", err.message));
  function markOffline(spot) {
    spot.etat = "HORS_LIGNE";
    spot.state = "Hors ligne";
    spot.distance = null;
  }

  client.on("offline", () => {
    for (const spot of spots) markOffline(spot);
    access.online = false;
    access.barrier = "INCONNUE";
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
    } catch (err) {
      console.error("Message MQTT ignoré :", err.message);
    }
  });

  // Le Fog vérifie la date de réception du dernier message de chaque nœud.
  function checkConnections() {
    const limit = Date.now() - config.staleMs;
    let changed = false;
    for (const spot of spots) {
      if (spot.etat !== "HORS_LIGNE" && Date.parse(spot.maj) < limit) {
        markOffline(spot);
        store.add("offline", `${spot.id} : capteur hors ligne`);
        changed = true;
      }
    }
    if (access.online && Date.parse(access.lastSeen) < limit) {
      access.online = false;
      access.barrier = "INCONNUE";
      store.add("offline", "Nœud accès hors ligne");
      changed = true;
    }
    if (changed) broadcast();
  }

  const staleTimer = setInterval(checkConnections, Math.min(1000, config.staleMs));
  // API REST et connexion WebSocket du téléphone.
  setupApi({ app, wss, config, client, spots, summary, snapshot, requestBarrier });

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
    snapshot,
    async close() {
      closing = true;
      clearInterval(staleTimer);
      for (const socket of wss.clients) socket.terminate();
      await new Promise((resolve) => client.end(false, {}, resolve));
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      store.close();
    },
  };
}
module.exports = { startServer };
