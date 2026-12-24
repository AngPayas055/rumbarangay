import { fingers } from "../game/input";
import type { PointerEvent } from "react";
function assign(id: number, code?: string) {
  if (code) fingers.set(id, code);
  else fingers.delete(id);
  const held = new Set(fingers.values());
  document
    .querySelectorAll<HTMLButtonElement>("[data-code]")
    .forEach((b) => b.toggleAttribute("data-held", held.has(b.dataset.code!)));
}
function release(e: PointerEvent) {
  assign(e.pointerId);
}
export function Mobile() {
  return (
    <>
      {[
        ["KeyA", "\u25c0"],
        ["KeyD", "\u25b6"],
        ["KeyS", "BRAKE"],
        ["KeyW", "GAS"],
        ["Space", "DRIFT"],
        ["ShiftLeft", "N\u2082O"],
      ].map(([code, label], i) => (
        <button
          key={code}
          data-code={code}
          className={"pad p" + i}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            assign(e.pointerId, code);
          }}
          onPointerMove={(e) => {
            if (!fingers.has(e.pointerId)) return;
            const hit = document.elementFromPoint(
              e.clientX,
              e.clientY,
            ) as HTMLElement | null;
            assign(e.pointerId, hit?.dataset.code ?? "");
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        >
          {label}
        </button>
      ))}
    </>
  );
}
