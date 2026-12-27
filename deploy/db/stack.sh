# Source from the host Git root. A partially installed overlay blocks releases.
test -s .env.production
grep -qx 'RUM_DATABASE=1' .env.production
files=(-f compose.yaml -f compose.postgres.yaml)
dbdir=.env.production.db
for name in admin migrate runtime; do test -s "$dbdir/$name.env"; done
test -d "$dbdir/outbox"
mail_enabled=0
if grep -qx 'ACCOUNTS_ENABLED=1' .env.production; then
  test -s "$dbdir/mail.env"
  test -f "$dbdir/approved"
  files+=(-f compose.account-mail.yaml)
  mail_enabled=1
fi
dc() { docker compose --env-file .env.production "${files[@]}" "$@"; }
