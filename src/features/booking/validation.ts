/**
 * Règles SIMPLES des coordonnées (noms, téléphone, e-mail), côté écran, pour guider le client
 * avant l'envoi. La vraie validation est faite par la base (`save_my_profile`, connexion par
 * code) : ces règles en sont une copie.
 */

/**
 * Caractères refusés par `private.is_safe_text` : contrôle, balisage (< > ") et caractères
 * invisibles ou d'inversion de sens. Le signe = est aussi refusé dans les noms.
 */
const UNSAFE_TEXT = /[\p{Cc}<>"\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/u;
const PHONE_PATTERN = /^(0[1-9][0-9]{8}|\+[1-9][0-9]{7,14})$/;
const EMAIL_PATTERN = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/;

/**
 * Même normalisation que la base (private.normalize_phone) : on retire espaces, points, tirets, parenthèses et
 * barres ; 00 devient + ; +33 6… devient 06… Renvoie null si le champ est vide.
 */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s.()/-]/g, "");
  if (compact === "") return null;
  return compact.replace(/^00/, "+").replace(/^\+33([1-9][0-9]{8})$/, "0$1");
}

export function isValidPhone(normalized: string): boolean {
  return PHONE_PATTERN.test(normalized) && !normalized.startsWith("+33");
}

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email === "" ? null : email;
}

export function isValidEmail(normalized: string): boolean {
  return (
    normalized.length <= 254 && !UNSAFE_TEXT.test(normalized) && EMAIL_PATTERN.test(normalized)
  );
}

export function isValidName(raw: string): boolean {
  const name = raw.trim();
  return name.length >= 1 && name.length <= 50 && !UNSAFE_TEXT.test(name) && !name.includes("=");
}

/** Message d'erreur d'un prénom ou d'un nom, ou `undefined` s'il est bon. */
export function nameError(raw: string, missing: string): string | undefined {
  if (raw.trim() === "") return missing;
  if (raw.trim().length > 50) return "50 caractères maximum.";
  if (!isValidName(raw)) return 'Évite les caractères < > " et =.';
  return undefined;
}
