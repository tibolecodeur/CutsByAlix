import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as customers from "@/features/admin/customers";
import type { AdminCustomer, AdminCustomerFile } from "@/features/admin/customers";
import { AdminError } from "@/features/admin/data";
import { AdminCustomerPage } from "@/pages/admin/AdminCustomerPage";
import { AdminCustomersPage } from "@/pages/admin/AdminCustomersPage";

/** Clients de l'admin (consigne C), couche données simulée. Coordonnées FICTIVES. */
vi.mock("@/features/admin/customers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/admin/customers")>()),
  getAdminCustomers: vi.fn(),
  getAdminCustomer: vi.fn(),
}));

const ZOE: AdminCustomer = {
  id: "40000000-0000-4000-8000-00000000000a",
  firstName: "Zoé",
  lastName: "Martin",
  email: "zoe@example.test",
  phone: "0639980001",
  createdAt: "2026-12-01T10:00:00Z",
  pastCount: 3,
  upcomingCount: 1,
  cancelledCount: 1,
  lastBookingAt: "2026-12-10T13:00:00Z",
};
const LEO: AdminCustomer = {
  ...ZOE,
  id: "40000000-0000-4000-8000-00000000000b",
  firstName: "Léo",
  lastName: "Durand",
  email: "leo@example.test",
  phone: null,
  pastCount: 0,
  upcomingCount: 0,
  cancelledCount: 0,
  lastBookingAt: null,
};

const FILE: AdminCustomerFile = {
  customer: ZOE,
  bookings: [
    {
      id: "60000000-0000-4000-8000-000000000003",
      startsAt: "2099-01-15T13:00:00Z",
      endsAt: "2099-01-15T14:10:00Z",
      serviceName: "Coupe",
      locationLabel: "Les Ponts-de-Cé",
      status: "confirmed",
      cancelledBy: null,
    },
    {
      id: "60000000-0000-4000-8000-000000000002",
      startsAt: "2026-12-10T13:00:00Z",
      endsAt: "2026-12-10T14:10:00Z",
      serviceName: "Coupe + barbe",
      locationLabel: "Saint-Christophe-du-Bois",
      status: "confirmed",
      cancelledBy: null,
    },
    {
      id: "60000000-0000-4000-8000-000000000001",
      startsAt: "2025-11-02T13:00:00Z",
      endsAt: "2025-11-02T14:10:00Z",
      serviceName: "Coupe",
      locationLabel: "Les Ponts-de-Cé",
      status: "cancelled",
      cancelledBy: "client",
    },
  ],
};

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/admin/clients" element={<AdminCustomersPage />} />
        <Route path="/admin/clients/:id" element={<AdminCustomerPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Aucune page ne doit écrire dans la console (erreur React, donnée client loggée…).
let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];
afterEach(() => {
  for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  for (const spy of consoleSpies) spy.mockRestore();
});

beforeEach(() => {
  consoleSpies = [
    vi.spyOn(console, "error").mockImplementation(() => {}),
    vi.spyOn(console, "warn").mockImplementation(() => {}),
    vi.spyOn(console, "log").mockImplementation(() => {}),
  ];
  vi.mocked(customers.getAdminCustomers).mockReset().mockResolvedValue([LEO, ZOE]);
  vi.mocked(customers.getAdminCustomer).mockReset().mockResolvedValue(FILE);
});

