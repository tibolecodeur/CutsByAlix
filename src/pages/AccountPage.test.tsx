import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as auth from "@/features/account/auth";
import * as accountData from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { AccountPage } from "@/pages/AccountPage";

/**
 * Page /compte (ADR 0016). Connexion et données du compte simulées : aucune requête ne part.
 * On garde les vraies classes d'erreur et les constantes des modules.
 */
vi.mock("@/features/account/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/account/auth")>();
  return {
    ...original,
    getCustomerSession: vi.fn(),
    requestCode: vi.fn(),
    verifyCode: vi.fn(),
    signOut: vi.fn(),
  };
});
vi.mock("@/features/account/data", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/account/data")>();
  return {
    ...original,
    getMyProfile: vi.fn(),
    saveMyProfile: vi.fn(),
    listMyBookings: vi.fn(),
    cancelMyBooking: vi.fn(),
    deleteMyAccount: vi.fn(),
  };
});

const SESSION = { userId: "u1", email: "zoe@example.test" };
const PROFILE = { firstName: "Zoé", lastName: "Martin", phone: null, email: SESSION.email };

const UPCOMING: accountData.MyBooking = {
  id: "60000000-0000-4000-8000-000000000001",
  startsAt: "2099-01-15T13:00:00Z",
  endsAt: "2099-01-15T14:10:00Z",
  serviceName: "Coupe",
  locationLabel: "Les Ponts-de-Cé",
  status: "confirmed",
  cancelledBy: null,
  canCancel: true,
};
const PAST: accountData.MyBooking = {
  ...UPCOMING,
  id: "60000000-0000-4000-8000-000000000002",
  startsAt: "2020-01-15T13:00:00Z",
  endsAt: "2020-01-15T14:10:00Z",
  canCancel: false,
};
const CANCELLED_BY_ALIX: accountData.MyBooking = {
  ...UPCOMING,
  id: "60000000-0000-4000-8000-000000000003",
  status: "cancelled",
  cancelledBy: "barber",
  canCancel: false,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/compte"]}>
      <AccountPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.mocked(auth.getCustomerSession).mockReset().mockResolvedValue(SESSION);
  vi.mocked(auth.requestCode).mockReset();
  vi.mocked(auth.verifyCode).mockReset();
  vi.mocked(auth.signOut).mockReset().mockResolvedValue();
  vi.mocked(accountData.getMyProfile).mockReset().mockResolvedValue(PROFILE);
  vi.mocked(accountData.saveMyProfile).mockReset();
  vi.mocked(accountData.listMyBookings)
    .mockReset()
    .mockResolvedValue([CANCELLED_BY_ALIX, UPCOMING, PAST]);
  vi.mocked(accountData.cancelMyBooking).mockReset();
  vi.mocked(accountData.deleteMyAccount).mockReset();
});

describe("connexion par code", () => {
  beforeEach(() => vi.mocked(auth.getCustomerSession).mockResolvedValue(null));

  it("e-mail puis code : ouvre le compte", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode).mockResolvedValue("zoe@example.test");
    vi.mocked(auth.verifyCode).mockResolvedValue(SESSION);
    renderPage();

    await user.type(await screen.findByLabelText("Ton e-mail"), "Zoe@Example.test");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    expect(auth.requestCode).toHaveBeenCalledWith("Zoe@Example.test", undefined);

    expect(await screen.findByRole("status")).toHaveTextContent("zoe@example.test");
    // Seuls les chiffres sont gardés, 6 au plus.
    await user.type(screen.getByLabelText("Code reçu"), "12 34-567");
    expect(screen.getByLabelText("Code reçu")).toHaveValue("123456");
    expect(screen.getByLabelText("Code reçu")).toHaveAttribute("autocomplete", "one-time-code");
    await user.click(screen.getByRole("button", { name: "Valider le code" }));

    expect(auth.verifyCode).toHaveBeenCalledWith("zoe@example.test", "123456");
    expect(
      await screen.findByRole("heading", { name: "Mes rendez-vous à venir" }),
    ).toBeInTheDocument();
  });

  it("e-mail invalide : message sous le champ, focus remis dessus", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode).mockRejectedValue(new auth.CustomerAuthError("invalid_email"));
    renderPage();

    const field = await screen.findByLabelText("Ton e-mail");
    await user.type(field, "pas-un-email");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));

    expect(await screen.findByText(/ne semble pas valide/)).toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  it("trop d'essais : message général, sans révéler si le compte existe", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode).mockRejectedValue(new auth.CustomerAuthError("too_many_attempts"));
    renderPage();

    await user.type(await screen.findByLabelText("Ton e-mail"), "zoe@example.test");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    expect(await screen.findByText(/Trop d'essais/)).toBeInTheDocument();
  });

  it("code faux : message, on reste sur le code ; « Changer d'e-mail » revient en arrière", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode).mockResolvedValue("zoe@example.test");
    vi.mocked(auth.verifyCode).mockRejectedValue(new auth.CustomerAuthError("invalid_code"));
    renderPage();

    await user.type(await screen.findByLabelText("Ton e-mail"), "zoe@example.test");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    await user.type(await screen.findByLabelText("Code reçu"), "000000");
    await user.click(screen.getByRole("button", { name: "Valider le code" }));

    expect(await screen.findByText(/Ce code est faux ou a expiré/)).toBeInTheDocument();
    expect(screen.getByLabelText("Code reçu")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Changer d'e-mail ou renvoyer" }));
    expect(screen.getByLabelText("Ton e-mail")).toHaveValue("zoe@example.test");
  });
});

