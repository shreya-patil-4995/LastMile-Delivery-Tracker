import prisma from "../config/prisma.js";
import { isCustomerPartyOnOrder } from "../utils/partyValidation.js";

export const DELIVERY_QUICK_ACTIONS = [
  {
    key: "AGENT_ARRIVING",
    label: "Agent is arriving",
    message: "Agent is arriving shortly at the location.",
  },
  {
    key: "DELIVERY_INSTRUCTIONS",
    label: "Need delivery instructions",
    message: "Need delivery instructions (landmark, gate code, or preferred drop point).",
  },
  {
    key: "RECEIVER_UNAVAILABLE",
    label: "Receiver unavailable",
    message: "Receiver unavailable at the delivery address — please confirm alternate contact or timing.",
  },
  {
    key: "DELIVERY_COMPLETED",
    label: "Delivery completed",
    message: "Delivery completed and parcel handed over.",
  },
];

const QUICK_ACTION_MAP = new Map(DELIVERY_QUICK_ACTIONS.map((q) => [q.key, q]));

const CLOSED_ORDER_STATUSES = ["DELIVERED", "CANCELLED"];

const createChatError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const CHAT_CHANNELS = ["SENDER_AGENT", "RECEIVER_AGENT", "SENDER_RECEIVER"];

export const getAllowedChannelsForRole = (participantRole) => {
  switch (String(participantRole || "").toUpperCase()) {
    case "SENDER":
      return ["SENDER_AGENT", "SENDER_RECEIVER"];
    case "RECEIVER":
      return ["RECEIVER_AGENT", "SENDER_RECEIVER"];
    case "AGENT":
      return ["SENDER_AGENT", "RECEIVER_AGENT"];
    case "ADMIN":
      return CHAT_CHANNELS;
    default:
      return [];
  }
};

export const resolveChannelForViewer = (viewer, requestedChannel = null) => {
  const allowed = getAllowedChannelsForRole(viewer?.participantRole);
  const raw = requestedChannel ? String(requestedChannel).trim().toUpperCase() : "";

  if (viewer?.isAdminAudit) {
    if (!raw || raw === "ALL") return "ALL";
    if (!CHAT_CHANNELS.includes(raw)) {
      throw createChatError("Invalid chat channel.", 400);
    }
    return raw;
  }

  if (!raw) {
    return allowed[0] || "SENDER_AGENT";
  }

  if (!CHAT_CHANNELS.includes(raw)) {
    throw createChatError("Invalid chat channel.", 400);
  }
  if (!allowed.includes(raw)) {
    throw createChatError("Forbidden: You cannot access this direct chat channel.", 403);
  }
  return raw;
};

export const getChatRoomName = (orderId, channel = null) =>
  channel
    ? `chat:order:${Number(orderId)}:${String(channel).trim().toUpperCase()}`
    : `chat:order:${Number(orderId)}`;

/**
 * Resolves strict RBAC permissions for a user on a shipment's delivery coordination chat.
 * Only booking customer/sender, receiver, assigned delivery agent, or admin (audit read-only) are allowed.
 */
export const authorizeChatAccess = (order, user) => {
  if (!order || !user) {
    throw createChatError("Order or user context missing.", 403);
  }

  if (user.role === "ADMIN") {
    return {
      userId: Number(user.id),
      participantRole: "ADMIN",
      canSend: false,
      isAdminAudit: true,
    };
  }

  if (user.role === "AGENT") {
    if (Number(order.assignedAgentId) !== Number(user.id)) {
      throw createChatError("Forbidden: You are not the assigned agent for this shipment.", 403);
    }
    return {
      userId: Number(user.id),
      participantRole: "AGENT",
      canSend: true,
      isAdminAudit: false,
    };
  }

  if (user.role === "CUSTOMER") {
    if (!isCustomerPartyOnOrder(order, user)) {
      throw createChatError("Forbidden: You are not a participant on this shipment.", 403);
    }
    const userEmail = String(user.email || "").trim().toLowerCase();
    const isSenderEmail = Boolean(
      order.senderEmail && userEmail && order.senderEmail.trim().toLowerCase() === userEmail
    );
    const isReceiverMatch =
      (order.receiverCustomerId && Number(order.receiverCustomerId) === Number(user.id)) ||
      Boolean(
        order.receiverEmail && userEmail && order.receiverEmail.trim().toLowerCase() === userEmail
      );

    const participantRole = isReceiverMatch && !isSenderEmail && Number(order.customerId) !== Number(user.id)
      ? "RECEIVER"
      : "SENDER";

    return {
      userId: Number(user.id),
      participantRole,
      canSend: true,
      isAdminAudit: false,
    };
  }

  throw createChatError("Forbidden: Unsupported role.", 403);
};

