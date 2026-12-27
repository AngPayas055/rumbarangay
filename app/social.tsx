import { useEffect, useState, useRef } from "react";
import { request, useAccount } from "./accounts";
import { useNetwork } from "../game/network";
import "./social.css";
type Friend = {
  name: string;
  status: string;
  friend: boolean;
  invited: boolean;
};
type Snapshot = { friends: Friend[]; canInvite: boolean };
export function Social({ visible }: { visible: boolean }) {
  const user = useAccount((s) => s.profile?.username);
  return user ? <Panel key={user} visible={visible} /> : null;
}
function Panel({ visible }: { visible: boolean }) {
  const [open, setOpen] = useState(false),
    [state, setState] = useState<Snapshot>({ friends: [], canInvite: false }),
    [query, setQuery] = useState(""),
    [found, setFound] = useState<string[]>([]),
    [notice, say] = useState("");
  const online = useNetwork((s) => s.open);
  const rev = useRef(0);
  async function refresh() {
    const id = ++rev.current;
    const result = await request("social", { op: "list" });
    if (id === rev.current && result.friends) setState(result);
  }
  useEffect(() => {
    let stop = false;
    async function live() {
      while (!stop) {
        try {
          await refresh();
          if (stop) return;
          await request("watch");
        } catch {
          if (!stop) await new Promise((r) => setTimeout(r, 5000));
        }
      }
    }
    void live();
    return () => {
      stop = true;
      rev.current++;
    };
  }, []);
  async function act(op: string, name: string) {
    try {
      say("");
      const result = await request("social", { op, name });
      if (result.error) return say(result.error);
      if (result.matches) {
        setFound(result.matches);
        if (!result.matches.length) say("No matching drivers.");
        return;
      }
      if (result.code) {
        if (online) return say("Leave your room first.");
        useNetwork.setState({ open: true, invitation: result.code });
        setOpen(false);
        return;
      }
      if (op === "invite") say("Invitation sent for 60 seconds.");
      await refresh();
    } catch {
      say("Connection interrupted. Please try again.");
    }
  }
  const count = state.friends.filter(
    (f) => f.invited || f.status === "Incoming",
  ).length;
  if (!visible) return null;
  return (
    <>
      <button
        className="crewToggle"
        onClick={() => {
          setOpen(true);
          void refresh().catch(() => say("Reconnecting..."));
        }}
      >
        Friends {count || ""}
      </button>
      {open && (
        <div className="crewShade">
          <section role="dialog" aria-label="Friends" className="crew">
            <div className="crewRow">
              <h2>Friends</h2>
              <button onClick={() => setOpen(false)}>Close</button>
            </div>
            <form
              className="crewRow"
              onSubmit={(e) => {
                e.preventDefault();
                void act("search", query.trim());
              }}
            >
              <input
                aria-label="Search username"
                placeholder="Username (3+ letters)"
                required
                minLength={3}
                maxLength={20}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setFound([]);
                }}
              />
              <button>Search</button>
            </form>
            <p role="status">{notice}</p>
            {found
              .filter((n) => !state.friends.some((f) => f.name === n))
              .map((n) => (
                <div className="crewRow" key={n}>
                  <strong>@{n}</strong>
                  <button onClick={() => act("request", n)}>Add friend</button>
                </div>
              ))}
            {state.friends.map((f) => (
              <div className="crewRow" key={f.name}>
                <strong>
                  @{f.name} <small>{f.status}</small>
                </strong>
                {f.status === "Incoming" ? (
                  <>
                    <button onClick={() => act("accept", f.name)}>
                      Accept
                    </button>
                    <button onClick={() => act("reject", f.name)}>
                      Reject
                    </button>
                  </>
                ) : (
                  <>
                    {f.invited && !online && (
                      <button onClick={() => act("join", f.name)}>
                        Join race
                      </button>
                    )}
                    {state.canInvite && f.friend && (
                      <button onClick={() => act("invite", f.name)}>
                        Invite
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (!f.friend || confirm("Remove @" + f.name + "?"))
                          void act("remove", f.name);
                      }}
                    >
                      {f.friend ? "Remove" : "Cancel"}
                    </button>
                  </>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
