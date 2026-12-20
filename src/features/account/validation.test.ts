import { describe, expect, it } from "vitest";
import { validateProfile, type ProfileForm } from "@/features/account/validation";

const VALID: ProfileForm = { firstName: "Zoé", lastName: "Martin", phone: "", consent: true };

describe("validateProfile", () => {
  it("accepte un profil sans téléphone", () => {
    expect(validateProfile(VALID, true)).toEqual({});
  });

  it("accepte un téléphone écrit avec espaces ou en +33", () => {
    expect(validateProfile({ ...VALID, phone: "06 12 34 56 78" }, true)).toEqual({});
    expect(validateProfile({ ...VALID, phone: "+33 6 12 34 56 78" }, true)).toEqual({});
  });

  it("refuse un prénom ou un nom vide, trop long ou dangereux", () => {
    expect(validateProfile({ ...VALID, firstName: "  " }, true).firstName).toBe(
      "Indique ton prénom.",
    );
    expect(validateProfile({ ...VALID, lastName: "x".repeat(51) }, true).lastName).toBe(
      "50 caractères maximum.",
    );
    expect(validateProfile({ ...VALID, lastName: "<b>" }, true).lastName).toMatch(/Évite/);
  });

  it("refuse un téléphone invalide", () => {
    expect(validateProfile({ ...VALID, phone: "12" }, true).phone).toMatch(/pas valide/);
  });

  it("demande le consentement à la création seulement", () => {
    expect(validateProfile({ ...VALID, consent: false }, true).consent).toMatch(/Coche/);
    expect(validateProfile({ ...VALID, consent: false }, false)).toEqual({});
  });
});
