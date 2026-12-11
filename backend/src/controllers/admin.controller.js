import prisma from "../config/prisma.js";

const ACTIVE_ORDER_STATUSES = ["PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "FAILED"];

export const liveMap = async (req, res) => {
    try {
        const [agents, orders] = await Promise.all([
            prisma.user.findMany({
                where: { role: "AGENT", isActive: true },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    phone: true,
                    agentProfile: {
                        select: {
                            availability: true,
                            vehicleType: true,
                            vehicleNumber: true,
                            location: true
                        }
                    }
                },
                orderBy: { firstName: "asc" }
            }),
            prisma.order.findMany({
                where: { status: { in: ACTIVE_ORDER_STATUSES } },
                select: {
                    id: true,
                    orderNumber: true,
                    status: true,
                    pickupAddressLine: true,
                    dropAddressLine: true,
                    pickupLat: true,
                    pickupLng: true,
                    dropLat: true,
                    dropLng: true,
                    assignedAgentId: true,
                    customer: {
                        select: { id: true, firstName: true, lastName: true, phone: true }
                    }
                },
                orderBy: { createdAt: "desc" },
                take: 300
            })
        ]);

        return res.status(200).json({ success: true, data: { agents, orders } });
    } catch (error) {
        console.error("liveMap error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

export const dashboard = async (req, res) => {

    try {

        const [
            totalOrders,
            pendingOrders,
            deliveredOrders,
            failedOrders,
            totalCustomers,
            totalAgents
        ] = await Promise.all([

            prisma.order.count(),

            prisma.order.count({
                where: {
                    status: "PENDING"
                }
            }),

            prisma.order.count({
                where: {
                    status: "DELIVERED"
                }
            }),

            prisma.order.count({
                where: {
                    status: "FAILED"
                }
            }),

            prisma.user.count({
                where: {
                    role: "CUSTOMER"
                }
            }),

            prisma.user.count({
                where: {
                    role: "AGENT"
                }
            })

        ]);

        res.json({
            success: true,
            data: {
                totalOrders,
                pendingOrders,
                deliveredOrders,
                failedOrders,
                totalCustomers,
                totalAgents
            }
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            message: err.message
        });

    }

};