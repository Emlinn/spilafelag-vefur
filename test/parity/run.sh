#!/bin/bash
# Side-by-side check that the PHP site answers exactly like the Node site.
#   test/parity/run.sh remote   (with a stand-in dashboard)
#   test/parity/run.sh local    (site on its own)
# Needs Node 24 and PHP 8.2+ (set NODE=/path PHP=/path if not on PATH). Uses ports 3201, 3202, 3399
# and throwaway databases in test/parity/db/.
# run.sh remote|local  — start mock + Node site + PHP site on throwaway databases, compare.
set -u
SUITE=${1:-remote}
HERE=$(cd "$(dirname "$0")" && pwd)
SITE=$(cd "$HERE/../.." && pwd)
NODE=${NODE:-node}
PHP=${PHP:-php}
KEY=$(printf 'k%.0s' {1..64})
rm -rf "$HERE/db" && mkdir -p "$HERE/db/node" "$HERE/db/php"
fuser -k 3201/tcp 3202/tcp 3399/tcp 2>/dev/null; sleep 0.3
INNRI_LYKILL=$KEY PORT=3399 $NODE "$HERE/mock-dashboard.mjs" & MOCK=$!
if [ "$SUITE" = remote ]; then REMOTE_ENV="STJORNBORD_URL=http://127.0.0.1:3399 INNRI_LYKILL=$KEY"; else REMOTE_ENV=""; fi
(cd $SITE && env $REMOTE_ENV TRUST_PROXY=1 PORT=3201 HOST=127.0.0.1 DB_PATH=$HERE/db/node/vefur.db $NODE server.js > $HERE/node.log 2>&1) & NODEPID=$!
(cd $SITE && env $REMOTE_ENV TRUST_PROXY=1 DB_PATH=$HERE/db/php/vefur.db $PHP -S 127.0.0.1:3202 router.php > $HERE/php.log 2>&1) & PHPPID=$!
sleep 1.5
if [ "$SUITE" = local ]; then
  DBS=$HERE/db/node/vefur.db,$HERE/db/php/vefur.db $NODE "$HERE/compare.mjs" 3201 3202 local
else
  $NODE "$HERE/compare.mjs" 3201 3202 remote
fi
RC=$?
echo "== databases"
for d in node php; do echo "-- $d"; $NODE $HERE/sql.mjs $HERE/db/$d/vefur.db "SELECT id,name,email,kennitala,phone,interests,message,guardian_name,guardian_contact,status,is_admin,approved_at FROM members ORDER BY id; SELECT 'sessions', COUNT(*) FROM sessions;" > $HERE/db/$d.txt; cat $HERE/db/$d.txt; done
diff $HERE/db/node.txt $HERE/db/php.txt && echo "databases identical"
fuser -k 3201/tcp 3202/tcp 3399/tcp >/dev/null 2>&1
exit $RC
