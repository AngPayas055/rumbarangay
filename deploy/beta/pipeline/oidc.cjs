const { writeFileSync } = require("node:fs");

function subject(claims, env) {
  const [owner, repo] = env.GITHUB_REPOSITORY.split("/");
  const names = [
    owner + "/" + repo,
    owner +
      "@" +
      env.GITHUB_REPOSITORY_OWNER_ID +
      "/" +
      repo +
      "@" +
      env.GITHUB_REPOSITORY_ID,
  ];
  if (
    env.GITHUB_REPOSITORY !== "AngPayas055/rumbarangay" ||
    claims.repository_id !== "1509497746" ||
    claims.repository_owner_id !== "42253989" ||
    claims.workflow !== "Protected beta release" ||
    claims.environment !== "beta-deploy" ||
    claims.event_name !== "push" ||
    claims.workflow_ref !==
      "AngPayas055/rumbarangay/.github/workflows/beta-release.yml@refs/heads/beta-staging" ||
    claims.iss !== "https://token.actions.githubusercontent.com" ||
    claims.aud !== "sts.amazonaws.com" ||
    claims.ref !== "refs/heads/beta-staging" ||
    claims.repository !== env.GITHUB_REPOSITORY ||
    claims.repository_id !== env.GITHUB_REPOSITORY_ID ||
    claims.repository_owner_id !== env.GITHUB_REPOSITORY_OWNER_ID ||
    !names.some(
      (name) => claims.sub === "repo:" + name + ":environment:beta-deploy",
    )
  )
    throw Error("Unexpected OIDC claims");
  return claims.sub;
}

async function main(env) {
  const url = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set("audience", "sts.amazonaws.com");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error();
  const { value } = await response.json();
  const claims = JSON.parse(Buffer.from(value.split(".")[1], "base64url"));
  // Diagnostic only. AWS STS verifies the signature and role trust policy.
  console.log("OIDC subject matched:", subject(claims, env));
  writeFileSync(env.AWS_WEB_IDENTITY_TOKEN_FILE, value, {
    mode: 0o600,
    flag: "wx",
  });
}

module.exports = subject;
if (require.main === module)
  main(process.env).catch(() => {
    console.error("OIDC request or beta claim validation failed");
    process.exitCode = 1;
  });
