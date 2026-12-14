import prisma from "../config/prisma.js";
import bcrypt from "bcrypt";
import { UserRole } from "@prisma/client";
import { sharedCustomersCache } from "../utils/cache.js";
import { invalidateAuthUserCache } from "../middleware/auth.middleware.js";

const SAFE_CUSTOMER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  customerProfile: true,
};

export const invalidateCustomerCache = (id = null) => {
  sharedCustomersCache.delete("customers:all");
  if (id) {
    sharedCustomersCache.delete(`customer:${Number(id)}`);
  }
};

export const createCustomerService = async (data) => {
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true },
  });

  if (existingUser) {
    throw new Error("Email already exists.");
  }

  const existingPhone = await prisma.user.findUnique({
    where: { phone: data.phone },
    select: { id: true },
  });

  if (existingPhone) {
    throw new Error("Phone number already exists.");
  }

  const rawPassword =
    data.password ||
    Math.random().toString(36).slice(-10) + Math.random().toString(36).slice(-10);
  const hashedPassword = await bcrypt.hash(rawPassword, 10);

  const created = await prisma.user.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: String(data.email || "").trim().toLowerCase(),
      password: hashedPassword,
      phone: data.phone,
      role: UserRole.CUSTOMER,
      customerProfile: {
        create: {
          companyName: data.companyName,
          gstNumber: data.gstNumber,
        },
      },
    },
    select: SAFE_CUSTOMER_SELECT,
  });

  invalidateCustomerCache(created.id);
  return created;
};

export const getAllCustomersService = async () => {
  return sharedCustomersCache.getOrLoad("customers:all", () =>
    prisma.user.findMany({
      where: { role: UserRole.CUSTOMER },
      select: SAFE_CUSTOMER_SELECT,
      orderBy: { createdAt: "desc" },
    })
  );
};

export const getCustomerByIdService = async (id) => {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) return null;

  return sharedCustomersCache.getOrLoad(`customer:${numId}`, () =>
    prisma.user.findUnique({
      where: { id: numId },
      select: SAFE_CUSTOMER_SELECT,
    })
  );
};

export const updateCustomerService = async (id, data) => {
  const numId = Number(id);

  if (data.phone) {
    const existingPhone = await prisma.user.findFirst({
      where: {
        phone: data.phone,
        id: { not: numId },
      },
      select: { id: true },
    });
    if (existingPhone) {
      throw new Error("Phone number already exists.");
    }
  }

  const updated = await prisma.user.update({
    where: { id: numId },
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      customerProfile: {
        upsert: {
          update: {
            companyName: data.companyName,
            gstNumber: data.gstNumber,
          },
          create: {
            companyName: data.companyName || null,
            gstNumber: data.gstNumber || null,
          },
        },
      },
    },
    select: SAFE_CUSTOMER_SELECT,
  });

  invalidateCustomerCache(numId);
  invalidateAuthUserCache(numId);
  return updated;
};

export const deleteCustomerService = async (id) => {
  const numId = Number(id);
  const deleted = await prisma.user.update({
    where: { id: numId },
    data: { isActive: false },
    select: SAFE_CUSTOMER_SELECT,
  });

  invalidateCustomerCache(numId);
  invalidateAuthUserCache(numId);
  return deleted;
};
