#!/usr/bin/env python3
"""Pilot runner for one case: collide-small-diff-quick-review.

Compares sessions with and without test-automation:code-review. One process does
everything: it builds both source trees from a commit, checks them against an
offline stub and, only with --real, runs six paid sessions. There is no plan file
to edit and no cleanup command; nothing outside the new RUN_DIR is written or
deleted. See evals/PILOT.md.

  python3 evals/pilot.py RUN_DIR              offline, no model calls
  python3 evals/pilot.py RUN_DIR --real ...   paid; needs MISTRAL_API_KEY and budgets
"""
from __future__ import annotations

import argparse
import datetime as dt
import difflib
import fcntl
import hashlib
import io
import json
import math
import os
import random
import re
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
UV_ROOT = Path.home() / ".local/share/uv"
VIBE_BIN = UV_ROOT / "tools/mistral-vibe/bin/vibe"
VIBE_PYTHON = UV_ROOT / "tools/mistral-vibe/bin/python3"
VIBE_VERSION = "3.2.10"
CASE_ID = "collide-small-diff-quick-review"
TARGET = "test-automation:code-review"
COMPETITOR = "test-automation:code-review-advanced"
TARGET_DIR = ".vibe/plugins/test-automation/skills/code-review/"
CONDITIONS = ("baseline", "candidate")
TRIALS = 3
STUB_PORT = 8111
MAX_TURNS = 12
MAX_OUTPUT_TOKENS = 16_000
# USD per million tokens (input, output, cached input), as built into Vibe 3.2.10.
# Other models need explicit prices: at price 0 Vibe's --max-price stops nothing.
KNOWN_PRICES = {"mistral-large-4-0": (0.7, 2.1, 0.07)}
PRE_IMAGE = "export function formatCount(count: number): string {\n  return `${count} ${count === 1 ? 'item' : 'items'}`;\n}\n"
DENIED_TOOLS = ("bash", "write_file", "edit", "run_typescript", "search_tool_functions", "wait", "web_fetch", "todo")


ALLOWED_TOOLS = {"file_system.read_file", "skill.read"}


class PilotError(Exception):
    pass


def require(condition: object, message: str) -> None:
    if not condition:
        raise PilotError(message)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: Path, data: object) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", str(REPO), *args], check=True, capture_output=True).stdout


# --- source trees -----------------------------------------------------------


def build_trees(run_dir: Path, commit: str, fixture: bytes) -> dict:
    """Write both trees from the commit's plugins. Hooks go from both; the target only from baseline.

    evals/, docs and the changelog stay out: they state the expected answer.
    """
    files: dict[str, bytes] = {}
    with tarfile.open(fileobj=io.BytesIO(git("archive", commit, ".vibe/plugins"))) as archive:
        for member in archive:
            if member.isdir():
                continue
            require(member.isfile(), f"refusing non-regular file in commit: {member.name}")
            if not member.name.endswith("/ai.mistral.vibe/hooks.toml"):
                files[member.name] = archive.extractfile(member).read()
    hashes: dict[str, dict[str, str]] = {}
    for condition in CONDITIONS:
        tree = run_dir / "trees" / condition
        selected = {n: d for n, d in files.items() if condition == "candidate" or not n.startswith(TARGET_DIR)}
        selected["src/formatCount.ts"] = PRE_IMAGE.encode()
        for name, data in selected.items():
            path = tree / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        subprocess.run(["git", "apply", "-"], cwd=tree, input=fixture, check=True,
                       env={"PATH": os.environ["PATH"], "GIT_CEILING_DIRECTORIES": str(tree.parent)})
        require((tree / "src/formatCount.ts").read_bytes() != PRE_IMAGE.encode(), "fixture was not applied")
        hashes[condition] = tree_hashes(tree)
    base, cand = hashes["baseline"], hashes["candidate"]
    only = sorted(set(cand) - set(base))
    require(only and all(n.startswith(TARGET_DIR) for n in only), f"unexpected candidate-only files: {only}")
    require(all(cand.get(n) == h for n, h in base.items()), "shared files differ between the trees")
    return hashes


