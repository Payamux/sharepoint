import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPasswordPwned } from "@/lib/password-policy";

function sha1(input: string): { prefix: string; suffix: string } {
  const hash = createHash("sha1").update(input, "utf8").digest("hex").toUpperCase();
  return { prefix: hash.slice(0, 5), suffix: hash.slice(5) };
}

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("isPasswordPwned", () => {
  it("détecte un mot de passe présent dans la réponse HIBP (k-anonymity)", async () => {
    const { suffix } = sha1("known-pwned-password");
    global.fetch = vi.fn(async () =>
      new Response(`${suffix}:12345\nAAAA0000000000000000000000000000000:1`, { status: 200 }),
    ) as unknown as typeof fetch;

    expect(await isPasswordPwned("known-pwned-password")).toBe(true);
  });

  it("n'envoie que le préfixe SHA-1 (5 caractères), jamais le mot de passe en clair", async () => {
    const { prefix } = sha1("some-password-value");
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () => new Response("", { status: 200 }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    await isPasswordPwned("some-password-value");

    const calledUrl = fetchMock.mock.calls[0]?.[0];
    expect(calledUrl).toContain(prefix);
    expect(calledUrl).not.toContain("some-password-value");
  });

  it("renvoie false quand le suffixe n'apparaît pas dans la réponse", async () => {
    global.fetch = vi.fn(async () =>
      new Response("AAAA0000000000000000000000000000000:1", { status: 200 }),
    ) as unknown as typeof fetch;

    expect(await isPasswordPwned("a-clean-unused-password")).toBe(false);
  });

  it("fail-open (renvoie false) si l'API est injoignable", async () => {
    global.fetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    expect(await isPasswordPwned("whatever-password")).toBe(false);
  });

  it("fail-open si l'API répond avec une erreur HTTP", async () => {
    global.fetch = vi.fn(async () => new Response("", { status: 503 })) as unknown as typeof fetch;

    expect(await isPasswordPwned("whatever-password")).toBe(false);
  });
});
