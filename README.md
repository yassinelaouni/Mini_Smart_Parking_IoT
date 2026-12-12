# Application Mini-Smart Parking

Tableau de bord React Native / Expo SDK 58 du groupe 17 : deux places, commandes de barrière, badges de test et historique en direct.

Consulter le guide complet : [installation, architecture, circuits et recette](../mini-smart-parking/README.md).

## Lancer

Dans `../fog-server`, lancer `npm install` puis `npm run demo`.

Dans ce dossier, avec Node >= 22.13 :

```powershell
npm install
npx expo start --port 8080
```

Avec la version Node 20 actuellement installée sur ce PC, démarrage temporaire avec Node 22 :

```powershell
npm exec --yes --package=node@22 -- node node_modules/expo/bin/cli start --port 8080
```

Le bouton Réseau permet de saisir `http://IP_WIFI_DU_PC:3000` et la clé API facultative. L'application reconnecte le WebSocket automatiquement, avec récupération REST en cas d'interruption. Les commandes sont bloquées lorsque les données ne sont plus disponibles ; le statut du servo n'est pas déduit d'un simple clic.

Routes : `/` (supervision), `/tp0` (ancien exercice à cinq places), `/maquette` (maquette Flexbox du TP0).

```powershell
npx tsc --noEmit
npx expo lint
```
