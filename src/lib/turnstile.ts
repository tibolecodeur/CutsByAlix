/**
 * Clé de site Cloudflare Turnstile (publique), ou `null` : captcha désactivé (dev, tests).
 * Voir `src/components/Turnstile.tsx` et l'ADR 0016.
 */
export function turnstileSiteKey(): string | null {
  return import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || null;
}
