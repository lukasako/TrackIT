#!/bin/sh
set -eu
cd "$(dirname "$0")/../../.."
if [ "$#" -eq 0 ]; then
    sh apps/web/scripts/test-real-api.sh --shard=1/2
    sh apps/web/scripts/test-real-api.sh --shard=2/2
    exit 0
fi
TRACKIT_TEST_ISOLATED=false npm --prefix apps/web run check
web_test_project="trackit-web-check-$(date +%s)-$$"
web_test_container="$web_test_project-api"
compose_test() { docker compose -p "$web_test_project" -f compose.test.yaml "$@"; }
cleanup() {
    web_test_status=$?
    trap - EXIT HUP INT TERM
    docker rm -f "$web_test_container" >/dev/null 2>&1 || true
    compose_test down --volumes >/dev/null 2>&1 || true
    unset BOOTSTRAP_PASSWORD TRACKIT_TEST_ADMIN_PASSWORD
    exit "$web_test_status"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
compose_test build api-test
compose_test run -d --name "$web_test_container" -p 127.0.0.1:18081:8080 \
    -e ALERTS_ENABLED="${TRACKIT_TEST_ALERTS_ENABLED:-false}" \
    -e TRACKIT_ALERTS_INTERVAL_MS=1000 -e TRACKIT_ALERTS_INITIAL_DELAY_MS=1000 \
    --entrypoint java api-test -jar /workspace/build/libs/trackit-api.jar
python3 - <<'PY'
import time, http.client, urllib.request, urllib.error
for _ in range(90):
    try:
        with urllib.request.urlopen('http://127.0.0.1:18081/actuator/health/readiness', timeout=1) as response:
            if response.status == 200:
                break
    except (OSError, http.client.HTTPException):
        pass
    time.sleep(1)
else:
    raise SystemExit('La API aislada no inició. Revisá Docker y el puerto 18081.')
PY
export BOOTSTRAP_PASSWORD="$(node -e "process.stdout.write('TestOnly42!'+require('crypto').randomBytes(16).toString('hex'))")"
compose_test run --rm --no-deps -e SPRING_PROFILES_ACTIVE=bootstrap \
    -e SPRING_MAIN_WEB_APPLICATION_TYPE=none -e BOOTSTRAP_FIRST_NAME=Web \
    -e BOOTSTRAP_LAST_NAME=Test -e BOOTSTRAP_EMAIL=web-admin@example.invalid \
    -e BOOTSTRAP_PASSWORD --entrypoint java api-test -jar /workspace/build/libs/trackit-api.jar
export TRACKIT_TEST_ISOLATED=true
export TRACKIT_TEST_API_URL=http://127.0.0.1:18081/api/v1
export TRACKIT_TEST_ADMIN_EMAIL=web-admin@example.invalid
export TRACKIT_TEST_ADMIN_PASSWORD="$BOOTSTRAP_PASSWORD"
npm --prefix apps/web run test:integration
npm --prefix apps/web run test:e2e -- "$@"
