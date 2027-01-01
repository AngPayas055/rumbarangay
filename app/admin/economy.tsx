import { useState, useEffect } from "react";
import { request } from "../accounts";
import type { Item } from "../../game/garage";
type Report = {
  rules: { xp: number; gold: number; revision: number };
  catalog: Item[];
  totals: { earned: string; spent: string; events: string };
  recent: {
    created: string;
    username: string;
    item: string | null;
    xp: number;
    gold: number;
  }[];
};
export function Economy() {
  const [report, set] = useState<Report>(),
    [owner, user] = useState(""),
    [busy, lock] = useState(false),
    [message, say] = useState("");
  useEffect(() => {
    let live = true;
    request("me")
      .then(async ({ profile }) => {
        const username = profile.username;
        const data = await request("garage", { username, op: "manage" });
        if (live) {
          user(username);
          set(data);
        }
      })
      .catch(() => {
        if (live) say("Unable to load economy.");
      });
    return () => {
      live = false;
    };
  }, []);
  async function send(data: Record<string, unknown>) {
    lock(true);
    say("");
    try {
      set(await request("garage", { username: owner, ...data }));
      say(data.op === "manage" ? "Updated totals." : "Saved and audited.");
    } catch (err) {
      say(err instanceof Error ? err.message : "Save failed.");
    } finally {
      lock(false);
    }
  }
  const r = report?.rules;
  return (
    <div className="rcBox">
      <p role="status">{message}</p>
      {report && r && (
        <fieldset disabled={busy}>
          <h2>Gold flow</h2>
          <p>
            {report.totals.earned} earned · {report.totals.spent} spent ·{" "}
            {report.totals.events} transactions
          </p>
          <button onClick={() => void send({ op: "manage" })}>
            Refresh economy
          </button>
          <h2>Reward per eligible finish</h2>
          <form
            className="economyRow"
            key={r.revision}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void send({
                op: "rules",
                revision: r.revision,
                xp: Number(f.get("xp")),
                gold: Number(f.get("gold")),
              });
            }}
          >
            <label>
              EXP
              <input
                required
                name="xp"
                type="number"
                min="0"
                max="1000"
                defaultValue={r.xp}
              />
            </label>
            <label>
              Gold
              <input
                required
                name="gold"
                type="number"
                min="0"
                max="250"
                defaultValue={r.gold}
              />
            </label>
            <button>Save rewards</button>
          </form>
          <h2>Cosmetics</h2>
          <p>
            Unlisted items remain usable by owners. All five chassis are free.
          </p>
          {report.catalog.map((i) => (
            <form
              className="economyRow"
              key={i.id + i.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void send({
                  op: "catalog",
                  revision: i.revision,
                  item: i.id,
                  price: Number(f.get("price")),
                  minimum: Number(f.get("minimum")),
                  available: f.has("listed"),
                });
              }}
            >
              <strong>
                {i.title} · {i.kind}
              </strong>
              <label>
                Gold
                <input
                  required
                  name="price"
                  type="number"
                  min="0"
                  max="100000"
                  defaultValue={i.price}
                />
              </label>
              <label>
                Level
                <input
                  required
                  name="minimum"
                  type="number"
                  min="1"
                  max="100"
                  defaultValue={i.minimum}
                />
              </label>
              <label>
                <input
                  name="listed"
                  type="checkbox"
                  defaultChecked={i.available}
                />{" "}
                Listed
              </label>
              <button>Save</button>
            </form>
          ))}
          <h2>Latest transactions · PHT</h2>
          {report.recent.map((t, i) => (
            <div className="economyRow" key={i}>
              <strong>@{t.username}</strong>
              {new Date(t.created).toLocaleString("en-PH", {
                timeZone: "Asia/Manila",
              })}{" "}
              ·{" "}
              {report.catalog.find((item) => item.id === t.item)?.title ??
                "Race finish"}{" "}
              · {t.xp} EXP · {t.gold} G
            </div>
          ))}
        </fieldset>
      )}
    </div>
  );
}
