import { describe, expect, it } from "vitest";
import { validateFileContent } from "@/lib/file-validation";

// Signature PNG + chunk IHDR minimal (file-type exige plus que la seule
// signature pour reconnaître un PNG).
const PNG_HEADER = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0, 0, 0, 13]),
  Buffer.from("IHDR", "ascii"),
  Buffer.alloc(13),
  Buffer.alloc(4),
]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(20).fill(0)]);
const PDF_HEADER = Buffer.from("%PDF-1.4\n%âãÏÓ\n1 0 obj\n<< >>\nendobj\n", "latin1");
const EMPTY_ZIP = Buffer.from([
  0x50, 0x4b, 0x05, 0x06,
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0,
]);

describe("validateFileContent — liste blanche", () => {
  it("rejette une extension hors liste blanche", async () => {
    const result = await validateFileContent("script.exe", PNG_HEADER);
    expect(result.valid).toBe(false);
  });

  it("rejette un fichier sans extension", async () => {
    const result = await validateFileContent("noextension", PNG_HEADER);
    expect(result.valid).toBe(false);
  });
});

describe("validateFileContent — formats binaires (magic bytes)", () => {
  it("accepte un PNG dont le contenu correspond réellement", async () => {
    expect((await validateFileContent("photo.png", PNG_HEADER)).valid).toBe(true);
  });

  it("accepte un JPEG (extension .jpg)", async () => {
    expect((await validateFileContent("photo.jpg", JPEG_HEADER)).valid).toBe(true);
  });

  it("accepte un JPEG avec l'extension .jpeg (alias)", async () => {
    expect((await validateFileContent("photo.jpeg", JPEG_HEADER)).valid).toBe(true);
  });

  it("accepte un PDF valide", async () => {
    expect((await validateFileContent("document.pdf", PDF_HEADER)).valid).toBe(true);
  });

  it("accepte un ZIP valide", async () => {
    expect((await validateFileContent("archive.zip", EMPTY_ZIP)).valid).toBe(true);
  });

  it("rejette un PNG renommé en .pdf (usurpation d'extension)", async () => {
    const result = await validateFileContent("fake.pdf", PNG_HEADER);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("ne correspond pas");
  });

  it("rejette un exécutable renommé en .png", async () => {
    // En-tête MZ (exécutable Windows), pas une signature d'image connue.
    const exeHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00, ...Array(28).fill(0)]);
    const result = await validateFileContent("photo.png", exeHeader);
    expect(result.valid).toBe(false);
  });

  it("rejette un contenu dont le type ne peut pas être déterminé", async () => {
    const random = Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]);
    const result = await validateFileContent("document.pdf", random);
    expect(result.valid).toBe(false);
  });
});

describe("validateFileContent — formats texte (txt/csv)", () => {
  it("accepte un fichier texte simple", async () => {
    const content = Buffer.from("Bonjour,\nCeci est un fichier texte.\n", "utf8");
    expect((await validateFileContent("notes.txt", content)).valid).toBe(true);
  });

  it("accepte un CSV simple", async () => {
    const content = Buffer.from("nom,age\nAlice,30\nBob,25\n", "utf8");
    expect((await validateFileContent("data.csv", content)).valid).toBe(true);
  });

  it("rejette un contenu binaire déguisé en .txt (octet NUL)", async () => {
    const content = Buffer.from([0x74, 0x65, 0x73, 0x74, 0x00, 0x01, 0x02, 0x03]);
    const result = await validateFileContent("fake.txt", content);
    expect(result.valid).toBe(false);
  });

  it("rejette un exécutable déguisé en .csv", async () => {
    const content = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const result = await validateFileContent("fake.csv", content);
    expect(result.valid).toBe(false);
  });
});
