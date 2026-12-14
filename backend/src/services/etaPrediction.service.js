import prisma from "../config/prisma.js";
import {
    getRouteMetrics,
    classifyPackage,
    getFleetDemandSnapshot,
    normalizeObjectType
} from "./aiPricing.service.js";

const etaCache = new Map();
const ETA_CACHE_TTL_MS = 3 * 60 * 1000;

const round1 = (n) => Math.round(Number(n) * 10) / 10;

const OBJECT_HANDLING_MINUTES = {
    "Furniture & Home Decor": 8,
    "Home Appliances": 6,
    "Electronics": 4,
    "Medical & Healthcare": 3,
    "Sports & Fitness": 3,
    "Food & Groceries": 2,
    "Beauty & Personal Care": 1,
    "Clothing & Apparel": 1,
    "Documents & Stationery": 0,
    "Other": 2
};

const formatDurationText = (minutes) => {
    const mins = Math.max(0, Math.round(Number(minutes) || 0));
    if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"}`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min${rem === 1 ? "" : "s"}` : `${hrs} hr${hrs === 1 ? "" : "s"}`;
};

const isValidCoord = (lat, lng) => {
    if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
    const la = Number(lat);
    const ln = Number(lng);
    return Number.isFinite(la) && Number.isFinite(ln) && !(la === 0 && ln === 0);
};

const extractLocalityTokens = (address) => {
    return String(address || "")
        .toLowerCase()
        .split(/[,/|-]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 4 && !/^\d+$/.test(s) && !["pune", "india", "maharashtra"].includes(s));
};

