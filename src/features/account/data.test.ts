import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelMyBooking,
  createMyBooking,
  deleteMyAccount,
  getMyProfile,
  listMyBookings,
  saveMyProfile,
} from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { getSupabaseCustomer } from "@/lib/supabaseCustomer";
import { fakeSupabaseClient, type FakeQueryResult } from "@/test/fakeSupabase";

vi.mock("@/lib/supabaseCustomer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabaseCustomer")>()),
  getSupabaseCustomer: vi.fn(),
}));

function useFake(result: FakeQueryResult) {
  const fake = fakeSupabaseClient(result);
  vi.mocked(getSupabaseCustomer).mockReturnValue(fake.client);
  return fake.calls;
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (caught) {
    return caught instanceof BookingError ? caught.code : "autre";
  }
  return "aucune erreur";
}

const PROFILE_ROW = {
  first_name: "Zoé",
  last_name: "Martin",
  phone: null,
  email: "zoe@example.test",
};
const TOKEN = "7f1c2a9e-3b4d-4e5f-8a6b-9c0d1e2f3a4b";
const BOOKING_ID = "60000000-0000-4000-8000-000000000001";
const INPUT = { serviceId: "s1", startsAt: "2030-01-15T13:00:00Z", locationId: "l1", website: "" };
const RECEIPT_ROW = {
  starts_at: "2030-01-15T13:00:00Z",
  ends_at: "2030-01-15T14:10:00Z",
  service_name: "Coupe",
  location_label: "Les Ponts-de-Cé",
  cancel_token: TOKEN,
};

beforeEach(() => vi.mocked(getSupabaseCustomer).mockReset());

describe("profil", () => {
  it("lit le profil, ou null à la première connexion", async () => {
    const calls = useFake({ data: [PROFILE_ROW], error: null });
    expect(await getMyProfile()).toEqual({
      firstName: "Zoé",
      lastName: "Martin",
      phone: null,
      email: "zoe@example.test",
    });
    expect(calls[0]).toEqual({ method: "rpc", args: ["get_my_profile"] });
    useFake({ data: [], error: null });
    expect(await getMyProfile()).toBeNull();
  });

  it("enregistre le profil : téléphone vide envoyé à null", async () => {
    const calls = useFake({ data: [PROFILE_ROW], error: null });
    await saveMyProfile({ firstName: "Zoé", lastName: "Martin", phone: "  " });
    expect(calls[0]).toEqual({
      method: "rpc",
      args: ["save_my_profile", { p_first_name: "Zoé", p_last_name: "Martin", p_phone: null }],
    });
  });

  it("session expirée : not_signed_in ; réponse inattendue : invalid_response", async () => {
    useFake({ data: null, error: { code: "P0001", message: "not_signed_in" } });
    expect(await codeOf(getMyProfile())).toBe("not_signed_in");
    useFake({ data: [{ autre: 1 }], error: null });
    expect(await codeOf(getMyProfile())).toBe("invalid_response");
    useFake({ data: [], error: null });
    expect(await codeOf(saveMyProfile({ firstName: "a", lastName: "b", phone: "" }))).toBe(
      "invalid_response",
    );
  });
});

