
const express = require("express");
const router = express.Router();

const Event = require("../models/Event");
const AuditLog = require("../models/AuditLog");

router.post("/", async (req, res) => {

    const token = req.get("x-ingest-token");

    if (!process.env.CLOUD_INGEST_TOKEN ||
        token !== process.env.CLOUD_INGEST_TOKEN) {

        return res.status(401).json({
            error: "Invalid ingestion token"
        });
    }

    try {

        const data = req.body;

        if (!data.eventId || !data.timestamp || !data.source) {
            return res.status(400).json({
                error: "Missing event information"
            });
        }

        // IoT event
        if (data.eventType && data.placeId) {

           await Event.updateOne(
           { eventId: data.eventId },
           { $setOnInsert: {
            eventId: data.eventId,
            placeId: data.placeId,
            eventType: data.eventType,
            value: data.value,
            source: data.source,
            timestamp: data.timestamp
        }},
        { upsert: true }
    );

}

if (["CONNEXION","COUPURE","TENTATIVE","ERREUR"].includes(data.category) && data.status) {

    await AuditLog.updateOne(
        { eventId: data.eventId },
        { $setOnInsert: {
            eventId: data.eventId,
            category: data.category,
            status: data.status,
            source: data.source,
            message: data.message,
            timestamp: data.timestamp
        }},
        { upsert: true }
    );

}

if (!data.eventType && !data.category) {
    return res.status(400).json({
        error: "Unknown event format"
    });
}

res.json({
    success: true,
    eventId: data.eventId
});

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

module.exports = router;
