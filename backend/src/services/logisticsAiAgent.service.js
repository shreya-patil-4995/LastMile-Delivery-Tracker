import prisma from "../config/prisma.js";
import { TtlCache } from "../utils/cache.js";

const insightsCache = new TtlCache(45000, 20);
const llmSummaryCache = new TtlCache(120000, 50);

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const extractAreaLabel = (address, pincode) => {
  const parts = String(address || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && !/^\d{5,6}$/.test(s) && !["india", "maharashtra"].includes(s.toLowerCase()));
  const shortLocality = parts.slice(0, 2).join(", ");
  if (pincode && pincode !== "Unspecified") {
    return shortLocality ? `${shortLocality} (${pincode})` : `Zone ${pincode}`;
  }
  return shortLocality || "Unspecified Zone";
};

const TIME_SLOTS = [
  { key: "06-09", label: "06:00 – 09:00", startHour: 6, endHour: 9, trafficPenalty: 18 },
  { key: "09-12", label: "09:00 – 12:00", startHour: 9, endHour: 12, trafficPenalty: 68 },
  { key: "12-15", label: "12:00 – 15:00", startHour: 12, endHour: 15, trafficPenalty: 35 },
  { key: "15-18", label: "15:00 – 18:00", startHour: 15, endHour: 18, trafficPenalty: 54 },
  { key: "18-21", label: "18:00 – 21:00", startHour: 18, endHour: 21, trafficPenalty: 82 },
  { key: "21-00", label: "21:00 – 00:00", startHour: 21, endHour: 24, trafficPenalty: 14 },
  { key: "00-06", label: "00:00 – 06:00", startHour: 0, endHour: 6, trafficPenalty: 8 },
];

const getSlotForHour = (hour) => {
  const h = Number(hour);
  return TIME_SLOTS.find((s) => h >= s.startHour && h < s.endHour) || TIME_SLOTS[0];
};

/** Computes sample-grounded confidence score (35..95) from count and signal strength. */
const computeConfidence = (sampleSize, signalStrength = 0.7) => {
  const n = Math.max(0, Number(sampleSize) || 0);
  const sizeFactor = 1 - Math.exp(-n / 10);
  const raw = 38 + 44 * sizeFactor + 14 * clamp(signalStrength, 0, 1);
  return Math.round(clamp(raw, 35, 95));
};

/**
 * Runs real PostgreSQL aggregate queries across shipments, tracking milestones,
 * routes, hourly traffic slots, and agent workloads.
 */
