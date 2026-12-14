import prisma from "../config/prisma.js";
import { generateOrderNumber } from "../utils/orderNumber.js";
import { sendOrderStatusEmail } from "./email.service.js";
import {
    evaluateShipmentPriceWithAI,
    getAiPricingPolicy,
    computeBaseTariffFromPolicy,
    normalizeObjectType
} from "./aiPricing.service.js";
import { rankAgentsForOrder } from "./agentAssignment.service.js";
import { predictDeliveryEta } from "./etaPrediction.service.js";
import { extractAndValidateParty } from "../utils/partyValidation.js";
import { sharedOrdersCache } from "../utils/cache.js";
import {
    activateChatSessionForOrder,
    closeChatSessionForOrder,
    syncChatMilestoneForOrder
} from "./deliveryChat.service.js";

export const invalidateOrdersCache = () => {
    sharedOrdersCache.clear();
};

const isValidCoordPair = (lat, lng) => {
    if (lat === null || lat === undefined || lng === null || lng === undefined || lat === "" || lng === "") {
        return false;
    }
    const la = Number(lat);
    const ln = Number(lng);
    return (
        Number.isFinite(la) &&
        Number.isFinite(ln) &&
        la >= -90 &&
        la <= 90 &&
        ln >= -180 &&
        ln <= 180 &&
        !(la === 0 && ln === 0)
    );
};

const extractPincodeFromText = (address) => {
    const match = String(address || "").match(/\b\d{5,6}\b/);
    return match ? match[0] : null;
};

const geocodeAddress = async (address) => {
    const text = String(address || "").trim();
    if (!text) return null;

    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (apiKey) {
        try {
            const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(text)}&limit=1&apiKey=${apiKey}`;
            const res = await fetch(url);
            const data = await res.json();
            if (data?.features?.length > 0) {
                const feature = data.features[0];
                const coords = feature.geometry?.coordinates;
                if (Array.isArray(coords) && coords.length >= 2) {
                    return {
                        lat: Number(coords[1]),
                        lng: Number(coords[0]),
                        postcode: feature.properties?.postcode || null
                    };
                }
            }
        } catch (e) {
            console.error("Geoapify geocoding failed:", e);
        }
    }

    try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=json&addressdetails=1&limit=1`;
        const res = await fetch(url, { headers: { "User-Agent": "LastMileLogistics" } });
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
            return {
                lat: parseFloat(data[0].lat),
                lng: parseFloat(data[0].lon),
                postcode: data[0].address?.postcode || null
            };
        }
    } catch (e) {
        console.error("Nominatim fallback geocoding failed:", e);
    }
    return null;
};

/** Resolves coordinates and postal code for any pickup or drop address without zone restrictions. */
export const resolveLocationInput = async ({ address, lat, lng, pincode }) => {
    let resolvedLat = isValidCoordPair(lat, lng) ? Number(lat) : null;
    let resolvedLng = isValidCoordPair(lat, lng) ? Number(lng) : null;
    let resolvedPincode = pincode ? String(pincode).trim() : extractPincodeFromText(address);

    if (resolvedLat === null || resolvedLng === null) {
        const geocoded = await geocodeAddress(address);
        if (geocoded) {
            resolvedLat = geocoded.lat;
            resolvedLng = geocoded.lng;
            if (!resolvedPincode && geocoded.postcode) {
                resolvedPincode = String(geocoded.postcode).trim();
            }
        }
    }

    return {
        lat: resolvedLat,
        lng: resolvedLng,
        pincode: resolvedPincode || "N/A"
    };
};