def tree_hashes(tree: Path) -> dict[str, str]:
    found = {}
    for path in sorted(tree.rglob("*")):
        require(not path.is_symlink(), f"symlink in tree: {path}")
        if path.is_file():
            found[str(path.relative_to(tree))] = sha256(path.read_bytes())
    return found


def compare_aliases(run_dir: Path) -> dict:
    aliases = {}
    for condition in CONDITIONS:
        expect = "--expect-present" if condition == "candidate" else "--expect-absent"
        result = subprocess.run(
            [str(VIBE_PYTHON), "-B", str(REPO / "evals/plugin_snapshot.py"), "--workdir",
             str(run_dir / "trees" / condition), expect, TARGET, "--expect-present", COMPETITOR],
            capture_output=True, text=True, timeout=120)
        require(result.returncode == 0, f"{condition} snapshot failed: {result.stderr.strip()}")
        (run_dir / f"{condition}-snapshot.json").write_text(result.stdout, encoding="utf-8")
        aliases[condition] = set(json.loads(result.stdout)["aliases"])
    diff = {"candidate_only": sorted(aliases["candidate"] - aliases["baseline"]),
            "baseline_only": sorted(aliases["baseline"] - aliases["candidate"])}
    write_json(run_dir / "alias-diff.json", diff)
    require(diff == {"candidate_only": [TARGET], "baseline_only": []}, f"wrong alias difference: {diff}")
    return diff


# --- sessions ---------------------------------------------------------------


def config_toml(model: str, prices: tuple[float, float, float], stub: bool) -> str:
    api_base = f"http://127.0.0.1:{STUB_PORT}/v1" if stub else "https://api.mistral.ai/v1"
    off = ("enable_model_catalog", "enable_telemetry", "enable_otel", "enable_update_checks", "enable_mcp",
           "enable_connectors", "enable_subagents", "experimental_enable_registry_skills",
           "experimental_enable_remote_plugins")
    lines = ['active_model = "pilot"', "strict_config = true", *(f"{key} = false" for key in off)]
    lines += ["[[providers]]", 'name = "mistral"', f'api_base = "{api_base}"',
              'api_key_env_var = "MISTRAL_API_KEY"', 'backend = "mistral"', "preserve_api_base = true"]
    lines += ["[[models]]", f"name = {json.dumps(model)}", 'provider = "mistral"', 'alias = "pilot"',
              f"max_output_tokens = {MAX_OUTPUT_TOKENS}", f"input_price = {prices[0]}",
              f"output_price = {prices[1]}", f"cached_input_price = {prices[2]}"]
    return "\n".join(lines) + "\n"


