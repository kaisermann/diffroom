#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
revision=$(git rev-parse HEAD)
if ! git diff --quiet HEAD --; then
  echo "Commit the changes before installing so mex --version identifies the build." >&2
  exit 1
fi

root="${XDG_DATA_HOME:-$HOME/.local/share}/mex"
bin="${MEX_BIN_DIR:-$HOME/.local/bin}"
entry="$bin/mex"
destination="$root/current/dist/cli.js"
release="$root/releases/$revision"
if [[ -e "$entry" || -L "$entry" ]]; then
  if [[ ! -L "$entry" || "$(readlink "$entry")" != "$destination" ]]; then
    echo "Another executable is installed at $entry. Move it or set MEX_BIN_DIR." >&2
    exit 1
  fi
fi

mkdir -p "$bin" "$root/releases"
if [[ ! -d "$release" ]]; then
  pnpm_package=$(node -p 'require("./package.json").packageManager')
  npm exec --yes --package="$pnpm_package" -c 'pnpm install --frozen-lockfile && pnpm run build'
  staging=$(mktemp -d "$root/releases/.install.XXXXXX")
  mkdir -p "$staging/skills/mex" "$staging/opencode/skills"
  cp -R dist "$staging/dist"
  cp skills/mex/aspects*.md "$staging/skills/mex/"
  cp -R opencode/skills/martian-explainer "$staging/opencode/skills/"
  cp package.json LICENSE "$staging/"
  printf '%s\n' "$revision" > "$staging/REVISION"
  chmod +x "$staging/dist/cli.js"
  node -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$staging" "$release"
fi

# Publish the new bundle in one rename. A running server still uses its own release's assets.
node - "$root/current" "$release" <<'JS'
const fs = require("node:fs");
const [current, release] = process.argv.slice(2);
const next = `${current}.${process.pid}`;
fs.symlinkSync(release, next);
fs.renameSync(next, current);
JS
if [[ ! -L "$entry" ]]; then
  ln -s "$destination" "$entry"
fi
[[ "$("$entry" --version)" == "mex $revision" ]]
printf 'Installed mex %s at %s\n' "$revision" "$entry"

if [[ -f "$HOME/agentplan.jsonc" ]] && command -v agentplan >/dev/null; then
  agentplan skills generate --config "$HOME/agentplan.jsonc"
fi