describe("réserver avec son compte", () => {
  it("n'envoie QUE le créneau, le honeypot et la clé : l'identité vient de la session", async () => {
    const calls = useFake({
      data: [
        {
          starts_at: "2030-01-15T13:00:00Z",
          ends_at: "2030-01-15T14:10:00Z",
          service_name: "Coupe",
          location_label: "Les Ponts-de-Cé",
          cancel_token: TOKEN,
        },
      ],
      error: null,
    });
    const receipt = await createMyBooking(
      { serviceId: "s1", startsAt: "2030-01-15T13:00:00Z", locationId: "l1", website: "" },
      "cle",
    );
    expect(receipt.cancelToken).toBe(TOKEN);
    expect(calls[0]).toEqual({
      method: "rpc",
      args: [
        "create_my_booking",
        {
          p_service_id: "s1",
          p_starts_at: "2030-01-15T13:00:00Z",
          p_location_id: "l1",
          p_website: null,
          p_request_id: "cle",
        },
      ],
    });
  });

  it("garde les clés d'erreur stables (créneau pris, profil manquant)", async () => {
    useFake({ data: null, error: { code: "P0001", message: "slot_unavailable" } });
    const input = { serviceId: "s1", startsAt: "x", locationId: "l1", website: "" };
    expect(await codeOf(createMyBooking(input, null))).toBe("slot_unavailable");
    useFake({ data: null, error: { code: "P0001", message: "profile_required" } });
    expect(await codeOf(createMyBooking(input, null))).toBe("profile_required");
    useFake({ data: [], error: null });
    expect(await codeOf(createMyBooking(input, null))).toBe("invalid_response");
  });

  it.each([
    "invalid_input",
    "slot_unavailable",
    "too_soon",
    "too_far",
    "limit_reached",
    "rate_limited",
    "request_conflict",
    "not_signed_in",
  ])("traduit l'erreur métier %s de la base", async (code) => {
    useFake({ data: null, error: { code: "P0001", message: code } });
    expect(await codeOf(createMyBooking(INPUT, "cle"))).toBe(code);
  });

  it("classe en « unknown » une erreur réseau, un code non métier ou un message inconnu", async () => {
    useFake({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    expect(await codeOf(createMyBooking(INPUT, "cle"))).toBe("unknown");
    useFake({ data: null, error: { code: "42501", message: "slot_unavailable" } });
    expect(await codeOf(createMyBooking(INPUT, "cle"))).toBe("unknown");
    useFake({ data: null, error: { code: "P0001", message: "autre_chose" } });
    expect(await codeOf(createMyBooking(INPUT, "cle"))).toBe("unknown");
  });

  it.each([
    ["vide", null],
    ["de forme inattendue", { unexpected: true }],
    ["avec deux lignes", [RECEIPT_ROW, RECEIPT_ROW]],
    ["avec un jeton mal formé", [{ ...RECEIPT_ROW, cancel_token: "abc" }]],
  ])("refuse une réponse %s : invalid_response, jamais un faux succès", async (_label, data) => {
    useFake({ data, error: null });
    expect(await codeOf(createMyBooking(INPUT, "cle"))).toBe("invalid_response");
  });

  it("ne recopie jamais le message brut de la base dans l'erreur", async () => {
    useFake({ data: null, error: { code: "XX000", message: `détail interne ${TOKEN}` } });
    const error = await createMyBooking(INPUT, "cle").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BookingError);
    expect((error as Error).message).toBe("unknown");
  });
});

describe("mes RDV", () => {
  it("liste les RDV du compte", async () => {
    useFake({
      data: [
        {
          id: BOOKING_ID,
          starts_at: "2030-01-15T13:00:00Z",
          ends_at: "2030-01-15T14:10:00Z",
          service_name: "Coupe",
          location_label: "Les Ponts-de-Cé",
          status: "confirmed",
          cancelled_by: null,
          can_cancel: true,
        },
      ],
      error: null,
    });
    expect(await listMyBookings()).toEqual([
      {
        id: BOOKING_ID,
        startsAt: "2030-01-15T13:00:00Z",
        endsAt: "2030-01-15T14:10:00Z",
        serviceName: "Coupe",
        locationLabel: "Les Ponts-de-Cé",
        status: "confirmed",
        cancelledBy: null,
        canCancel: true,
      },
    ]);
    useFake({ data: { pas: "une liste" }, error: null });
    expect(await codeOf(listMyBookings())).toBe("invalid_response");
  });

  it("annule par id ; id mal formé : false sans appel ; trop tard : too_late", async () => {
    const calls = useFake({ data: true, error: null });
    expect(await cancelMyBooking(BOOKING_ID)).toBe(true);
    expect(calls[0]).toEqual({ method: "rpc", args: ["cancel_my_booking", { p_id: BOOKING_ID }] });
    expect(await cancelMyBooking("pas-un-uuid")).toBe(false);
    useFake({ data: null, error: { code: "P0001", message: "too_late" } });
    expect(await codeOf(cancelMyBooking(BOOKING_ID))).toBe("too_late");
  });

  it("supprime le compte ; refus si un RDV est à venir", async () => {
    useFake({ data: true, error: null });
    await expect(deleteMyAccount()).resolves.toBeUndefined();
    useFake({ data: null, error: { code: "P0001", message: "upcoming_booking" } });
    expect(await codeOf(deleteMyAccount())).toBe("upcoming_booking");
    useFake({ data: false, error: null });
    expect(await codeOf(deleteMyAccount())).toBe("invalid_response");
  });

  it("config absente : unknown", async () => {
    vi.mocked(getSupabaseCustomer).mockImplementationOnce(() => {
      throw new Error("config");
    });
    expect(await codeOf(listMyBookings())).toBe("unknown");
  });
});
