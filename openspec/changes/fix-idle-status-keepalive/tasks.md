# Tasks

## 1. Idle freshness

- [x] 1.1 Add the two-second generation-scoped idle status poll with overlap prevention and complete-status publication; verify with captured timers that successful reads prevent the former 10-second stale transition and stopped reads still become stale.
- [x] 1.2 Verify no idle poll or actuator write while hidden, during preset/calibration/manual activity, or after uncertainty; verify foreground return performs only a read and old-generation results are ignored with `node --test tests/app-recovery.test.mjs`.

## 2. Guidance and acceptance

- [x] 2.1 Make Calibrate guidance match disconnected, connected-but-stale, and ready states; update README/OpenSpec and verify with app smoke tests.
- [x] 2.2 Run `npm test`, `npm run check`, import/version checks, `git diff --check`, and strict OpenSpec validation; inspect the final diff for unrelated or private changes.
- [ ] 2.3 On supervised Mac and iPhone/Bluefy, leave the app idle beyond 10 seconds, verify controls remain available while status reads succeed, test background/foreground and a real stale/failure case, and physically verify actuators remain off; record app tag and device versions locally without marking completion from mocks.