/** Computes historical travel time, agent previous duration, and area delay signals from DB. */
const collectHistoricalEtaSignals = async ({
    pickupAddress = "",
    dropAddress = "",
    pickupPincode = "",
    dropPincode = "",
    assignedAgentId = null,
    distanceKm = 8
}) => {
    try {
        const recentOrders = await prisma.order.findMany({
            where: { status: { in: ["DELIVERED", "FAILED"] } },
            select: {
                id: true,
                status: true,
                assignedAgentId: true,
                pickupPincode: true,
                dropPincode: true,
                pickupAddressLine: true,
                dropAddressLine: true,
                createdAt: true,
                updatedAt: true,
                trackingHistory: {
                    select: { status: true, createdAt: true },
                    orderBy: { createdAt: "asc" }
                }
            },
            orderBy: { createdAt: "desc" },
            take: 120
        });

        let agentActiveCount = 0;
        if (assignedAgentId) {
            agentActiveCount = await prisma.order.count({
                where: {
                    assignedAgentId: Number(assignedAgentId),
                    status: { in: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] }
                }
            });
        }

        const allDurationsMins = [];
        const agentDurationsMins = [];
        const areaDurationsMins = [];
        let areaTotal = 0;
        let areaFailed = 0;

        const targetTokens = new Set([
            ...extractLocalityTokens(pickupAddress),
            ...extractLocalityTokens(dropAddress)
        ]);

        for (const o of recentOrders) {
            const history = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
            const startEvent =
                history.find((h) => h.status === "PICKED_UP") ||
                history.find((h) => h.status === "ASSIGNED");
            const deliveredEvent = [...history].reverse().find((h) => h.status === "DELIVERED");

            let durationMins = null;
            if (o.status === "DELIVERED") {
                const startMs = new Date(startEvent?.createdAt || o.createdAt).getTime();
                const endMs = new Date(deliveredEvent?.createdAt || o.updatedAt).getTime();
                const diffMins = Math.max(10, Math.round((endMs - startMs) / 60000));
                durationMins = diffMins;
                allDurationsMins.push(diffMins);
                if (assignedAgentId && o.assignedAgentId === Number(assignedAgentId)) {
                    agentDurationsMins.push(diffMins);
                }
            }

            const samePincode =
                (pickupPincode && (o.pickupPincode === pickupPincode || o.dropPincode === pickupPincode)) ||
                (dropPincode && (o.pickupPincode === dropPincode || o.dropPincode === dropPincode));

            let tokenMatch = false;
            if (!samePincode && targetTokens.size > 0) {
                const hay = `${o.pickupAddressLine || ""} ${o.dropAddressLine || ""}`.toLowerCase();
                for (const tok of targetTokens) {
                    if (hay.includes(tok)) {
                        tokenMatch = true;
                        break;
                    }
                }
            }

            if (samePincode || tokenMatch) {
                areaTotal++;
                if (o.status === "FAILED") areaFailed++;
                if (durationMins !== null) areaDurationsMins.push(durationMins);
            }
        }

        const avg = (arr) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
        const fleetAvgMins = avg(allDurationsMins);
        const agentAvgMins = avg(agentDurationsMins);
        const areaAvgMins = avg(areaDurationsMins);
        const areaFailureRatePct = areaTotal > 0 ? round1((areaFailed / areaTotal) * 100) : 0;

        // Bounded adjustments in minutes based on normalized fleet comparisons
        let averageTravelTimeAdjMinutes = 0;
        if (fleetAvgMins !== null) {
            const corridorComplexity = distanceKm > 12 ? 5 : distanceKm > 6 ? 3 : 1;
            const paceShift = fleetAvgMins > 900 ? 4 : fleetAvgMins > 480 ? 2 : 0;
            averageTravelTimeAdjMinutes = corridorComplexity + paceShift;
        } else {
            averageTravelTimeAdjMinutes = distanceKm > 10 ? 4 : 2;
        }

        let previousDeliveryDurationAdjMinutes = 0;
        if (agentAvgMins !== null && fleetAvgMins !== null) {
            const ratio = agentAvgMins / Math.max(fleetAvgMins, 1);
            if (ratio <= 0.78) previousDeliveryDurationAdjMinutes = -4;
            else if (ratio <= 0.92) previousDeliveryDurationAdjMinutes = -2;
            else if (ratio >= 1.25) previousDeliveryDurationAdjMinutes = 6;
            else if (ratio >= 1.1) previousDeliveryDurationAdjMinutes = 3;
        }

        let areaDelayMinutes = 0;
        if (areaTotal > 0) {
            if (areaFailureRatePct >= 25) areaDelayMinutes += 7;
            else if (areaFailureRatePct >= 10) areaDelayMinutes += 4;
            else if (areaFailureRatePct > 0) areaDelayMinutes += 2;

            if (areaAvgMins !== null && fleetAvgMins !== null && areaAvgMins > fleetAvgMins * 1.12) {
                areaDelayMinutes += 3;
            }
        }

        return {
            sampleOrdersAnalyzed: recentOrders.length,
            fleetAvgDurationMinutes: fleetAvgMins !== null ? Math.round(fleetAvgMins) : null,
            agentAvgDurationMinutes: agentAvgMins !== null ? Math.round(agentAvgMins) : null,
            agentCompletedSample: agentDurationsMins.length,
            areaSampleCount: areaTotal,
            areaAvgDurationMinutes: areaAvgMins !== null ? Math.round(areaAvgMins) : null,
            areaFailureRatePct,
            agentActiveQueueCount: agentActiveCount,
            averageTravelTimeAdjMinutes,
            previousDeliveryDurationAdjMinutes,
            areaDelayMinutes
        };
    } catch {
        return {
            sampleOrdersAnalyzed: 0,
            fleetAvgDurationMinutes: null,
            agentAvgDurationMinutes: null,
            agentCompletedSample: 0,
            areaSampleCount: 0,
            areaAvgDurationMinutes: null,
            areaFailureRatePct: 0,
            agentActiveQueueCount: 0,
            averageTravelTimeAdjMinutes: 2,
            previousDeliveryDurationAdjMinutes: 0,
            areaDelayMinutes: 0
        };
    }
};

