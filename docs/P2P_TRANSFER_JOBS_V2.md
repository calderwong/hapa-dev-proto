# P2P v2 Transfer Jobs

P2P v2 replaces manual transfer JSON as the primary workflow with signed, destination-addressed jobs. The legacy export/import payload remains available for diagnostics and is adapted into the same v2 manifest policy before network send.

## Lifecycle

1. Resolve the selected cards, sets, nested set members, or library through `exportP2PSelection`.
2. Select a connected, trusted, compatible node ID.
3. Create and persist a signed `hapa.p2p.transfer.v2` outbound manifest.
4. Send it over the encrypted Protomux transfer channel already attached to the Hyperswarm peer stream.
5. Receiver validates recipient, lifetime, limits, digest, sender trust/capabilities, and signature before storage mutation.
6. Receiver persists the inbound job as `staged`, then processes each item.
7. Core sync must reach the advertised contiguous length before an accepted receipt is written. Name/key collisions sync under a deterministic quarantine name and do not alter Card Library/set indexes.
8. Accepted Card Library and set records carry a `p2pV2` marker containing manifest digest and item ID. Restart reconciliation checks those durable markers before append, closing the crash window between append and receipt persistence.
9. Receiver signs item receipts and a terminal acknowledgement whose receipt digest and counts reconcile.
10. Sender verifies the receiver identity, every receipt signature/binding, receipt digest, counts, and acknowledgement signature before marking the outbound job complete.

## Durable state

Runtime jobs live under Electron storage `.p2p-v2/transfers/{outbound,inbound}/<manifestId>.json` with owner-only permissions where supported. They are runtime data and must not be committed.

Statuses:

- `created`: outbound manifest persisted but no receiver evidence yet
- `staged`: receiver validated and persisted the manifest
- `transferring`: receiver is opening/syncing items
- `acknowledged`: receiver accepted the job but it is not terminal
- `partial`: at least one item succeeded and at least one was quarantined/rejected
- `complete`: all requested items have accepted or duplicate receipts
- `cancelled`: receiver stopped active job core downloads and returned signed cancellation evidence
- `failed`: no item could be accepted

## Idempotency and conflicts

- Job retry and app restart reuse the manifest ID/digest and terminal receipts.
- Before any append, the receiver scans for the `(manifestDigest, itemId)` marker.
- Sets require both Card Library and `card-sets` evidence; a partially appended set resumes only the missing record.
- A matching core name/key resumes. A different key uses `<item>-remote-<key-prefix>` and returns `quarantined`; it never overwrites local authority.
- Duplicate acknowledgement or receipt evidence is safe to verify repeatedly.

## IPC

- `p2p-send-selection-to-node`
- `p2p-list-transfer-jobs`
- `p2p-get-transfer-job`
- `p2p-cancel-transfer-job`

The send operation accepts typed selection IDs and a destination node ID. It does not accept arbitrary filesystem paths, private keys, or raw local credentials.

## Metadata boundary

Transfer metadata is depth/length bounded and strips secret/password/token/private-key/credential/storage-directory/absolute-path/local-path fields. Raw media bytes move only through their referenced Hypercores; they are not embedded in the control manifest.
