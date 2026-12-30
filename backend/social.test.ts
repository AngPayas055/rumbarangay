import { admit, running, readWindow } from "./maintenance";
import { startOutbox } from "./history";
import { administer } from "./admin";
import { test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "./database";
import { social, updateRoom } from "./social";
import { randomUUID } from "node:crypto";
test(
  "friendship and private invitations",
  { skip: process.env.ACCOUNT_TESTS !== "1" },
  async () => {
    const names = ["Alpha", "Bravo", "Delta"].map(
      (x) => x + randomUUID().slice(0, 7),
    );
    const ids: string[] = [];
    try {
      for (const n of names)
        ids.push(
          (
            await pool.query(
              "INSERT INTO players(username,email,password_hash,verified) VALUES($1,$2,'disabled',true) RETURNING id",
              [n, n.toLowerCase() + "@example.test"],
            )
          ).rows[0].id,
        );
      const call = (i: number, op: string, j: number) =>
        social(ids[i], { op, name: names[j] });
      assert.deepEqual(await call(0, "search", 1), { matches: [names[1]] });
      assert.ok("ok" in (await call(0, "request", 1)));
      assert.ok("error" in (await call(0, "accept", 1)));
      assert.ok("ok" in (await call(1, "reject", 0)));
      assert.ok("ok" in (await call(0, "request", 1)));
      assert.ok("ok" in (await call(1, "accept", 0)));
      const room = {
        code: "ABCDEFG",
        members: [ids[0]],
        count: 1,
        racing: false,
        full: false,
        public: false,
        track: "juanico",
      };
      updateRoom(room);
      assert.ok("error" in (await call(0, "invite", 2)));
      assert.ok("ok" in (await call(0, "invite", 1)));
      assert.ok("error" in (await call(2, "join", 0)));
      assert.deepEqual(await call(1, "join", 0), { code: room.code });
      assert.ok("error" in (await call(1, "join", 0)));
      updateRoom({ ...room, racing: true });
      assert.ok("error" in (await call(0, "invite", 1)));
      const send = () =>
        social(ids[0], { op: "send", name: names[1], body: "hello" });
      assert.ok("ok" in (await send()));
      assert.ok("error" in (await send()));
      assert.ok("error" in (await call(2, "chat", 0)));
      const chat = await call(1, "chat", 0);
      assert.ok("messages" in chat && chat.messages?.[0].body === "hello");
      const report = (i: number) =>
        social(ids[i], {
          op: "report",
          name: names[0],
          reason: "Spam",
          message: chat.messages![0].id,
        });
      assert.ok("error" in (await report(2)));
      assert.ok("ok" in (await report(1)));
      assert.ok("ok" in (await call(0, "remove", 1)));
      assert.ok("error" in (await call(1, "chat", 0)));
      assert.ok("ok" in (await call(1, "block", 0)));
      assert.ok("error" in (await call(0, "request", 1)));
      assert.ok("ok" in (await call(1, "unblock", 0)));
      assert.ok("error" in (await administer(ids[2], { op: "dashboard" })));
      await pool.query(
        "INSERT INTO staff_roles VALUES($1,'moderator'),($2,'admin')",
        [ids[0], ids[1]],
      );
      assert.ok(
        "error" in
          (await administer(ids[0], {
            op: "ban",
            detail: "Testing decision",
            name: names[2],
          })),
      );
      assert.ok(
        "ok" in
          (await administer(ids[0], {
            op: "suspend",
            detail: "Testing decision",
            name: names[2],
          })),
      );
      assert.ok(
        "ok" in
          (await administer(ids[1], {
            op: "ban",
            detail: "Testing decision",
            name: names[2],
          })),
      );
      assert.ok(
        "error" in
          (await administer(ids[0], {
            op: "suspend",
            detail: "Testing decision",
            name: names[2],
          })),
      );
      assert.ok(
        "ok" in
          (await administer(ids[1], {
            op: "restore",
            detail: "Testing decision",
            name: names[2],
          })),
      );
      const run = (i: number, op: string, extra = {}) =>
        administer(ids[i], { op, ...extra });
      for (const op of ["grant", "remove", "publish", "withdraw", "restore"]) {
        assert.ok(
          "error" in
            (await run(0, op, {
              name: names[2],
              kind: "announcement",
              end: new Date(Date.now() + 600000).toISOString(),
              body: "Test",
            })),
        );
      }
      assert.ok("error" in (await run(1, "remove", { name: names[1] })));
      assert.ok("ok" in (await run(1, "grant", { name: names[2] })));
      assert.ok("staff" in (await run(2, "dashboard")));
      assert.ok("error" in (await run(1, "ban", { name: names[2] })));
      assert.ok("ok" in (await run(1, "remove", { name: names[2] })));
      assert.ok("error" in (await run(2, "dashboard")));
      assert.ok(
        "error" in
          (await run(1, "publish", {
            kind: "announcement",
            end: new Date(Date.now() + 600000).toISOString(),
            body: " ",
          })),
      );
      assert.ok(
        "ok" in
          (await run(1, "publish", {
            kind: "announcement",
            end: new Date(Date.now() + 600000).toISOString(),
            body: "Test",
          })),
      );
      const view = await run(0, "dashboard", { name: names[2] });
      assert.ok(
        "history" in view &&
          view.history?.length === 14 &&
          view.notices?.[0].body === "Test" &&
          view.profile.starts === 0,
      );
      assert.ok(
        "ok" in
          (await run(1, "withdraw", {
            kind: "announcement",
            end: new Date(Date.now() + 600000).toISOString(),
          })),
      );
      assert.ok("error" in (await report(1)));
      const caseId = (
        await pool.query("SELECT id FROM player_reports WHERE reporter=$1", [
          ids[1],
        ])
      ).rows[0].id;
      const decision = { report: caseId, detail: "Evidence reviewed" };
      assert.ok("error" in (await run(0, "dismiss", decision)));
      assert.ok("ok" in (await run(1, "investigate", decision)));
      assert.ok(
        "ok" in (await run(1, "assign", { ...decision, name: names[1] })),
      );
      assert.ok("ok" in (await run(1, "note", decision)));
      const review = await run(1, "dashboard", {
        report: decision.report,
        term: names[0],
        status: "Investigating",
      });
      assert.ok(
        "reports" in review &&
          review.reports?.[0]?.assigned === names[1] &&
          review.reports[0].evidence === "hello" &&
          review.reports?.[0]?.history.some(
            (event: { action: string }) => event.action === "note",
          ),
      );
      assert.ok("ok" in (await run(1, "dismiss", decision)));
      assert.ok("error" in (await run(1, "resolve", decision)));
      assert.ok("error" in (await run(1, "ban", { name: names[2] })));
      assert.ok(
        "ok" in
          (await run(0, "warn", { name: names[2], detail: "Example warning" })),
      );
      startOutbox();
      const stamp = (n: number) =>
        new Date(Date.now() + n * 60000).toISOString();
      const schedule = {
        publishAt: stamp(-1),
        starts: stamp(20),
        end: stamp(40),
        body: "Service",
      };
      assert.ok("error" in (await run(0, "schedule", schedule)));
      assert.ok("ok" in (await run(1, "schedule", schedule)));
      assert.equal(await admit(), false);
      assert.ok("ok" in (await run(1, "cancel")));
      assert.equal(await admit(), true);
      running.add("test");
      assert.ok("ok" in (await run(1, "emergency", schedule)));
      assert.equal((await readWindow()).phase, "Draining");
      assert.ok("error" in (await run(1, "reopen")));
      running.clear();
      await pool.query(
        "UPDATE maintenance_window SET publish_at=now()-interval '3 hours',starts=now()-interval '2 hours',estimate=now()-interval '1 hour'",
      );
      assert.equal((await readWindow()).phase, "Maintenance");
      assert.equal(await admit(), false);
      assert.ok("error" in (await run(1, "cancel")));
      assert.ok("ok" in (await run(1, "extend", { end: stamp(90) })));
      assert.ok("ok" in (await run(1, "reopen")));
      assert.equal(await admit(), true);
      const dashboard = await administer(ids[1], { op: "dashboard" });
      assert.ok("audit" in dashboard && (dashboard.audit?.length ?? 0) >= 3);
      assert.doesNotMatch(
        JSON.stringify(dashboard),
        /example.test|password_hash|ABCDEFG|hello/,
      );
    } finally {
      await pool.query("DELETE FROM players WHERE id=ANY($1::uuid[])", [ids]);
      await pool.end();
    }
  },
);
