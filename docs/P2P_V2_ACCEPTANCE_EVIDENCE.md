# P2P v2 acceptance evidence

Date: 2026-07-09 (America/Los_Angeles)

## Automated isolated-node proof

Command:

```sh
node --test tests/p2pTwoNodeE2E.test.mjs
```

Result: 1 pass, 0 fail. The test compiles the current Electron P2P modules, forks isolated sender and receiver processes, assigns deterministic test-only Ed25519 identities, and uses independent temporary storage trees. No operator Hypercore, node identity, trust directory, or transfer ledger is opened.

The sender creates four real Hypercores:

- a root card core with two revisions;
- a child card core linked to the root;
- a nested-set core whose membership names both cards;
- a 192-block library core with enough content to exercise partial download and continuation.

The receiver first downloads only a bounded prefix, closes the encrypted Noise SecretStream connection, reconnects, and resumes all ranges. Final sender/receiver core length, byte length, and SHA-256 block-stream digest maps are exactly equal. The receiver then validates the signed addressed manifest and produces signed receipts and a terminal acknowledgement with `requested=4`, `accepted=4`, and every other terminal count zero. The sender verifies signature, node binding, manifest digest, receipt digest, and counts before its durable outbound job becomes `complete`.

The same test proves:

- duplicate delivery and receiver-service reconstruction keep every import count at exactly one;
- a differently keyed/name-conflicting set is quarantined under a deterministic remote name and never overwrites the existing mapping;
- cancellation produces a signed cancelled acknowledgement and invokes item cleanup;
- unknown/untrusted and incompatible senders are rejected before import;
- an unsupported/tampered schema is rejected;
- direct loopback transfer and the Mac's non-loopback LAN interface both reach exact core parity;
- a third isolated receiver discovers the sender through default public Hyperswarm DHT bootstrap, establishes at least one connection, and reaches all requested contiguous lengths;
- sender, loopback receiver, LAN receiver, and DHT receiver all finish with zero open cores, sockets, Noise streams, servers, or swarms, after which temporary roots are removed.

Focused P2P result after this test: 33 pass, 0 fail. Full repository result: 166 total, 164 pass, 0 fail, 2 skipped for the known `better-sqlite3` Node ABI mismatch.

## Two-host LAN proof

The automated test's LAN-interface leg uses separate node processes but one physical Mac. A second acceptance run therefore used two independent Linux container hosts on an isolated Docker bridge:

- sender address: `172.18.0.2`;
- receiver address: `172.18.0.3`;
- transport: encrypted Hyperswarm Noise SecretStream over TCP;
- payload: 256 bounded card/set/library-index blocks;
- payload bytes: `541388`;
- sender digest: `eec0848e251175ff4a491c451a6d67bd632ee3242ca879e8f4e09d15857b0247`;
- receiver contiguous blocks: `256/256`;
- receiver digest: identical;
- parity: `true`;
- sender cleanup: zero open cores/connections and server not listening.

The Docker-host check isolates the network-host boundary and encrypted block transport. The automated fork test is the authoritative Hypercore and signed transfer-job proof. Together they cover the two-host LAN transport and the actual application protocol without copying operator data into containers.

Reproducible node entrypoint: `tests/fixtures/p2pDockerLanNode.cjs`. The acceptance run used `node:22-bookworm-slim` on a named Docker bridge with a read-only source mount and ephemeral dependency/proof volumes. All containers, bridge networks, and dependency volumes were removed after the proof, and Docker Desktop was returned to its prior stopped state.

## External route truth

The DHT leg is not a simulated policy test. Separate processes instantiate default `Hyperswarm` nodes, join a random 32-byte topic through public bootstrap/discovery, connect, attach the real sender/receiver Hypercores to the resulting encrypted connection, and wait for contiguous parity. The test fails on DHT timeout, zero connections, or incomplete lengths; it passed.

This establishes external DHT/bootstrap viability from the current machine and network. It does not claim a geographically remote third-party operator, fixed public IP, or permanent relay service. Custom bootstrap/VPN deployments should repeat the same fixture with their configured route before production rollout.

## Visual/operator proof

Playwright drove the built local UI at 1440×900. The shared portal dialog rendered without clipping in Nexus and P2P Manager. A trusted-node fixture completed the normal path:

1. focus the card and choose **SEND**;
2. choose `Studio Receiver`;
3. confirm **Send and require acknowledgement**.

The preflight displayed 1 item, 1 core, 0 missing keys, trusted/compatible/online status, `lan-only` transport, and one advertised library. The terminal panel displayed `COMPLETE`, `1/1 acknowledged`, an accepted per-card receipt, `4/4 blocks`, lag `0`, and `2048 bytes`. The exact typed renderer request contained only `recipientNodeId`, explicit card IDs, and `appendIndexEntries`; it carried no path, raw content, credential, or private key.
