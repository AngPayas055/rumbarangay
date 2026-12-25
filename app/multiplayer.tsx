import { useEffect, useRef, useState } from "react";
import { useAccount, lobbyEndpoint } from "./accounts";
import type { Room } from "colyseus.js";
import { NetworkDrive, useNetwork } from "../game/network";
import { circuits, loadTrack } from "../game/catalog";
import { time } from "../game/race";
import { choose } from "../game/session";
import { useHud } from "../game/input";
import { Garage } from "./garage";
import { garage, paintFor } from "../game/garage";
import {
  canPrepare,
  codePattern,
  tracks,
  type Lobby,
  type Command,
  type Circuit,
} from "../shared/lobby";
import "./multiplayer.css";

function kart() {
  const model = garage.getState().selected;
  return { model, paint: paintFor(model) };
}
type Session = { room?: Room; active: boolean; grace: number };
export function Multiplayer({ close }: { close: () => void }) {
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
  const session = useRef<Session | undefined>(undefined);
  const open = garage((s) => s.open);
  function leave() {
    const current = session.current;
    if (current) {
      current.active = false;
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
  const classified = state?.race?.results.some((result) => result.id === id);
  const run = state?.preparing && !classified ? state.run : undefined;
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
        choose("practice", track);
      })
      .catch(() => {
        if (!controller.signal.aborted) send({ type: "failed", run });
      });
    return () => controller.abort();
  }, [run, circuit, id]);
  async function connect(join: boolean) {
    if (session.current) return;
    if (!signed && !name.trim()) return setNote("Enter a nickname.");
    if (join && !codePattern.test(code))
      return setNote("Check the six-character room code.");
    const current: Session = { active: true, grace: 15 };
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
        room.onMessage("pong", (stamp) =>
          setPing(Math.round(performance.now() - stamp)),
        );
        const game = useNetwork.getState().drive;
        if (game) game.connected = true;
        room.onMessage("lobby", (s: Lobby) => {
          if (!current.active) return;
          current.grace = s.grace;
          latest.current = s;
          if (
            !s.preparing ||
            s.race?.results.some((result) => result.id === room.sessionId)
          )
            stopDrive();
          else useNetwork.getState().drive?.update(s);
          setState(s);
        });
        room.onLeave(async () => {
          if (!current.active) return;
          current.room = undefined;
          useNetwork.getState().drive?.interrupt();
          setPing(undefined);
          setStatus("Reconnecting");
          const expired = () =>
            fail("Connection lost. Join again with the room code.");
          const timeout = setTimeout(expired, current.grace * 1000);
          const until = Date.now() + current.grace * 1000;
          while (current.active && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            if (!current.active) return;
            try {
              const next = await client.reconnect(room.reconnectionToken);
              clearTimeout(timeout);
              attach(next);
              return;
            } catch {
              /* retry until grace expires */
            }
          }
          clearTimeout(timeout);
          expired();
        });
        send({ type: "sync" });
        if (!latest.current?.preparing) send({ type: "kart", kart: kart() });
      }
      const guest = signed
        ? { account: true, kart: kart() }
        : { nickname: name, kart: kart() };
      attach(
        await (join
          ? client.joinById(code, guest)
          : client.create("private", guest)),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      fail(
        message === "Sign in again"
          ? "Session expired. Sign in again or join as a guest."
          : message === "Room full or preparing"
            ? "Room is full or preparing a race."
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
  if (state?.race && classified && dismissed !== state.run) {
    const { results, secondsLeft, circuit } = state.race;
    const waiting = state.players.filter(
      (p) => state.driving && !results.some((r) => r.id === p.id),
    );
    return (
      <div className="race-panel">
        <section className="online" aria-label="Multiplayer standings">
          <div className="lobbyBar">
            <small>{tracks[circuit]}</small>
            <strong>{status}</strong>
          </div>
          <h1>{state.driving ? "Finished" : "Race results"}</h1>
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
                  <td>{"dnf" in result ? result.dnf : time(result.timeMs)}</td>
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
                  setDismissed(state.run);
                }}
              >
                Ready for rematch
              </button>
              <button onClick={() => setDismissed(state.run)}>
                Back to lobby
              </button>
            </div>
          )}
          <button
            className="exit"
            onClick={() => {
              leave();
              close();
            }}
          >
            Leave Room / Main Menu
          </button>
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
    <div className="race-panel circuitScreen">
      <div className="online" role="region" aria-label="Multiplayer">
        <div className="lobbyBar">
          <small>Private rooms</small>
          <strong role="status">{status}</strong>
        </div>
        <h1>Multiplayer</h1>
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
                    {Object.entries(p.kart.paint).map(([slot, color]) => (
                      <i
                        key={slot}
                        title={slot + " #" + color}
                        style={{ background: "#" + color }}
                      />
                    ))}
                  </span>
                  <span>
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
          <fieldset disabled={status !== "Disconnected"}>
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
            <button className="go" onClick={() => connect(false)}>
              Create Room
            </button>
            <label>
              Room code
              <input
                maxLength={6}
                placeholder="Enter six characters"
                value={code}
                onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
              />
            </label>
            <button onClick={() => connect(true)}>Join Room</button>
          </fieldset>
        )}
        {note && <p role="alert">{note}</p>}
        <button
          className="exit"
          onClick={() => {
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
