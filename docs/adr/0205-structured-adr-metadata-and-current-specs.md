# 0205. Structured ADR metadata and current specs

- Status: Proposed
- Acceptance condition: owner decision pending (see #1193)
- Date: 2026-11-02
- Extends: [0010](0010-testing-strategy.md): docs checks in CI

## Context

There are 202 ADR files numbered 0001 to 0204, with 0160 and 0200 unused. Their metadata uses more than 14 field names. Status mixes agreement with inverse relations such as "extended by" and "superseded in part by". A relation can appear up to three times: on the newer ADR, on the older ADR, and in the hand-written README table. The copies can disagree about the kind or scope of a change.

Agents usually reach an ADR through a text search rather than through the index. With inverse relations only in the index, 125 of the 165 supersession lines (whole or in part) were invisible from the ADR they replace: 0005, wholly superseded by 0018, read `Status: Accepted` and never named 0018. The inverse-relation text was also 32,772 of the index's 64,089 bytes, so reading the index to pick ADRs cost about twice what the titles and statuses alone need.

We also compared Google's Open Knowledge Format (OKF) v0.3, a Markdown and YAML frontmatter bundle with optional `description` and `lifecycle` fields. Its links are untyped, its only typed relation is a whole-document `superseded_by`, and consumers must accept broken links and unknown keys, with no validator. Converting the 263 ADRs grew them by 3% (7% with the typed relations kept in extension keys), mapped the 106 Proposed ADRs to the lifecycle state `draft`, and kept only 8 of 615 relations in standard fields. Claude Code and Codex do not read OKF natively, so every check would still come from this repository's own script.

Design and spike notes are spread across three places: files directly under `docs/`, a nested design directory, and owner-local, uncommitted drafts. A reader must follow the ADR history to find the current rules for a topic.

## Decision

- Give every ADR a title of `# NNNN. Title` in `NNNN-short-kebab-title.md`, followed by metadata and the Context, Decision, and Consequences sections. Update existing ADR text, including Accepted Decisions, to reflect the current specification; Git preserves earlier revisions. Update affected spec references and remove resolved Open issues in the same change. Status still records agreement; do not silently present a new design choice as already accepted.
- Do not create an ADR solely for tuning values, dimensions, thresholds, typo fixes, or implementation details that preserve the design approach. Add a separate ADR when a distinct design decision needs its own context, alternatives, and tradeoffs, such as a new architectural boundary, platform constraint, or design approach. Reversing an Accepted decision does not by itself require a new ADR. Use supersession or extension relations only when a separate record is warranted.
- Use only these metadata fields, in this order, omitting optional fields with no entries (the generated inverse fields above sit between Decided in and Date):
  - `Status`: exactly one of `Proposed`, `Accepted`, or `Rejected`. It states agreement only, without relations or parentheses.
  - `Acceptance condition: <text>`: optional and only with `Proposed`.
  - `Decided in: #<number>[, #<number>]`: optional and only with `Accepted` or `Rejected`. Part 2/4 fills this field; part 1/4 adds it only where an ADR already names the PR or issue that decided it.
  - `Date: YYYY-MM-DD`: required; existing dates stay unchanged.
  - `Supersedes: [NNNN](file.md)`: the whole older ADR no longer applies, one line per target.
  - `Supersedes in part: [NNNN](file.md): <scope>`: one line per target, with a required short scope naming the replaced rule or section.
  - `Extends: [NNNN](file.md)[: <scope>]`: adds to an older ADR without replacing any rule, one line per target.
  - `Related: [NNNN](file.md)[: <scope>]`: a non-normative link, one line per target. An old parenthetical scope becomes the `: <scope>` suffix.
  - `Pull requests: #N, #N`: optional; keep existing lists.
- Write each relation by hand only as an outgoing line on the newer ADR. `pnpm run docs` writes the inverse fields into the older ADR's metadata, after Decided in and before Date: `Superseded by: [NNNN](file.md)`, `Superseded in part by: [NNNN](file.md): <scope>`, and `Extended by: [NNNN](file.md)[: <scope>]`, copying the newer ADR's scope, one line per source, ordered by kind and then by source number. Never edit those fields by hand. Do not put relation text in Status. Targets of `Supersedes`, `Supersedes in part`, and `Extends` must have lower numbers; `Related` may point either way. Links use the target's actual filename. Do not repeat a target with the same kind or combine `Supersedes` with another kind for that target.
- Generate the ADR README index between its markers with `pnpm run docs`; never edit it by hand. Sort rows by number and show the title, agreement state, and only whole supersession (`superseded by`), with linked numbers sorted; partial supersession and extension appear in the older ADR's own metadata.
- Run `pnpm lint:docs` in CI, extending the testing strategy (0010). Check filenames and titles, metadata fields and values, relation targets and duplicates, the generated inverse fields, the generated index, and relative Markdown links in `docs/`, `README.md`, and `AGENTS.md`.
- Keep spike findings in `docs/spikes/`. Owner-local design drafts stay uncommitted.
- Parts 3/4 and 4/4 add `docs/specs/<topic>.md` as the current rules per topic; the implementation is the source of truth; the spec states what the implementation does and lists each difference from an ADR under Open issues for a person to fix by editing the ADR or adding a superseding ADR. A rule with `Agreement: Proposed` still states what the implementation does, so contributors and agents follow it like an Accepted rule; Proposed means only that the owner has not accepted the design. A Proposed ADR's Decision that no spec rule states is not implemented.

## Consequences

An author still writes only the outgoing line on the newer ADR; the generator then rewrites the older ADR's inverse fields, so a pull request that adds a relation also touches the older file, and CI fails when the two disagree. An agent that opens an older ADR sees in its first lines that it is replaced or extended, and the index stays small enough to read in full. A relation has one hand-written kind and scope. We do not adopt OKF: its lifecycle states cannot express agreement or partial supersession, and its tolerant consumer rules add no check this repository relies on. Revisit if Claude Code or Codex start reading OKF bundles natively. Metadata, index, and link errors fail CI rather than waiting for a reader to find them.

A topic spec can go stale. The PR that changes behavior updates the affected spec and the ADR text that describes the changed rules, adding a separate ADR only when the decision warrants its own record. Specs provide the current rules, ADRs explain their reasons, and Git preserves revision history. The implementation takes precedence; unresolved differences from ADRs are listed under Open issues until the affected documents are reconciled.
