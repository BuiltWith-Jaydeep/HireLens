-- B15: a person can switch the hiring-event emails off (codes and account emails always go).
ALTER TABLE "User" ADD COLUMN "eventEmails" BOOLEAN NOT NULL DEFAULT true;
