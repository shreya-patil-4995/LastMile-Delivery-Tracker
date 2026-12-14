import prisma from "../config/prisma.js";
import { sendOrderStatusEmail } from "../services/email.service.js";
import { invalidateOrdersCache } from "../services/order.service.js";
import { invalidateAuthUserCache } from "../middleware/auth.middleware.js";
import {
  closeChatSessionForOrder,
  syncChatMilestoneForOrder,
} from "../services/deliveryChat.service.js";

const SAFE_AGENT_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  agentProfile: {
    include: {
      location: true
    }
  }
};

export const getAgentProfile = async (req, res) => {
  try {
    const agent = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: SAFE_AGENT_SELECT
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: "Agent profile not found." });
    }

    return res.status(200).json({ success: true, data: agent });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const updateAgentProfile = async (req, res) => {
  try {
    const { firstName, lastName, phone, vehicleNumber, licenseNumber } = req.body;

    await Promise.all([
      prisma.user.update({
        where: { id: req.user.id },
        data: {
          firstName,
          lastName,
          phone
        }
      }),
      prisma.agentProfile.update({
        where: { userId: req.user.id },
        data: {
          vehicleNumber,
          licenseNumber
        }
      }),
    ]);

    invalidateAuthUserCache(req.user.id);
    invalidateOrdersCache();

    const updated = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: SAFE_AGENT_SELECT
    });

    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const updateAgentAvailability = async (req, res) => {
  try {
    const turningOn = Boolean(req.body.availability);
    const hasCoords =
      req.body.latitude !== undefined &&
      req.body.latitude !== null &&
      req.body.longitude !== undefined &&
      req.body.longitude !== null;
    const latitude = hasCoords ? Number(req.body.latitude) : NaN;
    const longitude = hasCoords ? Number(req.body.longitude) : NaN;

    const profile = await prisma.agentProfile.findUnique({
      where: { userId: req.user.id },
      include: { location: true }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Agent profile not found." });
    }

    if (turningOn && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      await prisma.agentLocation.upsert({
        where: { agentId: profile.id },
        update: { latitude, longitude, lastSeen: new Date() },
        create: { agentId: profile.id, latitude, longitude, lastSeen: new Date() }
      });
    }

    const updatedProfile = await prisma.agentProfile.update({
      where: { userId: req.user.id },
      data: { availability: turningOn },
      include: { location: true }
    });

    invalidateOrdersCache();

    return res.status(200).json({ success: true, data: updatedProfile });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const getAgentOrders = async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      where: { assignedAgentId: req.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        customer: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true }
        },
        receiverCustomer: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true }
        },
        trackingHistory: {
          orderBy: { createdAt: "desc" }
        }
      }
    });

    return res.status(200).json({ success: true, data: orders });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const getAgentOrderById = async (req, res) => {
  try {
    const order = await prisma.order.findFirst({
      where: {
        id: Number(req.params.id),
        assignedAgentId: req.user.id
      },
      include: {
        customer: true,
        trackingHistory: {
          orderBy: { createdAt: "desc" },
          include: {
            updatedBy: true
          }
        }
      }
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found or not assigned to you." });
    }

    return res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const updateAgentOrderStatus = async (req, res) => {
  try {
    const { status, remarks, deliveredToName, deliveryConfirmationNote } = req.body;
    const orderId = Number(req.params.id);

    // Verify order ownership
    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        assignedAgentId: req.user.id
      }
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found or not assigned to you." });
    }

    const isDelivered = status === "DELIVERED";
    const confirmedRecipient = isDelivered
      ? String(deliveredToName || "").trim() || order.receiverName || "Recipient"
      : null;
    const confirmationNote = isDelivered
      ? String(deliveryConfirmationNote || remarks || "").trim() ||
        `Confirmed delivery to ${confirmedRecipient}`
      : null;

    // Update order status & delivery confirmation if delivered
    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: {
        status,
        ...(isDelivered
          ? {
              deliveredToName: confirmedRecipient,
              deliveryConfirmedAt: new Date(),
              deliveryConfirmationNote: confirmationNote
            }
          : {})
      }
    });

    const historyRemarks = isDelivered
      ? `${remarks ? `${remarks} — ` : ""}Delivered & confirmed with ${confirmedRecipient}`
      : remarks || `Driver updated status to ${status}`;

    // Create tracking history log
    await prisma.trackingHistory.create({
      data: {
        orderId,
        status,
        updatedById: req.user.id,
        remarks: historyRemarks
      }
    });

    // Notify booking customer
    await prisma.notification.create({
      data: {
        userId: order.customerId,
        orderId,
        type: "SMS",
        message: isDelivered
          ? `Order ${order.orderNumber} delivered & confirmed with ${confirmedRecipient}.`
          : `Status update for order ${order.orderNumber}: Now ${status}. (${historyRemarks})`
      }
    });

    // Notify linked receiver account if distinct from booking customer
    if (order.receiverCustomerId && order.receiverCustomerId !== order.customerId) {
      await prisma.notification.create({
        data: {
          userId: order.receiverCustomerId,
          orderId,
          type: "SMS",
          message: isDelivered
            ? `Your incoming order ${order.orderNumber} has been delivered to ${confirmedRecipient}.`
            : `Incoming order ${order.orderNumber} status: ${status}. (${historyRemarks})`
        }
      });
    }

    // Create notification for Agent
    await prisma.notification.create({
      data: {
        userId: req.user.id,
        orderId,
        type: "SMS",
        message: `You successfully updated ${order.orderNumber} to ${status}.`
      }
    });

    // Trigger email notification to sender, receiver & customer
    sendOrderStatusEmail(orderId, status, historyRemarks).catch(err => console.error("Email dispatch failed:", err));

    const io = req.app.get("io");
    if (io) {
      io.emit("order:status", { orderId: updatedOrder.id, status: updatedOrder.status });
    }

    if (status === "DELIVERED" || status === "CANCELLED") {
      await closeChatSessionForOrder(orderId, {
        status,
        reason: historyRemarks,
        io
      }).catch((err) => console.error("Chat session close failed:", err));
    } else {
      await syncChatMilestoneForOrder(orderId, {
        status,
        remarks: historyRemarks,
        io
      }).catch((err) => console.error("Chat milestone sync failed:", err));
    }

    invalidateOrdersCache();

    return res.status(200).json({ success: true, data: updatedOrder });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const getAgentNotifications = async (req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      take: 20
    });

    return res.status(200).json({ success: true, data: notifications });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const updateAgentLocation = async (req, res) => {
  try {
    const latitude = Number(req.body.latitude);
    const longitude = Number(req.body.longitude);
    const orderId = req.body.orderId ? Number(req.body.orderId) : null;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return res.status(400).json({
        success: false,
        message: "Valid latitude and longitude are required."
      });
    }

    const agentProfile = await prisma.agentProfile.findUnique({
      where: { userId: req.user.id }
    });

    if (!agentProfile) {
      return res.status(404).json({
        success: false,
        message: "Agent profile not found."
      });
    }

    const now = new Date();
    const location = await prisma.agentLocation.upsert({
      where: { agentId: agentProfile.id },
      update: {
        latitude,
        longitude,
        lastSeen: now
      },
      create: {
        agentId: agentProfile.id,
        latitude,
        longitude,
        lastSeen: now
      }
    });

    if (!req.app.locals.realGpsAgents) {
      req.app.locals.realGpsAgents = new Map();
    }
    req.app.locals.realGpsAgents.set(agentProfile.id, Date.now());

    const io = req.app.get("io");
    if (io) {
      io.emit("agent:location", {
        agentId: req.user.id,
        orderId,
        latitude,
        longitude,
        isLiveGps: true,
        lastSeen: now
      });
    }

    invalidateOrdersCache();

    return res.status(200).json({ success: true, data: location });
  } catch (error) {
    console.error("updateAgentLocation error:", error);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};
