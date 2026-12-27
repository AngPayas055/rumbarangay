import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
writeFileSync(
  ".env.accounts",
  "ACCOUNT_DB_PASSWORD=" + randomBytes(32).toString("hex") + "\n",
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Created .env.accounts. Keep it with the local volume and out of Git.",
);
