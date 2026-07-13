# P2P v2 operator and agent runbook

## What is safe to trust

Every installation creates one local Ed25519 node identity in `<storage>/.p2p-v2/identity.json`. The private signing key is owner-only runtime data. UI, IPC, diagnostics, presence, manifests, receipts, events, and logs expose only the stable node ID and public signing key.

Connecting at the transport layer does not grant transfer permission. A remote presence must validate, negotiate the `hapa.p2p.v2` capabilities, and appear in the node directory. An operator must explicitly mark it **trusted** before sending or accepting items. Keep unexpected peers `unknown`; mark a known hostile or retired identity `blocked`. A signing-key change under an existing node ID is rejected rather than silently re-enrolled.

## Connectivity profiles

Configuration is read from `<storage>/p2p-config.json` with environment overrides:

- `dht`: default public Hyperswarm bootstrap/discovery for external connectivity.
- `lan-only`: no public DHT. It requires an explicit LAN bootstrap or peer route; otherwise diagnostics says `misconfigured` rather than pretending to be online.
- `custom-bootstrap`: uses the supplied bootstrap list.
- `explicit-peer`: joins known transport public keys directly.

Useful overrides include `HAPA_P2P_PROFILE`, `HAPA_P2P_LAN_ONLY`, `HAPA_P2P_BOOTSTRAP`, `HAPA_P2P_EXPLICIT_PEERS`, `HAPA_P2P_PEER_ALLOWLIST`, and `HAPA_P2P_MAX_PEERS`. See `docs/P2P_CONNECTIVITY_PROFILES.md` for examples and retry/shutdown behavior.

For LAN work, confirm the destination is shown online with the intended LAN/custom/explicit transport before sending. For external DHT, verify public bootstrap access and at least one identified peer. A joined discovery topic is not proof that a remote node or core is reachable.

## Send and receive

Normal operator entry points are:

- Card Library inspector → **Send to node**;
- focused Nexus card → **SEND**;
- P2P Manager IDs/set IDs/include-library → **Send to node**.

Choose a trusted, compatible, connected destination. Review item/core counts, nested-set inclusion, missing keys, advertised libraries, recent result, and receiver behavior. Missing core keys block the send. Confirm **Send and require acknowledgement**.

Local agents call the typed `p2p-send-selection-to-node` boundary with `recipientNodeId` and explicit card/set/library IDs. They do not pass paths, private keys, raw core data, or arbitrary IPC names.

The sender is complete only after it verifies the receiver's signed terminal acknowledgement, signed per-item receipts, manifest digest, receipt digest, node bindings, and reconciled counts. A connected peer, started download, or locally created job is not success.

## Progress, resume, cancel, and conflict recovery

The dialog follows pushed transfer events and shows receipt state plus observed block lengths, lag, and declared bytes. `?` means remote state has not been observed; it is never treated as zero.

- **Retry / resume** resends the same signed manifest ID. Durable job and import evidence makes receiver processing idempotent across disconnection or restart.
- **Safe cancel** sends a cancellation request and stops active receiver syncs associated with the job. Verify the signed cancelled acknowledgement when the peer is reachable.
- `duplicate` is successful idempotent evidence.
- `quarantined` means the requested core name already maps to another key or an item failed safely. The original mapping is untouched. Inspect the deterministic `*-remote-<key-prefix>` core, decide whether it is the intended item, then explicitly reconcile or discard it through normal app controls.
- `rejected` means validation/trust/policy failed before import. Fix the cause; do not weaken validation or copy raw storage directories.

## Diagnostics and truth

P2P Manager and the diagnostics snapshot report:

- local node identity, profile, supervisor state, connections, topics, open cores, active downloads, and resource counts;
- remote display identity, trust, compatibility, availability, transport identity, and advertised libraries;
- peer bytes and delta rates;
- per-core local length, observed remote length, lag, sync state, last progress, and bounded errors;
- sequenced bounded lifecycle/transfer history.

The renderer consumes `p2p:event` and recovers gaps through `p2p-get-observability({ sinceSequence })`. A 30-second snapshot is a fallback, not the normal update loop. Persistent observability history is capped at 256 events and redacts secrets, raw content, storage paths, and absolute local paths.

## Storage and custody boundaries

The effective Hypercore directory is the app's Electron `userData/storage` unless `HAPA_STORAGE_DIR` explicitly overrides it or legacy migration selection chooses an older store. P2P v2 identity, directory, transfer jobs, and observability live below `<storage>/.p2p-v2/` with owner-only files.

Never copy or publish `.p2p-v2/identity.json`, provider settings, raw runtime stores, SQLite sidecars, downloaded models, generated media, or transfer ledgers. Public keys, node IDs, core keys intended for sharing, sanitized manifests/receipts, and bounded acceptance evidence may be shared after review.

## Verification and incident checklist

1. Confirm profile state is not `misconfigured` and resource counts match intent.
2. Confirm the peer is identified, compatible, and explicitly trusted.
3. Run preflight and resolve every missing key.
4. Send and wait for terminal signed acknowledgement.
5. Compare receipt count/status with requested items; inspect any quarantine.
6. On interruption, reconnect and choose **Retry / resume**; verify import counts remain one.
7. On shutdown, verify zero swarms, connections, downloads, streams, and open cores.
8. If a credential/path/raw-content value appears in history, treat it as a security defect, remove the runtime artifact safely, and do not append it to the board.

Regression and acceptance commands:

```sh
node --test tests/p2p*.test.mjs
npx tsc -p electron/tsconfig.json --noEmit
npm run typecheck
npm test
```

Live topology, parity, chaos, two-host LAN, and external DHT evidence is recorded in `docs/P2P_V2_ACCEPTANCE_EVIDENCE.md`.
