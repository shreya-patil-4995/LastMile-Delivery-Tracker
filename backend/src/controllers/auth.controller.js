import prisma from "../config/prisma.js";
import bcrypt from "bcrypt";
import generateToken from "../utils/generateToken.js";
import { invalidateAuthUserCache } from "../middleware/auth.middleware.js";

const LOGIN_USER_SELECT = {
    id: true,
    firstName: true,
    lastName: true,
    email: true,
    phone: true,
    password: true,
    role: true,
    isActive: true,
};

export const login = async (req, res) => {
    try {
        const { email, password, latitude, longitude } = req.body;
        const normalizedEmail = String(email || "").trim().toLowerCase();

        if (!normalizedEmail || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        // Fast exact B-tree lookup first; fallback to case-insensitive only if mixed-case stored
        let user = await prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: LOGIN_USER_SELECT,
        });

        if (!user) {
            user = await prisma.user.findFirst({
                where: { email: { equals: normalizedEmail, mode: "insensitive" } },
                select: LOGIN_USER_SELECT,
            });
        }

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        if (!user.isActive) {
            return res.status(403).json({
                success: false,
                message: "Account is deactivated."
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        let agentProfile = null;
        let customerProfile = null;

        if (user.role === "AGENT") {
            agentProfile = await prisma.agentProfile.findUnique({
                where: { userId: user.id },
                include: { location: true }
            });
        } else if (user.role === "CUSTOMER") {
            customerProfile = await prisma.customerProfile.findUnique({
                where: { userId: user.id }
            });
        }

        let updatedAgentLocation = agentProfile?.location || null;
        let updatedAvailability = agentProfile?.availability ?? false;

        if (
            user.role === "AGENT" &&
            agentProfile &&
            latitude !== undefined &&
            latitude !== null &&
            longitude !== undefined &&
            longitude !== null
        ) {
            const lat = Number(latitude);
            const lng = Number(longitude);
            if (
                Number.isFinite(lat) &&
                Number.isFinite(lng) &&
                lat >= -90 &&
                lat <= 90 &&
                lng >= -180 &&
                lng <= 180 &&
                !(lat === 0 && lng === 0)
            ) {
                const now = new Date();
                const [upsertedLoc] = await Promise.all([
                    prisma.agentLocation.upsert({
                        where: { agentId: agentProfile.id },
                        update: { latitude: lat, longitude: lng, lastSeen: now },
                        create: { agentId: agentProfile.id, latitude: lat, longitude: lng, lastSeen: now }
                    }),
                    prisma.agentProfile.update({
                        where: { id: agentProfile.id },
                        data: { availability: true }
                    }),
                ]);
                updatedAgentLocation = upsertedLoc;
                updatedAvailability = true;

                const io = req.app.get("io");
                if (io) {
                    io.emit("agent:location", {
                        agentId: user.id,
                        latitude: lat,
                        longitude: lng,
                        lastSeen: now
                    });
                }
            }
        }

        const token = generateToken(user);

        return res.status(200).json({
            success: true,
            message: "Login successful.",
            token,
            user: {
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                ...(user.role === "CUSTOMER" && customerProfile
                    ? { customerProfile }
                    : {}),
                ...(user.role === "AGENT" && agentProfile
                    ? {
                          agentProfile: {
                              id: agentProfile.id,
                              availability: updatedAvailability,
                              location: updatedAgentLocation
                          }
                      }
                    : {})
            }
        });
    } catch (error) {
        console.error(error);
        const isDbConnErr =
            error?.code === "P1001" ||
            error?.code === "P1002" ||
            error?.code === "P1017" ||
            String(error?.message || "").includes("Can't reach database server");
        if (isDbConnErr) {
            return res.status(503).json({
                success: false,
                message: "Cannot reach Neon PostgreSQL database. Your Wi-Fi DNS is refusing the Neon host — set Wi-Fi IPv4 DNS to 8.8.8.8 / 1.1.1.1 and retry."
            });
        }
        return res.status(500).json({
            success: false,
            message: "Internal Server Error"
        });
    }
};

export const activateAgent = async (req, res) => {
    try {
        const { email, password } = req.body;

        const normalizedEmail = String(email || "").trim().toLowerCase();

        if (!normalizedEmail || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        // Find agent or customer user (case-insensitive)
        const user = await prisma.user.findFirst({
            where: {
                email: {
                    equals: normalizedEmail,
                    mode: "insensitive"
                },
                role: {
                    in: ["AGENT", "CUSTOMER"]
                }
            }
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "No pre-registered account found with this email. Please contact the administrator."
            });
        }

        // Hash the new password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Update user password
        await prisma.user.update({
            where: { id: user.id },
            data: {
                password: hashedPassword
            }
        });
        invalidateAuthUserCache(user.id);

        return res.status(200).json({
            success: true,
            message: "Password set successfully! You can now log in."
        });
    } catch (error) {
        console.error(error);
        const isDbConnErr =
            error?.code === "P1001" ||
            error?.code === "P1002" ||
            error?.code === "P1017" ||
            String(error?.message || "").includes("Can't reach database server");
        if (isDbConnErr) {
            return res.status(503).json({
                success: false,
                message: "Cannot reach Neon PostgreSQL database. Your Wi-Fi DNS is refusing the Neon host — set Wi-Fi IPv4 DNS to 8.8.8.8 / 1.1.1.1 and retry."
            });
        }
        return res.status(500).json({
            success: false,
            message: "Internal Server Error"
        });
    }
};

export const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) {
            return res.status(400).json({
                success: false,
                message: "Current password and new password are required."
            });
        }

        // Fetch user from DB including password field
        const dbUser = await prisma.user.findUnique({
            where: { id: req.user.id }
        });

        // Verify current password
        const isMatch = await bcrypt.compare(currentPassword, dbUser.password);
        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect."
            });
        }

        // Hash new password
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Update password
        await prisma.user.update({
            where: { id: req.user.id },
            data: { password: hashedPassword }
        });
        invalidateAuthUserCache(req.user.id);

        return res.status(200).json({
            success: true,
            message: "Password changed successfully."
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to change password."
        });
    }
};