# P2P v2 Protocol and Threat Model

Status: implementation contract  
Protocol: `hapa.p2p.v2`  
Executable schemas and validators: `electron/p2p-v2-protocol.ts`

## Objective

P2P v2 lets a human or local agent select cards, sets, or a library, choose a known node, and receive an acknowledged, resumable, idempotent result. Raw Hypercore keys and transfer JSON remain diagnostic tools, not the normal workflow.

## Truth and recovery boundaries

1. Hypercore blocks and signed P2P control events are network truth.
2. Durable transfer receipts are recovery truth for whether a receiver staged, accepted, duplicated, quarantined, or rejected an item.
3. SQLite is a rebuildable local projection. No successful transfer may exist only in SQLite.
4. UI state is a labeled projection of snapshots plus sequenced events. Unknown remote length, progress, or acknowledgement must remain unknown rather than inferred.
5. A receiver validates the complete manifest before appending Card Library or set index entries. A crash may leave downloaded core blocks, but a receipt is emitted only after the corresponding durable transition.

## Identity and key ownership

- Hyperswarm transport keys identify a connection and are not treated as a durable human-facing node identity.
- Each node owns an Ed25519 application signing keypair. The private key is generated locally and stored under Electron `userData/p2p-v2/identity.json` with owner-only permissions where supported. It never enters Git, board events, diagnostics, manifests, or UI payloads.
- `nodeId` is derived from the SHA-256 digest of the public signing key. The public key, node ID, and display name may be shared.
- Presence, transfer manifests, receipts, and acknowledgements are signed over canonical JSON with the `signature` field removed. Transfer manifests also include a SHA-256 digest of their unsigned content.
- Trust is local operator state: `self`, `trusted`, `unknown`, or `blocked`. A peer cannot self-assert that it is trusted.

## Versioned envelopes

- `hapa.p2p.presence.v2`: node identity, public key, transport capabilities, canonical `hapa.overcard-capabilities.v1`, transfer schemas, advertised libraries, transport profiles, bounded lifetime, nonce, and signature.
- `hapa.p2p.transfer.v2`: sender/recipient IDs, bounded lifetime, card/set/library items, set records, import options, digest, and signature.
- `hapa.p2p.receipt.v2`: one sequenced receiver decision for one manifest item.
- `hapa.p2p.ack.v2`: receiver summary referencing the manifest and a digest of its receipts.
- `hapa.p2p.event.v2`: local sequenced observability event used to update UI and diagnostics.

Compatibility requires `hapa.p2p.v2` plus the capabilities `node-presence-v2`, `transfer-manifest-v2`, and `transfer-receipts-v2`. Resume and telemetry can be negotiated independently. An incompatible node may remain visible but cannot receive a v2 job.

The embedded `overcardCapabilities` value is the same envelope returned by Electron and HTTP. It is signature-covered, structurally validated by `@hapa/overcard/core`, and grants neither trust nor authorization.

## Limits and validation order

Defaults are executable in `DEFAULT_P2P_V2_LIMITS`:

- manifest: 2 MiB
- items: 10,000
- set records: 2,000
- per-item metadata: 128 KiB
- capabilities: 64
- advertised libraries: 128
- presence lifetime: 15 minutes
- manifest lifetime: 24 hours
- clock skew: 5 minutes

Receiver order:

1. Enforce transport allowlist/block state and byte limit.
2. Parse JSON and validate schema, protocol version, recipient, timestamps, counts, safe IDs/core names, keys, metadata, and duplicates.
3. Recompute manifest digest.
4. Resolve sender directory entry and verify the public-key-to-node-ID binding.
5. Verify the signature and capability/trust policy.
6. Stage the manifest and create or resume its durable receipt ledger.
7. Open/sync cores. Quarantine name/key collisions rather than overwriting an existing core.
8. Append accepted Card Library/set projections idempotently, then emit signed receipts and acknowledgements.

## Threats and mitigations

| Threat | Required mitigation |
| --- | --- |
| Malformed or oversized payload | Enforce byte/count/metadata limits before storage mutation. |
| Path traversal through core name | Accept only bounded alphanumeric `._-` core names and resolve beneath the P2P storage root. |
| Replay or duplicate retry | Manifest digest plus durable `(manifestDigest, itemId)` receipts makes replays idempotent. |
| Wrong destination | Manifest recipient must match the local stable node ID. |
| Sender spoofing | Derive node ID from the presented public key and verify Ed25519 signatures. |
| Unknown or blocked peer | Unknown nodes require explicit trust before transfer; blocked nodes are rejected before work starts. |
| Key/name collision | Never replace an existing differently keyed core; quarantine under a deterministic remote name and require policy resolution. |
| Index poisoning | Validate/sanitize metadata and stage all items before Card Library or set index append. |
| Capability downgrade | Record negotiated protocol/capabilities and reject missing required v2 capabilities. |
| Stale presence | Short-lived signed presence with nonce; directory labels stale/offline state explicitly. |
| Metadata leakage | Advertise only operator-approved library metadata; redact storage paths, private keys, raw records, provider credentials, and local usernames. |
| Resource exhaustion | Bound peers, open cores, active downloads, retries, history, payloads, and timers; deterministic cleanup on cancel, profile change, and shutdown. |
| False completion | Sender reaches complete only after a verified receiver acknowledgement whose receipt counts and digest reconcile. |

## Conflict and terminal-state policy

- Same manifest digest and accepted item: return `duplicate`; do not append again.
- Same core name and same key: resume or reuse.
- Same core name and different key: quarantine; never silently rename an authoritative local core.
- Rejected items name a stable reason code. Partial jobs remain retryable.
- Terminal states are `complete`, `cancelled`, or `failed`. Cancellation stops active downloads but retains durable receipts for already accepted items.

## Source and publication boundary

Protocol source, validators, fixtures, and redacted reports belong in Git. Signing private keys, node directories, transfer ledgers, Hypercore storage, downloaded content, local media, and raw telemetry sessions are runtime data under Electron `userData` or the artifact vault and must not be committed.
