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
        "error" in (await administer(ids[0], { op: "ban", name: names[2] })),
      );
      assert.ok(
        "ok" in (await administer(ids[0], { op: "suspend", name: names[2] })),
      );
      assert.ok(
        "ok" in (await administer(ids[1], { op: "ban", name: names[2] })),
      );
      assert.ok(
        "error" in
          (await administer(ids[0], { op: "suspend", name: names[2] })),
      );
      assert.ok(
        "ok" in (await administer(ids[1], { op: "restore", name: names[2] })),
      );
      const run = (i: number, op: string, extra = {}) =>
        administer(ids[i], { op, ...extra });
      for (const op of ["grant", "remove", "publish", "withdraw", "restore"]) {
        assert.ok(
          "error" in
            (await run(0, op, {
              name: names[2],
              kind: "maintenance",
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
          (await run(1, "publish", { kind: "maintenance", body: " " })),
      );
      assert.ok(
        "ok" in
          (await run(1, "publish", { kind: "maintenance", body: "Test" })),
      );
      const view = await run(0, "dashboard", { name: names[2] });
      assert.ok(
        "history" in view &&
          view.history?.length === 14 &&
          view.notices?.[0].body === "Test" &&
          view.profile.starts === 0,
      );
      assert.ok("ok" in (await run(1, "withdraw", { kind: "maintenance" })));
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
