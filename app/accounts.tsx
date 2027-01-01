import { selectGarage, garage, level, syncGarage } from "../game/garage";
import { useBackdrop } from "./use-backdrop";
import { selectControls } from "../game/controls";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { create } from "zustand";
import { tracks, type Circuit } from "../shared/lobby";
import type { Profile } from "../shared/profile";
import { time } from "../game/race";
import "./accounts.css";

export const useAccount = create(() => ({
  enabled: false,
  profile: null as Profile | null,
}));
export function lobbyEndpoint() {
  return (
    process.env.NEXT_PUBLIC_LOBBY_URL ||
    (location.protocol === "https:"
      ? "wss://" + location.host
      : "ws://" + location.hostname + ":2567")
  );
}

export async function request(
  action: string,
  data: Record<string, unknown> = {},
) {
  const endpoint = lobbyEndpoint().replace(/^ws/, "http");
  const res = await fetch(endpoint + "/account/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    cache: "no-store",
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  if (res.status === 401 && res.headers.has("x-beta-expired"))
    throw Error("Beta access expired. Reload to sign in again.");
  if (action === "login" && res.status === 401)
    throw Error("Incorrect username, email or password. Please try again.");
  const body = await res.json();
  if (!res.ok) throw Error(body.error || "Account service unavailable.");
  return body;
}
let revision = 0;
async function refresh() {
  const pending = ++revision;
  const { enabled, profile } = await request("me");
  if (pending !== revision) return;
  selectGarage(profile?.username ?? "", request);
  selectControls(profile?.username ?? "", request);
  useAccount.setState({ enabled: !!enabled, profile: profile ?? null });
}

function DisplayName({ username }: { username: string }) {
  const wallet = garage((s) => s.wallet),
    busy = garage((s) => s.busy),
    error = garage((s) => s.error);
  const [saved, setSaved] = useState(false);
  if (!wallet) return null;
  return (
    <form
      className="nameEditor"
      onSubmit={async (e) => {
        e.preventDefault();
        const displayName = String(
          new FormData(e.currentTarget).get("displayName"),
        ).trim();
        setSaved(!!(await syncGarage({ op: "name", displayName })));
      }}
    >
      <label>
        Display name
        <input
          key={wallet.displayName ?? username}
          name="displayName"
          required
          minLength={2}
          maxLength={20}
          defaultValue={wallet.displayName || username}
          onChange={() => setSaved(false)}
        />
      </label>
      <button disabled={busy}>Save name</button>
      <p role="status">
        {error ||
          (saved
            ? "Name saved"
            : "2-20 letters or numbers. Spaces, dots, underscores and hyphens allowed after the first character.")}
      </p>
    </form>
  );
}
function DriverProfile({ player: p }: { player: Profile }) {
  const name = garage((s) => s.wallet?.displayName) || p.username;
  return (
    <>
      <div className="driverIdentity">
        <svg
          viewBox="0 0 64 64"
          width="68"
          height="68"
          role="img"
          aria-label="Driver helmet"
        >
          <circle cx="32" cy="32" r="31" fill="#173d61" />
          <path
            fill="#ffdc36"
            d="M9 39C9 20 18 10 32 10s23 11 23 26v11l-25 6-17-6z"
          />
          <path fill="#081b32" d="M23 27h33v12l-26 2-7-7z" />
          <path stroke="#60ffe2" strokeWidth="3" d="M29 31h22" />
          <path stroke="#fff" strokeWidth="3" d="M16 25q4-9 14-10" />
        </svg>
        <div>
          <small>Driver profile</small>
          <h1 style={{ fontSize: `min(32px, ${98 / name.length}cqi)` }}>
            {name}
          </h1>
          <div>@{p.username}</div>
          <span>Joined {new Date(p.createdAt).toLocaleDateString()}</span>
        </div>
      </div>
      <DisplayName username={p.username} />
      <h2>Lifetime multiplayer stats</h2>
      <dl className="driverStats">
        {Object.entries({
          Wins: p.victories,
          Losses: p.losses,
          DNF: p.dnf,
          Starts: p.total,
          Podiums: p.podiums,
          "Win rate": p.winPercent + "%",
        }).map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <div className="driverStatsNote">
        {p.completed} completed. Win rate is wins divided by all starts,
        including DNFs.
      </div>
      <h2>Personal bests by track · Single lap</h2>
      {Object.entries(tracks).map(([key, label]) => {
        const best = p.best[key as Circuit];
        return (
          <div className="lapRow" key={key}>
            <span>{label}</span>
            <strong>{best ? time(best) : "No time yet"}</strong>
          </div>
        );
      })}
      <h2>Recent races</h2>
      {!p.recent.length && (
        <p>Finish a multiplayer race to start your history.</p>
      )}
      {p.recent.map((r) => (
        <div className="lapRow" key={r.raceId}>
          <span>
            {tracks[r.circuit]}
            <br />
            <time>
              {new Date(r.startedAt).toLocaleString()} / {r.competitors} drivers
            </time>
          </span>
          <strong>
            {r.timeMs !== null
              ? "P" + r.position + " / " + time(r.timeMs)
              : "DNF / " +
                (r.status === "timeout" ? "Time limit" : "Disconnected")}
          </strong>
        </div>
      ))}
    </>
  );
}

const labels = {
  login: "Sign in",
  register: "Create account",
  forgot: "Forgot password",
  resend: "Resend verification",
  verify: "Verify email",
  reset: "Reset password",
  logout: "Sign out",
};
type Action = keyof typeof labels;
export function AccountButton() {
  const { enabled, profile } = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const token = useRef("");
  const [page, setPage] = useState<Action>("login");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loginError, setLoginError] = useState("");
  const loginAlert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (loginError) loginAlert.current?.scrollIntoView({ block: "nearest" });
  }, [loginError]);
  const [resendEmail, setResendEmail] = useState("");
  const [link, setLink] = useState(false);
  useEffect(() => {
    const check = () => {
      void refresh().catch(() => {});
    };
    function readLink() {
      const match = location.hash.match(/^#(verify|reset)=([\w-]{43})$/);
      if (!match) return;
      token.current = match[2];
      history.replaceState(null, "", location.pathname + location.search);
      setPage(match[1] as Action);
      setLink(true);
      dialog.current?.showModal();
    }
    selectControls(useAccount.getState().profile?.username ?? "", request);
    readLink();
    check();
    window.addEventListener("hashchange", readLink);
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("hashchange", readLink);
      window.removeEventListener("focus", check);
    };
  }, []);
  function switchTo(next: Action) {
    setLoginError("");
    setMessage("");
    setResendEmail("");
    setPage(next);
    setLink(false);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    if (link) values.token = token.current;
    if (
      values.confirmation !== undefined &&
      values.confirmation !== values.password
    ) {
      setMessage("Passwords must match.");
      return;
    }
    setBusy(true);
    setLoginError("");
    setMessage("");
    try {
      const action = signed ? "logout" : page;
      const result = await request(action, values);
      form.reset();
      if (action === "register" && result.verificationEmailSent === false) {
        switchTo("resend");
        setResendEmail(values.email);
        setMessage(
          "Your account was created, but we couldn't send the email. Select Resend verification to try again.",
        );
        return;
      }
      switchTo("login");
      if (action === "logout") {
        revision++;
        selectGarage("", request);
        selectControls("", request);
        useAccount.setState({ profile: null });
      } else if (action === "login" || link) await refresh();
      if (page === "register" || page === "resend")
        setMessage("Check your email for the verification link.");
      if (page === "forgot")
        setMessage("If the account exists, a reset link is on its way.");
      if (page === "reset") setMessage("Password updated. Sign in again.");
      if (page === "verify") setMessage("Email verified. You can now sign in.");
    } catch (error) {
      const text = error instanceof Error ? error.message : "Please try again.";
      if (!signed && page === "login") setLoginError(text);
      else setMessage(text);
    } finally {
      setBusy(false);
    }
  }
  const backdrop = useBackdrop(
    !busy && !link ? () => dialog.current?.close() : undefined,
  );
  const wallet = garage((s) => s.wallet);
  const signed = profile && !link;
  const creating = page === "register" || page === "reset";
  return (
    <>
      {enabled && (
        <button
          className="accountEntry"
          onClick={() => {
            switchTo("login");
            dialog.current?.showModal();
            void refresh().catch(() =>
              setMessage("Unable to refresh your profile."),
            );
          }}
        >
          {profile ? (
            <>
              <span className="menuName">
                {wallet?.displayName || "@" + profile.username}
              </span>
              {wallet && (
                <span className="menuBalance">
                  LV {level(wallet.xp)} &nbsp; &#9670; {wallet.gold} GOLD
                </span>
              )}
            </>
          ) : (
            "Sign in"
          )}
        </button>
      )}
      <dialog
        {...backdrop}
        className="accountPanel"
        ref={dialog}
        aria-label="Player account"
        onClose={() => {
          token.current = "";
          switchTo("login");
        }}
      >
        <button
          className="dismissAccount"
          type="button"
          aria-label="Close account"
          onClick={() => dialog.current?.close()}
        >
          x
        </button>
        {signed ? (
          <DriverProfile player={profile} />
        ) : (
          <>
            <small>RUMBARANGAY / DRIVER ID</small>
            <h1>{labels[page]}</h1>
          </>
        )}
        {message && <p role="status">{message}</p>}
        <form key={signed ? "profile" : page} onSubmit={submit}>
          <fieldset disabled={busy}>
            {!signed && (
              <>
                {page === "login" && (
                  <label>
                    Username or email
                    <input required autoComplete="username" name="login" />
                  </label>
                )}
                {page === "register" && (
                  <label>
                    Username
                    <input
                      required
                      autoComplete="username"
                      name="username"
                      pattern="[A-Za-z0-9_]{3,20}"
                      minLength={3}
                      maxLength={20}
                    />
                    <span>3-20 letters, digits or underscores</span>
                  </label>
                )}
                {["register", "forgot", "resend"].includes(page) && (
                  <label>
                    Email
                    <input
                      required
                      type="email"
                      defaultValue={page === "resend" ? resendEmail : ""}
                      autoComplete="email"
                      name="email"
                      maxLength={254}
                    />
                  </label>
                )}
                {(creating || page === "login") && (
                  <label>
                    Password
                    <input
                      required
                      name="password"
                      aria-describedby={loginError ? "login-error" : undefined}
                      type="password"
                      autoComplete={
                        creating ? "new-password" : "current-password"
                      }
                      minLength={creating ? 12 : 1}
                      maxLength={128}
                    />
                    {creating && <span>At least 12 characters</span>}
                  </label>
                )}
                {creating && (
                  <label>
                    Confirm password
                    <input
                      required
                      name="confirmation"
                      type="password"
                      autoComplete="new-password"
                      maxLength={128}
                    />
                  </label>
                )}
              </>
            )}
            {loginError && (
              <p role="alert" id="login-error" ref={loginAlert}>
                {loginError}
              </p>
            )}
            <button className="accountSubmit" type="submit">
              {busy ? "Please wait" : signed ? "Sign out" : labels[page]}
            </button>
            {!signed && (
              <div className="accountLinks">
                {(page === "login"
                  ? (["register", "forgot", "resend"] as const)
                  : page === "register"
                    ? (["login", "resend"] as const)
                    : (["login"] as const)
                ).map((next) => (
                  <button
                    key={next}
                    type="button"
                    onClick={() => switchTo(next)}
                  >
                    {labels[next]}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        </form>
        {process.env.NEXT_PUBLIC_LOBBY_URL === "wss://beta.rumbarangay.com" && (
          <a
            className="testerInbox"
            href="/beta/inbox"
            target="_blank"
            rel="noopener noreferrer"
          >
            My beta emails &amp; tester access
          </a>
        )}
      </dialog>
    </>
  );
}
