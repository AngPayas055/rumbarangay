import { useEffect, useRef, useState } from "react";
import build from "../build-info.json";
import { isMobileBrowser, isStandalone } from "../game/fullscreen";
import { Backdrop } from "./backdrop";
import "./install.css";

type InstallEvent = Event & {
  userChoice?: Promise<{ outcome: string }>;
  prompt: () => Promise<{ outcome?: string } | undefined>;
};
// Build 14 stored both installs and dismissals as "1". Ignore that ambiguous flag.
const seenKey = "rumbarangay.install.dismissed.v2";
let dismissedAt = 0;
function markDismissal(time: number) {
  dismissedAt = time;
  try {
    if (time) localStorage.setItem(seenKey, String(time));
    else localStorage.removeItem(seenKey);
  } catch {
    /* Still works for this tab. */
  }
}
function recentlyDismissed() {
  try {
    dismissedAt = Number(localStorage.getItem(seenKey));
  } catch {}
  const age = Date.now() - dismissedAt;
  return age >= 0 && age < 7 * 86400000;
}

let pending: InstallEvent | undefined;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pending = e as InstallEvent;
    window.dispatchEvent(new Event("rum-install"));
  });
  window.addEventListener("appinstalled", () => {
    pending = undefined;
    markDismissal(0);
  });
}

async function hasWebApp() {
  const nav = navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<
      Array<{ platform: string; url?: string }>
    >;
  };
  if (!nav.getInstalledRelatedApps) return false;
  let timer: number | undefined;
  try {
    const apps = await Promise.race([
      nav.getInstalledRelatedApps(),
      new Promise<never[]>((resolve) => {
        timer = window.setTimeout(() => resolve([]), 650);
      }),
    ]);
    return apps.some(
      (app) =>
        app.platform === "webapp" &&
        !!app.url &&
        new URL(app.url, location.href).href ===
          location.origin + "/manifest.webmanifest",
    );
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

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
    let cancelled = false;
    let installedDuringCheck = false;
    const installed = () => {
      installedDuringCheck = true;
      setWelcome(false);
    };
    window.addEventListener("appinstalled", installed);
    const frame = requestAnimationFrame(async () => {
      const mobile = isMobileBrowser();
      const detected = mobile && (installedMode() || (await hasWebApp()));
      if (cancelled) return;
      if (detected) markDismissal(0);
      setWelcome(
        mobile &&
          !detected &&
          !installedDuringCheck &&
          !recentlyDismissed() &&
          !location.hash,
      );
      setReady(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  if (!ready) return null;
  if (!welcome) return children;
  return (
    <InstallScreen
      done={(dismissed) => {
        if (dismissed) markDismissal(Date.now());
        setWelcome(false);
      }}
    />
  );
}

function InstallScreen({ done }: { done: (dismissed: boolean) => void }) {
  const { ios, embedded } = deviceInfo();
  const [guide, show] = useState(false);
  const [available, setAvailable] = useState(!!pending);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const sync = () => setAvailable(!!pending);
    const finish = () => done(false);
    if (!installedMode()) dialog.showModal();
    else finish();
    window.addEventListener("rum-install", sync);
    window.addEventListener("appinstalled", finish);
    return () => {
      window.removeEventListener("rum-install", sync);
      window.removeEventListener("appinstalled", finish);
      dialog.close();
    };
  }, [done]);
  async function start() {
    // Keep help and Continue accessible even if the native prompt never resolves.
    show(true);
    if (!pending || embedded || ios) return;
    const event = pending;
    pending = undefined;
    setAvailable(false);
    try {
      const result = await event.prompt();
      const choice = result ?? (await event.userChoice);
      if (choice?.outcome === "accepted") {
        markDismissal(0);
        if (ref.current?.open) done(false);
      }
    } catch {
      /* The manual instructions remain visible. */
    }
  }
  const browser = ios ? "Safari" : "Chrome";
  return (
    <dialog
      ref={ref}
      className="installStart"
      aria-labelledby="start-title"
      onCancel={() => done(true)}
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
                  ? "In Safari, tap Share \u2192 Add to Home Screen. Enable Open as Web App if shown, then tap Add. Already installed? Open Rumbarangay from your Home Screen."
                  : "In Chrome, tap \u22ee and choose Install app or Add to Home screen, then Install. Already installed? Choose Open in app or find Rumbarangay in your app drawer."}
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
          {(!guide || (available && !ios && !embedded)) && (
            <button className="startPrimary" onClick={start}>
              &#8595; &nbsp; Install Game
            </button>
          )}
          <button className="startContinue" onClick={() => done(true)}>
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
