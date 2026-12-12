# Mini-Smart Parking — Challenge I, groupe 17

Prototype conforme au périmètre fonctionnel : deux places, deux nœuds ESP32, MQTT, passerelle Fog Node.js, API REST, WebSocket, persistance backend, écran des états et commande manuelle de la barrière. L’application mobile ne présente aucun historique.

## Ce qui est livré

- PC des places : deux HC-SR04 et quatre LED d’occupation.
- PC d’accès : servo de barrière, LCD1602 et voyants globaux.
- PC Fog : Mosquitto, agrégation MQTT, API REST, WebSocket et persistance backend SQLite.
- Smartphone : dernier écran conservé avec les statistiques, l’état du parking, celui de la barrière et la commande manuelle d’ouverture.

Le sujet mentionne la persistance sans imposer un moteur précis ; SQLite est le choix simple pour le stockage du backend. La fermeture temporisée après cinq secondes a été retirée.

## Expliquer le projet en deux exemples

### Une voiture arrive sur P17-1

1. Dans Wokwi, régler le premier capteur à 10 cm et le second à 120 cm. Après trois lectures identiques de l'état, l'ESP32 Places allume la LED rouge de P17-1 et la verte de P17-2.
2. L'ESP32 publie `{"etat":"OCCUPEE","distance":10}` sur `parking/17/places/P17-1/state`. Le broker MQTT transmet le message à Fog.
3. Dans [service.js](../fog-server/src/service.js), `updateSpot()` met à jour la place. `summary()` compte une place libre et une occupée. SQLite conserve le changement.
4. `refreshParking()` envoie le résumé au LCD par MQTT et l'état complet au téléphone par WebSocket. Dans [use-parking.ts](../smart-parking/src/hooks/use-parking.ts), `socket.onmessage` appelle `setState()`. React actualise alors [le tableau de bord](../smart-parking/src/app/index.tsx).

### Un utilisateur ouvre la barrière

1. Le bouton appelle `openBarrier()`, qui envoie `{"action":"OPEN"}` à `POST /api/barrier`.
2. Dans [api.js](../fog-server/src/api.js), la route appelle `requestBarrier()`. Fog publie la commande sur `parking/17/access/command`.
3. L'ESP32 Accès commande le servo, publie son état et confirme la commande. Fog reçoit cet état dans `updateAccess()` et le transmet au téléphone. Le retour HTTP 202 signifie seulement que Fog a accepté la demande.

## Mode démo sans Wokwi

Pré-requis : Node 22.13 ou plus (SDK 58 d’Expo). Terminal 1 :

```powershell
cd "C:\Users\GROUP LAPTOPS\Desktop\S5\IoT\TP_IOT\TP_IOT\fog-server"
npm install
npm run demo
```

Terminal 2 :

```powershell
cd "C:\Users\GROUP LAPTOPS\Desktop\S5\IoT\TP_IOT\TP_IOT\smart-parking"
npm install
npx expo start --port 8080
```

Sous Node 20, démarrer Expo temporairement avec Node 22 :

```powershell
npm exec --yes --package=node@22 -- node node_modules/expo/bin/cli start --port 8080
```

La démo Node sert à vérifier le tableau de bord sans appareils physiques ; le mode matériel ci-dessous est la recette pour les deux postes Wokwi/ESP32.

## Déploiement de démonstration sur deux PC

Les deux PC et le téléphone doivent pouvoir joindre le PC central sur le LAN. Réserver son adresse, par exemple `192.168.1.10`. Autoriser les ports TCP 1883 (MQTT) et 3000 (API/WebSocket) sur le pare-feu Windows pour le réseau privé.

### PC 1 — Mosquitto et Fog

Installer Mosquitto ou lancer Docker Desktop, puis depuis `mini-smart-parking/infra` :

```powershell
docker compose up -d
```

La configuration Mosquitto écoute sur le LAN et autorise les clients anonymes pour le réseau de TP. N’exposez pas ce broker sur Internet.

Démarrer Fog depuis `fog-server` :

```powershell
npm install
$env:PORT="3000"
$env:MQTT_URL="mqtt://127.0.0.1:1883"
$env:MQTT_PREFIX="parking/17"
$env:SIMULATION="0"
npm start
```

