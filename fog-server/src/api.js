const express = require("express");
const cors = require("cors");

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

function setupApi({ app, server, wss, config, client, spots, summary, snapshot, requestBarrier }) {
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
  app.post("/api/barrier", (req, res) => {
    res.status(202).json(requestBarrier(req.body?.action));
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
}

module.exports = { setupApi, fail };