const fetchOrderWithChatParties = async (orderId) => {
  return prisma.order.findUnique({
    where: { id: Number(orderId) },
    include: {
      customer: {
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      },
      receiverCustomer: {
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      },
      assignedAgent: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          agentProfile: {
            select: { vehicleType: true, vehicleNumber: true, availability: true },
          },
        },
      },
      chatSession: {
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });
};

const formatChatPayload = (order, viewer, activeChannel = "ALL") => {
  const senderName =
    order.senderName ||
    `${order.customer?.firstName || ""} ${order.customer?.lastName || ""}`.trim() ||
    "Sender";
  const senderPhone = order.senderPhone || order.customer?.phone || "";
  const senderEmail = order.senderEmail || order.customer?.email || "";
  const senderAddress = order.senderAddress || order.pickupAddressLine;

  const receiverName =
    order.receiverName ||
    (order.receiverCustomer
      ? `${order.receiverCustomer.firstName} ${order.receiverCustomer.lastName}`.trim()
      : "") ||
    "Receiver";
  const receiverPhone = order.receiverPhone || order.receiverCustomer?.phone || "";
  const receiverEmail = order.receiverEmail || order.receiverCustomer?.email || "";
  const receiverAddress = order.receiverAddress || order.dropAddressLine;

  const agent = order.assignedAgent
    ? {
        id: order.assignedAgent.id,
        name: `${order.assignedAgent.firstName} ${order.assignedAgent.lastName}`.trim(),
        phone: order.assignedAgent.phone || "",
        email: order.assignedAgent.email || "",
        vehicleType: order.assignedAgent.agentProfile?.vehicleType || null,
        vehicleNumber: order.assignedAgent.agentProfile?.vehicleNumber || null,
      }
    : null;

  const isClosedOrder = CLOSED_ORDER_STATUSES.includes(order.status);
  const session = order.chatSession
    ? {
        id: order.chatSession.id,
        orderId: order.id,
        status: order.chatSession.status,
        isArchived: order.chatSession.isArchived,
        activatedAt: order.chatSession.activatedAt,
        closedAt: order.chatSession.closedAt,
        archivedAt: order.chatSession.archivedAt,
        closedReason: order.chatSession.closedReason,
      }
    : {
        id: null,
        orderId: order.id,
        status: isClosedOrder
          ? "CLOSED"
          : activeChannel === "SENDER_RECEIVER"
            ? "ACTIVE"
            : "WAITING_FOR_AGENT",
        isArchived: isClosedOrder,
        activatedAt: null,
        closedAt: null,
        archivedAt: null,
        closedReason: null,
      };

  const sessionIsActive =
    session.status === "ACTIVE" && !session.isArchived && !isClosedOrder;
  const canSendChannel =
    activeChannel === "SENDER_RECEIVER"
      ? Boolean(viewer.canSend && !isClosedOrder && !session.isArchived)
      : Boolean(viewer.canSend && sessionIsActive && order.assignedAgentId);

  const rawMessages = order.chatSession?.messages || [];
  const filteredMessages =
    activeChannel === "ALL"
      ? rawMessages
      : rawMessages.filter((m) => m.channel === activeChannel && m.messageType !== "SYSTEM");

  return {
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      objectType: order.objectType,
      orderType: order.orderType,
      paymentType: order.paymentType,
      billableWeight: Number(order.billableWeight || 0),
      totalAmount: Number(order.totalAmount || 0),
      pickupAddressLine: order.pickupAddressLine,
      dropAddressLine: order.dropAddressLine,
      pickupPincode: order.pickupPincode,
      dropPincode: order.dropPincode,
      deliveredToName: order.deliveredToName || null,
      deliveryConfirmedAt: order.deliveryConfirmedAt || null,
      deliveryConfirmationNote: order.deliveryConfirmationNote || null,
    },
    viewer: {
      ...viewer,
      userId: order.assignedAgentId && viewer.participantRole === "AGENT"
        ? order.assignedAgentId
        : viewer.userId || null,
      activeChannel,
      allowedChannels: getAllowedChannelsForRole(viewer.participantRole),
      canSend: canSendChannel,
    },
    participants: {
      sender: {
        name: senderName,
        phone: senderPhone,
        email: senderEmail,
        address: senderAddress,
      },
      receiver: {
        name: receiverName,
        phone: receiverPhone,
        email: receiverEmail,
        address: receiverAddress,
      },
      agent,
    },
    session,
    quickActions: DELIVERY_QUICK_ACTIONS,
    messages: filteredMessages.map((m) => ({
      id: m.id,
      sessionId: m.sessionId,
      orderId: m.orderId,
      channel: m.channel || "SHARED",
      senderUserId: m.senderUserId,
      senderRole: m.senderRole,
      senderName: m.senderName,
      senderPhone: m.senderPhone,
      messageType: m.messageType,
      quickActionKey: m.quickActionKey,
      content: m.content,
      createdAt: m.createdAt,
    })),
  };
};

