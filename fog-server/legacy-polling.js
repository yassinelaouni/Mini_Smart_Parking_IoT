// server.js -- Couche FOG : agrege les places (Edge) et expose une API REST
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ---------- 1. Configuration ----------
const PORT = Number(process.env.PORT) || 3000;
const PERIODE_MS = Number(process.env.PERIODE_MS) || 2000;  // polling des ESP32
const DELAI_MAX_MS = 3000;                                  // attente max par place
const LIBELLES = { LIBRE: 'Libre', OCCUPEE: 'Occupée', HORS_LIGNE: 'Hors ligne' };

function chargerPlaces() {
  try {
    const liste = JSON.parse(fs.readFileSync(path.join(__dirname, 'places.json'), 'utf8'));
    if (!Array.isArray(liste) || liste.length === 0) throw new Error('liste vide');
    liste.forEach(p => {
      if (!p.id || !/^https?:\/\//.test(p.url)) {
        throw new Error('entree invalide : ' + JSON.stringify(p));
      }
    });
    return liste;
  } catch (err) {
    console.error('places.json invalide : ' + err.message);
    process.exit(1);
  }
}
const PLACES = chargerPlaces();

// ---------- 2. Lecture d'UNE place (ne leve jamais d'erreur) ----------
async function lirePlace(place) {
  const controle = new AbortController();
  const minuteur = setTimeout(() => controle.abort(), DELAI_MAX_MS);
  try {
    const res = await fetch(place.url, {
      signal: controle.signal,
      headers: { 'ngrok-skip-browser-warning': '1' }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const distance = Number(data.distance);
    if (!['LIBRE', 'OCCUPEE'].includes(data.etat) || !Number.isFinite(distance)) {
      throw new Error('JSON inattendu');
    }
    return { ok: true, etat: data.etat, distance };
  } catch (err) {
    const raison = err.name === 'AbortError' ? 'delai depasse' : (err.cause && err.cause.code) || err.message;
    return { ok: false, raison };
  } finally {
    clearTimeout(minuteur);
  }
}

// ---------- 3. Agregation : etat global du parking (en memoire) ----------
let etatParking = PLACES.map(p => (
  { id: p.id, etat: 'HORS_LIGNE', state: LIBELLES.HORS_LIGNE, distance: null, maj: null }
));
let derniereActualisation = null;

async function rafraichir() {
  const mesures = await Promise.all(PLACES.map(lirePlace));   // en parallele
  etatParking = PLACES.map((place, i) => {
    const m = mesures[i];
    const avant = etatParking[i];
    const etat = m.ok ? m.etat : 'HORS_LIGNE';
    if (etat !== avant.etat) {                                // trace les changements
      console.log(`[${place.id}] ${avant.etat} -> ${etat}` + (m.ok ? '' : ` (${m.raison})`));
    }
    return {
      id: place.id,
      etat,
      state: LIBELLES[etat],
      distance: m.ok ? Math.round(m.distance * 10) / 10 : null,
      maj: m.ok ? new Date().toISOString() : avant.maj        // derniere mesure valide
    };
  });
  derniereActualisation = new Date().toISOString();
}

async function boucle() {
  await rafraichir();
  setTimeout(boucle, PERIODE_MS);   // pas de chevauchement entre deux cycles
}

// ---------- 4. API REST exposee aux clients (app mobile, pages Web) ----------
const app = express();
app.use(cors());

app.get('/api/parking', (req, res) => res.json(etatParking));

app.get('/api/parking/:id', (req, res) => {
  const place = etatParking.find(p => p.id === req.params.id);
  if (!place) return res.status(404).json({ erreur: 'Place inconnue : ' + req.params.id });
  res.json(place);
});

app.get('/api/synthese', (req, res) => {
  const compter = e => etatParking.filter(p => p.etat === e).length;
  res.json({
    total: etatParking.length,
    libres: compter('LIBRE'),
    occupees: compter('OCCUPEE'),
    horsLigne: compter('HORS_LIGNE'),
    actualise: derniereActualisation
  });
});

app.get('/api/sante', (req, res) => res.json({
  statut: 'ok', places: PLACES.length, periodeMs: PERIODE_MS, actualise: derniereActualisation
}));

// ---------- 5. Demarrage ----------
function adressesLAN() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => (i.family === 'IPv4' || i.family === 4) && !i.internal)
    .map(i => i.address);
}

async function demarrer() {
  console.log(`Fog : ${PLACES.length} place(s) a interroger toutes les ${PERIODE_MS} ms`);
  await rafraichir();                          // premiere lecture avant d'ouvrir l'API
  setTimeout(boucle, PERIODE_MS);
  const serveur = app.listen(PORT, '0.0.0.0', () => {
    console.log('API Fog prete :');
    console.log(`  http://localhost:${PORT}/api/parking`);
    adressesLAN().forEach(ip => console.log(`  http://${ip}:${PORT}/api/parking`));
  });
  serveur.on('error', err => {
    console.error(err.code === 'EADDRINUSE'
      ? `Port ${PORT} deja utilise : fermer l'autre serveur ou choisir un autre PORT`
      : err.message);
    process.exit(1);
  });
}
demarrer();