export const estimateOrderChargesService = async (data) => {
    const pickupAddrText = String(data.pickupAddress || "").trim();
    const dropAddrText = String(data.dropAddress || "").trim();

    const [pickupLoc, dropLoc] = await Promise.all([
        resolveLocationInput({
            address: pickupAddrText,
            lat: data.pickupLat,
            lng: data.pickupLng,
            pincode: data.pickupPincode
        }),
        resolveLocationInput({
            address: dropAddrText,
            lat: data.dropLat,
            lng: data.dropLng,
            pincode: data.dropPincode
        })
    ]);

    const volumetricWeight =
        (Number(data.lengthCm) * Number(data.widthCm) * Number(data.heightCm)) / 5000;
    const billableWeight = Math.max(Number(data.actualWeight), volumetricWeight);

    const policy = await getAiPricingPolicy();
    const { ratePerKg, baseDeliveryCharge, codCharge } = computeBaseTariffFromPolicy({
        orderType: data.orderType,
        paymentType: data.paymentType,
        billableWeight,
        policy
    });

    const resolvedObjectType = normalizeObjectType(data.objectType);

    const [aiPricing, etaPrediction] = await Promise.all([
        evaluateShipmentPriceWithAI({
            pickupAddress: pickupAddrText,
            dropAddress: dropAddrText,
            pickupLat: pickupLoc.lat,
            pickupLng: pickupLoc.lng,
            dropLat: dropLoc.lat,
            dropLng: dropLoc.lng,
            lengthCm: Number(data.lengthCm),
            widthCm: Number(data.widthCm),
            heightCm: Number(data.heightCm),
            actualWeight: Number(data.actualWeight),
            volumetricWeight,
            billableWeight,
            orderType: data.orderType,
            objectType: resolvedObjectType,
            paymentType: data.paymentType,
            baseDeliveryCharge,
            codCharge
        }),
        predictDeliveryEta({
            pickupAddress: pickupAddrText,
            dropAddress: dropAddrText,
            pickupPincode: pickupLoc.pincode,
            dropPincode: dropLoc.pincode,
            pickupLat: pickupLoc.lat,
            pickupLng: pickupLoc.lng,
            dropLat: dropLoc.lat,
            dropLng: dropLoc.lng,
            status: "PENDING",
            lengthCm: Number(data.lengthCm),
            widthCm: Number(data.widthCm),
            heightCm: Number(data.heightCm),
            actualWeight: Number(data.actualWeight),
            volumetricWeight,
            billableWeight,
            orderType: data.orderType,
            objectType: resolvedObjectType,
            paymentType: data.paymentType
        }).catch((err) => {
            console.error("Estimate ETA prediction failed:", err.message);
            return null;
        })
    ]);

    return {
        volumetric: volumetricWeight.toFixed(2),
        billable: billableWeight.toFixed(2),
        objectType: resolvedObjectType,
        categoryBasePrice: aiPricing.categoryBasePrice.toFixed(2),
        predictedCost: aiPricing.predictedCost.toFixed(2),
        distanceCharge: aiPricing.distanceCharge.toFixed(2),
        baseDeliveryCharge: baseDeliveryCharge.toFixed(2),
        deliveryCharge: aiPricing.recommendedDeliveryCharge.toFixed(2),
        codCharge: codCharge.toFixed(2),
        totalAmount: aiPricing.totalAmount.toFixed(2),
        ratePerKg,
        aiPricing,
        etaPrediction
    };
};

