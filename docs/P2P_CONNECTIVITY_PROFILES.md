# P2P Connectivity Profiles

P2P v2 names the active network path and reports whether it is actually usable. Configuration comes from `storage/p2p-config.json` or the matching `HAPA_P2P_*` environment variables.

## Profiles

| Profile | Use | Requirement |
| --- | --- | --- |
| `dht` | Normal Internet/NAT traversal through the default HyperDHT bootstrap network. | Network access to the DHT. |
| `lan-only` | Keep discovery on an operator-controlled local route. | At least one LAN bootstrap endpoint or explicit peer Noise public key. Empty bootstrap alone is **misconfigured**, not LAN discovery. |
| `custom-bootstrap` | Use operator-provided DHT bootstrap endpoints, including a LAN/VPN bootstrap. | Non-empty bootstrap list. |
| `explicit-peer` | Continuously connect to known Hyperswarm Noise public keys through `joinPeer`, commonly over a VPN/custom DHT route. | At least one 64-character peer key. |

## Configuration

```json
{
  "profile": "custom-bootstrap",
  "bootstrap": ["192.168.1.20:49737"],
  "explicitPeers": [],
  "peerAllowlist": [],
  "maxPeers": 64,
  "reconnect": {
    "baseDelayMs": 1000,
    "maxDelayMs": 30000,
    "maxAttempts": 12,
    "jitterRatio": 0.2
  }
}
```

Environment overrides:

- `HAPA_P2P_PROFILE`
- `HAPA_P2P_LAN_ONLY` (legacy alias for `lan-only`)
- `HAPA_P2P_BOOTSTRAP`
- `HAPA_P2P_EXPLICIT_PEERS`
- `HAPA_P2P_PEER_ALLOWLIST`
- `HAPA_P2P_MAX_PEERS`

## State model

`starting → discovering → online` is healthy. With zero connections, the supervisor reports `degraded`, retries with bounded exponential backoff and jitter, then reports `offline` after the configured attempts. Invalid profile requirements report `misconfigured` immediately. `stopping → stopped` cancels retry timers and is followed by deterministic cleanup of presence channels, downloads, cores, connections, discovery, and the swarm.

Hyperswarm already maintains topic and explicit-peer reconnection. The supervisor makes that lifecycle inspectable, triggers bounded resume/flush attempts, and guarantees there is only one app-owned retry timer.