const emitChatEvent = (io, orderId, eventName, payload, channel = null) => {
  if (!io) return;
  if (channel) {
    io.to(getChatRoomName(orderId, channel)).emit(eventName, payload);
    io.to(getChatRoomName(orderId, "ALL")).emit(eventName, payload);
    return;
  }
  io.to(getChatRoomName(orderId)).emit(eventName, payload);
};

/**
 * Automatically creates or reactivates the shipment's delivery coordination chat session
 * when a delivery agent is assigned or overridden.
 */
export const activateChatSessionForOrder = async (
  orderId,
  { agentId = null, io = null, isOverride = false } = {}
) => {
  const order = await prisma.order.findUnique({
    where: { id: Number(orderId) },
    include: {
      assignedAgent: { select: { id: true, firstName: true, lastName: true, phone: true } },
      chatSession: true,
    },
  });
  if (!order || CLOSED_ORDER_STATUSES.includes(order.status)) return null;
  if (!order.assignedAgentId && !agentId) return null;

  const now = new Date();
  const agentName = order.assignedAgent
    ? `${order.assignedAgent.firstName} ${order.assignedAgent.lastName}`.trim()
    : "Delivery Agent";
  const agentPhone = order.assignedAgent?.phone ? ` (${order.assignedAgent.phone})` : "";

  const session = await prisma.deliveryChatSession.upsert({
    where: { orderId: order.id },
    update: {
      status: "ACTIVE",
      isArchived: false,
      activatedAt: order.chatSession?.activatedAt || now,
      closedAt: null,
      archivedAt: null,
      closedReason: null,
    },
    create: {
      orderId: order.id,
      status: "ACTIVE",
      isArchived: false,
      activatedAt: now,
    },
  });

  const systemText = isOverride
    ? `Delivery agent reassigned to ${agentName}${agentPhone}. Active coordination channel updated.`
    : `Delivery chat activated! Agent ${agentName}${agentPhone} is now connected with Sender (${order.senderName || "Sender"}) and Receiver (${order.receiverName || "Receiver"}).`;

  const msg = await prisma.deliveryChatMessage.create({
    data: {
      sessionId: session.id,
      orderId: order.id,
      senderRole: "SYSTEM",
      senderName: "Delivery Coordinator",
      messageType: "SYSTEM",
      content: systemText,
    },
  });

  emitChatEvent(io, order.id, "chat:session", {
    orderId: order.id,
    session,
  });
  emitChatEvent(io, order.id, "chat:message", msg);

  return { session, message: msg };
};

