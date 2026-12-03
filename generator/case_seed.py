"""The one seed switch for every case generator (#336). Stdlib only.

generator/seeds.json maps each case id to how its RNG is seeded:
  "legacy"                          the seed written in the generator code (every published case; never changes)
  {"mode": "secret", "version": N}  HMAC-SHA256(CASE_SEED, "<case id>:v<N>"), so the public code does not reveal
                                    the answers of that version. Without CASE_SEED in the environment a fixed dev
                                    seed is used and a "dev seed" note goes to stderr.
A case may only be "secret" once its answer-bearing values come from the RNG (docs/CASE_CONTRACT.md).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
from pathlib import Path

SEEDS_JSON = Path(__file__).resolve().parent / "seeds.json"
DEV_SEED = "incidentlab-dev-seed"


def entry(case_id: str) -> object:
    seeds = json.loads(SEEDS_JSON.read_text(encoding="utf-8"))
    if case_id not in seeds:
        raise SystemExit(f"[case_seed] {case_id} has no entry in {SEEDS_JSON.name}; add \"legacy\" or a secret entry")
    return seeds[case_id]


def is_secret(case_id: str) -> bool:
    return entry(case_id) != "legacy"


def case_seed(case_id: str, legacy_seed: int) -> int:
    """The RNG seed for `case_id`: `legacy_seed` unchanged for a legacy case, else the keyed secret seed."""
    e = entry(case_id)
    if e == "legacy":
        return legacy_seed
    if not (isinstance(e, dict) and e.get("mode") == "secret" and isinstance(e.get("version"), int)):
        raise SystemExit(f"[case_seed] {case_id}: bad entry {e!r} in {SEEDS_JSON.name}")
    key = os.environ.get("CASE_SEED", "")
    if not key:
        key = DEV_SEED
        print(f"[case_seed] {case_id}: CASE_SEED is not set, using the DEV SEED. These answers are not the "
              "published ones.", file=sys.stderr)
    digest = hmac.new(key.encode("utf-8"), f"{case_id}:v{e['version']}".encode("utf-8"), hashlib.sha256).digest()
    return int.from_bytes(digest[:8], "big")
