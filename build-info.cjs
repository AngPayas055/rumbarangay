const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const env = process.env;
let commit = env.BUILD_SHA || env.GITHUB_SHA;
if (!commit) {
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    commit = "unknown";
  }
}
const info = {
  version: require("./package.json").version,
  build: env.BUILD_NUMBER || env.GITHUB_RUN_NUMBER || String(Date.now()),
  commit,
  sha: commit.slice(0, 8),
  timestamp: env.BUILD_TIMESTAMP || new Date().toISOString(),
  environment: env.BUILD_ENV || "local",
};
writeFileSync("build-info.json", JSON.stringify(info));
