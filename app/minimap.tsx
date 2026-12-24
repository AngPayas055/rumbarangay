import { useRace } from "../game/session";
import { gates } from "../game/gates";
import {
  memo,
  useImperativeHandle,
  useRef,
  type Ref,
  type ReactNode,
} from "react";
import { track, startLine } from "../game/track";
import { projectCourse, type Course, type Pose } from "../game/minimap";

const course: Course = { points: track, closed: true, start: startLine };
const map = projectCourse(course);
export type MarkerUpdate = (kart: Pose) => void;
type Participant = Pose & {
  id: string;
  kind: "racer" | "ai" | "traffic";
  position?: number;
};
type Props = {
  ref: Ref<MarkerUpdate>;
  participants?: readonly Participant[];
  renderParticipant?: (p: Participant) => ReactNode;
};

const Outline = memo(function Outline() {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={map.path} stroke="#e6effa" fill="none" strokeWidth="6" />
      {map.direction && (
        <path
          transform={map.transform(map.direction)}
          d="M-7 4L0 -5L7 4"
          fill="none"
          stroke="#10203b"
          strokeWidth="7"
        />
      )}
      {map.direction && (
        <path
          transform={map.transform(map.direction)}
          d="M-7 4L0 -5L7 4"
          fill="none"
          stroke="#e6effa"
          strokeWidth="3.5"
        />
      )}
      {[course.start, course.finish].map(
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
      {course.checkpoints?.map((p, i) => {
        const { x, y } = map.project(p);
        return <circle key={i} cx={x} cy={y} r="4" fill="#34ffdf" />;
      })}
    </g>
  );
});
function RaceGates() {
  const trial = useRace((s) => s.mode === "trial"),
    next = useRace((s) => s.next);
  if (!trial) return null;
  return (
    <>
      {gates.map((gate, i) => {
        const { x, y } = map.project(gate);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={next === i ? 6 : 3.6}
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
export const Minimap = memo(function Minimap({
  ref,
  participants,
  renderParticipant,
}: Props) {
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
    [],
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
      {renderParticipant &&
        participants?.map((p) => (
          <g key={p.id} transform={map.transform(p)}>
            {renderParticipant(p)}
          </g>
        ))}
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
