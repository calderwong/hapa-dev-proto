# P2P v2 observability

The P2P runtime exposes two complementary truth surfaces:

- `p2p-get-stats` is the current snapshot. It reports local node/directory identity, transport profile and supervisor state, peer counters/rates, core local and observed remote lengths, lag, sync state, last progress, and bounded errors.
- `p2p:event` is a pushed, typed lifecycle stream. Every event has a monotonically increasing `sequence`. A renderer that detects a gap calls `p2p-get-observability({ sinceSequence })` and resumes from the returned `checkpoint`.

The renderer listens to pushed events and coalesces refreshes. A 30-second snapshot refresh is retained only as a safety fallback; normal operation does not poll aggressively.

## Truth semantics

`null` means unknown. It is not converted to zero. In particular, core lag is `null` until a remote length has actually been observed. `idle` means no download and no observed peer, while `unknown` means the available facts are insufficient. `synced` requires equal observed local/remote lengths and an attached peer.

Byte rates are deltas between monotonic samples. Negative deltas caused by disconnect/reconnect or stream-counter reset are clamped to zero. The peer lifecycle is still represented explicitly by `peer.disconnected` and the next `peer.connected` event.

## Durable boundary

Recent lifecycle and transfer events are stored in `.p2p-v2/observability.json` under the configured runtime storage directory. The file is owner-only, atomically replaced, and capped at 256 events. It is operational history, not an append-only source of application content.

Before persistence, nested payloads are bounded and fields matching credentials, secrets, private keys, seeds, tokens, raw data/content, or storage paths are replaced with `[redacted]`. Absolute paths embedded in messages are replaced with `<path>`. No card body, library data, transfer control message, signing secret, or private key belongs in this history.

## Event families

- Runtime: `runtime.started`, `runtime.stopped`, `runtime.error`
- Peer/presence: `peer.connected`, `peer.identified`, `peer.disconnected`, `peer.error`
- Cores: `core.opened`, `core.discovery_joined`, `core.sync_started`, `core.progress`, `core.sync_stopped`, `core.error`
- Transfers: `transfer.created`, `transfer.progress`, `transfer.cancelled`

Diagnostics embeds the same P2P snapshot, including its observability checkpoint and bounded recent events. Operators should compare the snapshot's observed fields with lifecycle history instead of inferring remote state from local intent.
