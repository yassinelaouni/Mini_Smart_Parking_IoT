const Event = require("../models/Event");
const AuditLog = require("../models/AuditLog");
const { detectFlapping, detectRepeatedCuts } = require("./anomalyDetector");

// Période demandée : « entre 10h et 12h », « hier », « 3 heures », « 2 jours »
function parsePeriod(q, now = new Date()) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    if (q.includes("hier")) day.setDate(day.getDate() - 1);
    const range = q.match(/entre\s+(\d{1,2})\s*h\s*(\d{2})?\s+et\s+(\d{1,2})\s*h\s*(\d{2})?/);
    if (range) {
        const at = (h, m) => new Date(new Date(day).setHours(+h, +(m || 0)));
        return { from: at(range[1], range[2]), to: at(range[3], range[4]), label: range[0] };
    }
    if (q.includes("hier")) return { from: day, to: new Date(day.getTime() + 86399999), label: "hier" };
    if (q.includes("aujourd")) return { from: day, to: now, label: "aujourd'hui" };
    const last = q.match(/(\d+)\s*(minute|heure|jour)/);
    const unit = { minute: 60000, heure: 3600000, jour: 86400000 };
    let ms = 86400000, label = "les dernières 24 heures";
    if (last) { ms = last[1] * unit[last[2]]; label = `les derniers ${last[1]} ${last[2]}(s)`; }
    else if (q.includes("dernière heure")) { ms = 3600000; label = "la dernière heure"; }
    return { from: new Date(now - ms), to: now, label };
}

function cause(message = "") {
    const m = message.toLowerCase();
    if (m.includes("occupées") || m.includes("complet")) return "parking complet";
    if (m.includes("capteur hors ligne")) return "un capteur est hors ligne, l'occupation est inconnue";
    if (m.includes("administrateur")) return "accès administrateur refusé (jeton absent ou faux)";
    if (m.includes("localement")) return "refus local par le nœud d'accès";
    if (/not authori|denied|bad user/.test(m)) return "refus du broker MQTT (authentification ou ACL)";
    return "cause non précisée dans le log";
}

const src = x => ({
    source: x.source, placeId: x.placeId, timestamp: x.timestamp,
    message: x.message || x.description || `${x.eventType} ${JSON.stringify(x.value)}`
});

async function answerQuestion(question) {
    const q = question.toLowerCase();
    const { from, to, label } = parsePeriod(q);
    const timestamp = { $gte: from, $lte: to };
    const place = q.match(/\bp[12]\b/)?.[0].toUpperCase();
    const reply = (answer, list = []) => ({ answer: `Sur ${label} : ${answer}`, sources: list.slice(0, 10).map(src) });
    const logs = filter => AuditLog.find({ ...filter, timestamp, ...(place && { source: place }) }).sort({ timestamp: -1 }).lean();
    const events = () => Event.find({ timestamp, ...(place && { placeId: place }) }).sort({ timestamp: -1 }).lean();

    if (/refus|denied|rate|limit/.test(q)) {
        const list = await logs({ status: { $in: ["DENIED", "RATE_LIMITED"] } });
        if (!list.length) return reply("aucun refus enregistré.");
        const counts = {};
        for (const l of list) {
            const c = l.status === "RATE_LIMITED" ? "commandes trop rapprochées (limite de débit)" : cause(l.message);
            counts[c] = (counts[c] || 0) + 1;
        }
        return reply(`${list.length} refus. Causes : ${Object.entries(counts).map(([c, n]) => `${c} (${n})`).join(" ; ")}.`, list);
    }
    if (/coupure|interruption|lwt/.test(q)) {
        const list = await logs({ category: "COUPURE" });
        const repeated = detectRepeatedCuts(list).map(a => `${a.source} (${a.count})`);
        return reply(`${list.length} coupure(s). ${repeated.length ? "Répétées : " + repeated.join(", ") : "Aucune source répétée (3 ou plus)"}.`, list);
    }
    if (/flapping|oscillation/.test(q)) {
        const found = detectFlapping((await events()).filter(e => e.eventType === "ETAT"));
        return reply(found.length
            ? found.map(a => `${a.placeId} : ${a.rapidChanges} changements à 3 s ou moins d'écart`).join(" ; ") + "."
            : "aucun flapping détecté.", found);
    }
    if (/activit|résum|resum|occup|barri|ouvert/.test(q)) {
        const list = await events();
        const n = f => list.filter(f).length;
        const l = await logs({});
        return reply(`${n(e => e.value?.etat === "OCCUPEE")} occupation(s), ${n(e => e.value?.etat === "LIBRE")} libération(s), ` +
            `${n(e => e.value?.barrier === "OPEN")} ouverture(s) de barrière, ${l.filter(x => x.status === "DENIED").length} refus, ` +
            `${l.filter(x => x.category === "COUPURE").length} coupure(s).`, list);
    }
    return { answer: "Exemples : « résume l'activité entre 10h et 12h », « pourquoi un refus aujourd'hui ? », « coupures hier », « flapping P1 ».", sources: [] };
}

module.exports = { answerQuestion };
