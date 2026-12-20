import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  E2E_CODE,
  E2E_PROFILE,
  expect,
  FAKE_CUSTOMER,
  mockCustomerAuth,
  mockRpc,
  rpcError,
  test,
} from "./fixtures.ts";

/**
 * Page /compte (ADR 0016) : connexion par code, profil, RDV à venir et passés, annulation,
 * déconnexion, suppression du compte. Supabase Auth et les RPC `*_my_*` sont SIMULÉS
 * (e2e/fixtures.ts) : aucune vraie base, aucun vrai e-mail.
 */

const HOUR_MS = 3_600_000;

/** Un RDV au format de `list_my_bookings`, dans `inHours` heures. */
function bookingRow(id: string, inHours: number, overrides: Record<string, unknown> = {}) {
  const start = new Date(Math.round((Date.now() + inHours * HOUR_MS) / HOUR_MS) * HOUR_MS);
  return {
    id,
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 70 * 60_000).toISOString(),
    service_name: "Coupe",
    location_label: "Les Ponts-de-Cé",
    status: "confirmed",
    cancelled_by: null,
    can_cancel: true,
    ...overrides,
  };
}

const UPCOMING = bookingRow("e2e00000-0000-4000-8000-0000000000b1", 72);
const PAST = bookingRow("e2e00000-0000-4000-8000-0000000000b2", -240, { can_cancel: false });

async function expectNoAxeViolation(page: Page) {
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
}

test("connexion depuis le menu, première fois : profil, puis compte vide", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const compte = await mockCustomerAuth(page, { profile: null });

  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Navigation principale" });
  // Sur mobile, le menu s'ouvre d'abord.
  const ouvrir = page.getByRole("button", { name: /Ouvrir le menu|Menu/ });
  if (await ouvrir.isVisible()) await ouvrir.click();
  await menu.getByRole("link", { name: "Mon compte" }).click();
  await expect(page).toHaveURL(/\/compte$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mon compte" })).toBeVisible();
  // Page personnelle : jamais indexée.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expectNoAxeViolation(page);

  await page.getByLabel("Ton e-mail").fill(FAKE_CUSTOMER.email);
  await page.getByRole("button", { name: "Recevoir mon code" }).click();
  await page.getByLabel("Code reçu").fill(E2E_CODE);
  await page.getByRole("button", { name: "Valider le code" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Bienvenue !" })).toBeVisible();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByText("Indique ton prénom.")).toBeVisible();
  await expect(page.getByText("Coche la case pour créer ton compte.")).toBeVisible();
  await expectNoAxeViolation(page);
  await page.getByLabel("Prénom").fill("Zoé");
  await page.getByLabel("Nom", { exact: true }).fill("Durand");
  await page.getByRole("checkbox", { name: /J'accepte/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(page.getByText("Aucun rendez-vous à venir.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Réserver un créneau" })).toHaveAttribute(
    "href",
    "/reserver",
  );
  expect(compte.profileSaves).toEqual([
    { p_first_name: "Zoé", p_last_name: "Durand", p_phone: null },
  ]);
  await expectNoAxeViolation(page);
  expect(erreurs).toEqual([]);
});

test("déjà connecté : RDV à venir, historique, agenda, annulation en deux temps", async ({
  page,
}) => {
  const compte = await mockCustomerAuth(page, {
    signedIn: true,
    bookings: [UPCOMING, PAST],
  });
  await page.goto("/compte");

  const aVenir = page.getByRole("region", { name: "Mes rendez-vous à venir" });
  await expect(aVenir.getByRole("listitem")).toHaveCount(1);
  await expect(aVenir.getByRole("button", { name: "Ajouter à mon agenda" })).toBeVisible();
  const historique = page.getByRole("region", { name: "Historique" });
  await expect(historique.getByText("Passé")).toBeVisible();
  const infos = page.getByRole("region", { name: "Mes informations" });
  await expect(infos.getByText("Zoé Durand")).toBeVisible();
  await expect(infos.getByText(E2E_PROFILE.email)).toBeVisible();
  await expectNoAxeViolation(page);

  // Boutons au doigt : 44 px au moins.
  for (const bouton of await page.getByRole("button").all()) {
    if (!(await bouton.isVisible())) continue;
    const hauteur = (await bouton.boundingBox())!.height;
    expect(hauteur, await bouton.innerText()).toBeGreaterThanOrEqual(44);
  }

  await aVenir.getByRole("button", { name: "Annuler ce rendez-vous" }).click();
  await expect(aVenir.getByText(/Annuler ce rendez-vous \? Le créneau sera libéré/)).toBeVisible();
  await aVenir.getByRole("button", { name: "Oui, annuler" }).click();
  await expect.poll(() => compte.cancellations).toEqual([UPCOMING.id]);
});

test("annulation à moins de 24 h refusée par la base : message et Instagram", async ({ page }) => {
  await mockCustomerAuth(page, { signedIn: true, bookings: [UPCOMING] });
  await mockRpc(page, "cancel_my_booking", () => rpcError("too_late"));
  await page.goto("/compte");

  const aVenir = page.getByRole("region", { name: "Mes rendez-vous à venir" });
  await aVenir.getByRole("button", { name: "Annuler ce rendez-vous" }).click();
  await aVenir.getByRole("button", { name: "Oui, annuler" }).click();
  await expect(page.getByRole("alert")).toContainText("l'annulation en ligne n'est plus possible");
});

test("modifier mes informations, puis me déconnecter", async ({ page }) => {
  const compte = await mockCustomerAuth(page, { signedIn: true });
  await page.goto("/compte");

  await page.getByRole("button", { name: "Modifier mes informations" }).click();
  const telephone = page.getByLabel("Téléphone (facultatif)");
  await expect(telephone).toHaveValue(E2E_PROFILE.phone!);
  await telephone.fill("07 11 22 33 44");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("0711223344")).toBeVisible();
  expect(compte.profileSaves).toEqual([
    { p_first_name: "Zoé", p_last_name: "Durand", p_phone: "07 11 22 33 44" },
  ]);

  await page.getByRole("button", { name: "Me déconnecter" }).click();
  await expect(page.getByLabel("Ton e-mail")).toBeVisible();
  // La session n'est plus gardée : recharger ne reconnecte pas.
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("customer"))),
  ).toEqual([]);
  await page.reload();
  await expect(page.getByLabel("Ton e-mail")).toBeVisible();
});

