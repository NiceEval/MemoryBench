import { defineEvalGroup } from "niceeval";
import { changeFrequency, sandboxLayer, shell } from "niceeval/sandbox";
import { CARGO_HOME, RUSTUP_HOME, rustToolchainSetup } from "../../plugins/rust-toolchain.ts";
import entryStats from "./01-entry-stats/eval.ts";
import entryBill from "./02-entry-bill/eval.ts";
import entryBillWeekly from "./03-entry-bill-weekly/eval.ts";
import billingDoc from "./04-billing-doc/eval.ts";
import entryInvoice from "./05-entry-invoice/eval.ts";
import entryInvoiceMonthly from "./06-entry-invoice-monthly/eval.ts";

const installSystemDeps = shell({
  id: "toggl-cli.install-system-deps",
  command: [
    "set -eu",
    "export DEBIAN_FRONTEND=noninteractive",
    "if command -v apt-get >/dev/null 2>&1; then",
    "  APT_WAIT='-o DPkg::Lock::Timeout=300'",
    "  apt-get $APT_WAIT update -qq",
    "  apt-get $APT_WAIT install -y -qq --no-install-recommends pkg-config libssl-dev libdbus-1-dev build-essential curl ca-certificates >/dev/null",
    "  apt-get clean && rm -rf /var/lib/apt/lists/*",
    "fi",
    "python3 --version",
  ].join("\n"),
  user: "root",
  changeFrequency: changeFrequency.rare,
  cache: { fingerprint: "toggl-system-deps-r1" },
});

const configureCargoEnv = shell({
  id: "toggl-cli.configure-cargo-env",
  command: [
    "set -eu",
    `export RUSTUP_HOME=${RUSTUP_HOME} CARGO_HOME=${CARGO_HOME}`,
    'RUSTUP_BIN="$(command -v rustup || echo "$CARGO_HOME/bin/rustup")"',
    '"$RUSTUP_BIN" component add rustfmt clippy >/dev/null 2>&1 || true',
    'CARGO_BIN_DIR="$(dirname "$RUSTUP_BIN")"',
    "for tool in rustfmt cargo-fmt cargo-clippy clippy-driver; do",
    '  [ -x "$CARGO_BIN_DIR/$tool" ] && ln -sf "$CARGO_BIN_DIR/$tool" "/usr/local/bin/$tool"',
    "done",
    "mkdir -p /opt/cargo-target && chmod 1777 /opt/cargo-target",
    "for home in /root /home/*; do",
    '  [ -d "$home" ] || continue',
    '  mkdir -p "$home/.cargo"',
    "  printf '[build]\\ntarget-dir = \"/opt/cargo-target\"\\n\\n[profile.dev]\\ndebug = false\\n' > \"$home/.cargo/config.toml\"",
    '  chmod -R a+rwX "$home/.cargo" 2>/dev/null || true',
    "done",
    'if [ -n "${CARGO_HOME:-}" ] || [ -d /usr/local/cargo ]; then',
    "  printf '[build]\\ntarget-dir = \"/opt/cargo-target\"\\n\\n[profile.dev]\\ndebug = false\\n' > \"${CARGO_HOME:-/usr/local/cargo}/config.toml\"",
    "fi",
    "cargo --version",
  ].join("\n"),
  user: "root",
  changeFrequency: changeFrequency.rare,
  cache: { fingerprint: "toggl-cargo-env-r1" },
});

export default defineEvalGroup({
  onUnavailable: "stop-group",
  sandbox: sandboxLayer()
    .before(installSystemDeps)
    .before(rustToolchainSetup({ id: "toggl-cli.rust-toolchain" }))
    .before(configureCargoEnv),
  evals: [entryStats, entryBill, entryBillWeekly, billingDoc, entryInvoice, entryInvoiceMonthly],
});
