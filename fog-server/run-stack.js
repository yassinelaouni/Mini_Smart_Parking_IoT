require("dotenv").config();
const { createBroker } = require("./broker");
const { startServer } = require("./src/service");
const { createSimulator } = require("./simulator");
async function main() {
  const services = [];
  try {
    if (!process.env.MQTT_URL) {
      const broker = await createBroker(Number(process.env.MQTT_PORT) || 1883);
      services.push(broker);
      process.env.MQTT_URL = `mqtt://127.0.0.1:${broker.port}`;
    }
    if (!process.env.ADMIN_TOKEN) {
      process.env.ADMIN_TOKEN = require("node:crypto").randomBytes(12).toString("hex");
      console.log("Jeton temporaire de démo :", process.env.ADMIN_TOKEN);
    }
    const fog = await startServer({ simulation: true });
    services.push(fog);
    services.push(createSimulator());
    console.log(
      `Démo prête : MQTT ${process.env.MQTT_URL} · API http://localhost:${fog.port}/api/state`,
    );
    console.log("Démarrer Expo dans ../smart-parking. Ctrl+C arrête la démo.");
    process.once("SIGINT", async () => {
      for (const service of services.reverse()) await service.close();
      process.exit();
    });
  } catch (err) {
    console.error(err.message);
    for (const service of services.reverse()) await service.close();
    process.exit(1);
  }
}
main();
