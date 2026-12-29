import { useBackdrop } from "./use-backdrop";
import { Admin } from "./admin";
import { useEffect, useState, useRef } from "react";
import { request, useAccount } from "./accounts";
import { useNetwork } from "../game/network";
import "./social.css";
type Friend = {
  name: string;
  status: string;
  friend: boolean;
  unread: number;
  invited: boolean;
};
type Snapshot = {
  staff?: string;
  friends: Friend[];
  blocked: string[];
  canInvite: boolean;
};
export function Social({ visible }: { visible: boolean }) {
  const user = useAccount((s) => s.profile?.username);
  return user ? <Panel key={user} visible={visible} /> : null;
}
function Panel({ visible }: { visible: boolean }) {
  const [admin, showAdmin] = useState(false);
  const [open, setOpen] = useState(false),
    [state, setState] = useState<Snapshot>({
      friends: [],
      blocked: [],
      canInvite: false,
    }),
    [query, setQuery] = useState(""),
    [found, setFound] = useState<string[]>([]),
    [notice, say] = useState("");
  const [chat, setChat] = useState("");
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
    (f) => f.unread || f.invited || f.status === "Incoming",
  ).length;
  const activeChat = state.friends.find((f) => f.name === chat && f.friend);
  function dismiss() {
    setOpen(false);
    showAdmin(false);
    setChat("");
    say("");
    setQuery("");
    setFound([]);
  }
  const backdrop = useBackdrop(
    activeChat || (admin && state.staff) ? undefined : dismiss,
  );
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
        <div className="crewShade" {...backdrop}>
          <div
            role="dialog"
            aria-label={activeChat ? "Chat with @" + chat : "Friends"}
            className="crew"
          >
            {activeChat ? (
              <Chat
                key={chat}
                name={chat}
                state={state}
                close={() => setChat("")}
              />
            ) : (
              <>
                <div className="crewRow crewHead">
                  <h2>Friends</h2>
                  {state.staff && (
                    <button onClick={() => showAdmin(!admin)}>Staff</button>
                  )}
                  <button onClick={dismiss}>Close</button>
                </div>
                {admin && state.staff ? (
                  <Admin close={() => showAdmin(false)} />
                ) : (
                  <>
                    <form
                      className="crewRow crewSearch"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void act("search", query.trim());
                      }}
                    >
                      <input
                        aria-label="Search username"
                        placeholder="Find a driver by username"
                        required
                        minLength={3}
                        maxLength={20}
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setFound([]);
                          say("");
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
                          <button onClick={() => act("request", n)}>
                            Add friend
                          </button>
                          <button onClick={() => act("block", n)}>Block</button>
                          <button
                            onClick={async () => {
                              if (confirm("Report @" + n + " for cheating?")) {
                                try {
                                  const r = await request("social", {
                                    op: "report",
                                    name: n,
                                    reason: "Cheating",
                                  });
                                  say(r.ok ? "Reported" : r.error);
                                } catch {
                                  say("Report failed");
                                }
                              }
                            }}
                          >
                            Report
                          </button>
                        </div>
                      ))}
                    {state.blocked.map((n) => (
                      <button key={n} onClick={() => act("unblock", n)}>
                        Unblock @{n}
                      </button>
                    ))}
                    {!state.friends.length && !found.length && !notice && (
                      <p className="crewEmpty">
                        Search for a driver to add your first friend.
                      </p>
                    )}
                    {state.friends.map((f) => (
                      <div className="crewRow crewFriend" key={f.name}>
                        <strong>
                          @{f.name}
                          <small
                            className={
                              f.status === "Offline" ? "crewOffline" : undefined
                            }
                          >
                            {f.status === "Sent"
                              ? "Request sent"
                              : f.status === "Incoming"
                                ? "Friend request"
                                : f.status}
                          </small>
                        </strong>
                        {f.friend && (
                          <button
                            className="crewPrimary"
                            onClick={() => setChat(f.name)}
                          >
                            Chat{" "}
                            {f.unread > 0 && (
                              <span className="crewBadge">{f.unread}</span>
                            )}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                "Block @" + f.name + " and remove friendship?",
                              )
                            )
                              void act("block", f.name);
                          }}
                        >
                          Block
                        </button>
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
                                if (
                                  !f.friend ||
                                  confirm("Remove @" + f.name + "?")
                                )
                                  void act("remove", f.name);
                              }}
                            >
                              {f.friend ? "Remove" : "Cancel"}
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

