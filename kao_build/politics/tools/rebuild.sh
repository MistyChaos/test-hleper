#!/usr/bin/env bash
# 一键重建与校验：bash tools/rebuild.sh  （在 kao_build/politics 目录下运行）
set -e
cd "$(dirname "$0")/.."
fail=0
for f in tools/shards/*.json; do
  node tools/check_shard.js "$f" > /dev/null || { echo "FAIL $f"; node tools/check_shard.js "$f" | tail -6; fail=1; }
done
[ "$fail" = "0" ] && echo "[1/4] shards OK ($(ls tools/shards/*.json | wc -l | tr -d ' ') 个分片)"
node tools/build.js
echo "[2/4] build OK"
node tools/validate.js
node tools/crosscheck.js > tools/review/crosscheck_final.txt 2>&1 || true
echo "[3/4] crosscheck 报告已写入 tools/review/crosscheck_final.txt"
node tools/report.js > tools/review/stats.md
echo "[4/4] 统计已写入 tools/review/stats.md"
