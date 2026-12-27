
const express = require("express");
const router = express.Router();

const Event = require("../models/Event");
const adminAuth = require("../middleware/adminAuth");

router.use(adminAuth);

router.get("/", async (req, res) => {

    try {

        const filter = {};

        if (req.query.placeId) {
            filter.placeId = req.query.placeId;
        }

        if (req.query.from || req.query.to) {

            filter.timestamp = {};

            if (req.query.from) {
                filter.timestamp.$gte = new Date(req.query.from);
            }

            if (req.query.to) {
                filter.timestamp.$lte = new Date(req.query.to);
            }
        }

        const events = await Event.find(filter)
            .sort({ timestamp: -1 })
            .limit(500);

        res.json(events);

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

module.exports = router;
