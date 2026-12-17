import { describe, expect, it, vi } from "vitest";
import { focusAndReveal, focusAndRevealById } from "@/lib/focus";

describe("focusAndReveal", () => {
  it("donne le focus sans défilement automatique, puis centre le bloc du champ", () => {
    document.body.innerHTML = '<div data-field><label for="f">Nom</label><input id="f" /></div>';
    const input = document.getElementById("f")!;
    const block = input.parentElement!;
    const scroll = vi.fn();
    block.scrollIntoView = scroll;
    const focus = vi.spyOn(input, "focus");

    focusAndRevealById("f");

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(input).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
  });

  it("sans bloc de champ, centre l'élément lui-même ; rien à faire sans élément", () => {
    document.body.innerHTML = "<button>OK</button>";
    const button = document.querySelector("button")!;
    button.scrollIntoView = vi.fn();
    focusAndReveal(button);
    expect(button).toHaveFocus();
    expect(button.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(() => focusAndReveal(null)).not.toThrow();
    expect(() => focusAndRevealById("absent")).not.toThrow();
  });
});