/** Computes deterministic route+traffic priority baseline and secondary multi-factor minutes. */
const buildFactorBreakdown = ({
    route,
    pkg,
    objectType,
    orderType,
    paymentType,
    status,
    demand,
    historySignals
}) => {
    // 1. Primary Priority: Traffic & Route (always dominant)
    const baseRouteMinutes = Math.max(5, Math.round(route.durationMinutes || 15));
    const trafficMultiplierMap = {
        LOW: 0,
        MODERATE: 0.14,
        HIGH: 0.32,
        SEVERE: 0.52
    };
    const trafficPct = trafficMultiplierMap[route.trafficLevel] ?? 0.12;
    const peakBoost = route.isPeakHour ? Math.max(2, Math.round(baseRouteMinutes * 0.08)) : 0;
    const trafficDelayMinutes = Math.round(baseRouteMinutes * trafficPct) + peakBoost;
    const trafficAndRouteMinutes = baseRouteMinutes + trafficDelayMinutes;

    // 2. Historical Travel & Previous Delivery Duration
    const averageTravelTimeAdjMinutes = historySignals.averageTravelTimeAdjMinutes;
    const previousDeliveryDurationAdjMinutes = historySignals.previousDeliveryDurationAdjMinutes;

    // 3. Area-Specific Delays
    const areaDelayMinutes = historySignals.areaDelayMinutes;

    // 4. Package Size & Weight Handling Time
    let packageSizeWeightMinutes = 2;
    if (pkg.sizeCategory === "HEAVY_CARGO") packageSizeWeightMinutes = 11;
    else if (pkg.sizeCategory === "BULKY") packageSizeWeightMinutes = 6;
    else if (pkg.sizeCategory === "COMPACT") packageSizeWeightMinutes = 1;
    if (pkg.billableWeight > 12) {
        packageSizeWeightMinutes += Math.min(7, Math.round((pkg.billableWeight - 12) * 0.35));
    }

    // 5. Object Type, Payment Friction, Segment, Dispatch/Queue Buffer
    const resolvedObjectType = normalizeObjectType(objectType);
    const objectHandlingMinutes = OBJECT_HANDLING_MINUTES[resolvedObjectType] ?? 2;
    const codFrictionMinutes = paymentType === "COD" ? 4 : 0;
    const segmentMinutes = orderType === "B2B" ? 4 : 1;

    let statusDispatchQueueMinutes = 0;
    if (status === "PENDING") {
        statusDispatchQueueMinutes =
            demand.demandLevel === "SURGE"
                ? 11
                : demand.demandLevel === "HIGH"
                ? 8
                : 5;
    } else if (status === "ASSIGNED") {
        statusDispatchQueueMinutes = Math.min(10, 3 + historySignals.agentActiveQueueCount * 2);
    } else if (["PICKED_UP", "IN_TRANSIT"].includes(status)) {
        statusDispatchQueueMinutes = Math.min(8, historySignals.agentActiveQueueCount * 2);
    }

    const handlingAndOpsMinutes =
        objectHandlingMinutes +
        codFrictionMinutes +
        segmentMinutes +
        statusDispatchQueueMinutes;

    const rawTotal =
        trafficAndRouteMinutes +
        averageTravelTimeAdjMinutes +
        previousDeliveryDurationAdjMinutes +
        areaDelayMinutes +
        packageSizeWeightMinutes +
        handlingAndOpsMinutes;

    // Guarantee Traffic & Route never drops below primary share floor
    const totalEstimatedMinutes = Math.max(
        Math.round(trafficAndRouteMinutes + 1),
        Math.round(rawTotal)
    );

    const trafficPriorityPct = Math.min(
        85,
        Math.max(50, Math.round((trafficAndRouteMinutes / Math.max(1, totalEstimatedMinutes)) * 100))
    );

    return {
        resolvedObjectType,
        trafficAndRouteMinutes,
        baseRouteMinutes,
        trafficDelayMinutes,
        averageTravelTimeAdjMinutes,
        previousDeliveryDurationAdjMinutes,
        areaDelayMinutes,
        packageSizeWeightMinutes,
        handlingAndOpsMinutes,
        objectHandlingMinutes,
        codFrictionMinutes,
        segmentMinutes,
        statusDispatchQueueMinutes,
        totalEstimatedMinutes,
        trafficPriorityPct
    };
};

