const http = require("node:http");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const express = require("express");
const cors = require("cors");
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
    badges: (process.env.ALLOWED_BADGES || "DEADBEEF,11223344")
      .split(",")
      .map((s) => s.trim().toUpperCase()),
    dbPath:
      process.env.DB_PATH ||
      path.join(__dirname, "..", "storage", "parking.sqlite"),
    ...options,
  };
  const store = await createStore(config.dbPath);
  const spots = ["P17-1", "P17-2"].map((id) => ({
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
  const pending = new Map();
  const seenBadges = new Map();
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const client = mqtt.connect(config.mqttUrl, {
    clientId: `fog-17-${randomUUID().slice(0, 8)}`,
    protocolVersion: 4,
    reconnectPeriod: 1000,
  });
  let closing = false;
  function summary() {
    const libres = spots.filter((p) => p.etat === "LIBRE").length;
    const occupees = spots.filter((p) => p.etat === "OCCUPEE").length;
    const horsLigne = 2 - libres - occupees;
    return {
      total: 2,
      libres,
      occupees,
      horsLigne,
      freeIds: spots.filter((p) => p.etat === "LIBRE").map((p) => p.id),
      full: occupees === 2,
      available: horsLigne === 0 && libres > 0,
    };
  }
  function snapshot() {
    const { pending: _pending, ...mobileState } = stateSnapshot();
    return mobileState;
  }
  function stateSnapshot() {
    return {
      type: "snapshot",
      mode: config.simulation ? "simulation" : "materiel",
      mqtt: client.connected,
      spots,
      summary: summary(),
      access,
      pending: [...pending.values()].map((p) => p.command),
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
  function event(type, message, detail) {
    store.add(type, message, detail);
  }
  function changed() {
    publishSummary();
    broadcast();
  }
  function fail(status, message) {
    const err = new Error(message);
    err.status = status;
    throw err;
  }
  function requestBarrier(action, source = "mobile") {
    if (!["OPEN", "CLOSE"].includes(action))
      fail(400, "Action attendue : OPEN ou CLOSE");
    if (!client.connected || !access.online)
      fail(503, "Le nœud accès est hors ligne");
    if (pending.size) fail(409, "Une commande attend déjà son acquittement");
    if (config.optionalGuards && action === "OPEN" && !summary().available)
      fail(409, "Ouverture refusée : parking complet ou capteurs hors ligne");
    const command = {
      id: randomUUID(),
      action,
      source,
      bootId: access.bootId,
      issuedAt: Date.now(),
      ttlMs: config.commandTimeoutMs,
    };
    const timer = setTimeout(() => {
      pending.delete(command.id);
      event(
        "command_timeout",
        "Commande non acquittée par la barrière",
        command,
      );
      broadcast();
    }, config.commandTimeoutMs);
    pending.set(command.id, { command, timer });
    event(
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
  client.on("connect", () => {
    client.subscribe(
      [
        `${config.prefix}/places/+/state`,
        `${config.prefix}/access/state`,
        `${config.prefix}/access/ack`,
        `${config.prefix}/access/badge`,
      ],
      { qos: 1 },
    );
    event("mqtt", "Fog connecté au broker");
    changed();
  });
  client.on("error", (err) => console.error("MQTT :", err.message));
  client.on("offline", () => {
    spots.forEach((p) =>
      Object.assign(p, { etat: "HORS_LIGNE", state: "Hors ligne" }),
    );
    access.online = false;
    if (!closing) {
      event("mqtt", "Connexion au broker perdue");
      broadcast();
    }
  });
  client.on("message", (topic, payload, packet) => {
    if (closing) return;
    try {
      const data = JSON.parse(payload.toString());
      if (packet.retain) return; // Old retained device state is not a heartbeat.
      const spot = spots.find(
        (p) => topic === `${config.prefix}/places/${p.id}/state`,
      );
      if (spot) {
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
          event("place", `${spot.id} : ${spot.state}`, { ...spot });
        changed();
      } else if (topic === `${config.prefix}/access/state`) {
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
          event(
            "barrier",
            `Barrière : ${access.online ? access.barrier : "hors ligne"}`,
          );
        broadcast();
      } else if (topic === `${config.prefix}/access/ack`) {
        const item = pending.get(data.id);
        if (!item || typeof data.ok !== "boolean") return;
        clearTimeout(item.timer);
        pending.delete(data.id);
        // Physical state is taken from telemetry, never inferred from a request.
        event(
          data.ok ? "command_ack" : "command_rejected",
          data.ok
            ? "Commande exécutée par la barrière"
            : `Commande refusée : ${String(data.reason || "interverrouillage").slice(0, 100)}`,
          { id: data.id },
        );
        broadcast();
      } else if (topic === `${config.prefix}/access/badge`) {
        if (
          typeof data.uid !== "string" ||
          !/^[0-9A-F]{8,20}$/i.test(data.uid) ||
          typeof data.eventId !== "string" ||
          data.eventId.length > 100
        )
          return;
        if (seenBadges.has(data.eventId)) return;
        seenBadges.set(data.eventId, Date.now());
        const uid = data.uid.toUpperCase();
        if (!config.badges.includes(uid))
          event("badge_denied", "Badge inconnu : accès refusé", { uid });
        else {
          try {
            requestBarrier("OPEN", `badge:${uid}`);
            event("badge_allowed", "Badge autorisé", { uid });
          } catch (err) {
            event("badge_denied", err.message, { uid });
          }
        }
        broadcast();
      }
    } catch (err) {
      console.error("Message MQTT ignoré :", err.message);
    }
  });
  const staleTimer = setInterval(
    () => {
      let dirty = false;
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
          event("offline", `${spot.id} : capteur hors ligne`);
          dirty = true;
        }
      if (
        access.online &&
        Date.now() - Date.parse(access.lastSeen) > config.staleMs
      ) {
        access.online = false;
        event("offline", "Nœud accès hors ligne");
        dirty = true;
      }
      for (const [id, time] of seenBadges)
        if (Date.now() - time > 60000) seenBadges.delete(id);
      if (dirty) changed();
      else {
        publishSummary();
        broadcast();
      }
    },
    Math.min(1000, config.staleMs / 2),
  );
  app.use(cors());
  app.use(express.json({ limit: "8kb" }));
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (config.apiKey && req.get("x-api-key") !== config.apiKey)
      return res.status(401).json({ error: "Clé API incorrecte" });
    next();
  });
  app.get("/api/sante", (req, res) =>
    res.json({
      statut: "ok",
      mqtt: client.connected,
      simulation: config.simulation,
    }),
  );
  app.get("/api/state", (req, res) => res.json(snapshot()));
  app.get("/api/parking", (req, res) => res.json(spots));
  app.get("/api/parking/:id", (req, res) => {
    const spot = spots.find((p) => p.id === req.params.id);
    res.status(spot ? 200 : 404).json(spot || { error: "Place inconnue" });
  });
  app.get("/api/synthese", (req, res) => res.json(summary()));
  // SQLite keeps backend persistence; mobile receives no history endpoint.
  app.post("/api/barrier", (req, res, next) => {
    try {
      res.status(202).json(requestBarrier(req.body.action));
    } catch (err) {
      next(err);
    }
  });
  app.post("/api/simulation", (req, res, next) => {
    try {
      if (!config.simulation) fail(403, "Simulation désactivée");
      if (!client.connected) fail(503, "Broker MQTT indisponible");
      const data = req.body;
      if (data.type === "place") {
        if (
          !spots.some((p) => p.id === data.id) ||
          !["LIBRE", "OCCUPEE", "HORS_LIGNE"].includes(data.etat)
        )
          fail(400, "Place ou état invalide");
      } else if (data.type === "badge") {
        if (typeof data.uid !== "string" || !/^[0-9A-F]{8,20}$/i.test(data.uid))
          fail(400, "UID hexadécimal invalide");
      } else if (data.type !== "reset") fail(400, "Type de simulation inconnu");
      client.publish(`${config.prefix}/simulation`, JSON.stringify(data), {
        qos: 1,
        retain: false,
      });
      res.status(202).json({ accepted: true });
    } catch (err) {
      next(err);
    }
  });
  app.use((err, req, res, next) => {
    res
      .status(err.status || 500)
      .json({ error: err.status ? err.message : "Erreur interne du serveur" });
  });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://localhost");
    if (
      url.pathname !== "/ws" ||
      (config.apiKey && url.searchParams.get("token") !== config.apiKey)
    ) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws) => ws.send(JSON.stringify(snapshot())));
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
      return { ...stateSnapshot(), history: store.list(20) };
    },
    async close() {
      closing = true;
      clearInterval(staleTimer);
      for (const item of pending.values()) clearTimeout(item.timer);
      for (const socket of wss.clients) socket.terminate();
      await new Promise((resolve) => client.end(false, {}, resolve));
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      store.close();
    },
  };
}
module.exports = { startServer };
