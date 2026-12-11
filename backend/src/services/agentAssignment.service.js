import prisma from "../config/prisma.js";
import { haversineKm } from "./aiPricing.service.js";

export const ASSIGNMENT_WEIGHTS = {
    pickupProximity: 0.30,
    deliverySuccessRate: 0.25,
    currentWorkload: 0.20,
    customerRating: 0.15,
    onTimeDeliveryRate: 0.10
};

const ON_TIME_SLA_MS = 24 * 60 * 60 * 1000;
const MAX_WORKLOAD_CAPACITY = 5;

const round2 = (n) => Math.round(Number(n) * 100) / 100;

const isValidCoord = (lat, lng) => {
    if (lat === null || lat === undefined || lng === null || lng === undefined) {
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

/** Scores distance from agent's latest GPS coordinates to order pickup (neutral 50 if either is missing). */
const scorePickupProximity = (order, agentProfile) => {
    const loc = agentProfile?.location;
    if (
        !isValidCoord(order.pickupLat, order.pickupLng) ||
        !isValidCoord(loc?.latitude, loc?.longitude)
    ) {
        return {
            score: 50,
            distanceKm: null,
            hasData: false,
            reason: !isValidCoord(order.pickupLat, order.pickupLng)
                ? "Pickup coordinates unavailable (fair neutral 50/100 proximity)"
                : "Agent live GPS unavailable (fair neutral 50/100 proximity)"
        };
    }

    const distanceKm = round2(
        haversineKm(
            Number(order.pickupLat),
            Number(order.pickupLng),
            Number(loc.latitude),
            Number(loc.longitude)
        )
    );
    const score = round2(Math.max(0, Math.min(100, 100 * Math.exp(-distanceKm / 12))));
    return {
        score,
        distanceKm,
        hasData: true,
        reason: `${distanceKm} km from pickup point`
    };
};

/** Scores historical delivery success using Bayesian smoothing around an 80% baseline. */
const scoreDeliverySuccess = (assignedOrders) => {
    let deliveredCount = 0;
    let failedCount = 0;
    for (const o of assignedOrders) {
        if (o.status === "DELIVERED") deliveredCount++;
        else if (o.status === "FAILED") failedCount++;
    }

    const completedTotal = deliveredCount + failedCount;
    const rawRatePct = completedTotal > 0 ? round2((deliveredCount / completedTotal) * 100) : null;
    const priorWeight = 3;
    const priorRate = 0.80;
    const smoothedScore = round2(
        ((deliveredCount + priorWeight * priorRate) / (completedTotal + priorWeight)) * 100
    );

    return {
        score: smoothedScore,
        deliveredCount,
        failedCount,
        completedTotal,
        rawRatePct,
        hasData: completedTotal > 0,
        reason:
            completedTotal > 0
                ? `${rawRatePct}% delivery success (${deliveredCount}/${completedTotal} completed)`
                : "No completed deliveries yet (fair 80% baseline)"
    };
};

/** Scores current active workload (fewer active orders yields higher score). */
const scoreCurrentWorkload = (assignedOrders) => {
    const activeOrdersCount = assignedOrders.filter(
        (o) => !["DELIVERED", "FAILED"].includes(o.status)
    ).length;

    const score = round2(Math.max(0, 100 - (activeOrdersCount / MAX_WORKLOAD_CAPACITY) * 100));
    return {
        score,
        activeOrdersCount,
        hasData: true,
        reason:
            activeOrdersCount === 0
                ? "0 active jobs (fully free)"
                : `${activeOrdersCount} active job${activeOrdersCount === 1 ? "" : "s"} in queue`
    };
};

/** Scores customer feedback ratings (1-5 stars) with Bayesian smoothing around 3.5/5. */
const scoreCustomerRating = (assignedOrders) => {
    const ratings = assignedOrders
        .map((o) => Number(o.customerRating))
        .filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);

    const ratedCount = ratings.length;
    const sumRatings = ratings.reduce((acc, r) => acc + r, 0);
    const avgRating = ratedCount > 0 ? round2(sumRatings / ratedCount) : null;

    const priorWeight = 2;
    const priorRating = 3.5;
    const smoothedRating = (sumRatings + priorWeight * priorRating) / (ratedCount + priorWeight);
    const score = round2((smoothedRating / 5) * 100);

    return {
        score,
        avgRating,
        ratedCount,
        hasData: ratedCount > 0,
        reason:
            ratedCount > 0
                ? `${avgRating.toFixed(1)}/5 customer rating (${ratedCount} review${ratedCount === 1 ? "" : "s"})`
                : "No customer ratings yet (fair 3.5/5 baseline)"
    };
};

/** Scores on-time delivery rate against 24h SLA using TrackingHistory timestamps. */
const scoreOnTimeDelivery = (assignedOrders) => {
    const deliveredOrders = assignedOrders.filter((o) => o.status === "DELIVERED");
    if (deliveredOrders.length === 0) {
        return {
            score: 80,
            onTimeCount: 0,
            deliveredCount: 0,
            rawOnTimePct: null,
            hasData: false,
            reason: "No delivered history yet (fair 80% on-time baseline)"
        };
    }

    let onTimeCount = 0;
    for (const o of deliveredOrders) {
        const history = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
        const deliveredEvent = [...history].reverse().find((h) => h.status === "DELIVERED");
        const startEvent = history.find((h) => h.status === "ASSIGNED" || h.status === "PICKED_UP");

        const deliveredAt = new Date(deliveredEvent?.createdAt || o.updatedAt).getTime();
        const startAt = new Date(startEvent?.createdAt || o.createdAt).getTime();
        const elapsedMs = Math.max(0, deliveredAt - startAt);
        if (elapsedMs <= ON_TIME_SLA_MS) {
            onTimeCount++;
        }
    }

    const deliveredCount = deliveredOrders.length;
    const rawOnTimePct = round2((onTimeCount / deliveredCount) * 100);
    const priorWeight = 2;
    const priorRate = 0.80;
    const score = round2(((onTimeCount + priorWeight * priorRate) / (deliveredCount + priorWeight)) * 100);

    return {
        score,
        onTimeCount,
        deliveredCount,
        rawOnTimePct,
        hasData: true,
        reason: `${rawOnTimePct}% on-time (${onTimeCount}/${deliveredCount} within 24h SLA)`
    };
};

/** Evaluates a single agent for an order using the 5 deterministic weighted criteria. */
export const evaluateAgentForOrder = (order, agent) => {
    const assignedOrders = Array.isArray(agent.assignedOrders) ? agent.assignedOrders : [];

    const proximity = scorePickupProximity(order, agent.agentProfile);
    const success = scoreDeliverySuccess(assignedOrders);
    const workload = scoreCurrentWorkload(assignedOrders);
    const rating = scoreCustomerRating(assignedOrders);
    const onTime = scoreOnTimeDelivery(assignedOrders);

    const weighted = {
        pickupProximity: round2(proximity.score * ASSIGNMENT_WEIGHTS.pickupProximity),
        deliverySuccessRate: round2(success.score * ASSIGNMENT_WEIGHTS.deliverySuccessRate),
        currentWorkload: round2(workload.score * ASSIGNMENT_WEIGHTS.currentWorkload),
        customerRating: round2(rating.score * ASSIGNMENT_WEIGHTS.customerRating),
        onTimeDeliveryRate: round2(onTime.score * ASSIGNMENT_WEIGHTS.onTimeDeliveryRate)
    };

    const totalScore = round2(
        weighted.pickupProximity +
            weighted.deliverySuccessRate +
            weighted.currentWorkload +
            weighted.customerRating +
            weighted.onTimeDeliveryRate
    );

    const breakdown = {
        pickupProximity: {
            weightPct: 30,
            rawScore: proximity.score,
            weightedPoints: weighted.pickupProximity,
            distanceKm: proximity.distanceKm,
            hasData: proximity.hasData,
            detail: proximity.reason
        },
        deliverySuccessRate: {
            weightPct: 25,
            rawScore: success.score,
            weightedPoints: weighted.deliverySuccessRate,
            deliveredCount: success.deliveredCount,
            failedCount: success.failedCount,
            rawRatePct: success.rawRatePct,
            hasData: success.hasData,
            detail: success.reason
        },
        currentWorkload: {
            weightPct: 20,
            rawScore: workload.score,
            weightedPoints: weighted.currentWorkload,
            activeOrdersCount: workload.activeOrdersCount,
            hasData: workload.hasData,
            detail: workload.reason
        },
        customerRating: {
            weightPct: 15,
            rawScore: rating.score,
            weightedPoints: weighted.customerRating,
            avgRating: rating.avgRating,
            ratedCount: rating.ratedCount,
            hasData: rating.hasData,
            detail: rating.reason
        },
        onTimeDeliveryRate: {
            weightPct: 10,
            rawScore: onTime.score,
            weightedPoints: weighted.onTimeDeliveryRate,
            onTimeCount: onTime.onTimeCount,
            deliveredCount: onTime.deliveredCount,
            rawOnTimePct: onTime.rawOnTimePct,
            hasData: onTime.hasData,
            detail: onTime.reason
        }
    };

    const selectionReasons = [
        proximity.reason,
        success.reason,
        workload.reason,
        rating.reason,
        onTime.reason
    ];

    return {
        agentId: agent.id,
        firstName: agent.firstName,
        lastName: agent.lastName,
        email: agent.email,
        phone: agent.phone,
        vehicleType: agent.agentProfile?.vehicleType || null,
        vehicleNumber: agent.agentProfile?.vehicleNumber || null,
        availability: !!agent.agentProfile?.availability,
        isCurrentlyAssigned: order.assignedAgentId === agent.id,
        totalScore,
        breakdown,
        selectionReasons,
        metrics: {
            distanceKm: proximity.distanceKm,
            activeOrdersCount: workload.activeOrdersCount,
            deliveredCount: success.deliveredCount,
            failedCount: success.failedCount,
            avgRating: rating.avgRating,
            ratedCount: rating.ratedCount,
            rawSuccessRatePct: success.rawRatePct,
            rawOnTimePct: onTime.rawOnTimePct
        }
    };
};

/** Ranks all eligible delivery agents deterministically for a given order. */
export const rankAgentsForOrder = async (orderOrId, txClient = prisma) => {
    const order =
        typeof orderOrId === "object" && orderOrId !== null
            ? orderOrId
            : await txClient.order.findUnique({
                  where: { id: Number(orderOrId) }
              });

    if (!order) {
        throw new Error("Order not found.");
    }

    const agents = await txClient.user.findMany({
        where: { role: "AGENT" },
        include: {
            agentProfile: {
                include: { location: true }
            },
            assignedOrders: {
                select: {
                    id: true,
                    status: true,
                    customerRating: true,
                    createdAt: true,
                    updatedAt: true,
                    trackingHistory: {
                        select: {
                            status: true,
                            createdAt: true
                        },
                        orderBy: { createdAt: "asc" }
                    }
                }
            }
        },
        orderBy: { id: "asc" }
    });

    const eligible = [];
    const ineligibleAgents = [];

    for (const agent of agents) {
        if (!agent.isActive) {
            ineligibleAgents.push({
                agentId: agent.id,
                firstName: agent.firstName,
                lastName: agent.lastName,
                reason: "Account deactivated"
            });
            continue;
        }
        if (!agent.agentProfile || !agent.agentProfile.availability) {
            ineligibleAgents.push({
                agentId: agent.id,
                firstName: agent.firstName,
                lastName: agent.lastName,
                reason: "Agent offline / unavailable"
            });
            continue;
        }
        eligible.push(evaluateAgentForOrder(order, agent));
    }

    // Deterministic sort: highest score, then lowest active load, closest distance, lowest agentId
    eligible.sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (a.metrics.activeOrdersCount !== b.metrics.activeOrdersCount) {
            return a.metrics.activeOrdersCount - b.metrics.activeOrdersCount;
        }
        const distA = a.metrics.distanceKm ?? Number.POSITIVE_INFINITY;
        const distB = b.metrics.distanceKm ?? Number.POSITIVE_INFINITY;
        if (distA !== distB) return distA - distB;
        return a.agentId - b.agentId;
    });

    const ranked = eligible.map((entry, idx) => ({
        rank: idx + 1,
        ...entry
    }));

    // For active reassignments, recommend the best eligible agent who isn't already assigned
    const activeConflict =
        order.assignedAgentId && !["PENDING", "FAILED"].includes(order.status);
    const recommendedAgent = activeConflict
        ? ranked.find((r) => r.agentId !== order.assignedAgentId) || null
        : ranked[0] || null;

    return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        currentAssignedAgentId: order.assignedAgentId,
        weights: {
            pickupProximity: 30,
            deliverySuccessRate: 25,
            currentWorkload: 20,
            customerRating: 15,
            onTimeDeliveryRate: 10
        },
        recommendedAgent,
        recommendations: ranked,
        ineligibleAgents
    };
};

export const getOrderRecommendationsWithHistory = async (orderId) => {
    const [ranking, assignmentHistory] = await Promise.all([
        rankAgentsForOrder(orderId),
        prisma.assignmentHistory.findMany({
            where: { orderId: Number(orderId) },
            orderBy: { createdAt: "desc" },
            include: {
                agent: {
                    select: { id: true, firstName: true, lastName: true, email: true, phone: true }
                },
                assignedBy: {
                    select: { id: true, firstName: true, lastName: true, role: true }
                }
            }
        })
    ]);

    return {
        ...ranking,
        assignmentHistory
    };
};
