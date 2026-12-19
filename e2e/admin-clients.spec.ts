import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  ADMIN_TEST_NOW,
  expect,
  FAKE_ADMIN,
  mockAdminAuth,
  mockRpc,
  rpcError,
  test,
} from "./fixtures.ts";

/**
 * Clients côté admin (consigne C, ADR 0016) : onglet « Clients », recherche, fiche, historique,
 * lien depuis le détail d'un RDV. Supabase SIMULÉ ; horloge fixée au mardi 15 janvier 2030,
 * 10 h à Paris (ADMIN_TEST_NOW). Clients FICTIFS (plage 06 39 98 réservée par l'ARCEP).
 */

const ZOE_ID = "e2e00000-0000-4000-8000-0000000000c1";
const ZOE = {
  id: ZOE_ID,
  first_name: "Zoé",
  last_name: "Martin",
  email: "zoe@example.test",
  phone: "0639980001",
  created_at: "2029-11-02T10:00:00+00:00",
  past_count: 2,
  upcoming_count: 1,
  cancelled_count: 1,
  last_booking_at: "2030-01-08T13:00:00+00:00",
};
const LEO = {
  ...ZOE,
  id: "e2e00000-0000-4000-8000-0000000000c2",
  first_name: "Léo",
  last_name: "Durand",
  email: "leo@example.test",
  phone: null,
  past_count: 0,
  upcoming_count: 0,
  cancelled_count: 0,
  last_booking_at: null,
};
/** RDV de Zoé : jeudi 17 janvier 2030 (à venir), 8 janvier (honoré), 4 déc. 2029 (annulé). */
const RDV_A_VENIR = {
  id: "e2e00000-0000-4000-8000-0000000000d1",
  starts_at: "2030-01-17T13:00:00+00:00",
  ends_at: "2030-01-17T14:10:00+00:00",
  service_name: "Coupe",
  location_label: "Les Ponts-de-Cé",
  status: "confirmed",
  cancelled_by: null,
};
const RDV_PASSE = {
  ...RDV_A_VENIR,
  id: "e2e00000-0000-4000-8000-0000000000d2",
  starts_at: "2030-01-08T13:00:00+00:00",
  ends_at: "2030-01-08T14:10:00+00:00",
  service_name: "Coupe + barbe",
};
const RDV_ANNULE = {
  ...RDV_A_VENIR,
  id: "e2e00000-0000-4000-8000-0000000000d3",
  starts_at: "2029-12-04T13:00:00+00:00",
  ends_at: "2029-12-04T14:10:00+00:00",
  status: "cancelled",
  cancelled_by: "client",
};
/** Ce qui ne doit apparaître dans aucune URL ni dans le titre de la page. */
const DONNEES_CLIENT = /Zo%C3%A9|Zoé|Martin|0639980001|zoe@example|L%C3%A9o|Durand/;

