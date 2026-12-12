// Uses the same MQTT contract as the two ESP32 nodes. No direct writes to Fog state.
const mqtt = require("mqtt");
const { randomUUID } = require("node:crypto");

function createSimulator(options = {}) {
  const prefix = options.prefix || process.env.MQTT_PREFIX || "parking/17";
  const bootId = randomUUID();
  const client = mqtt.connect(
    options.mqttUrl || process.env.MQTT_URL || "mqtt://127.0.0.1:1883",
    {
      protocolVersion: 4,
      clientId: `sim-17-${randomUUID().slice(0, 8)}`,
      reconnectPeriod: 500,
      will: {
        topic: `${prefix}/access/state`,
        payload: JSON.stringify({ online: false, barrier: "INCONNUE", bootId }),
        retain: false,
        qos: 1,
      },
    },
  );
  const places = { "P17-1": "LIBRE", "P17-2": "LIBRE" };
  let barrier = "CLOSED";
  let available = false;
  let summaryAt = 0;
  let closeAt = 0;
  const seen = new Set();
  const guards = options.optionalGuards ?? process.env.OPTIONAL_GUARDS === "1";
  function publish(suffix, data) {
    if (client.connected)
      client.publish(`${prefix}/${suffix}`, JSON.stringify(data), {
        qos: 1,
        retain: false,
      });
  }
  function telemetry() {
    for (const [id, etat] of Object.entries(places))
      publish(`places/${id}/state`, {
        etat,
        distance: etat === "HORS_LIGNE" ? null : etat === "LIBRE" ? 120 : 20,
      });
    publish("access/state", { online: true, barrier, bootId });
  }
  function simulate(data) {
    if (data.type === "place" && Object.hasOwn(places, data.id))
      places[data.id] = data.etat;
    if (data.type === "badge")
      publish("access/badge", {
        uid: data.uid.toUpperCase(),
        eventId: randomUUID(),
      });
    if (data.type === "reset") {
      places["P17-1"] = "LIBRE";
      places["P17-2"] = "LIBRE";
      barrier = "CLOSED";
      closeAt = 0;
    }
    telemetry();
  }
  client.on("connect", () => {
    client.subscribe(
      [`${prefix}/summary`, `${prefix}/access/command`, `${prefix}/simulation`],
      { qos: 1 },
    );
    telemetry();
  });
  client.on("error", (err) => console.error("Simulateur MQTT :", err.message));
  client.on("message", (topic, payload, packet) => {
    try {
      const data = JSON.parse(payload.toString());
      if (topic.endsWith("/summary")) {
        available = data.available === true;
        summaryAt = Date.now();
      } else if (topic.endsWith("/simulation") && !packet.retain)
        simulate(data);
      else if (topic.endsWith("/access/command") && !packet.retain) {
        if (seen.has(data.id)) return;
        seen.add(data.id);
        if (seen.size > 100) seen.delete(seen.values().next().value);
        const valid =
          data.bootId === bootId &&
          ["OPEN", "CLOSE"].includes(data.action) &&
          Date.now() - data.issuedAt <= data.ttlMs;
        const ok =
          valid &&
          (data.action === "CLOSE" ||
            ((!guards || available) && Date.now() - summaryAt < 5000));
        if (ok) {
          barrier = data.action === "OPEN" ? "OPEN" : "CLOSED";
          closeAt =
            barrier === "OPEN" ? Date.now() + (options.autoCloseMs || Infinity) : 0;
        }
        telemetry();
        publish("access/ack", {
          id: data.id,
          ok,
          reason: ok ? "" : "Parking indisponible ou commande expirée",
        });
      }
    } catch {
      /* malformed packets cannot actuate */
    }
  });
  const timer = setInterval(() => {
    if (
      barrier === "OPEN" &&
      (Date.now() >= closeAt ||
        (guards && (!client.connected || Date.now() - summaryAt > 5000)))
    )
      barrier = "CLOSED";
    telemetry();
  }, options.intervalMs || 1000);
  return {
    simulate,
    async close() {
      clearInterval(timer);
      await new Promise((resolve) => client.end(false, {}, resolve));
    },
  };
}
if (require.main === module) {
  const sim = createSimulator();
  console.log(
    "Deux places et barrière simulées via MQTT. Commandes disponibles dans Expo.",
  );
  process.once("SIGINT", async () => {
    await sim.close();
    process.exit();
  });
}
module.exports = { createSimulator };
