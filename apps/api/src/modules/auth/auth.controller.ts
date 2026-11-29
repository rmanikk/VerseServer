import type { Request, Response } from "express";
import { z } from "zod";

import { prisma } from "../../lib/prisma.js";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";

import {
  createAdminAccessToken,
  hashPassword,
  verifyPassword,
} from "./auth.service.js";

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
});

export async function adminLogin(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Please provide a valid email and password.",
    });
  }

  const email = parsed.data.email.toLowerCase();
  const { password } = parsed.data;

  try {
    const admin = await prisma.admin.findUnique({
      where: { email },
    });

    if (!admin || !admin.isActive) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const passwordIsValid = await verifyPassword(
      admin.passwordHash,
      password,
    );

    if (!passwordIsValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const accessToken = await createAdminAccessToken({
      adminId: admin.id,
      email: admin.email,
    });

    await prisma.admin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    return res.status(200).json({
      success: true,
      message: "Admin login successful.",
      data: {
        accessToken,
        tokenType: "Bearer",
        expiresIn: "15m",
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
        },
      },
    });
  } catch (error) {
    console.error("Admin login failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process admin login.",
    });
  }
}

export async function getAdminProfile(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      admin: req.admin,
    },
  });
}

export async function updateAdminProfile(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  const parsed = updateProfileSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Name must be between 2 and 80 characters.",
    });
  }

  try {
    const admin = await prisma.admin.update({
      where: { id: req.admin.id },
      data: { name: parsed.data.name },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    return res.status(200).json({
      success: true,
      message: "Admin profile updated successfully.",
      data: { admin },
    });
  } catch (error) {
    console.error("Admin profile update failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update admin profile.",
    });
  }
}

export async function changeAdminPassword(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  const parsed = changePasswordSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "New password must be between 12 and 128 characters.",
    });
  }

  try {
    const admin = await prisma.admin.findUnique({
      where: { id: req.admin.id },
      select: {
        id: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!admin || !admin.isActive) {
      return res.status(401).json({
        success: false,
        message: "Admin account is unavailable.",
      });
    }

    const currentPasswordIsValid = await verifyPassword(
      admin.passwordHash,
      parsed.data.currentPassword,
    );

    if (!currentPasswordIsValid) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    const newPasswordHash = await hashPassword(
      parsed.data.newPassword,
    );

    await prisma.admin.update({
      where: { id: admin.id },
      data: { passwordHash: newPasswordHash },
    });

    return res.status(200).json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (error) {
    console.error("Admin password change failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to change admin password.",
    });
  }
}