describe("AdminCustomersPage", () => {
  it("liste les clients avec leur résumé, sans téléphone ni e-mail", async () => {
    renderAt("/admin/clients");

    expect(await screen.findByText("2 clients")).toBeVisible();
    const zoe = screen.getByRole("link", { name: "Zoé Martin" });
    expect(zoe).toHaveAttribute("href", `/admin/clients/${ZOE.id}`);
    expect(screen.getByText("3 RDV honorés · dernier le 10 déc. 2026")).toBeVisible();
    expect(screen.getByText("1 RDV à venir")).toBeVisible();
    expect(screen.getByText("Aucun RDV honoré")).toBeVisible();
    expect(screen.queryByText(/example\.test|06 39/)).not.toBeInTheDocument();
  });

  it("recherche sans accents ; aucun résultat : le dit", async () => {
    const user = userEvent.setup();
    renderAt("/admin/clients");

    const search = await screen.findByLabelText("Rechercher");
    await user.type(search, "leo");
    expect(screen.getByRole("link", { name: "Léo Durand" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Zoé Martin" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 résultat");

    await user.clear(search);
    await user.type(search, "personne");
    expect(screen.getByText("Aucun client ne correspond à « personne ».")).toBeVisible();
  });

  it("aucun client : message d'attente, pas de recherche", async () => {
    vi.mocked(customers.getAdminCustomers).mockResolvedValue([]);
    renderAt("/admin/clients");
    expect(await screen.findByText(/dès qu'ils ont créé leur compte/)).toBeVisible();
    expect(screen.queryByLabelText("Rechercher")).not.toBeInTheDocument();
  });

  it("panne : message et Réessayer", async () => {
    const user = userEvent.setup();
    vi.mocked(customers.getAdminCustomers).mockRejectedValueOnce(new AdminError("unknown"));
    renderAt("/admin/clients");
    await user.click(await screen.findByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("link", { name: "Zoé Martin" })).toBeVisible();
  });
});

describe("AdminCustomerPage", () => {
  it("fiche : coordonnées, compteurs, RDV à venir puis historique avec l'année", async () => {
    renderAt(`/admin/clients/${ZOE.id}`);

    expect(await screen.findByRole("heading", { name: "Zoé Martin" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", "tel:0639980001");
    expect(screen.getByRole("link", { name: "E-mail" })).toBeVisible();
    expect(screen.getByText("1 déc. 2026")).toBeVisible();

    const upcoming = screen.getByRole("region", { name: "Rendez-vous à venir" });
    expect(upcoming.querySelectorAll("li")).toHaveLength(1);
    const history = screen.getByRole("region", { name: "Historique" });
    expect(history.querySelectorAll("li")).toHaveLength(2);
    expect(history).toHaveTextContent("2 nov. 2025");
    // Le nom du client n'est pas répété sur chaque carte de sa propre fiche.
    expect(history).not.toHaveTextContent("Zoé Martin");
    expect(
      screen
        .getAllByRole("link")
        .some(
          (l) =>
            l.getAttribute("href") === "/admin/rendez-vous/60000000-0000-4000-8000-000000000001",
        ),
    ).toBe(true);
    expect(document.title).not.toMatch(/Zoé|Martin/);
  });

  it("client sans téléphone : ni Appeler ni SMS, l'e-mail en bouton principal", async () => {
    vi.mocked(customers.getAdminCustomer).mockResolvedValue({ customer: LEO, bookings: [] });
    renderAt(`/admin/clients/${LEO.id}`);
    expect(await screen.findByRole("heading", { name: "Léo Durand" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Appeler" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "SMS" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "E-mail" }).className).toMatch(/bg-orange/);
    expect(screen.getByText("Aucun rendez-vous à venir.")).toBeVisible();
  });

  it("client supprimé : « n'existe plus » ; lien mal formé : « pas valide », sans requête", async () => {
    vi.mocked(customers.getAdminCustomer).mockRejectedValue(new AdminError("not_found"));
    const { unmount } = renderAt(`/admin/clients/${ZOE.id}`);
    expect(await screen.findByText(/Ce client n'existe plus/)).toBeVisible();
    unmount();

    vi.mocked(customers.getAdminCustomer).mockClear();
    renderAt("/admin/clients/pas-un-id");
    expect(screen.getByText(/Ce lien de fiche client n'est pas valide/)).toBeVisible();
    expect(screen.queryByText(/Ce client n'existe plus/)).not.toBeInTheDocument();
    expect(customers.getAdminCustomer).not.toHaveBeenCalled();
  });
});
