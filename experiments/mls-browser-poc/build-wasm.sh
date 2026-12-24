#!/usr/bin/env bash
set -euo pipefail

rustup target add wasm32-unknown-unknown

if ! command -v wasm-bindgen >/dev/null 2>&1; then
  cargo install wasm-bindgen-cli --version 0.2.130 --locked
fi

export RUSTFLAGS="${RUSTFLAGS:+${RUSTFLAGS} }--cfg mls_build_async"
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen \
  --target web \
  --out-dir pkg \
  target/wasm32-unknown-unknown/release/mls_browser_poc.wasm
