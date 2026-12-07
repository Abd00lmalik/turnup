# TurnUp - Git Automation and GitHub Synchronization

This repository must stay synchronized with
[github.com/Abd00lmalik/turnup](https://github.com/Abd00lmalik/turnup), and
every meaningful implementation change must be accompanied by a `handoff.md`
update so that any AI agent can pick up the work. The automation below is
committed to the repository and verified locally.

## Hooks

Hooks live in `.githooks/` (committed) and are activated with:

```sh
git config core.hooksPath .githooks
```

### pre-commit

Runs on every `git commit`:

1. **Handoff freshness.** If the staged changes touch anything other than
   `handoff.md`, the hooks themselves, or this document, then `handoff.md`
   must also be staged - otherwise the commit is rejected. This is the
   mechanical enforcement of "every committed implementation change has a
   corresponding handoff update".
2. **Secret scanning.** The staged diff is scanned for common credential
   patterns (private key blocks, GitHub tokens). A match rejects the commit.

### post-commit

Attempts `git push origin HEAD` immediately after a successful commit so
the remote stays synchronized.

**Limitation, stated explicitly (as required by the project rules): a
post-commit hook cannot prevent an unsuccessful push from leaving a local
commit behind.** The commit already exists when the hook runs. On failure the
hook:

- prints the push error,
- writes `.git/PUSH_FAILED` as a machine-checkable marker,
- exits non-zero so the operator sees the failure.

Recovering is then an explicit step: inspect `git status` /
`git log @{u}..` and re-push (or fetch and rebase if the remote moved).
`scripts/check-uncommitted.sh` reports the marker alongside uncommitted
drift.

Hooks never use force-push, never discard changes, and never overwrite
another agent's work: all pushes are plain `git push origin HEAD`.

## Working with changes that are not yet committed

Git hooks only run at commit time, not on every editor save. The reliable
workflow is:

- While iterating: save freely; nothing runs.
- Before committing: run `scripts/check-uncommitted.sh`. It reports:
  - modified/untracked files,
  - whether `handoff.md` is among them (the pre-commit will demand it),
  - the `.git/PUSH_FAILED` marker if a previous push failed,
  - the divergence between the local branch and the remote.
- Optionally run it in watch mode (`scripts/check-uncommitted.sh --watch`)
  to get a periodic reminder. The script only *reads* state and prints a
  report - it never edits files, so it cannot create update loops (the
  documented risk of a naive file watcher).

## Synchronization paths

1. **Developer / agent with git credentials** - the normal path: commit
   (hooks validate handoff + secrets), the post-commit hook pushes, failures
   are reported as above.
2. **Agent without local git credentials (e.g. operating through the GitHub
   API)** - the path used during Phase 3: the working tree here is the
   source of truth; changes are pushed as API commits with the same
   descriptive messages, and the commit hashes are recorded in
   `handoff.md`'s change log. The hooks still run for any local commit, and
   `check-uncommitted.sh` shows whether the local tree is ahead of the
   remote.

## Verified behaviour

The hooks were exercised locally during Phase 3:

- a commit touching only source files without a `handoff.md` change is
  rejected by pre-commit;
- the same change plus a `handoff.md` update commits successfully;
- a staged fake credential pattern is rejected by the secret scan;
- post-commit push failure leaves `.git/PUSH_FAILED` and a non-zero exit
  without discarding the commit.

## Commit message conventions

Descriptive, imperative, scoped:

```
feat(r/turnup): implement reservation transfers
test(r/turnup): cover no-show distribution rounding
docs: expand security model
chore: initialize repository structure
```
