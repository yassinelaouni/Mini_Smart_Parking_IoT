const os = require("node:os");
const { startServer } = require("./src/service");
startServer()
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