export const createOrderService = async (data, adminId, actorRole = "CUSTOMER") => {
    const sender = extractAndValidateParty(data, "sender");
    const receiver = extractAndValidateParty(data, "receiver");
    const pickupAddrText = String(data.pickupAddress || sender.address || "").trim();
    const dropAddrText = String(data.dropAddress || receiver.address || "").trim();
    if (pickupAddrText.length < 2) {
        throw createHttpError("Please provide a valid pickup address.", 400);
    }
    if (dropAddrText.length < 2) {
        throw createHttpError("Please provide a valid drop address.", 400);
    }

    const bookingCustomerId =
        actorRole === "CUSTOMER" ? Number(adminId) : Number(data.customerId);

    if (!Number.isFinite(bookingCustomerId) || bookingCustomerId <= 0) {
        throw createHttpError("A valid booking customer is required.", 400);
    }

    const customer = await prisma.user.findUnique({
        where: { id: bookingCustomerId }
    });

    if (!customer || customer.role !== "CUSTOMER") {
        throw createHttpError("Customer not found.", 404);
    }

    const matchedReceiverUser = await prisma.user.findFirst({
        where: {
            email: { equals: receiver.email, mode: "insensitive" },
            role: "CUSTOMER"
        },
        select: { id: true }
    });

    const [pickupLoc, dropLoc] = await Promise.all([
        resolveLocationInput({
            address: pickupAddrText,
            lat: data.pickupLat,
            lng: data.pickupLng,
            pincode: data.pickupPincode
        }),
        resolveLocationInput({
            address: dropAddrText,
            lat: data.dropLat,
            lng: data.dropLng,
            pincode: data.dropPincode
        })
    ]);

    const volumetricWeight =
        (Number(data.lengthCm) * Number(data.widthCm) * Number(data.heightCm)) / 5000;
    const billableWeight = Math.max(Number(data.actualWeight), volumetricWeight);

    const policy = await getAiPricingPolicy();
    const { baseDeliveryCharge, codCharge: baseCodCharge } = computeBaseTariffFromPolicy({
        orderType: data.orderType,
        paymentType: data.paymentType,
        billableWeight,
        policy
    });

    const resolvedObjectType = normalizeObjectType(data.objectType);

    const aiPricing = await evaluateShipmentPriceWithAI({
        pickupAddress: pickupAddrText,
        dropAddress: dropAddrText,
        pickupLat: pickupLoc.lat,
        pickupLng: pickupLoc.lng,
        dropLat: dropLoc.lat,
        dropLng: dropLoc.lng,
        lengthCm: Number(data.lengthCm),
        widthCm: Number(data.widthCm),
        heightCm: Number(data.heightCm),
        actualWeight: Number(data.actualWeight),
        volumetricWeight,
        billableWeight,
        orderType: data.orderType,
        objectType: resolvedObjectType,
        paymentType: data.paymentType,
        baseDeliveryCharge,
        codCharge: baseCodCharge
    });

    const hasAdminCustomDelivery =
        actorRole === "ADMIN" &&
        data.customDeliveryCharge !== undefined &&
        data.customDeliveryCharge !== null &&
        data.customDeliveryCharge !== "" &&
        Number.isFinite(Number(data.customDeliveryCharge)) &&
        Number(data.customDeliveryCharge) >= 0;

    const hasAdminCustomCod =
        actorRole === "ADMIN" &&
        data.customCodCharge !== undefined &&
        data.customCodCharge !== null &&
        data.customCodCharge !== "" &&
        Number.isFinite(Number(data.customCodCharge)) &&
        Number(data.customCodCharge) >= 0;

    const deliveryCharge = hasAdminCustomDelivery
        ? Math.round(Number(data.customDeliveryCharge) * 100) / 100
        : aiPricing.recommendedDeliveryCharge;

    const codCharge = hasAdminCustomCod
        ? Math.round(Number(data.customCodCharge) * 100) / 100
        : baseCodCharge;

    const totalAmount = Math.round((deliveryCharge + codCharge) * 100) / 100;
    const orderNumber = generateOrderNumber();

    const order = await prisma.order.create({
        data: {
            orderNumber,
            customerId: customer.id,
            senderName: sender.name,
            senderPhone: sender.phone,
            senderEmail: sender.email,
            senderAddress: sender.address,
            receiverName: receiver.name,
            receiverPhone: receiver.phone,
            receiverEmail: receiver.email,
            receiverAddress: receiver.address,
            receiverCustomerId: matchedReceiverUser?.id ?? null,
            pickupAddressLine: pickupAddrText,
            dropAddressLine: dropAddrText,
            pickupPincode: pickupLoc.pincode,
            dropPincode: dropLoc.pincode,
            pickupLat: pickupLoc.lat,
            pickupLng: pickupLoc.lng,
            dropLat: dropLoc.lat,
            dropLng: dropLoc.lng,
            lengthCm: data.lengthCm,
            widthCm: data.widthCm,
            heightCm: data.heightCm,
            actualWeight: data.actualWeight,
            volumetricWeight,
            billableWeight,
            orderType: data.orderType,
            objectType: resolvedObjectType,
            paymentType: data.paymentType,
            deliveryCharge,
            codCharge,
            totalAmount
        },
        include: {
            customer: true,
            receiverCustomer: {
                select: { id: true, firstName: true, lastName: true, email: true, phone: true }
            }
        }
    });

    const initialRemarks = hasAdminCustomDelivery || hasAdminCustomCod
        ? `Order Created (Sender: ${sender.name} → Receiver: ${receiver.name} | Admin Override: ₹${totalAmount.toFixed(2)})`
        : aiPricing.aiUsed
        ? `Order Created (Sender: ${sender.name} → Receiver: ${receiver.name} | ${resolvedObjectType} ₹${aiPricing.categoryBasePrice} + Predicted ₹${aiPricing.predictedCost} + Distance ₹${aiPricing.distanceCharge} = ₹${totalAmount.toFixed(2)})`
        : `Order Created (Sender: ${sender.name} → Receiver: ${receiver.name} | ${resolvedObjectType})`;

    await prisma.trackingHistory.create({
        data: {
            orderId: order.id,
            status: "PENDING",
            updatedById: adminId,
            remarks: initialRemarks
        }
    });

    if (matchedReceiverUser?.id && matchedReceiverUser.id !== customer.id) {
        await prisma.notification.create({
            data: {
                userId: matchedReceiverUser.id,
                orderId: order.id,
                type: "SMS",
                message: `Incoming shipment #${order.orderNumber} booked by ${sender.name} to your address (${receiver.address}).`,
                status: "Recorded",
                isSent: true,
                sentAt: new Date()
            }
        });
    }

    sendOrderStatusEmail(order.id, "PENDING", initialRemarks).catch((err) =>
        console.error("Email dispatch failed:", err)
    );

    invalidateOrdersCache();

    return {
        ...order,
        aiPricing
    };
};

