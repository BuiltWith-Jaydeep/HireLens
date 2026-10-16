// /api/files/<key> — the only way to a stored file (phases.md B6). After the
// access check it answers with a link that works for one minute:
//   • a 302 to it (an <img>, a plain link), or
//   • { url } when asked with ?as=json (the app opens it itself, so a refusal
//     can be shown as a message instead of a blank tab).
// ?download=1 saves a resume instead of showing it.
import { Router, type Request, type Response } from "express";
import { actorOf, actorOrNull, optionalAuth, requireAuth } from "../middleware/requireAuth.js";
import { examFileLink } from "../services/exams.js";
import { logoLink, photoLink, resumeLink } from "../services/files.js";

export const filesRouter = Router();

/** The object key: the URL below /api/files, exactly as stored. */
function keyOf(req: Request, folder: string): string {
  const rest = (req.params as { rest?: string[] | string }).rest;
  return `${folder}/${Array.isArray(rest) ? rest.join("/") : (rest ?? "")}`;
}

function answer(req: Request, res: Response, url: string): void {
  if (req.query.as === "json") res.json({ url });
  else res.redirect(302, url);
}

filesRouter.get("/resumes/*rest", requireAuth, async (req: Request, res: Response) => {
  answer(req, res, await resumeLink(actorOf(res), keyOf(req, "resumes"), req.query.download === "1"));
});

// A candidate's profile photo (B19, D4): the same people as their resume, never cached.
filesRouter.get("/photos/*rest", requireAuth, async (req: Request, res: Response) => {
  answer(req, res, await photoLink(actorOf(res), keyOf(req, "photos")));
});

// An imported exam file: the job's owner and its company's admin, always as a download (B14).
filesRouter.get("/exams/*rest", requireAuth, async (req: Request, res: Response) => {
  answer(req, res, await examFileLink(actorOf(res), keyOf(req, "exams")));
});

// The one answer under /api that a browser may keep (B18): a live company's
// logo, as the redirect an <img> follows. Resumes and exam files never are.
filesRouter.get("/logos/*rest", optionalAuth, async (req: Request, res: Response) => {
  const { url, cacheSeconds } = await logoLink(keyOf(req, "logos"), actorOrNull(res));
  if (cacheSeconds > 0 && req.query.as !== "json") {
    res.setHeader("Cache-Control", `private, max-age=${cacheSeconds}`);
  }
  answer(req, res, url);
});