async function ouvrirClients(page: Page) {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  const fiches: unknown[] = [];
  await page.clock.install({ time: ADMIN_TEST_NOW });
  await mockAdminAuth(page);
  await mockRpc(page, "admin_list_customers", () => ({ body: [LEO, ZOE] }));
  // La fiche ne lit que la ligne de son client (jamais toute la liste).
  await mockRpc(page, "admin_get_customer", (args) => {
    const found = [LEO, ZOE].find((c) => c.id === args.p_customer_id);
    return found ? { body: [found] } : rpcError("not_found");
  });
  await mockRpc(page, "admin_get_customer_bookings", (args) => {
    fiches.push(args);
    return { body: args.p_customer_id === ZOE_ID ? [RDV_A_VENIR, RDV_PASSE, RDV_ANNULE] : [] };
  });
  await mockRpc(page, "admin_get_booking", () => ({
    body: [
      {
        ...RDV_PASSE,
        first_name: "Zoé",
        last_name: "Martin",
        phone: ZOE.phone,
        email: ZOE.email,
        customer_id: ZOE_ID,
      },
    ],
  }));

  await page.goto("/admin");
  await page.getByLabel("E-mail").fill(FAKE_ADMIN.email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(FAKE_ADMIN.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page
    .getByRole("navigation", { name: "Navigation admin" })
    .getByRole("link", { name: "Clients" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  return { urls, fiches };
}

async function expectNoAxeViolation(page: Page) {
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
}

test("onglet Clients : liste, recherche, fiche, historique, puis détail d'un RDV", async ({
  page,
}) => {
  const { urls, fiches } = await ouvrirClients(page);

  await expect(page.getByText("2 clients")).toBeVisible();
  // Aucune coordonnée dans la liste : elles ne sont que sur la fiche.
  await expect(page.locator('a[href^="tel:"], a[href^="mailto:"]')).toHaveCount(0);
  await expectNoAxeViolation(page);

  // Onglets de la barre : 6, chacun au moins 44 px de haut.
  const onglets = page.getByRole("navigation", { name: "Navigation admin" }).getByRole("link");
  await expect(onglets).toHaveCount(6);
  for (const onglet of await onglets.all()) {
    expect((await onglet.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  const recherche = page.getByLabel("Rechercher");
  await expect(recherche).toHaveCSS("font-size", "16px");
  await recherche.fill("zoe");
  await expect(page.getByRole("link", { name: "Léo Durand" })).toHaveCount(0);
  await page.getByRole("link", { name: "Zoé Martin" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Fiche client" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zoé Martin" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Appeler" })).toHaveAttribute(
    "href",
    "tel:0639980001",
  );
  const aVenir = page.getByRole("region", { name: "Rendez-vous à venir" });
  await expect(aVenir.getByRole("listitem")).toHaveCount(1);
  const historique = page.getByRole("region", { name: "Historique" });
  await expect(historique.getByRole("listitem")).toHaveCount(2);
  await expect(historique.getByText("Annulé par le client")).toBeVisible();
  await expect(historique).toContainText("4 déc. 2029");
  // Seul l'id technique part, jamais une donnée du client (StrictMode : appel possible 2 fois).
  expect(fiches.length).toBeGreaterThanOrEqual(1);
  expect(fiches.every((f) => JSON.stringify(f) === JSON.stringify({ p_customer_id: ZOE_ID }))).toBe(
    true,
  );
  await expectNoAxeViolation(page);

  // Historique → détail du RDV → retour à la fiche par le lien du client.
  await historique.getByRole("link", { name: /8 janv\. 2030/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Rendez-vous" })).toBeVisible();
  await page.getByRole("link", { name: "Voir la fiche client" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${ZOE_ID}$`));
  await expect(page.getByRole("heading", { name: "Zoé Martin" })).toBeVisible();

  // Client sans téléphone : ni Appeler ni SMS, l'e-mail seul.
  await page.getByRole("link", { name: "← Tous les clients" }).click();
  await page.getByRole("link", { name: "Léo Durand" }).click();
  await expect(page.getByRole("heading", { name: "Léo Durand" })).toBeVisible();
  await expect(page.locator('a[href^="tel:"], a[href^="sms:"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "E-mail" })).toHaveAttribute(
    "href",
    /^mailto:leo@example\.test/,
  );

  // Aucune donnée du client dans une URL ni dans le titre de la page.
  expect(urls.filter((url) => DONNEES_CLIENT.test(url))).toEqual([]);
  expect(await page.title()).not.toMatch(DONNEES_CLIENT);
});

test("fiche d'un client supprimé ou lien abîmé : message clair, retour à la liste", async ({
  page,
}) => {
  await ouvrirClients(page);
  await page.goto("/admin/clients/e2e00000-0000-4000-8000-0000000000ff");
  await expect(page.getByText(/Ce client n'existe plus/)).toBeVisible();
  // Lien abîmé (copié à moitié) : un autre message, pas « supprimé ».
  await page.goto("/admin/clients/pas-un-id");
  await expect(page.getByText(/Ce lien de fiche client n'est pas valide/)).toBeVisible();
  await page.getByRole("link", { name: "← Tous les clients" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
});
