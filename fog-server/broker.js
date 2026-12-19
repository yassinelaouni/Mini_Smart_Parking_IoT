const net = require("node:net");
const aedes = require("aedes");

async function createBroker(port = 1883, host = "127.0.0.1") {
  const broker = aedes();
  const server = net.createServer(broker.handle);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return {
    port: server.address().port,
    close: () =>
      new Promise((resolve) => broker.close(() => server.close(resolve))),
  };
}
if (require.main === module)
  createBroker(Number(process.env.MQTT_PORT) || 1883)
    .then((b) => {
      console.log(
        `Broker MQTT local sur :${b.port} (MQTT 3.1.1, réseau de TP)`,
      );
      process.once("SIGINT", async () => {
        await b.close();
        process.exit();
      });
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
module.exports = { createBroker };
