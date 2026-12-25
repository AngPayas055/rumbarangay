import { useRace } from "../game/session";

import {
  memo,
  useImperativeHandle,
  useRef,
  type Ref,
  type ReactNode,
} from "react";
import type { Pose } from "../game/minimap";
export type MarkerUpdate = (kart: Pose) => void;
type Participant = Pose & {
  id: string;
  kind: "racer" | "ai" | "traffic";
  position?: number;
};
type Props = {
  ref: Ref<MarkerUpdate>;
  participants?: readonly Participant[];
  local?: Pose;
  renderParticipant?: (p: Participant) => ReactNode;
};

const Outline = memo(function Outline() {
  const course = useRace((s) => s.course);
  const { map } = course;
  const bridge = course.environment === "strait";
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path
        d={map.path}
        stroke="#e6effa"
        fill="none"
        strokeWidth={bridge ? 2.6 : 6}
      />

      {!bridge && map.direction && (
        <path
          transform={map.transform(map.direction)}
          d="M-7 4L0 -5L7 4"
          fill="none"
          stroke="#10203b"
          strokeWidth="7"
        />
      )}
      {!bridge && map.direction && (
        <path
          transform={map.transform(map.direction)}
          d="M-7 4L0 -5L7 4"
          fill="none"
          stroke="#e6effa"
          strokeWidth="3.5"
        />
      )}
      {[course.finish].map(
        (line, i) =>
          line && (
            <path
              key={i}
              transform={map.transform(line)}
              d="M-10 0H10"
              stroke="#36ef93"
              strokeWidth="5"
            />
          ),
      )}
      {bridge &&
        [0.18, 0.68]
          .map((t) => course.gates[Math.floor(t * course.gates.length)])
          .map((p, i) => (
            <path
              key={i}
              transform={map.transform(p)}
              d="M-3 3L0 -3L3 3"
              stroke="#ffdc36"
              strokeWidth={2}
              fill="none"
            />
          ))}
    </g>
  );
});
function RaceGates() {
  const {
    map,
    gates,
    finish: startLine,
    environment,
  } = useRace((s) => s.course);
  const trial = useRace((s) => s.mode === "trial" || s.mode === "quick"),
    next = useRace((s) => s.next);
  if (!trial) return null;
  return (
    <>
      {gates.map((gate, i) => {
        if (environment !== "circuit" && next !== i) return null;
        const { x, y } = map.project(gate);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={next === i ? 6 : environment === "strait" ? 2 : 3.6}
            fill={i < next ? "#438498" : "#34ffdf"}
            stroke={next === i ? "#fff" : "#10203b"}
            strokeWidth={next === i ? 2.5 : 1.3}
          />
        );
      })}
      {next === gates.length && (
        <circle
          transform={map.transform(startLine)}
          r="9"
          fill="none"
          stroke="white"
          strokeWidth="2"
        />
      )}
    </>
  );
}
function Rivals() {
  const racers = useRace((s) => s.standings);
  const map = useRace((s) => s.course.map);
  return racers
    .filter((r) => r.id !== "player" && !r.finish)
    .map((r) => (
      <circle
        key={r.id}
        data-racer={r.id}
        transform={map.transform(r)}
        r={4.1}
        stroke="#0b1e35"
        strokeWidth={1.5}
        fill={"#" + r.color}
      >
        <title>{r.name}</title>
      </circle>
    ));
}
export const Minimap = memo(function Minimap({
  ref,
  participants,
  local,
  renderParticipant,
}: Props) {
  const map = useRace((s) => s.course.map);
  // A whole mountain circuit fits in 200 units. Keep nearby karts
  // visible beside the local arrow, with a line to their exact position.
  const occupied = local ? [map.project(local)] : [];
  function marker(p: Participant) {
    const point = map.project(p);
    let x = point.x,
      y = point.y;
    if (local) {
      for (
        let i = 0;
        i < 24 &&
        occupied.some((q, j) => Math.hypot(q.x - x, q.y - y) < (j ? 10 : 16));
        i++
      ) {
        const angle = (i * Math.PI) / 4,
          d = 17 + 11 * Math.floor(i / 8);
        x = point.x + d * Math.cos(angle);
        y = point.y + d * Math.sin(angle);
      }
      occupied.push({ x, y });
    }
    return (
      <g key={p.id} transform={`translate(${point.x} ${point.y})`}>
        {(x !== point.x || y !== point.y) && (
          <line
            x2={x - point.x}
            y2={y - point.y}
            stroke="#fff"
            strokeWidth={1}
          />
        )}
        <g
          transform={`translate(${x - point.x} ${y - point.y}) rotate(${(p.yaw * 180) / Math.PI})`}
        >
          {renderParticipant?.(p)}
        </g>
      </g>
    );
  }
  const arrow = useRef<SVGPathElement>(null);
  useImperativeHandle(
    ref,
    () => (kart) => {
      const el = arrow.current;
      if (!el) return;
      const next = map.transform(kart);
      if (el.getAttribute("transform") !== next)
        el.setAttribute("transform", next);
    },
    [map],
  );
  return (
    <svg
      className="minimap"
      viewBox="0 0 200 200"
      role="img"
      aria-label="Track map and kart heading"
    >
      <Outline />
      <RaceGates />
      <Rivals />
      {renderParticipant && participants?.map(marker)}
      <path
        ref={arrow}
        transform="translate(-50 -50)"
        d="M0 -12L9 9L0 5L-9 9Z"
        stroke="#08152b"
        strokeWidth="2.5"
        strokeLinejoin="round"
        fill="#ffdc36"
      />
    </svg>
  );
});
