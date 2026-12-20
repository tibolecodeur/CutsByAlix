import { isValidPhone, nameError, normalizePhone } from "@/features/booking/validation";

/**
 * Validation du profil client (ADR 0016), côté écran, pour guider avant l'envoi. La vraie
 * validation est faite par la base (`save_my_profile`), avec les mêmes règles.
 */

export type ProfileForm = {
  firstName: string;
  lastName: string;
  /** Facultatif : vide = pas de téléphone. */
  phone: string;
  /** Consentement RGPD : demandé à la création du profil seulement. */
  consent: boolean;
};

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

/** Erreurs à afficher sous chaque champ ; objet vide si tout est bon. */
export function validateProfile(form: ProfileForm, requireConsent: boolean): ProfileErrors {
  const errors: ProfileErrors = {};
  const firstName = nameError(form.firstName, "Indique ton prénom.");
  const lastName = nameError(form.lastName, "Indique ton nom.");
  if (firstName) errors.firstName = firstName;
  if (lastName) errors.lastName = lastName;

  const phone = normalizePhone(form.phone);
  if (phone !== null && !isValidPhone(phone)) {
    errors.phone = "Ce numéro ne semble pas valide. Exemple : 06 12 34 56 78.";
  }
  if (requireConsent && !form.consent) errors.consent = "Coche la case pour créer ton compte.";
  return errors;
}
