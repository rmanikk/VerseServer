
import { Router } from "express";

import {
  submitArtistApplication,
  createArtistApplicationPhotoUploadUrl,
  confirmArtistApplicationPhoto,
  listArtistApplications,
  showArtistApplication,
  decideArtistApplication,
  showArtistApplicationPhoto,
} from "./artist-application.controller.js";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";
import { requireVerseHanaService } from "../../middleware/versehana-auth.middleware.js";

const router = Router();

// VerseHana backend: submit an artist application.
router.post(
  "/",
  requireVerseHanaService,
  submitArtistApplication,
);

// VerseHana backend: request a signed artist photo upload URL.
router.post(
  "/photo-upload-urls",
  requireVerseHanaService,
  createArtistApplicationPhotoUploadUrl,
);

// VerseHana backend: confirm the uploaded artist photo.
router.post(
  "/:id/photo/confirm",
  requireVerseHanaService,
  confirmArtistApplicationPhoto,
);

router.get(
  "/:id/photo",
  requireAdmin,
  showArtistApplicationPhoto,
);

// VerseServer Admin: list applications.
router.get(
  "/",
  requireAdmin,
  listArtistApplications,
);

// VerseServer Admin: view one application.
router.get(
  "/:id",
  requireAdmin,
  showArtistApplication,
);

// VerseServer Admin: approve or reject an application.
router.patch(
  "/:id/review",
  requireAdmin,
  decideArtistApplication,
);

export default router;
