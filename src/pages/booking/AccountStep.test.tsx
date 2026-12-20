import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as auth from "@/features/account/auth";
import * as accountData from "@/features/account/data";
import { BookingError } from "@/features/booking/data";
import { AccountStep } from "@/pages/booking/AccountStep";

/** Étape « Ton compte » de /reserver (ADR 0016), connexion et profil simulés. */
vi.mock("@/features/account/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/account/auth")>();
  return { ...original, getCustomerSession: vi.fn(), signOut: vi.fn() };
});
vi.mock("@/features/account/data", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/account/data")>();
  return { ...original, getMyProfile: vi.fn(), saveMyProfile: vi.fn() };
});

const SESSION = { userId: "u1", email: "zoe@example.test" };
const PROFILE = { firstName: "Zoé", lastName: "Martin", phone: null, email: SESSION.email };

function renderStep() {
  const onReady = vi.fn();
  const onBack = vi.fn();
  render(
    <MemoryRouter>
      <AccountStep focusOnMount={false} onBack={onBack} onReady={onReady} />
    </MemoryRouter>,
  );
  return { onReady, onBack };
}

beforeEach(() => {
  vi.mocked(auth.getCustomerSession).mockReset().mockResolvedValue(SESSION);
  vi.mocked(auth.signOut).mockReset().mockResolvedValue();
  vi.mocked(accountData.getMyProfile).mockReset().mockResolvedValue(PROFILE);
  vi.mocked(accountData.saveMyProfile).mockReset();
});

describe("AccountStep", () => {
  it("connecté avec profil : dit qui réserve, puis continue", async () => {
    const user = userEvent.setup();
    const { onReady } = renderStep();

    expect(await screen.findByText(/Tu réserves en tant que/)).toHaveTextContent(
      "Zoé Martin (zoe@example.test)",
    );
    await user.click(screen.getByRole("button", { name: "Continuer" }));
    expect(onReady).toHaveBeenCalledWith(SESSION, PROFILE);
  });

  it("pas connecté : formulaire de connexion et bouton Retour", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.getCustomerSession).mockResolvedValue(null);
    const { onBack } = renderStep();

    expect(await screen.findByLabelText("Ton e-mail")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retour" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("première fois : profil puis continue avec le profil enregistré", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.getMyProfile).mockResolvedValue(null);
    vi.mocked(accountData.saveMyProfile).mockResolvedValue(PROFILE);
    const { onReady } = renderStep();

    await user.type(await screen.findByLabelText("Prénom"), "Zoé");
    await user.type(screen.getByLabelText("Nom"), "Martin");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Continuer" }));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith(SESSION, PROFILE));
  });

  it("session expirée : déconnexion locale et retour à la connexion", async () => {
    vi.mocked(accountData.getMyProfile).mockRejectedValue(new BookingError("not_signed_in"));
    renderStep();

    expect(await screen.findByLabelText("Ton e-mail")).toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("panne : message et Réessayer", async () => {
    const user = userEvent.setup();
    vi.mocked(accountData.getMyProfile).mockRejectedValueOnce(new BookingError("unknown"));
    renderStep();

    await user.click(await screen.findByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText(/Tu réserves en tant que/)).toBeInTheDocument();
  });
});
