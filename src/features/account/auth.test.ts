import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CustomerAuthError,
  getCustomerSession,
  requestCode,
  signOut,
  verifyCode,
} from "@/features/account/auth";
import { CUSTOMER_AUTH_STORAGE_KEY, getSupabaseCustomer } from "@/lib/supabaseCustomer";

vi.mock("@/lib/supabaseCustomer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabaseCustomer")>()),
  getSupabaseCustomer: vi.fn(),
}));

const auth = {
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
};

beforeEach(() => {
  for (const fn of Object.values(auth)) fn.mockReset();
  vi.mocked(getSupabaseCustomer).mockReset();
  vi.mocked(getSupabaseCustomer).mockReturnValue({ auth } as never);
});

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (caught) {
    return caught instanceof CustomerAuthError ? caught.code : "autre";
  }
  return "aucune erreur";
}

describe("requestCode", () => {
  it("envoie l'adresse nettoyée, crée le compte au besoin, et transmet le captcha", async () => {
    auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    expect(await requestCode("  Zoe@Example.TEST ", "jeton-captcha")).toBe("zoe@example.test");
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: "zoe@example.test",
      options: { shouldCreateUser: true, captchaToken: "jeton-captcha" },
    });
  });

  it("toujours shouldCreateUser : on ne révèle pas si l'adresse a un compte", async () => {
    auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    await requestCode("zoe@example.test");
    expect(auth.signInWithOtp.mock.calls[0]![0].options).toEqual({ shouldCreateUser: true });
  });

  it("refuse une adresse mal formée sans appeler Supabase", async () => {
    expect(await codeOf(requestCode("pas-une-adresse"))).toBe("invalid_email");
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("traduit les erreurs : trop d'essais, captcha, réseau, config absente", async () => {
    auth.signInWithOtp.mockResolvedValueOnce({
      error: new AuthApiError("rate", 429, "over_email_send_rate_limit"),
    });
    expect(await codeOf(requestCode("zoe@example.test"))).toBe("too_many_attempts");
    auth.signInWithOtp.mockResolvedValueOnce({
      error: new AuthApiError("captcha", 400, "captcha_failed"),
    });
    expect(await codeOf(requestCode("zoe@example.test"))).toBe("captcha");
    auth.signInWithOtp.mockResolvedValueOnce({ error: new AuthRetryableFetchError("off", 0) });
    expect(await codeOf(requestCode("zoe@example.test"))).toBe("network");
    auth.signInWithOtp.mockRejectedValueOnce(new Error("boum"));
    expect(await codeOf(requestCode("zoe@example.test"))).toBe("network");
    vi.mocked(getSupabaseCustomer).mockImplementationOnce(() => {
      throw new Error("config");
    });
    expect(await codeOf(requestCode("zoe@example.test"))).toBe("network");
  });
});

describe("verifyCode", () => {
  it("ouvre la session avec le code (espaces retirés)", async () => {
    auth.verifyOtp.mockResolvedValue({
      data: { user: { id: "u1", email: "zoe@example.test" } },
      error: null,
    });
    expect(await verifyCode("zoe@example.test", "123 456")).toEqual({
      userId: "u1",
      email: "zoe@example.test",
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: "zoe@example.test",
      token: "123456",
      type: "email",
    });
  });

  it("code mal formé : refusé sans appel ; code faux ou expiré : même message", async () => {
    expect(await codeOf(verifyCode("zoe@example.test", "12"))).toBe("invalid_code");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    auth.verifyOtp.mockResolvedValue({
      data: { user: null },
      error: new AuthApiError("expired", 403, "otp_expired"),
    });
    expect(await codeOf(verifyCode("zoe@example.test", "123456"))).toBe("invalid_code");
  });

  it("réponse sans utilisateur : erreur inconnue", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: null });
    expect(await codeOf(verifyCode("zoe@example.test", "123456"))).toBe("unknown");
  });
});

describe("session et déconnexion", () => {
  it("lit la session gardée, ou null", async () => {
    auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: "u1", email: "zoe@example.test" } } },
      error: null,
    });
    expect(await getCustomerSession()).toEqual({ userId: "u1", email: "zoe@example.test" });
    auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    expect(await getCustomerSession()).toBeNull();
    auth.getSession.mockRejectedValueOnce(new Error("boum"));
    expect(await getCustomerSession()).toBeNull();
  });

  it("efface le stockage du compte même si Supabase échoue, sans toucher à l'admin", async () => {
    localStorage.setItem(CUSTOMER_AUTH_STORAGE_KEY, "jeton");
    localStorage.setItem("cutsbyalix-admin-auth", "jeton-admin");
    auth.signOut.mockRejectedValue(new Error("hors ligne"));
    await signOut();
    expect(localStorage.getItem(CUSTOMER_AUTH_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("cutsbyalix-admin-auth")).toBe("jeton-admin");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    localStorage.clear();
  });

  it("efface aussi le récapitulatif de la dernière réservation (lien d'annulation) de l'onglet", async () => {
    sessionStorage.setItem("cutsbyalix:booking-receipt", "{}");
    auth.signOut.mockResolvedValue({ error: null });
    await signOut();
    expect(sessionStorage.getItem("cutsbyalix:booking-receipt")).toBeNull();
  });
});
