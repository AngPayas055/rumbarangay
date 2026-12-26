import { rules } from "../game/gates";
import { validSeats, type Identity } from "./accounts";
import { startRecording } from "./history";
import { Driving, controls } from "./driving";
import { Room, type Client } from "@colyseus/core";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { models } from "../game/roster";
import {
  alphabet,
  canPrepare,
  type Lobby,
  type PublicRoom,
  type Guest,
  type Command,
} from "../shared/lobby";

const hex = z.string().regex(/^[a-f0-9]{6}$/i);
const kart = z
  .object({
    model: z.enum(models),
    paint: z.object({ body: hex, accent: hex, spoiler: hex }).strict(),
  })
  .strict();
export const guest = z
  .object({
    nickname: z
      .string()
      .transform((s) =>
        s
          .normalize("NFKC")
          .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
          .trim()
          .replace(/ +/g, " "),
      )
      .pipe(
        z
          .string()
          .max(20)
          .regex(/[\p{L}\p{N}]/u),
      ),
    kart,
  })
  .strict();
const command: z.ZodType<Command> = z.union([
  z
    .object({
      type: z.enum(["loaded", "failed"]),
      run: z.number().int().positive(),
    })
    .strict(),
  z.object({ type: z.enum(["sync", "prepare", "cancel"]) }).strict(),
  z.object({ type: z.literal("ready"), ready: z.boolean() }).strict(),
  z.object({ type: z.literal("kart"), kart }).strict(),
  z
    .object({
      type: z.literal("circuit"),
      circuit: z.enum(["juanico", "marilaque", "highland"]),
    })
    .strict(),
]);
const active = new Set<string>();
function allocate() {
  let code: string;
  do {
    code = Array.from(
      { length: 6 },
      () => alphabet[randomInt(alphabet.length)],
    ).join("");
  } while (active.has(code));
  active.add(code);
  return code;
}
// Only publish display fields. Account identities and private codes stay in the room.
const listings = new Map<string, PublicRoom>();
const subscribers = new Set<(data: string) => void>();
function notifyBrowser() {
  if (!subscribers.size) return;
  const data = JSON.stringify([...listings.values()]);
  for (const send of subscribers) send(data);
}
export function watchRooms(send: (data: string) => void) {
  send(JSON.stringify([...listings.values()]));
  subscribers.add(send);
  return () => subscribers.delete(send);
}

