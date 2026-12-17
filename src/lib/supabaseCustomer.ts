import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readSupabaseConfig } from "@/lib/supabase";

/**
 * Client Supabase du COMPTE CLIENT (ADR 0016), distinct du client public (`src/lib/supabase.ts`,
 * sans session) et du client admin (`src/lib/supabaseAdmin.ts`).
 *
 * Il garde la session du client dans le localStorage, sous sa propre clé : le client reste
 * connecté d'une visite à l'autre, comme l'admin, sans jamais partager sa session avec elle.
 *
 * Il ne sert QU'AUX fonctions `*_my_*` et à Supabase Auth (code e-mail). La vitrine, les
 * créneaux et le lien d'annulation restent sur le client public : ces fonctions sont réservées
 * au rôle `anon`, qu'un client connecté n'a plus. Seule `src/features/account/` l'utilise.
 */
export const CUSTOMER_AUTH_STORAGE_KEY = "cutsbyalix-customer-auth";

let client: SupabaseClient<Database> | null = null;

/** Le client « compte », ou une `SupabaseConfigError` si une variable manque. */
export function getSupabaseCustomer(): SupabaseClient<Database> {
  if (client) return client;

  const { url, anonKey } = readSupabaseConfig();
  client = createClient<Database>(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Connexion par CODE saisi dans la page : on n'attend jamais de jeton dans l'URL.
      detectSessionInUrl: false,
      storageKey: CUSTOMER_AUTH_STORAGE_KEY,
      storage: globalThis.localStorage,
    },
  });
  return client;
}

/** Oublie le client créé (tests). */
export function resetSupabaseCustomerClient(): void {
  client = null;
}
