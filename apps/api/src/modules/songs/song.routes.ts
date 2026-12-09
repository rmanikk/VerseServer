
import { Router } from "express";

import {
  listSongsController,
  getSongBySlugController,
} from "./song.controller.js";

import { getSongPlaybackController } from "./song-playback.controller.js";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";

import {
  listAdminSongsController,
  getAdminSongMetadataOptionsController,
  createAdminSongController,
  createAdminSongAudioUploadController,
  createAdminSongCoverUploadController,
  confirmAdminSongCoverUploadController,
  removeAdminSongCoverController,
  confirmAdminSongAudioUploadController,
  confirmAdminSongAudioUploadAsDraftController,
  bulkPublishAdminSongsController,
  updateAdminSongController,
  archiveAdminSongController,
  restoreAdminSongController,
  permanentlyDeleteAdminSongController,
} from "./song-admin.controller.js";

const router = Router();

// Admin song management routes.
router.get("/admin", requireAdmin, listAdminSongsController);

router.get(
  "/admin/metadata-options",
  requireAdmin,
  getAdminSongMetadataOptionsController,
);

router.post("/admin", requireAdmin, createAdminSongController);

router.post(
  "/admin/audio-upload-urls",
  requireAdmin,
  createAdminSongAudioUploadController,
);

router.post(
  "/admin/cover-upload-urls",
  requireAdmin,
  createAdminSongCoverUploadController,
);

router.post(
  "/admin/cover-confirm",
  requireAdmin,
  confirmAdminSongCoverUploadController,
);

router.delete(
  "/admin/:songId/cover",
  requireAdmin,
  removeAdminSongCoverController,
);

router.post(
  "/admin/audio-assets/:audioAssetId/confirm",
  requireAdmin,
  confirmAdminSongAudioUploadController,
);

router.post(
  "/admin/audio-assets/:audioAssetId/confirm-draft",
  requireAdmin,
  confirmAdminSongAudioUploadAsDraftController,
);

router.post(
  "/admin/bulk-publish",
  requireAdmin,
  bulkPublishAdminSongsController,
);

router.patch(
  "/admin/:songId",
  requireAdmin,
  updateAdminSongController,
);

router.patch(
  "/admin/:songId/archive",
  requireAdmin,
  archiveAdminSongController,
);

router.patch(
  "/admin/:songId/restore",
  requireAdmin,
  restoreAdminSongController,
);

// Permanent deletion is a separate DELETE endpoint.
// The service must enforce that the song is archived.
router.delete(
  "/admin/:songId",
  requireAdmin,
  permanentlyDeleteAdminSongController,
);

// Public catalogue routes.
router.get("/", listSongsController);

// Keep playback before the generic slug route.
router.get("/:slug/playback", getSongPlaybackController);

router.get("/:slug", getSongBySlugController);

export default router;
