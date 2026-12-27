
const mongoose = require("mongoose");

const auditSchema = new mongoose.Schema({

    eventId: {
        type: String,
        required: true,
        unique: true
    },

    category: {
        type: String,
        enum: [
            "CONNEXION",
            "COUPURE",
            "TENTATIVE",
            "ERREUR"
        ],
        required: true
    },

    status: {
        type: String,
        enum: [
            "OK",
            "DENIED",
            "RATE_LIMITED",
            "ANOMALIE"
        ],
        required: true
    },

    source: String,

    message: String,

    timestamp: {
        type: Date,
        required: true
    }

}, {
    timestamps: true
});

auditSchema.index({ timestamp: -1 });
auditSchema.index({ category: 1, timestamp: -1 });

module.exports = mongoose.model("AuditLog", auditSchema);
