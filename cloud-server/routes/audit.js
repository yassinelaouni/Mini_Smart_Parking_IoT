
const express = require("express");
const router = express.Router();

const AuditLog = require("../models/AuditLog");
const adminAuth = require("../middleware/adminAuth");

router.use(adminAuth);

router.get("/", async (req, res) => {

    try {

        const filter = {};

        if (req.query.category) {
            filter.category = req.query.category;
        }

        if (req.query.status) {
            filter.status = req.query.status;
        }

        if (req.query.from) {
            filter.timestamp = { $gte: new Date(req.query.from) };
        }

        const logs = await AuditLog.find(filter)
            .sort({ timestamp: -1 })
            .limit(500);

        res.json(logs);

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

module.exports = router;
