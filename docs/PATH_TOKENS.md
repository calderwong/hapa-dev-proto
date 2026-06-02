# Hapa Dev Proto Path Tokens

Use these tokens in source docs and manifests instead of private absolute checkout paths.

| Token | Meaning |
| --- | --- |
| `$HAPA_DEV_PROTO_ROOT` | This Hapa Dev Proto / Hapa AG app checkout. |
| `$HAPA_FRONT_DOOR_ROOT` | Main `hapa` front-door repo. |
| `$HAPA_WIKI_ROOT` | Hapa Worldbuilding Wiki source package. |
| `$HAPA_VAULT_ROOT` | Private companion vault for generated media, app data, DBs, Hypercore snapshots, and heavy exports. |
| `$HAPA_OVERWATCH_ROOT` | `.Overwatch` operations knowledgebase. |
| `$HAPA_TELEMETRY_NODE_ROOT` | Hapa Telemetry Node checkout. |
| `$HAPA_KEYS_NODE_ROOT` | Hapa Keys Node checkout. |
| `$HAPA_LORE_NODE_ROOT` | Hapa Lore Node checkout. |
| `$HAPA_ANVIL_NODE_ROOT` | Hapa Anvil Node checkout. |
| `$HAPA_JANUS_WORLD_NODE_ROOT` | Hapa Janus World Node checkout. |
| `$HAPA_LANCE_NODE_ROOT` | Hapa Lance Node checkout. |
| `$HAPA_MLX_STATION_ROOT` | Apple Silicon media-generation station checkout. |
| `$HAPA_LLADA_NODE_ROOT` | Hapa LLaDA local inference node checkout. |
| `$HAPA_CONSUL_NODE_ROOT` | Consul Node Proto checkout. |
| `$HAPA_LUMINASTEM_STATION_ROOT` | Hapa LuminaStem Station checkout. |
| `$HAPA_CULTIVATION_SUITE_ROOT` | Hapa Cultivation Suite checkout. |
| `$HAPA_OPEN_TASKS_NODE_ROOT` | Hapa Open Tasks Node checkout. |
| `$HAPA_CRYPTO_NODE_ROOT` | Hapa Crypto Node checkout. |
| `$HAPA_AVATAR_DASHBOARD_ROOT` | Local avatar dashboard source/data root. |
| `$HAPA_AVATAR_ASSETS_ROOT` | Local avatar media/source assets root. |
| `$HAPA_TRELLIS_ROOT` | Local Trellis node/runtime root. |

Rules:

- Source docs should use tokens, not local home-directory paths.
- Runtime settings may resolve tokens through environment variables.
- Generated app data should move through `$HAPA_VAULT_ROOT`, not Git.
