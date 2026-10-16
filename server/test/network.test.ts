// Audit GE-004: the per-address limits count an IPv6 caller per /64 — the block
// one home or phone connection owns — never per raw address. No database.
import { describe, expect, test } from "bun:test";
import { limitKey, network } from "../src/lib/rateLimit.js";

describe("the address a limit counts", () => {
  test("every address inside one IPv6 /64 shares one counter", () => {
    expect(network("2001:db8:abcd:12:1:2:3:4")).toBe("2001:db8:abcd:12::/64");
    expect(network("2001:DB8:ABCD:0012::99")).toBe("2001:db8:abcd:12::/64");
    expect(limitKey.loginIp("2001:db8:abcd:12::1")).toBe(limitKey.loginIp("2001:db8:abcd:12:ffff:ffff:ffff:ffff"));
    expect(network("2001:db8:abcd:13::1")).not.toBe(network("2001:db8:abcd:12::1"));
  });

  test("IPv4 — plain or written as IPv6 — is counted as itself", () => {
    expect(network("10.1.2.3")).toBe("10.1.2.3");
    expect(network("::ffff:10.1.2.3")).toBe("10.1.2.3");
    expect(network("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });
});
