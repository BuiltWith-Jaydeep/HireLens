import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/browser";
import { scrubEvent, scrubUrl } from "./monitoring";

describe("error reports carry nothing personal (B19 step 8)", () => {
  it("drops query strings and hides emailed-link tokens", () => {
    expect(scrubUrl("https://x.app/email/abc123?ref=mail#top")).toBe("https://x.app/email/<token>");
    expect(scrubUrl("https://x.app/verify-email?token=s3cret&email=a@b.co")).toBe("https://x.app/verify-email");
  });

  it("removes the user and request details and masks emails", () => {
    const event = scrubEvent({
      type: undefined,
      user: { email: "asha@example.com", ip_address: "1.2.3.4" },
      request: { url: "https://x.app/jobs?q=asha@example.com", cookies: { hl_session: "x" }, headers: { a: "b" } },
      message: "failed for asha@example.com",
      exception: { values: [{ type: "Error", value: "no account asha@example.com" }] },
      breadcrumbs: [{ category: "navigation", data: { from: "/email/tok", to: "/login?next=/app" } }],
    } as ErrorEvent);

    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: "https://x.app/jobs" });
    expect(event.message).toBe("failed for <email>");
    expect(event.exception?.values?.[0]?.value).toBe("no account <email>");
    expect(event.breadcrumbs?.[0]?.data).toEqual({ from: "/email/<token>", to: "/login" });
  });
});
