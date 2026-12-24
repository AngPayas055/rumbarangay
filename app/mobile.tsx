import { fingers, action } from "../game/input";
export function Mobile() {
  return (
    <>
      {[
        ["KeyA", "◀"],
        ["KeyD", "▶"],
        ["KeyS", "BRAKE"],
        ["KeyW", "GAS"],
        ["Space", "DRIFT"],
        ["ShiftLeft", "N₂O"],
      ].map(([code, label], i) => (
        <button
          key={code}
          className={"pad p" + i}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            fingers.set(e.pointerId, code);
          }}
          onLostPointerCapture={(e) => fingers.delete(e.pointerId)}
        >
          {label}
        </button>
      ))}
      <aside>
        <button onClick={() => action("KeyR")}>↺</button>{" "}
        <button onClick={() => action("KeyC")}>CAM</button>
      </aside>
    </>
  );
}
