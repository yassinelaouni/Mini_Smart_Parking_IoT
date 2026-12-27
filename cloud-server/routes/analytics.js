
const express = require("express");

const router = express.Router();

const Event = require("../models/Event");
const AuditLog = require("../models/AuditLog");

const adminAuth = require("../middleware/adminAuth");
const {
    detectFlapping,
    detectRepeatedCuts
} = require("../services/anomalyDetector");
router.use(adminAuth);

router.get("/summary", async (req, res) => {

    try {

        const events = await Event.find({
            placeId: { $in: ["P1", "P2"] },
            eventType: "ETAT"
        }).sort({
            timestamp: -1
        });

        const latest = {};

        for (const event of events) {

            if (!latest[event.placeId]) {
                latest[event.placeId] = event.value;
            }
        }

        const values = Object.values(latest);

        const occupied = values.filter(
            v => v?.etat === "OCCUPEE"
        ).length;

        const free = values.filter(
            v => v?.etat === "LIBRE"
        ).length;

        const offline = values.filter(
            v => v?.etat === "HORS_LIGNE"
        ).length;

        const totalEvents = await Event.countDocuments();

        const totalLogs = await AuditLog.countDocuments();

        res.json({
            totalEvents,
            totalLogs,
            occupied,
            free,
            offline
        });

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

router.get("/timeline", async (req, res) => {

    try {

        const from = req.query.from
            ? new Date(req.query.from)
            : new Date(Date.now() - 24 * 60 * 60 * 1000);

        const to = req.query.to
            ? new Date(req.query.to)
            : new Date();

        if (
            !Number.isFinite(from.getTime()) ||
            !Number.isFinite(to.getTime()) ||
            from > to
        ) {
            return res.status(400).json({
                error: "Invalid date range"
            });
        }

        const data = await Event.aggregate([

            {
                $match: {
                    eventType: "ETAT",
                    timestamp: {
                        $gte: from,
                        $lte: to
                    }
                }
            },

            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m-%d %H:00",
                            date: "$timestamp"
                        }
                    },

                    changes: { $sum: 1 }

                }
            },

            { $sort: { _id: 1 } }

        ]);

        res.json(data);

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

router.get("/anomalies", async (req, res) => {

    try {

        const since = new Date(
            Date.now() - 60 * 60 * 1000
        );

        const events = await Event.find({
            eventType: "ETAT",
            timestamp: { $gte: since }
        });

        const logs = await AuditLog.find({
            category: "COUPURE",
            timestamp: { $gte: since }
        });

        const flapping = detectFlapping(events);

        const cuts = detectRepeatedCuts(logs);

        res.json({
            total: flapping.length + cuts.length,
            anomalies: [...flapping, ...cuts]
        });

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});
module.exports = router;
