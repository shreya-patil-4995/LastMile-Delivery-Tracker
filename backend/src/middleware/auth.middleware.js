import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import { TtlCache } from "../utils/cache.js";

const authUserCache = new TtlCache(15000, 500);

export const invalidateAuthUserCache = (userId = null) => {
  if (userId) {
    authUserCache.delete(`user:${Number(userId)}`);
  } else {
    authUserCache.clear();
  }
};

export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized. Token missing.",
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await authUserCache.getOrLoad(`user:${decoded.id}`, () =>
      prisma.user.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          isActive: true,
        },
      })
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found.",
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: "User account is inactive.",
      });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }
};
