#!/bin/sh
# Install the portal log ILM policy and index template, and attach the policy to existing daily indices.
# Run from the jump host: sh apply.sh            (prints the current settings first, as a backup)
# Strings keep the default text + .keyword mapping so existing Kibana searches and ElastAlert2 rules
# (level.keyword, event.keyword) keep working; numbers and dates get explicit types.
set -eu
cd "$(dirname "$0")"
ES=$(kubectl -n middleware get pod -l app=elasticsearch -o name | head -1)
es() { kubectl -n middleware exec -i "$ES" -c elasticsearch -- sh -c 'curl -sS -u "elastic:$ELASTIC_PASSWORD" -H "Content-Type: application/json" -X "$0" "localhost:9200/$1" --data-binary @-' "$1" "$2"; echo; }
stamp=$(date +%Y%m%d%H%M%S)
mkdir -p backups
echo '' | es GET "_ilm/policy/uper-portal-logs-90d" > "backups/ilm-policy-$stamp.json" || true
echo '' | es GET "_index_template/uper-home-portal-logs" > "backups/index-template-$stamp.json" || true
echo '' | es GET "prod-uper-home-portal-*/_settings/index.lifecycle*" > "backups/index-lifecycle-$stamp.json" || true
echo "previous settings saved under backups/*-$stamp.json"
es PUT "_ilm/policy/uper-portal-logs-90d" < ilm-policy.json
es PUT "_index_template/uper-home-portal-logs" < index-template.json
echo '{"index.lifecycle.name":"uper-portal-logs-90d"}' | es PUT "prod-uper-home-portal-*/_settings"
echo '' | es GET "prod-uper-home-portal-*/_ilm/explain?filter_path=indices.*.phase,indices.*.policy" | head -c 600; echo
