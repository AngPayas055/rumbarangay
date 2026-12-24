import { writeFileSync, readFileSync } from "node:fs";
import { sanJuanico, define, type Track } from "../game/registry";
import geo from "../public/geo/juanico.json";
function card(t: Track, file: string, region: string, duration: string) {
  const { trackId, trackVersion, name, description, difficulty, laps, length } =
    t;
  const preview =
    t.points
      .filter((_, i) => i % 12 === 0)
      .map((p, i) => {
        const { x, y } = t.map.project(p);
        return (i ? "L" : "M") + Math.round(x) + " " + Math.round(y);
      })
      .join("") + "Z";
  return {
    trackId,
    trackVersion,
    name,
    description,
    difficulty,
    laps,
    length: Math.round(length),
    preview,
    region,
    duration,
    file,
  };
}
const cards = [card(sanJuanico(geo), "juanico", "Eastern Visayas", "4-6 min")];
for (const [file, region] of [
  ["marilaque", "Rizal / CALABARZON"],
  ["highland", "Misamis Oriental / Northern Mindanao"],
]) {
  const path = "public/geo/" + file + ".json";

  cards.push(
    card(
      define(JSON.parse(readFileSync(path, "utf8"))),
      file,
      region,
      "5-7 min",
    ),
  );
}
writeFileSync("game/circuit-cards.json", JSON.stringify(cards, null, 2) + "\n");
