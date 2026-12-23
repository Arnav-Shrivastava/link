#!/bin/sh
# Runs every check side by side, with the slow ones split up, and prints the output of any that fail.
dir=$(mktemp -d)
names=''
run() { name=$1; shift; names="$names $name"; ("$@" >"$dir/$name.log" 2>&1; echo $? >"$dir/$name.code") & }
run types-node npx tsc --noEmit -p tsconfig.node.json
run types-web npx tsc --noEmit -p tsconfig.web.json
run lint-main npx eslint src/main
run lint-ui npx eslint src/renderer src/preload src/shared
run lint-rest npx eslint . --ignore-pattern 'src/**'
run format npx prettier --check .
run test npx vitest run
run app sh -c 'npx electron-vite build && { node tests/e2e/pages.mjs & pages=$!; node tests/e2e/tools.mjs & tools=$!; node tests/e2e/extras.mjs & extras=$!; node tests/e2e/smoke.mjs; smoke=$?; wait $pages; pages=$?; wait $tools && wait $extras && [ $pages$smoke = 00 ]; }'
wait
status=0
for name in $names; do
  code=$(cat "$dir/$name.code")
  echo "$name: exit $code"
  if [ "$code" != 0 ]; then status=1; tail -45 "$dir/$name.log" | cut -c1-300; fi
done
grep -E 'Tests |passed|Esc silenced|no local voice' "$dir/test.log" "$dir/app.log" | sed "s|$dir/||"
rm -r "$dir"
exit $status
