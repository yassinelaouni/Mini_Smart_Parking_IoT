
const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema({
    eventId: {
        type: String,
        required: true,
        unique: true
    },

    placeId: {
        type: String,
        enum: ["P1", "P2", "ACCESS", "PARKING"],
        required: true
    },

    eventType: {
        type: String,
        required: true
    },

    value: mongoose.Schema.Types.Mixed,

    source: {
        type: String,
        required: true
    },

    timestamp: {
        type: Date,
        required: true
    }

}, {
    timestamps: true
});

eventSchema.index({ timestamp: -1 });
eventSchema.index({ placeId: 1, timestamp: -1 });

module.exports = mongoose.model("Event", eventSchema);
