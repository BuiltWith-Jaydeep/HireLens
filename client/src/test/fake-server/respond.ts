// Runs a mock function for an MSW handler and answers like the real server:
// the result as JSON, or a thrown ApiError in the server's error body shape
// (phases.md §1 rule 10).

import { HttpResponse } from "msw";
import { ApiError } from "../../lib/api/client";

export async function respond<T>(run: () => T | Promise<T>, status = 200) {
  try {
    const result = await run();
    return result === undefined
      ? new HttpResponse(null, { status: 204 })
      : HttpResponse.json(result as Record<string, unknown>, { status });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const { message, action, code, data } = err;
    return HttpResponse.json({ error: { message, action, code, data } }, { status: err.status });
  }
}
