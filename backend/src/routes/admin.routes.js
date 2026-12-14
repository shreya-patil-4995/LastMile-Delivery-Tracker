import express from "express";

import { dashboard, liveMap } from "../controllers/admin.controller.js";
import {
    getLogisticsInsights,
    askLogisticsAgent,
    saveRecommendationDecision,
} from "../controllers/logisticsAiAgent.controller.js";

import { protect } from "../middleware/auth.middleware.js";

import { authorize } from "../middleware/role.middleware.js";

const router = express.Router();

router.get(
    "/dashboard",
    protect,
    authorize("ADMIN"),
    dashboard
);

router.get(
    "/live-map",
    protect,
    authorize("ADMIN"),
    liveMap
);

// Admin-only AI Logistics Recommendation Agent routes
router.get(
    "/ai-agent/insights",
    protect,
    authorize("ADMIN"),
    getLogisticsInsights
);

router.post(
    "/ai-agent/chat",
    protect,
    authorize("ADMIN"),
    askLogisticsAgent
);

router.post(
    "/ai-agent/recommendations/:key/decision",
    protect,
    authorize("ADMIN"),
    saveRecommendationDecision
);

export default router;
