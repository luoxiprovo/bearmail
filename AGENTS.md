# Working on BearMail

BearMail is a self-hosted mail and calendar stack. The published installer targets
Linux x86-64 with systemd. The portal and MCP sidecar use JMAP to reach the same
Stalwart mail engine. See [README.md](README.md) and [docs/INSTALL.md](docs/INSTALL.md).

## Source and shipped artifacts

| Component | Where to work | What installers use |
| --- | --- | --- |
| Stalwart mail engine | `crates/main/` contains the server entry point and `--setup` wizard. Other `crates/` workspace members implement protocols, storage, directory, and background services. | Root `stalwart` executable built from `target/release/stalwart`. |
| BearMail user portal | `webui/` contains the React/Vite mail and calendar client, Node server, install script, and systemd unit. | Root `bearmail-webui.tar.gz`. |
| BearOS admin UI | `bearos-webui/` contains the React/Vite admin and account UI. Schema-driven forms live in `bearos-webui/src/components/forms/`. | `bearos-webui/webui.zip`, which Stalwart downloads, caches, and serves at `/admin` and `/account`. |
| MCP sidecar | `mcp/` contains the TypeScript sidecar and tests. The installed stdio entry point is `/opt/bearmail-mcp/dist/stdio.js`. | `mcp_install.sh` builds from a local `mcp/` tree or downloads source and builds it on the host. A local tree with `dist/http.js` and `node_modules` takes the prebuilt path. |
| Linux deployment | Root shell scripts handle setup, upgrades, Caddy, DNS, and SMTP relays. `bearmail-install` is the Python entry point for BearPortal. | The scripts run directly. `webui/install.sh` is distributed inside the portal archive. |
| Edge tunnel | `edge/` is a separate Rust workspace for the edge tunnel. | Built and tested separately from the standard Linux mail stack. |

The documented one-line commands default to files on GitHub `main`. CI does not
regenerate the three tracked Linux artifacts. When a change needs to reach those
install paths, rebuild and include the affected artifact with the source change.

## Build and package

**Stalwart.** Build on Linux x86-64 with the community features used by the installer.

```sh
(
  set -e
  cargo build --release -p stalwart --locked --no-default-features \
    --features 'sqlite postgres mysql rocks s3 redis azure nats'
  cp target/release/stalwart ./stalwart
  chmod +x ./stalwart
  ./stalwart --setup --help
)
```

The setup help should mention `STALWART_SETUP_RESULT_PATH` and
`STALWART_SETUP_APPLY`. Keep the binary and root `install.sh` compatible when
changing that setup contract. `test_install.sh` can reuse an existing Cargo
binary. Pass `--rebuild` when testing engine changes through that script.

BearOS loads its form schema from Stalwart’s `/api/schema`. Schema changes go into
`resources/schema/schema.json.gz` and its matching `schema.json.sha256`, then
into the engine binary. The checksum is the unpadded URL-safe base64 SHA-256 of
the compressed file. Login and calendar mail templates are also embedded in the
engine. After editing a source HTML template, regenerate its `.html.min` with
`resources/scripts/minify_html.sh` before rebuilding. Engine locale YAML in
`resources/locales/i18n.yml` is processed by `crates/common/build.rs`.

**BearMail portal.** Use Node.js 22.12 or newer. Run from the repo root.

```sh
(
  set -e
  cd webui
  npm ci
  npm test
  npm run build
  tar -czf ../bearmail-webui.tar.gz install.sh server.mjs bearmail-webui.service dist
)
tar -tzf bearmail-webui.tar.gz
```

For changes limited to the portal server, service unit, or its install script,
repack using the matching `dist/` build. The archive has `dist/index.html` and
`dist/config.json` under its root.

**BearOS admin UI.** Run from the repo root with Node.js 22.12 or newer and `zip`.

```sh
(
  set -e
  cd bearos-webui
  bash build.sh
  cp .ignore/webui.zip webui.zip
)
```

The shipped ZIP needs `index.html` and `assets/` at its root. `build.sh` writes
to `.ignore/webui.zip`, so the copy to the tracked path is part of packaging.

**MCP.** Use Node.js 22.12 or newer. Run `npm ci`, `npm test`, and
`npm run build` in `mcp/`. Publish source and lockfile changes. When reinstalling
from a checkout with a prebuilt `dist/`, rebuild it first. Active MCP processes
load the new code on restart.

## Install and upgrade entry points

- `easy_install.sh` and `release_install.sh` fetch `install.sh`, `stalwart`,
  `bearmail-webui.tar.gz`, and `mcp_install.sh`. They run setup, then install MCP.
  For a local fresh install, stage the root installer beside the engine and
  portal archive. Stalwart obtains BearOS from the configured application URL.
- `upgrade.sh` replaces the live engine binary, asks Stalwart to refetch its
  cached BearOS bundle, invokes `update.sh` for the portal, and reinstalls MCP.
  Changes to fresh setup in `install.sh` need their own upgrade handling if they
  also apply to existing hosts. `upgrade.sh --local` takes the engine and portal
  archive from disk and still fetches BearOS from the URL embedded in the engine.
- `update.sh --archive PATH` updates the portal by itself. It preserves selected
  live settings from `dist/config.json`, including the mail-server URL, auth
  options, and polling interval. A packaged default can behave differently on a
  fresh install and on an upgrade.
- BearPortal’s `bearmail-install` verifies its staged `install.sh`, `stalwart`,
  `bearmail-webui.tar.gz`, and `mcp_install.sh` against `SHA256SUMS`. Regenerate
  the manifest if any staged file changes. See [docs/BEARPORTAL_INSTALL.md](docs/BEARPORTAL_INSTALL.md).

## Checks by area

- **Rust.** Run `cargo fmt --all --check` and the relevant crate or integration
  tests. The command list is in [.github/workflows/test.yml](.github/workflows/test.yml).
  Some integration tests start services via Docker. For edge changes use
  `cargo test --manifest-path edge/Cargo.toml`.
- **Node.** Use `npm test` and `npm run build` in `webui/` or `mcp/`. In
  `bearos-webui/`, use `npm run typecheck`, `npm run lint`, and `npm run build`.
- **Installers.** `tests/resources/scripts/` contains the shell fixture tests
  and `bearmail_install_test.py`. Use `sh -n` on changed POSIX scripts. Use
  `sh ./easy_install.sh --dry-run` or `sh ./upgrade.sh --local --dry-run` to
  inspect the plan. Use a test host for live setup or upgrade, which can restart
  services or change host and DNS configuration.
