import { describe, expect, it, vi } from "vitest";
import {
  BookingError,
  cancelBooking,
  getAvailableDays,
  getAvailableSlots,
  getBooking,
  getServices,
  isUuid,
} from "@/features/booking/data";
import { getSupabase, SupabaseConfigError } from "@/lib/supabase";
import { fakeSupabaseClient, SERVICE_ROWS, type FakeQueryResult } from "@/test/fakeSupabase";

// Tout passe par Supabase : le client est simulé, aucune requête ne part.
vi.mock("@/lib/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase")>()),
  getSupabase: vi.fn(),
}));

/** Simule la réponse de Supabase ; renvoie la liste des appels faits sur le client. */
function mockSupabase(result: FakeQueryResult) {
  const fake = fakeSupabaseClient(result);
  vi.mocked(getSupabase).mockReturnValue(fake.client);
  return fake.calls;
}

const SERVICE_ID = "10000000-0000-4000-8000-000000000001";
const LOCATION_ID = "20000000-0000-4000-8000-000000000001";
const TOKEN = "7f1c2a9e-3b4d-4e5f-8a6b-9c0d1e2f3a4b";

async function expectBookingError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(BookingError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("getServices", () => {
  it("lit les prestations triées, avec les seules colonnes lisibles par anon, sans filtre active", async () => {
    const calls = mockSupabase({ data: SERVICE_ROWS, error: null });

    expect(await getServices()).toEqual([
      { id: SERVICE_ROWS[0]!.id, name: "Coupe", durationMin: 60, priceLabel: "10 €" },
      { id: SERVICE_ROWS[1]!.id, name: "Coupe + barbe", durationMin: 70, priceLabel: "12 €" },
    ]);
    expect(calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["from", "services"],
      ["select", "id, name, duration_min, price_label"],
      ["order", "sort_order"],
      ["order", "name"],
      ["abortSignal", expect.any(AbortSignal)],
    ]);
  });

  it("renvoie une liste vide s'il n'y a aucune prestation", async () => {
    mockSupabase({ data: [], error: null });
    expect(await getServices()).toEqual([]);
  });

  it("rejette en cas d'erreur réseau ou de base, sans recopier le message d'origine (C-01)", async () => {
    mockSupabase({ data: null, error: { message: 'relation "public.services" does not exist' } });
    const error = await getServices().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BookingError);
    expect(error).toMatchObject({ code: "unknown", message: "unknown" });
  });

  it("rejette sans planter si les variables Supabase manquent", async () => {
    vi.mocked(getSupabase).mockImplementation(() => {
      throw new SupabaseConfigError();
    });
    await expectBookingError(getServices(), "unknown");
  });

  it.each([
    ["vide", null],
    ["de forme inattendue", { unexpected: true }],
    ["avec une ligne incomplète", [{ id: "s1", name: "Coupe" }]],
    ["avec une durée qui n'est pas un nombre", [{ ...SERVICE_ROWS[0], duration_min: "60" }]],
  ])("refuse une réponse %s (C-02) : invalid_response", async (_label, data) => {
    mockSupabase({ data, error: null });
    await expectBookingError(getServices(), "invalid_response");
  });
});

describe("getAvailableDays", () => {
  it("appelle la RPC avec la prestation et convertit chaque jour", async () => {
    const calls = mockSupabase({
      data: [
        { day: "2030-05-20", slot_count: 3 },
        { day: "2030-05-21", slot_count: 1 },
      ],
      error: null,
    });

    expect(await getAvailableDays(SERVICE_ID)).toEqual([
      { day: "2030-05-20", slotCount: 3 },
      { day: "2030-05-21", slotCount: 1 },
    ]);
    expect(calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["rpc", "get_available_days", { p_service_id: SERVICE_ID }],
      ["abortSignal", expect.any(AbortSignal)],
    ]);
  });

  it("renvoie une liste vide quand aucun jour n'a de créneau", async () => {
    mockSupabase({ data: [], error: null });
    expect(await getAvailableDays(SERVICE_ID)).toEqual([]);
  });

  it("rejette une erreur de la base sans recopier son message", async () => {
    mockSupabase({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    const error = await getAvailableDays(SERVICE_ID).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BookingError);
    expect(error).toMatchObject({ code: "unknown", message: "unknown" });
  });

  it("rejette sans planter si les variables Supabase manquent", async () => {
    vi.mocked(getSupabase).mockImplementation(() => {
      throw new SupabaseConfigError();
    });
    await expectBookingError(getAvailableDays(SERVICE_ID), "unknown");
  });

  it.each([
    ["vide", null],
    ["de forme inattendue", { unexpected: true }],
    ["avec un jour mal formé", [{ day: "mardi", slot_count: 1 }]],
    ["avec un jour au format date-heure", [{ day: "2030-05-20T00:00:00Z", slot_count: 1 }]],
    ["avec un compteur nul", [{ day: "2030-05-20", slot_count: 0 }]],
    ["avec un compteur négatif", [{ day: "2030-05-20", slot_count: -1 }]],
    ["avec un compteur décimal", [{ day: "2030-05-20", slot_count: 1.5 }]],
    ["avec un compteur en texte", [{ day: "2030-05-20", slot_count: "2" }]],
  ])("refuse une réponse %s : invalid_response", async (_label, data) => {
    mockSupabase({ data, error: null });
    await expectBookingError(getAvailableDays(SERVICE_ID), "invalid_response");
  });
});

