# Mini-Smart Parking — Challenge II, groupe 17

## Trois étapes à expliquer

1. PC 1, Places. Chaque HC-SR04 mesure la distance. Trois lectures consécutives dans la même catégorie confirment un changement. De 2 à moins de 50 cm la place est occupée, de 50 à 400 cm elle est libre. Hors plage, la LED rouge clignote.
2. PC 2, Accès. Le broker transmet directement P1 et P2 à Accès et au Fog. Chacun compte les places libres. Le LCD affiche le nombre et la position commandée du servo. La LED verte indique une disponibilité, la rouge un parking complet.
3. Le téléphone envoie une action au Fog via WebSocket. Le Fog la relaie par MQTT. Accès commande le servo et publie sa position. Le Fog diffuse alors le nouvel état et conserve les changements dans SQLite.

Le lecteur de badge figure dans le descriptif page 1. Les sections 3.1 à 3.4 et les critères page 3 ne précisent aucune opération de badge. Les circuits du TP sont conservés sans lecteur.

## Messages à montrer pendant la présentation

Tous les topics commencent par `parking/17/`.

| Topic | Émetteur → destinataires | Exemple |
|---|---|---|
| `places/P1/state` | ESP32 P1 → Accès et Fog | `{"etat":"LIBRE","distance":120}` |
| `places/P2/state` | ESP32 P2 → Accès et Fog | `{"etat":"OCCUPEE","distance":15}` |
| `access/command` | Fog → Accès | `{"action":"OPEN"}` ou `{"action":"CLOSE"}` |
| `access/state` | Accès → Fog | `{"online":true,"barrier":"CLOSED"}` |

Les ESP32 publient en QoS 0 à chaque changement et chaque seconde. Après environ sept secondes de silence, la donnée devient indisponible. Les états des places, de la barrière et le Last Will sont retenus pour les nouveaux abonnés. Le heartbeat renouvelle ces états. Après sept secondes sans nouveau message, ils deviennent hors ligne. Les commandes restent non retenues pour éviter leur répétition à la reconnexion. La commande et le dernier message de déconnexion d’Accès utilisent le QoS 1. Répéter OPEN demande toujours la même position.

Le WebSocket `/ws` reçoit les deux mêmes actions et renvoie un état complet (`snapshot`) ou une erreur (`error`). Le bouton suit la position publiée. Le Fog et Accès autorisent OPEN si les deux places sont connues et au moins une est libre. CLOSE reste possible si le parking est complet. La commande est manuelle.

REST sur le port 3000 permet aussi de consulter `GET /api/sante`, `/api/state`, `/api/parking`, `/api/parking/P1`, `/api/synthese`. Avec `POST /api/barrier`, HTTP 202 signifie que la demande a été acceptée. La position revient par MQTT. La démo locale accepte aussi `POST /api/simulation`.

## Mode démo sans Wokwi

Pré-requis : Node 22.13 ou plus (SDK 58 d’Expo). Terminal 1 :

```powershell
cd "fog-server"
npm install
npm run demo
```

Terminal 2 :

