/// <reference types="vite/client" />

/**
 * Variables d'environnement lues par le front (`import.meta.env`). Seules celles qui
 * commencent par `VITE_` sont exposées au navigateur, donc PUBLIQUES une fois le site construit.
 * Optionnelles : le site doit afficher un message d'erreur, pas planter, si elles manquent.
 */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  /** Clé publique « anon » uniquement, jamais la clé `service_role`. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Clé PUBLIQUE VAPID des notifications push (la clé privée reste dans l'Edge Function). */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  /**
   * Clé de SITE (publique) de Cloudflare Turnstile, le captcha de la demande de code (ADR 0016).
   * La clé secrète va dans Supabase Auth (dashboard), jamais ici. Vide : pas de captcha (dev).
   */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
