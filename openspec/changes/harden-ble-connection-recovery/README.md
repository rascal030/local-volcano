# harden-ble-connection-recovery

Serialize GATT work, prevent late timed-out commands, and make iPhone connection loss and recovery state explicit.

**Status:** Implemented with automated regression and mocked recovery coverage. Physical iPhone/Bluefy acceptance remains outstanding and is not inferred from CI. Recommended before the fill visualization because progress UI depends on trustworthy state.

## Review order

1. [Proposal, evidence, and limits](proposal.md)
2. Delta specs: [BLE operation queue](specs/ble-operation-queue/spec.md), [connection-state recovery](specs/connection-state-recovery/spec.md), and [BLE diagnostics](specs/ble-diagnostics/spec.md)
3. [Technical design](design.md)
4. [Implementation tasks](tasks.md)
