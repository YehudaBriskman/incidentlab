"""Unit tests for the debrief answer slots in scripts/make_package.py (#336). Run: python3 -m unittest discover tests/py"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import make_package  # noqa: E402

ANSWERS = {"q1": "10.0.0.7", "q2": "03:12:45", "q4": "app=pricing-api"}


class FillAnswerSlots(unittest.TestCase):
    def test_fills_slots(self) -> None:
        text = "First 5xx at {{answer.q2}} from {{ answer.q1 }}; selector `{{answer.q4}}`, again {{answer.q1}}."
        self.assertEqual(make_package.fill_answer_slots(text, ANSWERS),
                         "First 5xx at 03:12:45 from 10.0.0.7; selector `app=pricing-api`, again 10.0.0.7.")

    def test_text_without_slots_is_unchanged(self) -> None:
        text = "# Debrief\n\nNo slots here, only {{other}} braces and {single} ones.\n"
        self.assertEqual(make_package.fill_answer_slots(text, ANSWERS), text)

    def test_unknown_question_fails(self) -> None:
        with self.assertRaises(SystemExit):
            make_package.fill_answer_slots("{{answer.q9}}", ANSWERS)

    def test_malformed_slot_fails(self) -> None:
        with self.assertRaises(SystemExit):
            make_package.fill_answer_slots("{{answer.q1-x}}", ANSWERS)

    def test_legacy_debriefs_have_no_slots(self) -> None:
        """Legacy (published) cases keep their debriefs byte-for-byte, so they must not grow slots."""
        root = Path(__file__).resolve().parents[2]
        seeds = json.loads((root / "generator" / "seeds.json").read_text(encoding="utf-8"))
        for path in sorted((root / "content-sealed").glob("*.md")):
            case_id = path.name.split(".debrief", 1)[0]
            if seeds.get(case_id) == "legacy":
                self.assertNotIn("{{answer.", path.read_text(encoding="utf-8"), path.name)

if __name__ == "__main__":
    unittest.main()
