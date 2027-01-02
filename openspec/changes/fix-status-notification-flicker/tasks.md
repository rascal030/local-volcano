# Tasks

## 1. Stable state and rendering

- [x] 1.1 Separate last-complete and notification status; verify the previously failing complete → notification → poll regression now keeps Manual controls enabled and labels the mixed source accurately.
- [x] 1.2 Use latest notification state for actuator/fault/service-mode Start exclusion, Stop/background safety, Manual fault checks, and displays; verify active notification blocks Starts, service mode blocks Start and Manual on, Manual off remains available, and complete off status restores Start with `node --test tests/app-recovery.test.mjs`.
- [x] 1.3 Avoid full-page renders for routine notifications while preserving raw Device values and actuator/fault/service-mode rendering; verify zero routine renders and no notification/poll actuator writes.

## 2. Release and acceptance

- [x] 2.1 Update README/OpenSpec and release `v0.2.2` with `npm version --no-git-tag-version patch` plus `npm run version:sync`; verify manifest/static URL consistency.
- [x] 2.2 Run `npm test`, `npm run check`, import resolution, idempotent sync, `git diff --check`, and strict OpenSpec validation; inspect the staged diff for private or unrelated changes.
- [ ] 2.3 On supervised Mac and iPhone/Bluefy, observe idle Manual/Run controls through repeated notifications and polls, verify no grey/clickable oscillation, test active-actuator Stop and real stale fallback, and physically verify actuators after testing; record the loaded `v0.2.2` tag locally without marking completion from mocks.