export const getAllOrdersService = async (query, currentUser = null) => {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const includeTracking =
        query.includeTracking === "1" ||
        query.includeTracking === "true" ||
        query.includeTracking === true;

    const cacheKey = JSON.stringify({
        role: currentUser?.role || "ANON",
        uid: currentUser?.id || 0,
        page,
        limit,
        status: query.status || "",
        partyRole: query.partyRole || "",
        customerId: query.customerId || "",
        search: query.search || "",
        includeTracking,
    });

    return sharedOrdersCache.getOrLoad(cacheKey, async () => {
        const where = {};
        const andClauses = [];

        if (query.status) {
            where.status = query.status;
        }

        if (currentUser?.role === "CUSTOMER") {
            const partyRole = String(query.partyRole || "").toUpperCase();
            const userEmail = String(currentUser.email || "").trim();
            if (partyRole === "SENT" || partyRole === "BOOKED") {
                andClauses.push({
                    OR: [
                        { customerId: currentUser.id },
                        ...(userEmail ? [{ senderEmail: { equals: userEmail, mode: "insensitive" } }] : [])
                    ]
                });
            } else if (partyRole === "RECEIVED") {
                andClauses.push({
                    OR: [
                        { receiverCustomerId: currentUser.id },
                        ...(userEmail ? [{ receiverEmail: { equals: userEmail, mode: "insensitive" } }] : [])
                    ]
                });
            } else {
                andClauses.push({
                    OR: [
                        { customerId: currentUser.id },
                        { receiverCustomerId: currentUser.id },
                        ...(userEmail
                            ? [
                                  { senderEmail: { equals: userEmail, mode: "insensitive" } },
                                  { receiverEmail: { equals: userEmail, mode: "insensitive" } }
                              ]
                            : [])
                    ]
                });
            }
        } else if (query.customerId) {
            const cid = Number(query.customerId);
            andClauses.push({
                OR: [{ customerId: cid }, { receiverCustomerId: cid }]
            });
        }

        if (query.search) {
            const q = String(query.search).trim();
            andClauses.push({
                OR: [
                    { orderNumber: { contains: q, mode: "insensitive" } },
                    { senderName: { contains: q, mode: "insensitive" } },
                    { receiverName: { contains: q, mode: "insensitive" } },
                    { senderEmail: { contains: q, mode: "insensitive" } },
                    { receiverEmail: { contains: q, mode: "insensitive" } }
                ]
            });
        }

        if (andClauses.length > 0) {
            where.AND = andClauses;
        }

        // Flat single-hop fetch avoids Prisma's 12-query sequential nested-include waterfall
        const [flatOrders, total] = await Promise.all([
            prisma.order.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
            }),
            prisma.order.count({ where }),
        ]);

        if (flatOrders.length === 0) {
            return {
                total,
                page,
                totalPages: Math.ceil(total / limit),
                orders: [],
            };
        }

        const userIdSet = new Set();
        const agentUserIdSet = new Set();
        const orderIds = flatOrders.map((o) => {
            if (o.customerId) userIdSet.add(o.customerId);
            if (o.receiverCustomerId) userIdSet.add(o.receiverCustomerId);
            if (o.assignedAgentId) {
                userIdSet.add(o.assignedAgentId);
                agentUserIdSet.add(o.assignedAgentId);
            }
            return o.id;
        });

        const userIds = Array.from(userIdSet);
        const agentUserIds = Array.from(agentUserIdSet);

        const [users, agentProfiles, trackingRows] = await Promise.all([
            userIds.length > 0
                ? prisma.user.findMany({
                      where: { id: { in: userIds } },
                      select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          email: true,
                          phone: true,
                          role: true,
                          isActive: true,
                      },
                  })
                : [],
            agentUserIds.length > 0
                ? prisma.agentProfile.findMany({
                      where: { userId: { in: agentUserIds } },
                  })
                : [],
            includeTracking
                ? prisma.trackingHistory.findMany({
                      where: { orderId: { in: orderIds } },
                      orderBy: { createdAt: "desc" },
                      select: {
                          id: true,
                          orderId: true,
                          status: true,
                          remarks: true,
                          createdAt: true,
                      },
                  })
                : [],
        ]);

        const agentProfileIds = agentProfiles.map((p) => p.id);
        const agentLocations =
            agentProfileIds.length > 0
                ? await prisma.agentLocation.findMany({
                      where: { agentId: { in: agentProfileIds } },
                  })
                : [];

        const userMap = new Map(users.map((u) => [u.id, u]));
        const locationMap = new Map(agentLocations.map((l) => [l.agentId, l]));
        const agentProfileMap = new Map(
            agentProfiles.map((p) => [
                p.userId,
                { ...p, location: locationMap.get(p.id) || null },
            ])
        );

        const trackingMap = new Map();
        if (includeTracking) {
            for (const row of trackingRows) {
                if (!trackingMap.has(row.orderId)) trackingMap.set(row.orderId, []);
                trackingMap.get(row.orderId).push(row);
            }
        }

        const orders = flatOrders.map((o) => {
            const assignedUser = o.assignedAgentId ? userMap.get(o.assignedAgentId) || null : null;
            return {
                ...o,
                customer: o.customerId ? userMap.get(o.customerId) || null : null,
                receiverCustomer: o.receiverCustomerId ? userMap.get(o.receiverCustomerId) || null : null,
                assignedAgent: assignedUser
                    ? {
                          ...assignedUser,
                          agentProfile: agentProfileMap.get(assignedUser.id) || null,
                      }
                    : null,
                ...(includeTracking ? { trackingHistory: trackingMap.get(o.id) || [] } : {}),
            };
        });

        return {
            total,
            page,
            totalPages: Math.ceil(total / limit),
            orders,
        };
    });
};