describe("getAvailableSlots", () => {
  it("appelle la RPC avec la prestation et le jour, et convertit chaque créneau", async () => {
    const calls = mockSupabase({
      data: [
        {
          starts_at: "2026-10-20T12:00:00+00:00",
          ends_at: "2026-10-20T13:00:00+00:00",
          location_id: LOCATION_ID,
          location_label: "Les Ponts-de-Cé",
        },
      ],
      error: null,
    });

    expect(await getAvailableSlots(SERVICE_ID, "2026-10-20")).toEqual([
      {
        startsAt: "2026-10-20T12:00:00+00:00",
        endsAt: "2026-10-20T13:00:00+00:00",
        locationId: LOCATION_ID,
        locationLabel: "Les Ponts-de-Cé",
      },
    ]);
    expect(calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["rpc", "get_available_slots", { p_service_id: SERVICE_ID, p_day: "2026-10-20" }],
      ["abortSignal", expect.any(AbortSignal)],
    ]);
  });

  it("renvoie une liste vide quand la base n'a aucun créneau", async () => {
    mockSupabase({ data: [], error: null });
    expect(await getAvailableSlots(SERVICE_ID, "2026-10-20")).toEqual([]);
  });

  it("rejette en cas d'erreur réseau ou de base, sans le message d'origine (l'écran propose « Réessayer »)", async () => {
    mockSupabase({ data: null, error: { message: "JWT expired" } });
    const error = await getAvailableSlots(SERVICE_ID, "2026-10-20").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(BookingError);
    expect(error).toMatchObject({ code: "unknown", message: "unknown" });
  });

  it.each([
    ["vide", null],
    ["de forme inattendue", { unexpected: true }],
    [
      "avec une date illisible",
      [{ starts_at: "mardi", ends_at: "x", location_id: LOCATION_ID, location_label: "Lieu" }],
    ],
  ])("refuse une réponse %s (C-02) : invalid_response", async (_label, data) => {
    mockSupabase({ data, error: null });
    await expectBookingError(getAvailableSlots(SERVICE_ID, "2026-10-20"), "invalid_response");
  });
});

describe("isUuid", () => {
  it("reconnaît un jeton bien formé, quelle que soit la casse", () => {
    expect(isUuid(TOKEN)).toBe(true);
    expect(isUuid(TOKEN.toUpperCase())).toBe(true);
    expect(isUuid("abc")).toBe(false);
    expect(isUuid(`${TOKEN}x`)).toBe(false);
  });
});

