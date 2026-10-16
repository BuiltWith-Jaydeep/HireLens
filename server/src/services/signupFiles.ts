// What a signup nobody finished leaves behind (audit GA-006, owner decision D3):
// when an UNVERIFIED signup is closed or expires, its resume / photo / logo file and
// the rows that point at it go in the same pass — nobody ever proved the
// address, so nothing of theirs is kept.
//
// Two steps, because a storage delete can't be part of a database transaction:
//   1. dropSignupFiles(tx, userId, doomed) — inside the closing transaction:
//      deletes the rows and collects the storage keys into `doomed`;
//   2. removeFiles(doomed) — after the commit: deletes the objects. A failure
//      is logged and never fails the caller (a signup restart must not 500
//      because storage hiccuped); the object is then an orphan.
import type { Db } from "../lib/accounts.js";
import { storage } from "../lib/storage.js";

/**
 * Delete the rows an unverified signup created and collect their storage
 * keys. Does nothing for a person whose email was verified, so a live account
 * can never lose a file through here.
 */
export async function dropSignupFiles(tx: Db, userId: string, doomed: string[]): Promise<void> {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  if (!user || user.emailVerifiedAt) return;

  // A candidate's profile points at the resume, so it goes first — with its
  // photo (B19, D4). A resume an application used is never touched (an
  // unverified person has none).
  const profile = await tx.candidateProfile.findUnique({ where: { userId }, select: { photoKey: true } });
  if (profile?.photoKey) doomed.push(profile.photoKey);
  await tx.candidateProfile.deleteMany({ where: { userId } });
  const resumes = await tx.resume.findMany({
    where: { candidateId: userId, applications: { none: {} } },
    select: { id: true, key: true },
  });
  if (resumes.length > 0) {
    await tx.resume.deleteMany({ where: { id: { in: resumes.map((r) => r.id) } } });
    doomed.push(...resumes.map((r) => r.key));
  }

  // A company registration's logo (the company row itself stays, as a record).
  const companies = await tx.company.findMany({
    where: { adminUserId: userId, logoKey: { not: null } },
    select: { id: true, logoKey: true },
  });
  for (const company of companies) {
    await tx.company.update({ where: { id: company.id }, data: { logoKey: null } });
    doomed.push(company.logoKey!);
  }

  // The upload rows this signup claimed.
  await tx.upload.deleteMany({ where: { ownerId: userId } });
}

/** Delete the collected objects, after the transaction committed. */
export async function removeFiles(keys: string[]): Promise<void> {
  await Promise.all(
    keys.map((key) =>
      storage()
        .delete(key)
        .catch((err: unknown) => {
          console.error(`[signup] a leftover file was not removed: ${err instanceof Error ? err.name : "unknown error"}`);
        })
    )
  );
}
