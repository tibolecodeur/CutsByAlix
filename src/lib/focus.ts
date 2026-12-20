/**
 * Donne le focus à un champ SANS le laisser caché sous l'en-tête fixe (et la guirlande de Noël,
 * qui n'est pas comptée dans `scroll-padding-top`) : on place le champ au milieu de l'écran.
 * `scrollIntoView` sans option de défilement doux : instantané, donc sans animation.
 */
export function focusAndReveal(element: HTMLElement | null | undefined): void {
  if (!element) return;
  element.focus({ preventScroll: true });
  // Le libellé est au-dessus du champ : on centre le bloc (libellé + champ) s'il existe.
  const block = element.closest<HTMLElement>("[data-field]") ?? element;
  block.scrollIntoView?.({ block: "center" });
}

/** Même chose, par `id` HTML. */
export function focusAndRevealById(id: string): void {
  focusAndReveal(document.getElementById(id));
}
