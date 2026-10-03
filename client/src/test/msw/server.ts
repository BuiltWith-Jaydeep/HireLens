// MSW: answers the client's HTTP calls in tests with the fake server. Started
// in src/test/setup.ts; a request no handler knows fails the test.

import { setupServer } from "msw/node";
import { handlers } from "../fake-server/handlers";

export { API } from "../fake-server/api";

export const server = setupServer(...handlers);