export const getOrderByIdService = async (id) => {
    return await prisma.order.findUnique({
        where: { id },
        include: {
            customer: true,
            receiverCustomer: {
                select: { id: true, firstName: true, lastName: true, email: true, phone: true }
            },
            assignedAgent: {
                include: {
                    agentProfile: {
                        include: {
                            location: true
                        }
                    }
                }
            },
            trackingHistory: {
                orderBy: { createdAt: "asc" },
                include: {
                    updatedBy: true
                }
            },
            assignmentHistory: {
                orderBy: { createdAt: "desc" },
                include: {
                    agent: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            phone: true
                        }
                    },
                    assignedBy: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            role: true
                        }
                    }
                }
            }
        }
    });
};

const createHttpError = (message, statusCode = 400) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

export const assignAgentService = async (
    orderId,
    agentId,
    adminId,
    { override = false, overrideReason = "", io = null } = {}
) => {
    const isAuto = agentId === "auto" || !agentId;

    const initialOrder = await prisma.order.findUnique({
        where: { id: orderId }
    });

    if (!initialOrder) {
        throw createHttpError("Order not found.", 404);
    }

    if (initialOrder.status === "DELIVERED") {
        throw createHttpError("Delivered orders cannot be reassigned.", 400);
    }

    const ranking = await rankAgentsForOrder(initialOrder, prisma);
    let resolvedAgentId;
    let evaluation = null;

    if (isAuto) {
        if (!ranking.recommendedAgent) {
            throw createHttpError(
                "No available eligible agents found for intelligent auto-assignment.",
                400
            );
        }
        resolvedAgentId = ranking.recommendedAgent.agentId;
        evaluation = ranking.recommendedAgent;
    } else {
        resolvedAgentId = Number(agentId);
        if (!Number.isFinite(resolvedAgentId) || resolvedAgentId <= 0) {
            throw createHttpError("Valid agentId is required.", 400);
        }

        const matched = ranking.recommendations.find((r) => r.agentId === resolvedAgentId);
        if (!matched) {
            const targetAgent = await prisma.user.findUnique({
                where: { id: resolvedAgentId },
                include: { agentProfile: true }
            });
            if (!targetAgent || targetAgent.role !== "AGENT") {
                throw createHttpError("Agent not found.", 404);
            }
            if (!targetAgent.isActive) {
                throw createHttpError("Agent account is deactivated.", 400);
            }
            throw createHttpError("Agent is unavailable.", 400);
        }
        evaluation = matched;
    }

    const cleanedOverrideReason = overrideReason ? String(overrideReason).trim() : null;

    const result = await prisma.$transaction(
        async (tx) => {
            const order = await tx.order.findUnique({
                where: { id: orderId },
                select: { id: true, status: true, assignedAgentId: true }
            });

            if (!order) {
                throw createHttpError("Order not found.", 404);
            }

            if (order.status === "DELIVERED") {
                throw createHttpError("Delivered orders cannot be reassigned.", 400);
            }

            // Prevent duplicate assignments to the same agent on an already-active order
            const hasActiveAssignment =
                order.assignedAgentId !== null && !["PENDING", "FAILED"].includes(order.status);

            if (hasActiveAssignment && order.assignedAgentId === resolvedAgentId) {
                throw createHttpError("Order is already assigned to this delivery agent.", 409);
            }

            if (hasActiveAssignment && order.assignedAgentId !== resolvedAgentId && !override) {
                throw createHttpError(
                    "Order is already assigned to another agent. Confirm override to reassign.",
                    409
                );
            }

            const assignmentMode = hasActiveAssignment
                ? "OVERRIDE"
                : isAuto
                ? "AUTO"
                : "MANUAL";

            const updatedOrder = await tx.order.update({
                where: { id: orderId },
                data: {
                    assignedAgentId: resolvedAgentId,
                    status: "ASSIGNED"
                }
            });

            const assignmentRecord = await tx.assignmentHistory.create({
                data: {
                    orderId,
                    agentId: resolvedAgentId,
                    assignedById: adminId,
                    previousAgentId: order.assignedAgentId || null,
                    assignmentMode,
                    score: evaluation?.totalScore ?? null,
                    scoreBreakdown: evaluation?.breakdown ?? null,
                    selectionReasons: evaluation?.selectionReasons ?? null,
                    overrideReason: assignmentMode === "OVERRIDE" ? cleanedOverrideReason : null
                },
                include: {
                    agent: {
                        select: { id: true, firstName: true, lastName: true, email: true, phone: true }
                    },
                    assignedBy: {
                        select: { id: true, firstName: true, lastName: true, role: true }
                    }
                }
            });

            const agentFullName = `${evaluation.firstName} ${evaluation.lastName}`;
            const scoreSuffix =
                evaluation?.totalScore !== undefined ? ` (Score: ${evaluation.totalScore}/100)` : "";
            let agentRemarks;
            if (assignmentMode === "OVERRIDE") {
                agentRemarks = `Admin override reassigned to ${agentFullName}${scoreSuffix}${
                    cleanedOverrideReason ? ` — ${cleanedOverrideReason}` : ""
                }`;
            } else if (assignmentMode === "AUTO") {
                agentRemarks = `Intelligently auto-assigned to ${agentFullName}${scoreSuffix}`;
            } else {
                agentRemarks = `Manually assigned to ${agentFullName}${scoreSuffix}`;
            }

            await tx.trackingHistory.create({
                data: {
                    orderId,
                    status: "ASSIGNED",
                    updatedById: adminId,
                    remarks: agentRemarks
                }
            });

            return {
                updatedOrder,
                assignmentRecord,
                evaluation,
                agentRemarks
            };
        },
        { maxWait: 10000, timeout: 25000 }
    );

    sendOrderStatusEmail(orderId, "ASSIGNED", result.agentRemarks).catch((err) =>
        console.error("Email dispatch failed:", err)
    );

    await activateChatSessionForOrder(orderId, {
        agentId: result.updatedOrder.assignedAgentId,
        io,
        isOverride: result.assignmentRecord?.assignmentMode === "OVERRIDE"
    }).catch((err) => console.error("Chat session activation failed:", err));

    invalidateOrdersCache();

    return {
        ...result.updatedOrder,
        assignment: result.assignmentRecord,
        evaluation: result.evaluation
    };
};

