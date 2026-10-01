import type { RequestHandler } from "express";
import type { ZodType } from "zod";

/**
 * Parses the given request parts with Zod and replaces them with the parsed
 * (typed, stripped) values. A failure reaches the error handler as a 400.
 */
export function validate(schemas: {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}): RequestHandler {
  return (req, _res, next) => {
    if (schemas.body) req.body = schemas.body.parse(req.body);
    if (schemas.params) req.params = schemas.params.parse(req.params) as typeof req.params;
    // Express 5: req.query is a getter, so it has to be redefined rather than assigned.
    if (schemas.query) {
      Object.defineProperty(req, "query", { value: schemas.query.parse(req.query) });
    }
    next();
  };
}
