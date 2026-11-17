import { useEffect } from "react";

/**
 * One pointer listener for the whole app: the card under the pointer gets --mx/--my so its
 * CSS spotlight follows the mouse. Only on devices with a real hover pointer.
 */
export function Spotlight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let lastCard: HTMLElement | null = null;
    let raf = 0;
    let ev: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!ev) return;
      const card = (ev.target as HTMLElement | null)?.closest?.<HTMLElement>(".card, .glasscard");
      if (lastCard && lastCard !== card) lastCard.classList.remove("lit");
      lastCard = card ?? null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${ev.clientX - r.left}px`);
      card.style.setProperty("--my", `${ev.clientY - r.top}px`);
      card.classList.add("lit");
    };
    const onMove = (e: PointerEvent) => {
      ev = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => lastCard?.classList.remove("lit");
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
