import fs from "node:fs";
const ways = {},
  nodes = {};
const ids = [
  1409951182, 1557301195, 1557301197, 1557301194, 653676345, 769916311,
  311105374, 769916312, 173114207, 259873650, 1125773124, 126308583, 1560435071,
  1560426002, 1560421448, 1551959339, 906016746, 1569465228, 1569465238,
  1569465229, 1569465237, 1191514447, 906016744, 61015155, 68954124, 68954125,
  68954129, 68954208, 245231992,
];
for (const path of process.argv.slice(2)) {
  const data = JSON.parse(fs.readFileSync(path, "utf8"));
  for (const e of data.elements) {
    if (e.type === "node") nodes[e.id] = [e.lon, e.lat];
    if (e.type === "way" && ids.includes(e.id)) ways[e.id] = e;
  }
}
const source = {
  license:
    "OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright",
  ways: {},
};
for (const id of ids) {
  const w = ways[id];
  source.ways[id] = {
    version: w.version,
    coordinates: w.nodes.map((i) => {
      if (!nodes[i]) throw Error("Missing " + i);
      return nodes[i];
    }),
  };
}
fs.writeFileSync("public/geo/osm.json", JSON.stringify(source));
