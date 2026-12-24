# Browser MLS proof of concept

This isolated, test-only workspace evaluates `mls-rs` in browser WebAssembly. It does not import the Campus Connect frontend, backend, database, authentication, environment, or production messaging code.

## Status: not built or browser-tested

The browser crypto provider and OpenMLS WASM bindings are documented as unsupported/experimental. This workspace contains an unvalidated integration prototype, not a functioning or production client. Do not enter real messages, credentials, or personal data.

The WASM build was attempted with `mls-rs` 0.58.2 and `mls-rs-crypto-webcrypto` 0.16.0, but stopped before compiling project code because the installed Visual Studio Build Tools do not include `link.exe`. A fallback GNU toolchain could not be downloaded because the environment's shell could not resolve external hosts. Checks performed:

- `cargo metadata --no-deps` and JavaScript syntax checks passed.
- `cargo build --target wasm32-unknown-unknown` failed at host proc-macro linking (`link.exe` not found); Rust project code was not compiled.
- `npm run build` was attempted and failed because the generated `pkg/mls_browser_poc.js` WASM binding is absent.
- No browser run or independent-client encryption/decryption, tampering, replay, removal, or post-compromise recovery test was completed.
- Chrome and Edge executables are present; Firefox and Safari are not. No browser compatibility result is available.
- The prototype has no persistent cryptographic storage; reload recovery and IndexedDB are not implemented.
- `git diff --check` reported no whitespace errors (only existing line-ending warnings).

The Rust client uses MLS in-memory storage and test identities only. The local relay code is a loopback test fixture, not a deployment server. Do not treat either as secure or functional until the build and all tests complete.

## Reattempting locally

Provide a Rust host toolchain with a working linker, `wasm32-unknown-unknown`, and `wasm-bindgen-cli` matching the generated binding version. Build the WASM crate with `RUSTFLAGS=--cfg mls_build_async`, generate the `pkg/` bindings, then run `npm install` and `npm run build`. Start `node server.mjs` and `npm run dev` in separate terminals for the local demo. The relay is loopback-only and stores test packets in memory.

## Candidate findings

- `mls-rs` 0.58.2 and `mls-rs-crypto-webcrypto` 0.16.0 share the `mls-rs-core` 0.27 API line. The official Web Crypto provider exposes P-256/AES-128, P-384/AES-256 and P-521/AES-256. Its release documentation classifies Web Crypto as unsupported; `mls-rs` itself says it has not received a full third-party security audit.
- OpenMLS 0.10.0 builds for `wasm32-unknown-unknown` in CI but lists WASM as unsupported/untested. Its `openmls-wasm` repository directory calls itself an experiment and a step toward proper WASM support, rather than a supported browser SDK.
- `mls-rs` is Apache-2.0 OR MIT; OpenMLS is MIT. Neither browser path is currently suitable to treat as production-ready. No dependency advisory scan or independent security audit was completed.

No cryptographic result, comparative performance result, production readiness, or post-compromise recovery is claimed.
