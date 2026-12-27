const http = require("node:http");
const path = require("node:path");
const express = require("express");
const { setupApi, fail } = require("./api");
const mqtt = require("mqtt");
const { WebSocketServer, WebSocket } = require("ws");
const { createStore } = require("./store");
const { startCloudWorker } = require("./cloud-worker");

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
    adminToken: process.env.ADMIN_TOKEN,
    cooldownMs: 1500,
    debounceMs: 150,
    ...options,
  };
  const store = await createStore(config.dbPath);
  const stopCloudWorker = startCloudWorker(store);
  /*
  function audit(source, type, message, result = "OK") {
    const objects = { P1: "capteur", P2: "capteur", Acces: "actionneur", Fog: "serveur Fog", Broker: "broker", Mobile: "client mobile" };
    store.add(type, message, { source, object: objects[source] || "objet non autorisé", result });
    console.info(source, type, result, message);
  }
  */
  function audit(source, type, message, result = "OK", cloudData = {}) {
       const objects = {
        P1: "capteur",
        P2: "capteur",
        Acces: "actionneur",
        Fog: "serveur Fog",
        Broker: "broker",
        Mobile: "client mobile"
      };

      store.add(type, message, {
        source,
        object: objects[source] || "objet non autorisé",
        result,
        cloudData
      });

      console.info(source, type, result, message);
  }
  const previousFog = store.list(1, "", "Fog")[0];
  if (previousFog?.type === "CONNEXION")
    audit("Fog", "COUPURE", "Arrêt inattendu détecté au redémarrage", "ANOMALIE");
  audit("Fog", "CONNEXION", "Démarrage");
  // Les refus ACL de Mosquitto peuvent apparaître uniquement dans son fichier local.
  const stopLogs = require("./broker-log")(config.logPath, audit);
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
    username: "fog",
    password: config.password || process.env.MQTT_PASSWORD,
    will: { topic: config.prefix + "/fog/state", payload: "offline", qos: 1, retain: true },
    protocolVersion: 4,
    reconnectPeriod: 1000,
  }); //Auth Fog f  broker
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
  let lastCommand = 0;
  function requestBarrier(action, reason) {
    if (reason !== undefined && (action !== "OPEN" || !["SORTIE", "URGENCE"].includes(reason)))
      fail(400, "Motif invalide");
    if (action !== "OPEN" && action !== "CLOSE")
      fail(400, "Action attendue : OPEN ou CLOSE");
    if (!client.connected || !access.online)
      fail(503, "Le nœud accès est hors ligne");

    if (Date.now() - lastCommand < config.cooldownMs)
      fail(429, "Attendez avant de renvoyer une commande");
    const parking = summary();
    if (action === "OPEN" && !reason && parking.full)
      fail(409, "Ouverture refusée : les deux places sont occupées");
    if (action === "OPEN" && !reason && parking.horsLigne > 0)
      fail(409, "Ouverture refusée : capteur hors ligne");

    // Une commande ne doit jamais être rejouée à la reconnexion.
    lastCommand = Date.now();
    const command = { action, reason };
    client.publish(config.prefix + "/access/command", JSON.stringify(command), {
      qos: 1, retain: false,
    });
    audit("Mobile", "TENTATIVE", "Commande transmise : " + action + " " + (reason || ""));
    return command;
  }

  function updateSpot(spot, data) {
    const offline = data.etat === "HORS_LIGNE";
    const cm = data.distance;
    const valid = Number.isFinite(cm) && cm >= 2 && cm <= 400 &&
      data.etat === (cm < 50 ? "OCCUPEE" : "LIBRE");//Validation De donnees
    if (offline ? cm !== null : !valid)
      return audit(spot.id, "ERREUR", "Mesure incohérente", "ANOMALIE");
    if (valid && spot.etat !== "HORS_LIGNE" && spot.etat !== data.etat && // Anti-rebond
        Date.now() - Date.parse(spot.maj) < config.debounceMs)
      return audit(spot.id, "ERREUR", "Rebond ignoré", "ANOMALIE");

    const labels = { LIBRE: "Libre", OCCUPEE: "Occupée", HORS_LIGNE: "Hors ligne" };
    const previous = spot.etat;
    spot.etat = data.etat;
    spot.state = labels[data.etat];
    spot.distance = offline ? null : data.distance;
    spot.maj = new Date().toISOString();
    if (previous !== spot.etat) {

      const type = offline
        ? "COUPURE"
        : previous === "HORS_LIGNE"
            ? "CONNEXION"
            : "ETAT";

      audit(
        spot.id,
        type,
        spot.state,
        "OK",
        {
            eventType: "ETAT",
            placeId: spot.id,
            value: {
                etat: spot.etat,
                distance: spot.distance,
                occupation: summary().occupees
            }
        }
      );
    }
    broadcast();
  }

  function updateAccess(data) {
    if (
      typeof data.online !== "boolean" ||
      (data.online ? !["OPEN", "CLOSED"].includes(data.barrier) : data.barrier !== "INCONNUE")
    )
      return audit("Acces", "ERREUR", "État invalide", "ANOMALIE");
    const previous = access.barrier;
    const wasOnline = access.online;
    access.online = data.online;
    access.barrier = data.barrier;
    access.lastSeen = new Date().toISOString();
    /*
    if (previous !== access.barrier || wasOnline !== access.online)
      audit("Acces", !access.online ? "COUPURE" : wasOnline ? "ETAT" : "CONNEXION", access.barrier);
    */
    if (previous !== access.barrier || wasOnline !== access.online) {

      const type = !access.online
        ? "COUPURE"
        : wasOnline
            ? "ETAT"
            : "CONNEXION";

      audit(
        "Acces",
        type,
        access.barrier,
        "OK",
        {
            eventType: "BARRIER",
            placeId: "ACCESS",
            value: {
                online: access.online,
                barrier: access.barrier
            }
        }
      );
    }
    broadcast();
  }

  const accessTopic = config.prefix + "/access/state";
  client.on("connect", () => {
    client.subscribe(
      [
        `${config.prefix}/places/+/state`,
        accessTopic,
        config.prefix + "/access/rejection",
        "$SYS/broker/log/+",
      ],
      { qos: 1 },
    );
    client.publish(config.prefix + "/fog/state", "online", { retain: true, qos: 1 });
    audit("Broker", "CONNEXION", "Fog connecté au broker");
    broadcast();
  });
  client.on("error", (err) => audit("Broker", "ERREUR", err.message, "ANOMALIE"));
  function markOffline(spot) {
    spot.etat = "HORS_LIGNE";
    spot.state = "Hors ligne";
    spot.distance = null;
  }

  function offlineSpot(id) {
    return { eventType: "ETAT", placeId: id,
      value: { etat: "HORS_LIGNE", distance: null, occupation: summary().occupees } };
  }
  function offlineAccess() {
    return { eventType: "BARRIER", placeId: "ACCESS", value: { online: false, barrier: "INCONNUE" } };
  }

  client.on("offline", () => {
    for (const spot of spots) {
      if (spot.etat === "HORS_LIGNE") continue;
      markOffline(spot);
      if (!closing) audit(spot.id, "COUPURE", `${spot.id} : broker perdu`, "OK", offlineSpot(spot.id));
    }
    if (access.online && !closing) audit("Acces", "COUPURE", "Accès : broker perdu", "OK", offlineAccess());
    access.online = false;
    access.barrier = "INCONNUE";
    if (!closing) {
      audit("Broker", "COUPURE", "Connexion au broker perdue");
      broadcast();
    }
  });
  client.on("message", (topic, payload) => {
    if (closing) return;
    if (topic.startsWith("$SYS/")) {
      const line = payload.toString().slice(0, 350);
      if (/denied|not authori[sz]ed|bad user|authenticat.*fail/i.test(line))
        audit("Inconnu", "TENTATIVE", line, "DENIED");
      else if (/new client connected|disconnected|timeout|closed its connection/i.test(line))
        audit("Broker", /new client/i.test(line) ? "CONNEXION" : "COUPURE", line);
      return;
    }
    if (topic.endsWith("/access/rejection"))
      return audit("Acces", "TENTATIVE", "Ouverture refusée localement", "DENIED");
    try {
      const data = JSON.parse(payload.toString());
      if (!data || typeof data !== "object") throw new Error();
      const spot = spots.find(
        (p) => topic === `${config.prefix}/places/${p.id}/state`,
      );
      if (spot) updateSpot(spot, data);
      else if (topic === accessTopic) updateAccess(data);
      else audit("Inconnu", "ERREUR", "Topic inconnu", "ANOMALIE");
    } catch (err) {
      audit(topic === accessTopic ? "Acces" : topic.split("/").at(-2), "ERREUR", "JSON invalide", "ANOMALIE");
    }
  });

  // Le Fog vérifie la date de réception du dernier message de chaque nœud.
  function checkConnections() {
    const limit = Date.now() - config.staleMs;
    let changed = false;
    for (const spot of spots) {
      if (spot.etat !== "HORS_LIGNE" && Date.parse(spot.maj) < limit) { // Stale Detection
        markOffline(spot);
        audit(spot.id, "COUPURE", `${spot.id} : capteur hors ligne`, "OK", offlineSpot(spot.id));
        changed = true;
      }
    }
    if (access.online && Date.parse(access.lastSeen) < limit) {
      access.online = false;
      access.barrier = "INCONNUE";
      audit("Acces", "COUPURE", "Nœud accès hors ligne", "OK", offlineAccess());
      changed = true;
    }
    if (changed) broadcast();
  }

  const staleTimer = setInterval(checkConnections, Math.min(1000, config.staleMs));
  // API REST et connexion WebSocket du téléphone.
  setupApi({ audit, store, app, wss, config, client, spots, summary, snapshot, requestBarrier });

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
    stopLogs();
    store.close();
    throw err;
  }
  return {
    port: server.address().port,
    snapshot,
    async close() {
      closing = true;
      clearInterval(staleTimer);
      audit("Fog", "COUPURE", "Arrêt du Fog");
      if (client.connected) client.publish(config.prefix + "/fog/state", "offline", { retain: true });
      for (const socket of wss.clients) socket.terminate();
      await new Promise((resolve) => client.end(false, {}, resolve));
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      stopLogs();
      stopCloudWorker();
      store.close();
    },
  };
}
module.exports = { startServer };
