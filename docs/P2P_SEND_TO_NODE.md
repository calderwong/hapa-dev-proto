# Send to node workflow

`Send to node` is the normal P2P v2 operator path. Raw core keys and JSON export/import remain recovery tools in P2P Manager, not the primary workflow.

## Entry points

- Card Library: select a card, open its inspector, and choose **Send to node**.
- Nexus: focus a card and choose **SEND** in the upper-right focus HUD.
- P2P Manager: enter card IDs, set IDs, and/or select **include library core**, then choose **Send to node**. Set members are included by default.
- Local agents use the same typed `p2p-send-selection-to-node` IPC boundary with explicit card/set/library IDs and a destination node ID. The operation does not accept file paths or provide access to node private keys.

## Destination and preflight

The picker lists known remote nodes with display name, trust, availability, protocol compatibility, current transport, advertised library count, and the most recent outbound result. A destination is selectable only while it is connected, trusted, and compatible.

Preflight resolves the selection through the existing export service and shows item/core counts, card/set/library breakdown, nested-member inclusion, and missing core keys. Missing keys block send. The receiver always revalidates the signed addressed manifest, stages items before projection mutation, and quarantines name/key conflicts.

## Progress and recovery

The dialog follows pushed `transfer.*` and `peer.*` events. It displays terminal acknowledgement counts and per-item receipt/sync state, observed local/remote block lengths, lag, and declared content bytes. `?` is intentional when the runtime has not observed a remote value.

**Safe cancel** sends a signed manifest cancellation request and stops receiver work represented by that job. **Retry / resume** resends the same signed manifest ID, so the receiver's durable manifest/item evidence makes the operation idempotent across transient disconnects and application restart. Name/key conflicts are never overwritten; the receipt reports `quarantined` and the destination uses the deterministic quarantine core name.

The primary success condition is a signed terminal acknowledgement whose receipt digest and counts reconcile with every requested item. A locally created job without that acknowledgement is not reported as complete.