/**
 * Posts a delivery status coordination milestone into an active chat session.
 */
export const syncChatMilestoneForOrder = async (
  orderId,
  { status, remarks = "", io = null } = {}
) => {
  const session = await prisma.deliveryChatSession.findUnique({
    where: { orderId: Number(orderId) },
  });
  if (!session || session.status !== "ACTIVE") return null;

  const content = remarks
    ? `Shipment update: ${status.replace(/_/g, " ")} — ${remarks}`
    : `Shipment status updated to ${status.replace(/_/g, " ")}.`;

  const msg = await prisma.deliveryChatMessage.create({
    data: {
      sessionId: session.id,
      orderId: Number(orderId),
      senderRole: "SYSTEM",
      senderName: "Delivery Coordinator",
      messageType: "SYSTEM",
      content,
    },
  });

  emitChatEvent(io, orderId, "chat:message", msg);
  return msg;
};

/**
 * Automatically closes & archives the shipment's chat session once delivery is completed or cancelled.
 */
export const closeChatSessionForOrder = async (
  orderId,
  { status = "DELIVERED", reason = "", io = null } = {}
) => {
  const order = await prisma.order.findUnique({
    where: { id: Number(orderId) },
    include: { chatSession: true },
  });
  if (!order) return null;

  // Only create/close if a session exists or an agent was assigned
  if (!order.chatSession && !order.assignedAgentId) return null;

  const now = new Date();
  const closedReason = reason || `Order ${status}`;

  const session = await prisma.deliveryChatSession.upsert({
    where: { orderId: order.id },
    update: {
      status: "CLOSED",
      isArchived: true,
      closedAt: now,
      archivedAt: now,
      closedReason,
    },
    create: {
      orderId: order.id,
      status: "CLOSED",
      isArchived: true,
      activatedAt: order.createdAt,
      closedAt: now,
      archivedAt: now,
      closedReason,
    },
  });

  const msg = await prisma.deliveryChatMessage.create({
    data: {
      sessionId: session.id,
      orderId: order.id,
      senderRole: "SYSTEM",
      senderName: "Delivery Coordinator",
      messageType: "SYSTEM",
      content: `Order ${status}${order.deliveredToName ? ` (confirmed with ${order.deliveredToName})` : ""}. Delivery chat session is now closed and archived for reference.`,
    },
  });

  emitChatEvent(io, order.id, "chat:session", {
    orderId: order.id,
    session,
  });
  emitChatEvent(io, order.id, "chat:message", msg);

  return { session, message: msg };
};

/**
 * Retrieves shipment chat session, participants, status, and full history (enforcing RBAC).
 */
export const getOrderChatService = async (orderId, user, { channel = null } = {}) => {
  const parsedId = Number(orderId);
  if (!Number.isFinite(parsedId) || parsedId <= 0) {
    throw createChatError("Invalid order ID.", 400);
  }

  let order = await fetchOrderWithChatParties(parsedId);
  if (!order) {
    throw createChatError("Order not found.", 404);
  }

  const viewer = authorizeChatAccess(order, user);
  const activeChannel = resolveChannelForViewer(viewer, channel);

  // Lazy-initialize missing chat session for pre-existing orders that already have an assigned agent
  if (!order.chatSession && order.assignedAgentId) {
    if (CLOSED_ORDER_STATUSES.includes(order.status)) {
      await closeChatSessionForOrder(order.id, { status: order.status });
    } else {
      await activateChatSessionForOrder(order.id, { agentId: order.assignedAgentId });
    }
    order = await fetchOrderWithChatParties(parsedId);
  }

  // Ensure delivered/cancelled order sessions are strictly marked closed/archived
  if (
    order.chatSession &&
    order.chatSession.status === "ACTIVE" &&
    CLOSED_ORDER_STATUSES.includes(order.status)
  ) {
    await closeChatSessionForOrder(order.id, { status: order.status });
    order = await fetchOrderWithChatParties(parsedId);
  }

  return formatChatPayload(order, viewer, activeChannel);
};

