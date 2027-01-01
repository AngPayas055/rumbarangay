#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_ENVIRONMENT == github-hosted && $GITHUB_REF == refs/heads/beta-staging ]]
root=$PWD
case ${1:-release} in
  release) sha=$(cat deploy/beta/pipeline/release.sha) ;;
  rehearsal) sha=$(cat deploy/beta/pipeline/candidate.sha) ;;
  *) exit 2 ;;
esac
old=$(cat deploy/beta/pipeline/previous.sha)
[[ $sha == "$(cat deploy/beta/pipeline/candidate.sha)" && $sha =~ ^[0-9a-f]{40}$ ]]
git diff --quiet "$sha" HEAD -- backend/migrations
for commit in "$old" "$sha"; do
  [[ $commit =~ ^[a-f0-9]{40}$ ]]
  git merge-base --is-ancestor "$commit" HEAD
  git diff --quiet "$commit" HEAD -- deploy/beta/compose.yaml deploy/beta/services.sh deploy/beta/gate.cjs deploy/beta/init.sh
  tree=$(mktemp -d)
  git archive "$commit" | tar -x -C "$tree"
  cat "$tree/deploy/beta/beta.css" >> "$tree/app/circuits.css"
  tag="$commit-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  args=(--build-arg BUILD_ENV=beta --build-arg "BUILD_SHA=$commit" --build-arg "BUILD_NUMBER=$GITHUB_RUN_NUMBER" --build-arg "BUILD_TIMESTAMP=$(date -u +%FT%TZ)")
  docker build "${args[@]}" --build-arg NEXT_PUBLIC_LOBBY_URL=wss://beta.rumbarangay.com -t "rum-beta-web:$tag" "$tree"
  if [[ $commit == "$sha" ]]; then
    manifest=$(printf '%s %s\n' "$sha" "$old"
      while IFS='|' read -r name hash; do
        [[ $name =~ ^[0-9]{3}_[a-z0-9_]{1,64}\.sql$ && $hash =~ ^[a-f0-9]{64}$ ]] || exit 1
        file="$tree/backend/migrations/$name"
        [[ -f $file && ! -L $file && $(sha256sum "$file" | cut -d' ' -f1) == "$hash" ]] || exit 1
        printf '%s|%s|' "$name" "$hash"
        base64 -w0 "$file" || exit 1
        printf '\n'
      done < deploy/beta/pipeline/schema.after)
    args+=(--label "rum.beta.schema=$manifest")
  fi
  docker build "${args[@]}" -f "$tree/backend/Dockerfile" -t "rum-beta-rooms:$tag" "$tree"
done
[[ $old != "$sha" ]]
prior="$old-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
export BETA_TAG=$tag
npm ci --ignore-scripts --no-audit --no-fund
node --test deploy/beta/pipeline/check.cjs
bash deploy/beta/pipeline/failure-test.sh
npx --no-install playwright install --with-deps chromium
cd deploy/beta
bash init.sh
export BETA_TEST_PASSWORD=$(openssl rand -hex 24) SECOND_TEST_PASSWORD=$(openssl rand -hex 24)
node -e 'process.stdout.write(JSON.stringify([{name:"qa",email:"beta@example.test",password:process.env.BETA_TEST_PASSWORD},{name:"other",email:"other@example.test",password:process.env.SECOND_TEST_PASSWORD}]))' |
  docker run --rm -i --network none -v "$PWD/gate.cjs:/app/backend/gate.cjs:ro" "rum-beta-rooms:$prior" node gate.cjs provision > private/testers.json
sudo chown 1000:1000 private/testers.json
sudo chmod 400 private/testers.json
bash services.sh deploy "$prior"
prior_web=$(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-web-1)
prior_rooms=$(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-rooms-1)
sql(){ docker exec rumbarangay-beta-beta-db-1 psql -XAt -v ON_ERROR_STOP=1 -U postgres -d rum_beta -c "$1"; }
sql 'select name,checksum from schema_versions order by name' > "$RUNNER_TEMP/before"
cmp -s "$RUNNER_TEMP/before" pipeline/schema.before || cmp "$RUNNER_TEMP/before" pipeline/schema.after
sql "INSERT INTO players(username,email,password_hash) VALUES('Fixture','fixture@example.test','disabled')"
docker save "rum-beta-web:$tag" "rum-beta-rooms:$tag" | gzip -1 > "$root/beta-release.tar.gz"
bash pipeline/rehearse-broker.sh "$prior" "$tag" "$root/beta-release.tar.gz"
[[ $(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-web-1) != "$prior_web" ]]
[[ $(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-rooms-1) != "$prior_rooms" ]]
bash proxy-test.sh
sql 'select name,checksum from schema_versions order by name' | cmp - pipeline/schema.after
before=$(sql 'select count(*) from players')
[[ $before -ge 3 ]]
bash services.sh rollback "$prior"
[[ $(sql 'select count(*) from players') == "$before" ]]
[[ $(sql "select count(*) from players where username='Fixture'") == 1 ]]
[[ $(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-web-1) == "$prior_web" ]]
[[ $(docker inspect -f '{{.Image}}' rumbarangay-beta-beta-rooms-1) == "$prior_rooms" ]]
docker exec rumbarangay-beta-beta-rooms-1 node -e '
  fetch("http://127.0.0.1:2567/account/me",{method:"POST",headers:{Origin:"https://beta.rumbarangay.com","content-type":"application/json"},body:"{}"})
    .then(r=>r.json()).then(body=>{if(!body.enabled || body.profile!==null) process.exit(1)}).catch(()=>process.exit(1))'
bash services.sh rollback "$tag"
echo "PASS: actual previous image IDs restored with upgraded schema, account endpoint and retained records; candidate restarted"
bash services.sh stop "$tag"
if [[ ${1:-release} == rehearsal ]]; then exit 0; fi
cd "$root"
digest=$(sha256sum beta-release.tar.gz | cut -d' ' -f1)
echo "release=$tag-$digest" >> "$GITHUB_OUTPUT"
printf 'Rollback rehearsal passed. Previous source %s. Beta artifact verified.\n\n    %s-%s\n' "$old" "$tag" "$digest" >> "$GITHUB_STEP_SUMMARY"
