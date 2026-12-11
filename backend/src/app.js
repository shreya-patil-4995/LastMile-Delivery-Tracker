import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import morgan from "morgan";
import adminRoutes from "./routes/admin.routes.js";
import rateRoutes from "./routes/rate.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import agentRoutes from "./routes/agent.routes.js";
import orderRoutes from "./routes/order.routes.js";
import agentDashboardRoutes from "./routes/agentDashboard.routes.js";
import authRoutes from "./routes/auth.routes.js";
dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(morgan("dev"));
app.use("/api/admin", adminRoutes);
app.use("/api/rates", rateRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/agents",agentRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/agent-dashboard", agentDashboardRoutes);

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Last Mile Delivery Tracker API"
    });
});

app.get("/api/config", (req, res) => {
    res.json({
        success: true,
        geoapifyApiKey: process.env.GEOAPIFY_API_KEY || ""
    });
});

app.use("/api/auth", authRoutes);

export default app;