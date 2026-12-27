// À lancer sur le PC central. Les secrets existants sont réutilisés.
const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");
process.chdir(__dirname);
fs.mkdirSync("private", { recursive: true });
const file = "private/accounts.json"; 
if (!fs.existsSync(file)) {
  const accounts = {};
  for (const name of ["P1", "P2", "access", "fog", "admin"])
    accounts[name] = randomBytes(16).toString("hex");
  fs.writeFileSync(file, JSON.stringify(accounts, null, 2), { mode: 0o600 });
}
const accounts = JSON.parse(fs.readFileSync(file));
const passwd = process.env.MOSQUITTO_PASSWD || "C:/Program Files/mosquitto/mosquitto_passwd.exe";
const folders = { P1: "places", P2: "places-p2", access: "access" };
for (const name of ["P1", "P2", "access", "fog"]) { // Hna kytgenera pswd lkol whd 
  const args = name === "P1" ? ["-c", "-b"] : ["-b"];
  execFileSync(passwd, [...args, "private/passwd", name, accounts[name]]);
  if (folders[name]) {
    const header = '#pragma once\n#define MQTT_SECRET "' + accounts[name] + '"\n';
    fs.writeFileSync("../firmware/" + folders[name] + "/src/credentials.h", header);
  }
}
const config = fs.readFileSync("mosquitto.conf", "utf8")
  .replace("log_dest topic", "log_dest file private/broker.log")
  .replace("/mosquitto/config/passwd", "private/passwd")
  .replace("/mosquitto/config/parking.acl", "parking.acl");
fs.writeFileSync("private/windows.conf", config);
console.log("Comptes prêts. Démarrer Mosquitto depuis infra.");
