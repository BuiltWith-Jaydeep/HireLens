// For adapter-level tests of a switched domain. A switched adapter takes no
// actor: the server reads it from the session cookie. `withActor(fn)` gives a
// test the old shape back — the first argument is the acting user's id, which
// becomes the fake server's session for that call:
//
//   const approve = withActor(approveCompanyRequest);
//   await approve("u-super-1", requestId);

import { db } from "./fake-server/store";
import { setFakeSession } from "./fake-server/session";

export function withActor<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return (actorId: string, ...args: A): Promise<R> => {
    setFakeSession(db.users.find((u) => u.id === actorId) ?? null);
    return fn(...args);
  };
}
