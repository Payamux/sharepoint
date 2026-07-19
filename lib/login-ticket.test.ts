import { beforeAll, describe, expect, it, vi } from "vitest";
import { signLoginTicket, verifyLoginTicket } from "@/lib/login-ticket";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-auth-secret-not-for-production-use";
});

describe("signLoginTicket / verifyLoginTicket", () => {
  it("round-trip un ticket de vérification 2FA", async () => {
    const ticket = await signLoginTicket({ sub: "user-1", purpose: "totp-verify" });
    const claims = await verifyLoginTicket(ticket);
    expect(claims).toEqual({ sub: "user-1", purpose: "totp-verify", pendingSecret: undefined });
  });

  it("round-trip un ticket de setup avec secret en attente", async () => {
    const ticket = await signLoginTicket({
      sub: "user-1",
      purpose: "totp-setup",
      pendingSecret: "JBSWY3DPEHPK3PXP",
    });
    const claims = await verifyLoginTicket(ticket);
    expect(claims.pendingSecret).toBe("JBSWY3DPEHPK3PXP");
    expect(claims.purpose).toBe("totp-setup");
  });

  it("rejette un ticket altéré", async () => {
    const ticket = await signLoginTicket({ sub: "user-1", purpose: "totp-verify" });
    await expect(verifyLoginTicket(`${ticket.slice(0, -4)}abcd`)).rejects.toThrow();
  });

  it("rejette un ticket expiré", async () => {
    vi.useFakeTimers();
    try {
      const ticket = await signLoginTicket({ sub: "user-1", purpose: "totp-verify" });
      vi.advanceTimersByTime(6 * 60 * 1000);
      await expect(verifyLoginTicket(ticket)).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});
