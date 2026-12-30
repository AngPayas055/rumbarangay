import { useRef, type MouseEvent } from "react";

// Only dismiss a tap that starts and ends on the backdrop, never a drag
// from a child. Native dialog backdrops dispatch events on the dialog.
export function useBackdrop(close?: () => void) {
  const started = useRef(false);
  function outside(e: MouseEvent<HTMLElement>) {
    if (e.target !== e.currentTarget) return false;
    if (!(e.currentTarget instanceof HTMLDialogElement)) return true;
    const r = e.currentTarget.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  }
  return {
    onPointerDownCapture(e: React.PointerEvent<HTMLElement>) {
      started.current = e.isPrimary && e.button === 0 && outside(e);
    },
    onPointerCancel() {
      started.current = false;
    },
    onClick(e: MouseEvent<HTMLElement>) {
      if (started.current && outside(e)) close?.();
      started.current = false;
    },
  };
}
