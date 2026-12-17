# 0204. Shard unit tests across CI jobs

- Status: Accepted
- Date: 2026-11-02
- Extends: [0054](0054-shard-in-game-tests-in-ci.md)

## Context

The unit job takes about 90 s. Its 340 test files contain about 3950 tests and consume about 110 s of CPU time. The test suite is CPU bound on the 4-vCPU runner, so running more workers within that job does not provide enough capacity to shorten the wait.

Sharding was first measured with N = 3. The unit side had a median of 77 s (runs of 77, 82, and 76 s), against 83 s for the single unit job on main. Three shards saved only about 6 s because each job pays about 25 s of setup. The shard count is therefore N = 2, which had a median of 89 s. The workflow then moved selected Python-backed tests into a separate `tools` job without coverage.

Tests repeatedly painted the SUV and its cabin components, including for shape and tag checks. The SUV export tests reset their car cache on every request. Camper surface and preview helper checks started a Python process per check. Worker-local fixtures, untextured builds, faster plate painting and worker reuse reduced this work.

After the tool test speed-ups, the single `tools` job still had a median of 193 s. That was above the 131 s target (half of the 262 s median over nine runs before the speed-ups, issue #2890), so the job is split into two shards.

ADR 0054 separates the model check from the unit job and shards the in-game tests. This decision extends it by sharding the unit side.

## Decision

- Split the unit job into `quick`, two-shard `test` and `tools` matrices, and `coverage`. Keep the model check jobs unchanged (ADR 0057).
- Run the selected, mostly Python-backed tests in the `tools` matrix without coverage or blob reports, in parallel with the covered shards. The workflow selects `tests/tools/**`, `tests/support/pythonWorker.test.ts`, and `tests/packs/{litTextures,model,sportsboat,sportsboatModel,camperDecorFit,suvPlateTextures,headlights,scooterModel}.test.ts`. About 50 other Python-backed files in `tests/packs/` stay in `test` because moving them would lengthen `tools`. About half of them start Python through `tests/packs/camper/helpers.ts` or `tests/support/dyeIndex.ts`.
- Set `fail-fast: false` in `tools` and use Vitest's `--shard` to split the selected files between shards `1/2` and `2/2`. Each shard writes `test-results/junit-tools-<shard>.xml` and uploads it to Codecov Test Analytics.
- After Vitest, summarize the ten slowest files from each tools shard's JUnit report. Warn when the Vitest step exceeds 1.5 times that shard's median Vitest step time (values in the testing and CI spec). Reporting and timing warnings do not affect the job result. Remeasure after three consecutive warnings for the same shard on `main`.
- Pass the same set to the covered shards as additional `--exclude` globs (Vitest keeps its default excludes), so every test runs exactly once.
- Use Vitest's default worker count in `tools` (three on the 4-vCPU runner).
- Run formatting, language, Python test lint, documentation, unused-code, type and dependency checks in `quick`. Build and package there too. Keep the source-presence conditions.
- Run Vitest with coverage and the blob reporter in each `test` shard, with `fail-fast: false`. Write reports to `.vitest-reports/blob-<shard>.json` and upload `.vitest-reports` as one artifact per shard, including hidden files, with a one-day retention period.
- Use `.vitest-reports` explicitly because Vitest's default blob directory is `.vitest/blob`. Ignore `.vitest-reports/` in Git.
- After all test shards succeed, download and merge their artifacts in `coverage`, merge the Vitest reports, and produce text and LCOV coverage reports. Upload `coverage/lcov.info` to Codecov once with the `unit` flag. No `after_n_builds` setting is needed in `codecov.yml` because there is only one upload.
- Keep the required job id `check`. It needs `quick`, `test`, `tools`, `coverage`, `model-plan`, `model-others`, and `model-scene`, echoes all seven results, and requires `success`, except that `model-others` and `model-scene` may be `skipped` (ADR 0057). The job id `tools` names the matrix, so its result is `success` only when both shards succeed.

## Consequences

Default workers were compared with `--maxWorkers=4` on the Vitest step of the `tools` job on GitHub-hosted 4-vCPU `ubuntu-26.04` runners with a warm generated-files cache in every run. Each configuration had its own commit, and repeats were single-job reruns.

- The default (`a3b88ed67`) passed all five attempts in 216, 160, 302, 186, and 171 s, with a median of 186 s.
- With `--maxWorkers=4` (`c8e028f2f`), five of nine attempts passed in 208, 181, 157, 143, and 170 s, with a median of 170 s. The other four attempts failed in 291, 290, 287, and 283 s. In every failure, "interleaves the 221 component records in the original cabin order" in `tests/tools/suvPlateInterior.test.ts` exceeded the 29 s global test timeout.

The flag was to be kept only if its median was lower. The median of passing attempts was 16 s lower, but it excluded the four slowest attempts, which all failed. The median across all nine attempts was 208 s. Four workers were rejected because four of nine attempts failed.

In a local comparison, the single run and merged reports had identical covered-line sets per file. LCOV `DA` hit counts differed because fast-check is random; in one earlier run, `menuChoices.ts:121` also flipped between covered and uncovered. The merged totals were 4313/6026 branches and 6241/9914 lines, equal to the single run. This fast-check nondeterminism is a known cause of tiny Codecov line deltas unrelated to sharding.

The local shards took 8.7 s, 8.4 s, and 4.8 s of wall time under load. These measurements do not establish the CI speedup. With a single `tools` job and two covered shards, three runs measured the unit side (start to end of coverage) as 62 s, 71 s, and 76 s, median 71 s, against 83 s for the single `unit` job on main after 1/7 to 6/7. That is about 14 % faster; the 45 s target was not reached. For comparison, N = 3 had a median of 77 s, and N = 2 without the `tools` job had a median of 89 s. Failure propagation was checked with a throwaway failing test: placed under `tests/`, it failed a covered shard, skipped `coverage`, and turned `check` red; placed under `tests/tools/`, it failed the `tools` job and turned `check` red. After removal, `check` was green again. Codecov project and patch coverage on the pull request passed. Revisit the shard count if setup and artifact-transfer overhead outweigh the time saved or the shards become substantially unbalanced.

Whole-job timings came from GitHub-hosted `ubuntu-latest` runners with a warm generated-files cache in every run. The baseline was attempts 1 to 5 on main at `195012e8c` (run 49961890798). The split was measured on PR #2904 at `12efc32c7` (run 49967592525) by rerunning one shard job at a time until each shard had at least five successful runs. Every successful run is listed in run order.

| Measurement        | Run durations (s)                | Median (s) |
| ------------------ | -------------------------------- | ---------- |
| Single `tools` job | 138, 199, 193, 193, 148          | 193        |
| `tools (1)`        | 111, 84, 77, 80, 88, 74, 107, 90 | 86         |
| `tools (2)`        | 79, 69, 104, 77, 66              | 77         |

The slower shard, `tools (1)`, had a median of 86 s and met the target of 131 s or less. Vitest splits by file without using durations. If the slower tools shard takes more than 30 s longer than the other, use two explicit file lists and update the partition test to verify both lists. The medians are 9 s apart, so `--shard` stays. The first attempt, the only one that ran both shards together, had a gap of 32 s (111 and 79 s). Reruns of the same files ranged from 74 to 107 s in `tools (1)` and from 66 to 104 s in `tools (2)`, which is a wider spread than that gap. An earlier set of five attempts at `5ad19bd5e` (run 49965207547), with the same test files, had a slower-shard median of 81 s and gaps of 18 s or less.

With one temporary failing test in each shard, both tools shards failed and `check` was red (run 49964711562). After the tests were removed, `check` was green (run 49965207547).

In the final workflow, `quick` also runs `pnpm lint:python-tests` and `pnpm lint:docs`. Both `tools` shards run alongside the two covered shards. Each tools shard reports its slowest files. The required `check` job needs both tools shards to succeed.

The final whole-job timings come from successful attempts of run 49978317229 on `main` at `926247bb8`. Each attempt reran one shard job at a time.

| Job         | Run durations (s)    | Median (s) |
| ----------- | -------------------- | ---------- |
| `tools (1)` | 60, 111, 80, 112, 61 | 80         |
| `tools (2)` | 63, 84, 93, 109, 86  | 86         |

The slower shard's median of 86 s meets the 131 s target and is 67% below the baseline median of 262 s. The two medians are 6 s apart, so `--shard` stays.

The workflow uses more runners and repeats checkout, tool setup, and dependency installation. Coverage is available only after both shards succeed and their artifacts have been merged. Keeping one Codecov upload avoids partial uploads changing the reported unit coverage.
