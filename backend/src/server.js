import http from "http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import app from "./app.js";
import prisma from "./config/prisma.js";
import {
  authorizeChatAccess,
  getChatRoomName,
  resolveChannelForViewer,
} from "./services/deliveryChat.service.js";

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.set("io", io);

io.on("connection", (socket) => {
  console.log(`WebSocket client connected: ${socket.id}`);

  socket.on("chat:join", async ({ orderId, token, channel = null } = {}, ack) => {
    try {
      const parsedId = Number(orderId);
      if (!Number.isFinite(parsedId) || parsedId <= 0 || !token) {
        if (typeof ack === "function") ack({ success: false, message: "Invalid chat join request." });
        return;
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const [user, order] = await Promise.all([
        prisma.user.findUnique({
          where: { id: decoded.id },
          select: { id: true, email: true, role: true, isActive: true },
        }),
        prisma.order.findUnique({
          where: { id: parsedId },
          select: {
            id: true,
            customerId: true,
            receiverCustomerId: true,
            senderEmail: true,
            receiverEmail: true,
            assignedAgentId: true,
          },
        }),
      ]);

      if (!user || !user.isActive || !order) {
        if (typeof ack === "function") ack({ success: false, message: "Unauthorized." });
        return;
      }

      const viewer = authorizeChatAccess(order, user);
      const resolvedChannel = resolveChannelForViewer(viewer, channel);
      const baseRoom = getChatRoomName(parsedId);
      const channelRoom = getChatRoomName(parsedId, resolvedChannel);
      socket.join(baseRoom);
      socket.join(channelRoom);
      if (typeof ack === "function") ack({ success: true, room: channelRoom, channel: resolvedChannel });
    } catch (err) {
      if (typeof ack === "function") {
        ack({ success: false, message: err.message || "Chat room access denied." });
      }
    }
  });

  socket.on("chat:leave", ({ orderId, channel = null } = {}) => {
    const parsedId = Number(orderId);
    if (Number.isFinite(parsedId) && parsedId > 0) {
      if (channel) {
        socket.leave(getChatRoomName(parsedId, channel));
      } else {
        socket.leave(getChatRoomName(parsedId));
      }
    }
  });

  socket.on("disconnect", () => {
    console.log(`WebSocket client disconnected: ${socket.id}`);
  });
});

// Export io so we can emit events from other modules
export { io };

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    // Warm up Neon PostgreSQL connection pool and keep it warm so login/dashboard stay fast
    prisma.$queryRaw`SELECT 1`.catch((err) =>
      console.warn("Initial DB warmup failed:", err?.message || err)
    );
    const keepAliveTimer = setInterval(() => {
      prisma.$queryRaw`SELECT 1`.catch(() => {});
    }, 4 * 60 * 1000);
    if (typeof keepAliveTimer.unref === "function") {
      keepAliveTimer.unref();
    }
});