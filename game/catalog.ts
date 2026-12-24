import cards from "./circuit-cards.json";
import { practice, sanJuanico, define, type Track } from "./registry";
export type Card = (typeof cards)[number];
export const training = {
  ...practice,
  region: "Training grounds",
  duration: "1-2 min",
  file: "",
};
export const circuits = cards;
export async function loadTrack(
  card: Card,
  signal: AbortSignal,
): Promise<Track> {
  if (!card.file) return practice;
  const response = await fetch("/geo/" + card.file + ".json", { signal });
  if (!response.ok) throw Error("Missing circuit data");
  const data = await response.json();
  const track = card.file === "juanico" ? sanJuanico(data) : define(data);
  if (
    track.trackId !== card.trackId ||
    track.trackVersion !== card.trackVersion ||
    track.laps !== card.laps ||
    Math.abs(track.length - card.length) > 1
  )
    throw Error("Circuit data mismatch");
  return track;
}