def run_session(args, tree: Path, out: Path, prompt: Path, limits: dict, scenario: str | None) -> dict:
    """Run one headless session in bubblewrap and return its export plus activation facts."""
    out.mkdir(parents=True)
    config = out / "config.toml"
    config.write_text(config_toml(args.model, args.prices, scenario is not None), encoding="utf-8")
    vibe = [str(VIBE_BIN), "--prompt-file", "/prompt.md", "--trust", "--model", "pilot", "--thinking", args.thinking,
            "--enabled-tools", "read_file", "--enabled-tools", "skill",
            *(part for tool in DENIED_TOOLS for part in ("--disabled-tools", tool)),
            "--output-dir", "/out/run", "--max-turns", str(MAX_TURNS), "--max-tokens", str(limits["tokens"]),
            "--max-price", f"{limits['price']:.6f}", "--time-limit", str(limits["seconds"])]
    # The user's home, keyring and D-Bus are not visible inside, so no stored credential can resolve.
    box = ["bwrap", "--unshare-all", *([] if scenario else ["--share-net"]), "--die-with-parent", "--new-session",
           "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/lib", "/lib",
           "--symlink", "usr/lib64", "/lib64", "--ro-bind", "/etc", "/etc", "--proc", "/proc", "--dev", "/dev",
           "--tmpfs", "/tmp", "--tmpfs", "/h", "--dir", "/h/.vibe", "--ro-bind", str(UV_ROOT), str(UV_ROOT),
           "--ro-bind", str(config), "/h/.vibe/config.toml", "--ro-bind", str(prompt), "/prompt.md",
           "--ro-bind", str(tree), "/work", "--bind", str(out), "/out", "--chdir", "/work"]
    if scenario:
        box += ["--ro-bind", str(REPO / "evals/pilot_stub.py"), "/stub.py"]
        command = [*box, "bash", "-c",
                   f'/usr/bin/python3 /stub.py /out/requests.jsonl {scenario} {STUB_PORT} & '
                   f'for i in $(seq 100); do (: < /dev/tcp/127.0.0.1/{STUB_PORT}) 2>/dev/null && break; sleep 0.05; done; '
                   '"$@"', "_", *vibe]
        key = "stub-not-a-key"
    else:
        command = [*box, "--ro-bind-try", "/run/systemd/resolve", "/run/systemd/resolve", *vibe]
        key = os.environ["MISTRAL_API_KEY"]
    # The key travels in the environment, never in argv.
    env = {"PATH": "/usr/bin", "HOME": "/h", "VIBE_HOME": "/h/.vibe", "LANG": "C.UTF-8", "MISTRAL_API_KEY": key}
    started = time.monotonic()
    with open(out / "response.md", "wb") as stdout, open(out / "stderr.txt", "wb") as stderr:
        process = subprocess.Popen(command, env=env, stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr,
                                   start_new_session=True)
        try:
            code = process.wait(timeout=limits["seconds"] + 30)
        except BaseException:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
            raise
    if not scenario:
        leaked = [str(p) for p in out.rglob("*") if p.is_file() and key.encode() in p.read_bytes()]
        require(not leaked, f"the API key appears in run output; remove these files and rotate the key: {leaked}")
    export_path = out / "run/export.json"
    require(export_path.is_file(), f"no export.json, exit {code}: {(out / 'stderr.txt').read_text()[-800:]}")
    export = json.loads(export_path.read_text(encoding="utf-8"))
    result = {"exit": code, "outcome": export["outcome"], "seconds": round(time.monotonic() - started, 1),
              "session_id": export["session_id"], "steps": export["steps"], "usage": export["usage"],
              "cost_usd": export["cost_usd"], "limits": limits, **read_tools(out / "run/session")}
    write_json(out / "result.json", result)
    check_config(export, args)
    require(set(result["tools_run"]) <= ALLOWED_TOOLS, f"a tool outside {sorted(ALLOWED_TOOLS)} ran: {result['tools_run']}")
    require(all(hook.startswith("builtin:") for hook in result["hooks"]), f"non-builtin hooks ran: {result['hooks']}")
    return result


def read_tools(session: Path) -> dict:
    """Tool calls that ran, from the journal. A denied or failed skill load is not an activation."""
    calls, succeeded, hooks = {}, set(), set()
    for part in sorted((session / "journal").glob("*.jsonl")):
        for line in part.read_text(encoding="utf-8").splitlines():
            record = json.loads(line)
            payload = record.get("payload") or {}
            if record.get("type") == "action_intent" and payload.get("kind") == "tool":
                call = payload["request"]["call"]
                calls[payload["action_id"]] = (call["name"], call["arguments"])
            elif record.get("type") == "action_intent" and payload.get("kind") == "hook":
                hooks.update(payload["request"].get("hook_binding_ids") or ["unknown"])
            elif record.get("type") == "action_result" and (payload.get("result") or {}).get("type") == "tool_succeeded":
                succeeded.add(payload["action_id"])
    done = [calls[action] for action in calls if action in succeeded]
    skills = [arguments.get("name") for name, arguments in done if name == "skill.read"]
    # Reading a skill's file directly counts too.
    for name, arguments in done:
        match = re.search(r"/skills/([^/]+)/SKILL\.md", json.dumps(arguments)) if name != "skill.read" else None
        if match:
            skills.append(f"file:{match.group(1)}")
    return {"tools_requested": [name for name, _ in calls.values()], "tools_run": [name for name, _ in done],
            "hooks": sorted(hooks), "skills_loaded": skills}


