
require("dotenv").config();

const mongoose = require("mongoose");

const Event = require("../models/Event");
const AuditLog = require("../models/AuditLog");

async function seed() {

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("Connected to MongoDB");

        // Supprimer uniquement les anciennes données SEED
        await Event.deleteMany({
            source: "SEED"
        });

        await AuditLog.deleteMany({ eventId: /^seed-/ });

        const events = [];

        const logs = [];

        const now = Date.now();

        let counter = 1;

        function addEvent(placeId, state, minutesAgo) {

            events.push({

                eventId: `seed-event-${counter++}`,

                placeId,

                eventType: "ETAT",

                value: {
                    etat: state,
                    distance: state === "OCCUPEE" ? 20 : 100
                },

                source: "SEED",

                timestamp: new Date(
                    now - minutesAgo * 60000
                )

            });
        }

        // Occupation normale
        addEvent("P1", "LIBRE", 120);
        addEvent("P1", "OCCUPEE", 100);
        addEvent("P1", "LIBRE", 30);

        addEvent("P2", "LIBRE", 110);
        addEvent("P2", "OCCUPEE", 60);

        // Flapping : changements rapides de P1
        ["LIBRE", "OCCUPEE", "LIBRE", "OCCUPEE", "LIBRE"]
            .forEach((etat, i) => addEvent("P1", etat, 10 - i * 2 / 60));
        addEvent("P2", "HORS_LIGNE", 4);
        addEvent("P2", "OCCUPEE", 3);

        [["CLOSED", 50], ["OPEN", 29]].forEach(([barrier, m]) => events.push({
            eventId: `seed-event-${counter++}`, placeId: "ACCESS", eventType: "BARRIER",
            value: { online: true, barrier }, source: "SEED",
            timestamp: new Date(now - m * 60000)
        }));

        logs.push({ eventId: "seed-log-rate", category: "TENTATIVE", status: "RATE_LIMITED",
            source: "Mobile", message: "Attendez avant de renvoyer une commande",
            timestamp: new Date(now - 120000) });

        // Barrière
        events.push({
            eventId: `seed-event-${counter++}`,
            placeId: "ACCESS",
            eventType: "BARRIER",
            value: {
                online: true,
                barrier: "OPEN"
            },
            source: "SEED",
            timestamp: new Date(now - 500000)
        });

        // Coupures
        for (let i = 0; i < 3; i++) {

            logs.push({

                eventId: `seed-log-${i + 1}`,

                category: "COUPURE",

                status: "ANOMALIE",

                source: "P1",

                message: "Coupure simulée pour démonstration",

                timestamp: new Date(
                    now - (i + 1) * 5 * 60000
                )

            });
        }

        // Refus
        logs.push({

            eventId: "seed-log-denied",

            category: "TENTATIVE",

            status: "DENIED",

            source: "Mobile",

            message: "Ouverture refusée : parking complet",

            timestamp: new Date(now - 150000)

        });

        // Erreur
        logs.push({

            eventId: "seed-log-error",

            category: "ERREUR",

            status: "ANOMALIE",

            source: "Broker",

            message: "Erreur simulée pour démonstration",

            timestamp: new Date(now - 90000)

        });

        // Connexion
        logs.push({

            eventId: "seed-log-connect",

            category: "CONNEXION",

            status: "OK",

            source: "Fog",

            message: "Connexion simulée",

            timestamp: new Date(now - 30000)

        });

        await Event.insertMany(events);

        await AuditLog.insertMany(logs);

        console.log("Seed data inserted successfully");

        console.log("Events:", events.length);

        console.log("Audit Logs:", logs.length);

    } catch (error) {

        console.error("Seed error:", error);

    } finally {

        await mongoose.disconnect();
    }
}

seed();
