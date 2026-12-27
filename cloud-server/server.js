
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const connectDB = require("./config/database");

const ingestRoutes = require("./routes/ingest");
const eventRoutes = require("./routes/events");
const auditRoutes = require("./routes/audit");
const analyticsRoutes = require("./routes/analytics");
const chatbotRoutes = require("./routes/chatbot");

const app = express();

app.use(cors());
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (req, res) => {
    res.json({
        status: "Cloud API running"
    });
});

app.use("/api/ingest", ingestRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/chatbot", chatbotRoutes);

async function start() {

    await connectDB();

    const PORT = process.env.PORT || 4000;

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Cloud API running on port ${PORT}`);
    });
}

start();