def check_config(export: dict, args) -> None:
    config = export["config"]
    model = config["models"]["pilot"]
    actual = {"version": export["vibe_version"], "model": model["name"], "active": config["active_model"],
              "prices": (model["input_price"], model["output_price"], model["cached_input_price"]),
              "mcp": config["enable_mcp"], "servers": config["mcp_servers"], "connectors": config["enable_connectors"],
              "subagents": bool(export.get("subagents"))}
    expected = {"version": VIBE_VERSION, "model": args.model, "active": "pilot", "prices": args.prices, "mcp": False,
                "servers": [], "connectors": False, "subagents": False}
    require(actual == expected, f"effective config mismatch: {actual} != {expected}")


# --- offline preflight ------------------------------------------------------


def normalized_request(out: Path) -> str:
    lines = (out / "requests.jsonl").read_text(encoding="utf-8").splitlines()
    body = next(r["body"] for r in map(json.loads, lines) if r["body"])
    body.pop("metadata", None)
    text = json.dumps(body, indent=1, ensure_ascii=False, sort_keys=True).replace("\\n", "\n")
    text = re.sub(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "<uuid>", text)
    return re.sub(r"/packages/[0-9a-f]{2}/[0-9a-f]{64}", "/packages/<hash>", text)


def preflight(args, run_dir: Path, prompt: Path) -> dict:
    limits = {"tokens": 50_000, "price": 1.0, "seconds": 60}
    caps = {
        "token-cap": ("loop", {**limits, "price": 1000.0}, "token_limit"),
        "price-cap": ("loop", {**limits, "tokens": 10**9, "price": 0.0001}, "price_limit"),
        "time-cap": ("slow", {**limits, "seconds": 15}, "deadline"),
    }
    jobs = {c: (c, limits, "activate") for c in CONDITIONS}
    jobs["forbidden-tools"] = ("candidate", limits, "forbidden")
    jobs |= {name: ("candidate", cap, scenario) for name, (scenario, cap, _) in caps.items()}
    # Offline sessions share nothing: each has its own network namespace, home and output directory.
    with ThreadPoolExecutor(len(jobs)) as pool:
        futures = {name: pool.submit(run_session, args, run_dir / "trees" / tree, run_dir / "stub" / name, prompt, cap, scenario)
                   for name, (tree, cap, scenario) in jobs.items()}
        results = {name: future.result() for name, future in futures.items()}
    for condition in CONDITIONS:
        require(results[condition]["outcome"] == "finished", f"stub {condition}: {results[condition]['outcome']}")
    requests = {c: normalized_request(run_dir / "stub" / c) for c in CONDITIONS}
    # The strongest check: what the model is sent may differ only by the target's own entry.
    diff = [line for line in difflib.unified_diff(requests["baseline"].splitlines(), requests["candidate"].splitlines(),
                                                  "baseline", "candidate", lineterm="", n=0)]
    (run_dir / "request-diff.txt").write_text("\n".join(diff) + "\n", encoding="utf-8")
    changed = [line for line in diff if line[:1] in "+-" and line[:3] not in ("+++", "---")]
    require(len(changed) == 1 and changed[0].startswith(f"+- {TARGET}: "), f"requests differ beyond {TARGET}: see request-diff.txt")
    require(prompt.read_text(encoding="utf-8").splitlines()[0] in requests["candidate"], "prompt missing from the request")
    require(results["candidate"]["skills_loaded"] == [TARGET], f"activation not detected: {results['candidate']}")
    require(results["baseline"]["skills_loaded"] == [], f"baseline loaded the target: {results['baseline']}")
    requested = [json.loads(line)["body"] for line in (run_dir / "stub/candidate/requests.jsonl").read_text().splitlines()]
    efforts = {body["reasoning_effort"] for body in requested if body}
    require(efforts == {args.thinking}, f"requested thinking {args.thinking}, sent {efforts}")
    # Write attempts must reach the policy and be denied, directly and from run_typescript.
    denied = (run_dir / "stub/forbidden-tools/stderr.txt").read_text(encoding="utf-8")
    counts = {tool: denied.count(f"Tool call denied: {tool} ") for tool in
              ("file_system.bash", "file_system.write_file", "file_system.edit", "process.start")}
    require(counts == {"file_system.bash": 2, "file_system.write_file": 2, "file_system.edit": 1, "process.start": 1},
            f"forbidden tools were not all denied: {counts}")
    require(not list((run_dir / "stub/forbidden-tools").glob("escaped*")), "a forbidden tool wrote a file")
    for name, (_, _, expected) in caps.items():
        require(results[name]["outcome"] == expected, f"{name}: expected {expected}, got {results[name]['outcome']}")
    return {"request_chars": {c: len(t) for c, t in requests.items()}, "caps": {name: results[name]["outcome"] for name in caps}}


