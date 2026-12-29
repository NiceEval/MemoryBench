import { changeFrequency, shell, type SandboxAction } from "niceeval/sandbox";

export const RUSTUP_HOME = "/usr/local/rustup";
export const CARGO_HOME = "/usr/local/cargo";

export interface RustToolchainSetupOptions {
  /**
   * 显式区分不同 owner（如 Experiment 与 Eval Group）时的步骤 ID；
   * 相同 owner 间复用默认 ID 即可共享 Docker Before Cache 层。
   */
  readonly id?: string;
}

/**
 * 公共 Rustup / Rust stable 工具链声明式准备层。
 * 统一供 mempal、remem 与 toggl-cli 复用，避免多处重复硬编码 rustup 安装脚本。
 */
export function rustToolchainSetup(options: RustToolchainSetupOptions = {}): SandboxAction {
  const id = options.id?.trim() || "memorybench.rust-toolchain";
  if (!/^[a-zA-Z0-9._-]+$/.test(id)) {
    throw new TypeError("rustToolchainSetup id must be a stable identifier");
  }
  return shell({
    id,
    command: [
      "set -eu",
      `export RUSTUP_HOME=${RUSTUP_HOME} CARGO_HOME=${CARGO_HOME}`,
      'if [ ! -x "$CARGO_HOME/bin/rustup" ] && ! command -v rustup >/dev/null 2>&1; then',
      "  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --no-modify-path",
      "fi",
      'RUSTUP_BIN="$(command -v rustup || echo "$CARGO_HOME/bin/rustup")"',
      '"$RUSTUP_BIN" default stable',
      'CARGO_BIN_DIR="$(dirname "$RUSTUP_BIN")"',
      "for tool in cargo rustc rustup; do",
      '  [ -x "$CARGO_BIN_DIR/$tool" ] && ln -sf "$CARGO_BIN_DIR/$tool" "/usr/local/bin/$tool"',
      "done",
      'if [ -d "$RUSTUP_HOME" ]; then chmod -R a+rwX "$RUSTUP_HOME"; fi',
      'if [ -d "$CARGO_HOME" ]; then chmod -R a+rwX "$CARGO_HOME"; fi',
      `printf 'export RUSTUP_HOME=%s\\nexport CARGO_HOME=%s\\nexport PATH="%s:$PATH"\\n' "$RUSTUP_HOME" "$CARGO_HOME" "$CARGO_BIN_DIR" > /etc/profile.d/rust.sh`,
      "chmod +x /etc/profile.d/rust.sh",
      "/usr/local/bin/cargo --version",
    ].join("\n"),
    user: "root",
    changeFrequency: changeFrequency.rare,
    cache: { fingerprint: "rustup-stable-minimal-r1" },
  });
}
