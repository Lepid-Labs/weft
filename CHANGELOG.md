# Changelog

Notable changes to the published `@lepid-labs/weft*` packages, which are released together at one version. The
format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Numbers in parentheses are pull requests.

## [Unreleased]

## [0.5.0] - 2027-01-01

### Added

- A document can opt in to [Markdoc](https://markdoc.dev) with `format: markdoc` in its front matter, and name its
  sections (`## Refunds {% #refunds %}`) so that links survive a reworded heading. `weft check` reports invalid tags
  (`markdoc-invalid`), an ID used twice (`section-id-duplicate`) and links that could use an ID
  (`edge-anchor-by-words`).
- A Markdoc document can describe a service: its parts, what it offers and what it calls. Weft draws a diagram of each
  service and a map of them all, and `weft check` reports calls and request flows that do not agree across documents
  and repositories.
- `weft diagrams` writes those diagrams into documents for readers on GitHub, and `diagram-stale` reports old ones.
- Boxes and arrows of a Mermaid flowchart can link to documents (`click <id> href "<url>"`), and open them in place. The
  links are part of the graph, and `diagram-click-unknown` reports one on something the diagram does not have.
- `weft check --since <ref>` and `weft analyze --since <ref>` name the services that call something whose documentation
  was edited.
- `WEFT_CLONE_BASE` makes `weft serve --repo` clone from a git mirror instead of GitHub.

### Changed

- Fetched copies of a repository that nothing has opened for a week are deleted at its next fetch.
- A page with a diagram uses the full width. A diagram shrinks to at most half its size, and then scrolls.

### Fixed

- Front matter of a Markdown document no longer shows on its page.
- A relative link from a document in a subdirectory, and a GitHub link into a mapped repository, now open the document
  in place. `onNavigate` in the embed receives its node id, as documented.

## [0.4.0] - 2026-10-09

### Added

- Embed one section of a file: `mountSection` in `@lepid-labs/weft-embed/section`, and the new
  `@lepid-labs/weft-react` package with a `<WeftSection>` component (#114).
- `weft check` reports include edges that no block link expands (`include-link-missing`) (#113).
- `weft check` warns when `entryPoint` names no document (`entry-point-missing`).

### Fixed

- Includes written as GitHub blob URLs into a mapped repository now expand (#113).
- `entryPoint` in `weft.config.yaml` is now honoured: the UI and the full embed open that document at `/`. It was
  accepted and documented but never read. With it set, a top-level `README.md` is served at `/README`. It may be a
  path relative to the project root or a node id, and no longer defaults to `docs/README.md`; unset, landing works as
  before.

## [0.3.0] - 2026-10-02

### Added

- Mermaid diagrams in fenced code blocks render as diagrams, in the UI and the embed (#107).
- `@lepid-labs/weft-embed` is published to npm (#101).

### Fixed

- Percent-escaped link destinations resolve to the file they name (#105).

## [0.2.0] - 2026-09-26

### Changed

- **Breaking:** the UI uses lepid-design 1.0 styles and its app-shell chrome (#99).

## [0.1.4] - 2026-09-26

### Changed

- Navigation items are labelled by document title, and the header shows `siteTitle` (#97).

## [0.1.3] - 2026-09-26

### Added

- `weft serve --dir` re-roots at a subdirectory of the repository (#95).

## [0.1.2] - 2026-09-08

### Added

- `weft serve --style` and `--style-url`, failing fast on an unknown style (#92).

### Changed

- `weft serve` binds to `127.0.0.1` by default and reports a port that is already taken (#90).

### Security

- Dependency updates for Dependabot alerts in brace-expansion and cookie (#91).

## [0.1.1] - 2026-09-08

First release to npm, as `@lepid-labs/weft`, `@lepid-labs/weft-core` and `@lepid-labs/weft-ui` (#88).

### Added

- `weft serve`, `weft index`, `weft analyze` and `weft check`, with `--open`, `--host`, and a self-check before the
  browser opens (#87, #89).
- Serve a repository straight from GitHub with `weft serve --repo` or `--gh` (#82).
- Multi-project and multi-repo graphs (#8, #73), include edges that compose one document from sections of others
  (#74), and project-defined file extensions (#63).
- A validation stage (#29) that checks edge targets and anchors (#40), the claims links make about their targets
  (#45), stale generated outputs (#46), and copies that have drifted (#47).
- Manifest contributions from external build tools (#42), published-form link resolution (#44), and build
  provenance that tells an agent when a manifest is stale (#60).
- An embeddable, sanitized document viewer (#58), and the lepid-design styles (#83).

[Unreleased]: https://github.com/Lepid-Labs/weft/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/Lepid-Labs/weft/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Lepid-Labs/weft/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Lepid-Labs/weft/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Lepid-Labs/weft/compare/v0.1.4...v0.2.0
[0.1.4]: https://github.com/Lepid-Labs/weft/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/Lepid-Labs/weft/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/Lepid-Labs/weft/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Lepid-Labs/weft/releases/tag/v0.1.1
