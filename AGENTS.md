# Repository rules

## Architecture and safety

- This is a static Web Bluetooth app made from root-level ES modules, HTML, and CSS. Keep protocol encoding in `volcano-ble.js`/`control.js` and workflow state in the existing state machines.
- Reuse the serialized, generation-scoped BLE queue. Do not issue concurrent GATT operations or bypass confirmation polling.
- Automatic connection, idle keepalive, and foreground refresh are read-only. They must never send target, heater, or pump commands or resume a workflow.
- Preserve explicit Stop, uncertain-state handling, background abort, and physical-verification warnings. Mocked tests are not physical acceptance.
- Never commit calibration profiles, serial/device metadata, diagnostic exports, credentials, or other private data. Public `presets.json` allows only its documented public schema.

## Verification

Run the narrowest test while editing, then before delivery:

```sh
npm test
npm run check
OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all
git diff --check
```

Keep OpenSpec artifacts current for behavior changes. Leave physical acceptance tasks unchecked until supervised evidence exists.

## Semantic releases

- User-facing releases use only `vMAJOR.MINOR.PATCH`; do not display commit hashes as version identifiers.
- Patch (`0.2.0` → `0.2.1`) is for backward-compatible fixes, minor (`0.2.0` → `0.3.0`) for backward-compatible features, and major (`0.2.0` → `1.0.0`) for breaking changes.
- Every pull request changing a root production `.js`, `.html`, or `.css` file, `presets.json`, or `package.json` must bump the version in that same pull request. README, OpenSpec, test, script, and workflow-only changes do not require a release.
- Create the bump and synchronize every release reference with:

  ```sh
  npm version --no-git-tag-version patch
  npm run version:sync
  ```

  Substitute `minor` or `major` when appropriate. Do not hand-edit generated version queries.
- `npm run version:sync` updates `version.js`, root production module URLs, HTML entry assets, and the preset URL from `package.json`. Tests require exact manifest equality and current `?v=MAJOR.MINOR.PATCH` references so Pages cached files cannot silently mix releases.
- CI rejects published-file changes without a bump. After merge, `.github/workflows/release-tag.yml` reruns checks and creates an annotated `vMAJOR.MINOR.PATCH` tag at the exact main merge commit when the version changed.
- The baseline `v0.2.0` tag is already established. Never move, delete, or reuse a release tag. Documentation/test/tooling-only main updates create no tag.
- GitHub Pages may cache unversioned requests for 10 minutes. After publishing, verify the footer/Device version and the versioned live assets; reload after the cache window if an old entry page is still open. A source tag does not replace supervised on-device acceptance.
