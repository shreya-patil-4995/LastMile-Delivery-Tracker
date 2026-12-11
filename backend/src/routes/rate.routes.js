import express from "express";

import {
    getAiPolicy,
    saveAiPolicy,
    resetAiPolicy,
    simulateAiPricing
} from "../controllers/rate.controller.js";

import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

router.use(protect);

router.get("/ai-policy", authorize("ADMIN"), getAiPolicy);
router.put("/ai-policy", authorize("ADMIN"), saveAiPolicy);
router.post("/ai-policy/reset", authorize("ADMIN"), resetAiPolicy);
router.post("/ai-simulate", authorize("ADMIN"), simulateAiPricing);

export default router;