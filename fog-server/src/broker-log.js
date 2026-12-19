const fs = require("node:fs");

// Lire seulement les nouvelles lignes complètes du journal du broker Windows.
module.exports = function watchBroker(file, audit) {
  if (!file) return () => {};
  let offset = fs.existsSync(file) ? fs.statSync(file).size : 0;
  let partial = "";
  const timer = setInterval(() => {
    if (!fs.existsSync(file)) return;
    let fd;
    try {
      fd = fs.openSync(file, "r");
      const size = fs.fstatSync(fd).size;
      if (size < offset) { offset = 0; partial = ""; }
      if (size === offset) return;
      const buffer = Buffer.alloc(Math.min(size - offset, 65536));
      const count = fs.readSync(fd, buffer, 0, buffer.length, offset);
      offset += count;
      const lines = (partial + buffer.toString("utf8", 0, count)).split("\n");
      partial = lines.pop();
      for (const line of lines) {
        if (/denied|not authori[sz]ed|bad user|authenticat.*fail/i.test(line))
          audit("Inconnu", "TENTATIVE", line.trim().slice(0,350), "DENIED");
        else if (/new client connected|disconnected|timeout|closed its connection/i.test(line))
          audit("Broker", /new client/i.test(line) ? "CONNEXION" : "COUPURE", line.trim().slice(0,350));
      }
    } catch (err) {
      console.warn("Journal Mosquitto", err.code);
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  }, 500);
  return () => clearInterval(timer);
};
