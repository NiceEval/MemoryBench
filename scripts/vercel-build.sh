#!/usr/bin/env bash
# Vercel 报告构建:本仓库跳过完整评测依赖安装，在 /tmp 安装静态站所需的
# 固定版本 NiceEval + Effect + Astro，再把 node_modules 链回仓库根。站点在可信 build 进程里
# 通过 niceeval/inspection/host 读取 Record，最终 site/ 只包含 MemoryBench 自己的 HTML/CSS。
# 版本必须与 package.json 的 niceeval / effect / astro 一致，保证构建可复现。
set -euo pipefail

REPO="$PWD"
BUILD_DIR=/tmp/niceeval-build

mkdir -p "$BUILD_DIR"
cd "$BUILD_DIR"
npm init -y >/dev/null
npm install --no-audit --no-fund \
  effect@4.1.4 \
  astro@7.2.9 \
  react@19.2.7 \
  react-dom@19.2.7 \
  niceeval@0.23.1-canary.183

# Vercel 的 build cache 会把上一次部署的 node_modules 原样恢复到仓库根(里面是旧版
# niceeval),ln -sfn 对已存在的目录会把链接建到目录内部而不是替换它——必须先清掉。
# 本地运行时不动真实 node_modules,直接拒绝。
if [ -e "$REPO/node_modules" ] && [ ! -L "$REPO/node_modules" ]; then
  if [ "${VERCEL:-}" = "1" ]; then
    rm -rf "$REPO/node_modules"
  else
    echo "refusing to replace real $REPO/node_modules; run in a clean clone" >&2
    exit 1
  fi
fi
ln -sfn "$BUILD_DIR/node_modules" "$REPO/node_modules"

cd "$REPO"
echo "niceeval version: $(node_modules/.bin/niceeval --version)"

node_modules/.bin/astro build --config website/astro.config.mjs
