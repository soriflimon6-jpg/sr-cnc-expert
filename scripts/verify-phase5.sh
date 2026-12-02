#!/usr/bin/env bash
# SR CNC EXPERT — Phase 5 full verification (local wrangler pages dev).
# Runs the key checks from Phases 1-4 + the Phase 5 admin-private fix.
# Usage: BASE=http://localhost:8791 bash scripts/verify-phase5.sh
# Prints PASS/FAIL per check. Leaves test users/sessions/uploads behind;
# run scripts/cleanup-test-data.sh afterwards (it is a separate step).
set -u
BASE="${BASE:-http://localhost:8791}"
PASS=0; FAIL=0
check() { # check <name> <expected-status-or-> <actual> [extra]
  local name="$1" want="$2" got="$3" extra="${4:-}"
  if [ "$want" = "$got" ]; then PASS=$((PASS+1)); echo "PASS  $name ($got) $extra";
  else FAIL=$((FAIL+1)); echo "FAIL  $name — want $want got $got $extra"; fi
}
check_contains() { # check_contains <name> <haystack> <needle>
  if printf '%s' "$2" | grep -qF "$3"; then PASS=$((PASS+1)); echo "PASS  $1";
  else FAIL=$((FAIL+1)); echo "FAIL  $1 — missing: $3"; fi
}
check_num() { # check_num <name> <got> <want>
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1 ($2)";
  else FAIL=$((FAIL+1)); echo "FAIL  $1 — want $3 got $2"; fi
}
jget() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)" 2>/dev/null; }
code() { curl -s -o /tmp/sr-body -w '%{http_code}' "$1"; }

echo "== Phase 1: public library + exports =="
C=$(code "$BASE/api/health"); BODY=$(cat /tmp/sr-body)
check "health 200" 200 "$C"; check_contains "health phase 5" "$BODY" '"phase":5'
check_contains "health db ok" "$BODY" '"db":"ok"'

echo "== Owner flow (runs FIRST: public exports below need a signed-in session) =="
# The Admin account is PRE-SEEDED passwordless (migrations/0004), so
# registering that identity is refused with 409 — nobody can squat it
# before the owner. This replaces the old "register the Admin" step.
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' -d '{"displayName":"SR Limon Sharif","username":"srlimonsharif","password":"AdminPass123","email":"soriflimon6@gmail.com","phone":"01707067061"}')
check "register allowlisted Admin 409" 409 "$C"
# First-PIN bootstrap (no session): names the pre-seeded Admin account.
# Tolerant of a re-run without cleanup: if the PIN is already set the
# bootstrap is closed and the login below (known test password) is used.
PINBOOT=$(curl -s -X POST "$BASE/api/admin/pin-setup" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","newPin":"123456"}')
if printf '%s' "$PINBOOT" | grep -q '"ok":true'; then
  PASS=$((PASS+1)); echo "PASS  first-PIN bootstrap ok"
  C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/first-password" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","pin":"123456","newPassword":"AdminPass123"}')
  check "owner first-password 200" 200 "$C"
else
  echo "NOTE  first-PIN bootstrap not ok (PIN already set from an earlier run?) — trying the known test password instead"
  printf '%s\n' "$PINBOOT"
