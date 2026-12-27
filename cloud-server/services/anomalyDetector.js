
function detectFlapping(events, thresholdMs = 3000) {

    const groups = {};

    // Séparer les événements par place
    for (const event of events) {

        if (!groups[event.placeId]) {
            groups[event.placeId] = [];
        }

        groups[event.placeId].push(event);
    }

    const anomalies = [];

    for (const [placeId, list] of Object.entries(groups)) {

        const ordered = [...list].sort(
            (a, b) =>
                new Date(a.timestamp) -
                new Date(b.timestamp)
        );

        let rapidChanges = 0;
        const times = [];

        for (let i = 1; i < ordered.length; i++) {

            const difference =
                new Date(ordered[i].timestamp) -
                new Date(ordered[i - 1].timestamp);

            if (difference >= 0 && difference <= thresholdMs) {
                rapidChanges++;
                times.push(ordered[i].timestamp);
            }
        }

        if (rapidChanges >= 3) {

            anomalies.push({

                type: "FLAPPING",

                placeId,

                severity: "WARNING",

                rapidChanges,
                source: placeId,
                timestamp: times[times.length - 1],

                description:
                    `${placeId}: changements rapides détectés`

            });
        }
    }

    return anomalies;
}
function detectRepeatedCuts(logs) {

    const groups = {};

    for (const log of logs) {

        if (log.category !== "COUPURE") continue;

        const source = log.source || "UNKNOWN";

        if (!groups[source]) {
            groups[source] = [];
        }

        groups[source].push(log);
    }

    const anomalies = [];

    for (const [source, events] of Object.entries(groups)) {

        if (events.length >= 3) {

            anomalies.push({

                type: "REPEATED_CUTS",

                source,

                count: events.length,

                severity: "WARNING",

                description:
                    `${source}: coupures répétées détectées`

            });
        }
    }

    return anomalies;
}

module.exports = {
    detectFlapping,
    detectRepeatedCuts
};

