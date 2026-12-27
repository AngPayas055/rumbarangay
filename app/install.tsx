import { useEffect, useState } from "react";
type InstallEvent = Event & { prompt: () => Promise<void> };
let pending: InstallEvent | undefined;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pending = e as InstallEvent;
    window.dispatchEvent(new Event("rum-install"));
  });
  window.addEventListener("appinstalled", () => {
    pending = undefined;
    window.dispatchEvent(new Event("rum-install"));
  });
}
export function Install() {
  const [mode, set] = useState("");
  useEffect(() => {
    const display = matchMedia("(display-mode: standalone)");
    const update = () =>
      set(
        !isSecureContext ||
          display.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone
          ? ""
          : pending
            ? "native"
            : /iPad|iPhone|iPod/.test(navigator.userAgent) ||
                (navigator.platform === "MacIntel" &&
                  navigator.maxTouchPoints > 1)
              ? "ios"
              : "",
      );
    update();
    window.addEventListener("rum-install", update);
    display.addEventListener("change", update);
    if (
      isSecureContext &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    )
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    return () => {
      window.removeEventListener("rum-install", update);
      display.removeEventListener("change", update);
    };
  }, []);
  if (!mode) return null;
  return (
    <button
      onClick={async () => {
        if (mode === "ios") {
          alert(
            "Open in Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown.",
          );
          return;
        }
        const event = pending;
        pending = undefined;
        set("");
        try {
          await event?.prompt();
        } catch {
          alert("Use your browser menu to install RUMBARANGAY.");
        }
      }}
    >
      Install
    </button>
  );
}
