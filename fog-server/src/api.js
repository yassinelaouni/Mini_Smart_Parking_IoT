const express = require("express");
const cors = require("cors");

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

function setupApi({ audit, store, app, wss, config, client, spots, summary, snapshot, requestBarrier }) {
  app.use(cors());
  app.use(express.json({ limit: "8kb" }));
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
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
  function checkAdmin(token) {
    if (!config.adminToken || token !== config.adminToken)
      fail(403, "Accès administrateur refusé");
  }
  function traceError(err, operation) {
    const result = err.status === 429 ? "RATE_LIMITED" : "DENIED";
    audit("Mobile", err.status === 503 ? "ERREUR" : "TENTATIVE", operation + " : " + err.message, result);
  }
  app.use(["/api/audit", "/api/barrier", "/api/simulation"], (req, res, next) => {
    const auth = req.get("Authorization") || "";
    checkAdmin(auth.startsWith("Bearer ") ? auth.slice(7) : "");
    next();
  });
  app.get("/api/audit", (req, res) => {
    res.json(store.list(100, String(req.query.type || ""), String(req.query.source || "")));
  });
  app.post("/api/barrier", (req, res) => {
    res.status(202).json(requestBarrier(req.body?.action, req.body?.reason));
  });
  app.post("/api/simulation", (req, res) => {
    if (!config.simulation) fail(403, "Simulation désactivée");
    if (!client.connected) fail(503, "Broker MQTT indisponible");
    const data = req.body || {};
    if (data.type === "place") {
      if (
        !spots.some((p) => p.id === data.id) ||
        !["LIBRE", "OCCUPEE", "HORS_LIGNE"].includes(data.etat)
      )
        fail(400, "Place ou état invalide");
    } else if (data.type !== "reset") fail(400, "Type de simulation inconnu");
    client.publish(`${config.prefix}/simulation`, JSON.stringify(data), {
      qos: 1,
      retain: false,
    });
    res.status(202).json({ accepted: true });
  });
  app.use((err, req, res, next) => {
    traceError(err, req.path);
    res
      .status(err.status || 500)
      .json({ error: err.status ? err.message : "Erreur interne du serveur" });
  });
  // Le même canal reçoit les commandes et diffuse les états.
  wss.on("connection", (ws, req) => {
    let admin = false;
    const peer = req.socket.remoteAddress + ":" + req.socket.remotePort;
    audit("Mobile", "CONNEXION", peer);
    ws.on("close", () => audit("Mobile", "COUPURE", peer));
    ws.send(JSON.stringify(snapshot()));
    ws.on("error", (err) => audit("Mobile", "ERREUR", err.message, "ANOMALIE"));
    ws.on("message", (message) => {
      try {
        const command = JSON.parse(message.toString());
        if (command?.type === "auth") {
          admin = false;
          checkAdmin(command.token);
          admin = true;
          audit("Mobile", "CONNEXION", "Admin " + peer);
          return ws.send(JSON.stringify({ type: "admin" }));
        }
        if (command?.type === "logout") {
          admin = false;
          return;
        }
        if (!admin) fail(403, "Accès administrateur requis");
        if (command.type === "audit") {
          const events = store.list(100, String(command.filter || ""), String(command.source || ""));
          return ws.send(JSON.stringify({ type: "audit", events }));
        }
        requestBarrier(command.action, command.reason);
      } catch (err) {
        traceError(err.status ? err : new Error("JSON invalide"), peer);
        const error = err.status ? err.message : "Commande invalide";
        ws.send(JSON.stringify({ type: "error", error }));
      }
    });
  });
}

module.exports = { setupApi, fail };
