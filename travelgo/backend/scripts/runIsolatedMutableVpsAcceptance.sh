#!/usr/bin/env bash
# Portable Linux runner for isolated TASK21.48 Native Database, Upgrade (22->23->24),
# Mutable VPS ACL, Principal Owner (synthetic), and Admin Team HTTP Acceptance.
#
# Never touches protected databases or publishes 0.0.0.0 ports.
# Cleans up its disposable network, containers, and volume automatically on exit.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TRAVELGO_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
POSTGIS_IMAGE="${HUGO_ACCEPT_POSTGIS_IMAGE:-postgis/postgis:15-3.7-alpine}"
NODE_IMAGE="${HUGO_ACCEPT_NODE_IMAGE:-node:22-alpine}"

FRESH_ONLY=false
if [[ "${1:-}" == '--fresh-only' && "$#" == 1 ]]; then FRESH_ONLY=true;
elif [[ "$#" != 0 ]]; then echo 'Usage: runner [--fresh-only]' >&2; exit 2; fi
OWNER_TAG="2149a-$(date +%s)-$$-${RANDOM}"
NET_NAME="hugo_accept_net_${OWNER_TAG}"
EDGE_NET_NAME="hugo_accept_browser_edge_${OWNER_TAG}"
PG_CONTAINER="hugo_accept_pg_${OWNER_TAG}"
NODE_CONTAINER="hugo_accept_node_${OWNER_TAG}"
WORKER_CONTAINER="hugo_accept_auth_worker_${OWNER_TAG}"
DEPS_VOLUME="hugo_accept_deps_${OWNER_TAG}"
TMP_DIR="$(mktemp -d -t hugo-2148-accept-XXXXXX)"
TRAVELGO_MOUNT="${TRAVELGO_DIR}"
TMP_MOUNT="${TMP_DIR}"
# Git Bash must pass Docker container paths unchanged and use native bind sources.
if command -v cygpath >/dev/null 2>&1; then
  export MSYS_NO_PATHCONV=1
  TRAVELGO_MOUNT="$(cygpath -m "${TRAVELGO_DIR}")"
  TMP_MOUNT="$(cygpath -m "${TMP_DIR}")"
fi

cleanup() {
  if [[ -n "${WATCHER_PID:-}" ]]; then kill "${WATCHER_PID}" >/dev/null 2>&1 || true; fi
  for resource in "${NODE_CONTAINER}" "${WORKER_CONTAINER}" "${PG_CONTAINER}"; do
    if [[ "$(docker inspect -f '{{index .Config.Labels "travelgo.accept.owner"}}' "${resource}" 2>/dev/null)" == "${OWNER_TAG}" ]]; then
      docker rm -f -v "${resource}" >/dev/null 2>&1 || true
    fi
  done
  if [[ "$(docker network inspect -f '{{index .Labels "travelgo.accept.owner"}}' "${NET_NAME}" 2>/dev/null)" == "${OWNER_TAG}" ]]; then
    docker network rm "${NET_NAME}" >/dev/null 2>&1 || true
  fi
  if [[ "$(docker network inspect -f '{{index .Labels "travelgo.accept.owner"}}' "${EDGE_NET_NAME}" 2>/dev/null)" == "${OWNER_TAG}" ]]; then
    docker network rm "${EDGE_NET_NAME}" >/dev/null 2>&1 || true
  fi
  if [[ "$(docker volume inspect -f '{{index .Labels "travelgo.accept.owner"}}' "${DEPS_VOLUME}" 2>/dev/null)" == "${OWNER_TAG}" ]]; then
    docker volume rm "${DEPS_VOLUME}" >/dev/null 2>&1 || true
  fi
  rm -rf "${TMP_DIR}" || true
}
trap cleanup EXIT

