#!/bin/bash
# put.sh <media_upload result json> <dir> <name...>  (names in request order) → appends name\tid\tcode to hf/ids.tsv
F=$1; D=$2; shift 2; i=0
for n in "$@"; do id=$(jq -r ".uploads[$i].media_id" $F); url=$(jq -r ".uploads[$i].upload_url" $F)
  code=$(curl -s -o /dev/null -w "%{http_code}" -X PUT -H "Content-Type: image/jpeg" --data-binary @$D/$n.jpg "$url")
  echo -e "$n\t$id\t$code" | tee -a ${TAKES_DIR:-/tmp/takes}/ids.tsv; i=$((i+1)); done