describe("compte connecté", () => {
  it("affiche le prochain RDV, l'historique et mes informations", async () => {
    renderPage();

    const upcoming = await screen.findByRole("region", { name: "Mes rendez-vous à venir" });
    expect(within(upcoming).getAllByRole("listitem")).toHaveLength(1);
    expect(within(upcoming).getByText("Les Ponts-de-Cé")).toBeInTheDocument();
    expect(
      within(upcoming).getByRole("button", { name: /Ajouter à mon agenda/ }),
    ).toBeInTheDocument();

    const history = screen.getByRole("region", { name: "Historique" });
    expect(within(history).getByText("Annulé par Alix")).toBeInTheDocument();
    expect(within(history).getByText("Passé")).toBeInTheDocument();

    const info = screen.getByRole("region", { name: "Mes informations" });
    expect(within(info).getByText("Zoé Martin")).toBeInTheDocument();
    expect(within(info).getByText("Non renseigné")).toBeInTheDocument();
  });

  it("sans RDV : le dit, et propose de réserver", async () => {
    vi.mocked(accountData.listMyBookings).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Aucun rendez-vous à venir.")).toBeInTheDocument();
    expect(screen.getByText("Aucun rendez-vous passé pour l'instant.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Réserver un créneau" })).toHaveAttribute(
      "href",
      "/reserver",
    );
  });

  it("première connexion : profil à compléter, consentement obligatoire", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.getMyProfile).mockResolvedValueOnce(null);
    vi.mocked(accountData.saveMyProfile).mockResolvedValue(PROFILE);
    renderPage();

    await user.type(await screen.findByLabelText("Prénom"), "Zoé");
    await user.type(screen.getByLabelText("Nom"), "Martin");
    await user.click(screen.getByRole("button", { name: "Créer mon compte" }));
    expect(await screen.findByText("Coche la case pour créer ton compte.")).toBeInTheDocument();
    expect(accountData.saveMyProfile).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Créer mon compte" }));
    expect(accountData.saveMyProfile).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: "Zoé", lastName: "Martin", phone: "" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Mes rendez-vous à venir" }),
    ).toBeInTheDocument();
  });

  it("modifie mes informations", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.saveMyProfile).mockResolvedValue({ ...PROFILE, phone: "0612345678" });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Modifier mes informations" }));
    expect(screen.getByLabelText("Prénom")).toHaveFocus();
    // En modification, pas de case de consentement (déjà donné).
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Téléphone (facultatif)"), "06 12 34 56 78");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(accountData.saveMyProfile).toHaveBeenCalledWith(
      expect.objectContaining({ phone: "06 12 34 56 78" }),
    );
    expect(
      await screen.findByRole("button", { name: "Modifier mes informations" }),
    ).toBeInTheDocument();
    expect(accountData.getMyProfile).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Modifier mes informations" })).toHaveFocus();
  });

  it("annule un RDV en deux temps, puis relit la liste", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.cancelMyBooking).mockResolvedValue(true);
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Annuler ce rendez-vous" }));
    expect(accountData.cancelMyBooking).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Garder mon rendez-vous" }));
    await user.click(screen.getByRole("button", { name: "Annuler ce rendez-vous" }));
    await user.click(screen.getByRole("button", { name: "Oui, annuler" }));

    expect(accountData.cancelMyBooking).toHaveBeenCalledWith(UPCOMING.id);
    await vi.waitFor(() => expect(accountData.listMyBookings).toHaveBeenCalledTimes(2));
  });

  it("le focus suit la question d'annulation, puis revient sur le bouton", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Annuler ce rendez-vous" }));
    expect(screen.getByText(/Annuler ce rendez-vous \? Le créneau sera libéré/)).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Garder mon rendez-vous" }));
    expect(screen.getByRole("button", { name: "Annuler ce rendez-vous" })).toHaveFocus();
  });

  it("après la connexion, le focus va sur le premier titre du compte", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.getCustomerSession).mockResolvedValue(null);
    vi.mocked(auth.requestCode).mockResolvedValue("zoe@example.test");
    vi.mocked(auth.verifyCode).mockResolvedValue(SESSION);
    renderPage();

    await user.type(await screen.findByLabelText("Ton e-mail"), "zoe@example.test");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    // Nouvel écran : le focus est sur le champ du code.
    expect(await screen.findByLabelText("Code reçu")).toHaveFocus();
    await user.type(screen.getByLabelText("Code reçu"), "123456");
    await user.click(screen.getByRole("button", { name: "Valider le code" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("heading", { name: "Mes rendez-vous à venir" })).toHaveFocus(),
    );
  });

  it("annulation trop tardive : le dit et renvoie vers Alix", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.cancelMyBooking).mockRejectedValue(new BookingError("too_late"));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Annuler ce rendez-vous" }));
    await user.click(screen.getByRole("button", { name: "Oui, annuler" }));
    expect(
      await screen.findByText(/l'annulation en ligne n'est plus possible/),
    ).toBeInTheDocument();
  });

  it("RDV à moins de 24 h : pas de bouton d'annulation, lien Instagram", async () => {
    vi.mocked(accountData.listMyBookings).mockResolvedValue([{ ...UPCOMING, canCancel: false }]);
    renderPage();

    const upcoming = await screen.findByRole("region", { name: "Mes rendez-vous à venir" });
    expect(within(upcoming).queryByRole("button", { name: "Annuler ce rendez-vous" })).toBeNull();
    expect(within(upcoming).getByRole("link", { name: /Instagram/ })).toBeInTheDocument();
  });

  it("me déconnecter : retour à la connexion", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Me déconnecter" }));
    expect(auth.signOut).toHaveBeenCalled();
    expect(await screen.findByLabelText("Ton e-mail")).toBeInTheDocument();
  });

  it("session expirée au chargement : retour à la connexion", async () => {
    vi.mocked(accountData.listMyBookings).mockRejectedValue(new BookingError("not_signed_in"));
    renderPage();

    expect(await screen.findByLabelText("Ton e-mail")).toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("panne au chargement : message et bouton pour réessayer", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.listMyBookings).mockRejectedValueOnce(new BookingError("unknown"));
    renderPage();

    expect(
      await screen.findByText("Impossible de charger ton compte pour le moment."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { name: "Mes rendez-vous à venir" }),
    ).toBeInTheDocument();
  });
});

describe("supprimer mon compte", () => {
  it("refusé s'il reste un RDV à venir", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.deleteMyAccount).mockRejectedValue(new BookingError("upcoming_booking"));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Supprimer mon compte" }));
    await user.click(screen.getByRole("button", { name: "Oui, supprimer" }));
    expect(await screen.findByText(/annule-le d'abord/)).toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("en deux temps ; une fois supprimé, retour à la connexion", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.listMyBookings).mockResolvedValue([PAST]);
    vi.mocked(accountData.deleteMyAccount).mockResolvedValue();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Supprimer mon compte" }));
    await user.click(screen.getByRole("button", { name: "Garder mon compte" }));
    expect(accountData.deleteMyAccount).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Supprimer mon compte" }));
    await user.click(screen.getByRole("button", { name: "Oui, supprimer" }));
    expect(accountData.deleteMyAccount).toHaveBeenCalledTimes(1);
    expect(await screen.findByLabelText("Ton e-mail")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ton compte et ton historique ont été supprimés.",
    );
  });
});
