# TASK21.45 — exact final release allowlist

30/11/2026 ICT. Future Git review only; no file was staged or committed. Baseline commit `7312c5f376e30e59cb1dad8274606a3fb9edb39f`, tree `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`. The unchanged historical TASK21.44 manifest remains at 39 files with fingerprint `4df25a21799dd979a393ea1e2d9063bfd5fa4d66fa9121c064940d6f4082782e`; TASK21.45 intentionally changes some of those files and uses this new manifest.

- Source/staging preparation: **52 paths**, SHA-256 of ordinal-sorted `path SHA-256` lines (LF plus final LF): `26568cac965d187f254f067bc791c858300d830ebcef55ea505ca8008aaafeeb`.
- Selected sanitized documentation: **5 paths**, same fingerprint rule: `4e87680107ba006df3a026db0428dfa11365ed964be15305a43a90bb12a5c7a3`.
- Machine manifest: [task2145-release-manifest.json](evidence/task2145-release-manifest.json). This Markdown allowlist and the JSON manifest are excluded from their own hash lists to avoid self-reference.

## Exact proposed files

| Group | Class | Path | SHA-256 | Reason |
| --- | --- | --- | --- | --- |
| source_and_guards | safety | `.gitignore` | `8aa873f64687a565d3e19b868a45265584fc868f46d7f73d856437cb3eb1caf8` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | deployment_safety | `travelgo/.dockerignore` | `ec2eab73c67f1a802ed161409e7a453629d2dde3cc0a31371db6d1d29a8c82a9` | Exclude tests and offline evaluation from Docker context |
| source_and_guards | backend | `travelgo/backend/src/agent/coreProvider.ts` | `a249d61722062ffc1a21ec9872819e30e645d4db755e43fcf06e49b68083c52f` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/geographicEvidence.ts` | `03e5e6dca5c7bf8634fc3dc5ce132366607d16a6b2ddd0de1a422e556fe65f46` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/naturalIntent.ts` | `775afcb8b3677281811e04b940137ed9a87df4266c96d048b1df6fbea174565c` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/ollamaReadiness.ts` | `7e1b8f6977c4e6d04fdc51791d06b25e96930d37159bc3a338631157fe59c032` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/postgresAgentLimits.ts` | `5db122f942162cbc8a8bd0a271a68e9a9b8cb1ac122f38ca7be18916ceedc4d9` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/travelConsultant.ts` | `bbf73a950d81faa6602be7c519703b4a4b2239586a1602c7f80da426a16cd8c1` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/verifiedHistory.ts` | `8be532f0b1f2031e6d1569da56c40d95f0f3d74dbf28d5436d3523e8d32d21b9` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/vietnameseConversation.ts` | `2504ba66b64a93b7d6ba0ef4c9d489d8835128778a79a4b8c0eb7267c5a6228f` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/agent/vietnameseNormalizer.ts` | `c6abdcfa6de12de5b23d7426a1bafb93467d1f1bf5404e2f26ff4294c9ad1a3d` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/config/deploymentIdentity.ts` | `a74dfd1eb8bae5282ca3af1bdc230a7b55f506b7eed9b441765fdb353476bb98` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/config/gpuStageIdentity.ts` | `767b113ca2937b454a9384d672a79e6871d5729b1e57395e7f490842960fec1d` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | backend | `travelgo/backend/src/config/localDemoIdentity.ts` | `e28e05d22f82e97f2230f9a138f9bece1a159ce057d2c26be5aabd363e19d52a` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/config/localDemoModelActivation.ts` | `c224df9f59c54e188bcd200b5d1299d0344676f9c04cdc6de1c3d4b179b08a88` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/config/localDemoWorkerActivation.ts` | `98e0d30a09bfb5647a6a735c70ad87d0ee3f7f96fe54c50692fec6d819b59c73` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | evaluation | `travelgo/backend/src/evaluation/localAiCapabilityHoldout.ts` | `078f41afa8be85bb0c3f529298bef77092293e7f7ad7065d020aca6273122721` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | evaluation | `travelgo/backend/src/evaluation/localAiIntegrationHoldout.ts` | `fbfa8d3fb1fd6008f811ff7a77afb416100da98062658398fbf050e82be2d0e8` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | evaluation | `travelgo/backend/src/evaluation/localAiIntelligenceBenchmark.ts` | `9d278c9a00eafcef6ac42d9800ea390e979309333cac3e955d216475e22e2d4e` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/hotels/postgresStore.ts` | `b53de85b55e0c80de0651f198e4668e6304210f6cfa8927c4ad5c55696ca18de` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/hotels/stayConfirmation.ts` | `083b1df036ce48122c3b67f1e17591272c55b574afd6d09005adb816ca8e7b4c` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/repositories/placeRepository.ts` | `80b3c7bd50924f99afd64538cb1ea1681be80f6144e897478f867ab52a676814` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | backend | `travelgo/backend/src/routes/hotelRoutes.ts` | `9b8bb2ce9c826d4e38cdb85a0ee5624115c0077a268d6ba83b0feca05a0a9e17` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | backend | `travelgo/backend/src/scripts/migrate.ts` | `c1e0d51331ad63bc390b9145d5fd7dd6c03ba26a08f8aa37eeedac6acc90a621` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/scripts/smokeHotelLockMigration.ts` | `47abf08522a7ae61c8bfa04077a41220e4c660cd39c121aac3241981a1e80af9` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/server.ts` | `4dcd17b112d3cfecb22dd5debefc4530e3aef9413023bd2db3815d8abbc98fd4` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/services/agentCoreService.ts` | `3df8217bae5598c6f951164654a8516267b55a89d0f7f1dfe86d0f0b34860e96` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/services/catalogPolicy.ts` | `72c4d06ea4cf87d59b5fafdeb074fa88833bbc77c5e546f5a473ceb1b2b5c838` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | test | `travelgo/backend/src/tests/agentCoreIntentV2.test.ts` | `b9fd3f25b62b9c60492f105d6a51c8345f4e7c1af5bbc4cc7d7ef870a7f8a105` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/agentInactivityUx.test.ts` | `7d131094095f8a32e088bed64cfb1c097dc645bca9fe3f0c9d412b06b156a71d` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/gpuStageIdentity.test.ts` | `907a48e838c0efa5cdc62372b8ac5f11a4d19ec827da47fb8d53ea6568701bcd` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | test | `travelgo/backend/src/tests/localAiCapability.test.ts` | `160a03a3f1e8648041e889c8113a836e71de7ebf0cccbf45822816fe116aaffd` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/localAiIntelligence.test.ts` | `abe4feb3efd537bb039395f16b6eb2c671242e4e499ca6c45a3e11a2543f1760` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/localDemoActivation.test.ts` | `b04aa1406e2e5b689b076f359d2f1de944ecd93b90c845bd3bb86e0de7866b90` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/planningV56.test.ts` | `9ddf6ee74baf0f39a2afb162f7c237395e30992e5150c3eef58edca37a9eec89` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/tripBusinessV61B.test.ts` | `f763a36f113fa26d1a7b6feaea9f680267fd9006af1dbb8d306c4e384fce6269` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | test | `travelgo/backend/src/tests/vietnameseDatesUx.test.ts` | `89893717d9df00f7f883e09625d59b1ad81e8bcc436ab368145929988c240d79` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/utils/testDatabaseGuard.ts` | `0f937dc4282e3018213b72136b43f9f7784a8d4d4cde8ac0ba5ad127df8b8ed5` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | backend | `travelgo/backend/src/workers/reviewWorker.ts` | `8bb51ea5c576d0ba7c3471fc9060eb87467cee36ff8ffc26fc468638b991787e` | Preserve TASK21.44 approved-for-review delta |
| staging_sql_preparation | staging_sql | `travelgo/database/gpu_stage_2144/00_operator_bootstrap.sql` | `d55edcbf91bdc9ff1e00d087dd48cbaf3f924e9fcc63202676c88818f32d9dc7` | Prepared isolated staging bootstrap or privilege boundary |
| staging_sql_preparation | staging_sql | `travelgo/database/gpu_stage_2144/01_operator_extension.sql` | `f7e7ee1836c09a706824eb1da70b47ab2a47454e3f02b9332e82876cdd628728` | Prepared isolated staging bootstrap or privilege boundary |
| staging_sql_preparation | staging_sql | `travelgo/database/gpu_stage_2144/02_post_migration_acl.sql` | `06dd11d8ffcd027214f5310667e37ccb0d6d9c36a3b5e375966698fe5bada08f` | Prepared isolated staging bootstrap or privilege boundary |
| staging_sql_preparation | staging_sql | `travelgo/database/gpu_stage_2144/03_model_trial_cap.sql` | `0374137e23d53e99bf3721e4c88382ce7185b788bb69e8fb5597f69245ced27e` | Prepared isolated staging bootstrap or privilege boundary |
| source_and_guards | deployment | `travelgo/deploy/Dockerfile` | `33e19006f86c54eadb5faba44383c3f233ad5454f9669bb070937b7a40e92cfe` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | deployment | `travelgo/deploy/compose.gpu-staging.candidate.yml` | `3a652e67ee6179a3e7ff981cd9113db1d0b9837470c66609205ffee04d63a2e5` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | deployment | `travelgo/deploy/compose.gpu-staging.model-trial.override.yml` | `1e93397698ca7694ad5eff5be99c2ce9c9805f2605a10f01e5d8a8b0407ad670` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | frontend | `travelgo/frontend/src/components/agent/AgentCorePanel.tsx` | `c48b3e2c0c4131b10fee59212a4f0f723fce1b6fa3a80523f97c1f0953b62b7a` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | frontend | `travelgo/frontend/src/components/common/TelemetryConsent.tsx` | `aef2b78e500da1116c100227bea1a44818b01a88787a0f8a2c9c5a0aaa996e13` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | frontend | `travelgo/frontend/src/context/TelemetryContext.tsx` | `1663348decbfbeb9c0ff1ebca5130d4c9f6112fa574c7da3f1f8c546f52a8fc0` | Preserve TASK21.44 approved-for-review delta |
| source_and_guards | frontend | `travelgo/frontend/src/pages/partner/HotelManagementPage.tsx` | `6d586c358cdc89ac5541d3b8fdbd7fa1bb2713ae4464d42aa9127208ea106a22` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | frontend | `travelgo/frontend/src/pages/partner/PartnerHotelOnboardingPage.tsx` | `28d99130632dfe96871c35f1ec753c2f1f23c04cec42659f84e83aed39a7b33b` | Exact GPU staging guard or read-only UI closure |
| source_and_guards | frontend | `travelgo/frontend/src/services/agentCoreClient.ts` | `e98fc754d82508b8e40c5a87da20795800a3c06e444f176e8b9b6a859988cba3` | Preserve TASK21.44 approved-for-review delta |
| sanitized_documentation | sanitized_documentation | `travelgo/docs/HUGO_21_44_GPU_STAGING_PACKAGE.md` | `c8acdb94bc98073c5f8c2c481ba7f8f68d8be3db38171672e883bf449e010092` | Owner review and deployment gate record |
| sanitized_documentation | sanitized_documentation | `travelgo/docs/HUGO_21_44_RELEASE_CANDIDATE_REPORT.md` | `e9b7d7b701ab14ce4d687dc89eb9006724b4305002b16163301ac1a4c23e6aaa` | Owner review and deployment gate record |
| sanitized_documentation | sanitized_documentation | `travelgo/docs/HUGO_21_44_RELEASE_FILE_ALLOWLIST.md` | `4582a235201cbbf0b7b357cbac274395bcc5ae04b92d2f173f8b7eba744aedf5` | Owner review and deployment gate record |
| sanitized_documentation | sanitized_documentation | `travelgo/docs/HUGO_21_45_STAGING_BOOTSTRAP_PACKET.md` | `86259b8eca5131de88999411f453fad3790328a7f951c0251479bda6355c537f` | Owner review and deployment gate record |
| sanitized_documentation | sanitized_documentation | `travelgo/docs/HUGO_21_45_STAGING_GUARD_CLOSURE_REPORT.md` | `3653489a601e369ecfe621b68272c4779b987bdd412133ec43806f672f5d2b6c` | Owner review and deployment gate record |

## Excluded and pending

Exclude all private credentials, synthetic account guides, JWT/TLS keys, checkpoints, DB backups, tarballs, four ignored TASK21.42 workspaces, local-demo SQL 23/24, local launchers and unreviewed historical receipts. The 22 migration SQL files are unchanged baseline and are verified separately; they are not a Git delta. The source and prepared SQL groups need owner review before any Git action. The documentation group is deliberately limited to the five paths above.

Trivy 0.76.2 and Gitleaks 8.30.1 final scans of this candidate plus copied Docker context found 0 secret findings. Image-layer scan, effective staging PostgreSQL ACL and authenticated runtime acceptance remain NOT RUN. Do not use git add . or git add -A.
