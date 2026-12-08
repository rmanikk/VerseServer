import { Router } from "express";

import { requireVerseHanaService } from "../../middleware/versehana-auth.middleware.js";

import {
  listVerseHanaMoods,
  listVerseHanaMoodArtists,
} from "./versehana-catalogue.controller.js";

const router = Router();

router.use(requireVerseHanaService);

router.get("/moods", listVerseHanaMoods);
router.get("/moods/:slug/artists", listVerseHanaMoodArtists);

export default router;
