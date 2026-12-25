# SolidTipid project rules

## Version control (strict)

- `package.json` is the single source of truth for the app version shown in Settings.
- Every change must be committed and pushed to `origin/master` before the task ends. Never leave uncommitted work.
- Commit messages are short, imperative, Conventional Commit style (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- Bump `package.json` version in the same commit for any user-visible release. Internal cleanups keep the current version.
- Never force-push or reset shared history.

## UI design (mandatory, every session)

- Before any UI change, load and apply the `web-design-guidelines` and `anti-slop-ui` skills. No UI work ships until their checklists pass (hierarchy → layout → typography → interaction → motion → style; a11y, contrast, focus, touch targets, reduced motion, 360px check).
- Read `docs/design-system.md` and follow it for every screen, component, and detail. Update it whenever a pattern changes.
- All styling goes through design tokens in `src/styles/tokens.css` — no ad-hoc hex colors, radii, shadows, or spacing in components. Reuse shared primitives (`ui.tsx`, `ProductThumb`, `OrderRail`) instead of one-off styles.
