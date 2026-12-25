#!/usr/bin/env bash
# Read SES SMTP credentials from a terminal without echo or command arguments.
set -euo pipefail
umask 077
out=.env.production.db/mail.env
test ! -e "$out"
read -rp 'Verified sender address: ' sender
read -rsp 'SES SMTP username: ' username; echo
read -rsp 'SES SMTP password: ' password; echo
[[ $sender =~ ^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+$ && -n $username && -n $password ]]
set -C
printf '%s\n%s' "$username" "$password" | node -e '
  const [user, pass] = require("node:fs").readFileSync(0,"utf8").split("\n").map(encodeURIComponent);
  console.log("SMTP_URL=smtps://"+user+":"+pass+"@email-smtp.ap-southeast-1.amazonaws.com:465");
' > "$out"
printf 'MAIL_FROM=%s\n' "$sender" >> "$out"
