# Mini Smart Parking IoT — Groupe 17

Deux nœuds ESP32/Wokwi, MQTT, Fog Node.js, API REST/WebSocket et application Expo.

- [Guide complet et câblage](mini-smart-parking/README.md)
- `smart-parking/` : application mobile, états des places et commande manuelle de la barrière.
- `fog-server/` : MQTT, API REST, WebSocket et persistance backend.
- `mini-smart-parking/firmware/` : firmwares et circuits Wokwi des deux ESP32.

La démo locale se lance avec `npm install` puis `npm run demo` dans `fog-server`, et `npm install` puis `npx expo start --port 8080` dans `smart-parking` (Node >= 22.13).
