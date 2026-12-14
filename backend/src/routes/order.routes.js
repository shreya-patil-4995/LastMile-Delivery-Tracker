import express from "express";

import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import {
    createOrder,
    getAllOrders,
    getOrderById,
    getOrderEta,
    estimateOrderCharges,
    getAgentRecommendations,
    assignAgent,
    updateOrderStatus,
    updateOrderPrice,
    submitOrderFeedback,
    detectOrderDimensions
} from "../controllers/order.controller.js";
import {
    getOrderChat,
    postOrderChatMessage
} from "../controllers/deliveryChat.controller.js";

const router = express.Router();

router.use(protect);

router.post("/", authorize("ADMIN", "CUSTOMER"), createOrder);
router.post("/estimate", authorize("ADMIN", "CUSTOMER"), estimateOrderCharges);
router.post("/detect-dimensions", authorize("ADMIN", "CUSTOMER"), detectOrderDimensions);

router.get("/", authorize("ADMIN", "CUSTOMER"), getAllOrders);
router.get("/:id/eta", authorize("ADMIN", "CUSTOMER", "AGENT"), getOrderEta);
router.get("/:id/chat", authorize("ADMIN", "CUSTOMER", "AGENT"), getOrderChat);
router.post("/:id/chat/messages", authorize("CUSTOMER", "AGENT"), postOrderChatMessage);
router.get("/:id", authorize("ADMIN", "CUSTOMER"), getOrderById);

router.get("/:id/agent-recommendations", authorize("ADMIN"), getAgentRecommendations);

router.patch(
    "/:id/assign-agent",
    authorize("ADMIN"),
    assignAgent
);

router.patch(
    "/:id/feedback",
    authorize("CUSTOMER", "ADMIN"),
    submitOrderFeedback
);

router.patch(
    "/:id/status",
    authorize("ADMIN"),
    updateOrderStatus
);

router.patch(
    "/:id/price",
    authorize("ADMIN"),
    updateOrderPrice
);

export default router;