BROWSER_RUN="${AUTHC_BROWSER_RUN:-false}"
if [[ "${BROWSER_RUN}" == true ]]; then
  case "${AUTHC_BROWSER_PROJECT:-}" in
    edge-desktop-exact25|edge-mobile-exact25) ;;
    *) echo 'AUTHC_BROWSER_PROJECT_REQUIRED' >&2; exit 2 ;;
  esac
  case "${AUTHC_BROWSER_BATCH:-}" in
    admin) BROWSER_SPEC=admin-team-exact25.spec.ts ;;
    auth) BROWSER_SPEC=auth-admin-exact25.spec.ts ;;
    *) echo 'AUTHC_BROWSER_BATCH_REQUIRED' >&2; exit 2 ;;
  esac
  [[ -x "${TRAVELGO_DIR}/frontend/node_modules/.bin/playwright" ]] || { echo 'PLAYWRIGHT_DEPENDENCY_MISSING' >&2; exit 2; }
  if command -v cygpath >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command '$r=[math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024); Write-Output "BROWSER_PREFLIGHT AvailableMiB=$r"; if($r -lt 5120){exit 86}'
  else
    browser_available="$(awk '/MemAvailable:/ {print int($2/1024)}' /proc/meminfo)"
    echo "BROWSER_PREFLIGHT AvailableMiB=${browser_available}"
    (( browser_available >= 5120 )) || exit 86
  fi
fi

resource_gate() {
  if command -v cygpath >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command '$r=[math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024); $d=[math]::Round((Get-PSDrive C).Free/1GB,2); $c=Get-Counter "\Memory\Committed Bytes","\Memory\Commit Limit"; $used=[math]::Floor(($c.CounterSamples|Where-Object Path -Like "*committed bytes").CookedValue/1MB); $limit=[math]::Floor(($c.CounterSamples|Where-Object Path -Like "*commit limit").CookedValue/1MB); Write-Output "RESOURCE_GATE AvailableMiB=$r CommittedMiB=$used CommitLimitMiB=$limit DiskFreeGiB=$d"; if($r -lt 4096 -or ($limit-$used) -lt 2048){Write-Output "RESOURCE_BLOCKED NativeMinMiB=4096 CommitHeadroomMinMiB=2048"; exit 86}'
  else
    local available
    available="$(awk '/MemAvailable:/ {print int($2/1024)}' /proc/meminfo)"
    echo "RESOURCE_GATE AvailableMiB=${available}"
    df -Pk "${TRAVELGO_DIR}"
    if (( available < 4096 )); then echo "RESOURCE_BLOCKED NativeMinMiB=4096 MissingMiB=$((4096-available))"; return 86; fi
  fi
}

if [[ ! -f "${TRAVELGO_DIR}/backend/dist/app.js" ]]; then
  echo "ERROR: ${TRAVELGO_DIR}/backend/dist/app.js not found. Run 'cd travelgo/backend && npm ci && npm run build' first." >&2
  exit 1
fi

SUPER_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
MIGRATOR_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
RUNTIME_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
WORKER_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
JWT_KEY="$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
HMAC_KEY="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
ENC_KEY="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
# Never import the owner's backend .env into disposable acceptance processes.
: > "${TMP_DIR}/empty.env"

resource_gate
docker volume create --label "travelgo.accept.owner=${OWNER_TAG}" "${DEPS_VOLUME}" >/dev/null
echo '[dependencies] Installing exact lockfile into disposable Linux node_modules...'
docker run --rm --name "${NODE_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" \
  -v "${TRAVELGO_MOUNT}/backend/package.json:/deps/package.json:ro" \
  -v "${TRAVELGO_MOUNT}/backend/package-lock.json:/deps/package-lock.json:ro" \
  -v "${DEPS_VOLUME}:/deps/node_modules" -w /deps "${NODE_IMAGE}" \
  sh -c 'npm ci --no-audit --no-fund && node -e '\''const s=require("sharp"); if(process.platform!=="linux")process.exit(1); console.log(JSON.stringify({platform:process.platform,node:process.version,sharp:s.versions.sharp}));'\'''

