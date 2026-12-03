#!/usr/bin/env python3
"""Fail if a tracked file holds an answer of a secret-seeded case (#336, docs/CASE_CONTRACT.md "Secret-seeded versions").

For every case that generator/seeds.json marks secret, the answers of this build (build/truth, made with CASE_SEED or
the dev seed) must not appear in any file git tracks: a literal there means the public repo gives the answer away
whatever the seed. Legacy cases are skipped; their answers are public in the history by decision. Answers shorter
than MIN_LEN characters (small counts like "9") are skipped, because they occur everywhere by chance.
Usage: python3 scripts/check-no-literals.py   (after the generators ran). Python 3 stdlib only.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import make_flags  # noqa: E402
from case_seed import is_secret  # noqa: E402  (make_flags puts generator/ on sys.path)

ROOT = make_flags.ROOT
MIN_LEN = 4


def main() -> int:
    all_answers = make_flags.collect_answers()
    secret = [c for c in all_answers if is_secret(c)]
    if not secret:
        print("[check-no-literals] no secret-seeded cases; legacy cases skipped")
        return 0
    files = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True).stdout.split(b"\0")
    texts: dict[str, str] = {}
    for name in filter(None, files):
        path = ROOT / name.decode("utf-8")
        if not path.is_file():
            continue
        try:
            texts[str(path.relative_to(ROOT))] = path.read_text(encoding="utf-8").lower()
        except UnicodeDecodeError:
            continue  # binary
    problems = []
    for case_id in secret:
        for qid, answer in all_answers[case_id].items():
            needle = answer.strip().lower()
            if len(needle) < MIN_LEN:
                print(f"[check-no-literals] {case_id} {qid}: shorter than {MIN_LEN} characters, not scanned")
                continue
            problems += [f"{case_id} {qid}: answer found in {rel}" for rel, text in texts.items() if needle in text]
    if problems:
        print("[check-no-literals] FAIL: a secret-seeded answer is in a tracked file (use the RNG, or a "
              "{{answer.qN}} slot in the debrief):\n  " + "\n  ".join(problems), file=sys.stderr)
        return 1
    print(f"[check-no-literals] OK: {len(secret)} secret-seeded case(s), no answer in {len(texts)} tracked files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
