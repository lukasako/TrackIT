#!/bin/sh
# DETEKT_CLI apunta al ejecutable oficial detekt-cli 2.0.0-alpha.6.
set -u
cd "$(dirname "$0")/../../../.."
fase=${1:?Indicá antes o despues}
case "$fase" in antes|despues) ;; *) exit 64 ;; esac
: "${DETEKT_CLI:?Definí DETEKT_CLI con la ruta al ejecutable oficial}"
base="docs/testing/consigna-04/evidencias/$fase"
mkdir -p "$base"
"$DETEKT_CLI" --input apps/api/src/main/kotlin/com/trackit/api/assignments \
 --base-path . --language-version 2.3 \
 --report "html:$base/detekt.html" --report "sarif:$base/detekt.sarif" > "$base/detekt.log" 2>&1
resultado=$?
printf '%s\n' "$resultado" > "$base/detekt-exit-code.txt"
exit "$resultado"
