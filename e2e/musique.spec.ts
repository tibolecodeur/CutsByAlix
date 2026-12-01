import { expect, mockStorage, test } from "./fixtures.ts";

/**
 * Musique de fond (tout le site). La lecture réelle dépend des codecs du navigateur de test :
 * on simule `play` (accepté au premier geste seulement, comme Safari et Chrome) pour tester le
 * parcours : démarrage au premier toucher, bouton qui coupe, choix mémorisé, musique qui
 * continue d'une page à l'autre.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let unlocked = false;
    const unlock = () => (unlocked = true);
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    HTMLMediaElement.prototype.play = function () {
      return unlocked
        ? Promise.resolve()
        : Promise.reject(new DOMException("autoplay refusé", "NotAllowedError"));
    };
    HTMLMediaElement.prototype.pause = () => {};
  });
  await mockStorage(page);
});

test("démarre au premier toucher, se coupe au bouton, choix gardé à la visite suivante", async ({
  page,
}) => {
  await page.goto("/");
  const bouton = page.getByRole("button", { name: "Musique de fond" });
  await expect(bouton).toHaveAttribute("aria-pressed", "false");
  const box = (await bouton.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  // Premier geste n'importe où : la musique part.
  await page.locator("main").click({ position: { x: 10, y: 300 } });
  await expect(bouton).toHaveAttribute("aria-pressed", "true");

  // Elle continue sur une autre page (même lecteur).
  await page.goto("/conditions");
  await page.locator("main").click({ position: { x: 10, y: 300 } });
  await expect(page.getByRole("button", { name: "Musique de fond" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Coupée au bouton : reste coupée, même après un rechargement et d'autres touchers.
  await page.getByRole("button", { name: "Musique de fond" }).click();
  await expect(page.getByRole("button", { name: "Musique de fond" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.reload();
  await page.locator("main").click({ position: { x: 10, y: 300 } });
  await expect(page.getByRole("button", { name: "Musique de fond" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("le bouton existe aussi sur la connexion admin", async ({ page }) => {
  await page.goto("/admin/connexion");
  await expect(page.getByRole("button", { name: "Musique de fond" })).toBeVisible();
});