test("supprimer mon compte : refusé avec un RDV à venir, sinon retour à la connexion", async ({
  page,
}) => {
  const compte = await mockCustomerAuth(page, { signedIn: true, bookings: [PAST] });
  let reponse = rpcError("upcoming_booking");
  await mockRpc(page, "delete_my_account", () => {
    compte.deletions += 1;
    return reponse;
  });
  await page.goto("/compte");

  const supprimer = page.getByRole("region", { name: "Supprimer mon compte" });
  await supprimer.getByRole("button", { name: "Supprimer mon compte" }).click();
  await supprimer.getByRole("button", { name: "Oui, supprimer" }).click();
  await expect(supprimer.getByRole("alert")).toContainText("annule-le d'abord");

  reponse = { body: true };
  await supprimer.getByRole("button", { name: "Supprimer mon compte" }).click();
  await supprimer.getByRole("button", { name: "Oui, supprimer" }).click();
  await expect(page.getByLabel("Ton e-mail")).toBeVisible();
  await expect(page.getByText("Ton compte et ton historique ont été supprimés.")).toBeVisible();
  expect(compte.deletions).toBe(2);
});

test("session expirée côté base : retour à la connexion, sans message technique", async ({
  page,
}) => {
  await mockCustomerAuth(page, { signedIn: true });
  await mockRpc(page, "list_my_bookings", () => rpcError("not_signed_in"));
  await page.goto("/compte");
  await expect(page.getByLabel("Ton e-mail")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