/**
 * Posts a delivery coordination text message or quick-action update into a direct 1-on-1 shipment chat channel.
 */
export const postOrderChatMessageService = async (
  orderId,
  user,
  { content = "", quickActionKey = null, channel = null } = {},
  io = null
) => {
  const parsedId = Number(orderId);
  if (!Number.isFinite(parsedId) || parsedId <= 0) {
    throw createChatError("Invalid order ID.", 400);
  }

  let order = await fetchOrderWithChatParties(parsedId);
  if (!order) {
    throw createChatError("Order not found.", 404);
  }

  const viewer = authorizeChatAccess(order, user);
  if (!viewer.canSend) {
    throw createChatError(
      "Administrators have read-only audit access to shipment chat history.",
      403
    );
  }

  const activeChannel = resolveChannelForViewer(viewer, channel);

  if (CLOSED_ORDER_STATUSES.includes(order.status)) {
    throw createChatError("This chat session is closed and archived.", 400);
  }

  if (activeChannel !== "SENDER_RECEIVER" && !order.assignedAgentId) {
    throw createChatError(
      "Delivery agent chat activates once a delivery agent is assigned.",
      400
    );
  }

  if (!order.chatSession) {
    if (activeChannel === "SENDER_RECEIVER") {
      await prisma.deliveryChatSession.upsert({
        where: { orderId: order.id },
        update: { status: "ACTIVE", isArchived: false },
        create: { orderId: order.id, status: "ACTIVE", isArchived: false },
      });
    } else {
      await activateChatSessionForOrder(order.id, { agentId: order.assignedAgentId, io });
    }
    order = await fetchOrderWithChatParties(parsedId);
  }

  if (!order.chatSession || order.chatSession.status !== "ACTIVE" || order.chatSession.isArchived) {
    throw createChatError("This chat session is closed and archived.", 400);
  }

  let messageType = "TEXT";
  let resolvedQuickKey = null;
  let finalContent = String(content || "").trim();

  if (quickActionKey) {
    const qa = QUICK_ACTION_MAP.get(String(quickActionKey).trim().toUpperCase());
    if (!qa) {
      throw createChatError("Unsupported delivery quick action.", 400);
    }
    messageType = "QUICK_ACTION";
    resolvedQuickKey = qa.key;
    finalContent = finalContent || qa.message;
  }

  if (!finalContent) {
    throw createChatError("Message content cannot be empty.", 400);
  }

  if (finalContent.length > 1000) {
    throw createChatError("Message must be 1000 characters or fewer.", 400);
  }

  // Use the registered user profile info (and matching order party phone if customer)
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, firstName: true, lastName: true, phone: true },
  });

  const senderName = dbUser
    ? `${dbUser.firstName} ${dbUser.lastName}`.trim()
    : `${user.firstName || ""} ${user.lastName || ""}`.trim() || viewer.participantRole;
  const senderPhone =
    dbUser?.phone ||
    (viewer.participantRole === "SENDER"
      ? order.senderPhone
      : viewer.participantRole === "RECEIVER"
      ? order.receiverPhone
      : order.assignedAgent?.phone) ||
    null;

  const createdMsg = await prisma.deliveryChatMessage.create({
    data: {
      sessionId: order.chatSession.id,
      orderId: order.id,
      channel: activeChannel,
      senderUserId: user.id,
      senderRole: viewer.participantRole,
      senderName,
      senderPhone,
      messageType,
      quickActionKey: resolvedQuickKey,
      content: finalContent,
    },
  });

  emitChatEvent(io, order.id, "chat:message", createdMsg, activeChannel);

  return createdMsg;
};
