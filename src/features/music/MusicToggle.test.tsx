import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMusicPlayer, type AudioLike } from "@/features/music/backgroundMusic";
import { MusicToggle } from "@/features/music/MusicToggle";

function playerThatAutoplays() {
  const audio = {
    loop: false,
    volume: 1,
    paused: true,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
  };
  return { audio, player: createMusicPlayer(() => audio as unknown as AudioLike) };
}

describe("MusicToggle", () => {
  it("lance la musique à l'affichage ; bouton bascule accessible qui la coupe", async () => {
    window.localStorage.clear();
    const { audio, player } = playerThatAutoplays();
    render(<MusicToggle player={player} />);
    const button = screen.getByRole("button", { name: "Musique de fond" });
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(audio.pause).toHaveBeenCalled();
  });

  it("icône dessinée en SVG, sans emoji", () => {
    const { player } = playerThatAutoplays();
    render(<MusicToggle player={player} />);
    const button = screen.getByRole("button", { name: "Musique de fond" });
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe("");
  });
});
