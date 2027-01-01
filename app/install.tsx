import { useEffect, useRef, useState } from "react";
import build from "../build-info.json";
import { isStandalone } from "../game/fullscreen";
import { useBackdrop } from "./use-backdrop";
import "./install.css";

type InstallEvent = Event & {
  prompt: () => Promise<{ outcome?: string } | undefined>;
};
let pending: InstallEvent | undefined;
let installed = false;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installed = false;
    pending = e as InstallEvent;
    window.dispatchEvent(new Event("rum-install"));
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    pending = undefined;
    window.dispatchEvent(new Event("rum-install"));
  });
}

const help = {
  Android:
    "Open in Chrome. Tap the three dots, then Add to Home screen and Install. If only Create shortcut appears, you can still launch from your home screen.",
  "iPhone / iPad":
    "Open in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add.",
  Desktop:
    "In Chrome or Edge, use the install icon in the address bar or the browser menu under Apps or Cast, save, and share. On a Mac, Safari also offers File > Add to Dock.",
};
type Platform = keyof typeof help;
function platform(): Platform {
  if (/Android/i.test(navigator.userAgent)) return "Android";
  if (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  )
    return "iPhone / iPad";
  return "Desktop";
}

export function Install() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [hidden, hide] = useState(true);
  const [device, setDevice] = useState<Platform>("Desktop");
  const [update, setUpdate] = useState(false);
  const backdrop = useBackdrop(() => dialog.current?.close());
  useEffect(() => {
    const media = matchMedia(
      "(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)",
    );
    function sync() {
      const active = installed || isStandalone();
      if (active) dialog.current?.close();
      hide(active);
    }
    sync();
    window.addEventListener("rum-install", sync);
    media.addEventListener("change", sync);
    document.addEventListener("fullscreenchange", sync);
    if (
      isSecureContext &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    )
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    return () => {
      window.removeEventListener("rum-install", sync);
      media.removeEventListener("change", sync);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  // Mounted only in the idle menu. Never reload automatically or clear storage.
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    async function check() {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const r = await fetch("/version", {
          cache: "no-store",
          signal: controller.signal,
          redirect: "error",
        });
        if (!r.ok) return;
        const v = await r.json();
        if (
          v.environment === build.environment &&
          typeof v.build === "string" &&
          /^[a-f0-9]{40}$/.test(v.commit)
        )
          setUpdate(v.commit !== build.commit || v.build !== build.build);
      } catch {
        /* Offline and expired sessions are not updates. */
      } finally {
        checking = false;
      }
    }
    void check();
    const timer = setInterval(check, 120000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  async function install() {
    if (pending) {
      const event = pending;
      pending = undefined;
      try {
        await event.prompt();
        return;
      } catch {
        /* Show manual steps below. */
      }
    }
    setDevice(platform());
    dialog.current?.showModal();
  }
  return (
    <>
      {update && (
        <button className="pwaUpdate" onClick={() => location.reload()}>
          Update ready &#8635;
        </button>
      )}
      {!hidden && (
        <button className="pwaInstall" onClick={install}>
          &#8595; Install App
        </button>
      )}
      <dialog
        ref={dialog}
        className="pwaGuide"
        aria-labelledby="install-title"
        {...backdrop}
      >
        <div className="pwaEyebrow">RUMBARANGAY / {build.environment}</div>
        <h2 id="install-title">Install App</h2>
        <div className="pwaPlatforms">
          {(Object.keys(help) as Platform[]).map((k) => (
            <button
              key={k}
              aria-pressed={device === k}
              onClick={() => setDevice(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <p aria-live="polite">{help[device]}</p>
        <p>
          {!globalThis.isSecureContext ? "Installation requires HTTPS. " : ""}
          Use a regular browser window. Online access is required to play.
        </p>
        <button className="pwaDone" onClick={() => dialog.current?.close()}>
          Got it
        </button>
      </dialog>
    </>
  );
}
