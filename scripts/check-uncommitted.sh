#!/usr/bin/env bash
# Reports uncommitted drift, handoff freshness, push failures and local/remote
# divergence. Read-only: never modifies files, so it is safe to run in a
# watch loop.
#
# Usage:
#   scripts/check-uncommitted.sh          # one report
#   scripts/check-uncommitted.sh --watch  # report every 30s

set -u
cd "$(dirname "$0")/.."

report() {
    echo "=== TurnUp repository drift report ($(date -u +%Y-%m-%dT%H:%M:%SZ)) ==="

    if [ -f .git/PUSH_FAILED ]; then
        echo "!! PUSH FAILED marker present - a previous post-commit push failed;"
        echo "   re-push explicitly (docs/automation.md)."
    fi

    dirty=$(git status --porcelain)
    if [ -z "$dirty" ]; then
        echo "clean: no uncommitted changes."
    else
        echo "uncommitted changes:"
        echo "$dirty"
        if printf '%s\n' "$dirty" | grep -q 'handoff\.md'; then
            echo "note: handoff.md has uncommitted changes - stage them with the"
            echo "      implementation change (pre-commit requires it)."
        else
            impl=$(printf '%s\n' "$dirty" | grep -Ev '^(handoff\.md|\?\? handoff\.md)' || true)
            if [ -n "$impl" ]; then
                echo "reminder: any commit touching the files above must also"
                echo "         update handoff.md."
            fi
        fi
    fi

    if git rev-parse --abbrev-ref --symbolic-full-name @{u} >/dev/null 2>&1; then
        ahead=$(git rev-list --count @{u}..HEAD 2>/dev/null || echo '?')
        behind=$(git rev-list --count HEAD..@{u} 2>/dev/null || echo '?')
        echo "vs origin: ahead $ahead, behind $behind."
        if [ "$ahead" != "0" ]; then
            echo "local commits not on the remote:" >&2
            git log --oneline @{u}..HEAD 2>/dev/null || true
        fi
    else
        echo "no upstream configured yet."
    fi
    echo "=== end report ==="
}

if [ "${1:-}" = "--watch" ]; then
    while true; do
        clear 2>/dev/null || true
        report
        sleep 30
    done
else
    report
fi