type Message = { id: string; mine: boolean; body: string; sent: string };
function Chat({
  name,
  state,
  close,
}: {
  name: string;
  state: Snapshot;
  close: () => void;
}) {
  const [items, set] = useState<Message[]>([]),
    [draft, type] = useState(""),
    [notice, say] = useState(""),
    [sending, busy] = useState(false),
    [more, show] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const last = items[items.length - 1]?.id;
  useEffect(() => {
    const el = log.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [last]);
  const paged = useRef(false);
  async function load(n: string, before?: string) {
    try {
      const r = await request("social", { op: "chat", name: n, before });
      if (!r.messages) {
        say(r.error);
        set([]);
        return;
      }
      if (before) paged.current = true;
      if (before || !paged.current) show(r.messages.length === 40);
      set((old) => {
        return [
          ...new Map<string, Message>(
            [...old, ...r.messages].map((m) => [m.id, m]),
          ).values(),
        ].sort((a, b) => Number(BigInt(a.id) - BigInt(b.id)));
      });
    } catch {
      say("Unable to load messages");
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => void load(name), 0);
    return () => clearTimeout(timer);
  }, [name, state]);
  return (
    <div className="crewChat" role="region" aria-label="Private messages">
      <div className="crewRow">
        <strong>
          <small>Private chat</small>@{name}
        </strong>
        <button onClick={close}>Close chat</button>
      </div>
      <div
        ref={log}
        className="crewHistory"
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 36;
        }}
      >
        {!items.length && !notice && (
          <p className="crewEmpty">Send a message to start the conversation.</p>
        )}
        {more && (
          <button onClick={() => load(name, items[0]?.id)}>
            Older messages
          </button>
        )}
        {items.map((m) => (
          <div key={m.id} className={m.mine ? "crewMine" : "crewTheirs"}>
            <small>
              {m.mine ? "You" : name} &middot;{" "}
              {new Date(m.sent).toLocaleString(undefined, {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </small>
            <div>{m.body}</div>
            {!m.mine && (
              <button
                onClick={async () => {
                  if (!confirm("Report this message for abuse?")) return;
                  try {
                    const r = await request("social", {
                      op: "report",
                      name,
                      reason: "Abuse",
                      message: m.id,
                    });
                    say(r.ok ? "Message reported" : r.error);
                  } catch {
                    say("Report failed");
                  }
                }}
              >
                Report
              </button>
            )}
          </div>
        ))}
      </div>
      <form
        className="crewRow"
        onSubmit={async (e) => {
          e.preventDefault();
          if (sending || !draft.trim()) return;
          busy(true);
          try {
            const r = await request("social", {
              op: "send",
              name,
              body: draft,
            });
            if (!r.ok) return say(r.error);
            say("");
            follow.current = true;
            type("");
            await load(name);
          } catch {
            say("Check history before retrying.");
          } finally {
            busy(false);
          }
        }}
      >
        <input
          aria-label="Message"
          value={draft}
          maxLength={500}
          disabled={sending}
          placeholder="Private message"
          onChange={(e) => type(e.target.value)}
        />
        <button className="crewPrimary" disabled={sending || !draft.trim()}>
          {sending ? "Sending?" : "Send"}
        </button>
      </form>
      <p role="status">{notice}</p>
    </div>
  );
}
