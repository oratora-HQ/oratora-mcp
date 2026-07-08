#!/usr/bin/env bash
#
# Release the Oratora MCP server + Claude plugin in lockstep.
#
# Run from inside the mcp/ repo. Bumps @oratora/mcp, syncs the plugin.json +
# marketplace.json versions in the SIBLING claude-plugin/ repo, builds, and
# publishes to npm -- so the three release artifacts never drift.
#
# Assumes Layout A: mcp/ and claude-plugin/ are siblings under the same
# oratora/ container folder.
#
# Usage:
#   ./release.sh            # patch bump (0.1.2 -> 0.1.3)
#   ./release.sh minor      # minor bump
#   ./release.sh major      # major bump
#   ./release.sh 1.2.3      # explicit version
#   ./release.sh none       # publish CURRENT version (no bump)
#
# Does NOT touch git (you handle commits/tags in BOTH repos) -- it only edits
# files + npm publish.
# WARNING: Deploy the web app FIRST. The stdio server calls the production
#          /api/v1, so a new tool will 404 until the matching endpoint is live.
set -euo pipefail

BUMP="${1:-patch}"
MCP="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"       # this repo (mcp/)
CONTAINER="$(cd "$MCP/.." && pwd)"                        # oratora/ container
PLUGIN_DIR="$CONTAINER/claude-plugin"
PLUGIN_JSON="$PLUGIN_DIR/plugins/oratora/.claude-plugin/plugin.json"
MARKET_JSON="$PLUGIN_DIR/.claude-plugin/marketplace.json"

if [ ! -f "$PLUGIN_JSON" ] || [ ! -f "$MARKET_JSON" ]; then
  echo "ERROR: sibling claude-plugin/ not found at $PLUGIN_DIR" >&2
  echo "       This script assumes mcp/ and claude-plugin/ are siblings." >&2
  exit 1
fi

read -r -p "Have you already deployed the web app with the new endpoints? [y/N] " ok
case "$ok" in [yY]*) ;; *) echo "Aborting -- deploy web first, then re-run."; exit 1 ;; esac

cd "$MCP"
if [ "$BUMP" = "none" ] || [ "$BUMP" = "current" ]; then
  VERSION="$(node -p "require('./package.json').version")"
  echo "> Keeping current version: $VERSION"
else
  echo "> Bumping @oratora/mcp ($BUMP)..."
  VERSION="$(npm version "$BUMP" --no-git-tag-version | tr -d 'v\n')"
  echo "  new version: $VERSION"
fi

echo "> Syncing plugin + marketplace versions to $VERSION ..."
node -e '
  const fs = require("fs");
  const v = process.argv[1];
  for (const f of process.argv.slice(2)) {
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    if ("version" in j) j.version = v;                                   // plugin.json
    if (j.metadata && "version" in j.metadata) j.metadata.version = v;   // marketplace metadata
    if (Array.isArray(j.plugins)) j.plugins.forEach((p) => { if ("version" in p) p.version = v; });
    fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
    console.log("  updated", f);
  }
' "$VERSION" "$PLUGIN_JSON" "$MARKET_JSON"

echo "> Building @oratora/mcp ..."
cd "$MCP"
pnpm build

echo "> Publishing @oratora/mcp@$VERSION ..."
npm publish

cat <<EOF

OK: Published @oratora/mcp@$VERSION and synced plugin/marketplace to $VERSION.

Now (git + GitHub are yours to run) -- TWO repos this time:
  1. In mcp/:           commit the version bump, push.
  2. In claude-plugin/: commit the synced plugin.json + marketplace.json, push
                        so /plugin update serves the new version.
  3. In Claude Code:    /plugin update oratora@oratora, then run whoami.
EOF
