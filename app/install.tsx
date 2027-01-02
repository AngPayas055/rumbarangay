import { useEffect, useRef, useState } from "react";
import build from "../build-info.json";
import { isMobileBrowser, isStandalone } from "../game/fullscreen";
import { Backdrop } from "./backdrop";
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

const seenKey = "rumbarangay.install.dismissed.v1";
let dismissed = false;

function deviceInfo() {
  const ua = navigator.userAgent;
  const ios =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const embedded =
    /FBAN|FBAV|FB_IAB|Messenger|Instagram|TikTok|musical_ly|Bytedance|Line\/|Snapchat|MicroMessenger|Twitter|LinkedInApp|GSA\/|; wv\)/i.test(
      ua,
    ) ||
    (ios && /AppleWebKit/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua));
  return { ios, embedded };
}

function installedMode() {
  return (
    installed ||
    isStandalone() ||
    document.referrer.startsWith("android-app://org.chromium.webapk.")
  );
}

export function Launch({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    if (
      isSecureContext &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    )
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    try {
      dismissed ||= localStorage.getItem(seenKey) === "1";
    } catch {}
    const frame = requestAnimationFrame(() => {
      setWelcome(
        isMobileBrowser() && !installedMode() && !dismissed && !location.hash,
      );
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!ready) return null;
  if (!welcome) return children;
  return (
    <InstallScreen
      done={() => {
        dismissed = true;
        try {
          localStorage.setItem(seenKey, "1");
        } catch {}
        setWelcome(false);
      }}
    />
  );
}

function InstallScreen({ done }: { done: () => void }) {
  const { ios, embedded } = deviceInfo();
  const [guide, show] = useState(false);
  const [waiting, wait] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const sync = () => {
      if (installedMode()) done();
      else if (pending) show(false);
    };
    if (!installedMode()) dialog.showModal();
    else done();
    window.addEventListener("rum-install", sync);
    return () => {
      window.removeEventListener("rum-install", sync);
      dialog.close();
    };
  }, [done]);
  async function start() {
    if (pending && !embedded && !ios) {
      const event = pending;
      pending = undefined;
      wait(true);
      try {
        const result = await event.prompt();
        if (result?.outcome === "accepted") {
          installed = true;
          window.dispatchEvent(new Event("rum-install"));
          return;
        }
      } catch {
        /* Browser menu fallback */
      } finally {
        wait(false);
      }
    }
    show(true);
  }
  const browser = ios ? "Safari" : "Chrome";
  return (
    <dialog
      ref={ref}
      className="installStart"
      aria-labelledby="start-title"
      onCancel={done}
    >
      <div className="startGrid">
        <div className="startArt" aria-hidden="true">
          <svg viewBox="0 0 440 320" preserveAspectRatio="xMidYMid slice">
            <Backdrop file="juanico" />
            <path fill="#0c1932" d="M0 320 162 170H278L440 320Z" />
            <path
              fill="#42ffe1"
              d="M0 308 161 170H166L0 320ZM440 308 279 170H274L440 320Z"
            />
            <path
              fill="#ffe341"
              d="M218 185h4l2 12h-8zm-5 35h14l5 38h-24zm-9 73h32l5 27h-42z"
            />
            <g transform="translate(211 165) rotate(-9)">
              <path
                fill="#07263b"
                stroke="#6cffe8"
                strokeWidth="3"
                d="M-61 -62H78L60 65H-79Z"
              />
              <path fill="#ffdf38" d="M7 -48 -34 7H-6L-12 48 33 -11H5Z" />
            </g>
          </svg>
          <div>01 &nbsp; / &nbsp; SAN JUANICO CIRCUIT</div>
        </div>
        <div className="startCopy">
          <div className="startFlag">
            &#9648;&#9648;&#9648; &nbsp; {build.environment.toUpperCase()}{" "}
            &nbsp; / &nbsp; MOBILE
          </div>
          <h1 id="start-title">
            RUMBA<span>RANGAY</span>
          </h1>
          <div aria-live="polite">
            {embedded && (
              <p>
                Open the &#8943; menu and choose{" "}
                <strong>Open in {browser}</strong> or Open in external browser.
                If unavailable, copy this link into {browser}.
              </p>
            )}
            {guide ? (
              <p>
                {ios
                  ? "In Safari, tap Share \u2192 Add to Home Screen. Enable Open as Web App if shown, then tap Add."
                  : "In Chrome, tap \u22ee \u2192 Add to Home screen \u2192 Install."}
              </p>
            ) : (
              !embedded && (
                <p>
                  Launch from your home screen and race in fullscreen. Play as a
                  guest or sign in to save your progress.
                </p>
              )
            )}
          </div>
          {!guide && (
            <button className="startPrimary" disabled={waiting} onClick={start}>
              &#8595; &nbsp; Install Game
            </button>
          )}
          <button className="startContinue" onClick={done}>
            Continue in Browser
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function Install() {
  const [hidden, hide] = useState(true);
  const [open, setOpen] = useState(false);
  const [update, setUpdate] = useState(false);
  useEffect(() => {
    const media = matchMedia(
      "(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)",
    );
    function sync() {
      const active = installedMode() || !isMobileBrowser();
      if (active) setOpen(false);
      hide(active);
    }
    sync();
    window.addEventListener("rum-install", sync);
    media.addEventListener("change", sync);
    document.addEventListener("fullscreenchange", sync);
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
  return (
    <>
      {update && (
        <button className="pwaUpdate" onClick={() => location.reload()}>
          Update ready &#8635;
        </button>
      )}
      {!hidden && (
        <button className="pwaInstall" onClick={() => setOpen(true)}>
          &#8595; Install Game
        </button>
      )}
      {open && !hidden && <InstallScreen done={() => setOpen(false)} />}
    </>
  );
}
