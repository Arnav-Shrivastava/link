#!/bin/sh
# Runs every check side by side and prints the output of any that fail.
dir=$(mktemp -d)
run() { name=$1; shift; ("$@" >"$dir/$name.log" 2>&1; echo $? >"$dir/$name.code") & }
run typecheck npm run typecheck
run lint npm run lint
run test npm test
run app sh -c 'npm run build && npm run smoke'
wait
status=0
for name in typecheck lint test app; do
  code=$(cat "$dir/$name.code")
  echo "$name: exit $code"
  if [ "$code" != 0 ]; then status=1; tail -40 "$dir/$name.log" | cut -c1-400; fi
done
grep -E 'Tests |passed' "$dir/test.log" "$dir/app.log" | sed "s|$dir/||"
rm -r "$dir"
exit $status
