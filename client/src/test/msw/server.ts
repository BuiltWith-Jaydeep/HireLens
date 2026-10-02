// MSW: answers the client's HTTP calls in tests with the fake server. Started
// in src/test/setup.ts; a request no handler knows fails the test.

import { setupServer } from "msw/node";
import { handlers } from "../fake-server/handlers";

/** Same value as `test.env.VITE_API_BASE_URL` in vitest.config.ts. */
export const API = "http://localhost/api";

export const server = setupServer(...handlers);
