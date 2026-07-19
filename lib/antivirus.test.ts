import { beforeEach, describe, expect, it, vi } from "vitest";

const { scanStreamMock, initMock } = vi.hoisted(() => {
  const scanStreamMock = vi.fn();
  const initMock = vi.fn().mockResolvedValue({ scanStream: scanStreamMock });
  return { scanStreamMock, initMock };
});

vi.mock("clamscan", () => ({
  default: class FakeNodeClam {
    init = initMock;
  },
}));

import { scanBuffer } from "@/lib/antivirus";

beforeEach(() => {
  scanStreamMock.mockReset();
  delete process.env.ANTIVIRUS_ENABLED;
});

describe("scanBuffer", () => {
  it("désactivé par défaut : accepte sans appeler ClamAV", async () => {
    const result = await scanBuffer(Buffer.from("contenu quelconque"));
    expect(result.clean).toBe(true);
    expect(scanStreamMock).not.toHaveBeenCalled();
  });

  it("détecte un fichier infecté quand activé", async () => {
    process.env.ANTIVIRUS_ENABLED = "true";
    scanStreamMock.mockResolvedValue({
      file: "stream",
      isInfected: true,
      viruses: ["Eicar-Test-Signature"],
    });

    const result = await scanBuffer(Buffer.from("contenu"));
    expect(result.clean).toBe(false);
    expect(result.reason).toContain("Eicar-Test-Signature");
  });

  it("accepte un fichier propre quand activé", async () => {
    process.env.ANTIVIRUS_ENABLED = "true";
    scanStreamMock.mockResolvedValue({ file: "stream", isInfected: false, viruses: [] });

    const result = await scanBuffer(Buffer.from("contenu"));
    expect(result.clean).toBe(true);
  });

  it("échoue fermé (rejette l'upload) si le scan échoue", async () => {
    process.env.ANTIVIRUS_ENABLED = "true";
    scanStreamMock.mockRejectedValue(new Error("connection refused"));

    const result = await scanBuffer(Buffer.from("contenu"));
    expect(result.clean).toBe(false);
    expect(result.reason).toBeTruthy();
  });
});
