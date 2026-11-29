import { Router } from "express";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";

import {
  listArtists,
  showArtist,
} from "./artist.controller.js";

import {
  listArtistsAdmin,
  getArtistAdmin,
  createArtistAdmin,
  updateArtistAdmin,
  updateArtistStatusAdmin,
  deleteArtistAdmin,
  createArtistPhotoUploadAdmin,
  confirmArtistPhotoUploadAdmin,
  getArtistPhotoPreviewAdmin,
} from "./artist-admin.controller.js";

const router = Router();

// Admin routes must come before the public /:slug route.
router.get("/admin", requireAdmin, listArtistsAdmin);
router.post("/admin", requireAdmin, createArtistAdmin);

router.post(
  "/admin/photo-upload-urls",
  requireAdmin,
  createArtistPhotoUploadAdmin,
);

router.post(
  "/admin/photo-confirm",
  requireAdmin,
  confirmArtistPhotoUploadAdmin,
);

router.get(
  "/admin/:artistId/photo",
  requireAdmin,
  getArtistPhotoPreviewAdmin,
);

router.get("/admin/:artistId", requireAdmin, getArtistAdmin);
router.patch("/admin/:artistId", requireAdmin, updateArtistAdmin);
router.patch(
  "/admin/:artistId/status",
  requireAdmin,
  updateArtistStatusAdmin,
);
router.delete("/admin/:artistId", requireAdmin, deleteArtistAdmin);

// Existing public routes remain unchanged.
router.get("/", listArtists);
router.get("/:slug", showArtist);

export default router;
