import prisma from "../config/prisma.js";
import bcrypt from "bcrypt";
import generateToken from "../utils/generateToken.js";

export const login = async (req, res) => {
    try {

        const { email, password, latitude, longitude } = req.body;

        // Basic Validation
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        // Find User
        const user = await prisma.user.findUnique({
            where: {
                email
            },
            include: {
                agentProfile: {
                    include: { location: true }
                }
            }
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        // Compare Password
        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        // Capture live GPS location on login for Delivery Agents
        let updatedAgentLocation = user.agentProfile?.location || null;
        let updatedAvailability = user.agentProfile?.availability ?? false;

        if (
            user.role === "AGENT" &&
            user.agentProfile &&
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
                updatedAgentLocation = await prisma.agentLocation.upsert({
                    where: { agentId: user.agentProfile.id },
                    update: { latitude: lat, longitude: lng, lastSeen: now },
                    create: { agentId: user.agentProfile.id, latitude: lat, longitude: lng, lastSeen: now }
                });
                await prisma.agentProfile.update({
                    where: { id: user.agentProfile.id },
                    data: { availability: true }
                });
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

        // Generate JWT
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
                role: user.role,
                ...(user.role === "AGENT" && user.agentProfile
                    ? {
                          agentProfile: {
                              id: user.agentProfile.id,
                              availability: updatedAvailability,
                              location: updatedAgentLocation
                          }
                      }
                    : {})
            }
        });

    } catch (error) {

        console.error(error);

        return res.status(500).json({
            success: false,
            message: "Internal Server Error"
        });

    }
};

export const activateAgent = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        // Find agent or customer user
        const user = await prisma.user.findFirst({
            where: {
                email,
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

        return res.status(200).json({
            success: true,
            message: "Password set successfully! You can now log in."
        });
    } catch (error) {
        console.error(error);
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