<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/public/brand/readme-logo-dark.svg">
  <img src="site/public/brand/readme-logo.svg" alt="IncidentLab" width="352" height="80">
</picture>

### Find the line.

[![Release](https://img.shields.io/github/v/release/YehudaBriskman/incidentlab?label=release&color=f5a524&labelColor=1c1713)](https://github.com/YehudaBriskman/incidentlab/releases)
[![CI](https://github.com/YehudaBriskman/incidentlab/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/YehudaBriskman/incidentlab/actions/workflows/ci.yml)
[![Play](https://img.shields.io/badge/play-incidentlab-f5a524?labelColor=1c1713)](https://incidentlab-3am-outage.netlify.app)

</div>

IncidentLab is a set of hands-on incident-forensics cases for engineers and classes, in English and Hebrew. Each
case drops you into a production outage after the fact: a pack of evidence (web server and app logs, metrics, a
deploy log, a chat export, the service's git history) and six questions, one stage at a time. Answers are checked
on the server, so nothing in the browser gives them away. Every case is a fictional company's bad night, built on a
real, publicly documented failure mode. Thousands of ordinary log lines, and one that explains everything.

<p align="center">
  <img src="docs/images/landing.png" alt="The IncidentLab landing page: the headline, Play now, and a stage from a case" width="49%">
  <img src="docs/images/workspace.png" alt="A case at stage 1 with the Evidence Explorer open on a JSON log" width="49%">
  <img src="docs/images/home.png" alt="Home: today's case, the player's class with its live event night, and the case list" width="49%">
  <img src="docs/images/projector.png" alt="A class board in projector mode during an event night" width="49%">
</p>
<p align="center">
  <img src="docs/images/workspace-he.png" alt="The same case in Hebrew, right to left, with the stage question and the command syntax cards" width="49%">
</p>

<sub>Screenshots use invented demo data and show only stage 1. Regenerate them with
`node scripts/readme-screenshots.mjs`.</sub>

## Play

Open **https://incidentlab-3am-outage.netlify.app** and press **Play now**; no sign-up is needed to start. New here?
Begin with the case marked **Start here**: **First Shift**, a 10-minute tutorial that teaches the Explorer, the
toolbox and every answer format.

Players install nothing. Work in the browser with the built-in **Evidence Explorer** (filters, columns, counts and
a timeline over every evidence file), or download the zip and use a bash terminal with stock tools only (`grep`,
`sed`, `awk`, `sort`, `date`; no `jq`, no `git`) or Windows PowerShell 5.1. Stuck? Hints and ready-made commands
cost a few points. Name the root cause and the debrief tells you what really happened.

| Case | The night | Skills |
|---|---|---|
| **First Shift** | A bakery's site starts returning 404s right after a deploy. The tutorial. | Explorer basics, nginx logs, deploy logs, time zones |
| **The 3 AM Outage** | Checkout is down in the middle of the night and the chat is full of theories. | log forensics, time zones, correlation, git archaeology |
| **Ghost in the Network** | Small requests work, big ones hang forever, and half the fleet resolves an IP that hasn't existed since Tuesday. | tcpdump, Wireshark, MTU, PMTUD, ICMP |
| **The Insider Commit** | SSH logins got 500 ms slower after a routine library update. Follow the half-second. | supply chain, git archaeology, release artefacts, autotools |
| **Kubernetes Crime Scene** | Pods in CrashLoopBackOff, a node under pressure, a Service with no endpoints. Only one witness tells the truth. | Kubernetes, kubectl, OOMKilled, probes, selectors |
| **Who Deleted Prod?** | 100 million records walked out the door, every call made with our own role. | cloud forensics, AWS, CloudTrail, SSRF, IMDS |

Background reading that gives nothing away is in [`docs/primers/`](docs/primers/README.md).

## Run a class

IncidentLab is built for a live session: about 10 minutes of orientation, 40 minutes of solving in pairs, then a
debrief.

- **Classes** (`#/classes`): create one, share its join link or code, and let people in at once or after your
  approval. Assign cases and pick a case per day.
- **Event nights:** a start and an end, a time when the board freezes, and an announcement on every player's
  screen. An event run starts the case fresh and counts on the class board only.
- **Projector:** every class board has a big-screen view for the room, no sign-in needed.
- **The site's owner** works from `#/admin`: accounts, the incident of the day, site events, live progress and
  stats. Presenter notes for a session are in [`docs/INSTRUCTOR.md`](docs/INSTRUCTOR.md) (spoilers).

## Run it locally

Requirements: Python 3.10+, git, zip and Node 24.

```bash
./scripts/build-all.sh             # everything: generators -> answer keys -> packaging -> all solvers ->
                                   # stock-tools command check -> site build -> leak check -> server tests
./scripts/build-all.sh --no-site   # same without the npm build and tests

# The built site and the real API on an in-memory store (admin key local-admin-key-0123456789).
# At startup it uploads and publishes every build/packages/*.case.zip.
node --experimental-strip-types tests/local-server.ts 8888
node tests/seed-demo.mjs http://localhost:8888   # demo players (password demo-password-1), a class, an event

cd site && npm run typecheck && npm run test:server && npm run test:client
```

How it fits together: a static Vite app (framework-free TypeScript, EN and HE), one Netlify Function for the API
at `/api/*` over Netlify Blobs, and an Edge Function that streams evidence. Cases live in the database, never in
the bundle. The API is in [`docs/API.md`](docs/API.md), production data rules in [`docs/DATA.md`](docs/DATA.md),
the design system in [`DESIGN.md`](DESIGN.md) and the brand in [`docs/BRAND.md`](docs/BRAND.md). Every doc is
listed in [`docs/README.md`](docs/README.md).

## Write a case

A case owns only its own files: a bible, a deterministic stdlib-Python generator, the public content in English
and Hebrew, sealed debriefs and an evidence-only solver. The build discovers it on its own. Start with
[`docs/CASE_CONTRACT.md`](docs/CASE_CONTRACT.md), then read [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Releases and deploys

Production only ever runs a tagged release, deployed with `./scripts/deploy.sh`, which backs up production data
first. Cases ship separately, as uploaded case packages. See [`docs/RELEASING.md`](docs/RELEASING.md).

## Spoilers

This repository is public, and some of it contains the answers: `docs/CASE_BIBLE.md`, `docs/SOLUTION.md`,
`docs/INSTRUCTOR.md`, `docs/cases/`, `solutions/` and `content-sealed/` (and `build/truth/` once you build).
If you are here to play, stay out of them. [`docs/README.md`](docs/README.md) marks every doc.

## Licence

All rights reserved. The source is visible for reference, with no licence to use, copy, modify or distribute it
without written permission: see [`LICENSE`](LICENSE). The cases, evidence, debriefs, primers and brand art are all
rights reserved too, with no redistribution, no published answers or walkthroughs, and no use for training or
evaluating AI or ML models: see [`LICENSE-CONTENT.md`](LICENSE-CONTENT.md).
