#!/usr/bin/env bash
# SR CNC EXPERT — wipe Phase 5 verification test data from LOCAL D1 only.
# Keeps the 18 seeded public designs + LEARNSMALL1 + the 25 knowledge +
# 9 teaching seed rows. Deletes test users, sessions, unlocks, uploads,
# projects, requests, activity, test-generated designs/knowledge, and the
# test Admin PIN (restoring the pre-test state: no PIN set).
# The PRE-SEEDED Admin account (migrations/0004: soriflimon6@gmail.com /
# srlimonsharif, passwordless, is_admin=1) is RE-INSERTED after the wipe,
# so the local D1 stays usable for the next verification run — the owner
# flow (bootstrap PIN -> first password -> Admin login) needs that row.
# NEVER run with --remote. Usage: bash scripts/cleanup-test-data.sh
set -u
cd "$(dirname "$0")/.."

DESIGN_IDS=$(python3 -c "
import json
d = json.load(open('seed/designs.json'))
print(','.join(repr(x['id']) for x in d['designs']))")
KNOW_IDS=$(grep -o "'know-[^']*'" seed/learning-seed.sql | sort -u | tr '\n' ',' | sed 's/,$//')
TM_IDS=$(grep -o "'teach-[0-9]*'" seed/learning-seed.sql | sort -u | tr '\n' ',' | sed 's/,$//')
echo "Keeping designs: $DESIGN_IDS + LEARNSMALL1"
echo "Keeping knowledge: $KNOW_IDS"
echo "Keeping teaching: $TM_IDS"

SQL_FILE=$(mktemp /tmp/sr-cleanup-XXXXXX.sql)
cat > "$SQL_FILE" <<EOF
DELETE FROM sessions;
DELETE FROM admin_unlocks;
DELETE FROM activity;
DELETE FROM upload_requests;
DELETE FROM user_files;
DELETE FROM projects;
DELETE FROM learned_designs WHERE id <> 'ld-learnsmall1';
DELETE FROM knowledge WHERE id NOT IN ($KNOW_IDS);
DELETE FROM teaching_materials WHERE id NOT IN ($TM_IDS);
DELETE FROM designs WHERE id NOT IN ($DESIGN_IDS, 'LEARNSMALL1');
DELETE FROM users;
DELETE FROM settings WHERE key = 'admin_pin_hash';
EOF
npx wrangler d1 execute sr-cnc-expert --local --file="$SQL_FILE" 2>&1 | grep -cE '"success": true'
rm -f "$SQL_FILE"
# Re-seed the pre-seeded Admin (the INSERT from migrations/0004, run on
# its own — NOT the whole migration file, whose ALTER TABLE would fail on
# a DB where 0004 is already applied), so the next verification run can
# do the owner flow again. Without this the wipe would leave zero users
# and bootstrap PIN / first-password would fail with 401/404.
# Idempotent: WHERE NOT EXISTS does nothing if the row already exists.
npx wrangler d1 execute sr-cnc-expert --local --command="INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin) SELECT 'seed-admin-0001', 'soriflimon6@gmail.com', 'srlimonsharif', 'SR Limon Sharif', '01707067061', NULL, 1 WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'soriflimon6@gmail.com' OR lower(username) = 'srlimonsharif');" 2>&1 | grep -cE '"success": true'
echo "--- after cleanup (1 user = the re-seeded Admin) ---"
npx wrangler d1 execute sr-cnc-expert --local --command="SELECT (SELECT COUNT(*) FROM designs) AS designs, (SELECT COUNT(*) FROM designs WHERE visibility='public') AS public_designs, (SELECT COUNT(*) FROM knowledge) AS knowledge, (SELECT COUNT(*) FROM teaching_materials) AS teaching, (SELECT COUNT(*) FROM learned_designs) AS learned, (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM sessions) AS sessions, (SELECT COUNT(*) FROM user_files) AS files, (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM upload_requests) AS requests, (SELECT COUNT(*) FROM activity) AS activity, (SELECT COUNT(*) FROM settings WHERE key='admin_pin_hash') AS pin_set;" 2>&1 | grep -A16 '"results"' | head -20
