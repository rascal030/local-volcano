# Spec Delta

## Purpose

Identifies published main-branch releases with enforced semantic versions, release-specific static URLs, and matching annotated tags.

## ADDED Requirements

### Requirement: Semantic release manifest
The system SHALL use `MAJOR.MINOR.PATCH` versions with patch for fixes, minor for backward-compatible features, and major for breaking changes. `package.json` and `version.js` SHALL match exactly.

#### Scenario: Bug-fix release
- **GIVEN** baseline version 0.2.0
- **WHEN** a backward-compatible fix is released
- **THEN** the manifest and runtime version are 0.2.1 and the corresponding tag is `v0.2.1`

### Requirement: Release-specific static URLs
The system SHALL include the current semantic version in root production module, HTML asset, and preset URLs so cached previous-release files are not silently mixed into a new entry point.

#### Scenario: Version consistency test
- **GIVEN** the current package manifest
- **WHEN** version tests inspect production references
- **THEN** every root relative module, HTML asset, and preset URL carries the same `?v=MAJOR.MINOR.PATCH` query

### Requirement: Published-change bump enforcement
The system SHALL reject a pull request or main update that changes published app files without changing the semantic version, while allowing documentation, test, tooling, and workflow-only changes without a release.

#### Scenario: Unversioned app fix
- **GIVEN** a pull request changes `app.js` but leaves the base version unchanged
- **WHEN** CI evaluates the change
- **THEN** the check fails and requests a semantic version bump

### Requirement: Annotated main-release tag
The system SHALL create an annotated `vMAJOR.MINOR.PATCH` tag at the exact main merge commit after tests pass and the version changes, and SHALL reject duplicate tags.

#### Scenario: Successful main release
- **GIVEN** a merged main commit whose version differs from its first parent
- **WHEN** the release workflow finishes successfully
- **THEN** the annotated matching tag targets that merge commit

#### Scenario: Documentation-only main update
- **GIVEN** a main update changes only unpublished files and keeps the version unchanged
- **WHEN** the release workflow runs
- **THEN** no new tag is created

### Requirement: User-facing release identification
The system SHALL expose only the semantic release version in the footer, Device view, and diagnostics and SHALL NOT display commit hashes as version identifiers.

#### Scenario: Loaded app inspection
- **GIVEN** any cached or newly loaded app entry point
- **WHEN** a user inspects the footer or Device view
- **THEN** the displayed semantic version identifies the loaded release and maps directly to `v${APP_VERSION}`
