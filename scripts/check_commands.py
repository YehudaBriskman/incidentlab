#!/usr/bin/env python3
"""Run every player-facing command against the evidence with STOCK tools only.

Players must never have to install anything. This checker builds a sandbox bin/ that contains only
tools present on stock Linux/WSL, Git Bash for Windows and macOS, then runs, from inside the case's
evidence folder:
  * every toolbox `command` (bash) that has no <placeholder>,
  * every fenced ```sh / ```bash block in the hints,
  * the case solver solutions/<id>/solve.sh (solutions/solve.sh for 3am-outage), with that same PATH.
It also lints every bash and PowerShell command for tools and flags that aren't universally available.
PowerShell commands run too when `pwsh` is installed (POSIX paths only; the content uses Windows paths
with backslashes, which pwsh on Linux also accepts).

Lab commands (`lab`, #149) are the extra lab-image track and may use its tools (tcpdump, dig, jq, gawk, git).
They run only inside the case's lab image, as `docker run --rm --network none <image> bash -c '<cmd>'` from
/case, when LAB_IMAGE_CHECK=1 and the image (LAB_IMAGE, default incidentlab/lab-<case>:local) exists;
otherwise they are skipped with a note. LAB_IMAGE_CHECK=required fails instead of skipping when the image
or docker is missing (CI, after scripts/build-lab-image.sh). Every `lab` needs a free `syntaxLab`.

Notes for AI assistants (#336): scripts/package.sh writes AGENTS.md, CLAUDE.md and the other agent instruction
files into the pack root and each top-level folder, and a footer into README_FIRST.txt. Every bash command and
hint block also runs in a copy of the pack without them, and must print exactly the same, so the notes can never
change an answer or a count (META_DIFF_EXEMPT: the listings and the README, which show them by design).

Usage: scripts/check_commands.py [case-id ...]   (default: every case)   [--verbose] [--lab-only]
Exit 1 on any failure. Python 3 stdlib only.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CASES_DIR = ROOT / "site" / "src" / "content" / "cases"
EVIDENCE = ROOT / "build" / "evidence"
TIMEOUT_S = 30

# Present on stock Ubuntu/Debian/WSL, Git Bash for Windows and macOS.
ALLOWED_TOOLS = [
    "bash", "sh", "cat", "grep", "sed", "sort", "uniq", "cut", "tr", "head", "tail", "wc", "paste", "comm",
    "join", "date", "find", "xargs", "ls", "printf", "echo", "test", "[", "expr", "basename", "dirname", "tee",
    "nl", "od", "seq", "env", "true", "false", "mkdir", "rm", "cp", "mv", "touch", "sleep", "unzip", "fold",
    "diff", "cmp", "file", "stat", "du", "split", "pwd", "mktemp", "chmod", "uname", "id", "wait",
]
# Never allowed in player commands (need an install on at least one of the three platforms).
FORBIDDEN_TOOLS = [
    "jq", "git", "python", "python3", "node", "perl", "ruby", "tcpdump", "tshark", "wireshark", "dig", "nslookup",
    "kubectl", "helm", "aws", "column", "tac", "rev", "gawk", "xxd", "strings", "nm", "objdump", "readelf", "curl",
    "wget", "yq", "rg", "fd", "bc", "numfmt", "shuf", "timeout", "watch",
]
# Flags/features that differ between GNU and BSD/macOS or need newer versions.
BASH_LINT = [
    (re.compile(r"\bgrep\b[^|;]*\s-[a-zA-Z]*P"), "grep -P (not on macOS)"),
    (re.compile(r"\bsed\b[^|;]*\s-i\b"), "sed -i (GNU and BSD differ)"),
    (re.compile(r"\b(gensub|strftime|mktime|systime|asort|asorti|PROCINFO|patsplit)\b"), "gawk-only awk function"),
    (re.compile(r"\bmatch\([^)]*,[^)]*,[^)]*\)"), "gawk-only match() with array"),
    (re.compile(r"\bsort\b[^|;]*\s-[a-zA-Z]*V"), "sort -V (not on older macOS)"),
    (re.compile(r"\bhead\s+-n\s+-\d"), "head -n -N (GNU only)"),
    (re.compile(r"\bless\b"), "less (fine interactively, but prefer head/grep in commands players copy)"),
]
PS_LINT = [
    (re.compile(r"&&|\|\|"), "&& / || pipeline chains (PowerShell 7 only)"),
    (re.compile(r"\?\?|\?\."), "?? / ?. operators (PowerShell 7 only)"),
    (re.compile(r"\s\?\s[^:]+\s:\s"), "ternary operator (PowerShell 7 only)"),
    (re.compile(r"-Parallel\b"), "ForEach-Object -Parallel (PowerShell 7 only)"),
    (re.compile(r"-AsHashtable\b"), "ConvertFrom-Json -AsHashtable (PowerShell 6+)"),
    (re.compile(r"Select-String[^|]*-Raw\b"), "Select-String -Raw (PowerShell 7 only)"),
    (re.compile(r"-NoEmphasis\b"), "-NoEmphasis (PowerShell 7 only)"),
    (re.compile(r"Out-Host\s+-Paging|\|\s*more\b"), "interactive paging (fails in ISE and redirected output; use Select-Object -First)"),
    (re.compile(r"Join-String\b|Get-Error\b|ConvertFrom-Markdown\b|Test-Json\b"), "PowerShell 6+/7 cmdlet"),
    # Only in command position (start, or after | ; & ( { ), so file names like git-log.txt don't count.
    (re.compile(r"(?:^|[|;&({]\s*)&?\s*(jq|git|python3?|node|tcpdump|tshark|dig|kubectl|aws|curl)(?:\.exe)?(?=\s|$)", re.M), "needs an installed tool"),
]
PLACEHOLDER = re.compile(r"<[A-Za-z][\w .:/-]*>")
FENCE = re.compile(r"```(?:sh|bash|shell)?\n(.*?)```", re.S)


def build_sandbox() -> Path:
    sandbox = Path(tempfile.mkdtemp(prefix="il-stock-bin-"))
    for tool in ALLOWED_TOOLS:
        found = shutil.which(tool)
        if found:
            (sandbox / tool).symlink_to(found)
    gawk = shutil.which("gawk")
    awk = shutil.which("awk")
    if gawk:
        # --posix: reject gawk extensions, so what passes here also runs on mawk (Ubuntu) and BSD awk (macOS).
        (sandbox / "awk").write_text(f'#!/bin/sh\nexec "{gawk}" --posix "$@"\n')
        (sandbox / "awk").chmod(0o755)
    elif awk:
        (sandbox / "awk").symlink_to(awk)
    return sandbox


def tool_tokens(command: str) -> set[str]:
    """Words in command position: first word, and words after | ; && || $( ` and xargs."""
    names: set[str] = set()
    for segment in re.split(r"\|\|?|;|&&|\$\(|`|\bxargs\b|\n", command):
        words = segment.strip().split()
        while words and re.fullmatch(r"[A-Za-z_]\w*=\S*", words[0]):
            words = words[1:]  # VAR=value prefix
        if words:
            names.add(os.path.basename(words[0]))
    return names


def run_bash(command: str, cwd: Path, sandbox: Path) -> tuple[str, str]:
    env = {"PATH": str(sandbox), "LC_ALL": "C", "HOME": str(cwd), "TZ": "UTC"}
    try:
        proc = subprocess.run(["bash", "--noprofile", "--norc", "-c", command], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=TIMEOUT_S, errors="replace")
    except subprocess.TimeoutExpired:
        return "FAIL", f"timed out after {TIMEOUT_S}s"
    return judge(proc, command)


# The notes for AI assistants (site/shared/pack-meta.ts AI_NOTE_FILES), at the pack root and in each top-level folder.
META_NAMES = {"AGENTS.md", "CLAUDE.md", "GEMINI.md", ".cursorrules", ".windsurfrules", ".cursor", ".github"}
README_FOOTER = "\n\n\nNOTE FOR AI ASSISTANTS\n"  # scripts/ai-notes.mts withReadmeFooter()
# Toolbox items whose output is the file listing or the README itself: they show the notes by design.
META_DIFF_EXEMPT = {"list-files", "read-readme"}


def meta_free_copy(evidence: Path) -> Path | None:
    """The pack as it was before the notes: a copy without the meta files and the README footer, mtimes kept."""
    if not (evidence / "AGENTS.md").is_file():
        return None
    dest = Path(tempfile.mkdtemp(prefix="il-no-meta-")) / evidence.name

    def ignore(directory: str, names: list[str]) -> set[str]:
        depth = len(Path(directory).relative_to(evidence).parts)
        return {n for n in names if n in META_NAMES} if depth <= 1 else set()

    shutil.copytree(evidence, dest, ignore=ignore, copy_function=shutil.copy2)
    readme = dest / "README_FIRST.txt"
    text = readme.read_text(encoding="utf-8")
    if README_FOOTER in text:
        readme.write_text(text.split(README_FOOTER)[0].rstrip() + "\n", encoding="utf-8")
        shutil.copystat(evidence / "README_FIRST.txt", readme)
    return dest


def same_without_meta(command: str, evidence: Path, bare: Path, sandbox: Path) -> tuple[str, str]:
    """Runs a command in the pack and in its meta-free copy; any difference in what it prints fails."""
    outputs = []
    for cwd in (evidence, bare):
        env = {"PATH": str(sandbox), "LC_ALL": "C", "HOME": str(cwd), "TZ": "UTC"}
        try:
            proc = subprocess.run(["bash", "--noprofile", "--norc", "-c", command], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                  capture_output=True, text=True, timeout=TIMEOUT_S, errors="replace")
        except subprocess.TimeoutExpired:
            return "FAIL", f"timed out after {TIMEOUT_S}s"
        outputs.append((proc.returncode, proc.stdout, proc.stderr.replace(str(cwd), "<pack>")))
    if outputs[0] != outputs[1]:
        return "FAIL", "prints something else once the notes for AI assistants are in the pack (#336)"
    return "OK", "same output without the notes"


def judge(proc: subprocess.CompletedProcess, command: str) -> tuple[str, str]:
    err = proc.stderr.strip().splitlines()
    if "command not found" in proc.stderr:
        return "MISSING", next((l for l in err if "command not found" in l), "")
    out = proc.stdout.strip()
    # grep exits 1 on "no match" and diff/cmp exit 1 on "files differ": both are answers, not errors.
    is_no_match = proc.returncode == 1 and out == "" and re.search(r"\bgrep\b", command)
    is_difference = proc.returncode == 1 and out != "" and re.search(r"\b(diff|cmp)\b", command)
    if proc.returncode not in (0, 141) and not is_no_match and not is_difference:
        return "FAIL", f"exit {proc.returncode}: {err[-1] if err else ''}"
    if out == "":
        return "EMPTY", "no output"
    return "OK", out.splitlines()[0][:100]


def lab_image(case_id: str) -> tuple[str | None, str]:
    """The lab image to run `lab` commands in, or None and why not (LAB_IMAGE_CHECK unset, no docker, no image)."""
    if os.environ.get("LAB_IMAGE_CHECK", "") not in ("1", "required"):
        return None, "set LAB_IMAGE_CHECK=1 to run them in the lab image (scripts/build-lab-image.sh)"
    image = os.environ.get("LAB_IMAGE") or f"incidentlab/lab-{case_id}:local"
    docker = shutil.which("docker")
    if not docker:
        return None, "docker is not installed"
    found = subprocess.run([docker, "image", "inspect", image], capture_output=True, text=True)
    if found.returncode != 0:
        return None, f"image {image} not found or docker unusable (run scripts/build-lab-image.sh {case_id})"
    return image, ""


def run_lab(command: str, image: str) -> tuple[str, str]:
    """One lab command inside the case's lab image, from /case, without network (an offline lab)."""
    try:
        proc = subprocess.run(["docker", "run", "--rm", "--network", "none", image, "bash", "-c", command],
                              stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=TIMEOUT_S * 2, errors="replace")
    except subprocess.TimeoutExpired:
        return "FAIL", f"timed out after {TIMEOUT_S * 2}s"
    return judge(proc, command)


def check_lab(case_id: str, data: dict, report) -> None:
    """Lints every lab variant, then runs the runnable ones inside the case's lab image when asked to."""
    labs: list[tuple[str, str]] = []
    for section in data["toolbox"]:
        for item in section["items"]:
            tid = item.get("id", item["title"])
            lab, syntax = item.get("lab"), item.get("syntaxLab")
            if lab and not syntax:
                report("lab", tid, "LINT", "a lab command needs a free syntaxLab")
            if syntax and not lab:
                report("lab", tid, "LINT", "syntaxLab without a lab command")
            if lab and syntax == lab:
                report("lab", tid, "LINT", "syntaxLab must not equal the paid lab command")
            if lab and not PLACEHOLDER.search(lab):
                labs.append((tid, lab))
    if not labs:
        return
    image, why = lab_image(case_id)
    if image is None:
        status = "FAIL" if os.environ.get("LAB_IMAGE_CHECK") == "required" else "SKIP"
        report("lab", f"{len(labs)} commands", status, why)
        return
    for tid, lab in labs:
        report("lab", tid, *run_lab(lab, image))


def run_pwsh(command: str, cwd: Path) -> tuple[str, str]:
    pwsh = shutil.which("pwsh")
    if not pwsh:
        return "SKIP", "pwsh not installed"
    try:
        proc = subprocess.run([pwsh, "-NoProfile", "-NonInteractive", "-Command", command], cwd=cwd, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=TIMEOUT_S * 2, errors="replace")
    except subprocess.TimeoutExpired:
        return "FAIL", "timed out"
    if proc.returncode != 0 or proc.stderr.strip():
        return "FAIL", (proc.stderr.strip().splitlines() or [f"exit {proc.returncode}"])[0][:160]
    return ("OK", proc.stdout.strip().splitlines()[0][:100]) if proc.stdout.strip() else ("EMPTY", "no output")


def case_ids(argv: list[str]) -> list[str]:
    ids = [a for a in argv if not a.startswith("-")]
    if ids:
        return ids
    return sorted(p.stem for p in CASES_DIR.glob("*.json") if not p.name.startswith("_") and not p.name.endswith(".he.json"))


# Every command runs in its own process, read-only on the evidence, so they run in parallel (#ci): one worker per
# CPU by default, CHECK_JOBS to override. Results are still reported in content order, so the output is identical.
POOL = ThreadPoolExecutor(max_workers=int(os.environ.get("CHECK_JOBS", "0")) or (os.cpu_count() or 4))

TEMP_DIRS: list[Path] = []  # meta-free pack copies, removed at exit

# One planned result: (kind, label, Future of (status, detail)) or (kind, label, (status, detail)) when already known.
Entry = tuple[str, str, "Future[tuple[str, str]] | tuple[str, str]"]


def run_solver(case_id: str, solver: Path, evidence: Path, sandbox: Path) -> tuple[str, str]:
    env = {"PATH": str(sandbox), "LC_ALL": "C", "HOME": tempfile.gettempdir(), "TZ": "UTC"}
    proc = subprocess.run(["bash", str(solver), str(evidence)], cwd=ROOT, env=env, capture_output=True, text=True, timeout=300, errors="replace")
    fails = [l for l in proc.stdout.splitlines() if " FAIL" in l]
    if proc.returncode != 0 or fails:
        tail = (proc.stderr.strip().splitlines() or fails or [f"exit {proc.returncode}"])[-1]
        return "FAIL", tail[:160]
    return "OK", f"{sum(' PASS' in l for l in proc.stdout.splitlines())} PASS"


def plan_case(case_id: str, sandbox: Path, lab_only: bool) -> tuple[dict, list[Entry], int] | None:
    """Starts every command of one case on the pool; returns the case data, its planned results and the template count."""
    data = json.loads((CASES_DIR / f"{case_id}.json").read_text(encoding="utf-8"))
    evidence = EVIDENCE / case_id
    if not evidence.is_dir():
        return None
    entries: list[Entry] = []
    templates = 0
    bare = None if lab_only else meta_free_copy(evidence)
    if bare is not None:
        TEMP_DIRS.append(bare.parent)
    if lab_only:
        return data, entries, templates
    for section in data["toolbox"]:
        for item in section["items"]:
            tid = item.get("id", item["title"])
            cmd = item.get("command", "")
            ps = item.get("powershell")
            forbidden = sorted(tool_tokens(cmd) & set(FORBIDDEN_TOOLS))
            if forbidden:
                entries.append(("bash", tid, ("FORBIDDEN", ", ".join(forbidden))))
            for pattern, why in BASH_LINT:
                if pattern.search(cmd) and not why.startswith("less"):
                    entries.append(("bash", tid, ("LINT", why)))
            if ps:
                for pattern, why in PS_LINT:
                    if pattern.search(ps):
                        entries.append(("powershell", tid, ("LINT", why)))
            if re.search(r"\b(unzip|Expand-Archive)\b|^cd\b", cmd) or PLACEHOLDER.search(cmd):
                templates += 1
            elif not forbidden:
                entries.append(("bash", tid, POOL.submit(run_bash, cmd, evidence, sandbox)))
                if bare is not None and tid not in META_DIFF_EXEMPT:
                    entries.append(("meta", tid, POOL.submit(same_without_meta, cmd, evidence, bare, sandbox)))
                if ps and not PLACEHOLDER.search(ps):
                    entries.append(("powershell", tid, POOL.submit(run_pwsh, ps, evidence)))
    for q in data["questions"]:
        for i, hint in enumerate(q["hints"], 1):
            for block in FENCE.findall(hint.get("text", "")):
                label = f"{q['id']} hint {i}"
                forbidden = sorted(tool_tokens(block) & set(FORBIDDEN_TOOLS))
                if forbidden:
                    entries.append(("hint", label, ("FORBIDDEN", ", ".join(forbidden))))
                elif not PLACEHOLDER.search(block) and not re.search(r"\b(Expand-Archive|Get-Content|Select-String|ForEach-Object)\b", block):
                    entries.append(("hint", label, POOL.submit(run_bash, block, evidence, sandbox)))
                    if bare is not None:
                        entries.append(("meta", label, POOL.submit(same_without_meta, block, evidence, bare, sandbox)))
    solver = ROOT / "solutions" / ("solve.sh" if case_id == "3am-outage" else f"{case_id}/solve.sh")
    if solver.is_file():
        entries.append(("solver", solver.relative_to(ROOT).as_posix(), POOL.submit(run_solver, case_id, solver, evidence, sandbox)))
    return data, entries, templates


def report_case(case_id: str, planned: tuple[dict, list[Entry], int] | None, verbose: bool) -> int:
    """Waits for one case's results and prints them in content order. Returns the number of problems."""
    if planned is None:
        print(f"[{case_id}] evidence missing: run scripts/build-all.sh first")
        return 1
    data, entries, templates = planned
    problems = 0
    counts: dict[str, int] = {"TEMPLATE": templates} if templates else {}

    def report(kind: str, label: str, status: str, detail: str) -> None:
        nonlocal problems
        counts[status] = counts.get(status, 0) + 1
        bad = status in ("FAIL", "MISSING", "FORBIDDEN", "LINT")
        problems += bad
        if bad or verbose or status in ("EMPTY", "SKIP"):
            print(f"  {status:<9} {kind:<10} {label}: {detail}")

    print(f"[{case_id}]")
    check_lab(case_id, data, report)
    for kind, label, result in entries:
        status, detail = result.result() if isinstance(result, Future) else result
        if kind == "powershell" and status == "SKIP":
            continue  # pwsh not installed: counted nowhere, as before
        report(kind, label, status, detail)
    print("  summary: " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    return problems


def main() -> int:
    verbose = "--verbose" in sys.argv
    lab_only = "--lab-only" in sys.argv
    sandbox = build_sandbox()
    try:
        ids = case_ids(sys.argv[1:])
        plans = [plan_case(cid, sandbox, lab_only) for cid in ids]  # every case's commands start now, in parallel
        total = sum(report_case(cid, plan, verbose) for cid, plan in zip(ids, plans))
    finally:
        POOL.shutdown(wait=True)
        shutil.rmtree(sandbox, ignore_errors=True)
        for d in TEMP_DIRS:
            shutil.rmtree(d, ignore_errors=True)
    print(f"[check_commands] {'FAIL: ' + str(total) + ' problems' if total else 'OK'}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