export class RaceRoom extends Room {
  maxClients = 8;
  private lobby!: Lobby;
  private limits = new WeakMap<Client, { until: number; count: number }>();
  private drive?: Driving;
  private members = new Map<string, Identity>();
  private record?: ReturnType<typeof startRecording>;
  private timer?: ReturnType<typeof setInterval>;
  private traffic = new WeakMap<Client, { until: number; count: number }>();
  onCreate({ grace, hz }: { grace: number; hz: number }) {
    this.roomId = allocate();
    const isPublic = this.roomName === "public";
    this.setPrivate(!isPublic);
    this.lobby = {
      isPublic,
      code: this.roomId,
      players: [],
      host: "",
      circuit: "juanico",
      preparing: false,
      driving: false,
      hz,
      run: 0,
      loaded: 0,
      grace,
    };
    this.onMessage("*", (client, channel, data) => {
      if (channel === "input" || channel === "ping") {
        let budget = this.traffic.get(client);
        if (!budget || Date.now() >= budget.until) {
          budget = { until: Date.now() + 1000, count: 0 };
          this.traffic.set(client, budget);
        }
        if (++budget.count > hz * 2 + 6) return;
        if (channel === "ping") {
          if (typeof data === "number" && Number.isFinite(data))
            client.send("pong", data);
          return;
        }
        if (!this.lobby.driving || this.drive?.frame.countdown) return;
        const result = controls.safeParse(data);
        if (result.success) this.drive?.accept(client.sessionId, result.data);
        return;
      }
      let limit = this.limits.get(client);
      if (!limit || Date.now() >= limit.until) {
        limit = { until: Date.now() + 1000, count: 0 };
        this.limits.set(client, limit);
      }
      if (++limit.count > 20) {
        if (limit.count === 21)
          client.send("notice", "Slow down and try again.");
        return;
      }
      const result = command.safeParse(data);
      if (
        channel !== "command" ||
        !result.success ||
        !this.apply(client, result.data)
      )
        client.send("notice", "That change is unavailable.");
    });
  }
  async permitsReturn(
    id: string,
    resolve: () => Promise<Identity | undefined>,
  ) {
    const account = this.members.get(id);
    if (!account) return true;
    return (await resolve())?.digest === account.digest;
  }
  private publish() {
    const s = this.lobby;
    this.broadcast("lobby", s);
    if (!s.isPublic) return;
    const host = s.players.find((p) => p.id === s.host);
    if (!host) {
      if (listings.delete(s.code)) notifyBrowser();
      return;
    }
    const entry: PublicRoom = {
      code: s.code,
      host: host.nickname,
      circuit: s.circuit,
      players: s.players.length,
      capacity: this.maxClients,
      status: s.driving
        ? "Racing"
        : s.preparing
          ? "Preparing"
          : !host.online
            ? "Reconnecting"
            : s.players.length >= this.maxClients
              ? "Full"
              : "Open",
    };
    if (JSON.stringify(listings.get(s.code)) === JSON.stringify(entry)) return;
    listings.set(s.code, entry);
    notifyBrowser();
  }
  canJoin() {
    const s = this.lobby;
    return (
      !this.locked &&
      !this.hasReachedMaxClients() &&
      !s.preparing &&
      !s.driving &&
      s.players.length < this.maxClients &&
      (!s.isPublic || s.players.some((p) => p.id === s.host && p.online))
    );
  }
  private apply(c: Client, m: Command) {
    const s = this.lobby,
      p = s.players.find((p) => p.id === c.sessionId);
    if (!p?.online) return false;
    if (m.type === "sync") {
      c.send("lobby", s);
      return true;
    }
    if (s.driving) return false;
    if (m.type === "loaded" || m.type === "failed") {
      const drive = this.drive;
      if (!drive || m.run !== s.run) return false;
      if (m.type === "failed") {
        this.cancel();
        this.broadcast("notice", "A circuit failed to load. Try again.");
      } else {
        if (drive.loaded.has(p.id)) return true;
        drive.loaded.add(p.id);
        s.loaded = drive.loaded.size;
        if (s.loaded === s.players.length) void this.authorizeStart(drive);
      }
      this.publish();
      return true;
    }
    if (s.preparing && m.type !== "cancel") return false;
    if (m.type === "ready") p.ready = m.ready;
    else if (m.type === "kart") {
      if (JSON.stringify(p.kart) === JSON.stringify(m.kart)) return true;
      p.kart = m.kart;
      p.ready = false;
    } else if (s.host !== p.id) return false;
    else if (m.type === "circuit") {
      if (s.circuit === m.circuit) return true;
      s.circuit = m.circuit;
      s.players.forEach((p) => (p.ready = false));
    } else if (m.type === "prepare" && canPrepare(s)) {
      s.run++;
      try {
        this.drive = new Driving(s);
      } catch {
        c.send("notice", "Circuit unavailable.");
        return true;
      }
      const run = s.run;
      this.clock.setTimeout(() => {
        if (s.run === run && s.preparing && !s.driving) {
          this.cancel();
          this.broadcast("notice", "Loading timed out.");
          this.publish();
        }
      }, 60000);
      delete s.race;
      s.preparing = true;
      if (s.players.length < this.maxClients) void this.lock();
    } else if (m.type === "cancel" && s.preparing) this.cancel();
    else return false;
    this.publish();
    return true;
  }
  private async authorizeStart(drive: Driving) {
    if (this.members.size) {
      const valid = await validSeats([...this.members.values()]).catch(
        () => false,
      );
      if (this.drive !== drive) return;
      if (!valid) {
        this.cancel();
        this.broadcast(
          "notice",
          "Account check failed. Rejoin after signing in or play as a guest.",
        );
        this.publish();
        return;
      }
    }
    this.record = startRecording(this.lobby, this.members);
    this.startDriving(drive);
    if (this.members.size) this.publish();
  }
  private startDriving(drive: Driving) {
    this.lobby.driving = true;
    this.lobby.race = drive.race;
    void this.lock();
    const interval = 1000 / this.lobby.hz;
    // Keep the room clock running for lobby timers between races.
    drive.frame.countdown = rules.countdownMs;
    const started = performance.now() + rules.countdownMs;
    let simulated = 0;
    this.timer = setInterval(() => {
      const now = performance.now() - started;
      if (now < 0) {
        drive.frame.countdown = Math.ceil(-now);
        this.broadcast("frame", drive.frame);
        return;
      }
      drive.frame.countdown = 0;
      // Bound physics catch-up without discarding time from the race clock.
      simulated = Math.max(simulated, now - interval * 5);
      if (now - simulated < interval) return;
      const { results, secondsLeft } = drive.race;
      const count = results.length;
      while (now - simulated >= interval) {
        drive.tick(simulated);
        simulated += interval;
        if (drive.complete) {
          this.finish();
          this.publish();
          return;
        }
      }
      if (count !== results.length || secondsLeft !== drive.race.secondsLeft)
        this.publish();
      this.broadcast("frame", drive.frame);
    }, Math.floor(interval));
  }
  private finish() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.lobby.driving = false;
    if (this.lobby.race) {
      delete this.lobby.race.secondsLeft;
      this.record?.(this.lobby.race.results);
    }
    this.record = undefined;
    this.lobby.players.forEach((p) => (p.ready = false));
    this.cancel();
  }
  private cancel() {
    this.drive = undefined;
    this.lobby.loaded = 0;
    this.lobby.preparing = false;
    void this.unlock();
  }
  onJoin(
    c: Client,
    { player, identity }: { player: Guest; identity?: Identity },
  ) {
    const s = this.lobby;
    if (s.preparing || s.driving || s.players.length >= this.maxClients)
      throw Error("Room full or preparing");
    if (identity) {
      if (
        [...this.members.values()].some((m) => m.playerId === identity.playerId)
      )
        throw Error("Player already joined");
      this.members.set(c.sessionId, identity);
    }
    s.host ||= c.sessionId;
    s.players.push({ ...player, id: c.sessionId, online: true, ready: false });
    this.publish();
  }
  async onLeave(c: Client, consented: boolean) {
    const s = this.lobby,
      p = s.players.find((p) => p.id === c.sessionId);
    if (!p) return;
    p.online = p.ready = false;
    this.drive?.disconnect(p.id);
    if (s.preparing && !s.driving) this.cancel();
    if (!consented) {
      this.publish();
      try {
        await this.allowReconnection(c, s.grace);
        p.online = true;
        this.publish();
        return;
      } catch {
        /* Seat expired. */
      }
    }
    this.members.delete(p.id);
    this.drive?.remove(p.id);
    s.players = s.players.filter((other) => other !== p);
    if (s.host === p.id)
      s.host = (s.players.find((p) => p.online) ?? s.players[0])?.id ?? "";
    if (s.driving && this.drive?.complete) this.finish();
    this.publish();
  }
  onDispose() {
    clearInterval(this.timer);
    active.delete(this.roomId);
    if (listings.delete(this.roomId)) notifyBrowser();
  }
}
