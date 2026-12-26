import { controls } from "../game/controls";
import type { CSSProperties } from "react";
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
export function Mobile({ preview = false }: { preview?: boolean } = {}) {
  const p = controls((s) => s.value);
  return (
    <div
      className={
        "pads" + (p.mirror ? " mirrored" : "") + (preview ? " preview" : "")
      }
      style={
        {
          "--scale": p.size / 100,
          "--steer": p.steering / 100,
          "--lift": p.lift + "%",
          "--action": p.actionLift + "%",
          opacity: p.opacity / 100,
        } as CSSProperties
      }
    >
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
          data-code={preview ? undefined : code}
          className={"pad p" + (i < 2 ? i : p.slots[i - 2])}
          data-action={code}
          style={
            i < 2
              ? undefined
              : ({ "--individual": p.sizes[i - 2] / 100 } as CSSProperties)
          }
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            if (p.vibrate) navigator.vibrate?.(14);
            if (preview) return;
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
    </div>
  );
}
