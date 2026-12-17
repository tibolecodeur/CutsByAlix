import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddToCalendarButton } from "@/pages/booking/AddToCalendarButton";

const EVENT = {
  startsAt: "2026-12-19T13:00:00Z",
  endsAt: "2026-12-19T14:10:00Z",
  serviceName: "Coupe",
  locationLabel: "Les Ponts-de-Cé",
};

describe("AddToCalendarButton", () => {
  let createdBlobs: Blob[];
  let clickedLinks: HTMLAnchorElement[];

  beforeEach(() => {
    createdBlobs = [];
    clickedLinks = [];
    // jsdom ne sait ni créer d'URL de Blob ni télécharger : on observe ce que le bouton demande.
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      createdBlobs.push(blob as Blob);
      return "blob:http://localhost/fichier";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clickedLinks.push(this);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("télécharge le fichier .ics du RDV et l'annonce", async () => {
    render(<AddToCalendarButton event={EVENT} />);
    expect(screen.getByText(/rappel s'affichera 2 h avant/)).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Ajouter à mon agenda" }));

    expect(clickedLinks).toHaveLength(1);
    expect(clickedLinks[0]!.download).toBe("cutsbyalix-rdv-2026-12-19.ics");
    expect(clickedLinks[0]!.isConnected).toBe(false); // lien temporaire retiré de la page
    expect(createdBlobs[0]!.type).toBe("text/calendar;charset=utf-8");
    expect(await createdBlobs[0]!.text()).toContain("SUMMARY:Coupe – CutsByAlix");
    expect(screen.getByRole("status")).toHaveTextContent(/Fichier prêt/);
  });

  it("si le navigateur refuse, propose une capture d'écran", async () => {
    vi.mocked(URL.createObjectURL).mockImplementation(() => {
      throw new Error("refusé");
    });
    render(<AddToCalendarButton event={EVENT} />);

    await userEvent.click(screen.getByRole("button", { name: "Ajouter à mon agenda" }));

    expect(screen.getByRole("status")).toHaveTextContent(/Ajout impossible/);
  });

  it("dans le navigateur d'Instagram, prévient qu'il peut bloquer l'ajout", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/15E148 Instagram 330.0",
    );
    render(<AddToCalendarButton event={EVENT} />);

    expect(screen.getByText(/navigateur d'Instagram/)).toBeVisible();
  });

  it("ailleurs, pas de message sur Instagram", () => {
    render(<AddToCalendarButton event={EVENT} />);
    expect(screen.queryByText(/navigateur d'Instagram/)).toBeNull();
  });
});