async function collectSqlAnalytics() {
  const [
    overviewRows,
    zoneRows,
    pickupZoneRows,
    corridorRows,
    hourlyRows,
    dailyRows,
    dailyZoneRows,
    agentRows,
    overrideRows,
    savedDecisions,
  ] = await Promise.all([
    prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS "pendingOrders",
        COUNT(*) FILTER (WHERE status = 'ASSIGNED')::int AS "assignedOrders",
        COUNT(*) FILTER (WHERE status = 'PICKED_UP')::int AS "pickedUpOrders",
        COUNT(*) FILTER (WHERE status = 'IN_TRANSIT')::int AS "inTransitOrders",
        COUNT(*) FILTER (WHERE status = 'OUT_FOR_DELIVERY')::int AS "outForDeliveryOrders",
        COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS "deliveredOrders",
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS "failedOrders",
        COALESCE(SUM("totalAmount"), 0)::float AS "totalRevenue",
        AVG(EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0)
          FILTER (WHERE status = 'DELIVERED') AS "avgDeliveryHours",
        PERCENTILE_CONT(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0
        ) FILTER (WHERE status = 'DELIVERED') AS "medianDeliveryHours",
        AVG("customerRating") FILTER (WHERE "customerRating" IS NOT NULL) AS "avgRating",
        COUNT(*) FILTER (WHERE "customerRating" IS NOT NULL)::int AS "ratedCount"
      FROM "Order"
    `,
    prisma.$queryRaw`
      SELECT
        COALESCE(NULLIF(TRIM("dropPincode"), ''), 'Unspecified') AS zone,
        MAX("dropAddressLine") AS "sampleAddress",
        AVG("dropLat")::float AS "avgLat",
        AVG("dropLng")::float AS "avgLng",
        COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS "pendingOrders",
        COUNT(*) FILTER (WHERE status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'))::int AS "activeOrders",
        COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS "deliveredOrders",
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS "failedOrders",
        COUNT(*) FILTER (
          WHERE status = 'FAILED'
             OR (status = 'DELIVERED' AND EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0 > 24.0)
        )::int AS "delayedOrders",
        AVG(EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0)
          FILTER (WHERE status = 'DELIVERED') AS "avgDeliveryHours",
        COALESCE(AVG("totalAmount"), 0)::float AS "avgOrderValue"
      FROM "Order"
      GROUP BY COALESCE(NULLIF(TRIM("dropPincode"), ''), 'Unspecified')
      ORDER BY COUNT(*) DESC
      LIMIT 25
    `,
    prisma.$queryRaw`
      SELECT
        COALESCE(NULLIF(TRIM("pickupPincode"), ''), 'Unspecified') AS zone,
        MAX("pickupAddressLine") AS "sampleAddress",
        AVG("pickupLat")::float AS "avgLat",
        AVG("pickupLng")::float AS "avgLng",
        COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS "pendingOrders",
        COUNT(*) FILTER (WHERE status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'))::int AS "activeOrders"
      FROM "Order"
      GROUP BY COALESCE(NULLIF(TRIM("pickupPincode"), ''), 'Unspecified')
      ORDER BY COUNT(*) DESC
      LIMIT 20
    `,
    prisma.$queryRaw`
      SELECT
        COALESCE(NULLIF(TRIM("pickupPincode"), ''), 'Unspecified') AS "pickupZone",
        COALESCE(NULLIF(TRIM("dropPincode"), ''), 'Unspecified') AS "dropZone",
        MAX("pickupAddressLine") AS "pickupAddress",
        MAX("dropAddressLine") AS "dropAddress",
        AVG("pickupLat")::float AS "pickupLat",
        AVG("pickupLng")::float AS "pickupLng",
        AVG("dropLat")::float AS "dropLat",
        AVG("dropLng")::float AS "dropLng",
        COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS "deliveredOrders",
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS "failedOrders",
        AVG(EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0)
          FILTER (WHERE status = 'DELIVERED') AS "avgDeliveryHours"
      FROM "Order"
      GROUP BY
        COALESCE(NULLIF(TRIM("pickupPincode"), ''), 'Unspecified'),
        COALESCE(NULLIF(TRIM("dropPincode"), ''), 'Unspecified')
      ORDER BY COUNT(*) DESC
      LIMIT 30
    `,
    prisma.$queryRaw`
      SELECT
        EXTRACT(HOUR FROM ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::int AS hour,
        COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS "deliveredOrders",
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS "failedOrders",
        AVG(EXTRACT(EPOCH FROM (COALESCE("deliveryConfirmedAt", "updatedAt") - "createdAt")) / 3600.0)
          FILTER (WHERE status = 'DELIVERED') AS "avgDeliveryHours"
      FROM "Order"
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.$queryRaw`
      SELECT
        TO_CHAR(DATE(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS day,
        COUNT(*)::int AS orders,
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failures
      FROM "Order"
      WHERE "createdAt" >= NOW() - INTERVAL '30 days'
      GROUP BY DATE(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')
      ORDER BY day ASC
    `,
    prisma.$queryRaw`
      SELECT
        TO_CHAR(DATE(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS day,
        COALESCE(NULLIF(TRIM("dropPincode"), ''), 'Unspecified') AS zone,
        COUNT(*)::int AS orders
      FROM "Order"
      WHERE "createdAt" >= NOW() - INTERVAL '30 days'
      GROUP BY 1, 2
      ORDER BY day ASC
    `,
    prisma.$queryRaw`
      SELECT
        u.id AS "agentId",
        TRIM(CONCAT(u."firstName", ' ', u."lastName")) AS name,
        u.email,
        u.phone,
        u."isActive",
        ap."vehicleType",
        ap."vehicleNumber",
        ap.availability,
        al.latitude::float AS latitude,
        al.longitude::float AS longitude,
        al."lastSeen",
        COUNT(o.id)::int AS "totalAssigned",
        COUNT(o.id) FILTER (WHERE o.status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'))::int AS "activeJobs",
        COUNT(o.id) FILTER (WHERE o.status = 'DELIVERED')::int AS "completedJobs",
        COUNT(o.id) FILTER (WHERE o.status = 'FAILED')::int AS "failedJobs",
        COUNT(o.id) FILTER (
          WHERE o.status = 'DELIVERED'
            AND EXTRACT(EPOCH FROM (COALESCE(o."deliveryConfirmedAt", o."updatedAt") - o."createdAt")) / 3600.0 <= 24.0
        )::int AS "onTimeJobs",
        AVG(EXTRACT(EPOCH FROM (COALESCE(o."deliveryConfirmedAt", o."updatedAt") - o."createdAt")) / 3600.0)
          FILTER (WHERE o.status = 'DELIVERED') AS "avgDeliveryHours",
        AVG(o."customerRating") FILTER (WHERE o."customerRating" IS NOT NULL) AS "avgRating",
        COUNT(o.id) FILTER (WHERE o."customerRating" IS NOT NULL)::int AS "ratingCount"
      FROM "User" u
      JOIN "AgentProfile" ap ON ap."userId" = u.id
      LEFT JOIN "AgentLocation" al ON al."agentId" = ap.id
      LEFT JOIN "Order" o ON o."assignedAgentId" = u.id
      WHERE u.role = 'AGENT'
      GROUP BY u.id, u."firstName", u."lastName", u.email, u.phone, u."isActive",
               ap."vehicleType", ap."vehicleNumber", ap.availability,
               al.latitude, al.longitude, al."lastSeen"
      ORDER BY "activeJobs" DESC, "completedJobs" DESC
    `,
    prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS "totalAssignments",
        COUNT(*) FILTER (WHERE "assignmentMode" = 'OVERRIDE')::int AS "overrideCount"
      FROM "AssignmentHistory"
    `,
    prisma.logisticsRecommendationDecision.findMany({
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  return {
    overview: overviewRows[0] || {},
    zoneRows,
    pickupZoneRows,
    corridorRows,
    hourlyRows,
    dailyRows,
    dailyZoneRows,
    agentRows,
    assignmentMeta: overrideRows[0] || { totalAssignments: 0, overrideCount: 0 },
    savedDecisions,
  };
}

/**
 * Statistical demand forecast using Ordinary Least Squares linear regression,
 * exponential smoothing (alpha=0.35), and day-of-week seasonality over real SQL daily buckets.
 */
function buildDemandForecast(dailyRows, zoneRows, dailyZoneRows) {
  const existingMap = new Map((dailyRows || []).map((r) => [r.day, Number(r.orders) || 0]));

  // Build continuous daily series over the observed span (at least 7 days, max 21 days ending today)
  const today = new Date();
  const daysBack = 14;
  const series = [];
  for (let i = daysBack - 1; i >= 0; i -= 1) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    series.push({
      day: iso,
      dow: dt.getDay(),
      orders: existingMap.get(iso) ?? 0,
    });
  }

  const nonZeroDays = series.filter((s) => s.orders > 0);
  const totalSample = series.reduce((acc, s) => acc + s.orders, 0);
  const n = series.length;
  const meanY = totalSample / Math.max(1, n);

  // OLS Linear Regression: y = a + b*x
  const meanX = (n - 1) / 2;
  let num = 0;
  let den = 0;
  series.forEach((p, idx) => {
    num += (idx - meanX) * (p.orders - meanY);
    den += (idx - meanX) ** 2;
  });
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  // Residual RMSE & R^2
  let ssRes = 0;
  let ssTot = 0;
  series.forEach((p, idx) => {
    const pred = intercept + slope * idx;
    ssRes += (p.orders - pred) ** 2;
    ssTot += (p.orders - meanY) ** 2;
  });
  const rmse = Math.sqrt(ssRes / Math.max(1, n - 2));
  const rSquared = ssTot > 0 ? clamp(1 - ssRes / ssTot, 0, 1) : 0;

  // Exponential smoothing level
  const alpha = 0.35;
  let ema = series[0]?.orders || meanY;
  for (let i = 1; i < n; i += 1) {
    ema = alpha * series[i].orders + (1 - alpha) * ema;
  }

  // Day-of-week seasonality multipliers (damped towards 1.0 unless strong sample)
  const dowTotals = Array.from({ length: 7 }, () => ({ sum: 0, count: 0 }));
  series.forEach((p) => {
    dowTotals[p.dow].sum += p.orders;
    dowTotals[p.dow].count += 1;
  });
  const dowMultiplier = dowTotals.map((d) => {
    if (!d.count || meanY <= 0.1 || totalSample < 10) return 1.0;
    const rawRatio = d.sum / d.count / meanY;
    return clamp(0.65 + 0.35 * rawRatio, 0.75, 1.35);
  });

  // Top zone shares from recent SQL distribution + recent 7-day zone velocity
  const recent7Cut = new Date(today);
  recent7Cut.setDate(today.getDate() - 7);
  const recent7Iso = recent7Cut.toISOString().slice(0, 10);
  const recentZoneMap = new Map();
  let recentZoneSum = 0;
  for (const row of dailyZoneRows || []) {
    if (row.day >= recent7Iso) {
      recentZoneMap.set(row.zone, (recentZoneMap.get(row.zone) || 0) + Number(row.orders || 0));
      recentZoneSum += Number(row.orders || 0);
    }
  }

  const topZones = (zoneRows || [])
    .filter((z) => z.zone !== "Unspecified")
    .slice(0, 5)
    .map((z) => {
      const totalAll = Math.max(1, (zoneRows || []).reduce((acc, r) => acc + Number(r.totalOrders || 0), 0));
      const baseShare = Number(z.totalOrders || 0) / totalAll;
      const recentShare = recentZoneSum > 0 ? (recentZoneMap.get(z.zone) || 0) / recentZoneSum : baseShare;
      const blendedShare = 0.4 * baseShare + 0.6 * recentShare;
      return {
        zone: z.zone,
        label: extractAreaLabel(z.sampleAddress, z.zone),
        share: round2(blendedShare),
        historicalOrders: Number(z.totalOrders || 0),
        pendingBacklog: Number(z.pendingOrders || 0) + Number(z.activeOrders || 0),
      };
    });

  const daysAhead = 7;
  const next7Days = [];
  for (let d = 1; d <= daysAhead; d += 1) {
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() + d);
    const iso = targetDate.toISOString().slice(0, 10);
    const dayLabel = targetDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

    const trendPred = Math.max(0, intercept + slope * (n - 1 + d));
    const blendedBase = totalSample === 0 ? 0 : 0.45 * trendPred + 0.55 * ema;
    const seasonalPred = blendedBase * dowMultiplier[targetDate.getDay()];
    const predictedOrders = round1(Math.max(0, seasonalPred));
    const margin = Math.max(1, round1(1.15 * rmse));

    const zoneBreakdown = topZones.map((z) => ({
      zone: z.zone,
      label: z.label,
      predictedOrders: round1(predictedOrders * z.share),
    }));

    next7Days.push({
      date: iso,
      dayLabel,
      predictedOrders,
      lowerBound: round1(Math.max(0, predictedOrders - margin)),
      upperBound: round1(predictedOrders + margin),
      zoneBreakdown,
    });
  }

  const totalNext7 = round1(next7Days.reduce((acc, d) => acc + d.predictedOrders, 0));
  const zoneForecastSummary = topZones.map((z) => {
    const predicted7d = round1(totalNext7 * z.share);
    const recentWeeklyRate = recentZoneMap.get(z.zone) || round1(z.historicalOrders * 0.5);
    const deltaPct =
      recentWeeklyRate > 0 ? Math.round(((predicted7d - recentWeeklyRate) / recentWeeklyRate) * 100) : 0;
    return {
      ...z,
      predictedNext7Days: predicted7d,
      recentWeeklyOrders: recentWeeklyRate,
      growthPct: clamp(deltaPct, -80, 200),
    };
  });

  return {
    modelType: "OLS Linear Trend + Exponential Smoothing (alpha=0.35) + Day-of-Week Seasonality",
    historicalWindowDays: daysBack,
    activeHistoricalDays: nonZeroDays.length,
    sampleOrdersInWindow: totalSample,
    dailyAverage: round2(meanY),
    slopePerDay: round2(slope),
    rSquared: round2(rSquared),
    confidence: computeConfidence(totalSample, Math.max(0.35, rSquared)),
    historySeries: series,
    next7Days,
    totalPredictedNext7Days: totalNext7,
    zoneForecastSummary,
  };
}

/**
 * Evaluates hourly traffic congestion + actual fulfillment speed + failures across time slots.
 */
function buildTimeSlotAnalysis(hourlyRows) {
  const hourMap = new Map((hourlyRows || []).map((h) => [Number(h.hour), h]));

  const slots = TIME_SLOTS.map((slot) => {
    let totalOrders = 0;
    let deliveredOrders = 0;
    let failedOrders = 0;
    let weightedHoursSum = 0;

    for (let h = slot.startHour; h < slot.endHour; h += 1) {
      const row = hourMap.get(h);
      if (!row) continue;
      const t = Number(row.totalOrders || 0);
      const d = Number(row.deliveredOrders || 0);
      const f = Number(row.failedOrders || 0);
      totalOrders += t;
      deliveredOrders += d;
      failedOrders += f;
      if (row.avgDeliveryHours != null && d > 0) {
        weightedHoursSum += Number(row.avgDeliveryHours) * d;
      }
    }

    const avgDeliveryHours = deliveredOrders > 0 ? round2(weightedHoursSum / deliveredOrders) : null;
    const failureRate = totalOrders > 0 ? round1((failedOrders / totalOrders) * 100) : 0;
    const durationScore = avgDeliveryHours != null ? clamp((avgDeliveryHours / 24) * 50, 0, 50) : 15;
    const volumeCongestion = clamp(totalOrders * 1.4, 0, 25);
    const delayRiskIndex = Math.round(
      clamp(0.45 * slot.trafficPenalty + 0.35 * durationScore + 0.2 * failureRate + volumeCongestion * 0.4, 5, 98)
    );

    return {
      key: slot.key,
      label: slot.label,
      totalOrders,
      deliveredOrders,
      failedOrders,
      failureRate,
      avgDeliveryHours,
      trafficIndex: slot.trafficPenalty,
      delayRiskIndex,
      recommendationTag:
        delayRiskIndex <= 32 ? "OPTIMAL" : delayRiskIndex >= 62 ? "AVOID_PEAK" : "MODERATE",
    };
  });

  const bestSlots = [...slots].sort((a, b) => a.delayRiskIndex - b.delayRiskIndex).slice(0, 2);
  const peakSlots = [...slots].sort((a, b) => b.delayRiskIndex - a.delayRiskIndex).slice(0, 2);

  return { slots, bestSlots, peakSlots };
}

/**
 * Classifies delivery agents as OVERLOADED, UNDERUTILIZED, TOP_PERFORMER, or BALANCED
 * using Bayesian smoothing + z-score workload comparisons.
 */
function buildAgentAnalytics(agentRows) {
  const agents = (agentRows || []).map((a) => {
    const completed = Number(a.completedJobs || 0);
    const failed = Number(a.failedJobs || 0);
    const finished = completed + failed;
    const activeJobs = Number(a.activeJobs || 0);

    // Bayesian smoothed success & rating (fair when history is small)
    const successRate = finished > 0 ? round1((completed / finished) * 100) : null;
    const smoothedSuccess = round1(((completed + 2 * 0.85) / (finished + 2)) * 100);
    const onTimeRate = completed > 0 ? round1((Number(a.onTimeJobs || 0) / completed) * 100) : null;
    const smoothedOnTime = round1(((Number(a.onTimeJobs || 0) + 2 * 0.8) / (completed + 2)) * 100);
    const avgRating = a.avgRating != null ? round2(a.avgRating) : null;
    const smoothedRating = round2(
      (Number(a.avgRating || 0) * Number(a.ratingCount || 0) + 4.1 * 2) / (Number(a.ratingCount || 0) + 2)
    );

    const workloadScore = clamp(100 - activeJobs * 16, 15, 100);
    const performanceScore = round1(
      0.38 * smoothedSuccess +
        0.27 * (smoothedRating * 20) +
        0.2 * smoothedOnTime +
        0.15 * workloadScore
    );

    return {
      agentId: Number(a.agentId),
      name: a.name || `Agent #${a.agentId}`,
      email: a.email,
      phone: a.phone,
      isActive: Boolean(a.isActive),
      availability: Boolean(a.availability),
      vehicleType: a.vehicleType,
      vehicleNumber: a.vehicleNumber,
      latitude: a.latitude != null ? Number(a.latitude) : null,
      longitude: a.longitude != null ? Number(a.longitude) : null,
      lastSeen: a.lastSeen,
      activeJobs,
      completedJobs: completed,
      failedJobs: failed,
      totalAssigned: Number(a.totalAssigned || 0),
      successRate,
      onTimeRate,
      avgDeliveryHours: a.avgDeliveryHours != null ? round2(a.avgDeliveryHours) : null,
      avgRating,
      ratingCount: Number(a.ratingCount || 0),
      performanceScore,
    };
  });

  const activePool = agents.filter((a) => a.isActive);
  const meanActive =
    activePool.length > 0
      ? activePool.reduce((sum, a) => sum + a.activeJobs, 0) / activePool.length
      : 0;
  const variance =
    activePool.length > 1
      ? activePool.reduce((sum, a) => sum + (a.activeJobs - meanActive) ** 2, 0) / activePool.length
      : 0;
  const stdDev = Math.sqrt(variance);
  const overloadThreshold = Math.max(3, Math.ceil(meanActive + Math.max(0.8, stdDev * 0.8)));

  const overloaded = [];
  const underutilized = [];
  const topPerformers = [];

  const classified = agents.map((a) => {
    let statusTag = "BALANCED";
    if (a.activeJobs >= overloadThreshold || (a.activeJobs >= 2 && a.activeJobs > meanActive + 1.5)) {
      statusTag = "OVERLOADED";
      overloaded.push(a);
    } else if (a.isActive && a.availability && a.activeJobs <= Math.max(0, Math.floor(meanActive - 0.3))) {
      statusTag = "UNDERUTILIZED";
      underutilized.push(a);
    }

    const isTop = a.completedJobs > 0 && a.performanceScore >= 78 && (a.successRate ?? 100) >= 80;
    if (isTop) topPerformers.push(a);

    return {
      ...a,
      utilizationStatus: statusTag,
      isTopPerformer: isTop,
    };
  });

  topPerformers.sort((a, b) => b.performanceScore - a.performanceScore || b.completedJobs - a.completedJobs);

  return {
    fleetCount: agents.length,
    onlineCount: agents.filter((a) => a.isActive && a.availability).length,
    meanActiveJobs: round2(meanActive),
    overloadThreshold,
    agents: classified,
    overloaded,
    underutilized,
    topPerformers: topPerformers.slice(0, 5),
  };
}

/**
 * Computes zone delay risk, agent spatial supply gaps, and inefficient O-D route corridors.
 */
function buildZoneAndRouteAnalytics(zoneRows, pickupZoneRows, corridorRows, agents) {
  const onlineAgentsWithGps = agents.filter(
    (a) => a.isActive && a.availability && a.latitude != null && a.longitude != null
  );

  const zones = (zoneRows || []).map((z) => {
    const total = Number(z.totalOrders || 0);
    const pending = Number(z.pendingOrders || 0);
    const active = Number(z.activeOrders || 0);
    const delivered = Number(z.deliveredOrders || 0);
    const failed = Number(z.failedOrders || 0);
    const delayed = Number(z.delayedOrders || 0);
    const avgHours = z.avgDeliveryHours != null ? round2(z.avgDeliveryHours) : null;
    const delayRate = total > 0 ? round1((delayed / total) * 100) : 0;
    const failureRate = total > 0 ? round1((failed / total) * 100) : 0;

    let nearbyOnlineAgents = 0;
    let nearestAgentKm = null;
    if (z.avgLat != null && z.avgLng != null && onlineAgentsWithGps.length > 0) {
      for (const ag of onlineAgentsWithGps) {
        const d = haversineKm(z.avgLat, z.avgLng, ag.latitude, ag.longitude);
        if (nearestAgentKm === null || d < nearestAgentKm) nearestAgentKm = round1(d);
        if (d <= 6.5) nearbyOnlineAgents += 1;
      }
    }

    const openDemand = pending + active;
    const coverageRatio = nearbyOnlineAgents > 0 ? round2(openDemand / nearbyOnlineAgents) : openDemand;

    return {
      zone: z.zone,
      label: extractAreaLabel(z.sampleAddress, z.zone),
      avgLat: z.avgLat,
      avgLng: z.avgLng,
      totalOrders: total,
      pendingOrders: pending,
      activeOrders: active,
      deliveredOrders: delivered,
      failedOrders: failed,
      delayedOrders: delayed,
      avgDeliveryHours: avgHours,
      delayRate,
      failureRate,
      nearbyOnlineAgents,
      nearestAgentKm,
      coveragePressure: round2(coverageRatio),
    };
  });

  // Also scan pickup origin demand gaps
  const pickupHubs = (pickupZoneRows || []).map((p) => {
    let nearbyOnlineAgents = 0;
    if (p.avgLat != null && p.avgLng != null) {
      for (const ag of onlineAgentsWithGps) {
        if (haversineKm(p.avgLat, p.avgLng, ag.latitude, ag.longitude) <= 6.0) {
          nearbyOnlineAgents += 1;
        }
      }
    }
    return {
      zone: p.zone,
      label: extractAreaLabel(p.sampleAddress, p.zone),
      totalOrders: Number(p.totalOrders || 0),
      pendingOrders: Number(p.pendingOrders || 0),
      activeOrders: Number(p.activeOrders || 0),
      nearbyOnlineAgents,
    };
  });

  const routes = (corridorRows || []).map((r) => {
    const hasCoords =
      r.pickupLat != null && r.pickupLng != null && r.dropLat != null && r.dropLng != null;
    const straightKm = hasCoords
      ? round1(Math.max(0.5, haversineKm(r.pickupLat, r.pickupLng, r.dropLat, r.dropLng)))
      : null;
    const avgHours = r.avgDeliveryHours != null ? round2(r.avgDeliveryHours) : null;
    const effectiveSpeedKmh =
      straightKm != null && avgHours != null && avgHours > 0.05
        ? round1(straightKm / avgHours)
        : null;
    const total = Number(r.totalOrders || 0);
    const failed = Number(r.failedOrders || 0);
    const failureRate = total > 0 ? round1((failed / total) * 100) : 0;

    // Higher score = more inefficient (long hours per km or high failure rate)
    const hoursPerKm = straightKm && avgHours ? avgHours / Math.max(1, straightKm) : avgHours ? avgHours / 5 : 0;
    const inefficiencyScore = round1(
      clamp(hoursPerKm * 28 + failureRate * 0.7 + (avgHours > 12 ? 20 : 0), 0, 100)
    );

    return {
      corridorKey: `${r.pickupZone}->${r.dropZone}`,
      pickupZone: r.pickupZone,
      dropZone: r.dropZone,
      pickupLabel: extractAreaLabel(r.pickupAddress, r.pickupZone),
      dropLabel: extractAreaLabel(r.dropAddress, r.dropZone),
      totalOrders: total,
      deliveredOrders: Number(r.deliveredOrders || 0),
      failedOrders: failed,
      failureRate,
      distanceKm: straightKm,
      avgDeliveryHours: avgHours,
      effectiveSpeedKmh,
      inefficiencyScore,
    };
  });

  const delayProneZones = [...zones]
    .filter((z) => z.delayedOrders > 0 || (z.avgDeliveryHours && z.avgDeliveryHours > 8) || z.pendingOrders >= 2)
    .sort((a, b) => b.delayRate - a.delayRate || (b.avgDeliveryHours || 0) - (a.avgDeliveryHours || 0))
    .slice(0, 6);

  const inefficientRoutes = [...routes]
    .filter((r) => r.totalOrders >= 1 && (r.inefficiencyScore >= 25 || r.failedOrders > 0 || (r.avgDeliveryHours || 0) > 6))
    .sort((a, b) => b.inefficiencyScore - a.inefficiencyScore || b.totalOrders - a.totalOrders)
    .slice(0, 6);

  return { zones, pickupHubs, routes, delayProneZones, inefficientRoutes };
}

/**
 * Generates actionable, SQL-backed recommendations covering all 6 operational domains,
 * merged with persisted Admin ACCEPT / REJECT decisions.
 */
function synthesizeRecommendations({
  overview,
  zoneAnalytics,
  timeSlotAnalysis,
  agentAnalytics,
  demandForecast,
  savedDecisions,
}) {
  const decisionMap = new Map((savedDecisions || []).map((d) => [d.recommendationKey, d]));
  const recs = [];

  const attachDecision = (rec) => {
    const saved = decisionMap.get(rec.key);
    return {
      ...rec,
      status: saved?.status || "PENDING",
      decisionNote: saved?.note || null,
      decidedAt: saved?.decidedAt || null,
    };
  };

  // 1. Agent Deployment Gap Recommendations
  const deployTargets = [...zoneAnalytics.zones]
    .filter((z) => z.zone !== "Unspecified" && (z.pendingOrders > 0 || z.totalOrders >= 3))
    .sort(
      (a, b) =>
        b.pendingOrders * 3 + b.coveragePressure - (a.pendingOrders * 3 + a.coveragePressure)
    )
    .slice(0, 2);

  for (const z of deployTargets) {
    const needed = z.nearbyOnlineAgents === 0 ? 2 : 1;
    const priority = z.pendingOrders >= 2 || z.nearbyOnlineAgents === 0 ? "HIGH" : "MEDIUM";
    recs.push(
      attachDecision({
        key: `deploy:${z.zone}`,
        category: "DEPLOYMENT",
        title: `Deploy ${needed} Additional Agent${needed > 1 ? "s" : ""} near ${z.label}`,
        priority,
        confidence: computeConfidence(z.totalOrders + z.pendingOrders, z.nearbyOnlineAgents === 0 ? 0.9 : 0.72),
        summary: `${z.label} holds ${z.pendingOrders} pending and ${z.activeOrders} active shipments (${z.totalOrders} total historical orders) with ${z.nearbyOnlineAgents} online agent${z.nearbyOnlineAgents === 1 ? "" : "s"} within 6.5 km${z.nearestAgentKm != null ? ` (nearest: ${z.nearestAgentKm} km)` : ""}.`,
        actionText: `Pre-position ${needed} standby agent${needed > 1 ? "s" : ""} within 5 km of ${z.zone} to clear pending pickups faster.`,
        supportingMetrics: [
          { label: "Pending", value: String(z.pendingOrders) },
          { label: "Active", value: String(z.activeOrders) },
          { label: "Nearby Agents", value: String(z.nearbyOnlineAgents) },
          { label: "Nearest Agent", value: z.nearestAgentKm != null ? `${z.nearestAgentKm} km` : "N/A" },
        ],
      })
    );
  }

  // 2. Best Delivery Time Slot & Peak Traffic Avoidance
  const bestSlot = timeSlotAnalysis.bestSlots[0];
  const peakSlot = timeSlotAnalysis.peakSlots[0];
  if (bestSlot && peakSlot) {
    recs.push(
      attachDecision({
        key: `timeslot:${bestSlot.key}-vs-${peakSlot.key}`,
        category: "TIME_SLOT",
        title: `Shift Standard Dispatches to ${bestSlot.label} Window`,
        priority: peakSlot.delayRiskIndex >= 65 ? "HIGH" : "MEDIUM",
        confidence: computeConfidence(overview.totalOrders, 0.78),
        summary: `Historical hourly traffic & duration analytics show ${bestSlot.label} achieves the lowest delay-risk score (${bestSlot.delayRiskIndex}/100${bestSlot.avgDeliveryHours != null ? `, avg ${bestSlot.avgDeliveryHours}h fulfillment` : ""}), whereas ${peakSlot.label} carries a ${peakSlot.delayRiskIndex}/100 congestion risk${peakSlot.failureRate > 0 ? ` and ${peakSlot.failureRate}% failure rate` : ""}.`,
        actionText: `Batch standard/B2C dispatches during ${bestSlot.label} (and secondary low-traffic window ${timeSlotAnalysis.bestSlots[1]?.label || "21:00 – 00:00"}) while reserving ${peakSlot.label} slots for express shipments.`,
        supportingMetrics: [
          { label: "Best Slot", value: bestSlot.label },
          { label: "Best Risk", value: `${bestSlot.delayRiskIndex}/100` },
          { label: "Peak Slot", value: peakSlot.label },
          { label: "Peak Risk", value: `${peakSlot.delayRiskIndex}/100` },
        ],
      })
    );
  }

  // 3. Workload Redistribution & Agent Utilization
  if (agentAnalytics.overloaded.length > 0 && agentAnalytics.underutilized.length > 0) {
    const topOver = agentAnalytics.overloaded[0];
    const topUnder = agentAnalytics.underutilized[0];
    const transferCount = Math.max(1, Math.floor((topOver.activeJobs - agentAnalytics.meanActiveJobs) / 1));
    recs.push(
      attachDecision({
        key: `rebalance:${topOver.agentId}->${topUnder.agentId}`,
        category: "WORKLOAD_REDISTRIBUTION",
        title: `Rebalance ${transferCount} Active Order${transferCount > 1 ? "s" : ""} from ${topOver.name} to ${topUnder.name}`,
        priority: "HIGH",
        confidence: computeConfidence(topOver.activeJobs + topUnder.completedJobs + 4, 0.86),
        summary: `${topOver.name} is currently overloaded with ${topOver.activeJobs} active deliveries (fleet avg: ${agentAnalytics.meanActiveJobs}), while online agent ${topUnder.name} has ${topUnder.activeJobs} active jobs and a ${topUnder.performanceScore}/100 reliability score.`,
        actionText: `Reassign ${transferCount} queued order${transferCount > 1 ? "s" : ""} from ${topOver.name} to ${topUnder.name} (or ${agentAnalytics.underutilized.slice(0, 2).map((u) => u.name).join(" / ")}) via the Orders module.`,
        supportingMetrics: [
          { label: `${topOver.name} Active`, value: String(topOver.activeJobs) },
          { label: `${topUnder.name} Active`, value: String(topUnder.activeJobs) },
          { label: "Fleet Mean", value: String(agentAnalytics.meanActiveJobs) },
          { label: "Suggested Move", value: `${transferCount} order(s)` },
        ],
      })
    );
  } else if (agentAnalytics.underutilized.length > 0 && Number(overview.pendingOrders || 0) > 0) {
    const idleNames = agentAnalytics.underutilized.slice(0, 3).map((u) => u.name).join(", ");
    recs.push(
      attachDecision({
        key: "rebalance:assign-pending-to-idle",
        category: "WORKLOAD_REDISTRIBUTION",
        title: `Assign ${overview.pendingOrders} Pending Shipments to Underutilized Online Agents`,
        priority: Number(overview.pendingOrders) >= 3 ? "HIGH" : "MEDIUM",
        confidence: computeConfidence(overview.pendingOrders + agentAnalytics.underutilized.length, 0.85),
        summary: `${overview.pendingOrders} shipments remain in PENDING status while ${agentAnalytics.underutilized.length} online agent(s) (${idleNames}) are available below the fleet average workload (${agentAnalytics.meanActiveJobs} jobs).`,
        actionText: `Use Auto-Assign Recommended in Orders to dispatch pending jobs to ${idleNames}.`,
        supportingMetrics: [
          { label: "Pending Orders", value: String(overview.pendingOrders) },
          { label: "Idle Online Agents", value: String(agentAnalytics.underutilized.length) },
          { label: "Fleet Mean Jobs", value: String(agentAnalytics.meanActiveJobs) },
        ],
      })
    );
  }

  // 4. Top-Performing vs Underperforming Agent Operational Insight
  if (agentAnalytics.topPerformers.length > 0) {
    const star = agentAnalytics.topPerformers[0];
    recs.push(
      attachDecision({
        key: `agent-top:${star.agentId}`,
        category: "AGENT_PERFORMANCE",
        title: `Prioritize High-SLA Shipments to Top Performer ${star.name}`,
        priority: "LOW",
        confidence: computeConfidence(star.completedJobs + star.ratingCount, 0.82),
        summary: `${star.name} leads the fleet with a ${star.performanceScore}/100 weighted performance score (${star.successRate ?? 100}% success across ${star.completedJobs} completed deliveries${star.avgRating != null ? `, ${star.avgRating}/5 rating` : ""}).`,
        actionText: `Route priority Express/B2B and high-value consignments to ${star.name} while mentoring agents with higher failure ratios.`,
        supportingMetrics: [
          { label: "Score", value: `${star.performanceScore}/100` },
          { label: "Completed", value: String(star.completedJobs) },
          { label: "Success Rate", value: `${star.successRate ?? 100}%` },
          { label: "Avg Rating", value: star.avgRating != null ? `${star.avgRating}/5` : "N/A" },
        ],
      })
    );
  }

  // 5. Zone Demand Forecast Recommendation
  const topForecastZone = [...(demandForecast.zoneForecastSummary || [])].sort(
    (a, b) => b.predictedNext7Days - a.predictedNext7Days
  )[0];
  if (topForecastZone) {
    recs.push(
      attachDecision({
        key: `forecast:${topForecastZone.zone}`,
        category: "DEMAND_FORECAST",
        title: `Prepare Capacity for ${topForecastZone.label} (${topForecastZone.predictedNext7Days} Forecasted Orders / 7d)`,
        priority: topForecastZone.growthPct >= 15 ? "HIGH" : "MEDIUM",
        confidence: demandForecast.confidence,
        summary: `Regression + exponential smoothing predicts ${demandForecast.totalPredictedNext7Days} network shipments over the next 7 days, led by ${topForecastZone.label} (~${topForecastZone.predictedNext7Days} orders, ${Math.round(topForecastZone.share * 100)}% share, trend ${topForecastZone.growthPct >= 0 ? "+" : ""}${topForecastZone.growthPct}%).`,
        actionText: `Allocate morning shift coverage for ${topForecastZone.label} and verify vehicle readiness for projected 7-day volume.`,
        supportingMetrics: [
          { label: "7d Total Forecast", value: String(demandForecast.totalPredictedNext7Days) },
          { label: "Zone Forecast", value: String(topForecastZone.predictedNext7Days) },
          { label: "Daily Trend", value: `${demandForecast.slopePerDay >= 0 ? "+" : ""}${demandForecast.slopePerDay}/day` },
          { label: "Model R²", value: String(demandForecast.rSquared) },
        ],
      })
    );
  }

  // 6. Delay-Prone Zone & Inefficient Route Optimization
  const worstRoute = zoneAnalytics.inefficientRoutes[0];
  if (worstRoute) {
    recs.push(
      attachDecision({
        key: `route:${worstRoute.corridorKey}`,
        category: "DELAY_ROUTE",
        title: `Optimize Inefficient Corridor ${worstRoute.pickupLabel} → ${worstRoute.dropLabel}`,
        priority: worstRoute.inefficiencyScore >= 55 || worstRoute.failedOrders > 0 ? "HIGH" : "MEDIUM",
        confidence: computeConfidence(worstRoute.totalOrders + 2, worstRoute.inefficiencyScore / 100),
        summary: `Corridor ${worstRoute.pickupZone} → ${worstRoute.dropZone} logged ${worstRoute.totalOrders} orders with an inefficiency score of ${worstRoute.inefficiencyScore}/100${worstRoute.avgDeliveryHours != null ? `, averaging ${worstRoute.avgDeliveryHours}h` : ""}${worstRoute.distanceKm != null ? ` over ${worstRoute.distanceKm} km straight-line` : ""}${worstRoute.failedOrders > 0 ? ` and ${worstRoute.failedOrders} failed attempts` : ""}.`,
        actionText: `Group orders along ${worstRoute.pickupZone} → ${worstRoute.dropZone} into batched off-peak runs and verify customer contact instructions before dispatch.`,
        supportingMetrics: [
          { label: "Orders", value: String(worstRoute.totalOrders) },
          { label: "Inefficiency", value: `${worstRoute.inefficiencyScore}/100` },
          { label: "Avg Time", value: worstRoute.avgDeliveryHours != null ? `${worstRoute.avgDeliveryHours}h` : "N/A" },
          { label: "Failed", value: String(worstRoute.failedOrders) },
        ],
      })
    );
  } else if (zoneAnalytics.delayProneZones[0]) {
    const dz = zoneAnalytics.delayProneZones[0];
    recs.push(
      attachDecision({
        key: `delay-zone:${dz.zone}`,
        category: "DELAY_ROUTE",
        title: `Address Delay-Prone Zone ${dz.label}`,
        priority: dz.delayRate >= 35 ? "HIGH" : "MEDIUM",
        confidence: computeConfidence(dz.totalOrders, 0.7),
        summary: `${dz.label} recorded a ${dz.delayRate}% delay/failure ratio across ${dz.totalOrders} orders${dz.avgDeliveryHours != null ? ` (avg ${dz.avgDeliveryHours}h)` : ""}.`,
        actionText: `Enable proactive delivery chat updates and assign high-reliability agents to ${dz.label}.`,
        supportingMetrics: [
          { label: "Delay Rate", value: `${dz.delayRate}%` },
          { label: "Delayed", value: String(dz.delayedOrders) },
          { label: "Avg Hours", value: dz.avgDeliveryHours != null ? `${dz.avgDeliveryHours}h` : "N/A" },
        ],
      })
    );
  }

  const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  recs.sort((a, b) => (priorityOrder[a.priority] ?? 3) - (priorityOrder[b.priority] ?? 3));
  return recs;
}

/** Calls Gemini 2.5 Flash strictly grounded in SQL context; falls back cleanly if unavailable. */
async function callGeminiGroundedJson({ prompt, responseSchema, timeoutMs = 12000 }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM status ${response.status}`);
  }

  const json = await response.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return null;
  return JSON.parse(raw);
}

async function enrichInsightsWithLlm(payload, forceRefresh = false) {
  const signature = `${payload.summary.totalOrders}:${payload.summary.pendingOrders}:${payload.summary.deliveredOrders}:${payload.recommendations.length}`;
  const cacheKey = `llm-summary:${signature}`;
  if (!forceRefresh) {
    const cached = llmSummaryCache.get(cacheKey);
    if (cached) return cached;
  }

  const compactContext = {
    summary: payload.summary,
    bestSlots: payload.timeSlotAnalysis.bestSlots.map((s) => ({
      slot: s.label,
      risk: s.delayRiskIndex,
      orders: s.totalOrders,
      avgHours: s.avgDeliveryHours,
    })),
    peakSlots: payload.timeSlotAnalysis.peakSlots.map((s) => ({
      slot: s.label,
      risk: s.delayRiskIndex,
      orders: s.totalOrders,
      failureRate: s.failureRate,
    })),
    overloadedAgents: payload.agentAnalytics.overloaded.map((a) => ({
      name: a.name,
      activeJobs: a.activeJobs,
      score: a.performanceScore,
    })),
    underutilizedAgents: payload.agentAnalytics.underutilized.map((a) => ({
      name: a.name,
      activeJobs: a.activeJobs,
      score: a.performanceScore,
    })),
    topPerformers: payload.agentAnalytics.topPerformers.map((a) => ({
      name: a.name,
      completed: a.completedJobs,
      successRate: a.successRate,
      score: a.performanceScore,
    })),
    demandForecastNext7Days: payload.demandForecast.totalPredictedNext7Days,
    topForecastZones: payload.demandForecast.zoneForecastSummary.slice(0, 4),
    delayProneZones: payload.zoneAnalytics.delayProneZones.slice(0, 4),
    inefficientRoutes: payload.zoneAnalytics.inefficientRoutes.slice(0, 4),
    recommendations: payload.recommendations.map((r) => ({
      key: r.key,
      title: r.title,
      priority: r.priority,
      summary: r.summary,
    })),
  };

  try {
    const llmResult = await callGeminiGroundedJson({
      prompt: [
        "You are an AI Logistics Optimization Advisor for a Last-Mile Delivery Admin Dashboard.",
        "Using ONLY the verified SQL/ML metrics in ANALYTICS_CONTEXT below, write:",
        "1) executiveBriefing: a sharp 2-3 sentence operational overview citing exact numbers from ANALYTICS_CONTEXT.",
        "2) explanations: an array of { key, explanation } giving a 1-2 sentence practical explanation for each recommendation key in ANALYTICS_CONTEXT.",
        "STRICT RULE: Never invent any number, zone, agent, or shipment not present in ANALYTICS_CONTEXT.",
        `ANALYTICS_CONTEXT: ${JSON.stringify(compactContext)}`,
      ].join("\n"),
      responseSchema: {
        type: "OBJECT",
        properties: {
          executiveBriefing: { type: "STRING" },
          explanations: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                key: { type: "STRING" },
                explanation: { type: "STRING" },
              },
              required: ["key", "explanation"],
            },
          },
        },
        required: ["executiveBriefing", "explanations"],
      },
      timeoutMs: 9000,
    });

    if (llmResult) {
      llmSummaryCache.set(cacheKey, llmResult);
      return llmResult;
    }
  } catch (err) {
    console.warn("Logistics AI LLM enrichment fallback:", err?.message || err);
  }

  return null;
}

/**
 * Main entrypoint for Admin AI Logistics Insights dashboard.
 */
export const getAdminLogisticsInsightsService = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = insightsCache.get("insights:main");
    if (cached) return cached;
  }

  const raw = await collectSqlAnalytics();
  const ov = raw.overview;

  const totalOrders = Number(ov.totalOrders || 0);
  const deliveredOrders = Number(ov.deliveredOrders || 0);
  const failedOrders = Number(ov.failedOrders || 0);
  const pendingOrders = Number(ov.pendingOrders || 0);
  const activeOrders =
    Number(ov.assignedOrders || 0) +
    Number(ov.pickedUpOrders || 0) +
    Number(ov.inTransitOrders || 0) +
    Number(ov.outForDeliveryOrders || 0);

  const timeSlotAnalysis = buildTimeSlotAnalysis(raw.hourlyRows);
  const agentAnalytics = buildAgentAnalytics(raw.agentRows);
  const zoneAnalytics = buildZoneAndRouteAnalytics(
    raw.zoneRows,
    raw.pickupZoneRows,
    raw.corridorRows,
    agentAnalytics.agents
  );
  const demandForecast = buildDemandForecast(raw.dailyRows, raw.zoneRows, raw.dailyZoneRows);

  const summary = {
    totalOrders,
    pendingOrders,
    activeOrders,
    deliveredOrders,
    failedOrders,
    completionRate:
      deliveredOrders + failedOrders > 0
        ? round1((deliveredOrders / (deliveredOrders + failedOrders)) * 100)
        : 100,
    avgDeliveryHours: ov.avgDeliveryHours != null ? round2(ov.avgDeliveryHours) : null,
    medianDeliveryHours: ov.medianDeliveryHours != null ? round2(ov.medianDeliveryHours) : null,
    avgRating: ov.avgRating != null ? round2(ov.avgRating) : null,
    ratedCount: Number(ov.ratedCount || 0),
    totalRevenue: round2(ov.totalRevenue || 0),
    fleetCount: agentAnalytics.fleetCount,
    onlineAgents: agentAnalytics.onlineCount,
    overloadedAgentsCount: agentAnalytics.overloaded.length,
    underutilizedAgentsCount: agentAnalytics.underutilized.length,
    totalAssignments: Number(raw.assignmentMeta?.totalAssignments || 0),
    overrideCount: Number(raw.assignmentMeta?.overrideCount || 0),
  };

  let recommendations = synthesizeRecommendations({
    overview: summary,
    zoneAnalytics,
    timeSlotAnalysis,
    agentAnalytics,
    demandForecast,
    savedDecisions: raw.savedDecisions,
  });

  const basePayload = {
    generatedAt: new Date().toISOString(),
    summary,
    zoneAnalytics,
    timeSlotAnalysis,
    agentAnalytics,
    demandForecast,
    recommendations,
    executiveBriefing: `Analyzed ${totalOrders} shipments (${pendingOrders} pending, ${activeOrders} active, ${deliveredOrders} delivered) across ${agentAnalytics.fleetCount} delivery agents (${agentAnalytics.onlineCount} online). Best dispatch slot is ${timeSlotAnalysis.bestSlots[0]?.label || "N/A"}; projected 7-day demand is ${demandForecast.totalPredictedNext7Days} shipments.`,
    llmPowered: false,
  };

  const llmInfo = await enrichInsightsWithLlm(basePayload, forceRefresh);
  if (llmInfo) {
    const expMap = new Map((llmInfo.explanations || []).map((e) => [e.key, e.explanation]));
    basePayload.executiveBriefing = llmInfo.executiveBriefing || basePayload.executiveBriefing;
    basePayload.recommendations = basePayload.recommendations.map((r) => ({
      ...r,
      llmExplanation: expMap.get(r.key) || r.summary,
    }));
    basePayload.llmPowered = true;
  } else {
    basePayload.recommendations = basePayload.recommendations.map((r) => ({
      ...r,
      llmExplanation: r.summary,
    }));
  }

  insightsCache.set("insights:main", basePayload);
  return basePayload;
};

/**
 * Deterministic SQL-grounded fallback answer when Gemini API is unavailable or rate-limited.
 */
function buildDeterministicLogisticsReply(question, insights) {
  const q = String(question || "").toLowerCase();
  const { summary, zoneAnalytics, timeSlotAnalysis, agentAnalytics, demandForecast } = insights;

  if (q.includes("agent") || q.includes("overload") || q.includes("underutil") || q.includes("perform") || q.includes("workload") || q.includes("rebalanc")) {
    const top = agentAnalytics.topPerformers.slice(0, 3).map((a) => `${a.name} (${a.performanceScore}/100, ${a.completedJobs} delivered)`).join("; ");
    const over = agentAnalytics.overloaded.map((a) => `${a.name} (${a.activeJobs} active)`).join("; ");
    const under = agentAnalytics.underutilized.slice(0, 3).map((a) => `${a.name} (${a.activeJobs} active)`).join("; ");
    return {
      answer: [
        `Fleet overview: ${agentAnalytics.fleetCount} agents (${agentAnalytics.onlineCount} online, average ${agentAnalytics.meanActiveJobs} active jobs/agent).`,
        top ? `Top performers: ${top}.` : "No completed deliveries recorded yet to rank top performers.",
        over ? `Overloaded agents: ${over}.` : "No agents currently exceed the overload threshold.",
        under ? `Underutilized online agents ready for work: ${under}.` : "No idle online agents available right now.",
      ].join(" "),
      citedMetrics: [
        `Online Agents: ${agentAnalytics.onlineCount}/${agentAnalytics.fleetCount}`,
        `Mean Active Jobs: ${agentAnalytics.meanActiveJobs}`,
      ],
    };
  }

  if (q.includes("time") || q.includes("slot") || q.includes("traffic") || q.includes("hour") || q.includes("when")) {
    const best = timeSlotAnalysis.bestSlots.map((s) => `${s.label} (risk ${s.delayRiskIndex}/100)`).join(", ");
    const peak = timeSlotAnalysis.peakSlots.map((s) => `${s.label} (risk ${s.delayRiskIndex}/100)`).join(", ");
    return {
      answer: `Based on ${summary.totalOrders} shipments and hourly traffic patterns, the best low-delay dispatch windows are ${best}. The most congested peak slots to minimize non-urgent runs are ${peak}.`,
      citedMetrics: [
        `Best Slot: ${timeSlotAnalysis.bestSlots[0]?.label || "N/A"}`,
        `Peak Slot: ${timeSlotAnalysis.peakSlots[0]?.label || "N/A"}`,
      ],
    };
  }

  if (q.includes("forecast") || q.includes("demand") || q.includes("upcoming") || q.includes("predict") || q.includes("future")) {
    const topZones = demandForecast.zoneForecastSummary
      .slice(0, 3)
      .map((z) => `${z.label}: ~${z.predictedNext7Days} orders (${Math.round(z.share * 100)}%)`)
      .join("; ");
    return {
      answer: `Our OLS + exponential smoothing model (${demandForecast.confidence}% confidence, R²=${demandForecast.rSquared}) forecasts ${demandForecast.totalPredictedNext7Days} total shipments over the next 7 days (daily avg ${demandForecast.dailyAverage}, slope ${demandForecast.slopePerDay}/day). Top zone demand: ${topZones || "insufficient zone volume"}.`,
      citedMetrics: [
        `Next 7d Forecast: ${demandForecast.totalPredictedNext7Days}`,
        `Model R²: ${demandForecast.rSquared}`,
      ],
    };
  }

  if (q.includes("delay") || q.includes("route") || q.includes("inefficient") || q.includes("zone") || q.includes("area") || q.includes("deploy")) {
    const dz = zoneAnalytics.delayProneZones
      .slice(0, 3)
      .map((z) => `${z.label} (${z.delayRate}% delay/fail, ${z.nearbyOnlineAgents} nearby agents)`)
      .join("; ");
    const ir = zoneAnalytics.inefficientRoutes
      .slice(0, 2)
      .map((r) => `${r.pickupLabel} → ${r.dropLabel} (score ${r.inefficiencyScore}/100)`)
      .join("; ");
    return {
      answer: [
        dz ? `Delay-prone / high-pressure zones: ${dz}.` : "No severe delay-prone zones detected yet.",
        ir ? `Most inefficient corridors: ${ir}.` : "All observed corridors show normal efficiency.",
      ].join(" "),
      citedMetrics: [
        `Pending Backlog: ${summary.pendingOrders}`,
        `Completion Rate: ${summary.completionRate}%`,
      ],
    };
  }

  return {
    answer: `${insights.executiveBriefing} Top priority suggestion: ${insights.recommendations[0]?.title || "Continue monitoring fleet balance."} (${insights.recommendations[0]?.summary || ""})`,
    citedMetrics: [
      `Total Shipments: ${summary.totalOrders}`,
      `Completion Rate: ${summary.completionRate}%`,
      `7d Forecast: ${demandForecast.totalPredictedNext7Days}`,
    ],
  };
}

/**
 * Handles conversational Admin logistics Q&A grounded strictly in real SQL analytics.
 */
export const askLogisticsAgentService = async ({ question, history = [] }) => {
  const cleanQuestion = String(question || "").trim();
  if (!cleanQuestion) {
    const err = new Error("Question is required.");
    err.statusCode = 400;
    throw err;
  }

  const insights = await getAdminLogisticsInsightsService();

  const analyticsContext = {
    summary: insights.summary,
    zones: insights.zoneAnalytics.zones.slice(0, 10),
    delayProneZones: insights.zoneAnalytics.delayProneZones,
    inefficientRoutes: insights.zoneAnalytics.inefficientRoutes,
    timeSlots: insights.timeSlotAnalysis.slots,
    agents: insights.agentAnalytics.agents.map((a) => ({
      name: a.name,
      availability: a.availability,
      activeJobs: a.activeJobs,
      completedJobs: a.completedJobs,
      failedJobs: a.failedJobs,
      successRate: a.successRate,
      avgRating: a.avgRating,
      avgDeliveryHours: a.avgDeliveryHours,
      performanceScore: a.performanceScore,
      utilizationStatus: a.utilizationStatus,
    })),
    demandForecast: {
      totalNext7Days: insights.demandForecast.totalPredictedNext7Days,
      dailyAverage: insights.demandForecast.dailyAverage,
      slopePerDay: insights.demandForecast.slopePerDay,
      rSquared: insights.demandForecast.rSquared,
      confidence: insights.demandForecast.confidence,
      zoneForecastSummary: insights.demandForecast.zoneForecastSummary,
    },
    recommendations: insights.recommendations.map((r) => ({
      title: r.title,
      category: r.category,
      priority: r.priority,
      confidence: r.confidence,
      status: r.status,
      summary: r.summary,
    })),
  };

  const recentTurns = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Admin" : "Advisor"}: ${String(m.content || "").slice(0, 300)}`)
    .join("\n");

  try {
    const llmReply = await callGeminiGroundedJson({
      prompt: [
        "You are an Admin-only AI Logistics Recommendation Agent for a last-mile delivery operations dashboard.",
        "Answer the Admin's question concisely and practically using ONLY the verified numbers and entities in ANALYTICS_CONTEXT.",
        "NEVER fabricate shipments, agents, zones, percentages, or forecasts. If something is missing or zero, say so honestly.",
        recentTurns ? `RECENT_CONVERSATION:\n${recentTurns}` : "",
        `ANALYTICS_CONTEXT: ${JSON.stringify(analyticsContext)}`,
        `ADMIN_QUESTION: ${cleanQuestion}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      responseSchema: {
        type: "OBJECT",
        properties: {
          answer: { type: "STRING" },
          citedMetrics: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          suggestedFollowUps: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["answer", "citedMetrics", "suggestedFollowUps"],
      },
      timeoutMs: 12000,
    });

    if (llmReply?.answer) {
      return {
        answer: llmReply.answer,
        citedMetrics: (llmReply.citedMetrics || []).slice(0, 5),
        suggestedFollowUps: (llmReply.suggestedFollowUps || []).slice(0, 3),
        usedLlm: true,
        generatedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn("Logistics AI chat LLM fallback:", err?.message || err);
  }

  const fallback = buildDeterministicLogisticsReply(cleanQuestion, insights);
  return {
    answer: fallback.answer,
    citedMetrics: fallback.citedMetrics,
    suggestedFollowUps: [
      "Which zones need additional agents right now?",
      "Who are our overloaded vs underutilized agents?",
      "What is the 7-day zone-wise demand forecast?",
    ],
    usedLlm: false,
    generatedAt: new Date().toISOString(),
  };
};

/**
 * Persists Admin Accept or Reject decision for a logistics recommendation.
 */
export const saveRecommendationDecisionService = async ({
  recommendationKey,
  status,
  note = "",
  adminUser,
}) => {
  const cleanKey = String(recommendationKey || "").trim();
  const normalizedStatus = String(status || "").trim().toUpperCase();

  if (!cleanKey) {
    const err = new Error("Recommendation key is required.");
    err.statusCode = 400;
    throw err;
  }

  if (!["ACCEPTED", "REJECTED", "PENDING"].includes(normalizedStatus)) {
    const err = new Error("Status must be ACCEPTED, REJECTED, or PENDING.");
    err.statusCode = 400;
    throw err;
  }

  const currentInsights = await getAdminLogisticsInsightsService();
  const matched = currentInsights.recommendations.find((r) => r.key === cleanKey);

  const saved = await prisma.logisticsRecommendationDecision.upsert({
    where: { recommendationKey: cleanKey },
    update: {
      status: normalizedStatus,
      note: note ? String(note).trim().slice(0, 500) : null,
      decidedById: adminUser?.id || null,
      decidedAt: normalizedStatus === "PENDING" ? null : new Date(),
      priority: matched?.priority || "MEDIUM",
      confidence: matched?.confidence || 75,
      snapshot: matched ? { supportingMetrics: matched.supportingMetrics, summary: matched.summary } : undefined,
    },
    create: {
      recommendationKey: cleanKey,
      category: matched?.category || "OPERATIONAL",
      title: matched?.title || cleanKey,
      priority: matched?.priority || "MEDIUM",
      confidence: matched?.confidence || 75,
      status: normalizedStatus,
      note: note ? String(note).trim().slice(0, 500) : null,
      decidedById: adminUser?.id || null,
      decidedAt: normalizedStatus === "PENDING" ? null : new Date(),
      snapshot: matched ? { supportingMetrics: matched.supportingMetrics, summary: matched.summary } : null,
    },
  });

  insightsCache.clear();
  return saved;
};
