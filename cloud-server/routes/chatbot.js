
const express = require("express");

const router = express.Router();

const adminAuth = require("../middleware/adminAuth");

const {
    answerQuestion
} = require("../services/chatbotService");

router.use(adminAuth);

router.post("/", async (req, res) => {

    try {

        const question = req.body.question;

        if (
            typeof question !== "string" ||
            !question.trim() ||
            question.length > 500
        ) {

            return res.status(400).json({
                error: "Question invalide"
            });
        }

        const result = await answerQuestion(question);

        res.json(result);

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});

module.exports = router;
