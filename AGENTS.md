# SolidTipid project rules

## Version control (strict)

- `package.json` is the single source of truth for the app version shown in Settings.
- Every change must be committed and pushed to `origin/master` before the task ends. Never leave uncommitted work.
- Commit messages are short, imperative, Conventional Commit style (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- Bump `package.json` version in the same commit for any user-visible release. Internal cleanups keep the current version.
- Never force-push or reset shared history.
