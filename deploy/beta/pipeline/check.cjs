const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  test = require("node:test"),
  crypto = require("node:crypto");
const read = (f) =>
  fs.readFileSync(path.join(__dirname, f), "utf8").replaceAll("\r\n", "\n");
const json = (f) => JSON.parse(read(f + ".json"));
const yaml = require("js-yaml");
const flow = yaml.load(read("../../../.github/workflows/beta-release.yml"));
test("workflow and environment gates", () => {
  assert.deepEqual(flow.on.push.branches, ["beta-staging"]);
  assert.deepEqual(json("branch-policy"), {
    name: "beta-staging",
    type: "branch",
  });
  assert.equal(flow.jobs.deploy.needs, "rehearse");
  assert.equal(flow.jobs.deploy.environment, "beta-deploy");
  assert.equal(flow.jobs.deploy.permissions["id-token"], "write");
  assert.equal(flow.jobs.rehearse.permissions["id-token"], undefined);
  assert.match(flow.jobs.deploy.if, /github.ref_protected/);
  assert.equal(json("environment").can_admins_bypass, false);
  assert.equal(json("environment").prevent_self_review, false);
  assert.deepEqual(json("environment").reviewers, []);
  assert.equal(flow.concurrency["cancel-in-progress"], false);
  assert.match(read("rehearse.sh"), /services.sh rollback "\$prior"/);
});
test("OIDC rejects wrong repo, ref, event, audience, environment and workflow", () => {
  const subject = require("./oidc.cjs");
  const env = {
    GITHUB_REPOSITORY: "AngPayas055/rumbarangay",
    GITHUB_REPOSITORY_OWNER_ID: "42253989",
    GITHUB_REPOSITORY_ID: "1509497746",
  };
  const c = {
    iss: "https://token.actions.githubusercontent.com",
    aud: "sts.amazonaws.com",
    workflow:"Protected beta release", environment:"beta-deploy", event_name: "push",
    workflow_ref:
      "AngPayas055/rumbarangay/.github/workflows/beta-release.yml@refs/heads/beta-staging",
    ref: "refs/heads/beta-staging",
    repository: env.GITHUB_REPOSITORY,
    repository_owner_id: "42253989",
    repository_id: "1509497746",
    sub: "repo:AngPayas055@42253989/rumbarangay@1509497746:environment:beta-deploy",
  };
  assert.equal(subject(c, env), c.sub);
  for (const [key, value] of Object.entries({
    iss: "other",
    aud: "other",
    ref: "refs/heads/main",
    workflow:"wrong", environment:"wrong", event_name: "pull_request",
    workflow_ref: "other",
    sub: c.sub.replace("beta-deploy", "production"),
    repository: "other",
    repository_id: "123",
  }))
    assert.throws(() => subject({ ...c, [key]: value }, env));
});
test("only beta services, volumes, networks and identities", () => {
  const stack = yaml.load(read("compose.yaml"));
  assert.equal(stack.name, "rumbarangay-beta");
  assert.deepEqual(Object.keys(stack.services), [
    "beta-web",
    "beta-rooms",
    "beta-migrate",
  ]);
  for (const s of Object.values(stack.services)) {
    assert.match(s.image, /^rum-beta-(web|rooms):/);
    assert.equal(s.user, "1000:1000");
    assert.deepEqual(s.cap_drop, ["ALL"]);
    assert.deepEqual(s.security_opt, ["no-new-privileges:true"]);
    for (const k of [
      "ports",
      "privileged",
      "network_mode",
      "pid",
      "devices",
      "cap_add",
      "build",
      "ipc",
      "extends",
    ])
      assert.ok(!(k in s));
    if (s.env_file)
      assert.match(
        s.env_file,
        /^\/home\/ubuntu\/rumbarangay-beta\/private\/(runtime|migrate)\.env$/,
      );
    for (const v of s.volumes || [])
      assert.ok(
        [
          "outbox:/app/backend/outbox",
          "/opt/rum-beta/migrations:/app/backend/migrations:ro",
        ].includes(v),
      );
  }
  for (const [name, entry] of Object.entries({
    ...stack.networks,
    ...stack.volumes,
  }))
    assert.deepEqual(entry, {
      external: true,
      name: "rumbarangay-beta_" + name,
    });
  assert.equal(
    stack.services["beta-rooms"].environment.SMTP_URL,
    "smtp://beta-mail:1025",
  );
  assert.doesNotMatch(
    read("compose.yaml"),
    /docker\.sock|\.release\.lock|recovery|\/rumbarangay\//,
  );
});
test("lock order, bounded SQL manifest, no bulk image load or production compose", () => {
  const b = read("broker.sh");
  const ordered = [
    "flock -n 8",
    "flock -n 9",
    'mkdir "$base/used/$id"',
    "get releases",
    "sha256sum -c -",
    "skopeo copy",
    "rum.beta.schema",
    'cmp - "$work/versions"',
    "stop beta-web beta-rooms\nbash",
    "snapshot.sh",
    "--pull never beta-migrate",
    'start "$tag"',
    "receipt PASS",
  ];
  let i = -1;
  for (const s of ordered) {
    const next = b.indexOf(s, i + 1);
    assert.ok(next > i, s);
    i = next;
  }
  assert.doesNotMatch(b,/get approvals/);
  assert.match(b,/now - issued < 3600/);
  assert.match(b,/beta-migrate/);
  assert.match(b, /9<\/home\/ubuntu\/rumbarangay\/\.release.lock/);
  assert.doesNotMatch(
    b,
    /docker (load|image load|system|rm)|--privileged|--network host|eval |source /,
  );
  assert.match(b, /healthy && start "\$prior"/);
});
test("LF normalized migration inventory", () => {
  const rows = read("schema.after").trim().split("\n");
  assert.equal(rows.length, 10);
  assert.equal(rows.slice(0, 8).join("\n"), read("schema.before").trim());
  for (const row of rows) {
    const [name, hash] = row.split("|");
    assert.equal(
      crypto
        .createHash("sha256")
        .update(read("../../../backend/migrations/" + name))
        .digest("hex"),
      hash,
    );
  }
});
