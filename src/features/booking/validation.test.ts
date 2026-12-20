import { describe, expect, it } from "vitest";
import {
  isValidEmail,
  isValidName,
  isValidPhone,
  nameError,
  normalizeEmail,
  normalizePhone,
} from "@/features/booking/validation";

describe("normalizePhone (copie de la base)", () => {
  it("retire les séparateurs et convertit +33 et 0033 en 0", () => {
    expect(normalizePhone("06 39.98-00 02")).toBe("0639980002");
    expect(normalizePhone("+33 6 39 98 00 02")).toBe("0639980002");
    expect(normalizePhone("0033639980002")).toBe("0639980002");
    expect(normalizePhone("+32 470 12 34 56")).toBe("+32470123456");
    expect(normalizePhone("   ")).toBeNull();
  });

  it("accepte un numéro français ou international, refuse le reste", () => {
    expect(isValidPhone("0639980002")).toBe(true);
    expect(isValidPhone("+32470123456")).toBe(true);
    expect(isValidPhone("063998000")).toBe(false);
    expect(isValidPhone("+0639980002")).toBe(false);
    expect(isValidPhone("+33612345")).toBe(false);
  });
});

describe("email et noms", () => {
  it("normalise et valide l'email", () => {
    expect(normalizeEmail("  Zoe@Exemple.FR ")).toBe("zoe@exemple.fr");
    expect(normalizeEmail("")).toBeNull();
    expect(isValidEmail("zoe@exemple.fr")).toBe(true);
    expect(isValidEmail("zoe@exemple")).toBe(false);
    expect(isValidEmail('zo"e@exemple.fr')).toBe(false);
  });

  it("refuse balisage, signe = et caractères invisibles dans les noms", () => {
    expect(isValidName("Jean-Étienne")).toBe(true);
    expect(isValidName("<b>Jean</b>")).toBe(false);
    expect(isValidName("=SOMME(A1)")).toBe(false);
    expect(isValidName("Je\u200Ban")).toBe(false);
    expect(isValidName("x".repeat(51))).toBe(false);
  });
});

describe("nameError", () => {
  it("signale un nom manquant, trop long ou avec des caractères refusés", () => {
    expect(nameError("  ", "Indique ton nom.")).toBe("Indique ton nom.");
    expect(nameError("a".repeat(51), "x")).toBe("50 caractères maximum.");
    expect(nameError("<b>", "x")).toBe('Évite les caractères < > " et =.');
    expect(nameError(" Zoé ", "x")).toBeUndefined();
  });
});
