#!/usr/bin/env bash
# End-to-end smoke test for a running instance.
#   BASE_URL=http://localhost:8080 ./scripts/smoke.sh
set -uo pipefail

BASE="${BASE_URL:-http://localhost:8080}"
pass=0
fail=0

check() {
  if [[ "$2" == "$3" ]]; then
    pass=$((pass + 1)); printf '  ok   %s (%s)\n' "$1" "$3"
  else
    fail=$((fail + 1)); printf '  FAIL %s: expected %s got %s\n' "$1" "$2" "$3"
  fi
}

code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
field() { python3 -c "import json,sys;print(json.load(sys.stdin).get('$1',''))"; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "== health"
check "health" '{"status":"ok"}' "$(curl -s "$BASE/api/health" | tr -d ' ')"
check "frontend" "200" "$(code "$BASE/")"

echo "== create / read / delete"
R=$(curl -s -X POST "$BASE/api/shares" -H 'Content-Type: application/json' \
  -d '{"content":"package main\n\nfunc main() {}\n","kind":"code","lang":"go","title":"smoke.go"}')
ID=$(printf '%s' "$R" | field id)
TOKEN=$(printf '%s' "$R" | field delete_token)
check "id length" "6" "${#ID}"
ttl=$(( $(printf '%s' "$R" | field expires_at) - $(date +%s) ))
check "default ttl ~1d" "yes" "$([[ $ttl -ge 86398 && $ttl -le 86402 ]] && echo yes || echo no)"
check "raw" "200" "$(code "$BASE/raw/$ID")"
check "raw body" "package main" "$(curl -s "$BASE/raw/$ID" | head -1)"
check "spa route" "200" "$(code "$BASE/s/$ID")"
check "delete without token" "403" "$(code -X DELETE "$BASE/api/shares/$ID")"
check "delete" "200" "$(code -X DELETE "$BASE/api/shares/$ID" -H "X-Delete-Token: $TOKEN")"
check "deleted" "404" "$(code "$BASE/api/shares/$ID")"

echo "== file upload"
printf '\x89PNG\r\n\x1a\n' > "$tmp/tiny.png"
R=$(curl -s -X POST "$BASE/api/shares" -F "file=@$tmp/tiny.png")
FID=$(printf '%s' "$R" | field id)
check "mime" "image/png" "$(printf '%s' "$R" | field mime)"
check "preview" "200" "$(code "$BASE/p/$FID")"
check "download" "200" "$(code "$BASE/d/$FID")"

echo "== html sandbox"
R=$(curl -s -X POST "$BASE/api/shares" -H 'Content-Type: application/json' \
  -d '{"content":"<h1>hi</h1>","kind":"html"}')
HID=$(printf '%s' "$R" | field id)
check "csp sandbox" "1" "$(curl -s -D - -o /dev/null "$BASE/p/$HID" | grep -ci 'content-security-policy: sandbox')"

echo "== password"
R=$(curl -s -X POST "$BASE/api/shares" -H 'Content-Type: application/json' \
  -d '{"content":"secret","password":"pw"}')
PID=$(printf '%s' "$R" | field id)
check "locked" "True" "$(curl -s "$BASE/api/shares/$PID" | field locked)"
check "raw locked" "401" "$(code "$BASE/raw/$PID")"
check "wrong password" "401" "$(code -X POST "$BASE/api/shares/$PID/unlock" \
  -H 'Content-Type: application/json' -d '{"password":"nope"}')"
check "unlock" "200" "$(code -c "$tmp/jar" -X POST "$BASE/api/shares/$PID/unlock" \
  -H 'Content-Type: application/json' -d '{"password":"pw"}')"
check "raw unlocked" "200" "$(code -b "$tmp/jar" "$BASE/raw/$PID")"

echo "== validation"
ALIAS="smoke-$(date +%s)-$RANDOM"
body_a="{\"content\":\"a\",\"alias\":\"$ALIAS\"}"
body_b="{\"content\":\"b\",\"alias\":\"$ALIAS\"}"
check "alias create" "201" "$(code -X POST "$BASE/api/shares" -H 'Content-Type: application/json' -d "$body_a")"
check "alias conflict" "409" "$(code -X POST "$BASE/api/shares" -H 'Content-Type: application/json' -d "$body_b")"
check "reserved alias" "400" "$(code -X POST "$BASE/api/shares" -H 'Content-Type: application/json' -d '{"content":"b","alias":"api"}')"
check "empty content" "400" "$(code -X POST "$BASE/api/shares" -H 'Content-Type: application/json' -d '{"content":""}')"
check "ttl too long" "400" "$(code -X POST "$BASE/api/shares" -H 'Content-Type: application/json' -d '{"content":"x","ttl":999999999}')"
check "unknown share" "404" "$(code "$BASE/api/shares/nope")"
check "unknown api" "404" "$(code "$BASE/api/nope")"

echo
printf 'passed=%d failed=%d\n' "$pass" "$fail"
[[ "$fail" -eq 0 ]]