resource_gate
docker network create --internal --label "travelgo.accept.owner=${OWNER_TAG}" "${NET_NAME}" >/dev/null
docker run -d --name "${PG_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" --network "${NET_NAME}" --network-alias postgres \
  -e POSTGRES_USER=postgres -e "POSTGRES_PASSWORD=${SUPER_PASS}" -e POSTGRES_DB=postgres \
  "${POSTGIS_IMAGE}" >/dev/null

echo "[1/5] Waiting for isolated disposable PostGIS container (${PG_CONTAINER})..."
for _ in $(seq 1 40); do
  if docker exec "${PG_CONTAINER}" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "${PG_CONTAINER}" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null

if [[ "${FRESH_ONLY}" == false ]]; then
echo "[2/5] Verifying final-byte upgrade 01-22 -> 23 -> 24 on isolated upgrade DB..."
docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d postgres \
  -c "CREATE DATABASE hugotravel_upgrade_22_24_test;" \
  -c "COMMENT ON DATABASE hugotravel_upgrade_22_24_test IS 'hugotravel-isolated-test-database-v1';" >/dev/null
docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugotravel_upgrade_22_24_test \
  -c "CREATE EXTENSION IF NOT EXISTS postgis;" \
  -c "CREATE TABLE schema_migrations(filename VARCHAR(255) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW());" >/dev/null