fi
LOGIN=$(curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","password":"AdminPass123"}')
ADMIN_TOKEN=$(echo "$LOGIN" | jget "d['token']")
check_contains "owner Admin login ok" "$LOGIN" '"isAdmin":true'
ME=$(curl -s "$BASE/api/auth/me" -H "authorization: Bearer $ADMIN_TOKEN")
check_contains "owner me isAdmin" "$ME" '"isAdmin":true'

C=$(code "$BASE/"); check "home 200" 200 "$C"
echo "== Guest landing (pre-login) =="
HOME_BODY=$(curl -s "$BASE/")
check_contains "guest home dashboard hidden" "$HOME_BODY" 'id="signedInHome" hidden'
check_contains "guest home nav row hidden" "$HOME_BODY" 'data-i18n="nav.home" hidden'
check_contains "guest home lang toggle hidden" "$HOME_BODY" 'id="langToggle" type="button" hidden'
check_contains "guest home English title" "$HOME_BODY" '<title>SR CNC EXPERT — Home</title>'
check_contains "guest home html lang en" "$HOME_BODY" '<html lang="en">'
C=$(code "$BASE/api/auth/google"); check "google login without credentials 501" 501 "$C"
C=$(code "$BASE/library"); check "library page 200" 200 "$C"
C=$(code "$BASE/api/designs"); BODY=$(cat /tmp/sr-body)
check "designs 200" 200 "$C"; check_num "designs count 18" "$(echo "$BODY" | jget "d['count']")" 18
C=$(code "$BASE/api/categories"); BODY=$(cat /tmp/sr-body)
check "categories 200" 200 "$C"; check_num "categories count 7" "$(echo "$BODY" | jget "d['count']")" 7
C=$(code "$BASE/api/designs/khat889"); BODY=$(cat /tmp/sr-body)
check "detail khat889 200" 200 "$C"
check_num "detail polylines 1522" "$(echo "$BODY" | jget "d['polylines']")" 1522
# Public exports now require a signed-in session (policy: guests get
# 401 — the design page prompts for login instead of a bare 401).
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/khat889/export?format=dxf" -H "authorization: Bearer $ADMIN_TOKEN"); SIZE=$(wc -c < /tmp/sr-body)
check "DXF export 200" 200 "$C"; check_contains "DXF header" "$(head -c 200 /tmp/sr-body)" "SECTION"
echo "      DXF size: $SIZE bytes"
cp /tmp/sr-body /tmp/sr-khat889.dxf
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/khat889/export?format=svg" -H "authorization: Bearer $ADMIN_TOKEN"); SIZE=$(wc -c < /tmp/sr-body)
check "SVG export 200" 200 "$C"; check_contains "SVG valid xml" "$(head -c 200 /tmp/sr-body)" "<svg"
echo "      SVG size: $SIZE bytes"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/khat889/export?format=stl&thickness=18" -H "authorization: Bearer $ADMIN_TOKEN")
check "STL export 200" 200 "$C"
STL_HDR=$(curl -s -D - -o /tmp/sr-stl.stl "$BASE/api/designs/khat889/export?format=stl&thickness=18" -H "authorization: Bearer $ADMIN_TOKEN")
check_contains "STL header extruded" "$STL_HDR" "x-sr-cnc-extruded-contours: 306"
check_contains "STL header units unknown" "$STL_HDR" "x-sr-cnc-units: unknown"
check_contains "STL body solid" "$(head -c 200 /tmp/sr-stl.stl)" "solid"
C=$(code "$BASE/api/designs/khat889/export?format=dxf"); check "guest export public design 401" 401 "$C"
C=$(code "$BASE/api/designs/khat889/export?format=pdf"); check "export format=pdf 400" 400 "$C"
C=$(code "$BASE/api/designs/nope123"); check "detail unknown id 404" 404 "$C"
C=$(code "$BASE/api/designs/BAD-ID!"); check "detail bad id chars 400" 400 "$C"
C=$(code "$BASE/manifest.webmanifest"); check "manifest 200" 200 "$C"
C=$(code "$BASE/sw.js"); BODY=$(cat /tmp/sr-body)
check "sw.js 200" 200 "$C"; check_contains "sw cache v9" "$BODY" "sr-cnc-expert-v9"
check_contains "sw caches logo-final" "$BODY" "logo-final.webp"
# (Quoted forms only: the sw.js header comment names the removed files.)
if printf '%s' "$BODY" | grep -q "'/js/app.js'"; then FAIL=$((FAIL+1)); echo "FAIL  sw precache still lists /js/app.js"; else PASS=$((PASS+1)); echo "PASS  sw precache has no /js/app.js"; fi
if printf '%s' "$BODY" | grep -q "'/assets/brand/banner-approved.webp'\|'/assets/brand/logo-gold-on-navy.svg'\|'/assets/brand/banner-mobile.jpg'"; then FAIL=$((FAIL+1)); echo "FAIL  sw precache still lists stale brand paths"; else PASS=$((PASS+1)); echo "PASS  sw precache has no stale brand paths"; fi
# Fix 2026-12-03: bounds must never show long float decimals (was
# 258.52999999999997 on cards). The designs list body must contain no
# number with 3+ decimal places.
C=$(code "$BASE/api/designs"); BODY=$(cat /tmp/sr-body)
if printf '%s' "$BODY" | grep -qE '[0-9]+\.[0-9]{3,}'; then FAIL=$((FAIL+1)); echo "FAIL  API bounds have long decimals"; else PASS=$((PASS+1)); echo "PASS  API bounds have no long decimals"; fi
C=$(code "$BASE/api/designs/khat889"); BODY=$(cat /tmp/sr-body)
if printf '%s' "$BODY" | grep -qE '[0-9]+\.[0-9]{3,}'; then FAIL=$((FAIL+1)); echo "FAIL  detail body has long decimals"; else PASS=$((PASS+1)); echo "PASS  detail body has no long decimals"; fi

echo "== Phase 2: auth (owner flow already ran above) =="
# The Admin identity is pre-seeded (0004): registering it again is 409.
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' -d '{"displayName":"SR Limon Sharif","username":"srlimonsharif","password":"AdminPass123","email":"soriflimon6@gmail.com","phone":"01707067061"}')
check "register allowlisted Admin again 409" 409 "$C"
# A normal user can still register. Idempotent across re-runs without
# cleanup: if the user already exists, log in instead.
USER_REG=$(curl -s -X POST "$BASE/api/auth/register" -H 'content-type: application/json' -d '{"displayName":"Test User","username":"testuser1","password":"UserPass123","email":"testuser1@example.com"}')
USER_TOKEN=$(echo "$USER_REG" | jget "d['token']")
if [ -z "$USER_TOKEN" ] || [ "$USER_TOKEN" = "None" ]; then
  USER_LOGIN=$(curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"testuser1@example.com","password":"UserPass123"}')
  USER_TOKEN=$(echo "$USER_LOGIN" | jget "d['token']")
  check_contains "user re-login not admin" "$USER_LOGIN" '"isAdmin":false'
else
  check_contains "user register not admin" "$USER_REG" '"isAdmin":false'
fi
ME_USER=$(curl -s "$BASE/api/auth/me" -H "authorization: Bearer $USER_TOKEN")
check_contains "non-admin me not admin" "$ME_USER" '"isAdmin":false'
LOGIN=$(curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","password":"AdminPass123"}')
ADMIN_TOKEN2=$(echo "$LOGIN" | jget "d['token']")
check_contains "admin login ok" "$LOGIN" '"isAdmin":true'
ME=$(curl -s "$BASE/api/auth/me" -H "authorization: Bearer $ADMIN_TOKEN2")
check_contains "me returns admin" "$ME" '"isAdmin":true'
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","password":"WrongPass"}')
check "wrong password 401" 401 "$C"
C=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/feed")
check "guest admin feed 401" 401 "$C"
C=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/feed" -H "authorization: Bearer $USER_TOKEN")
check "non-admin admin feed 403" 403 "$C"
C=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/settings" -H "authorization: Bearer $USER_TOKEN")
check "non-admin settings 403" 403 "$C"
# PIN setup: the PIN was already set by the owner flow above, so setting
# it again without the old PIN is 400, and the unauthenticated first-PIN
# bootstrap is closed for good (401 — an Admin session is required now).
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/admin/pin-setup" -H "authorization: Bearer $ADMIN_TOKEN2" -H 'content-type: application/json' -d '{"newPin":"123456"}')
check "PIN setup again without oldPin 400" 400 "$C"
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/admin/pin-setup" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","newPin":"123456"}')
check "PIN bootstrap closed once PIN exists 401" 401 "$C"
UNLOCK=$(curl -s -X POST "$BASE/api/admin/pin-unlock" -H "authorization: Bearer $ADMIN_TOKEN2" -H 'content-type: application/json' -d '{"pin":"123456"}')
UNLOCK_TOKEN=$(echo "$UNLOCK" | jget "d['unlockToken']")
check_contains "PIN unlock ok" "$UNLOCK" '"unlockToken"'
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/admin/pin-unlock" -H "authorization: Bearer $ADMIN_TOKEN2" -H 'content-type: application/json' -d '{"pin":"000000"}')
check "PIN unlock wrong pin 401" 401 "$C"
# Settings (needs unlock).
SET=$(curl -s "$BASE/api/admin/settings" -H "authorization: Bearer $ADMIN_TOKEN2" -H "x-admin-unlock: $UNLOCK_TOKEN")
check_contains "settings adminEmail" "$SET" 'soriflimon6@gmail.com'
C=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/settings" -H "authorization: Bearer $ADMIN_TOKEN2")
check "settings without unlock 403" 403 "$C"
# Logout: token dies.
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/logout" -H "authorization: Bearer $ADMIN_TOKEN2")
check "logout 200" 200 "$C"
C=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/auth/me" -H "authorization: Bearer $ADMIN_TOKEN2")
check "me after logout 401" 401 "$C"
# Re-login for the rest of the suite.
LOGIN=$(curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","password":"AdminPass123"}')
ADMIN_TOKEN=$(echo "$LOGIN" | jget "d['token']")
UNLOCK=$(curl -s -X POST "$BASE/api/admin/pin-unlock" -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d '{"pin":"123456"}')
UNLOCK_TOKEN=$(echo "$UNLOCK" | jget "d['unlockToken']")
AHDR=(-H "authorization: Bearer $ADMIN_TOKEN" -H "x-admin-unlock: $UNLOCK_TOKEN")

echo "== Phase 2b: first-password rejections + success =="
# Passwordless test account (inserted directly into LOCAL D1 only).
npx wrangler d1 execute sr-cnc-expert --local --command="INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin) VALUES ('test-nopw-1', 'nopw@example.com', 'nopwuser', 'No Password', NULL, NULL, 0);" >/dev/null 2>&1
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/first-password" -H 'content-type: application/json' -d '{"identifier":"nobody@example.com","pin":"123456","newPassword":"Secret123"}')
check "first-password unknown id 404" 404 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/first-password" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","pin":"123456","newPassword":"Secret123"}')
check "first-password already has password 400" 400 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/first-password" -H 'content-type: application/json' -d '{"identifier":"nopw@example.com","pin":"000000","newPassword":"Secret123"}')
check "first-password wrong PIN 401" 401 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/auth/first-password" -H 'content-type: application/json' -d '{"identifier":"nopw@example.com","pin":"123456","newPassword":"Secret123"}')
check "first-password success 200" 200 "$C"
LOGIN2=$(curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"nopw@example.com","password":"Secret123"}')
check_contains "first-password user can now log in" "$LOGIN2" '"username":"nopwuser"'

echo "== Phase 5 item 1: admin-private design gap =="
C=$(code "$BASE/api/designs/LEARNSMALL1"); check "guest detail LEARNSMALL1 404" 404 "$C"
check_contains "guest 404 is the generic not-found (no leak)" "$(cat /tmp/sr-body)" "পাওয়া যায়নি"
C=$(code "$BASE/api/designs/LEARNSMALL1/export?format=dxf"); check "guest export LEARNSMALL1 404" 404 "$C"
C=$(code "$BASE/api/designs/LEARNSMALL1/export?format=svg"); check "guest export svg 404" 404 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/LEARNSMALL1" -H "authorization: Bearer $USER_TOKEN")
check "non-admin detail LEARNSMALL1 404" 404 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/LEARNSMALL1/export?format=dxf" -H "authorization: Bearer $USER_TOKEN")
check "non-admin export LEARNSMALL1 404" 404 "$C"
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' "$BASE/api/designs/LEARNSMALL1" -H "authorization: Bearer $ADMIN_TOKEN")
check "admin detail LEARNSMALL1 200" 200 "$C"
ADMIN_DETAIL=$(cat /tmp/sr-body)
check_num "admin detail polylines 7" "$(echo "$ADMIN_DETAIL" | jget "d['polylines']")" 7
check_contains "admin detail has geometry" "$ADMIN_DETAIL" '"geometry"'
C=$(curl -s -o /tmp/sr-learnsmall.dxf -w '%{http_code}' "$BASE/api/designs/LEARNSMALL1/export?format=dxf" -H "authorization: Bearer $ADMIN_TOKEN")
check "admin export LEARNSMALL1 dxf 200" 200 "$C"
echo "      LEARNSMALL1 DXF size: $(wc -c < /tmp/sr-learnsmall.dxf) bytes"
# ezdxf lives in /tmp/ezdxf-venv (recreate: python3 -m venv /tmp/ezdxf-venv
# && /tmp/ezdxf-venv/bin/pip install ezdxf). If it is missing (e.g. /tmp
# was wiped), fall back to system python3; if neither has ezdxf, SKIP
# rather than FAIL — the DXF size/header checks above still stand.
EZDXF_PY=""
[ -x /tmp/ezdxf-venv/bin/python ] && EZDXF_PY=/tmp/ezdxf-venv/bin/python
[ -z "$EZDXF_PY" ] && python3 -c "import ezdxf" 2>/dev/null && EZDXF_PY=python3
if [ -n "$EZDXF_PY" ]; then
  if "$EZDXF_PY" - <<'EOF'
import ezdxf
doc = ezdxf.readfile('/tmp/sr-learnsmall.dxf')
msp = doc.modelspace()
pls = list(msp.query('POLYLINE'))
print('ezdxf re-open OK: version', doc.dxfversion, 'polylines', len(pls))
assert len(pls) == 7, f'expected 7 polylines, got {len(pls)}'
EOF
  then PASS=$((PASS+1)); echo "PASS  admin DXF re-opens in ezdxf (7 POLYLINEs)";
  else FAIL=$((FAIL+1)); echo "FAIL  admin DXF does not re-open in ezdxf"; fi
else
  echo "SKIP  admin DXF ezdxf re-open (ezdxf not installed; DXF size/header checks above still stand)"
fi
# Public behaviour unchanged: guest still gets a public design's detail…
C=$(code "$BASE/api/designs/khat889"); check "guest detail public design still 200" 200 "$C"
# …but its export now needs a signed-in session (401 by policy, see Phase 1).
C=$(code "$BASE/api/designs/khat889/export?format=dxf"); check "guest export public design 401 (policy)" 401 "$C"

echo "== Phase 3: learning =="
RATIOS=$(curl -s "$BASE/api/learn/ratios")
check_num "ratios perDesign 18" "$(echo "$RATIOS" | jget "len(d['perDesign'])")" 18
check_num "ratios categories 7" "$(echo "$RATIOS" | jget "len(d['categoryRatios'])")" 7
TEACH=$(curl -s -X POST "$BASE/api/admin/teach" "${AHDR[@]}" -H 'content-type: application/json' -d '{"title":"Phase5 test skill","url":"https://www.youtube.com/watch?v=test123","skill":"Test skill for verification only"}')
TEACH_ID=$(echo "$TEACH" | jget "d['material']['id']")
check_contains "teach create pending" "$TEACH" '"status":"pending"'
TEACH_KNOW=$(echo "$TEACH" | jget "d['knowledge']['id']")
[ -n "$TEACH_ID" ] && [ "$TEACH_ID" != "None" ] && echo "$TEACH_ID" > /tmp/sr-teach-id
[ -n "$TEACH_KNOW" ] && [ "$TEACH_KNOW" != "None" ] && echo "$TEACH_KNOW" > /tmp/sr-teach-know-id
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/admin/teach/$TEACH_ID/status" "${AHDR[@]}" -H 'content-type: application/json' -d '{"status":"tried"}')
check "teach -> tried 200" 200 "$C"
check_contains "teach tried status" "$(cat /tmp/sr-body)" '"status":"tried"'
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/admin/teach/$TEACH_ID/status" "${AHDR[@]}" -H 'content-type: application/json' -d '{"status":"learned"}')
check "teach -> learned 200" 200 "$C"
check_contains "teach learned status" "$(cat /tmp/sr-body)" '"status":"learned"'
FEED=$(curl -s "$BASE/api/admin/feed" "${AHDR[@]}")
check_contains "feed has entries" "$FEED" '"feed"'
# Publish toggle 18 <-> 19.
PUB=$(curl -s -X POST "$BASE/api/admin/learned/LEARNSMALL1/publish" "${AHDR[@]}" -H 'content-type: application/json' -d '{"visibility":"public"}')
check_contains "publish LEARNSMALL1" "$PUB" '"visibility":"public"'
C=$(code "$BASE/api/designs"); check_num "library 19 after publish" "$(cat /tmp/sr-body | jget "d['count']")" 19
PUB2=$(curl -s -X POST "$BASE/api/admin/learned/LEARNSMALL1/publish" "${AHDR[@]}" -H 'content-type: application/json' -d '{"visibility":"private"}')
check_contains "unpublish LEARNSMALL1" "$PUB2" '"visibility":"private"'
C=$(code "$BASE/api/designs"); check_num "library 18 after unpublish" "$(cat /tmp/sr-body | jget "d['count']")" 18

echo "== Phase 4: uploads / projects / generate / requests / backup =="
# Tiny valid JPEG (1x1) for the photo-rejection test.
python3 -c "import base64; open('/tmp/sr-test.jpg','wb').write(base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q=='))"
# Admin DXF upload (re-upload the exported khat889 DXF).
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/uploads" -H "authorization: Bearer $ADMIN_TOKEN" -F "file=@/tmp/sr-khat889.dxf;filename=khat889-copy.dxf" -F "kind=design" -F "category=khat")
check "admin DXF upload 201" 201 "$C"
ADMIN_UPLOAD_DESIGN=$(cat /tmp/sr-body | jget "d.get('design',{}).get('id')")
[ -n "$ADMIN_UPLOAD_DESIGN" ] && [ "$ADMIN_UPLOAD_DESIGN" != "None" ] && echo "$ADMIN_UPLOAD_DESIGN" > /tmp/sr-admin-upload-design
# User DXF upload.
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/uploads" -H "authorization: Bearer $USER_TOKEN" -F "file=@/tmp/sr-khat889.dxf;filename=my-khat.dxf" -F "kind=design" -F "category=khat")
check "user DXF upload 201" 201 "$C"
USER_UPLOAD_DESIGN=$(cat /tmp/sr-body | jget "d.get('design',{}).get('id')")
[ -n "$USER_UPLOAD_DESIGN" ] && [ "$USER_UPLOAD_DESIGN" != "None" ] && echo "$USER_UPLOAD_DESIGN" > /tmp/sr-user-upload-design
# User JPG upload -> 400 with the Bengali photo-rejection message.
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/uploads" -H "authorization: Bearer $USER_TOKEN" -F "file=@/tmp/sr-test.jpg;filename=photo.jpg" -F "kind=design" -F "category=khat")
check "user JPG upload 400" 400 "$C"
check_contains "user JPG rejection is Bengali" "$(cat /tmp/sr-body)" "ছবি আপলোড করা যাবে না"
# Projects CRUD.
PROJ=$(curl -s -X POST "$BASE/api/projects" -H "authorization: Bearer $USER_TOKEN" -H 'content-type: application/json' -d '{"name":"Phase5 test project","designId":"khat889","dimensionsJson":{"length":1800,"width":1500,"thickness":18,"unit":"mm"}}')
PROJ_ID=$(echo "$PROJ" | jget "d['project']['id']")
check_contains "project create" "$PROJ" '"name":"Phase5 test project"'
[ -n "$PROJ_ID" ] && [ "$PROJ_ID" != "None" ] && echo "$PROJ_ID" > /tmp/sr-proj-id
PLIST=$(curl -s "$BASE/api/projects" -H "authorization: Bearer $USER_TOKEN")
check_contains "project listed" "$PLIST" 'Phase5 test project'
C=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/api/projects/$PROJ_ID" -H "authorization: Bearer $USER_TOKEN")
check "project delete 200" 200 "$C"
PLIST2=$(curl -s "$BASE/api/projects" -H "authorization: Bearer $USER_TOKEN")
if printf '%s' "$PLIST2" | grep -q "Phase5 test project"; then FAIL=$((FAIL+1)); echo "FAIL  project gone after delete"; else PASS=$((PASS+1)); echo "PASS  project gone after delete"; fi
# Generate: measurement + learned-style + photo 400.
GEN=$(curl -s -X POST "$BASE/api/generate" -H "authorization: Bearer $USER_TOKEN" -H 'content-type: application/json' -d '{"mode":"measurement","width":1800,"height":2000,"unit":"mm","category":"khat"}')
GEN_ID=$(echo "$GEN" | jget "d['design']['id']")
check_contains "generate measurement" "$GEN" '"polylines"'
[ -n "$GEN_ID" ] && [ "$GEN_ID" != "None" ] && echo "$GEN_ID" > /tmp/sr-gen-id
GEN2=$(curl -s -X POST "$BASE/api/generate" -H "authorization: Bearer $USER_TOKEN" -H 'content-type: application/json' -d '{"mode":"learned-style","width":900,"height":1000,"unit":"mm","category":"khat","sourceDesignId":"khat889"}')
check_contains "generate learned-style" "$GEN2" '"polylines"'
GEN2_ID=$(echo "$GEN2" | jget "d['design']['id']")
[ -n "$GEN2_ID" ] && [ "$GEN2_ID" != "None" ] && echo "$GEN2_ID" > /tmp/sr-gen2-id
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/generate" -H "authorization: Bearer $USER_TOKEN" -H 'content-type: application/json' -d '{"mode":"photo"}')
check "generate photo 400" 400 "$C"
check_contains "generate photo honest message" "$(cat /tmp/sr-body)" "ছবি থেকে ডিজাইন এখনো আসেনি"
# Upload request: user sends, admin approves.
REQ=$(curl -s -X POST "$BASE/api/upload-requests" -H "authorization: Bearer $USER_TOKEN" -H 'content-type: application/json' -d '{"reason":"Phase5 verification request"}')
REQ_ID=$(echo "$REQ" | jget "d['request']['id']")
check_contains "upload request created" "$REQ" '"status":"pending"'
[ -n "$REQ_ID" ] && [ "$REQ_ID" != "None" ] && echo "$REQ_ID" > /tmp/sr-req-id
C=$(curl -s -o /tmp/sr-body -w '%{http_code}' -X POST "$BASE/api/admin/upload-requests/$REQ_ID/decide" "${AHDR[@]}" -H 'content-type: application/json' -d '{"status":"approved"}')
check "upload request approve 200" 200 "$C"
check_contains "upload request approved" "$(cat /tmp/sr-body)" '"status":"approved"'
# Backup: no secrets + restore round-trip. Backup v2 embeds file BLOBs
# (5 MB/file, 25 MB total) in `files`; over-cap files are listed in
# `excludedFiles` instead of silently dropped.
curl -s "$BASE/api/admin/backup" "${AHDR[@]}" -o /tmp/sr-backup.json
check_contains "backup v2 version" "$(cat /tmp/sr-backup.json)" '"version": 2'
check_contains "backup v2 has files array" "$(cat /tmp/sr-backup.json)" '"files"'
check_contains "backup v2 has excludedFiles array" "$(cat /tmp/sr-backup.json)" '"excludedFiles"'
if grep -q "password_hash\|admin_pin_hash" /tmp/sr-backup.json; then FAIL=$((FAIL+1)); echo "FAIL  backup contains a secret hash"; else PASS=$((PASS+1)); echo "PASS  backup has NO password_hash/admin_pin_hash"; fi
BEFORE=$(python3 -c "import json; d=json.load(open('/tmp/sr-backup.json')); print({k: len(v) for k,v in d['tables'].items()})")
echo "      backup counts: $BEFORE"
RESTORE=$(curl -s -X POST "$BASE/api/admin/backup/restore" -H "authorization: Bearer $ADMIN_TOKEN" -H "x-admin-unlock: $UNLOCK_TOKEN" -F "file=@/tmp/sr-backup.json;filename=backup.json")
check_contains "backup restore ok" "$RESTORE" '"ok":true'
RESTORED=$(echo "$RESTORE" | python3 -c "import sys,json; print(json.load(sys.stdin)['counts'])")
echo "      restore reported counts: $RESTORED"
if [ "$BEFORE" = "$RESTORED" ]; then PASS=$((PASS+1)); echo "PASS  backup restore round-trip counts match the dump"; else FAIL=$((FAIL+1)); echo "FAIL  restore counts differ from dump: $BEFORE vs $RESTORED"; fi
# Live activity grows by the restore/export log rows themselves (append-only).
AFTER=$(curl -s "$BASE/api/admin/backup" "${AHDR[@]}" -o /tmp/sr-backup2.json && python3 -c "import json; d=json.load(open('/tmp/sr-backup2.json')); print({k: len(v) for k,v in d['tables'].items()})")
echo "      live counts after restore (activity +2 from the restore/export logs): $AFTER"

echo "== Rate limits (LAST: they consume the per-IP budgets) =="
# Export rate limit: 31 rapid exports; earlier exports in this run already
# used part of the 30/min budget, so at least one 429 must appear.
OK200=0; N429=0
for i in $(seq 1 31); do
  S=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/designs/khat889/export?format=svg" -H "authorization: Bearer $ADMIN_TOKEN")
  if [ "$S" = 200 ]; then OK200=$((OK200+1)); elif [ "$S" = 429 ]; then N429=$((N429+1)); fi
done
echo "      export burst: 200 x $OK200, 429 x $N429 (of 31)"
if [ "$N429" -ge 1 ] && [ "$OK200" -le 30 ]; then PASS=$((PASS+1)); echo "PASS  export rate limit 30/min enforced"; else FAIL=$((FAIL+1)); echo "FAIL  export rate limit not enforced"; fi
# Auth rate limit: 6 rapid wrong-password logins -> at least one 429.
N429=0
for i in $(seq 1 6); do
  S=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d '{"identifier":"soriflimon6@gmail.com","password":"WrongPass"}')
  [ "$S" = 429 ] && N429=$((N429+1))
done
echo "      login burst 429s: $N429 (of 6)"
if [ "$N429" -ge 1 ]; then PASS=$((PASS+1)); echo "PASS  login rate limit 429 after failures"; else FAIL=$((FAIL+1)); echo "FAIL  login rate limit did not trigger"; fi

echo
echo "VERIFY: $PASS passed, $FAIL failed"
exit $((FAIL ? 1 : 0))
