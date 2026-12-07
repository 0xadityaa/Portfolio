#!/bin/sh
# usage: run_all.sh PY OUT_DIR K N
# Runs the three reader arms one after another, 4 threads each (set in read.py).
PY=$1; OUT=$2; K=$3; N=$4
D=$(dirname "$0")
for arm in rag closed oracle; do
  $PY -u $D/read.py $OUT $arm $K $N
done
uptime > $D/uptime_run_end.txt
echo ALLDONE
