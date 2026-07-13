# Security and secret handling

<!-- HAPA_GITHUB_SECRET_SAFETY -->

This repository should be pushed to GitHub only after local secret checks pass. Do not commit real `.env` files, private keys, access tokens, API keys, local runtime tokens, database sidecars, or credential JSON.

Allowed examples: `.env.example`, `.env.sample`, `.env.template`, and documentation containing placeholder values only. Store live values in local untracked files or GitHub Actions secrets.

Before publishing, run:

```bash
git status --short
git ls-files | grep -Ei '(^|/)(\.env($|\.)|\.node_token$|.*\.pem$|.*\.key$|id_rsa|id_ed25519|.*credentials\.(json|yaml|yml|toml|ini)|.*secrets\.(json|yaml|yml|toml|ini))'
```

If a real credential was ever committed, rotate the credential and rewrite history before making the repository public.

## P2P v2 boundaries

P2P transport connectivity is not authorization. Only explicitly trusted, protocol-compatible node identities may exchange addressed transfer jobs. Every manifest, item receipt, and terminal acknowledgement is signed and bound to sender, receiver, digest, lifetime, schema, and bounded item/key metadata before projection mutation.

The local Ed25519 private key, trust directory, transfer ledgers, and observability history live under the effective runtime storage directory's `.p2p-v2/` folder. Never commit, publish, upload, or copy `identity.json`, raw runtime stores, provider settings, database sidecars, or transfer job files. The test-only identities in `tests/fixtures/p2pTwoNodeProcess.cjs` are public deterministic fixtures and must never be enrolled in a production trust directory.

Observability persistence strips secret-like fields, private keys, credentials, raw content/data, storage paths, and absolute local paths. Renderer send operations accept explicit IDs and destination/options only; they do not expose arbitrary file reads or signing keys. See `docs/P2P_V2_OPERATOR_RUNBOOK.md` and `docs/P2P_V2_PROTOCOL_AND_THREAT_MODEL.md`.
