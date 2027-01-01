import { Reward } from "./shop";
import { useBackdrop } from "./use-backdrop";
import { useEffect, useRef, useState } from "react";
import { useAccount, lobbyEndpoint, request } from "./accounts";
import type { Room } from "colyseus.js";
import { NetworkDrive, useNetwork } from "../game/network";
import { circuits, loadTrack } from "../game/catalog";
import { time } from "../game/race";
import { choose } from "../game/session";
import { preferences } from "../game/preferences";
import { clearInput, useHud } from "../game/input";
import { Garage } from "./garage";
import { models } from "../game/roster";
import { garage, paintFor, equip } from "../game/garage";
import {
  canPrepare,
  codePattern,
  defaultGraceSeconds,
  tracks,
  type Lobby,
  type PublicRoom,
  type Command,
  type Circuit,
} from "../shared/lobby";
import "./multiplayer.css";

function kart() {
  const model = garage.getState().selected;
  const { body, accent, spoiler } = paintFor(model);
  return { model, paint: { body, accent, spoiler } };
}
type Session = {
  room?: Room;
  active: boolean;
  grace: number;
  retry?: () => void;
  cancelRetry?: () => void;
};
function RoomBrowser({ join }: { join: (code: string) => void }) {
  const [rooms, setRooms] = useState<PublicRoom[]>();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const stream = new EventSource(
      lobbyEndpoint().replace(/^ws/, "http") + "/rooms",
    );
    stream.onmessage = (event) => {
      setRooms(JSON.parse(event.data));
      setOffline(false);
    };
    stream.onerror = () => setOffline(true);
    return () => stream.close();
  }, []);
  return (
    <div className="roomBrowser" aria-label="Public rooms" role="region">
      <div className="lobbyBar">
        <h2>Public rooms</h2>
        <small>{offline ? "Offline" : rooms ? "Live" : "Connecting"}</small>
      </div>
      {offline ? (
        <p>Room list unavailable. Retrying…</p>
      ) : rooms?.length === 0 ? (
        <p>No public rooms yet. Create a public room to host the first race.</p>
      ) : (
        <ul>
          {rooms?.map((room) => (
            <li key={room.code}>
              <div>
                <strong>{room.host}</strong>
                <span>{tracks[room.circuit]}</span>
                <span>
                  {room.players}/{room.capacity} drivers · {room.status}
                </span>
              </div>
              <button
                className="go"
                disabled={room.status !== "Open"}
                aria-label={`Join ${room.host}'s room`}
                onClick={() => join(room.code)}
              >
                Join
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
// Offline retirements store only a short-lived dismissal, never a seat token.
const retirementKey = "rumbarangay.retired";
function retire(code: string, run: number, username: string) {
  try {
    localStorage.setItem(
      retirementKey,
      JSON.stringify({ username, code, run, until: Date.now() + 120000 }),
    );
  } catch {}
  void request("recovery", { code, abandonRun: run, username }).catch(() => {});
}
function retired(code: string, run: number, username: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(retirementKey) ?? "null");
    if (saved && saved.until <= Date.now())
      localStorage.removeItem(retirementKey);
    return (
      saved?.until > Date.now() &&
      saved.username === username &&
      saved.code === code &&
      saved.run === run
    );
  } catch {
    return false;
  }
}
export function Rejoin({ join }: { join: (code: string) => void }) {
  const username = useAccount((s) => s.profile?.username);
  const [seat, setSeat] = useState<{ code: string; username: string }>();
  useEffect(() => {
    if (!username) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let checks = 0;
    async function check() {
      const data = await request("recovery").catch(() => null);
      if (!active || !username) return;
      const code = data?.code;
      if (code && retired(code, data.run, username)) {
        setSeat(undefined);
        void request("recovery", {
          code,
          abandonRun: data.run,
          username,
        }).catch(() => {});
        return;
      }
      setSeat(code && codePattern.test(code) ? { code, username } : undefined);
      // Allow for the previous socket's heartbeat timeout on a fast refresh.
      if (code || ++checks < 5) timer = setTimeout(check, 2000);
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username]);
  return seat && seat.username === username ? (
    <button className="go" onClick={() => join(seat.code)}>
      Rejoin Race
    </button>
  ) : null;
}

export function Multiplayer({ close }: { close: () => void }) {
  const [visibility, setVisibility] = useState<"private" | "public">("public");
  const particles = preferences((s) => s.particles);
  const player = useAccount((s) => s.profile);
  const [asGuest, setAsGuest] = useState(false);
  const signed = player && !asGuest;
  const [name, setName] = useState(""),
    [code, setCode] = useState("");
  const [status, setStatus] = useState("Disconnected"),
    [note, setNote] = useState("");
  const [state, setState] = useState<Lobby>();
  const [id, setId] = useState("");
  const drive = useNetwork((s) => s.drive);
  const [ping, setPing] = useState<number>();
  const [retrying, setRetrying] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const session = useRef<Session | undefined>(undefined);
  const open = garage((s) => s.open);
  function leave() {
    const current = session.current;
    if (current) {
      current.active = false;
      current.cancelRetry?.();
      void current.room?.leave();
      session.current = undefined;
    }
  }
  useEffect(() => {
    return leave;
  }, []);
  function send(command: Command) {
    session.current?.room?.send("command", command);
  }
  useEffect(
    () =>
      garage.subscribe((next, prev) => {
        if (prev.open && !next.open) send({ type: "kart", kart: kart() });
      }),
    [],
  );
  function stopDrive() {
    if (!useNetwork.getState().drive) return;
    useNetwork.setState({ drive: undefined });
    useHud.setState({ paused: true });
    choose(null);
  }
  const [dismissed, setDismissed] = useState<number>();
  const [folded, fold] = useState(false);
  const classified = state?.race?.results.some((result) => result.id === id);
  const run = state?.preparing ? state.run : undefined;
  const circuit = state?.circuit;
  const latest = useRef<Lobby | undefined>(undefined);
  useEffect(() => {
    if (!run || !circuit) return;
    const controller = new AbortController();
    const card = circuits.find((c) => c.file === circuit)!;
    loadTrack(card, controller.signal)
      .then((track) => {
        const s = latest.current;
        if (
          controller.signal.aborted ||
          !s?.preparing ||
          s.run !== run ||
          !session.current
        )
          return;
        const game = new NetworkDrive(s, id, track, (channel, value) =>
          session.current?.room?.send(channel, value),
        );
        useNetwork.setState({ drive: game });
        game.previousBest = useAccount.getState().profile?.best[circuit];
        fold(false);
        choose("practice", track);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (latest.current?.driving) {
          session.current?.room?.connection.close();
          setNote("Track load failed. Refresh to rejoin.");
        } else send({ type: "failed", run });
      });
    return () => controller.abort();
  }, [run, circuit, id]);
  const resumeCode = useNetwork((s) => s.resumeCode);
  useEffect(() => {
    if (resumeCode && player) void connect(resumeCode, true);
    const invitation = useNetwork.getState().invitation;
    if (invitation && player) {
      useNetwork.setState({ invitation: "" });
      void connect(invitation);
    }
    // Only process the initial main-menu choice on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function connect(roomCode?: string, resume = false) {
    if (session.current) return;
    if (!resume && !signed && !name.trim()) return setNote("Enter a nickname.");
    if (roomCode !== undefined && !codePattern.test(roomCode))
      return setNote("Check the six-character room code.");
    const current: Session = { active: true, grace: defaultGraceSeconds };
    session.current = current;
    setDismissed(undefined);
    setStatus("Connecting");
    setNote("");
    function fail(message: string) {
      if (!current.active) return;
      stopDrive();
      leave();
      setState(undefined);
      setStatus("Disconnected");
      setNote(message);
    }
    const deadline = setTimeout(
      () => fail("Connection timed out. Try again."),
      12000,
    );
    try {
      const { Client } = await import("colyseus.js");
      if (!current.active) return;
      const endpoint = lobbyEndpoint();
      const client = new Client(endpoint);
      function attach(room: Room) {
        if (!current.active) {
          void room.leave();
          return;
        }
        current.room = room;
        setId(room.sessionId);
        setStatus("Connected");
        setNote("");
        room.onMessage("notice", setNote);
        room.onMessage("frame", (frame) => {
          if (current.active) useNetwork.getState().drive?.receive(frame);
        });
        room.onMessage("probe", (stamp) => room.send("echo", stamp));
        room.onMessage("pong", (stamp) =>
          setPing(Math.round(performance.now() - stamp)),
        );
        const game = useNetwork.getState().drive;
        if (game) game.connected = true;
        room.onMessage("lobby", (s: Lobby) => {
          if (!current.active) return;
          current.grace = s.grace;
          latest.current = s;
          const live = useNetwork.getState().drive;
          const done = s.race?.results.some(
            (result) => result.id === room.sessionId,
          );
          if ((!s.preparing && !done) || (live && live.lobby.run !== s.run))
            stopDrive();
          else if (live) {
            if (done && !live.finished) {
              const result = s.race?.results.find(
                (r) => r.id === room.sessionId,
              );
              const profile = useAccount.getState().profile;
              if (
                profile &&
                result &&
                result.nickname === "@" + profile.username &&
                "timeMs" in result &&
                live.course.laps === 1 &&
                result.timeMs < (live.previousBest ?? Infinity)
              )
                useAccount.setState({
                  profile: {
                    ...profile,
                    best: { ...profile.best, [s.circuit]: result.timeMs },
                  },
                });
              clearInput();
              useHud.setState({ playing: false, paused: false });
            }
            live.update(s);
          }
          setState(s);
        });
        room.onLeave(() => {
          if (!current.active || current.room !== room) return;
          current.room = undefined;
          clearInput();
          useNetwork.getState().drive?.interrupt();
          setPing(undefined);
          setStatus("Reconnecting");
          setCode(room.roomId);
          setRetrying(false);
          const until = Date.now() + current.grace * 1000;
          setSecondsLeft(current.grace);
          const countdown = setInterval(() => {
            setSecondsLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
          }, 250);
          const timeout = setTimeout(() => {
            fail(
              "Reconnect window expired. Join the room again when the lobby is open.",
            );
          }, current.grace * 1000);
          let pending = false;
          let timer = setTimeout(retry, 600);
          window.addEventListener("online", retry);
          current.cancelRetry = () => {
            window.removeEventListener("online", retry);
            clearInterval(countdown);
            clearTimeout(timeout);
            clearTimeout(timer);
            current.retry = current.cancelRetry = undefined;
          };
          current.retry = retry;
          async function retry() {
            if (
              !current.active ||
              pending ||
              current.retry !== retry ||
              Date.now() >= until
            )
              return;
            clearTimeout(timer);
            pending = true;
            setRetrying(true);
            let next: Room;
            try {
              next = await client.reconnect(room.reconnectionToken);
            } catch {
              if (!current.active) return;
              pending = false;
              setRetrying(false);
              timer = setTimeout(retry, 2000);
              return;
            }
            current.cancelRetry?.();
            attach(next);
          }
        });
        send({ type: "sync" });
        if (!resume && !latest.current?.preparing)
          send({ type: "kart", kart: kart() });
      }
      if (resume) {
        const saved = await request("recovery", { code: roomCode });
        if (!current.active) return;
        if (!saved.token || saved.code !== roomCode)
          return fail("Race ended, already joined or recovery expired.");
        attach(await client.reconnect(saved.token));
        return;
      }
      const guest = signed
        ? { account: true, kart: kart() }
        : { nickname: name, kart: kart() };
      attach(
        await (roomCode
          ? client.joinById(roomCode, guest)
          : client.create(visibility, guest)),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      fail(
        message === "Sign in again"
          ? "Session expired. Sign in again or join as a guest."
          : message === "Room full or preparing"
            ? "Room is full or currently unavailable."
            : message === "Room unavailable"
              ? "Room not found. Check the code."
              : message === "Invalid guest"
                ? "Use a nickname with letters or numbers."
                : message === "Slow down"
                  ? "Too many attempts. Try again in a minute."
                  : "Server unavailable. Please try again later.",
      );
    } finally {
      clearTimeout(deadline);
    }
  }

  const me = state?.players.find((p) => p.id === id);
  const host = state?.host === id;
  const backdrop = useBackdrop(
    !state && status === "Disconnected" ? close : undefined,
  );
  if (status === "Reconnecting")
    return (
      <div className="netStatus reconnectPanel">
        <span role="status">Reconnecting to {code}…</span>
        <span role="timer">{secondsLeft}s left to reconnect</span>
        <button disabled={retrying} onClick={() => session.current?.retry?.()}>
          Reconnect
        </button>
        <button
          onClick={() => {
            if (signed && state?.driving)
              retire(code, state.run, player!.username);
            stopDrive();
            leave();
            close();
          }}
        >
          Leave room
        </button>
      </div>
    );
  if (state?.race && classified && dismissed !== state.run) {
    const { results, secondsLeft, circuit } = state.race;
    const mine = results.find((r) => r.id === id)!;
    const best = signed ? drive?.previousBest : undefined;
    const waiting = state.players.filter(
      (p) => state.driving && !results.some((r) => r.id === p.id),
    );
    return (
      <div className="race-panel broadcast">
        {"position" in mine && (
          <>
            <div className="finish-banner">
              <span>FINISH</span>P{mine.position} / {time(mine.timeMs)}
            </div>
            {mine.position === 1 && particles && (
              <div className="podium-sparks">
                {Array.from({ length: 20 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      left: ((37 * i) % 100) + "%",
                      animationDelay: i * 0.03 + "s",
                      animationDuration: "1.5s",
                    }}
                  />
                ))}
              </div>
            )}
          </>
        )}
        {drive && <LiveFeed drive={drive} />}
        <section className="online" aria-label="Multiplayer standings">
          <button onClick={() => fold(!folded)}>
            {folded ? "Show standings" : "Minimize"}
          </button>
          {!folded && (
            <>
              <div className="lobbyBar">
                <small>{tracks[circuit]}</small>
                <strong>{status}</strong>
              </div>
              <h1>{state.driving ? "Finished" : "Race results"}</h1>
              {"position" in mine && (
                <strong>
                  P{mine.position} · {time(mine.timeMs)}{" "}
                  {signed &&
                  drive?.course.laps === 1 &&
                  (!best || mine.timeMs < best)
                    ? " · Personal best"
                    : best
                      ? " · Best lap " + time(best)
                      : ""}
                </strong>
              )}
              {!state.driving &&
                state.race.raceId &&
                "position" in mine &&
                state.players
                  .find((p) => p.id === id)
                  ?.nickname.startsWith("@") && (
                  <Reward key={state.race.raceId} race={state.race.raceId} />
                )}
              <table className="onlineResults">
                <thead>
                  <tr>
                    <th>Place</th>
                    <th>Driver</th>
                    <th>Total time</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((result) => (
                    <tr key={result.id} aria-current={result.id === id}>
                      <td>{"dnf" in result ? "DNF" : result.position}</td>
                      <td>
                        {result.nickname}
                        {result.id === id ? " (you)" : ""}
                      </td>
                      <td>
                        {"dnf" in result ? result.dnf : time(result.timeMs)}
                      </td>
                    </tr>
                  ))}
                  {waiting.map((p) => (
                    <tr key={p.id}>
                      <td>-</td>
                      <td>{p.nickname}</td>
                      <td>{p.online ? "Racing" : "Reconnecting"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {state.driving ? (
                <p>Waiting for other drivers / {secondsLeft}s left</p>
              ) : (
                <div className="gridActions">
                  <button
                    className="go"
                    disabled={status !== "Connected"}
                    onClick={() => {
                      send({ type: "ready", ready: true });
                      stopDrive();
                      setDismissed(state.run);
                    }}
                  >
                    Ready for rematch
                  </button>
                  <button
                    onClick={() => {
                      stopDrive();
                      setDismissed(state.run);
                    }}
                  >
                    Back to lobby
                  </button>
                </div>
              )}
              <button
                className="exit"
                onClick={() => {
                  stopDrive();
                  leave();
                  close();
                }}
              >
                Leave Room / Main Menu
              </button>
            </>
          )}
        </section>
      </div>
    );
  }
  if (drive)
    return (
      <div className="netStatus" role="status">
        {state?.driving
          ? status +
            " / " +
            (ping === undefined ? "..." : ping + " ms") +
            " / " +
            state.players.filter((p) => p.online).length +
            " drivers" +
            (state.race?.secondsLeft === undefined
              ? ""
              : " / " + state.race.secondsLeft + "s left")
          : "Loading grid " + state?.loaded + " / " + state?.players.length}
      </div>
    );
  if (open) return <Garage lobby />;
  return (
    <div {...backdrop} className="race-panel circuitScreen">
      <div
        className={state ? "online" : "online roomPicker"}
        role="region"
        aria-label="Multiplayer"
      >
        <div className="lobbyBar">
          <small>
            {state
              ? state.isPublic
                ? "Public room"
                : "Private room"
              : "Online racing"}
          </small>
          {status !== "Disconnected" && <strong role="status">{status}</strong>}
        </div>
        <h1>Multiplayer</h1>
        {signed && status === "Disconnected" && (
          <Rejoin join={(code) => void connect(code, true)} />
        )}
        {state ? (
          <>
            <div className="lobbyBar">
              <span>
                Room <b>{state.code}</b>
              </span>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(state.code);
                    setNote("Code copied.");
                  } catch {
                    setNote("Copy this code manually: " + state.code);
                  }
                }}
              >
                Copy code
              </button>
            </div>
            <fieldset disabled={status !== "Connected"}>
              <div className="lobbySetup">
                <label>
                  Circuit
                  <select
                    disabled={!host || state.preparing}
                    value={state.circuit}
                    onChange={(e) =>
                      send({
                        type: "circuit",
                        circuit: e.target.value as Circuit,
                      })
                    }
                  >
                    {Object.entries(tracks).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Choose kart
                  <select
                    disabled={state.preparing || !me}
                    value={me?.kart.model ?? kart().model}
                    onChange={(e) => {
                      const model = models.find((m) => m === e.target.value);
                      if (!model) return;
                      void equip(model).then((ok) => {
                        if (ok) send({ type: "kart", kart: kart() });
                      });
                    }}
                  >
                    {models.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>Drivers / {state.players.length} of 8</small>
              {state.players.map((p) => (
                <div className="driverRow" key={p.id}>
                  <strong>
                    {p.nickname}
                    {p.id === id ? " (you)" : ""}
                    {p.id === state.host ? " / Host" : ""}
                  </strong>
                  <span>
                    {p.kart.model}{" "}
                    {Object.entries(p.kart.paint)
                      .filter(([slot]) =>
                        ["body", "accent", "spoiler"].includes(slot),
                      )
                      .map(([slot, color]) => (
                        <i
                          key={slot}
                          title={slot + " #" + color}
                          style={{ background: "#" + color }}
                        />
                      ))}
                  </span>
                  <span
                    className={p.ready && p.online ? "driverReady" : undefined}
                  >
                    {!p.online ? "Reconnecting" : p.ready ? "Ready" : "Waiting"}
                  </span>
                </div>
              ))}
              {state.preparing ? (
                <>
                  <h2>Race preparation</h2>
                  <p>Loading the circuit for all drivers?</p>
                  {host && (
                    <button onClick={() => send({ type: "cancel" })}>
                      Back to lobby
                    </button>
                  )}
                </>
              ) : (
                <div className="gridActions">
                  <button
                    onClick={() => {
                      send({ type: "ready", ready: false });
                      garage.setState({
                        open: true,
                        preview: kart().model,
                        angle: 2.08,
                      });
                    }}
                  >
                    Garage
                  </button>
                  <button
                    className="readyToggle"
                    aria-label={me?.ready ? "Unready" : "Ready"}
                    aria-pressed={!!me?.ready}
                    onClick={() => send({ type: "ready", ready: !me?.ready })}
                  >
                    {me?.ready ? "Unready" : "Ready"}
                  </button>
                  {host && (
                    <button
                      className="go"
                      disabled={!canPrepare(state)}
                      onClick={() => send({ type: "prepare" })}
                    >
                      Prepare race
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          </>
        ) : (
          <fieldset
            className="roomOptions"
            disabled={status !== "Disconnected"}
          >
            <div className="roomSetup">
              {player && (
                <button onClick={() => setAsGuest(!asGuest)}>
                  {signed
                    ? "Racing as @" + player.username + " / Switch to guest"
                    : "Use @" + player.username}
                </button>
              )}
              {!signed && (
                <label>
                  Nickname
                  <input
                    maxLength={20}
                    placeholder="Driver name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              )}
              <div
                className="visibilityChoice"
                role="group"
                aria-label="Room visibility"
              >
                {(["private", "public"] as const).map((kind) => (
                  <button
                    key={kind}
                    aria-pressed={visibility === kind}
                    onClick={() => setVisibility(kind)}
                  >
                    {kind === "private" ? "Private" : "Public"}
                  </button>
                ))}
              </div>
              <button className="go" onClick={() => connect()}>
                Create Room
              </button>
              <div className="joinWithCode">
                <input
                  aria-label="Room code"
                  maxLength={6}
                  placeholder="Room code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
                />
                <button onClick={() => connect(code)}>Join Room</button>
              </div>
            </div>
            <RoomBrowser join={connect} />
          </fieldset>
        )}
        {note && <p role="alert">{note}</p>}
        <button
          className="exit"
          onClick={() => {
            stopDrive();
            leave();
            close();
          }}
        >
          {state ? "Leave Room / Main Menu" : "Return to Main Menu"}
        </button>
      </div>
    </div>
  );
}

function LiveFeed({ drive }: { drive: NetworkDrive }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => refresh((n) => n + 1), 150);
    return () => clearInterval(timer);
  }, []);
  const target = drive.target;
  const car = drive.latest?.cars.find((c) => c.id === target?.player.id);
  return target && car ? (
    <Feed
      name={target.player.nickname}
      speed={car.kart.speed}
      position={car.position}
      progress={car.progress}
      cycle={(d) => drive.cycle(d)}
    />
  ) : null;
}
export function Feed({
  name,
  speed,
  position,
  progress,
  cycle,
}: {
  name: string;
  speed: number;
  position?: number;
  progress?: number;
  cycle: (n: number) => void;
}) {
  return (
    <aside className="feed" key={name}>
      <button aria-label="Previous racer" onClick={() => cycle(-1)}>
        &#8249;
      </button>
      <div>
        WATCHING · {name}
        <br />P{position} · {Math.round(Math.abs(speed) * 3.6)} km/h ·{" "}
        {progress}%
      </div>
      <button aria-label="Next racer" onClick={() => cycle(1)}>
        &#8250;
      </button>
    </aside>
  );
}
