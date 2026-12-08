import type { Request, Response } from "express";

import {
  getVerseHanaMoods,
  getVerseHanaMoodArtists,
} from "./versehana-catalogue.service.js";

export async function listVerseHanaMoods(
  _req: Request,
  res: Response,
) {
  try {
    const moods = await getVerseHanaMoods();

    return res.status(200).json({
      success: true,
      data: moods,
    });
  } catch (error) {
    console.error("Failed to fetch VerseHana moods:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve moods.",
    });
  }
}

export async function listVerseHanaMoodArtists(
  req: Request,
  res: Response,
) {
  try {
    const slug = req.params.slug;

    if (typeof slug !== "string" || !slug.trim()) {
      return res.status(400).json({
        success: false,
        message: "A valid mood slug is required.",
      });
    }

    const result = await getVerseHanaMoodArtists(slug);

    if (!result) {
      return res.status(404).json({
        success: false,
        message: "Mood not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Failed to fetch VerseHana mood artists:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve artists for this mood.",
    });
  }
}
