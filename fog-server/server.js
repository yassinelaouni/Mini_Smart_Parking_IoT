require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "../mini-smart-parking/infra/private/accounts.json");
if (fs.existsSync(file)) {
  const accounts = JSON.parse(fs.readFileSync(file));
  process.env.ADMIN_TOKEN ||= accounts.admin;
  process.env.MQTT_PASSWORD ||= accounts.fog;
}
if (!process.env.ADMIN_TOKEN || !process.env.MQTT_PASSWORD)
  throw new Error("Exécuter node mini-smart-parking/infra/setup.cjs depuis la racine");
const os = require("node:os");
const { startServer } = require("./src/service");
startServer({ logPath: path.join(path.dirname(file), "broker.log") })
  .then((service) => {
    console.log(
      `Mini-Smart Parking : http://localhost:${service.port}/api/state`,
    );
    for (const network of Object.values(os.networkInterfaces()).flat()) {
      if (network.family === "IPv4" && !network.internal)
        console.log(`Mobile : http://${network.address}:${service.port}`);
    }
    process.once("SIGINT", async () => {
      await service.close();
      process.exit();
    });
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