Fog et Mosquitto tournent sur ce même PC. `127.0.0.1` est leur liaison locale ; les ESP32 et Wokwi configurent le broker avec l’adresse LAN du PC central.

### PC 2 — ESP32 des deux places

Dans `firmware/places/`, copier `../common/local_config.example.h` vers `../common/local_config.h`, puis conserver le Wi-Fi virtuel Wokwi-GUEST et renseigner le broker LAN :

```cpp
#define WIFI_SSID "Wokwi-GUEST"
#define WIFI_PASSWORD ""
#define MQTT_HOST "192.168.1.10"
#define MQTT_PORT 1883
```

Compiler le dossier PlatformIO et ouvrir ce dossier dans VS Code avec l’extension PlatformIO et Wokwi :

```powershell
pio run
```

Lancer **Wokwi: Start Simulator**.

### PC 1 — ESP32 d’accès

Dans `firmware/access/`, faire sa propre copie de `../common/local_config.example.h` sous `../common/local_config.h`. Conserver Wokwi-GUEST et renseigner l’adresse LAN du PC central. Compiler avec `pio run`, ouvrir le dossier dans VS Code, puis lancer Wokwi. Les firmwares lisent la configuration locale sans qu’elle soit ajoutée au dépôt.

**Réseau Wokwi :** le réseau public de simulation ne peut pas entrer sur le LAN pour joindre Mosquitto. Pour la démonstration Wokwi distribuée, activer la passerelle privée Wokwi IoT, puis configurer `MQTT_HOST` sur `192.168.1.10`. Si la passerelle privée n’est pas disponible avec la licence utilisée, exécuter le firmware sur les ESP32 physiques du PC 2, ou utiliser la démo Node sur un seul PC.

Sur le PC qui lance Expo, définir `EXPO_PUBLIC_API_URL=http://192.168.1.10:3000` dans `smart-parking/.env` en remplaçant l'adresse par celle du PC Fog. Lancer ensuite `npx expo start --port 8080` et scanner le QR code. L'application utilise cette adresse automatiquement.

## Câblage

**Places (PC 2)** : P17-1 TRIG 5/ECHO 18, LED verte/rouge 26/27 ; P17-2 TRIG 19/ECHO 23, LED verte/rouge 32/33. Capteurs à 5 V, résistance de 330 Ω par LED. Les sorties ECHO 5 V passent par un pont 1 kΩ/2 kΩ avant l’entrée ESP32 3,3 V.

**Accès (PC 1)** : servo PWM 13 ; LCD I2C SDA 21/SCL 22, adresse 0x27 ; LED globale verte/rouge 26/27. Masse commune. Sur matériel réel, alimenter le servo correctement et adapter les niveaux logiques du module LCD si nécessaire.

## Flux MQTT et API

Préfixe de topic : `parking/17/`.

- `places/P17-1/state` et `places/P17-2/state` : état et distance HC-SR04.
- `summary` : résumé MQTT conservé que lit le LCD du nœud d’accès.
- `access/state` : état de connexion et de la barrière.
- `access/command` et `access/ack` : commande manuelle et retour du nœud d’accès.

API : `GET /api/sante`, `GET /api/state`, `GET /api/parking`, `GET /api/synthese`, `POST /api/barrier` avec `{ "action":"OPEN" }` ou `{ "action":"CLOSE" }`. Le WebSocket `/ws` pousse le même snapshot sans historique. Les événements restent persistés côté backend ; aucune route historique n’est fournie à l’application.

## Vérification

`npm test` dans `fog-server`, puis `npx tsc --noEmit` et `npx expo lint` dans `smart-parking`. Chaque firmware se compile avec `pio run` dans son dossier.

## Choix facultatifs

ACK et identifiants de commande sont des choix techniques, pas des exigences explicites du PDF. SQLite est un choix de persistance. Les protections supplémentaires (refus si complet, fermeture sur perte réseau) sont désactivées par défaut : activer OPTIONAL_GUARDS=1 dans firmware/common/local_config.h et OPTIONAL_GUARDS=1 dans les variables du Fog pour les utiliser. Le simulateur Node est un outil facultatif ; aucun bouton de simulation ou historique ne figure dans le mobile. La démonstration réelle entre deux PC reste à exécuter avec les deux sessions Wokwi et leur passerelle LAN.