describe("getBooking", () => {
  const ROW = {
    status: "confirmed",
    starts_at: "2026-10-20T12:00:00+00:00",
    ends_at: "2026-10-20T13:00:00+00:00",
    service_name: "Coupe",
    location_label: "Les Ponts-de-Cé",
    first_name: "Lucas",
    can_cancel: true,
    cancelled_by: null,
  };

  it("envoie le jeton dans le corps de la RPC et convertit la ligne reçue", async () => {
    const calls = mockSupabase({ data: [ROW], error: null });

    expect(await getBooking(TOKEN)).toEqual({
      status: "confirmed",
      startsAt: "2026-10-20T12:00:00+00:00",
      endsAt: "2026-10-20T13:00:00+00:00",
      serviceName: "Coupe",
      locationLabel: "Les Ponts-de-Cé",
      firstName: "Lucas",
      canCancel: true,
      cancelledBy: null,
    });
    expect(calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["rpc", "get_booking", { p_token: TOKEN }],
      ["abortSignal", expect.any(AbortSignal)],
    ]);
  });

  it("ne renvoie ni adresse, ni téléphone, ni email, ni identifiant", async () => {
    mockSupabase({ data: [ROW], error: null });
    expect(Object.keys((await getBooking(TOKEN))!).sort()).toEqual([
      "canCancel",
      "cancelledBy",
      "endsAt",
      "firstName",
      "locationLabel",
      "serviceName",
      "startsAt",
      "status",
    ]);
  });

  it("renvoie un RDV annulé tel quel, avec qui l'a annulé", async () => {
    mockSupabase({
      data: [{ ...ROW, status: "cancelled", can_cancel: false, cancelled_by: "barber" }],
      error: null,
    });
    expect(await getBooking(TOKEN)).toMatchObject({
      status: "cancelled",
      canCancel: false,
      cancelledBy: "barber",
    });
  });

  it("renvoie null quand la base ne renvoie aucune ligne (inconnu ou expiré)", async () => {
    mockSupabase({ data: [], error: null });
    expect(await getBooking(TOKEN)).toBeNull();
  });

  it("renvoie null pour un jeton mal formé, sans interroger la base", async () => {
    const calls = mockSupabase({ data: [ROW], error: null });
    expect(await getBooking("pas-un-uuid")).toBeNull();
    expect(await getBooking("")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("rejette en cas d'erreur réseau, sans recopier le message d'origine ni le jeton", async () => {
    mockSupabase({ data: null, error: { message: `échec pour ${TOKEN}` } });
    const error = await getBooking(TOKEN).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BookingError);
    expect(error).toMatchObject({ code: "unknown", message: "unknown" });
    expect(JSON.stringify(error) + String(error)).not.toContain(TOKEN);
  });

  it("rejette sans planter si les variables Supabase manquent", async () => {
    vi.mocked(getSupabase).mockImplementation(() => {
      throw new SupabaseConfigError();
    });
    await expectBookingError(getBooking(TOKEN), "unknown");
  });

  it.each([
    ["vide", null],
    ["de forme inattendue (pas « Lien invalide »)", { unexpected: true }],
    ["avec deux lignes", [ROW, ROW]],
    ["avec un statut inconnu", [{ ...ROW, status: "pending" }]],
    ["avec un auteur d'annulation inconnu", [{ ...ROW, cancelled_by: "robot" }]],
  ])("refuse une réponse %s (C-02) : invalid_response", async (_label, data) => {
    mockSupabase({ data, error: null });
    await expectBookingError(getBooking(TOKEN), "invalid_response");
  });
});

describe("cancelBooking", () => {
  it("envoie le jeton à la RPC, sans délai d'abandon, et renvoie true", async () => {
    const calls = mockSupabase({ data: true, error: null });
    expect(await cancelBooking(TOKEN)).toBe(true);
    expect(calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["rpc", "cancel_booking", { p_token: TOKEN }],
    ]);
  });

  it("renvoie false pour un lien inconnu, déjà annulé ou terminé (réponse identique)", async () => {
    mockSupabase({ data: false, error: null });
    expect(await cancelBooking(TOKEN)).toBe(false);
  });

  it("renvoie false pour un jeton mal formé, sans interroger la base", async () => {
    const calls = mockSupabase({ data: true, error: null });
    expect(await cancelBooking("pas-un-uuid")).toBe(false);
    expect(calls).toEqual([]);
  });

  it.each([
    ["vide (null)", null],
    ["vide (chaîne)", ""],
    ["de forme inattendue", { unexpected: true }],
    ["en tableau", [true]],
  ])("refuse une réponse %s (C-02) : invalid_response, jamais « annulé »", async (_label, data) => {
    mockSupabase({ data, error: null });
    await expectBookingError(cancelBooking(TOKEN), "invalid_response");
  });

  it("traduit l'erreur too_late de la base (moins de 24 h avant le RDV)", async () => {
    mockSupabase({ data: null, error: { code: "P0001", message: "too_late" } });
    await expectBookingError(cancelBooking(TOKEN), "too_late");
  });

  it("classe en « unknown » une erreur réseau ou une config manquante, sans le jeton", async () => {
    mockSupabase({
      data: null,
      error: { code: "", message: `TypeError: Failed to fetch ${TOKEN}` },
    });
    const error = await cancelBooking(TOKEN).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "unknown", message: "unknown" });

    vi.mocked(getSupabase).mockImplementation(() => {
      throw new SupabaseConfigError();
    });
    await expectBookingError(cancelBooking(TOKEN), "unknown");
  });
});
