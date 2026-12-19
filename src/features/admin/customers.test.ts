import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  filterCustomers,
  getAdminCustomer,
  getAdminCustomers,
  type AdminCustomer,
} from "@/features/admin/customers";
import { AdminError } from "@/features/admin/data";
import type { AdminCustomerRow } from "@/lib/database.types";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: vi.fn() }));

const ZOE_ID = "40000000-0000-4000-8000-00000000000a";

const ZOE_ROW: AdminCustomerRow = {
  id: ZOE_ID,
  first_name: "Zoé",
  last_name: "Martin",
  email: "zoe@example.test",
  phone: "0611111111",
  created_at: "2026-12-01T10:00:00Z",
  past_count: 3,
  upcoming_count: 1,
  cancelled_count: 0,
  last_booking_at: "2026-12-10T13:00:00Z",
};

const LEO_ROW: AdminCustomerRow = {
  ...ZOE_ROW,
  id: "40000000-0000-4000-8000-00000000000b",
  first_name: "Léo",
  last_name: "Durand",
  email: "leo@example.test",
  phone: null,
  past_count: 0,
  upcoming_count: 0,
  last_booking_at: null,
};

const BOOKING_ROW = {
  id: "60000000-0000-4000-8000-000000000001",
  starts_at: "2026-12-10T13:00:00Z",
  ends_at: "2026-12-10T14:10:00Z",
  service_name: "Coupe",
  location_label: "Les Ponts-de-Cé",
  status: "confirmed" as const,
  cancelled_by: null,
};

type Reply = { data: unknown; error: { code?: string; message: string } | null };

/** Client admin simulé : `replies[nom]` répond à `rpc(nom, …)`. Renvoie l'espion `rpc`. */
function mockRpc(replies: Record<string, Reply>) {
  const rpc = vi.fn((name: string) => {
    const promise = Promise.resolve(replies[name]!);
    return Object.assign(promise, { abortSignal: () => promise });
  });
  vi.mocked(getSupabaseAdmin).mockReturnValue({ rpc } as never);
  return rpc;
}

function customer(row: AdminCustomerRow): AdminCustomer {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at,
    pastCount: row.past_count,
    upcomingCount: row.upcoming_count,
    cancelledCount: row.cancelled_count,
    lastBookingAt: row.last_booking_at,
  };
}

beforeEach(() => vi.mocked(getSupabaseAdmin).mockReset());

describe("filterCustomers", () => {
  const list = [customer(ZOE_ROW), customer(LEO_ROW)];

  it("recherche vide : toute la liste", () => {
    expect(filterCustomers(list, "")).toEqual(list);
    expect(filterCustomers(list, "   ")).toEqual(list);
  });

  it("cherche dans le prénom et le nom, sans accents ni majuscules", () => {
    expect(filterCustomers(list, "zoe").map((c) => c.firstName)).toEqual(["Zoé"]);
    expect(filterCustomers(list, "LEO").map((c) => c.firstName)).toEqual(["Léo"]);
    expect(filterCustomers(list, "dur").map((c) => c.firstName)).toEqual(["Léo"]);
    // Prénom puis nom, dans un sens ou dans l'autre.
    expect(filterCustomers(list, "zoé martin")).toHaveLength(1);
    expect(filterCustomers(list, "martin zoe")).toHaveLength(1);
  });

  it("cherche dans l'e-mail et le téléphone (avec ou sans espaces)", () => {
    expect(filterCustomers(list, "leo@")).toHaveLength(1);
    expect(filterCustomers(list, "06 11 11")).toHaveLength(1);
    expect(filterCustomers(list, "0611")).toHaveLength(1);
    // Préfixe international : « +33 6 11 » retrouve « 0611… ».
    expect(filterCustomers(list, "+33 6 11")).toHaveLength(1);
    expect(filterCustomers(list, "+33611")).toHaveLength(1);
    expect(filterCustomers(list, "+33 06 11")).toHaveLength(1);
    // « +33 » seul ou presque : on attend la suite, toute la liste reste affichée.
    expect(filterCustomers(list, "+33")).toEqual(list);
    expect(filterCustomers(list, "+33 6")).toEqual(list);
  });

  it("% et _ ne servent pas de jokers", () => {
    expect(filterCustomers(list, "%")).toEqual([]);
    expect(filterCustomers(list, "_")).toEqual([]);
  });

  it("aucun résultat : liste vide", () => {
    expect(filterCustomers(list, "inconnu")).toEqual([]);
  });
});

describe("getAdminCustomers", () => {
  it("lit la liste des clients dans l'ordre de la base", async () => {
    const rpc = mockRpc({ admin_list_customers: { data: [LEO_ROW, ZOE_ROW], error: null } });
    expect(await getAdminCustomers()).toEqual([customer(LEO_ROW), customer(ZOE_ROW)]);
    expect(rpc).toHaveBeenCalledWith("admin_list_customers");
  });

  it("refus de la base : forbidden ; autre erreur : unknown", async () => {
    mockRpc({
      admin_list_customers: { data: null, error: { code: "42501", message: "forbidden" } },
    });
    await expect(getAdminCustomers()).rejects.toMatchObject({ code: "forbidden" });
    mockRpc({ admin_list_customers: { data: null, error: { message: "boum" } } });
    await expect(getAdminCustomers()).rejects.toMatchObject({ code: "unknown" });
  });
});

describe("getAdminCustomer", () => {
  it("renvoie la fiche et l'historique du client", async () => {
    const rpc = mockRpc({
      admin_get_customer: { data: [ZOE_ROW], error: null },
      admin_get_customer_bookings: { data: [BOOKING_ROW], error: null },
    });
    expect(await getAdminCustomer(ZOE_ID)).toEqual({
      customer: customer(ZOE_ROW),
      bookings: [
        {
          id: BOOKING_ROW.id,
          startsAt: BOOKING_ROW.starts_at,
          endsAt: BOOKING_ROW.ends_at,
          serviceName: "Coupe",
          locationLabel: "Les Ponts-de-Cé",
          status: "confirmed",
          cancelledBy: null,
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("admin_get_customer", { p_customer_id: ZOE_ID });
    expect(rpc).toHaveBeenCalledWith("admin_get_customer_bookings", { p_customer_id: ZOE_ID });
    // La fiche ne charge jamais toute la liste des clients.
    expect(rpc).not.toHaveBeenCalledWith("admin_list_customers");
  });

  it("client inconnu (supprimé entre-temps) ou id mal formé : not_found", async () => {
    mockRpc({
      admin_get_customer: { data: null, error: { code: "P0001", message: "not_found" } },
      admin_get_customer_bookings: { data: [], error: null },
    });
    await expect(getAdminCustomer(ZOE_ID)).rejects.toMatchObject({ code: "not_found" });
    mockRpc({
      admin_get_customer: { data: [], error: null },
      admin_get_customer_bookings: { data: [], error: null },
    });
    await expect(getAdminCustomer(ZOE_ID)).rejects.toEqual(new AdminError("not_found"));
    const rpc = mockRpc({});
    await expect(getAdminCustomer("pas-un-id")).rejects.toMatchObject({ code: "not_found" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("erreur de l'une des deux lectures : rejetée", async () => {
    mockRpc({
      admin_get_customer: { data: [ZOE_ROW], error: null },
      admin_get_customer_bookings: { data: null, error: { code: "42501", message: "forbidden" } },
    });
    await expect(getAdminCustomer(ZOE_ID)).rejects.toMatchObject({ code: "forbidden" });
  });
});
