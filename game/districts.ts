import type { Scene } from "@babylonjs/core/scene";
import { districtArt } from "./district-art";
import { nearCampus } from "./hospital";
import { nearest } from "./track";
import type { StraitData } from "./registry";

type Point = { x: number; z: number };
type Frame = Point & { yaw: number; y: number };
function inside(p: Point, ring: Point[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (
      a.z > p.z !== b.z > p.z &&
      p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x
    )
      hit = !hit;
  }
  return hit;
}
function offset(p: Frame, r: number, d = 0) {
  return {
    x: p.x + r * Math.cos(p.yaw) + d * Math.sin(p.yaw),
    z: p.z - r * Math.sin(p.yaw) + d * Math.cos(p.yaw),
  };
}
const white = "fff2ce",
  glass = "224358",
  red = "d04d38",
  teal = "0d797c",
  yellow = "ffb925",
  dark = "263744";
export function districts(scene: Scene, route: Frame[], geo: StraitData) {
  const { place, label, finish } = districtArt(scene);
  const { mid, spine, points, land } = geo;
  const distance = (p: Point) => nearest(p.x, p.z, points).distance;
  let seed = 83;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list: string[]) => list[Math.floor(random() * list.length)];
  // Local +Z runs into a lot. Storefronts and porches face the street.
  function lot(site: Point, yaw: number, level = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    function block(
      color: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      pitch = 0,
      roll = 0,
      detail = false,
    ) {
      place(
        color,
        site.x + c * x + s * z,
        level + y,
        site.z - s * x + c * z,
        w,
        h,
        d,
        yaw,
        pitch,
        roll,
        detail ? "detail" : "solid",
      );
    }
    function sign(text: string, bg: string, y: number, z: number, w: number) {
      label(text, bg, site.x + s * z, level + y, site.z + c * z, w, yaw);
    }
    return { block, sign };
  }
  function building(site: Point, yaw: number, urban: boolean, shop: boolean) {
    const { block: b, sign } = lot(site, yaw);
    const wall = pick(
      urban
        ? ["efaa62", "83c8ba", "f0d6ab", "c7c6bb", "df836b"]
        : ["bd844e", "e9be7f", "bc6944", "90b77d"],
    );
    const roof = pick([red, teal, "48779b", "99504a"]);
    const floors = urban ? 1 + Math.floor(random() * 4) : 1;
    const width = urban ? 13 + random() * 4 : 8 + random() * 4;
    const h = floors * 3.8;
    b("cbbca4", 0, 0.1, -1, width + 1, 0.35, 12);
    b(wall, 0, h / 2, 0, width, h, 8);
    for (let j = 0; j < floors; j++) {
      const y = j * 3.8;
      b(white, 0, y + 3.7, 0, width + 0.65, 0.4, 8.7);
      b(glass, 0, y + 2, -4.06, width - 1.4, 1.95, 0.15);
      for (const x of [-0.32, -0.12, 0.12, 0.32])
        b(white, x * width, y + 2, -4.2, 0.19, 2, 0.22, 0, 0, true);
      if (j > 0) {
        b(roof, 0, y + 0.62, -4.68, width - 0.6, 0.68, 0.28);
        b(glass, width / 2 + 0.02, y + 2, 0, 0.1, 1.7, 5);
        b(glass, -width / 2 - 0.02, y + 2, 0, 0.1, 1.7, 5);
      }
    }
    if (urban && floors > 1) {
      b(roof, 0, h + 0.28, 0, width + 0.65, 0.34, 8.7);
      b("acb4ac", -2, h + 1.1, 1, 3, 1.4, 3);
      b("4685a3", 2, h + 1.55, 2, 1.9, 2.3, 1.9);
    } else {
      for (const s of [-1, 1])
        b(roof, 0, h + 1, s * 2.4, width + 1, 0.36, 5.45, s * 0.37);
    }
    b("704839", 0, 1.5, -4.21, 1.9, 2.85, 0.25);
    if (!shop) {
      for (const s of [-1, 1])
        b(white, s * (width / 2 - 0.5), 1.7, -5.6, 0.35, 3.4, 0.35);
      b(roof, 0, 3.28, -5.2, width + 0.1, 0.26, 2.9, -0.12);
      return;
    }
    const brand = pick([
      "TINDANG LINA",
      "SARI-SARI",
      "ISLA BAKERY",
      "KAPE KANTO",
      "BAYANI MART",
    ]);
    sign(brand, roof, 4.55, -4.95, 9);
    for (let i = -5; i <= 5; i++)
      b(i % 2 ? white : roof, i * 0.92, 3.25, -5.38, 0.93, 0.28, 2.8, -0.19);
    b("865036", 0, 0.75, -5.4, 7, 1.4, 1);
    for (let j = -4; j <= 4; j++)
      b(
        pick([yellow, red, "62bc66"]),
        j * 0.68,
        1.75,
        -5.45,
        0.53,
        0.63,
        0.6,
        0,
        0,
        true,
      );
  }
  function vehicle(site: Point, yaw: number, type: number) {
    const { block: b } = lot(site, yaw);
    const color = pick([red, teal, "3976c0", yellow]);
    const jeep = type === 0,
      trike = type === 1;
    const len = jeep ? 6.5 : trike ? 2.9 : 4.6;
    const width = jeep ? 2.4 : 1.95;
    b(color, 0, 0.85, 0, width, 0.9, len);
    b(glass, 0, 1.67, 0.32, width - 0.22, jeep ? 1.25 : 0.87, len - 1.2);
    b(
      jeep ? "c6d2d5" : color,
      0,
      jeep ? 2.38 : 2.15,
      0.32,
      width + 0.16,
      0.22,
      len - 0.7,
    );
    b(white, 0, 0.78, -len / 2, width + 0.1, 0.27, 0.22);
    for (const s of [-1, 1]) {
      for (const j of [-1, 1])
        b("212d39", s * width * 0.5, 0.5, j * len * 0.32, 0.32, 0.85, 0.87);
      b(yellow, s * 0.7, 1.15, -len / 2, 0.39, 0.24, 0.1);
      if (jeep) {
        b(yellow, s * 1.21, 1.18, 0, 0.08, 0.32, len);
        for (let j = -1; j <= 2; j++)
          b(white, s * 1.11, 1.75, j * 1.15, 0.13, 1.25, 0.13);
      }
    }
    if (trike) {
      b(dark, 1.43, 0.51, -1.4, 0.32, 1, 1);
      b("adafa5", 1.43, 1.1, -0.5, 0.4, 0.28, 2, 0.38);
      b(dark, 1.43, 1.2, 0.48, 0.65, 0.23, 1.5);
    }
  }
  function court(site: Point, yaw: number) {
    const { block: b } = lot(site, yaw);
    b(teal, 0, 0.08, 0, 20, 0.28, 15);
    b(white, 0, 0.26, 0, 0.16, 0.05, 15);
    for (const s of [-1, 1]) {
      b(white, 0, 0.26, s * 7, 19, 0.05, 0.15);
      b(red, s * 7, 0.25, 0, 5, 0.04, 5);
      b(dark, s * 9, 2.5, 0, 0.22, 5, 0.22);
      b(white, s * 8.9, 4.5, 0, 0.24, 1.8, 3);
      b(red, s * 8.4, 3.86, 0, 0.95, 0.14, 0.92);
    }
  }
  function stop(site: Point, yaw: number) {
    const { block: b, sign } = lot(site, yaw);
    b("acb3aa", 0, 0.16, 0, 8, 0.38, 3.8);
    for (const s of [-1, 1]) b(teal, s * 3.45, 2, 0, 0.3, 4, 0.35);
    b(teal, 0, 4, 0, 8.5, 0.35, 4.2, 0.12);
    b(yellow, 0, 1, 0.4, 7, 0.4, 1.1);
    b(white, 0, 2, 0.93, 7, 1, 0.25);
    sign("SAKAYAN", teal, 3.7, -2.14, 5);
  }
  function palm(site: Point, base = 0) {
    const h = 6 + random() * 8,
      yaw = random() * 6;
    place("966339", site.x, base + h / 2, site.z, 0.65, h, 0.65, yaw);
    for (let i = 0; i < 6; i++) {
      const a = yaw + (i * Math.PI) / 3;
      place(
        i % 2 ? "318640" : "56ae41",
        site.x + 1.97 * Math.sin(a),
        base + h,
        site.z + 1.97 * Math.cos(a),
        1.7,
        0.52,
        4.8,
        a,
        0.18 + random() * 0.32,
      );
    }
    place("72bd40", site.x, base + h + 0.85, site.z, 2, 0.6, 4, yaw, -0.39);
  }
  function grove(site: Point) {
    const h = 5 + random() * 6;
    place("765132", site.x, h / 2, site.z, 0.91, h, 0.91);
    for (let j = -1; j <= 1; j++) {
      place(
        ["338343", "64b43b", "44993c"][j + 1],
        site.x + 2.3 * j,
        h - Math.abs(j) * 1.4,
        site.z + j,
        5.8,
        4.8,
        5.4,
        j * 0.7,
        0.19,
        j * 0.25,
      );
    }
  }
  function boat(site: Point, yaw: number) {
    const { block: b } = lot(site, yaw, -3.1);
    b(red, 0, 0.12, 0, 2.7, 1.1, 11);
    b(white, 0, 0.68, 0, 3, 0.33, 11.6);
    for (const s of [-1, 1]) {
      b(white, 0, 0.51, s * 2, 8.5, 0.18, 0.28);
      b(teal, s * 4, 0.24, 0, 0.45, 0.42, 9);
      b(white, s, 1.7, 0, 0.16, 2, 3);
    }
    b(yellow, 0, 2.78, 0, 3.5, 0.21, 5);
  }

  function board(p: Frame, text: string, wide = false) {
    const w = wide ? 10 : 6;
    const site = offset(p, 11.4 + w / 2);
    if (distance(site) < 10.6 + w / 2) return;
    const { block: b, sign } = lot(site, p.yaw, p.y);
    b("838e89", 0, 2.6, 0, 0.28, 5.2, 0.28);
    b(dark, 0, 5.25, 0, w + 0.24, w / 4 + 0.24, 0.25);
    sign(text, wide ? "12685a" : "135681", 5.25, -0.15, w);
  }
  // Samples are ~4 m apart. Leave each bridge carriageway free of street furniture.
  const first = route.findIndex(
    (p) => p.x === geo.finish.x && p.z === geo.finish.z,
  );
  let km = 1,
    m = 0;
  for (let j = 0; j < route.length; j++) {
    const i = (first + j) % route.length,
      p = route[i],
      q = route[(i + 1) % route.length];
    m += Math.hypot(q.x - p.x, q.z - p.z);
    if (m >= km * 1000) {
      const deck = i < spine.length || (i >= mid && i < mid + spine.length);
      const site = offset(p, deck ? 10.25 : 11.25);
      if (distance(site) > (deck ? 10.2 : 10.6)) {
        const { block: b, sign } = lot(site, p.yaw, p.y);
        b(yellow, 0, deck ? 1.8 : 1.3, 0, 1.5, deck ? 1.6 : 2.6, 0.65);
        sign("KM " + km, dark, 2, -0.34, 1.52);
        km++;
      }
    }
  }
  for (const [i, name] of [
    [first + 33, "TO SAMAR"],
    [route.length - 50, "H  CABALAWAN"],
    [257, "MABUHAY SAMAR"],
    [mid - 39, "TO LEYTE"],
    [mid + 255, "MABUHAY LEYTE"],
    [first - 65, "BRGY. SILANG"],
    [810, "BRGY. BAYBAY"],
  ] as const)
    board(route[i], name, true);
  const urbanStart = mid + spine.length;
  for (let i = spine.length; i < route.length; i += 6) {
    if (i >= mid && i < urbanStart) continue;
    const p = route[i],
      leyte = i >= urbanStart;
    const ring = land[leyte ? 0 : 1];
    const town = leyte
      ? p.y < 4
      : (i < 310 || i > mid - 85 || Math.floor(i / 95) % 4 === 0) && p.y < 3;
    const n = Math.floor(i / 6);
    for (const s of [-1, 1]) {
      const yaw = p.yaw + (s * Math.PI) / 2;
      const site = offset(p, s * ((town ? 25 : 34) + random() * 5));
      if (
        !inside(site, ring) ||
        nearCampus(geo.hospital, site.x, site.z) ||
        distance(site) < 24
      )
        continue;
      if (town) {
        const civic = leyte && (n + s) % 19 === 0;
        if (civic) court(site, yaw);
        else
          building(
            site,
            yaw + (random() - 0.5) * 0.09,
            leyte,
            (n + s) % 3 === 0,
          );
        const curb = offset(p, s * 14.7);
        if (
          p.y < 0.1 &&
          distance(curb) > 13.7 &&
          distance(offset(p, s * 10.8, -12)) > 10 &&
          distance(offset(p, s * 10.8, 12)) > 10 &&
          !nearCampus(geo.hospital, curb.x, curb.z)
        ) {
          const { block: b } = lot(curb, p.yaw);
          b("c7bda4", 0, 0.03, 0, 7.8, 0.18, 23.8);
          if ((n + s) % 11 === 0) stop(curb, yaw);
          else if ((n + s) % 3 === 0)
            vehicle(
              curb,
              p.yaw + (s < 0 ? Math.PI : 0),
              Math.floor(random() * 3),
            );
          else if (n % 2 === 0) palm(offset(p, s * 16, 5));
        }
      } else {
        if (n % 4 === 0) grove(site);
        else palm(site);
        if (!leyte) {
          for (let j = 1; j < 4; j++) {
            const tree = offset(p, s * (32 + j * 11), random() * 9);
            if (inside(tree, ring) && distance(tree) > 25) palm(tree);
          }
          if (n % 2 === 0) {
            const field = offset(p, s * 102);
            if (inside(field, ring) && distance(field) > 60) {
              const { block: b } = lot(field, yaw);
              for (let j = -2; j <= 2; j++) {
                b(
                  pick(["b1ce45", "e3cd52", "83bd3d"]),
                  0,
                  0.01,
                  j * 12,
                  46,
                  0.1,
                  11.4,
                );
                b("819436", 0, 0.12, j * 12 + 5.8, 46, 0.3, 0.48);
              }
            }
          }
        }
        if (n % 3 === 0) {
          const hill = offset(p, s * (150 + random() * 90));
          if (
            inside(hill, ring) &&
            distance(hill) > 105 &&
            !nearCampus(geo.hospital, hill.x, hill.z, true)
          )
            place(
              pick(["368969", "488e62", "347565"]),
              hill.x,
              -7,
              hill.z,
              135 + random() * 45,
              62 + random() * 86,
              127,
              yaw,
              0,
              0,
              "hill",
            );
        }
      }
    }
  }
  // Streetlights and parallel distribution lines. Limit spans to level blocks.
  for (let i = urbanStart; i < route.length - 9; i += 9) {
    const p = route[i],
      q = route[i + 9];
    if (p.y > 0.2) continue;
    const a = offset(p, 11.4),
      b = offset(q, 11.4);
    if (distance(a) < 10.9 || nearCampus(geo.hospital, a.x, a.z)) continue;
    const { block } = lot(a, p.yaw);
    block("78838a", 0, 5, 0, 0.32, 10, 0.32);
    block("525967", 0, 9.6, 0, 2.6, 0.22, 0.2);
    block("535f69", -1, 7.4, 0, 2.3, 0.17, 0.24, 0, -0.18);
    block("fff4b0", -2.3, 7.58, 0, 1.1, 0.26, 0.48);
    if (q.y > 0.2 || distance(b) < 10.9 || nearCampus(geo.hospital, b.x, b.z))
      continue;
    for (const s of [-1, 1]) {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      place(
        dark,
        (a.x + b.x) / 2 + s * 0.87 * Math.cos(p.yaw),
        9.8,
        (a.z + b.z) / 2 - s * 0.87 * Math.sin(p.yaw),
        0.061,
        0.061,
        Math.hypot(dx, dz),
        Math.atan2(dx, dz),
        0,
        0,
        "detail",
      );
    }
  }
  // Inland ridges, palm-fringed shores and small fishing settlements along the strait.
  for (let i = 0; i < 650; i++) {
    const site = { x: random() * 900 - 475, z: random() * 930 - 450 };
    const island = land.findIndex((r) => inside(site, r));
    if (island < 0 || nearCampus(geo.hospital, site.x, site.z, true)) continue;
    const gap = distance(site);
    if (gap < 48) continue;
    if (island < 2 && gap > 115 && i % 6 === 0)
      place(
        "338368",
        site.x,
        -12,
        site.z,
        118,
        70 + random() * 89,
        104,
        random() * 5,
        0,
        0,
        "hill",
      );
    else if (island === 1 && i % 7 === 0 && gap > 80)
      building(site, random() * 6, false, false);
    else if (i % 3 === 0) grove(site);
    else palm(site);
  }
  for (const ring of land.slice(2)) {
    const center = ring.reduce(
      (sum, p) => ({
        x: sum.x + p.x / ring.length,
        z: sum.z + p.z / ring.length,
      }),
      { x: 0, z: 0 },
    );
    if (distance(center) > 23) palm(center);
  }
  for (const [x, z, r] of [
    [-64, 65, 26],
    [159, -103, 34],
    [-61, 193, 21],
    [-22, -215, 29],
  ]) {
    if (
      land.some((ring) => inside({ x, z }, ring)) ||
      distance({ x, z }) < r + 20
    )
      continue;
    place("e8cd83", x, -3, z, r * 2, 5, r * 2, 0, 0, 0, "hill");
    place("63aa48", x, -1, z, r * 1.2, 7, r * 1.2, 0, 0, 0, "hill");
    for (let j = -1; j <= 1; j++)
      palm({ x: x + j * 3, z: z + random() * 3 }, 2);
  }
  for (const [x, z] of [
    [-61, -58],
    [12, -110],
    [95, -69],
    [-50, 111],
    [39, 132],
    [181, -233],
    [73, 362],
    [-12, 38],
    [16, -48],
  ]) {
    if (!land.some((r) => inside({ x, z }, r)) && distance({ x, z }) > 18)
      boat({ x, z }, random() * 6);
  }
  finish();
}
