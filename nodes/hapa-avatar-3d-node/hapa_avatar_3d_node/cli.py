from __future__ import annotations

import argparse
import json
import sys

import uvicorn

from .config import load_settings
from .pipeline import plan_avatar, prepare_avatar
from .trellis_client import submit_trellis_generation


def _print(payload: dict, pretty: bool) -> None:
    print(json.dumps(payload, indent=2 if pretty else None, sort_keys=True))


def cmd_serve(args: argparse.Namespace) -> None:
    settings = load_settings()
    uvicorn.run(
        "hapa_avatar_3d_node.app:app",
        host=args.host or settings.host,
        port=args.port or settings.port,
        reload=bool(args.reload),
    )


def cmd_plan(args: argparse.Namespace) -> None:
    _print(plan_avatar(load_settings(), args.avatar_ref), args.pretty)


def cmd_prepare(args: argparse.Namespace) -> None:
    _print(prepare_avatar(load_settings(), args.avatar_ref, allow_review=bool(args.allow_review)), args.pretty)


def cmd_submit(args: argparse.Namespace) -> None:
    settings = load_settings()
    prepared = prepare_avatar(settings, args.avatar_ref, allow_review=bool(args.allow_review))
    if not prepared.get("ok"):
        _print(prepared, args.pretty)
        raise SystemExit(2)
    rec = prepared["trellisRecommendedPayload"]
    trellis = submit_trellis_generation(
        settings,
        image_path=rec["image_path"],
        avatar=prepared["avatar"],
        manifest_path=prepared["manifestPath"],
        output_format=args.output_format or rec["output_format"],
        quality=args.quality or rec["quality"],
        pipeline_type=args.pipeline_type or rec["pipeline_type"],
        texture_size=args.texture_size or rec["texture_size"],
        no_texture=bool(args.no_texture),
        engine=args.engine,
        seed=args.seed,
        wait=bool(args.wait),
        wait_timeout=float(args.wait_timeout),
        poll_interval=float(args.poll_interval),
    )
    _print({"ok": True, "prepared": prepared, "trellis": trellis}, args.pretty)


def cmd_self_test(args: argparse.Namespace) -> None:
    settings = load_settings()
    plan = plan_avatar(settings, args.avatar_ref)
    prepared = prepare_avatar(settings, args.avatar_ref)
    _print({"ok": bool(plan.get("ok")) and bool(prepared.get("ok")), "plan": plan, "prepared": prepared}, args.pretty)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="hapa-avatar-3d-node")
    parser.add_argument("--pretty", action="store_true", default=False)
    sub = parser.add_subparsers(required=True)

    serve = sub.add_parser("serve")
    serve.add_argument("--host")
    serve.add_argument("--port", type=int)
    serve.add_argument("--reload", action="store_true", default=False)
    serve.set_defaults(func=cmd_serve)

    plan = sub.add_parser("plan")
    plan.add_argument("avatar_ref")
    plan.add_argument("--pretty", action="store_true", default=False)
    plan.set_defaults(func=cmd_plan)

    prepare = sub.add_parser("prepare")
    prepare.add_argument("avatar_ref")
    prepare.add_argument("--no-review", dest="allow_review", action="store_false", default=True)
    prepare.add_argument("--pretty", action="store_true", default=False)
    prepare.set_defaults(func=cmd_prepare)

    submit = sub.add_parser("submit")
    submit.add_argument("avatar_ref")
    submit.add_argument("--no-review", dest="allow_review", action="store_false", default=True)
    submit.add_argument("--output-format", choices=["glb", "obj"], default="glb")
    submit.add_argument("--quality", choices=["draft", "standard", "high"], default="standard")
    submit.add_argument("--pipeline-type", choices=["512", "1024", "1024_cascade"], default="1024")
    submit.add_argument("--texture-size", type=int, choices=[512, 1024, 2048], default=1024)
    submit.add_argument("--no-texture", action="store_true", default=False)
    submit.add_argument("--engine", choices=["stub", "trellis-mac"])
    submit.add_argument("--seed", type=int)
    submit.add_argument("--wait", action="store_true", default=False)
    submit.add_argument("--wait-timeout", type=float, default=3600.0)
    submit.add_argument("--poll-interval", type=float, default=3.0)
    submit.add_argument("--pretty", action="store_true", default=False)
    submit.set_defaults(func=cmd_submit)

    self_test = sub.add_parser("self-test")
    self_test.add_argument("--avatar-ref", default="Aruelia")
    self_test.add_argument("--pretty", action="store_true", default=False)
    self_test.set_defaults(func=cmd_self_test)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        args.func(args)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, indent=2), file=sys.stderr)
        return 1
    return 0