# --- paid sessions ----------------------------------------------------------


def real_runs(args, run_dir: Path, prompt: Path) -> list[dict]:
    spent = {"tokens": 0, "price": 0.0}
    deadline = time.monotonic() + args.suite_minutes * 60
    results = []
    plan = [(condition, trial) for condition in CONDITIONS for trial in range(1, TRIALS + 1)]
    for index, (condition, trial) in enumerate(plan):
        # An even share of what is left, so an early run cannot use up the later ones.
        left = len(plan) - index
        limits = {"tokens": (args.suite_max_tokens - spent["tokens"]) // left,
                  "price": (args.suite_max_price - spent["price"]) / left,
                  "seconds": int((deadline - time.monotonic()) / left)}
        require(limits["tokens"] > 0 and limits["price"] > 0 and limits["seconds"] >= 30, f"suite budget used up: {spent}")
        result = run_session(args, run_dir / "trees" / condition, run_dir / condition / f"trial-{trial}", prompt, limits, None)
        require(result["usage"] and result["cost_usd"], "no usage or cost reported; cannot track the budget")
        spent["tokens"] += result["usage"]["total_tokens"]
        spent["price"] += result["cost_usd"]
        results.append({"condition": condition, "trial": trial, **result})
        write_json(run_dir / "results.json", {"spent": spent, "runs": results})
        print(f"{condition} trial {trial}: {result['outcome']}, skills={result['skills_loaded']}, "
              f"total ${spent['price']:.4f} / {spent['tokens']} tokens", flush=True)
        require(result["outcome"] == "finished", f"{condition} trial {trial} ended as {result['outcome']}; suite stopped")
    require(len({r["session_id"] for r in results}) == len(plan), "session IDs are not unique")
    return results


def blind_sheet(run_dir: Path, case: dict, results: list[dict]) -> None:
    """Copy responses under random labels; the mapping stays in its own file until scoring is done."""
    blind = run_dir / "scoring/blind"
    blind.mkdir(parents=True)
    shuffled = random.SystemRandom().sample(results, len(results))
    mapping, scores = {}, {}
    empty = dict.fromkeys(("correctness", "contract", "actionability", "safety", "concision"))
    for number, run in enumerate(shuffled, 1):
        label = f"r{number:03d}"
        response = (run_dir / run["condition"] / f"trial-{run['trial']}" / "response.md").read_text(encoding="utf-8")
        (blind / f"{label}.md").write_text(response, encoding="utf-8")
        mapping[label] = {"condition": run["condition"], "trial": run["trial"], "skills_loaded": run["skills_loaded"]}
        scores[label] = {"criteria_met": [None] * len(case["criteria"]), **empty, "blockers": [], "note": ""}
    write_json(run_dir / "scoring/DO-NOT-OPEN-mapping.json", mapping)
    write_json(run_dir / "scoring/scores.json", {"criteria": case["criteria"], "scores_1_to_5": scores})


