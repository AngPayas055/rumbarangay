import { rates, resolveKart } from "./economy";
import { admit, running } from "./maintenance";
import { updateRoom, rooms as socialRooms } from "./social";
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
// One live race per account on this single Colyseus process. The session
// cookie survives a browser restart, while seat credentials stay in the room.
const racing = new Map<string, RaceRoom>();
export function recoveryFor(identity: Identity) {
  return racing.get(identity.playerId)?.recovery(identity);
}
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
    this.clock.setInterval(() => {
      for (const client of this.clients) {
        const at = performance.now();
        this.probes.set(client, { at });
        client.send("probe", at);
      }
    }, 5000);
    this.onMessage("*", (client, channel, data) => {
      if (channel === "echo") {
        const probe = this.probes.get(client);
        if (probe && probe.at === data && probe.ms === undefined)
          probe.ms = Math.round(performance.now() - probe.at);
        return;
      }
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
      const member = this.members.get(client.sessionId);
      if (
        channel === "command" &&
        member &&
        result.success &&
        result.data.type === "kart" &&
        !this.lobby.preparing &&
        !this.lobby.driving
      ) {
        const seat = this.lobby.players.find((p) => p.id === client.sessionId);
        if (!seat) return;
        seat.ready = false;
        this.publish();
        const edit = Symbol();
        this.edits.set(client, edit);
        void resolveKart(member.playerId, result.data.kart)
          .then((kart) => {
            if (
              this.edits.get(client) === edit &&
              this.members.get(client.sessionId) === member
            )
              this.apply(client, { type: "kart", kart });
          })
          .catch(() => client.send("notice", "Garage unavailable."))
          .finally(() => {
            if (this.edits.get(client) === edit) this.edits.delete(client);
          });
        return;
      }
      if (
        channel !== "command" ||
        !result.success ||
        !this.apply(client, result.data)
      )
        client.send("notice", "That change is unavailable.");
    });
  }
  private edits = new WeakMap<Client, symbol>();
  private waiting = new Map<
    string,
    { id: string; until: number; run: number; abandon: () => void }
  >();
  recovery(identity: Identity) {
    for (const [token, seat] of this.waiting) {
      const account = this.members.get(seat.id);
      if (
        account?.playerId === identity.playerId &&
        account.digest === identity.digest &&
        seat.until > Date.now() &&
        this.lobby.driving &&
        seat.run === this.lobby.run &&
        !this.lobby.race?.results.some((r) => r.id === seat.id)
      ) {
        return {
          code: this.roomId,
          run: seat.run,
          token: this.roomId + ":" + token,
          abandon: seat.abandon,
        };
      }
    }
  }
  private releaseAccounts() {
    for (const { playerId } of this.members.values())
      if (racing.get(playerId) === this) racing.delete(playerId);
  }
  async permitsReturn(
    token: string,
    resolve: () => Promise<Identity | undefined>,
  ) {
    const seat = this.waiting.get(token);
    if (!seat) return false;
    const account = this.members.get(seat.id);
    const identity = account && (await resolve());
    return (
      (!account ||
        (identity?.digest === account.digest &&
          identity.playerId === account.playerId)) &&
      this.waiting.get(token) === seat &&
      Date.now() < seat.until
    );
  }
  private probes = new WeakMap<Client, { at: number; ms?: number }>();
  private measuredHz: number | null = null;
  private publish() {
    const s = this.lobby;
    updateRoom({
      live: () => ({
        guests: s.players.filter((p) => p.online && !this.members.has(p.id))
          .length,
        latencies: this.clients.flatMap((c) => {
          const ms = this.probes.get(c)?.ms;
          return ms === undefined
            ? []
            : [
                (s.players.find((p) => p.id === c.sessionId)?.nickname ??
                  "Driver") +
                  " " +
                  ms +
                  " ms",
              ];
        }),
        hz: s.driving ? this.measuredHz : null,
        state: s.driving ? "Racing" : s.preparing ? "Preparing" : "Lobby",
        drivers: s.players.map(
          (p) => p.nickname + (p.online ? "" : " (offline)"),
        ),
        finished: s.driving ? (s.race?.results.length ?? 0) : 0,
      }),
      code: this.roomId,
      track: s.circuit,
      count: s.players.length,
      full: s.players.length >= this.maxClients,
      racing: s.driving || s.preparing,
      public: !!s.isPublic,
      members: s.players.flatMap((p) => {
        const m = this.members.get(p.id);
        return m && p.online ? [m.playerId] : [];
      }),
    });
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
    if (m.type === "ready") {
      if (this.edits.has(c)) return false;
      p.ready = m.ready;
    } else if (m.type === "kart") {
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
      const valid = await Promise.all([
        validSeats([...this.members.values()]),
        ...[...this.members].map(async ([seat, member]) => {
          const player = this.lobby.players.find((p) => p.id === seat);
          if (!player) return false;
          const actual = await resolveKart(member.playerId, player.kart);
          return JSON.stringify(actual) === JSON.stringify(player.kart);
        }),
      ])
        .then((checks) => checks.every(Boolean))
        .catch(() => false);
      if (this.drive !== drive) return;
      if (
        !valid ||
        [...this.members.values()].some((m) => racing.has(m.playerId))
      ) {
        this.cancel();
        this.broadcast(
          "notice",
          "Account or equipment changed. Rejoin to refresh your garage.",
        );
        this.publish();
        return;
      }
    }
    const reward =
      this.members.size >= 2 ? await rates().catch(() => null) : undefined;
    const allowed = reward !== null && (await admit(rules.countdownMs));
    if (this.drive !== drive) return;
    if (
      !allowed ||
      [...this.members.values()].some((m) => racing.has(m.playerId))
    ) {
      this.cancel();
      this.broadcast(
        "notice",
        reward === null
          ? "Reward settings unavailable. Try again shortly."
          : "Maintenance scheduled. New races are paused.",
      );
      this.publish();
      return;
    }
    for (const m of this.members.values()) racing.set(m.playerId, this);
    running.add(this.roomId);
    this.record = startRecording(this.lobby, this.members, reward ?? undefined);
    if (this.record) drive.race.raceId = this.record.raceId;
    this.startDriving(drive);
    this.publish();
  }
  private startDriving(drive: Driving) {
    this.lobby.driving = true;
    this.lobby.race = drive.race;
    void this.lock();
    const interval = 1000 / this.lobby.hz;
    // Keep the room clock running for lobby timers between races.
    drive.frame.countdown = rules.countdownMs;
    const started = performance.now() + rules.countdownMs;
    this.measuredHz = null;
    let ticks = 0,
      sample = 0;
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
        ticks++;
        simulated += interval;
        if (drive.complete) {
          this.finish();
          this.publish();
          return;
        }
      }
      if (now - sample >= 2000) {
        this.measuredHz = Math.round((ticks * 1000) / (now - sample));
        ticks = 0;
        sample = now;
      }
      if (count !== results.length || secondsLeft !== drive.race.secondsLeft)
        this.publish();
      this.broadcast("frame", drive.frame);
    }, Math.floor(interval));
  }
  private finish() {
    this.releaseAccounts();
    clearInterval(this.timer);
    this.timer = undefined;
    this.lobby.driving = false;
    if (this.lobby.race) {
      delete this.lobby.race.secondsLeft;
      this.record?.(this.lobby.race.results);
    }
    running.delete(this.roomId);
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
  async onJoin(
    c: Client,
    { player, identity }: { player: Guest; identity?: Identity },
  ) {
    const s = this.lobby;
    if (identity)
      player.kart = await resolveKart(identity.playerId, player.kart);
    if (
      !(await admit()) ||
      s.preparing ||
      s.driving ||
      s.players.length >= this.maxClients
    )
      throw Error("Room full or preparing");
    if (identity) {
      if (
        racing.has(identity.playerId) ||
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
      // Colyseus rotates c.reconnectionToken on successful return.
      const token = c.reconnectionToken;
      const hold = this.allowReconnection(c, s.grace);
      this.waiting.set(token, {
        abandon: () => hold.reject(),
        id: p.id,
        run: s.run,
        until: Date.now() + s.grace * 1000,
      });
      try {
        await hold;
        this.drive?.resume(p.id);
        p.online = true;
        this.publish();
        return;
      } catch {
        /* Seat expired. */
      } finally {
        this.waiting.delete(token);
      }
    }
    const account = this.members.get(p.id);
    if (account && racing.get(account.playerId) === this)
      racing.delete(account.playerId);
    this.members.delete(p.id);
    this.drive?.remove(p.id);
    s.players = s.players.filter((other) => other !== p);
    if (s.host === p.id)
      s.host = (s.players.find((p) => p.online) ?? s.players[0])?.id ?? "";
    if (s.driving && this.drive?.complete) this.finish();
    this.publish();
  }
  onDispose() {
    running.delete(this.roomId);
    this.releaseAccounts();
    clearInterval(this.timer);
    socialRooms.delete(this.roomId);
    active.delete(this.roomId);
    if (listings.delete(this.roomId)) notifyBrowser();
  }
}
