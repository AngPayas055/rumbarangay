const assert = require("node:assert/strict");
const { Client } = require("colyseus.js");
const [play, rooms, commit, build] = process.argv.slice(2);
const deadline = setTimeout(() => process.exit(1), 20000);

async function get(url) {
  const response = await fetch(url, { redirect: "error", cache: "no-store" });
  assert.equal(response.status, 200);
  return response;
}

async function probe() {
  assert.match(await (await get(play + "/")).text(), /_next\/static/);
  assert.equal((await (await get(rooms + "/health")).json()).ok, true);
  if (commit) {
    const versions = await Promise.all([play, rooms].map(async host => {
      const response = await get(host + "/version");
      assert.match(response.headers.get("cache-control") || "", /no-store/);
      return response.json();
    }));
    assert.deepEqual(...versions);
    assert.equal(versions[0].commit, commit);
    assert.equal(versions[0].build, build);
    assert.equal(versions[0].environment, process.env.PROBE_ENV || "production");
  }
  const client = new Client(rooms.replace(/^http/, "ws"));
  const room = await client.create("private", {
    nickname: "Release check",
    kart: { model: "Agila", paint: { body: "334455", accent: "ffffff", spoiler: "000000" } },
  });
  await room.leave();
  clearTimeout(deadline);
  console.log("Game, health and private room passed");
}

probe().catch(error => {
  console.error(error.message);
  process.exit(1);
});
