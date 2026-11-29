import type { Request, Response } from "express";

import {
  getDashboardOverview,
  getDashboardStorage,
} from "./dashboard.service.js";

export async function getDashboardOverviewController(
  _req: Request,
  res: Response,
) {
  try {
    const data = await getDashboardOverview();

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Dashboard overview error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load dashboard overview.",
    });
  }
}

export async function getDashboardStorageController(
  _req: Request,
  res: Response,
) {
  try {
    const data = await getDashboardStorage();

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Dashboard storage error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load storage information.",
    });
  }
}
