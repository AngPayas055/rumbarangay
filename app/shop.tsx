import { useEffect, useState } from "react";
import {
  garage,
  syncGarage,
  level,
  paintFor,
  buy,
  type Kind,
} from "../game/garage";
const kinds = ["wheels", "skin", "avatar"] as const;
export function GarageBalance() {
  const wallet = garage((s) => s.wallet);
  if (!wallet) return null;
  return (
    <div className="garageBalance">
      <div className="pitBalance">
        <b>LV {level(wallet.xp)}</b>
        <span>{wallet.xp % 500} / 500 EXP</span>
        <strong>◆ {wallet.gold} GOLD</strong>
      </div>
      <progress max={500} value={wallet.xp % 500} aria-label="Level progress" />
    </div>
  );
}

export function Shop() {
  const owner = garage((s) => s.owner),
    wallet = garage((s) => s.wallet),
    preview = garage((s) => s.preview),
    paints = garage((s) => s.paints),
    busy = garage((s) => s.busy),
    error = garage((s) => s.error);
  const trial = garage((s) => s.tryOn);
  const [slot, select] = useState<Kind | "history">("wheels");
  if (!owner)
    return (
      <p>
        Sign in to earn gold and collect cosmetics. Guest paint stays on this
        device.
      </p>
    );
  const paint = paintFor(preview);
  function wear(kind: Kind, id?: string) {
    garage.setState({
      tryOn: null,
      paints: { ...paints, [preview]: { ...paint, [kind]: id } },
    });
  }
  return (
    <div className="pitShop" role="region" aria-label="Cosmetics and history">
      {error && (
        <div role="alert">
          {error}{" "}
          <button disabled={busy} onClick={() => void syncGarage()}>
            Refresh
          </button>
        </div>
      )}
      {wallet ? (
        <>
          {wallet.revision === 0 && (
            <p>Select Kart to save this device’s free paint to your account.</p>
          )}
          <div className="pitTabs" role="group" aria-label="Garage categories">
            {[...kinds, "history" as const].map((k) => (
              <button
                key={k}
                aria-pressed={slot === k}
                onClick={() => {
                  garage.setState({ tryOn: null });
                  select(k);
                }}
              >
                {k}
              </button>
            ))}
          </div>
          {slot === "history" ? (
            <>
              <p>Last 50 transactions · Philippine time</p>
              {!wallet.history.length && (
                <p>
                  Finish with another signed-in racer to earn your first reward.
                </p>
              )}
              {wallet.history.map((row) => (
                <div className="pitLine" key={row.id}>
                  <span>
                    {wallet.catalog.find((i) => i.id === row.item)?.title ??
                      "Race finish"}
                    <small>
                      {new Date(row.created).toLocaleString("en-PH", {
                        timeZone: "Asia/Manila",
                      })}
                    </small>
                  </span>
                  <b>
                    +{row.xp} EXP · {row.gold > 0 ? "+" : ""}
                    {row.gold} G
                  </b>
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="pitLine">
                Standard {slot}
                <button
                  disabled={busy}
                  aria-pressed={!paint[slot]}
                  onClick={() => wear(slot)}
                >
                  {paint[slot] ? "Use stock" : "Selected"}
                </button>
              </div>
              {wallet.catalog
                .filter(
                  (i) =>
                    i.kind === slot &&
                    (i.available || wallet.owned.includes(i.id)),
                )
                .map((i) => {
                  const owned = wallet.owned.includes(i.id),
                    locked = i.minimum > level(wallet.xp),
                    active = paint[slot] === i.id;
                  return (
                    <div className="pitLine" key={i.id}>
                      <button
                        className="previewItem"
                        aria-pressed={trial?.id === i.id}
                        disabled={busy}
                        onClick={() =>
                          garage.setState({
                            tryOn: trial?.id === i.id ? null : i,
                          })
                        }
                      >
                        {i.title}{" "}
                        <span>
                          {trial?.id === i.id ? "Previewing" : "Preview"}
                        </span>
                        <small>
                          {owned
                            ? "Owned"
                            : "LV " + i.minimum + " · " + i.price + " gold"}
                        </small>
                      </button>
                      <button
                        disabled={
                          busy || (!owned && (locked || wallet.gold < i.price))
                        }
                        aria-pressed={active}
                        onClick={async () => {
                          if (owned) wear(slot, i.id);
                          else if (await buy(i)) {
                            const current = garage.getState();
                            garage.setState({
                              tryOn: null,
                              paints: {
                                ...current.paints,
                                [preview]: {
                                  ...paintFor(preview),
                                  [slot]: i.id,
                                },
                              },
                            });
                          }
                        }}
                      >
                        {active
                          ? "Selected"
                          : owned
                            ? "Equip"
                            : locked
                              ? "Locked"
                              : i.price
                                ? "Buy · " + i.price + " G"
                                : "Claim"}
                      </button>
                    </div>
                  );
                })}
              <p>
                Purchases are permanent. Select Kart to save equipment. Earn
                with two verified finishers, up to five rewards per group per
                hour.
              </p>
            </>
          )}
        </>
      ) : busy ? (
        "Syncing garage…"
      ) : null}
    </div>
  );
}
export function Reward({ race }: { race: string }) {
  const [line, set] = useState("Checking race rewards…");
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>,
      tries = 0;
    async function check() {
      const w = await syncGarage({ op: "view", race });
      if (!live) return;
      const r = w?.result;
      if (!r && ++tries < 6) {
        timer = setTimeout(check, 1200);
        return;
      }
      if (!r) set("Rewards pending · Check Garage history");
      else if (!r.id)
        set(
          "No reward · Requires two eligible finishers and group limit available",
        );
      else
        set(
          (level(r.total_xp) > level(r.total_xp - r.xp) ? "LEVEL UP! " : "") +
            "LV " +
            level(r.total_xp) +
            "   +" +
            r.xp +
            " EXP   ◆ +" +
            r.gold +
            " GOLD",
        );
    }
    void check();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [race]);
  return (
    <div className="pitReward" role="status" key={line}>
      {line}
    </div>
  );
}
