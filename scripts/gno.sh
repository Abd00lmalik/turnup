#!/usr/bin/env bash
# Toolchain wrapper for the TurnUp Gno workspace.
#
# gno v1.8.1 expects its standard libraries under GNOROOT. Point GNOROOT_SRC
# at a checkout of gnolang/gno at the same version and use this wrapper:
#
#   scripts/gno.sh test ./r/...
#
set -eu

if [ -z "${GNOROOT:-}" ]; then
    GNOROOT_SRC="${GNOROOT_SRC:-/home/z/my-project/gno-src}"
    if [ -d "$GNOROOT_SRC/gnovm/stdlibs" ]; then
        export GNOROOT="$GNOROOT_SRC"
    fi
fi
export PATH="$HOME/.gno/bin:/usr/local/bin:$PATH"

if ! command -v gno >/dev/null 2>&1; then
    echo "gno not found. Install the toolchain (v1.8.1+):" >&2
    echo "  curl -fsSL https://raw.githubusercontent.com/gnolang/gno/master/misc/install.sh | sh" >&2
    exit 1
fi

exec gno "$@"
