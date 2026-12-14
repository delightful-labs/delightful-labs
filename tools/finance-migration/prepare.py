#!/usr/bin/env python3
"""Prepare receipt copies from an immutable Toshl API capture."""

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

from convert import read_capture, member
from image_metadata import inspect


def bounded_bytes(path):
    with path.open("rb") as file:
        data = file.read(32 * 1024 * 1024 + 1)
    if len(data) > 32 * 1024 * 1024:
        raise ValueError("preparedFileLimit")
    return data


def run_encoder(arguments):
    result = subprocess.run(arguments, capture_output=True, timeout=180, check=False)
    if result.returncode:
        raise ValueError("imageEncodingFailed")
    return result.stdout.decode("utf-8", errors="replace").strip()


def prepare(source: Path, output: Path) -> dict:
    source, output = source.expanduser().resolve(), output.expanduser().resolve()
    repository = Path(__file__).resolve().parents[2]
    if output.exists() or output.is_relative_to(repository) or output.is_relative_to(source) or source.is_relative_to(output) or not output.parent.is_dir():
        raise ValueError("invalidPreparationOutput")
    capture = read_capture(source)
    encoder, decoder = shutil.which("cwebp"), shutil.which("dwebp")
    if not encoder or not decoder:
        raise ValueError("webpToolsUnavailable")
    version = run_encoder([encoder, "-version"])
    output.mkdir(mode=0o700)
    (output / "media").mkdir(mode=0o700)
    evidence = {"format": "toshl-image-preparation-review", "version": 1, "status": "prepared",
                "sourceManifestSha256": capture["manifestDigest"], "encoderVersion": version,
                "settings": {"jpeg": ["-q", "85", "-sharp_yuv"], "png": ["-lossless", "-exact"], "metadata": "all", "resize": False},
                "readabilityReviewed": False, "files": []}
    # States: verified capture -> encode/read one member -> compare -> retain -> next -> seal.
    for original in capture["media"].values():
        if original.get("status") == "deleted":
            continue
        incoming = source / original["file"]
        before = bounded_bytes(incoming)
        if hashlib.sha256(before).hexdigest() != original["sha256"] or len(before) != original["sizeBytes"]:
            raise ValueError("changedSource")
        details = {}
        if original["mimeType"] == "application/pdf":
            result, mime_type, decision = before, original["mimeType"], "unchanged-pdf"
        else:
            dimensions, metadata = inspect(before)
            candidate = output / "media" / (incoming.stem + ".webp")
            settings = evidence["settings"]["png" if original["mimeType"] == "image/png" else "jpeg"]
            run_encoder([encoder, "-quiet", *settings, "-metadata", "all", "-o", str(candidate), "--", str(incoming)])
            candidate.chmod(0o600)
            if candidate.stat().st_size > 32 * 1024 * 1024:
                raise ValueError("preparedFileLimit")
            encoded = bounded_bytes(candidate)
            run_encoder([decoder, "-quiet", str(candidate), "-ppm", "-o", "/dev/null"])
            converted_dimensions, converted_metadata = inspect(encoded)
            if converted_dimensions != dimensions or converted_metadata != metadata:
                raise ValueError("imageMetadataOrGeometryChanged")
            details = {"width": dimensions[0], "height": dimensions[1], "supportedMetadataRetainedExactly": True, "orientationPreserved": True}
            if len(encoded) < len(before):
                result, mime_type, decision = encoded, "image/webp", "optimized"
            else:
                candidate.unlink()
                result, mime_type, decision = before, original["mimeType"], "original-smaller"
        extension = "webp" if mime_type == "image/webp" else incoming.suffix[1:]
        relative = "media/" + incoming.stem + "." + extension
        target = output / relative
        if not target.exists():
            with target.open("xb") as file:
                target.chmod(0o600)
                file.write(result)
        expected = {"sizeBytes": len(result), "sha256": hashlib.sha256(result).hexdigest()}
        member(target, relative, "prepared", mime_type, expected)
        if bounded_bytes(incoming) != before:
            raise ValueError("changedSource")
        evidence["files"].append({"attachmentId": original["attachmentId"], "entryReferences": original["entryReferences"],
            "originalFileName": original["originalFileName"], "sourceFile": original["file"], "sourceMimeType": original["mimeType"],
            "sourceSha256": original["sha256"], "sourceSizeBytes": original["sizeBytes"], "file": relative, "mimeType": mime_type,
            **expected, "decision": decision, **details})
    temporary = output / "manifest.json.part"
    with temporary.open("xb") as file:
        temporary.chmod(0o600)
        file.write(json.dumps(evidence, ensure_ascii=False, indent=2).encode("utf-8") + b"\n")
    temporary.rename(output / "manifest.json")
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = prepare(args.capture, args.output)
        print(json.dumps({"status": "prepared", "files": len(result["files"]), "originalBytes": sum(row["sourceSizeBytes"] for row in result["files"]), "preparedBytes": sum(row["sizeBytes"] for row in result["files"]), "readabilityReviewed": False}))
    except (ValueError, OSError, subprocess.SubprocessError, KeyError, IndexError):
        print(json.dumps({"status": "incomplete", "code": "imagePreparationFailed"}))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
