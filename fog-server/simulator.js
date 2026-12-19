// Démo locale des deux ESP32 via MQTT.
const mqtt = require("mqtt");

function createSimulator(options = {}) {
  const prefix = options.prefix || process.env.MQTT_PREFIX || "parking/17";
  const client = mqtt.connect(
    options.mqttUrl || process.env.MQTT_URL || "mqtt://127.0.0.1:1883",
    {
      protocolVersion: 4,
      reconnectPeriod: 500,
      will: {
        topic: `${prefix}/access/state`,
        payload: JSON.stringify({ online: false, barrier: "INCONNUE" }),
        retain: true,
        qos: 1,
      },
    },
  );
  const places = { "P1": "LIBRE", "P2": "LIBRE" };
  let barrier = "CLOSED";
  function publish(suffix, data) {
    if (client.connected)
      client.publish(`${prefix}/${suffix}`, JSON.stringify(data), {
        qos: 0,
        retain: true,
      });
  }
  function telemetry() {
    for (const [id, etat] of Object.entries(places))
      publish(`places/${id}/state`, {
        etat,
        distance: etat === "HORS_LIGNE" ? null : etat === "LIBRE" ? 120 : 20,
      });
    publish("access/state", { online: true, barrier });
  }
  function simulate(data) {
    if (data.type === "place" && Object.hasOwn(places, data.id))
      places[data.id] = data.etat;
    if (data.type === "reset") {
      places["P1"] = "LIBRE";
      places["P2"] = "LIBRE";
      barrier = "CLOSED";
    }
    telemetry();
  }
  client.on("connect", () => {
    client.subscribe(
      [`${prefix}/access/command`, `${prefix}/simulation`],
      { qos: 1 },
    );
    telemetry();
  });
  client.on("error", (err) => console.error("Simulateur MQTT :", err.message));
  client.on("message", (topic, payload, packet) => {
    try {
      const data = JSON.parse(payload.toString());
      if (packet.retain) return;
      if (topic.endsWith("/simulation")) {
        simulate(data);
        return;
      }
      const states = Object.values(places);
      const available = states.includes("LIBRE") && !states.includes("HORS_LIGNE");
      if (data.action === "OPEN" && (available || ["SORTIE", "URGENCE"].includes(data.reason))) barrier = "OPEN";
      if (data.action === "CLOSE") barrier = "CLOSED";
      telemetry();
    } catch {
      console.warn("Message MQTT invalide");
    }
  });
  const timer = setInterval(telemetry, options.intervalMs || 1000);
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
