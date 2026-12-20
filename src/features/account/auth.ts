import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";
import { clearReceipt } from "@/features/booking/receiptStorage";
import { isValidEmail, normalizeEmail } from "@/features/booking/validation";
import { CUSTOMER_AUTH_STORAGE_KEY, getSupabaseCustomer } from "@/lib/supabaseCustomer";

/**
 * Connexion du CLIENT (ADR 0016) : pas de mot de passe. Il saisit son e-mail, reçoit un code à
 * 6 chiffres, le saisit : Supabase Auth ouvre la session (et crée le compte la première fois).
 * Les écrans n'importent QUE ces fonctions.
 *
 * Règles de sécurité appliquées ici :
 * - toujours `shouldCreateUser: true` : la réponse est la même pour une adresse connue ou
 *   inconnue, on ne révèle jamais si quelqu'un a un compte ;
 * - un code faux ou expiré donne le même message (`invalid_code`) ;
 * - aucun message brut de Supabase n'est recopié, rien n'est écrit dans la console.
 */

export type CustomerSession = { userId: string; email: string };

/** Longueur du code (config.toml : `otp_length`). */
export const CODE_LENGTH = 6;

export type CustomerAuthErrorCode =
  "invalid_email" | "invalid_code" | "too_many_attempts" | "captcha" | "network" | "unknown";

export class CustomerAuthError extends Error {
  readonly code: CustomerAuthErrorCode;

  constructor(code: CustomerAuthErrorCode) {
    super(code);
    this.name = "CustomerAuthError";
    this.code = code;
  }
}

function client() {
  try {
    return getSupabaseCustomer();
  } catch {
    // Config absente : traitée comme une panne (« réessaie plus tard »).
    throw new CustomerAuthError("network");
  }
}

/** Erreur de Supabase Auth → code stable. */
function toAuthErrorCode(error: AuthError, fallback: CustomerAuthErrorCode): CustomerAuthErrorCode {
  if (isAuthRetryableFetchError(error)) return "network";
  if (error.status === 429 || error.code?.startsWith("over_")) return "too_many_attempts";
  if (error.code === "captcha_failed") return "captcha";
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "invalid_email";
  }
  return fallback;
}

/**
 * Envoie un code à cette adresse. `captchaToken` : jeton Cloudflare Turnstile, obligatoire en
 * production (sans lui, Supabase refuse : `captcha`). Renvoie l'adresse nettoyée, à repasser
 * à `verifyCode`.
 */
export async function requestCode(rawEmail: string, captchaToken?: string): Promise<string> {
  const email = normalizeEmail(rawEmail);
  if (email === null || !isValidEmail(email)) throw new CustomerAuthError("invalid_email");

  let result;
  try {
    result = await client().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, ...(captchaToken ? { captchaToken } : {}) },
    });
  } catch {
    throw new CustomerAuthError("network");
  }
  if (result.error) throw new CustomerAuthError(toAuthErrorCode(result.error, "unknown"));
  return email;
}

/** Vérifie le code reçu ; ouvre la session du client. */
export async function verifyCode(email: string, rawCode: string): Promise<CustomerSession> {
  const code = rawCode.replace(/\s/g, "");
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) throw new CustomerAuthError("invalid_code");

  let result;
  try {
    result = await client().auth.verifyOtp({ email, token: code, type: "email" });
  } catch {
    throw new CustomerAuthError("network");
  }
  if (result.error) throw new CustomerAuthError(toAuthErrorCode(result.error, "invalid_code"));
  const user = result.data.user;
  if (!user) throw new CustomerAuthError("unknown");
  return { userId: user.id, email: user.email ?? email };
}

/**
 * Efface la session de CE navigateur, et son stockage clé par clé (même hors ligne). Efface
 * aussi le récapitulatif de la dernière réservation (avec son lien d'annulation) gardé dans
 * l'onglet : sur un téléphone prêté, la personne suivante ne doit pas le retrouver par
 * « retour ». Ne lève jamais.
 */
export async function signOut(): Promise<void> {
  try {
    await client().auth.signOut({ scope: "local" });
  } catch {
    // Hors ligne ou config absente : le stockage est vidé juste après.
  } finally {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(CUSTOMER_AUTH_STORAGE_KEY)) localStorage.removeItem(key);
      }
    } catch {
      // Stockage refusé : rien n'y a été écrit.
    }
    clearReceipt();
  }
}

/**
 * Session client gardée dans ce navigateur, ou `null`. Lue localement (pas d'appel réseau) :
 * la base vérifie le jeton à chaque appel, une session expirée y est refusée (`not_signed_in`).
 */
export async function getCustomerSession(): Promise<CustomerSession | null> {
  let result;
  try {
    result = await client().auth.getSession();
  } catch {
    return null;
  }
  const user = result.data.session?.user;
  if (result.error || !user) return null;
  return { userId: user.id, email: user.email ?? "" };
}