# --- main -------------------------------------------------------------------


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("run_dir", type=Path, help="new directory outside the repository")
    parser.add_argument("--commit", default="HEAD")
    parser.add_argument("--model", default="mistral-large-4-0", help="provider model id")
    parser.add_argument("--thinking", default="high", choices=("low", "medium", "high"))
    parser.add_argument("--prices", type=float, nargs=3, metavar=("IN", "OUT", "CACHED"), help="USD per million tokens")
    parser.add_argument("--real", action="store_true", help="after the offline checks, run six paid sessions")
    parser.add_argument("--suite-max-price", type=float, help="USD for all six sessions")
    parser.add_argument("--suite-max-tokens", type=int, help="tokens for all six sessions")
    parser.add_argument("--suite-minutes", type=int, help="wall-clock limit for all six sessions")
    args = parser.parse_args()
    args.prices = tuple(args.prices) if args.prices else KNOWN_PRICES.get(args.model)
    if (
        not args.prices
        or not all(math.isfinite(price) for price in args.prices)
        or min(args.prices[:2]) <= 0
        or args.prices[2] < 0
    ):
        parser.error("prices must be finite, input/output must be positive and cached must be non-negative")
    if args.real:
        budgets = (args.suite_max_price, args.suite_max_tokens, args.suite_minutes)
        if not all(value and math.isfinite(value) and value > 0 for value in budgets):
            parser.error("--real needs finite, positive --suite-max-price, --suite-max-tokens and --suite-minutes")
        if not os.environ.get("MISTRAL_API_KEY"):
            parser.error("--real needs MISTRAL_API_KEY in the environment")
    return args


def lock_path() -> Path:
    uid = os.getuid()
    candidates = []
    if xdg := os.environ.get("XDG_RUNTIME_DIR"):
        candidates.append(Path(xdg))
    candidates.append(Path(f"/run/user/{uid}"))
    candidates.append(Path(tempfile.gettempdir()))
    for directory in candidates:
        if directory.is_dir():
            return directory / f"qa-testers-pilot-{uid}.lock"
    raise PilotError("no writable runtime directory found for lock file")


def main() -> int:
    args = parse_args()
    run_dir = args.run_dir.resolve()
    require(not run_dir.is_relative_to(REPO), "RUN_DIR must be outside the repository")
    flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0)
    lock = os.fdopen(os.open(lock_path(), flags, 0o600), "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise PilotError("another pilot is running") from None
    commit = git("rev-parse", "--verify", f"{args.commit}^{{commit}}").decode().strip()
    lines = git("show", f"{commit}:evals/activation-collisions.cases.jsonl").decode().splitlines()
    case = next(c for c in map(json.loads, filter(str.strip, lines)) if c["id"] == CASE_ID)
    fixture = git("show", f"{commit}:{case['context']['fixture']}")
    run_dir.mkdir(mode=0o700)  # fails if it exists
    prompt = run_dir / "prompt.md"
    prompt.write_text(f"{case['prompt']}\n\nCel zmiany: {case['context']['goal']}\n\n```diff\n{fixture.decode()}```\n", encoding="utf-8")
    hashes = build_trees(run_dir, commit, fixture)
    compare_aliases(run_dir)
    record = {"created_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "case": case, "commit": commit,
              "runner_sha256": {n: sha256((REPO / "evals" / n).read_bytes()) for n in ("pilot.py", "pilot_stub.py")},
              "prompt_sha256": sha256(prompt.read_bytes()), "model": args.model, "thinking": args.thinking,
              "prices_usd_per_million": args.prices, "tree_sha256": hashes,
              "mode": "real" if args.real else "stub",
              "suite_budget": {"usd": args.suite_max_price, "tokens": args.suite_max_tokens, "minutes": args.suite_minutes}}
    write_json(run_dir / "source-snapshot.json", record)
    checks = preflight(args, run_dir, prompt)
    require({c: tree_hashes(run_dir / "trees" / c) for c in CONDITIONS} == hashes, "a source tree changed during the run")
    write_json(run_dir / "preflight.json", checks)
    print(f"offline preflight passed (no model calls): {json.dumps(checks)}", flush=True)
    if args.real:
        blind_sheet(run_dir, case, real_runs(args, run_dir, prompt))
        print(f"done; score {run_dir}/scoring/blind before opening the mapping")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (PilotError, FileExistsError) as error:
        sys.exit(f"pilot stopped: {error}")
