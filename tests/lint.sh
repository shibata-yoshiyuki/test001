#!/bin/sh
# tests/lint.sh — ゲームの js をまとめて ESLint で調べる（使われていない変数・定義されていない名前・届かない分岐など）
# The 17 files share one global scope (plain <script> tags), so they are joined in load order and checked as one.
# Needs Node.js. ESLint 8 is fetched by npx the first time.   usage: sh tests/lint.sh
cd "$(dirname "$0")/.." || exit 1
tmp=$(mktemp -d)
for f in core sound data story-data story2-data world lobby wait net combat enemies pvp story coop input render main; do cat "js/$f.js"; echo; done > "$tmp/all.js"
npx --yes eslint@8 --no-eslintrc -c tests/eslintrc.json "$tmp/all.js"; code=$?
rm -rf "$tmp"; exit $code
