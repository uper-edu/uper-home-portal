#!/bin/sh
# Install the portal log ILM policy and index template, and attach the policy to existing daily indices.
# Run from the jump host: sh apply.sh            (prints the current settings first, as a backup)
# Strings keep the default text + .keyword mapping so existing Kibana searches and ElastAlert2 rules
# (level.keyword, event.keyword) keep working; numbers and dates get explicit types.
set -eu
cd "$(dirname "$0")"
ES=$(kubectl -n middleware get pod -l app=elasticsearch -o name | head -1)
# es METHOD PATH < body   (writes)      get PATH   (reads; Elasticsearch rejects a GET with a body)
es() { kubectl -n middleware exec -i "$ES" -c elasticsearch -- sh -c 'curl -sS -u "elastic:$ELASTIC_PASSWORD" -H "Content-Type: application/json" -X "$0" "localhost:9200/$1" --data-binary @-' "$1" "$2"; echo; }
get() { kubectl -n middleware exec "$ES" -c elasticsearch -- sh -c 'curl -sS -u "elastic:$ELASTIC_PASSWORD" "localhost:9200/$0"' "$1"; echo; }
stamp=$(date +%Y%m%d%H%M%S)
mkdir -p backups
get "_ilm/policy/uper-portal-logs-90d" > "backups/ilm-policy-$stamp.json" || true
get "_index_template/uper-home-portal-logs" > "backups/index-template-$stamp.json" || true
get "prod-uper-home-portal-*/_settings/index.lifecycle*" > "backups/index-lifecycle-$stamp.json" || true
grep -l '"error"' backups/*-"$stamp".json 2>/dev/null | grep -v -e ilm-policy -e index-template && { echo "backup of the current index settings failed; stopping"; exit 1; }
echo "previous settings saved under backups/*-$stamp.json"
es PUT "_ilm/policy/uper-portal-logs-90d" < ilm-policy.json
es PUT "_index_template/uper-home-portal-logs" < index-template.json
echo '{"index.lifecycle.name":"uper-portal-logs-90d"}' | es PUT "prod-uper-home-portal-*/_settings"
get "prod-uper-home-portal-*/_ilm/explain?filter_path=indices.*.phase,indices.*.policy" | head -c 600; echo
