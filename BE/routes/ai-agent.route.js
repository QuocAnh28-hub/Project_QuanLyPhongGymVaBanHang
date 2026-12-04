
const express = require("express");
const router = express.Router();

const AiAgentController = require("../controllers/ai-agent.controller");
const { aiAgentLimiter } = require("../middleware/rate-limit");

router.post("/chat", aiAgentLimiter, AiAgentController.chat);

module.exports = router;
