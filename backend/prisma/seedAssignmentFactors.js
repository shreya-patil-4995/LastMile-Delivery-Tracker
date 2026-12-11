import "dotenv/config";
import prisma from "../src/config/prisma.js";
import { evaluateAgentForOrder } from "../src/services/agentAssignment.service.js";

const AGENT_SCENARIOS = [
  {
    agentId: 15, // Sania Khan
    lat: 18.5262,
    lng: 73.8414,
    deliveredDurationsHrs: [8, 10, 12, 9, 14],
    ratings: [
      { score: 5, feedback: "Very fast pickup and polite courier!" },
      { score: 5, feedback: "Delivered safely right on schedule." },
      { score: 5, feedback: "Great communication and care." },
      { score: 4, feedback: "Smooth doorstep delivery." },
      { score: 5, feedback: "Excellent last-mile service." },
    ],
    failedReasons: [],
    route: {
      pickupAddressLine: "FC Road, Shivajinagar, Pune",
      dropAddressLine: "Koregaon Park, Pune",
      pickupPincode: "411004",
      dropPincode: "411001",
      pickupLat: 18.5246,
      pickupLng: 73.8415,
      dropLat: 18.5362,
      dropLng: 73.8939,
      objectType: "Electronics",
    },
  },
  {
    agentId: 16, // Kshitija Pawale
    lat: 18.5074,
    lng: 73.8077,
    deliveredDurationsHrs: [9, 11, 13, 10],
    ratings: [
      { score: 5, feedback: "Prompt and careful handling." },
      { score: 4, feedback: "Delivered on time." },
      { score: 5, feedback: "Friendly courier partner." },
      { score: 5, feedback: "Zero damage, fast service." },
    ],
    failedReasons: [],
    route: {
      pickupAddressLine: "Karve Statue, Kothrud, Pune",
      dropAddressLine: "Deccan Gymkhana, Pune",
      pickupPincode: "411038",
      dropPincode: "411004",
      pickupLat: 18.5074,
      pickupLng: 73.8077,
      dropLat: 18.5196,
      dropLng: 73.8432,
      objectType: "Clothing & Apparel",
    },
  },
  {
    agentId: 9, // Narendra Modi
    lat: 18.4575,
    lng: 73.8677,
    deliveredDurationsHrs: [15, 29],
    ratings: [
      { score: 4, feedback: "Reliable doorstep handover." },
      { score: 3, feedback: "Delivered slightly late due to rain." },
    ],
    failedReasons: ["Customer Not Available"],
    route: {
      pickupAddressLine: "Katraj Chowk, Pune",
      dropAddressLine: "Swargate, Pune",
      pickupPincode: "411046",
      dropPincode: "411042",
      pickupLat: 18.4575,
      pickupLng: 73.8677,
      dropLat: 18.5018,
      dropLng: 73.8636,
      objectType: "Home Appliances",
    },
  },
  {
    agentId: 5, // Shashank Padhe
    lat: 18.5679,
    lng: 73.9143,
    deliveredDurationsHrs: [11, 14, 17, 28],
    ratings: [
      { score: 4, feedback: "Good delivery experience." },
      { score: 5, feedback: "Handled fragile package well." },
      { score: 4, feedback: "Reached before evening rush." },
      { score: 3, feedback: "Took a bit longer than expected." },
    ],
    failedReasons: ["Wrong Address Specified"],
    route: {
      pickupAddressLine: "Phoenix Marketcity, Viman Nagar, Pune",
      dropAddressLine: "Kharadi IT Park, Pune",
      pickupPincode: "411014",
      dropPincode: "411014",
      pickupLat: 18.5621,
      pickupLng: 73.9167,
      dropLat: 18.5515,
      dropLng: 73.9348,
      objectType: "Documents & Stationery",
    },
  },
  {
    agentId: 4, // Vikas Dube
    lat: 18.559,
    lng: 73.7868,
    deliveredDurationsHrs: [13, 16, 31],
    ratings: [
      { score: 3, feedback: "Package okay, average speed." },
      { score: 4, feedback: "Polite driver." },
      { score: 3, feedback: "Delayed during peak traffic." },
    ],
    failedReasons: ["Customer Not Available", "Customer Refused Delivery"],
    route: {
      pickupAddressLine: "Baner Road, Pune",
      dropAddressLine: "Aundh, Pune",
      pickupPincode: "411045",
      dropPincode: "411007",
      pickupLat: 18.559,
      pickupLng: 73.7868,
      dropLat: 18.558,
      dropLng: 73.8075,
      objectType: "Sports & Fitness",
    },
  },
  {
    agentId: 3, // Rahul Patil
    lat: 18.5913,
    lng: 73.7389,
    deliveredDurationsHrs: [12, 18, 27],
    ratings: [
      { score: 4, feedback: "Delivered safely at security gate." },
      { score: 3, feedback: "Heavy traffic delay." },
      { score: 4, feedback: "Good packaging condition." },
    ],
    failedReasons: ["Customer Not Available", "Address Unreachable"],
    route: {
      pickupAddressLine: "Hinjewadi Phase 1, Pune",
      dropAddressLine: "Wakad, Pune",
      pickupPincode: "411057",
      dropPincode: "411057",
      pickupLat: 18.5913,
      pickupLng: 73.7389,
      dropLat: 18.5987,
      dropLng: 73.7606,
      objectType: "Medical & Healthcare",
    },
  },
];

