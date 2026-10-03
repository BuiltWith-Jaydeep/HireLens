// /api/uploads — presign, confirm, discard (phases.md B6). Open to guests
// too: the three signups upload a resume or a logo before an account exists.
import { Router } from "express";
import {
  confirmUploadSchema,
  presignSchema,
  uploadKeySchema,
  type ConfirmUploadInput,
  type PresignInput,
} from "@shared/validation/upload.js";
import { clientIp } from "../lib/rateLimit.js";
import { actorOrNull, optionalAuth } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { confirmUpload, discardUpload, presignUpload } from "../services/uploads.js";

export const uploadsRouter = Router();

uploadsRouter.use(optionalAuth);

uploadsRouter.post("/presign", validate({ body: presignSchema }), async (req, res) => {
  res.json(await presignUpload(req.body as PresignInput, actorOrNull(res), clientIp(req)));
});

uploadsRouter.post("/confirm", validate({ body: confirmUploadSchema }), async (req, res) => {
  res.json(await confirmUpload(req.body as ConfirmUploadInput, actorOrNull(res)));
});

// Idempotent: discarding something already gone is not an error.
uploadsRouter.post("/discard", validate({ body: uploadKeySchema }), async (req, res) => {
  await discardUpload((req.body as { key: string }).key, actorOrNull(res));
  res.status(204).end();
});
