# IncidentLab docs

One line per document. **SPOILERS** marks a document that contains answers, hint texts or the true story of a
case: never project it, never hand it to players. Everything under [`primers/`](primers/README.md) is player-safe.

## For players (no spoilers)

| Document | What it is |
|---|---|
| [`primers/`](primers/README.md) | Background reading per case, in English and Hebrew: the systems and concepts, never which one matters. Safe to publish. |
| [`POSTMORTEM_TEMPLATE.md`](POSTMORTEM_TEMPLATE.md) | A blameless postmortem template for players to fill in after a case. |

## For instructors

| Document | What it is |
|---|---|
| [`INSTRUCTOR.md`](INSTRUCTOR.md) | **SPOILERS.** The presenter run-sheet for a live session of "The 3 AM Outage". |
| [`SOLUTION.md`](SOLUTION.md) | **SPOILERS.** The official walkthrough of "The 3 AM Outage", from the evidence alone. |
| [`CASE_BIBLE.md`](CASE_BIBLE.md) | **SPOILERS.** The true story, timeline and answers of "The 3 AM Outage"; the generator's contract. |
| [`cases/`](cases/) | **SPOILERS.** The bible of every other case, one file per case id. |

## For contributors (no spoilers)

| Document | What it is |
|---|---|
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Setup, conventions, how to add a case and where the tests live. |
| [`CASE_CONTRACT.md`](CASE_CONTRACT.md) | How a case plugs in: its files, the generator's output, questions, content and solver. |
| [`API.md`](API.md) | The `/api` contract: accounts, sessions, gameplay, classes, schedule, stats and admin. |
| [`DATA.md`](DATA.md) | Production data rules, the placement policy and capacity budget, backups, restores and migrations. |
| [`RELEASING.md`](RELEASING.md) | Cutting a release, deploying a tag, rolling back, publishing cases. |
| [`BRAND.md`](BRAND.md) | The "Outlier" brand: name, mark, voice, icons and how the assets are generated. |
| [`../DESIGN.md`](../DESIGN.md) | The design system: tokens, type, components, themes, and why. |
| [`../CLAUDE.md`](../CLAUDE.md) | Commands, architecture and repo rules, written for coding agents and useful to people. |

Outside `docs/`, `solutions/`, `content-sealed/` and `build/truth/` also contain answers.
