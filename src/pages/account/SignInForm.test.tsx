import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as auth from "@/features/account/auth";
import { SignInForm } from "@/pages/account/SignInForm";

/**
 * Connexion avec le captcha Turnstile ACTIF (clé de site définie). Le script de Cloudflare
 * n'est jamais chargé : `window.turnstile` est simulé avant le rendu.
 */
vi.mock("@/features/account/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/account/auth")>();
  return { ...original, requestCode: vi.fn(), verifyCode: vi.fn() };
});

type RenderOptions = Parameters<NonNullable<Window["turnstile"]>["render"]>[1];

let widgets: RenderOptions[];
const remove = vi.fn();

beforeEach(() => {
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "cle-de-site");
  widgets = [];
  remove.mockReset();
  window.turnstile = {
    render: (_element, options) => {
      widgets.push(options);
      return `widget-${widgets.length}`;
    },
    remove,
  };
  vi.mocked(auth.requestCode).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.turnstile;
});

/** Le widget en cours donne un jeton, comme le ferait Cloudflare. */
function solveCaptcha(token: string) {
  act(() => widgets.at(-1)!.callback(token));
}

describe("SignInForm avec Turnstile", () => {
  it("bouton bloqué tant que le captcha n'a pas donné de jeton ; le jeton part avec l'e-mail", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode).mockResolvedValue("zoe@example.test");
    render(<SignInForm idPrefix="t" onSignedIn={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Recevoir mon code" });
    expect(button).toBeDisabled();
    await vi.waitFor(() => expect(widgets).toHaveLength(1));
    expect(widgets[0]).toMatchObject({ sitekey: "cle-de-site", language: "fr" });

    solveCaptcha("jeton-1");
    expect(button).toBeEnabled();
    await user.type(screen.getByLabelText("Ton e-mail"), "zoe@example.test");
    await user.click(button);
    expect(auth.requestCode).toHaveBeenCalledWith("zoe@example.test", "jeton-1");
    // L'écran du code remplace le formulaire : le widget est retiré.
    expect(await screen.findByLabelText("Code reçu")).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith("widget-1");
  });

  it("jeton expiré : le bouton se rebloque", async () => {
    render(<SignInForm idPrefix="t" onSignedIn={vi.fn()} />);
    await vi.waitFor(() => expect(widgets).toHaveLength(1));
    solveCaptcha("jeton-1");
    act(() => widgets[0]!["expired-callback"]());
    expect(screen.getByRole("button", { name: "Recevoir mon code" })).toBeDisabled();
  });

  it("après un échec, un nouveau widget redonne un jeton neuf (un jeton ne sert qu'une fois)", async () => {
    const user = userEvent.setup();
    vi.mocked(auth.requestCode)
      .mockRejectedValueOnce(new auth.CustomerAuthError("captcha"))
      .mockResolvedValueOnce("zoe@example.test");
    render(<SignInForm idPrefix="t" onSignedIn={vi.fn()} />);

    await vi.waitFor(() => expect(widgets).toHaveLength(1));
    solveCaptcha("jeton-1");
    await user.type(screen.getByLabelText("Ton e-mail"), "zoe@example.test");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));

    expect(await screen.findByText(/vérification anti-robot a échoué/)).toBeInTheDocument();
    await vi.waitFor(() => expect(widgets).toHaveLength(2));
    expect(remove).toHaveBeenCalledWith("widget-1");
    expect(screen.getByRole("button", { name: "Recevoir mon code" })).toBeDisabled();

    solveCaptcha("jeton-2");
    await user.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    expect(auth.requestCode).toHaveBeenLastCalledWith("zoe@example.test", "jeton-2");
  });
});
