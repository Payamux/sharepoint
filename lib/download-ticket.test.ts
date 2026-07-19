import { beforeAll, describe, expect, it, vi } from "vitest";
import { signDownloadTicket, verifyDownloadTicket } from "@/lib/download-ticket";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-auth-secret-not-for-production-use";
});

describe("signDownloadTicket / verifyDownloadTicket", () => {
  it("round-trip les informations signées", async () => {
    const ticket = await signDownloadTicket({ userId: "user-1", fileVersionId: "fv-1" });
    const claims = await verifyDownloadTicket(ticket);
    expect(claims).toEqual({ userId: "user-1", fileVersionId: "fv-1" });
  });

  it("rejette un ticket altéré", async () => {
    const ticket = await signDownloadTicket({ userId: "user-1", fileVersionId: "fv-1" });
    const tampered = `${ticket.slice(0, -4)}abcd`;
    await expect(verifyDownloadTicket(tampered)).rejects.toThrow();
  });

  it("rejette un ticket expiré", async () => {
    vi.useFakeTimers();
    try {
      const ticket = await signDownloadTicket({ userId: "user-1", fileVersionId: "fv-1" });
      vi.advanceTimersByTime(61_000);
      await expect(verifyDownloadTicket(ticket)).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejette un JWT signé avec une autre clé (AUTH_SECRET différent)", async () => {
    const ticket = await signDownloadTicket({ userId: "user-1", fileVersionId: "fv-1" });
    process.env.AUTH_SECRET = "a-completely-different-secret-value";
    await expect(verifyDownloadTicket(ticket)).rejects.toThrow();
    process.env.AUTH_SECRET = "test-auth-secret-not-for-production-use";
  });
});