```powershell
cd "smart-parking"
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

### PC central — Mosquitto Windows et Fog

Depuis `mini-smart-parking/infra`, avec Mosquitto installé dans Program Files, arrêter l’ancien broker de TP puis lancer ces commandes dans PowerShell administrateur.

```powershell
Stop-Service mosquitto -ErrorAction SilentlyContinue
node setup.cjs
& "C:\Program Files\mosquitto\mosquitto.exe" -c private/windows.conf
```

Laisser ce terminal ouvert. Le script génère une seule fois les comptes dans `private/accounts.json`, puis écrit les mots de passe du broker et les trois fichiers `src/credentials.h`. Distribuer en privé à chaque carte uniquement son fichier avant compilation. Exécuter le script sur le PC central uniquement. Les fichiers générés sont ignorés par Git. Les ACL de `parking.acl` limitent chaque capteur à sa place et réservent la commande au Fog.

### Client et administration

Le client consulte les états. Sur le PC central, lire la valeur `admin` de `private/accounts.json`, puis la saisir dans le champ masqué du téléphone. Le jeton reste en mémoire le temps de la saisie. Une reconnexion rétablit le mode client. La démo Node locale affiche son propre jeton temporaire.

Le Fog valide le jeton sur WebSocket avec `{"type":"auth","token":"..."}`. En REST, fournir `Authorization: Bearer <jeton>` pour les commandes, la simulation et `GET /api/audit?type=TENTATIVE&source=Mobile`. Après une commande acceptée, attendre 1,5 seconde. Une entrée ordinaire exige deux capteurs disponibles et une place libre. Les actions admin SORTIE et URGENCE autorisent une ouverture exceptionnelle même à saturation ou en cas de capteur indisponible. Exemple MQTT et WebSocket : `{"action":"OPEN","reason":"SORTIE"}`.

Le journal admin affiche les 100 dernières traces correspondant aux filtres. PC 1 regroupe P1 et P2, PC 2 désigne Accès. Les objets gardent leur identité en SQLite. Les journaux locaux sont disponibles sur les consoles série, Expo, Fog et dans `infra/private/broker.log` sous Windows. Le Fog importe les nouveaux refus du broker pendant son fonctionnement. Utiliser un LAN de TP de confiance, les transports MQTT et WebSocket sont en clair.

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

### PC 1 — Deux ESP32 indépendants pour P1 et P2

Pour afficher les deux places ensemble, ouvrir le dossier `firmware` dans VS Code. Après configuration des identifiants, compiler avec `pio run -d places` puis `pio run -d places-p2`. Lancer **Wokwi: Start Simulator** depuis ce dossier. Ouvrir Accès séparément. Arrêter les simulations individuelles de P1 et P2 avant de lancer la vue commune pour éviter les doublons MQTT.

#### Variante avec deux fenêtres pour les places

Ouvrir `firmware/places/` (P1) et `firmware/places-p2/` (P2) dans deux fenêtres VS Code. Chaque carte possède un HC-SR04 et deux LED. Les broches et le topic sont définis dans chaque `src/main.cpp`. Le programme commun est dans `firmware/common/place.h`.

Créer `firmware/common/local_config.h` sur chaque PC et renseigner le broker LAN.

```cpp
#define WIFI_SSID "Wokwi-GUEST"
#define WIFI_PASSWORD ""
#define MQTT_HOST "192.168.1.10"
#define MQTT_PORT 1883
```

Dans chaque fenêtre, compiler depuis le terminal puis lancer le simulateur.

```powershell
pio run
```

Lancer **Wokwi: Start Simulator** dans les deux fenêtres. Régler P1 à 30 cm et P2 à 120 cm pour vérifier que seule P1 devient occupée.

### PC 2 — ESP32 d’accès

Dans `firmware/access/`, créer `../common/local_config.h` comme ci-dessus. Conserver Wokwi-GUEST et renseigner l’adresse LAN du PC central. Compiler avec `pio run`, ouvrir le dossier dans VS Code, puis lancer Wokwi. Les firmwares lisent la configuration locale sans qu’elle soit ajoutée au dépôt.

**Réseau Wokwi :** le réseau public de simulation ne peut pas entrer sur le LAN pour joindre Mosquitto. Pour la démonstration Wokwi distribuée, activer la passerelle privée Wokwi IoT, puis configurer `MQTT_HOST` sur `192.168.1.10`. Si la passerelle privée n’est pas disponible avec la licence utilisée, exécuter le firmware sur les ESP32 physiques, ou utiliser la démo Node sur un seul PC.

Sur le PC qui lance Expo, définir `EXPO_PUBLIC_API_URL=http://192.168.1.10:3000` dans `smart-parking/.env` en remplaçant l'adresse par celle du PC Fog. Lancer ensuite `npx expo start --port 8080` et scanner le QR code. L'application utilise cette adresse automatiquement.

## Câblage

**Places (PC 1)** : P1 TRIG 5/ECHO 18, LED verte/rouge 26/27 ; P2 TRIG 19/ECHO 23, LED verte/rouge 32/33. Capteurs à 5 V, résistance de 330 Ω par LED. Les sorties ECHO 5 V passent par un pont 1 kΩ/2 kΩ avant l'entrée ESP32 3,3 V.

**Accès (PC 2)** : servo PWM 13 ; LCD I2C SDA 21/SCL 22, adresse 0x27 ; LED globale verte/rouge 26/27. Masse commune. Sur matériel réel, alimenter le servo correctement et adapter les niveaux logiques du module LCD si nécessaire.

## Vérification

Depuis fog-server, exécuter `npm test`. Depuis smart-parking, lancer `npx tsc --noEmit` et `npx expo lint`. Compiler chaque firmware avec `pio run`.

Dans Wokwi, régler P1 à 15 cm et P2 à 120 cm. Vérifier une place libre sur le LCD et le téléphone. Ouvrir puis fermer. Régler P2 à 15 cm et vérifier le refus d’ouverture. Arrêter Places et attendre environ sept secondes pour observer la perte des mesures.
