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
        codCharge
    });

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
        aiPricing
    };
};

export const createOrderService = async (data, adminId, actorRole = "CUSTOMER") => {
    const pickupAddrText = String(data.pickupAddress || "").trim();
    const dropAddrText = String(data.dropAddress || "").trim();
    if (pickupAddrText.length < 2) {
        throw new Error("Please provide a valid pickup address.");
    }
    if (dropAddrText.length < 2) {
        throw new Error("Please provide a valid drop address.");
    }

    const customer = await prisma.user.findUnique({
        where: { id: data.customerId }
    });

    if (!customer || customer.role !== "CUSTOMER") {
        throw new Error("Customer not found.");
    }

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
        }
    });

    const initialRemarks = hasAdminCustomDelivery || hasAdminCustomCod
        ? `Order Created (Admin Price Override: ₹${totalAmount.toFixed(2)})`
        : aiPricing.aiUsed
        ? `Order Created (${resolvedObjectType} ₹${aiPricing.categoryBasePrice} + Predicted ₹${aiPricing.predictedCost} + Distance ₹${aiPricing.distanceCharge} = ₹${totalAmount.toFixed(2)})`
        : `Order Created (${resolvedObjectType})`;

    await prisma.trackingHistory.create({
        data: {
            orderId: order.id,
            status: "PENDING",
            updatedById: adminId,
            remarks: initialRemarks
        }
    });

    sendOrderStatusEmail(order.id, "PENDING", initialRemarks).catch((err) =>
        console.error("Email dispatch failed:", err)
    );

    return {
        ...order,
        aiPricing
    };
};

export const getAllOrdersService = async (query) => {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;

    const where = {};

    if (query.status) {
        where.status = query.status;
    }

    if (query.customerId) {
        where.customerId = Number(query.customerId);
    }

    if (query.search) {
        where.orderNumber = {
            contains: query.search,
            mode: "insensitive"
        };
    }

    const [orders, total] = await Promise.all([
        prisma.order.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                customer: true,
                assignedAgent: {
                    include: {
                        agentProfile: {
                            include: {
                                location: true
                            }
                        }
                    }
                }
            }
        }),
        prisma.order.count({ where })
    ]);

    return {
        total,
        page,
        totalPages: Math.ceil(total / limit),
        orders
    };
};

export const getOrderByIdService = async (id) => {
    return await prisma.order.findUnique({
        where: { id },
        include: {
            customer: true,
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
    { override = false, overrideReason = "" } = {}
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

    return await prisma.order.update({
        where: { id: orderId },
        data: {
            customerRating: parsedRating,
            customerFeedback: feedback ? String(feedback).trim().slice(0, 500) : null,
            ratedAt: new Date()
        }
    });
};

export const updateOrderStatusService = async (orderId, status, remarks, userId) => {
    const order = await prisma.order.findUnique({
        where: { id: orderId }
    });

    if (!order) {
        throw new Error("Order not found.");
    }

    const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: { status }
    });

    await prisma.trackingHistory.create({
        data: {
            orderId,
            status,
            updatedById: userId,
            remarks
        }
    });

    sendOrderStatusEmail(orderId, status, remarks).catch((err) =>
        console.error("Email dispatch failed:", err)
    );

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

    return updatedOrder;
};