export const submitOrderFeedbackService = async (
    orderId,
    userId,
    actorRole,
    { rating, feedback = "" }
) => {
    const parsedRating = Number(rating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
        throw createHttpError("Rating must be an integer between 1 and 5.", 400);
    }

    const order = await prisma.order.findUnique({
        where: { id: orderId }
    });

    if (!order) {
        throw createHttpError("Order not found.", 404);
    }

    if (actorRole === "CUSTOMER" && order.customerId !== userId) {
        throw createHttpError("You can only rate your own orders.", 403);
    }

    if (order.status !== "DELIVERED") {
        throw createHttpError("Feedback can only be submitted after delivery.", 400);
    }

    if (order.customerRating !== null && order.customerRating !== undefined) {
        throw createHttpError("Feedback has already been submitted for this order.", 409);
    }

    const updated = await prisma.order.update({
        where: { id: orderId },
        data: {
            customerRating: parsedRating,
            customerFeedback: feedback ? String(feedback).trim().slice(0, 500) : null,
            ratedAt: new Date()
        }
    });
    invalidateOrdersCache();
    return updated;
};

export const updateOrderStatusService = async (
    orderId,
    status,
    remarks,
    userId,
    deliveryConfirmation = {},
    io = null
) => {
    const order = await prisma.order.findUnique({
        where: { id: orderId }
    });

    if (!order) {
        throw new Error("Order not found.");
    }

    const isDelivered = status === "DELIVERED";
    const confirmedRecipient = isDelivered
        ? String(deliveryConfirmation.deliveredToName || "").trim() ||
          order.receiverName ||
          "Recipient"
        : null;
    const confirmationNote = isDelivered
        ? String(deliveryConfirmation.deliveryConfirmationNote || remarks || "").trim() ||
          `Confirmed delivery to ${confirmedRecipient}`
        : null;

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

    const finalRemarks = isDelivered
        ? `${remarks ? `${remarks} — ` : ""}Delivered to ${confirmedRecipient}`
        : remarks;

    await prisma.trackingHistory.create({
        data: {
            orderId,
            status,
            updatedById: userId,
            remarks: finalRemarks
        }
    });

    if (order.receiverCustomerId && order.receiverCustomerId !== order.customerId) {
        await prisma.notification.create({
            data: {
                userId: order.receiverCustomerId,
                orderId,
                type: "SMS",
                message: isDelivered
                    ? `Shipment #${order.orderNumber} delivered to ${confirmedRecipient}.`
                    : `Incoming shipment #${order.orderNumber} updated to ${status}.`,
                status: "Recorded",
                isSent: true,
                sentAt: new Date()
            }
        }).catch(() => {});
    }

    sendOrderStatusEmail(orderId, status, finalRemarks).catch((err) =>
        console.error("Email dispatch failed:", err)
    );

    if (status === "DELIVERED" || status === "CANCELLED") {
        await closeChatSessionForOrder(orderId, {
            status,
            reason: finalRemarks,
            io
        }).catch((err) => console.error("Chat session close failed:", err));
    } else if (status === "ASSIGNED") {
        await activateChatSessionForOrder(orderId, { io }).catch((err) =>
            console.error("Chat session activate failed:", err)
        );
    } else {
        await syncChatMilestoneForOrder(orderId, {
            status,
            remarks: finalRemarks,
            io
        }).catch((err) => console.error("Chat milestone sync failed:", err));
    }

    invalidateOrdersCache();

    return updatedOrder;
};