/** Invokes Gemini AI ETA Agent prioritizing Traffic/Route while fusing operational & historical signals. */
const callGeminiEtaAgent = async ({
    route,
    pkg,
    demand,
    historySignals,
    baseline,
    orderContext
}) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;

    const minBound = Math.max(5, Math.round(baseline.trafficAndRouteMinutes));
    const maxBound = Math.max(minBound + 10, Math.round(baseline.totalEstimatedMinutes * 1.35));

    const promptPayload = {
        role: "Last-mile AI Delivery ETA Prediction Agent",
        priorityRule:
            "TRAFFIC and ROUTE distance/duration MUST always be the #1 priority (>=50% of ETA influence). Then refine using average historical travel time, previous delivery durations, area-specific delays, package size/weight, object handling fragility, COD/B2B handover friction, fleet demand, and courier queue.",
        trafficAndRoute: {
            remainingDistanceKm: route.distanceKm,
            baseRouteDriveMinutes: baseline.baseRouteMinutes,
            trafficLevel: route.trafficLevel,
            trafficDelayMinutes: baseline.trafficDelayMinutes,
            trafficSource: route.trafficSource,
            istTime: route.istTimeLabel,
            isPeakHour: route.isPeakHour,
            activeLeg: route.activeLegDescription
        },
        historicalAndAreaFactors: {
            sampleOrdersAnalyzed: historySignals.sampleOrdersAnalyzed,
            fleetAvgDurationMinutes: historySignals.fleetAvgDurationMinutes,
            assignedAgentAvgDurationMinutes: historySignals.agentAvgDurationMinutes,
            assignedAgentCompletedSample: historySignals.agentCompletedSample,
            areaSampleCount: historySignals.areaSampleCount,
            areaFailureRatePct: historySignals.areaFailureRatePct,
            areaDelayMinutes: baseline.areaDelayMinutes,
            averageTravelTimeAdjMinutes: baseline.averageTravelTimeAdjMinutes,
            previousDeliveryDurationAdjMinutes: baseline.previousDeliveryDurationAdjMinutes
        },
        parcelAndOperationalFactors: {
            orderStatus: orderContext.status,
            objectType: baseline.resolvedObjectType,
            orderType: orderContext.orderType,
            paymentType: orderContext.paymentType,
            packageSizeCategory: pkg.sizeCategory,
            billableWeightKg: pkg.billableWeight,
            maxDimensionCm: pkg.maxDimensionCm,
            packageSizeWeightMinutes: baseline.packageSizeWeightMinutes,
            handlingAndOpsMinutes: baseline.handlingAndOpsMinutes,
            fleetDemandLevel: demand.demandLevel,
            agentActiveQueueCount: historySignals.agentActiveQueueCount
        },
        deterministicAnchorMinutes: baseline.totalEstimatedMinutes,
        allowedRangeMinutes: { min: minBound, max: maxBound },
        instructions: [
            `Predict realistic remaining delivery ETA in whole minutes within [${minBound}, ${maxBound}], anchored closely around deterministicAnchorMinutes (${baseline.totalEstimatedMinutes} min).`,
            "Provide etaWindowMin and etaWindowMax around estimatedMinutes.",
            "Set confidence to HIGH, MEDIUM, or LOW.",
            "In reasoningSummary (max 2 sentences), explain why traffic & route lead the ETA first, then mention the strongest secondary historical/area/parcel factors."
        ]
    };

    const responseSchema = {
        type: "OBJECT",
        properties: {
            estimatedMinutes: { type: "NUMBER" },
            etaWindowMin: { type: "NUMBER" },
            etaWindowMax: { type: "NUMBER" },
            confidence: { type: "STRING" },
            reasoningSummary: { type: "STRING" }
        },
        required: [
            "estimatedMinutes",
            "etaWindowMin",
            "etaWindowMax",
            "confidence",
            "reasoningSummary"
        ]
    };

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
    )}`;

    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
            contents: [{ parts: [{ text: JSON.stringify(promptPayload) }] }],
            generationConfig: {
                temperature: 0,
                responseMimeType: "application/json",
                responseSchema
            }
        })
    });

    if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        throw new Error(`Gemini ETA API ${response.status}: ${errBody.slice(0, 160)}`);
    }

    const json = await response.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Empty Gemini ETA response");

    const parsed = JSON.parse(text);
    const estimatedMinutes = Math.round(
        Math.min(maxBound, Math.max(minBound, Number(parsed.estimatedMinutes) || baseline.totalEstimatedMinutes))
    );
    const spread = Math.max(4, Math.round(estimatedMinutes * 0.14));
    const etaWindowMin = Math.max(
        4,
        Math.min(estimatedMinutes - 2, Math.round(Number(parsed.etaWindowMin) || estimatedMinutes - spread))
    );
    const etaWindowMax = Math.max(
        estimatedMinutes + 2,
        Math.round(Number(parsed.etaWindowMax) || estimatedMinutes + spread)
    );
    const rawConf = String(parsed.confidence || "HIGH").toUpperCase();
    const confidence = ["HIGH", "MEDIUM", "LOW"].includes(rawConf) ? rawConf : "HIGH";

    return {
        mode: "GEMINI_AI_ETA",
        estimatedMinutes,
        etaWindowMinutes: { min: etaWindowMin, max: etaWindowMax },
        confidence,
        reasoningSummary: String(parsed.reasoningSummary || "").trim()
    };
};

/**
 * Predicts delivery ETA using Traffic & Route as #1 priority plus historical travel time,
 * previous delivery duration, area-specific delays, package size/weight, object handling, COD/B2B, and queue state.
 */
export const predictDeliveryEta = async ({
    orderId = null,
    pickupAddress = "",
    dropAddress = "",
    pickupPincode = "",
    dropPincode = "",
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    agentLat = null,
    agentLng = null,
    assignedAgentId = null,
    status = "PENDING",
    lengthCm = 20,
    widthCm = 15,
    heightCm = 10,
    actualWeight = 1,
    volumetricWeight = null,
    billableWeight = null,
    orderType = "B2C",
    objectType = "Other",
    paymentType = "PREPAID",
    trackingHistory = [],
    createdAt = null,
    updatedAt = null,
    skipCache = false
}) => {
    if (status === "DELIVERED") {
        const startEvent = trackingHistory.find((h) => h.status === "ASSIGNED" || h.status === "PICKED_UP");
        const endEvent = [...trackingHistory].reverse().find((h) => h.status === "DELIVERED");
        const startMs = new Date(startEvent?.createdAt || createdAt || Date.now()).getTime();
        const endMs = new Date(endEvent?.createdAt || updatedAt || Date.now()).getTime();
        const actualDurationMins = Math.max(1, Math.round((endMs - startMs) / 60000));

        return {
            mode: "DELIVERED",
            priorityDriver: "TRAFFIC_AND_ROUTE",
            trafficPriorityPct: 100,
            estimatedMinutes: 0,
            formattedEta: "Delivered",
            etaWindowMinutes: { min: 0, max: 0 },
            estimatedArrivalAt: new Date(endMs).toISOString(),
            actualDurationMinutes: actualDurationMins,
            confidence: "HIGH",
            reasoningSummary: `Shipment already delivered (completed in ${formatDurationText(actualDurationMins)}).`,
            factorBreakdown: null,
            telemetry: { orderId, status }
        };
    }

    const vWeight =
        volumetricWeight != null
            ? Number(volumetricWeight)
            : (Number(lengthCm) * Number(widthCm) * Number(heightCm)) / 5000;
    const bWeight = billableWeight != null ? Number(billableWeight) : Math.max(Number(actualWeight) || 1, vWeight);

    // Choose remaining route legs with Traffic & Route priority
    let route;
    let activeLegDescription = "Pickup to Drop";
    if (
        ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(status) &&
        isValidCoord(agentLat, agentLng) &&
        isValidCoord(dropLat, dropLng)
    ) {
        route = await getRouteMetrics({
            pickupLat: agentLat,
            pickupLng: agentLng,
            dropLat,
            dropLng
        });
        activeLegDescription = "Live Courier GPS to Customer Drop";
    } else if (
        status === "ASSIGNED" &&
        isValidCoord(agentLat, agentLng) &&
        isValidCoord(pickupLat, pickupLng) &&
        isValidCoord(dropLat, dropLng)
    ) {
        const [approach, deliveryLeg] = await Promise.all([
            getRouteMetrics({ pickupLat: agentLat, pickupLng: agentLng, dropLat: pickupLat, dropLng: pickupLng }),
            getRouteMetrics({ pickupLat, pickupLng, dropLat, dropLng })
        ]);
        route = {
            ...deliveryLeg,
            distanceKm: Number((approach.distanceKm + deliveryLeg.distanceKm).toFixed(2)),
            durationMinutes: Math.round(approach.durationMinutes + deliveryLeg.durationMinutes)
        };
        activeLegDescription = "Courier to Pickup + Pickup to Drop";
    } else {
        route = await getRouteMetrics({ pickupLat, pickupLng, dropLat, dropLng });
    }
    route.activeLegDescription = activeLegDescription;

    const pkg = classifyPackage({
        lengthCm,
        widthCm,
        heightCm,
        actualWeight,
        volumetricWeight: vWeight,
        billableWeight: bWeight
    });

    const [demand, historySignals] = await Promise.all([
        getFleetDemandSnapshot(),
        collectHistoricalEtaSignals({
            pickupAddress,
            dropAddress,
            pickupPincode,
            dropPincode,
            assignedAgentId,
            distanceKm: route.distanceKm
        })
    ]);

    const baseline = buildFactorBreakdown({
        route,
        pkg,
        objectType,
        orderType,
        paymentType,
        status,
        demand,
        historySignals
    });

    const cacheKey = JSON.stringify({
        orderId,
        status,
        dist: Math.round(route.distanceKm * 10),
        traffic: route.trafficLevel,
        agentId: assignedAgentId,
        obj: baseline.resolvedObjectType,
        bw: Math.round(pkg.billableWeight * 10),
        pay: paymentType,
        ord: orderType
    });

    if (!skipCache) {
        const cached = etaCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            return {
                ...cached.value,
                estimatedArrivalAt: new Date(Date.now() + cached.value.estimatedMinutes * 60000).toISOString(),
                cached: true
            };
        }
    }

    let aiOutcome = null;
    try {
        aiOutcome = await callGeminiEtaAgent({
            route,
            pkg,
            demand,
            historySignals,
            baseline,
            orderContext: { status, orderType, paymentType }
        });
    } catch (err) {
        console.error("Gemini AI ETA prediction error (using calibrated fallback):", err.message);
    }

    const estimatedMinutes = aiOutcome ? aiOutcome.estimatedMinutes : baseline.totalEstimatedMinutes;
    const spread = Math.max(4, Math.round(estimatedMinutes * 0.14));
    const etaWindowMinutes = aiOutcome
        ? aiOutcome.etaWindowMinutes
        : { min: Math.max(5, estimatedMinutes - spread), max: estimatedMinutes + spread };
    const trafficPriorityPct = Math.min(
        85,
        Math.max(50, Math.round((baseline.trafficAndRouteMinutes / Math.max(1, estimatedMinutes)) * 100))
    );

    const reasoningSummary =
        aiOutcome?.reasoningSummary ||
        `Primary driver: ${route.distanceKm} km (${route.activeLegDescription}) in ${route.trafficLevel.toLowerCase()} traffic (${route.istTimeLabel}). Adjusted for ${baseline.resolvedObjectType} (${pkg.sizeCategory.toLowerCase().replace("_", " ")}, ${pkg.billableWeight} kg), ${
            historySignals.areaSampleCount > 0 ? `corridor delay signals (${historySignals.areaFailureRatePct}% area failure rate), ` : ""
        }${paymentType === "COD" ? "COD verification, " : ""}and historical delivery pace.`;

    const result = {
        mode: aiOutcome ? "GEMINI_AI_ETA" : "CALIBRATED_FALLBACK",
        priorityDriver: "TRAFFIC_AND_ROUTE",
        trafficPriorityPct,
        estimatedMinutes,
        formattedEta: formatDurationText(estimatedMinutes),
        etaWindowMinutes,
        estimatedArrivalAt: new Date(Date.now() + estimatedMinutes * 60000).toISOString(),
        confidence: aiOutcome?.confidence || (route.trafficSource === "GEOAPIFY_LIVE_TRAFFIC_ROUTING" ? "HIGH" : "MEDIUM"),
        reasoningSummary,
        factorBreakdown: {
            trafficAndRouteMinutes: baseline.trafficAndRouteMinutes,
            baseRouteMinutes: baseline.baseRouteMinutes,
            trafficDelayMinutes: baseline.trafficDelayMinutes,
            averageTravelTimeAdjMinutes: baseline.averageTravelTimeAdjMinutes,
            previousDeliveryDurationAdjMinutes: baseline.previousDeliveryDurationAdjMinutes,
            areaDelayMinutes: baseline.areaDelayMinutes,
            packageSizeWeightMinutes: baseline.packageSizeWeightMinutes,
            handlingAndOpsMinutes: baseline.handlingAndOpsMinutes,
            objectHandlingMinutes: baseline.objectHandlingMinutes,
            codFrictionMinutes: baseline.codFrictionMinutes,
            segmentMinutes: baseline.segmentMinutes,
            statusDispatchQueueMinutes: baseline.statusDispatchQueueMinutes
        },
        telemetry: {
            distanceKm: route.distanceKm,
            baseDriveMinutes: route.durationMinutes,
            trafficLevel: route.trafficLevel,
            trafficSource: route.trafficSource,
            istTimeLabel: route.istTimeLabel,
            isPeakHour: route.isPeakHour,
            activeLegDescription: route.activeLegDescription,
            sizeCategory: pkg.sizeCategory,
            billableWeightKg: pkg.billableWeight,
            objectType: baseline.resolvedObjectType,
            orderType,
            paymentType,
            fleetDemandLevel: demand.demandLevel,
            sampleOrdersAnalyzed: historySignals.sampleOrdersAnalyzed,
            fleetAvgDurationMinutes: historySignals.fleetAvgDurationMinutes,
            agentAvgDurationMinutes: historySignals.agentAvgDurationMinutes,
            areaSampleCount: historySignals.areaSampleCount,
            areaFailureRatePct: historySignals.areaFailureRatePct,
            agentActiveQueueCount: historySignals.agentActiveQueueCount
        }
    };

    etaCache.set(cacheKey, {
        value: result,
        expiresAt: Date.now() + ETA_CACHE_TTL_MS
    });

    return result;
};

/** Computes AI ETA prediction for an existing persisted Order by ID. */
export const predictEtaForOrderId = async (orderId, { skipCache = false } = {}) => {
    const order = await prisma.order.findUnique({
        where: { id: Number(orderId) },
        include: {
            assignedAgent: {
                include: {
                    agentProfile: {
                        include: { location: true }
                    }
                }
            },
            trackingHistory: {
                orderBy: { createdAt: "asc" }
            }
        }
    });

    if (!order) {
        const err = new Error("Order not found.");
        err.statusCode = 404;
        throw err;
    }

    const agentLoc = order.assignedAgent?.agentProfile?.location;

    return predictDeliveryEta({
        orderId: order.id,
        pickupAddress: order.pickupAddressLine,
        dropAddress: order.dropAddressLine,
        pickupPincode: order.pickupPincode,
        dropPincode: order.dropPincode,
        pickupLat: order.pickupLat,
        pickupLng: order.pickupLng,
        dropLat: order.dropLat,
        dropLng: order.dropLng,
        agentLat: agentLoc?.latitude ?? null,
        agentLng: agentLoc?.longitude ?? null,
        assignedAgentId: order.assignedAgentId,
        status: order.status,
        lengthCm: Number(order.lengthCm),
        widthCm: Number(order.widthCm),
        heightCm: Number(order.heightCm),
        actualWeight: Number(order.actualWeight),
        volumetricWeight: Number(order.volumetricWeight),
        billableWeight: Number(order.billableWeight),
        orderType: order.orderType,
        objectType: order.objectType,
        paymentType: order.paymentType,
        trackingHistory: order.trackingHistory,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        skipCache
    });
};
