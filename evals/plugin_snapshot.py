#!/usr/bin/env python3
"""Source-tree snapshot; stdout JSON only, with no direct model/process runner.

The utility's own code only reads the inspected workdir and passes an owned
temporary data/staging directory to the resolver. User plugin roots outside the
workdir are excluded unless --include-user-roots is passed. Imported Vibe/Python
code and interpreter cache writes are not runtime-instrumented. Run with the
Python interpreter from the Vibe install.
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.metadata
import json
import re
import sys
import tempfile
from pathlib import Path


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def require_vibe_python() -> None:
    try:
        import vibe  # noqa: F401
    except ModuleNotFoundError:
        raise SystemExit(
            "Run this utility with the Python interpreter from the Vibe installation "
            "(the python beside the vibe executable). No re-exec is attempted."
        ) from None


def _incompatible_vibe_api(error: ImportError) -> SystemExit:
    return SystemExit(
        "Incompatible mistral-vibe installation: a private Vibe API this utility "
        f"imports failed to load ({error}). Pin a compatible mistral-vibe version "
        "or update evals/plugin_snapshot.py to the new private API."
    )


def plugin_snapshot(workdir: Path, match: str | None, include_user_roots: bool) -> dict:
    try:
        from vibe.core.plugins._native import PluginResolver
    except ImportError as error:
        raise _incompatible_vibe_api(error) from None

    workdir = workdir.resolve()
    project_root = workdir / ".vibe" / "plugins"
    user_roots: list[Path] = []
    if include_user_roots:
        try:
            from vibe.core.config.harness_files._harness_manager import HarnessFilesManager
        except ImportError as error:
            raise _incompatible_vibe_api(error) from None
        user_roots = list(HarnessFilesManager(sources=("user",)).user_plugins_dirs)
    with tempfile.TemporaryDirectory(prefix="qa-plugin-snapshot-") as temp_dir:
        temp_root = Path(temp_dir)
        resolved = PluginResolver(
            project_roots=[project_root],
            user_roots=user_roots,
            apply_switches=False,
            data_root_base=temp_root / "data",
            staging_root_base=temp_root / "staging",
        ).resolve()
        aliases = sorted(resolved.skills)
        plugin_count = len(resolved.plugins)
        skill_count = len(resolved.skills)
        issues = [str(issue) for issue in resolved.issues]

    try:
        package_version = importlib.metadata.version("mistral-vibe")
    except importlib.metadata.PackageNotFoundError:
        package_version = "unknown"

    return {
        "created_utc": utc_now(),
        "workdir": str(workdir),
        "project_root": str(project_root),
        "user_roots": [str(path) for path in user_roots],
        "include_user_roots": include_user_roots,
        "plugin_count": plugin_count,
        "skill_count": skill_count,
        "aliases": aliases,
        "matching_aliases": [alias for alias in aliases if match and match in alias],
        "issues": issues,
        "vibe_package_version": package_version,
        "external_processes": "none called directly by utility code; imported code not instrumented",
        "model_calls": "none called directly by utility code; imported code not instrumented",
        "runtime_side_effects": "not measured",
        "scope_note": (
            "Source-tree preflight only: the project plugin root from the inspected "
            "workdir, plus user plugin roots only when --include-user-roots is "
            "passed; switches not applied. Builtin and remote plugins, effective "
            "CLI config, caches, hooks, MCP startup and actual model activation are "
            "not established by this snapshot. Data and staging use an owned "
            "temporary directory. Runtime side effects and interpreter cache "
            "writes are not instrumented."
        ),
    }


def validate_expectations(args: argparse.Namespace) -> None:
    try:
        from vibe.core.plugins._native import (
            _PLUGIN_COMPONENT_NAME_PATTERN,
            _SKILL_QUALIFIER_PATTERN,
        )
    except ImportError as error:
        raise _incompatible_vibe_api(error) from None

    contradictory = sorted(set(args.expect_present) & set(args.expect_absent))
    if contradictory:
        raise SystemExit(f"Contradictory present/absent expectations: {contradictory}")

    for alias in [*args.expect_present, *args.expect_absent]:
        qualifier, separator, component = alias.partition(":")
        if (
            not separator
            or not _SKILL_QUALIFIER_PATTERN.fullmatch(qualifier)
            or not re.fullmatch(_PLUGIN_COMPONENT_NAME_PATTERN, component)
        ):
            raise SystemExit(f"Invalid fully qualified skill alias: {alias!r}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workdir", type=Path, required=True)
    parser.add_argument("--match", help="substring used only for matching_aliases")
    parser.add_argument(
        "--expect-present",
        action="append",
        default=[],
        metavar="ALIAS",
        help="require a fully qualified skill alias; repeatable",
    )
    parser.add_argument(
        "--expect-absent",
        action="append",
        default=[],
        metavar="ALIAS",
        help="require a fully qualified skill alias to be absent; repeatable",
    )
    parser.add_argument(
        "--include-user-roots",
        action="store_true",
        help=(
            "also resolve user plugin roots outside --workdir; by default only the "
            "workdir's own .vibe/plugins is resolved"
        ),
    )
    args = parser.parse_args()
    # Repeatable expectation flags are deduplicated, keeping first-seen order.
    args.expect_present = list(dict.fromkeys(args.expect_present))
    args.expect_absent = list(dict.fromkeys(args.expect_absent))
    return args


def main() -> int:
    args = parse_args()
    require_vibe_python()
    validate_expectations(args)
    snapshot = plugin_snapshot(args.workdir, args.match, args.include_user_roots)
    expectations = [
        {"alias": alias, "expected": "present", "present": alias in snapshot["aliases"]}
        for alias in args.expect_present
    ]
    expectations.extend(
        {"alias": alias, "expected": "absent", "present": alias in snapshot["aliases"]}
        for alias in args.expect_absent
    )
    for expectation in expectations:
        expectation["pass"] = (
            expectation["present"]
            if expectation["expected"] == "present"
            else not expectation["present"]
        )
    snapshot["expectations"] = expectations
    snapshot["expectations_passed"] = all(item["pass"] for item in expectations)
    snapshot["snapshot_valid"] = not snapshot["issues"]

    print(json.dumps(snapshot, indent=2, sort_keys=True))
    for expectation in expectations:
        verdict = "PASS" if expectation["pass"] else "FAIL"
        print(
            f"{verdict} {expectation['alias']}: expected {expectation['expected']}, "
            f"actual_present={expectation['present']}",
            file=sys.stderr,
        )
    print(
        f"plugins={snapshot['plugin_count']} skills={snapshot['skill_count']} "
        f"issues={len(snapshot['issues'])} snapshot_valid={snapshot['snapshot_valid']} "
        "direct_external_process_calls=none direct_model_calls=none "
        "runtime_side_effects=not-measured",
        file=sys.stderr,
    )
    return 0 if snapshot["expectations_passed"] and snapshot["snapshot_valid"] else 1


if __name__ == "__main__":
    sys.exit(main())