export const updateOrderPriceService = async (
    orderId,
    { deliveryCharge, codCharge, remarks },
    adminId
) => {
    const order = await prisma.order.findUnique({
        where: { id: orderId }
    });

    if (!order) {
        throw new Error("Order not found.");
    }

    const parsedDelivery = Number(deliveryCharge);
    if (!Number.isFinite(parsedDelivery) || parsedDelivery < 0) {
        throw new Error("Valid non-negative deliveryCharge is required.");
    }

    const parsedCod =
        codCharge !== undefined && codCharge !== null && codCharge !== ""
            ? Number(codCharge)
            : Number(order.codCharge);

    if (!Number.isFinite(parsedCod) || parsedCod < 0) {
        throw new Error("Valid non-negative codCharge is required.");
    }

    const roundedDelivery = Math.round(parsedDelivery * 100) / 100;
    const roundedCod = Math.round(parsedCod * 100) / 100;
    const totalAmount = Math.round((roundedDelivery + roundedCod) * 100) / 100;

    const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: {
            deliveryCharge: roundedDelivery,
            codCharge: roundedCod,
            totalAmount
        }
    });

    const auditRemark =
        remarks && remarks.trim()
            ? `Admin Price Override (₹${totalAmount.toFixed(2)}): ${remarks.trim()}`
            : `Admin Price Override updated total from ₹${Number(order.totalAmount).toFixed(
                  2
              )} to ₹${totalAmount.toFixed(2)}`;

    await prisma.trackingHistory.create({
        data: {
            orderId,
            status: order.status,
            updatedById: adminId,
            remarks: auditRemark
        }
    });

    invalidateOrdersCache();

    return updatedOrder;
};
