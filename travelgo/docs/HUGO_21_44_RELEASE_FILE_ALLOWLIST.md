# TASK21.44 — exact release delta allowlist

30/11/2026 ICT. This is a **future Git review allowlist**, not a staged index or permission to commit. Base commit `7312c5f376e30e59cb1dad8274606a3fb9edb39f`, tree `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`.

Canonical delta: **39 files**, SHA-256 of sorted `path SHA-256` lines (LF plus final LF): `4df25a21799dd979a393ea1e2d9063bfd5fa4d66fa9121c064940d6f4082782e`. Machine-readable path/hash evidence: [task2144-release-allowlist.json](evidence/task2144-release-allowlist.json).

## Allowed delta files

| Class | Exact path | SHA-256 |
| --- | --- | --- |
| safety | `.gitignore` | `8aa873f64687a565d3e19b868a45265584fc868f46d7f73d856437cb3eb1caf8` |
| backend | `travelgo/backend/src/agent/coreProvider.ts` | `0c54668d250b63fdedd4ce7dd6bedec1fa87c1f872318dfc027e91ae246f7c0a` |
| backend | `travelgo/backend/src/agent/geographicEvidence.ts` | `03e5e6dca5c7bf8634fc3dc5ce132366607d16a6b2ddd0de1a422e556fe65f46` |
| backend | `travelgo/backend/src/agent/naturalIntent.ts` | `775afcb8b3677281811e04b940137ed9a87df4266c96d048b1df6fbea174565c` |
| backend | `travelgo/backend/src/agent/ollamaReadiness.ts` | `7e1b8f6977c4e6d04fdc51791d06b25e96930d37159bc3a338631157fe59c032` |
| backend | `travelgo/backend/src/agent/postgresAgentLimits.ts` | `6504310c43ca8c8b726c8f4e1eda445dbcca846721a4daa1d95eaae485b90228` |
| backend | `travelgo/backend/src/agent/travelConsultant.ts` | `bbf73a950d81faa6602be7c519703b4a4b2239586a1602c7f80da426a16cd8c1` |
| backend | `travelgo/backend/src/agent/verifiedHistory.ts` | `8be532f0b1f2031e6d1569da56c40d95f0f3d74dbf28d5436d3523e8d32d21b9` |
| backend | `travelgo/backend/src/agent/vietnameseConversation.ts` | `2504ba66b64a93b7d6ba0ef4c9d489d8835128778a79a4b8c0eb7267c5a6228f` |
| backend | `travelgo/backend/src/agent/vietnameseNormalizer.ts` | `c6abdcfa6de12de5b23d7426a1bafb93467d1f1bf5404e2f26ff4294c9ad1a3d` |
| backend | `travelgo/backend/src/config/deploymentIdentity.ts` | `166e393f6a6710f1884901d12a8365e13b62c7c68b3dc463c7dabc1b379dfc88` |
| backend | `travelgo/backend/src/config/localDemoIdentity.ts` | `67ddb2e960ecaaf5344148e212737269601d59dff8b5a82f71f2e1e7a7069d94` |
| backend | `travelgo/backend/src/config/localDemoModelActivation.ts` | `c224df9f59c54e188bcd200b5d1299d0344676f9c04cdc6de1c3d4b179b08a88` |
| backend | `travelgo/backend/src/config/localDemoWorkerActivation.ts` | `98e0d30a09bfb5647a6a735c70ad87d0ee3f7f96fe54c50692fec6d819b59c73` |
| evaluation | `travelgo/backend/src/evaluation/localAiCapabilityHoldout.ts` | `078f41afa8be85bb0c3f529298bef77092293e7f7ad7065d020aca6273122721` |
| evaluation | `travelgo/backend/src/evaluation/localAiIntegrationHoldout.ts` | `fbfa8d3fb1fd6008f811ff7a77afb416100da98062658398fbf050e82be2d0e8` |
| evaluation | `travelgo/backend/src/evaluation/localAiIntelligenceBenchmark.ts` | `9d278c9a00eafcef6ac42d9800ea390e979309333cac3e955d216475e22e2d4e` |
| backend | `travelgo/backend/src/hotels/postgresStore.ts` | `e71e6f542a8f95be9b547b8a76745e29d3750d28949048d93a045e3167bd7a28` |
| backend | `travelgo/backend/src/hotels/stayConfirmation.ts` | `083b1df036ce48122c3b67f1e17591272c55b574afd6d09005adb816ca8e7b4c` |
| backend | `travelgo/backend/src/scripts/migrate.ts` | `d28b6df2804817196e61db96fb887b8bc538c73d4aa362460c1725d0126b15f9` |
| backend | `travelgo/backend/src/scripts/smokeHotelLockMigration.ts` | `7b15f9a6c48012af2c8870cfa13d7ff98bed6ff16c82c787ef5d78b1e86cf445` |
| backend | `travelgo/backend/src/server.ts` | `d8be152d0dac05b4a76d4e768f4e93f37f49ea16d36d4dc8c931446ecd04e9b7` |
| backend | `travelgo/backend/src/services/agentCoreService.ts` | `3df8217bae5598c6f951164654a8516267b55a89d0f7f1dfe86d0f0b34860e96` |
| test | `travelgo/backend/src/tests/agentCoreIntentV2.test.ts` | `b9fd3f25b62b9c60492f105d6a51c8345f4e7c1af5bbc4cc7d7ef870a7f8a105` |
| test | `travelgo/backend/src/tests/agentInactivityUx.test.ts` | `7d131094095f8a32e088bed64cfb1c097dc645bca9fe3f0c9d412b06b156a71d` |
| test | `travelgo/backend/src/tests/localAiCapability.test.ts` | `160a03a3f1e8648041e889c8113a836e71de7ebf0cccbf45822816fe116aaffd` |
| test | `travelgo/backend/src/tests/localAiIntelligence.test.ts` | `abe4feb3efd537bb039395f16b6eb2c671242e4e499ca6c45a3e11a2543f1760` |
| test | `travelgo/backend/src/tests/localDemoActivation.test.ts` | `b04aa1406e2e5b689b076f359d2f1de944ecd93b90c845bd3bb86e0de7866b90` |
| test | `travelgo/backend/src/tests/planningV56.test.ts` | `9ddf6ee74baf0f39a2afb162f7c237395e30992e5150c3eef58edca37a9eec89` |
| test | `travelgo/backend/src/tests/tripBusinessV61B.test.ts` | `f763a36f113fa26d1a7b6feaea9f680267fd9006af1dbb8d306c4e384fce6269` |
| test | `travelgo/backend/src/tests/vietnameseDatesUx.test.ts` | `89893717d9df00f7f883e09625d59b1ad81e8bcc436ab368145929988c240d79` |
| backend | `travelgo/backend/src/utils/testDatabaseGuard.ts` | `37de7bb5ef2946f41faecd6e2d96792d43962eedd5c9b1ee1dedc010d7e9c6eb` |
| backend | `travelgo/backend/src/workers/reviewWorker.ts` | `c360e59351877d5c5d68cf4014f4c41ffef067fb0b948d65e8e0d0258bba410b` |
| deployment | `travelgo/deploy/compose.gpu-staging.candidate.yml` | `0acd33c69443032a1ee5815a006c373bfa414d7e380e269813852ab2fa3dc5ff` |
| deployment | `travelgo/deploy/Dockerfile` | `5c7b439259e08e8c6ba5c8db1f29811340e6e0349c010f1374113a13ceb7706d` |
| frontend | `travelgo/frontend/src/components/agent/AgentCorePanel.tsx` | `c48b3e2c0c4131b10fee59212a4f0f723fce1b6fa3a80523f97c1f0953b62b7a` |
| frontend | `travelgo/frontend/src/components/common/TelemetryConsent.tsx` | `aef2b78e500da1116c100227bea1a44818b01a88787a0f8a2c9c5a0aaa996e13` |
| frontend | `travelgo/frontend/src/context/TelemetryContext.tsx` | `1663348decbfbeb9c0ff1ebca5130d4c9f6112fa574c7da3f1f8c546f52a8fc0` |
| frontend | `travelgo/frontend/src/services/agentCoreClient.ts` | `e98fc754d82508b8e40c5a87da20795800a3c06e444f176e8b9b6a859988cba3` |

## Excluded from this source delta

- All four Git-ignored `_task2142*` workspaces, including local demo private accounts, TLS material, build/source tarballs, duplicated evidence and backups. Keep them on disk.
- Root START/STOP/STATUS launchers, local fixture scripts and private activation manifests: local-only until a separate portable packaging review.
- `travelgo/database/local_demo_extensions/20261129_23_model_trial_cap.sql` and `_24_review_worker_role.sql`: demo-only proposal; staging equivalent requires a new design and approval.
- Historical TASK21.42 reports/evidence and older draft/rehearsal configs: documentation/evidence review is separate and must not be staged wholesale.
- Any `.env`, credential, JWT, key, certificate private key, DB archive, binary/tarball or owner account guide.

The base commit already contains the complete application and migrations. This allowlist identifies only changes/new files to review against it. The Docker build context uses `travelgo/.dockerignore` and includes base application files plus this source delta; it is **not** the Git allowlist. No `git add` was run. Full approved secret scanning remains a gate before public Git integration.