for sql_file in "${TRAVELGO_DIR}"/database/migrations/*.sql; do
  base_name="$(basename "${sql_file}")"
  if [[ "${base_name}" == "20261202_23_auth_email_otp.sql" || "${base_name}" == "20261202_24_admin_team.sql" || "${base_name}" == "20261204_25_auth_recovery_jobs.sql" ]]; then
    continue
  fi
  sha="$(sha256sum "${sql_file}" | awk '{print $1}')"
  docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugotravel_upgrade_22_24_test < "${sql_file}" >/dev/null
  docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugotravel_upgrade_22_24_test \
    -c "INSERT INTO schema_migrations(filename,checksum) VALUES ('${base_name}','${sha}');" >/dev/null
done

for upg_name in "20261202_23_auth_email_otp.sql" "20261202_24_admin_team.sql" "20261204_25_auth_recovery_jobs.sql"; do
  sql_file="${TRAVELGO_DIR}/database/migrations/${upg_name}"
  sha="$(sha256sum "${sql_file}" | awk '{print $1}')"
  docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugotravel_upgrade_22_24_test < "${sql_file}" >/dev/null
  docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugotravel_upgrade_22_24_test \
    -c "INSERT INTO schema_migrations(filename,checksum) VALUES ('${upg_name}','${sha}');" >/dev/null
done
UPG_COUNT="$(docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -tA -U postgres -d hugotravel_upgrade_22_24_test -c "SELECT count(*) FROM schema_migrations;")"
[[ "${UPG_COUNT}" == "25" ]] || { echo "Upgrade count mismatch: ${UPG_COUNT}" >&2; exit 1; }
echo "UPGRADE_22_TO_23_TO_24_TO_25_FINAL_BYTES=PASS"
# Historical Hotel migrations create cluster-level roles. Retire only this labeled
# disposable upgrade cluster before starting the independent fresh target.
docker rm -f -v "${PG_CONTAINER}" >/dev/null
docker run -d --name "${PG_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" --network "${NET_NAME}" --network-alias postgres \
  -e POSTGRES_USER=postgres -e "POSTGRES_PASSWORD=${SUPER_PASS}" -e POSTGRES_DB=postgres \
  "${POSTGIS_IMAGE}" >/dev/null
for _ in $(seq 1 40); do
  if docker exec "${PG_CONTAINER}" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "${PG_CONTAINER}" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null
else
  LEDGER="$(cd "${TRAVELGO_DIR}/database/migrations" && for f in *.sql; do printf '%s %s\n' "$f" "$(sha256sum "$f" | cut -d ' ' -f1)"; done | sha256sum | cut -d ' ' -f1)"
  [[ "${LEDGER}" == '77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864' ]] || { echo 'Source ledger mismatch' >&2; exit 1; }
  echo 'UPGRADE_NOT_RERUN: unchanged exact ledger; reuse reviewed prior evidence'
fi

echo "[3/5] Bootstrapping fresh hugo_2148_mutable_vps_demo (SQL00 -> passwords -> SQL01)..."
docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d postgres \
  < "${TRAVELGO_DIR}/database/mutable_vps_2148/00_operator_bootstrap.candidate.sql" >/dev/null
docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d postgres \
  -v "mig_pw=${MIGRATOR_PASS}" -v "rt_pw=${RUNTIME_PASS}" -v "worker_pw=${WORKER_PASS}" \
  >/dev/null <<'SQL'
ALTER ROLE vps_demo_migrator PASSWORD :'mig_pw';
ALTER ROLE vps_demo_runtime PASSWORD :'rt_pw';
ALTER ROLE vps_demo_auth_worker PASSWORD :'worker_pw';
SQL
docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugo_2148_mutable_vps_demo \
  < "${TRAVELGO_DIR}/database/mutable_vps_2148/01_operator_extension.candidate.sql" >/dev/null

echo "[4/5] Applying exact migrations 01-24 as vps_demo_migrator, then candidate SQL02 ACL..."
cat > "${TMP_DIR}/identity.json" <<'JSON'
{"id":"TASK21.48-AUTH-C-MUTABLE-VPS","mode":"mutable-vps-demo-2148","composeProject":"hugo_2148_mutable_vps_demo","database":"hugo_2148_mutable_vps_demo","sentinel":"hugotravel-2148-mutable-vps-demo-v1","host":"postgres","port":5432,"migratorRole":"vps_demo_migrator","appRole":"vps_demo_runtime","authRole":"vps_demo_auth","teamRole":"vps_demo_team","recoveryWorkerRole":"vps_demo_auth_worker","migrationCount":25,"migrationLedgerSha256":"77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864","migration23Sha256":"93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4","migration24Sha256":"c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6","migration25Sha256":"7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9"}
JSON
EXPIRES_AT="$(date -u -d '+30 minutes' '+%Y-%m-%dT%H:%M:%SZ')"
cat > "${TMP_DIR}/mig-approval.json" <<JSON
{"id":"TASK21.49-A-MIGRATIONS_01_25","project":"hugo_2148_mutable_vps_demo","database":"hugo_2148_mutable_vps_demo","sentinel":"hugotravel-2148-mutable-vps-demo-v1","ledger":"77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864","expiresAt":"${EXPIRES_AT}"}
JSON

docker run --rm --name "${NODE_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" --network "${NET_NAME}" \
  -v "${TRAVELGO_MOUNT}:/workspace/travelgo:ro" \
  -v "${DEPS_VOLUME}:/workspace/travelgo/backend/node_modules:ro" \
  -v "${TMP_MOUNT}:/run/identity:ro" \
  -v "${TMP_MOUNT}/empty.env:/workspace/travelgo/backend/.env:ro" \
  -w /workspace/travelgo/backend \
  -e NODE_ENV=production \
  -e "JWT_SECRET=${JWT_KEY}" \
  -e TRAVELGO_DEPLOYMENT_MODE=mutable-vps-demo-2148 \
  -e TRAVELGO_COMPOSE_PROJECT=hugo_2148_mutable_vps_demo \
  -e TRAVELGO_DEPLOYMENT_IDENTITY_FILE=/run/identity/identity.json \
  -e MUTABLE_VPS_MIGRATION_APPROVAL_FILE=/run/identity/mig-approval.json \
  -e TRAVELGO_PRIVATE_PROXY_ENABLED=true \
  -e DB_HOST=postgres -e DB_PORT=5432 -e DB_NAME=hugo_2148_mutable_vps_demo \
  -e DB_USER=vps_demo_migrator -e "DB_PASSWORD=${MIGRATOR_PASS}" -e DB_SSL=false \
  "${NODE_IMAGE}" node dist/scripts/migrate.js --mutable-vps-demo-2148 --include-hotel-lock-pilot --apply

docker exec -i -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U postgres -d hugo_2148_mutable_vps_demo \
  < "${TRAVELGO_DIR}/database/mutable_vps_2148/02_post_migration_acl.candidate.sql" >/dev/null

mkdir -p "${TMP_DIR}/outbox"
docker run -d --name "${WORKER_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" --network "${NET_NAME}" \
  -v "${TRAVELGO_MOUNT}:/workspace/travelgo:ro" \
  -v "${DEPS_VOLUME}:/workspace/travelgo/backend/node_modules:ro" \
  -v "${TMP_MOUNT}:/run/identity" \
  -v "${TMP_MOUNT}/empty.env:/workspace/travelgo/backend/.env:ro" \
  -w /workspace/travelgo/backend \
  -e NODE_ENV=production -e "JWT_SECRET=${JWT_KEY}" -e TRAVELGO_DEPLOYMENT_MODE=mutable-vps-demo-2148 \
  -e TRAVELGO_COMPOSE_PROJECT=hugo_2148_mutable_vps_demo \
  -e TRAVELGO_DEPLOYMENT_IDENTITY_FILE=/run/identity/identity.json \
  -e TRAVELGO_PRIVATE_PROXY_ENABLED=true \
  -e DB_HOST=postgres -e DB_PORT=5432 -e DB_NAME=hugo_2148_mutable_vps_demo \
  -e DB_USER=vps_demo_auth_worker -e "DB_PASSWORD=${WORKER_PASS}" -e DB_SSL=false \
  -e AUTH_EMAIL_OTP_ENABLED=true -e WEB_FOUNDATION_ENABLED=true -e WEB_ACCOUNT_SECURITY_ENABLED=true \
  -e AUTH_RECOVERY_WORKER_ENABLED=true -e "AUTH_OTP_HMAC_KEY_HEX=${HMAC_KEY}" \
  -e "AUTH_RECOVERY_ENC_KEY_HEX=${ENC_KEY}" \
  -e SMTP_HOST=127.0.0.1 -e SMTP_PORT=587 -e SMTP_REQUIRE_TLS=true \
  -e SMTP_USER=noreply@travelgo.test -e SMTP_APP_PASSWORD=synthetic-only \
  -e MAIL_FROM=noreply@travelgo.test \
  -e AUTHC_TEST_WORKER=true -e AUTHC_TEST_OUTBOX=/run/identity/outbox \
  -e REVIEW_PERSISTENT_WORKER_ENABLED=false -e TRAVEL_WEB_WORKER_ENABLED=false \
  -e AGENT_CORE_LLM_ENABLED=false -e AI_NATIVE_CONSULTATION_MODEL_ENABLED=false -e LLM_LIVE_ENABLED=false \
  "${NODE_IMAGE}" node scripts/authRecoveryAcceptanceWorker.mjs >/dev/null
for _ in $(seq 1 40); do
  ready="$(docker exec -e "PGPASSWORD=${SUPER_PASS}" "${PG_CONTAINER}" psql -tA -U postgres -d hugo_2148_mutable_vps_demo -c 'SELECT count(*) FROM auth_recovery_worker_state WHERE singleton=true AND heartbeat_at>now()-interval '\''30 seconds'\'';' 2>/dev/null || true)"
  if [[ "${ready}" == "1" ]]; then break; fi
  sleep 1
done
[[ "${ready:-}" == "1" ]] || { echo 'AUTH_RECOVERY_WORKER_NOT_READY' >&2; docker logs "${WORKER_CONTAINER}" 2>&1 | tail -n 30 >&2; exit 1; }
if [[ "${AUTHC_TARGET_REMAINING_ONLY:-false}" == true ]]; then
  (
    for _ in $(seq 1 600); do
      if [[ -f "${TMP_DIR}/outbox/.restart-request" ]]; then
        [[ "$(docker inspect -f '{{index .Config.Labels "travelgo.accept.owner"}}' "${WORKER_CONTAINER}" 2>/dev/null)" == "${OWNER_TAG}" ]] || exit 1
        docker restart "${WORKER_CONTAINER}" >/dev/null
        touch "${TMP_DIR}/outbox/.restart-done"
        exit 0
      fi
      sleep 0.2
    done
    exit 1
  ) &
  WATCHER_PID=$!
fi
if [[ "${AUTHC_BROWSER_HOLD:-false}" == true || "${BROWSER_RUN}" == true ]]; then
  if command -v cygpath >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command '$r=[math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024); Write-Output "BROWSER_GATE AvailableMiB=$r"; if($r -lt 5120){exit 86}'
  else
    browser_available="$(awk '/MemAvailable:/ {print int($2/1024)}' /proc/meminfo)"
    echo "BROWSER_GATE AvailableMiB=${browser_available}"
    (( browser_available >= 5120 )) || exit 86
  fi
fi

if [[ "${BROWSER_RUN}" == true ]]; then
  echo '[5/5] Starting isolated browser fixture API without native load tests...'
else
  echo '[5/5] Running full native Mutable ACL + Owner + Admin Team HTTP + Business matrix...'
fi
BROWSER_ARGS=(--rm)
if [[ "${AUTHC_BROWSER_HOLD:-false}" == true || "${BROWSER_RUN}" == true ]]; then BROWSER_ARGS=(-d -p '127.0.0.1:18549:5000'); fi
docker run "${BROWSER_ARGS[@]}" --name "${NODE_CONTAINER}" --label "travelgo.accept.owner=${OWNER_TAG}" --network "${NET_NAME}" \
  -v "${TRAVELGO_MOUNT}:/workspace/travelgo:ro" \
  -v "${DEPS_VOLUME}:/workspace/travelgo/backend/node_modules:ro" \
  -v "${TMP_MOUNT}/empty.env:/workspace/travelgo/backend/.env:ro" \
  -w /workspace/travelgo/backend \
  -e AUTHC_TEST_PG_HOST=postgres \
  -e AUTHC_TEST_PG_PORT=5432 \
  -e "AUTHC_TEST_MIGRATOR_PASS=${MIGRATOR_PASS}" \
  -e "AUTHC_TEST_RUNTIME_PASS=${RUNTIME_PASS}" \
  -e "AUTHC_TEST_WORKER_PASS=${WORKER_PASS}" \
  -e "AUTHC_TEST_HMAC_KEY=${HMAC_KEY}" \
  -e AUTHC_TEST_OUTBOX=/run/identity/outbox \
  -v "${TMP_MOUNT}:/run/identity:ro" \
  -v "${TMP_MOUNT}/outbox:/run/identity/outbox:rw" \
  -e "AUTHC_TARGET_GROUP4_ONLY=${AUTHC_TARGET_GROUP4_ONLY:-false}" \
  -e "AUTHC_TARGET_AUTH_TIMING_ONLY=${AUTHC_TARGET_AUTH_TIMING_ONLY:-false}" \
  -e "AUTHC_TARGET_REMAINING_ONLY=${AUTHC_TARGET_REMAINING_ONLY:-false}" \
  -e "AUTHC_BROWSER_HOLD=$([[ "${BROWSER_RUN}" == true ]] && echo true || echo "${AUTHC_BROWSER_HOLD:-false}")" \
  -e "AUTHC_BROWSER_FIXTURE_ONLY=${BROWSER_RUN}" \
  "${NODE_IMAGE}" node scripts/nativeMutableVpsAcceptance.mjs
if [[ "${AUTHC_TARGET_REMAINING_ONLY:-false}" == true ]]; then
  if docker logs "${WORKER_CONTAINER}" 2>&1 | grep -Eq '@travelgo\.test|SynPass_|AUTH_RECOVERY_ENC_KEY|AUTH_OTP_HMAC_KEY'; then
    echo 'AUTHC_WORKER_LOG_SECRET_REJECTED' >&2
    exit 1
  fi
  echo 'AUTHC_WORKER_LOG_SECRET_CHECK=PASS'
fi
if [[ "${AUTHC_BROWSER_HOLD:-false}" == true || "${BROWSER_RUN}" == true ]]; then
  docker network create --label "travelgo.accept.owner=${OWNER_TAG}" "${EDGE_NET_NAME}" >/dev/null
  docker network connect "${EDGE_NET_NAME}" "${NODE_CONTAINER}"
  for _ in $(seq 1 120); do
    [[ -f "${TMP_DIR}/outbox/browser-fixture.json" ]] && break
    if [[ "$(docker inspect -f '{{.State.Running}}' "${NODE_CONTAINER}" 2>/dev/null || true)" != true ]]; then
      docker logs "${NODE_CONTAINER}" 2>&1 | tail -n 20 >&2
      exit 1
    fi
    sleep 1
  done
  [[ -f "${TMP_DIR}/outbox/browser-fixture.json" ]] || { echo 'AUTHC_BROWSER_NOT_READY' >&2; exit 1; }
  for _ in $(seq 1 30); do
    if curl --silent --fail --max-time 2 'http://127.0.0.1:18549/api/health' >/dev/null; then break; fi
    sleep 1
  done
  curl --silent --fail --max-time 2 'http://127.0.0.1:18549/api/health' >/dev/null || { echo 'AUTHC_BROWSER_API_UNREADY' >&2; exit 1; }
  if [[ "${BROWSER_RUN}" == true ]]; then
    if command -v cygpath >/dev/null 2>&1; then
      export AUTHC_BROWSER_FIXTURE="$(cygpath -w "${TMP_DIR}/outbox/browser-fixture.json")"
      export AUTHC_BROWSER_EVIDENCE="$(cygpath -w "${TRAVELGO_DIR}/../.git/task2149a/browser-evidence")"
    else
      export AUTHC_BROWSER_FIXTURE="${TMP_DIR}/outbox/browser-fixture.json"
      export AUTHC_BROWSER_EVIDENCE="${TRAVELGO_DIR}/../.git/task2149a/browser-evidence"
    fi
    echo "AUTHC_BROWSER_READY project=${AUTHC_BROWSER_PROJECT} batch=${AUTHC_BROWSER_BATCH}"
    browser_status=0
    (cd "${TRAVELGO_DIR}/frontend" && timeout 420s ./node_modules/.bin/playwright test \
      --config playwright.auth-exact25.config.ts "e2e/${BROWSER_SPEC}" \
      --project "${AUTHC_BROWSER_PROJECT}" --reporter=line) || browser_status=$?
    touch "${TMP_DIR}/outbox/browser.done"
    timeout 20s docker wait "${NODE_CONTAINER}" >/dev/null || true
    echo "AUTHC_BROWSER_EXIT=${browser_status}"
    exit "${browser_status}"
  fi
  echo "AUTHC_BROWSER_FIXTURE_PATH=${TMP_DIR}/outbox/browser-fixture.json"
  echo "AUTHC_BROWSER_DONE_PATH=${TMP_DIR}/outbox/browser.done"
  for _ in $(seq 1 600); do
    [[ -f "${TMP_DIR}/outbox/browser.done" ]] && break
    sleep 1
  done
  [[ -f "${TMP_DIR}/outbox/browser.done" ]] || { echo 'AUTHC_BROWSER_TIMEOUT' >&2; exit 1; }
  docker logs "${NODE_CONTAINER}" 2>&1 | tail -n 3
fi
