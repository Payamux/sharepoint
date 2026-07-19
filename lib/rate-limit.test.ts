import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    loginAttempt: {
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import { prisma } from "@/lib/db";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";

const mockedPrisma = prisma as unknown as {
  loginAttempt: {
    count: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

interface KeyState {
  failedCount: number;
  lastAttemptAgoMinutes?: number;
}

/** Configure des comptes d'échecs distincts pour la clé "email:X" et "ip:Y". */
function setupCounts(byIdentifier: Record<string, KeyState>) {
  mockedPrisma.loginAttempt.count.mockImplementation(
    async ({ where: { identifier } }: { where: { identifier: string } }) =>
      byIdentifier[identifier]?.failedCount ?? 0,
  );
  mockedPrisma.loginAttempt.findFirst.mockImplementation(
    async ({ where: { identifier } }: { where: { identifier: string } }) => {
      const state = byIdentifier[identifier];
      if (!state || state.lastAttemptAgoMinutes === undefined) return null;
      return { createdAt: new Date(Date.now() - state.lastAttemptAgoMinutes * 60_000) };
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("checkRateLimit", () => {
  it("autorise quand le nombre d'échecs est sous le seuil", async () => {
    setupCounts({
      "email:alice@example.com": { failedCount: 4, lastAttemptAgoMinutes: 1 },
      "ip:1.2.3.4": { failedCount: 0 },
    });
    const result = await checkRateLimit("alice@example.com", "1.2.3.4");
    expect(result.limited).toBe(false);
  });

  it("bloque au seuil (5 échecs) avec une tentative récente", async () => {
    setupCounts({
      "email:alice@example.com": { failedCount: 5, lastAttemptAgoMinutes: 1 },
      "ip:1.2.3.4": { failedCount: 0 },
    });
    const result = await checkRateLimit("alice@example.com", "1.2.3.4");
    expect(result.limited).toBe(true);
    if (result.limited) {
      // Fenêtre de base : 15 min = 900s, avec 1 min déjà écoulée.
      expect(result.retryAfterSeconds).toBeGreaterThan(800);
      expect(result.retryAfterSeconds).toBeLessThanOrEqual(900);
    }
  });

  it("débloque automatiquement une fois la fenêtre de verrouillage écoulée", async () => {
    setupCounts({
      "email:alice@example.com": { failedCount: 5, lastAttemptAgoMinutes: 16 },
      "ip:1.2.3.4": { failedCount: 0 },
    });
    const result = await checkRateLimit("alice@example.com", "1.2.3.4");
    expect(result.limited).toBe(false);
  });

  it("verrouillage progressif : un deuxième palier d'échecs double la durée de blocage", async () => {
    // 10 échecs = 1 palier d'escalade au-delà du seuil de 5 -> verrouillage
    // de 2x15=30 min. Une tentative vieille de 20 min doit donc rester
    // bloquée (alors qu'avec 5 échecs elle serait déjà débloquée).
    setupCounts({
      "email:alice@example.com": { failedCount: 10, lastAttemptAgoMinutes: 20 },
      "ip:1.2.3.4": { failedCount: 0 },
    });
    const result = await checkRateLimit("alice@example.com", "1.2.3.4");
    expect(result.limited).toBe(true);
  });

  it("bloque aussi via la clé IP même si le compte email est sous le seuil", async () => {
    setupCounts({
      "email:alice@example.com": { failedCount: 0 },
      "ip:1.2.3.4": { failedCount: 5, lastAttemptAgoMinutes: 1 },
    });
    const result = await checkRateLimit("alice@example.com", "1.2.3.4");
    expect(result.limited).toBe(true);
  });

  it("aucune tentative enregistrée -> jamais bloqué", async () => {
    setupCounts({});
    const result = await checkRateLimit("nobody@example.com", "9.9.9.9");
    expect(result.limited).toBe(false);
  });
});

describe("recordAttempt", () => {
  it("enregistre une tentative par email et par IP dans une transaction", async () => {
    mockedPrisma.$transaction.mockResolvedValue(undefined);
    await recordAttempt("alice@example.com", "1.2.3.4", false);
    expect(mockedPrisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