async function run() {
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { id: "asc" } });
  const customers = await prisma.user.findMany({ where: { role: "CUSTOMER" }, orderBy: { id: "asc" } });
  if (!admin || customers.length === 0) {
    throw new Error("Admin or Customer account missing in database.");
  }

  // Clean prior idempotent seed entries if re-running
  const priorSeeded = await prisma.order.findMany({
    where: { orderNumber: { startsWith: "HIST-ASG-" } },
    select: { id: true },
  });
  if (priorSeeded.length > 0) {
    const ids = priorSeeded.map((o) => o.id);
    await prisma.assignmentHistory.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.trackingHistory.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.reschedule.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.order.deleteMany({ where: { id: { in: ids } } });
  }

  // Ensure existing DELIVERED orders without ratings also get ratings + SLA TrackingHistory
  const existingDelivered = await prisma.order.findMany({
    where: { status: "DELIVERED", assignedAgentId: { not: null } },
    include: { trackingHistory: true },
  });
  for (const ord of existingDelivered) {
    if (ord.customerRating == null) {
      await prisma.order.update({
        where: { id: ord.id },
        data: {
          customerRating: ord.assignedAgentId === 16 ? 5 : 4,
          customerFeedback: "Verified historical delivery.",
          ratedAt: ord.updatedAt,
        },
      });
    }
    const hasAssignedLog = ord.trackingHistory.some((h) => h.status === "ASSIGNED");
    const hasDeliveredLog = ord.trackingHistory.some((h) => h.status === "DELIVERED");
    if (!hasAssignedLog) {
      await prisma.trackingHistory.create({
        data: {
          orderId: ord.id,
          status: "ASSIGNED",
          updatedById: admin.id,
          remarks: "Assigned to delivery partner",
          createdAt: new Date(new Date(ord.createdAt).getTime() + 15 * 60 * 1000),
        },
      });
    }
    if (!hasDeliveredLog) {
      await prisma.trackingHistory.create({
        data: {
          orderId: ord.id,
          status: "DELIVERED",
          updatedById: ord.assignedAgentId,
          remarks: "Package handed over to customer",
          createdAt: new Date(new Date(ord.createdAt).getTime() + 10 * 3600 * 1000),
        },
      });
    }
  }

  const now = Date.now();
  let custIdx = 0;

  for (const scenario of AGENT_SCENARIOS) {
    const agent = await prisma.user.findUnique({
      where: { id: scenario.agentId },
      include: { agentProfile: true },
    });
    if (!agent?.agentProfile) continue;

    // 1. Store current GPS location and set online
    await prisma.agentLocation.upsert({
      where: { agentId: agent.agentProfile.id },
      update: { latitude: scenario.lat, longitude: scenario.lng, lastSeen: new Date(now) },
      create: { agentId: agent.agentProfile.id, latitude: scenario.lat, longitude: scenario.lng, lastSeen: new Date(now) },
    });
    await prisma.agentProfile.update({
      where: { id: agent.agentProfile.id },
      data: { availability: true },
    });

    // 2. Seed historical DELIVERED orders (with ratings & TrackingHistory timestamps)
    for (let i = 0; i < scenario.deliveredDurationsHrs.length; i++) {
      const customer = customers[custIdx % customers.length];
      custIdx++;
      const durationHrs = scenario.deliveredDurationsHrs[i];
      const daysAgo = 3 + i * 2;
      const createdAt = new Date(now - daysAgo * 24 * 3600 * 1000);
      const assignedAt = new Date(createdAt.getTime() + 20 * 60 * 1000);
      const pickedUpAt = new Date(assignedAt.getTime() + 90 * 60 * 1000);
      const deliveredAt = new Date(assignedAt.getTime() + durationHrs * 3600 * 1000);
      const ratingObj = scenario.ratings[i] || { score: 4, feedback: "Good delivery." };

      const order = await prisma.order.create({
        data: {
          orderNumber: `HIST-ASG-${agent.id}-D${i + 1}`,
          customerId: customer.id,
          assignedAgentId: agent.id,
          pickupAddressLine: scenario.route.pickupAddressLine,
          dropAddressLine: scenario.route.dropAddressLine,
          pickupPincode: scenario.route.pickupPincode,
          dropPincode: scenario.route.dropPincode,
          pickupLat: scenario.route.pickupLat,
          pickupLng: scenario.route.pickupLng,
          dropLat: scenario.route.dropLat,
          dropLng: scenario.route.dropLng,
          lengthCm: 28,
          widthCm: 20,
          heightCm: 14,
          actualWeight: 2.5,
          volumetricWeight: 1.57,
          billableWeight: 2.5,
          orderType: "B2C",
          objectType: scenario.route.objectType,
          paymentType: "PREPAID",
          deliveryCharge: 290,
          codCharge: 0,
          totalAmount: 290,
          status: "DELIVERED",
          customerRating: ratingObj.score,
          customerFeedback: ratingObj.feedback,
          ratedAt: new Date(deliveredAt.getTime() + 30 * 60 * 1000),
          createdAt,
          updatedAt: deliveredAt,
        },
      });

      await prisma.trackingHistory.createMany({
        data: [
          { orderId: order.id, status: "PENDING", updatedById: customer.id, remarks: "Order Created", createdAt },
          { orderId: order.id, status: "ASSIGNED", updatedById: admin.id, remarks: `Auto-assigned to ${agent.firstName} ${agent.lastName}`, createdAt: assignedAt },
          { orderId: order.id, status: "PICKED_UP", updatedById: agent.id, remarks: "Parcel picked up from sender", createdAt: pickedUpAt },
          { orderId: order.id, status: "DELIVERED", updatedById: agent.id, remarks: "Delivered to customer", createdAt: deliveredAt },
        ],
      });

      await prisma.assignmentHistory.create({
        data: {
          orderId: order.id,
          agentId: agent.id,
          assignedById: admin.id,
          assignmentMode: "AUTO",
          score: 78.5,
          selectionReasons: ["Historical completed shipment"],
          createdAt: assignedAt,
        },
      });
    }

    // 3. Seed historical FAILED orders
    for (let j = 0; j < scenario.failedReasons.length; j++) {
      const customer = customers[custIdx % customers.length];
      custIdx++;
      const daysAgo = 4 + j * 3;
      const createdAt = new Date(now - daysAgo * 24 * 3600 * 1000);
      const assignedAt = new Date(createdAt.getTime() + 25 * 60 * 1000);
      const failedAt = new Date(assignedAt.getTime() + 6 * 3600 * 1000);

      const order = await prisma.order.create({
        data: {
          orderNumber: `HIST-ASG-${agent.id}-F${j + 1}`,
          customerId: customer.id,
          assignedAgentId: agent.id,
          pickupAddressLine: scenario.route.pickupAddressLine,
          dropAddressLine: scenario.route.dropAddressLine,
          pickupPincode: scenario.route.pickupPincode,
          dropPincode: scenario.route.dropPincode,
          pickupLat: scenario.route.pickupLat,
          pickupLng: scenario.route.pickupLng,
          dropLat: scenario.route.dropLat,
          dropLng: scenario.route.dropLng,
          lengthCm: 24,
          widthCm: 18,
          heightCm: 12,
          actualWeight: 1.8,
          volumetricWeight: 1.04,
          billableWeight: 1.8,
          orderType: "B2C",
          objectType: scenario.route.objectType,
          paymentType: "COD",
          deliveryCharge: 240,
          codCharge: 50,
          totalAmount: 290,
          status: "FAILED",
          createdAt,
          updatedAt: failedAt,
        },
      });

      await prisma.trackingHistory.createMany({
        data: [
          { orderId: order.id, status: "PENDING", updatedById: customer.id, remarks: "Order Created", createdAt },
          { orderId: order.id, status: "ASSIGNED", updatedById: admin.id, remarks: `Assigned to ${agent.firstName} ${agent.lastName}`, createdAt: assignedAt },
          { orderId: order.id, status: "FAILED", updatedById: agent.id, remarks: scenario.failedReasons[j], createdAt: failedAt },
        ],
      });

      await prisma.assignmentHistory.create({
        data: {
          orderId: order.id,
          agentId: agent.id,
          assignedById: admin.id,
          assignmentMode: "MANUAL",
          score: 68.0,
          selectionReasons: ["Historical assignment record"],
          createdAt: assignedAt,
        },
      });
    }
  }

  // Sync sequences cleanly
  for (const t of ["Order", "TrackingHistory", "AssignmentHistory", "AgentLocation"]) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${t}"', 'id'), COALESCE((SELECT MAX(id) FROM "${t}"), 1), EXISTS(SELECT 1 FROM "${t}"))`
    );
  }

  // Print summary of every agent's scored metrics against first PENDING order
  const pendingOrder = await prisma.order.findFirst({ where: { status: "PENDING" }, orderBy: { id: "asc" } });
  const seededAgents = await prisma.user.findMany({
    where: { role: "AGENT", isActive: true },
    include: {
      agentProfile: { include: { location: true } },
      assignedOrders: {
        select: {
          id: true,
          status: true,
          customerRating: true,
          createdAt: true,
          updatedAt: true,
          trackingHistory: { select: { status: true, createdAt: true }, orderBy: { createdAt: "asc" } },
        },
      },
    },
    orderBy: { id: "asc" },
  });

  if (pendingOrder) {
    console.log(`\nEvaluation Preview on Order #${pendingOrder.id} (${pendingOrder.orderNumber}):`);
    for (const a of seededAgents) {
      const ev = evaluateAgentForOrder(pendingOrder, a);
      console.log({
        id: ev.agentId,
        name: `${ev.firstName} ${ev.lastName}`,
        online: ev.availability,
        totalScore: ev.totalScore,
        distanceKm: ev.metrics.distanceKm,
        active: ev.metrics.activeOrdersCount,
        delivered: ev.metrics.deliveredCount,
        failed: ev.metrics.failedCount,
        avgRating: ev.metrics.avgRating,
        ratedCount: ev.metrics.ratedCount,
        onTimePct: ev.metrics.rawOnTimePct,
      });
    }
  }
}

run()
  .then(async () => {
    await prisma.$disconnect();
    console.log("\nAssignment factor historical seeding completed.");
  })
  .catch(async (err) => {
    console.error("Seed error:", err);
    await prisma.$disconnect();
    process.exit(1);
  });
