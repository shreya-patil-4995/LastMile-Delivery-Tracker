import express from "express";

import { dashboard, liveMap } from "../controllers/admin.controller.js";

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

export default router;