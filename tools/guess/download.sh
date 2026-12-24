#!/bin/sh
# Fetches the first ~6.5 MB (about 10k drawings) of each Quick, Draw! class. CC BY 4.0.
# Usage: tools/guess/download.sh <empty-dir>   (untrusted data: only ever parsed as JSON)
set -eu
dir=$1
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$dir"
{ grep "^  '" "$root/src/guess/labels.ts" | grep -o "'[^']*'" | tr -d "'" | grep -v '^stick figure$'; echo yoga; } |
  tr ' ' '_' |
  xargs -P 8 -I{} sh -c '
    n=$1; u=$(printf %s "$n" | sed "s/_/%20/g")
    curl -sf --retry 4 -r 0-6500000 -o "$2/$n.ndjson" "https://storage.googleapis.com/quickdraw_dataset/full/simplified/$u.ndjson" || echo "FAILED $n"
  ' _ {} "$dir"
