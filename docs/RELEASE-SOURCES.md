# Published source reconciliation — 29 November 2026

The machine-readable record is `data/release-sources.json`. It records the source of published builds; a development branch's newest version is not automatically a published release.

| Published build | Authoritative source branch | Exact source commit |
| --- | --- | --- |
| Dual Subs 0.16.120 | `dsjamus-creator/Dual-subs`, `release/hub-0.16.120` | `d3a4e104a32af6e2b23dd8451180bb0b255bbdff` |
| LyricSync 0.9.31 | `dsjamus-creator/lyricsync`, `release/hub-0.9.31` | `3a3e6f2a293b41ab0770153f3ba4d1d423649f58` |
| Pinyin playtest Sites version 133 | Sites project `appgprj_6a982ae27b9481919fc3c3e026881852`, `main` | `0786b3826b142439e494ee20f310f1fa3bbcb3c1` |

Both extension release branches were created at their existing published-source commits and independently read back. Their source manifests declare the published versions. Artifact URLs, checksums, byte counts and build commands in `downloads.json` are preserved.

Dual Subs `main` was at 0.16.115 and is an ancestor of the published source (8 commits behind). LyricSync `main` was at 0.9.16 and has diverged from 0.9.31 (3 commits unique to main, 30 unique to the release). These development branches were preserved. The separate 0.9.32 development branch is not a published upgrade. Use the explicit release branches to reproduce or patch the current public downloads; reconcile development changes in a reviewed merge before publishing a new version. Do not reset a development branch to a release snapshot.

Pinyin version 133's deployment source SHA matches a fresh checkout of the Sites repository's `main` and its `.openai/hosting.json` project identity. The GitHub `release/permanent-playtest` branch at `bc55aecde352bd5482b273bee5f00cfa75011ca8` is a historical mirror, not the deployed source. Its SetList-template metadata is separate from the live application. Do not deploy that older mirror over the live site. No Pinyin application redeployment was required for this reconciliation.

## Release procedure

1. Build from the exact reviewed commit. Confirm the package manifest version and artifact hash/size.
2. Create a new versioned release branch pointing to that commit. Treat existing release branches as fixed snapshots; do not move them to a different build.
3. Read the remote branch back and verify its commit and manifest. Update the catalogue and release registry together. CI rejects mismatched catalogue version/source pairs.
4. For Sites, record the successful deployment ID, version and source SHA from the Sites deployment and verify the SHA in the Sites source repository. Do not infer it from a similarly named GitHub repository.
5. For the Hub and PhrasePath web app, GitHub main deploys to Cloudflare and Render respectively. Verify the successful provider deployment against the merged commit; a source merge alone is not deployment evidence.

The local registry tests enforce consistency between the checked-in release records. They do not prove a remote branch or deployed artifact has not changed: the remote read-back and provider checks above remain part of release verification.
