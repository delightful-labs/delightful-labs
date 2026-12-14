#!/usr/bin/env python3
"""Build a private offline Finance review bundle; never write to Finance or Toshl."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys

from capture import read_json
from mapping import map_records, mapped_key
from media import identity


MAX_FILE = 32 * 1024 * 1024
MAX_BUNDLE = 2 * 1024 * 1024 * 1024
PAGE = re.compile(r"[a-z0-9][a-z0-9-]*-[0-9]{4}\.json")
MEDIA = re.compile(r"media/[a-f0-9]{64}\.(jpg|png|pdf|webp)")
MAPPED_FIELDS = {
    "me": {"id"}, "accounts": {"id", "name", "currency", "status", "initial_balance", "balance", "count"},
    "categories": {"id", "name", "type"}, "tags": {"id", "name", "type"},
    "entries": {"id", "amount", "currency", "date", "desc", "account", "category", "tags", "images", "deleted"},
    "images": {"id", "filename", "type"}, "currencies": {"precision"},
}


def data_file(root: Path, name: str, pattern: re.Pattern) -> Path:
    root = root.resolve()
    if not isinstance(name, str) or not pattern.fullmatch(name):
        raise ValueError("An input manifest contains an unsupported member path.")
    target = (root / name).resolve()
    if not target.is_relative_to(root) or not target.is_file():
        raise ValueError("An input member is missing or outside its capture directory.")
    return target


def digest_file(path: Path) -> tuple[int, str]:
    digest, size = hashlib.sha256(), 0
    with path.open("rb") as file:
        while chunk := file.read(256 * 1024):
            size += len(chunk)
            if size > MAX_FILE:
                raise ValueError("A bundle member exceeds the 32 MiB preparation limit.")
            digest.update(chunk)
    if not size:
        raise ValueError("A bundle member is empty.")
    return size, digest.hexdigest()


def read_document(path: Path) -> tuple[object, bytes]:
    with path.open("rb") as file:
        body = file.read(MAX_FILE + 1)
    if len(body) > MAX_FILE:
        raise ValueError("An input JSON document exceeds the 32 MiB preparation limit.")
    return read_json(body), body


def member(path: Path, target: str, role: str, mime: str, expected: dict | None = None) -> tuple[Path, dict]:
    size, digest = digest_file(path)
    if expected is not None and (type(expected.get("sizeBytes")) is not int or expected.get("sizeBytes") != size or expected.get("sha256") != digest):
        raise ValueError("An input member does not match its recorded size and digest.")
    if mime not in ("application/json", "image/jpeg", "image/png", "image/webp", "application/pdf"):
        raise ValueError("A bundle member has an unsupported MIME type.")
    if mime != "application/json":
        with path.open("rb") as file:
            header = file.read(16)
        signatures = {"image/jpeg": header.startswith(b"\xff\xd8\xff"),
                      "image/png": header.startswith(b"\x89PNG\r\n\x1a\n"),
                      "application/pdf": header.startswith(b"%PDF-"),
                      "image/webp": header.startswith(b"RIFF") and header[8:12] == b"WEBP"}
        if not signatures.get(mime):
            raise ValueError("A receipt's recorded MIME type does not match its bytes.")
    return path, {"path": target, "role": role, "mediaType": mime, "sizeBytes": size, "sha256": digest}


def read_capture(root: Path) -> dict:
    root = root.expanduser().resolve()
    manifest, body = read_document(root / "manifest.json")
    if not isinstance(manifest, dict) or manifest.get("format") != "delightful-finance-toshl-research" or manifest.get("version") != 3 or manifest.get("status") != "captured" or manifest.get("mediaDownloaded") is not True:
        raise ValueError("Use a completed version-three API capture with its receipt files.")
    selected, pages, media = manifest.get("accountIds"), manifest.get("pages"), manifest.get("media")
    if not isinstance(selected, list) or not selected or not all(isinstance(value, str) for value in selected) or not isinstance(pages, list) or len(pages) > 1000 or not isinstance(media, list) or len(media) > 5000:
        raise ValueError("The capture selection or member inventory is invalid.")
    members = [member(root / "manifest.json", "source/manifest.json", "source", "application/json", {"sizeBytes": len(body), "sha256": hashlib.sha256(body).hexdigest()})]
    resources, coverage, currencies = {}, set(), None
    image_sources = {}
    seen_paths = {"manifest.json"}
    for page in pages:
        if not isinstance(page, dict) or not isinstance(page.get("resource"), str):
            raise ValueError("A captured page has no resource identity.")
        path = data_file(root, page.get("file"), PAGE)
        if page["file"] in seen_paths:
            raise ValueError("The capture repeats a member path.")
        seen_paths.add(page["file"])
        target = "source/" + page["file"]
        members.append(member(path, target, "source", "application/json", page))
        value, raw = read_document(path)
        if hashlib.sha256(raw).hexdigest() != page.get("sha256") or not isinstance(value, (list, dict)) or type(page.get("items")) is not int or len(value) != page.get("items"):
            raise ValueError("A captured page does not match its declared shape and count.")
        resource = page["resource"]
        if resource == "currencies":
            if not isinstance(value, dict) or currencies is not None:
                raise ValueError("The captured currency definitions are ambiguous.")
            currencies = value
            rows = list(value.values())
        else:
            rows = value if isinstance(value, list) else [value]
        for position, row in enumerate(rows):
            if not isinstance(row, dict):
                raise ValueError("A captured resource is not an object.")
            field_resource = "images" if resource.startswith("image-details-") else resource
            coverage.update((field_resource, field) for field in row)
            source = {"file": target, "pointer": "/" + str(position) if isinstance(value, list) else ""}
            if resource != "currencies":
                resources.setdefault(resource, []).append((row, source))
            if resource == "images" or resource.startswith("image-details-"):
                key = identity(row)
                if resource == "images" and key in image_sources:
                    raise ValueError("Image inventory pages repeat a source identity.")
                image_sources[key] = {"id": key, **source}
    if currencies is None or not resources.get("me") or len(resources["me"]) != 1:
        raise ValueError("The capture has no unique source user or currency definitions.")
    media_index = {}
    for receipt in media:
        if not isinstance(receipt, dict) or not isinstance(receipt.get("attachmentId"), str) or receipt["attachmentId"] in media_index:
            raise ValueError("The capture repeats or omits an attachment identity.")
        media_index[receipt["attachmentId"]] = receipt
        if receipt.get("status") == "deleted":
            continue
        if receipt.get("status") != "downloaded":
            raise ValueError("A captured attachment is not available.")
        path = data_file(root, receipt.get("file"), MEDIA)
        if receipt["file"] in seen_paths:
            raise ValueError("The capture repeats a member path.")
        seen_paths.add(receipt["file"])
        members.append(member(path, "source/" + receipt["file"], "source", receipt.get("mimeType"), receipt))
    return {"manifest": manifest, "manifestDigest": hashlib.sha256(body).hexdigest(), "resources": resources,
            "currencies": currencies, "members": members, "media": media_index, "imageSources": image_sources,
            "coverage": [{"resource": resource, "field": field, "disposition": "mapped" if field in MAPPED_FIELDS.get(resource, set()) else "preserved"} for resource, field in sorted(coverage)]}


def prepare_attachments(capture: dict, prepared: Path, transactions: list[dict]) -> tuple[list[dict], list[tuple[Path, dict]]]:
    evidence, evidence_body = read_document(prepared / "manifest.json")
    if not isinstance(evidence, dict) or evidence.get("format") != "toshl-image-preparation-review" or evidence.get("version") != 1 or evidence.get("status") not in ("prepared-with-agent-sample-review-awaiting-user-review", "prepared") or evidence.get("sourceManifestSha256") != capture["manifestDigest"]:
        raise ValueError("Prepared receipts are incomplete or belong to a different capture.")
    rows = evidence.get("files")
    if not isinstance(rows, list) or len(rows) > 5000:
        raise ValueError("The preparation inventory is invalid.")
    index = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("attachmentId"), str) or row["attachmentId"] in index:
            raise ValueError("The preparation repeats or omits an attachment identity.")
        index[row["attachmentId"]] = row
    live = {key for transaction in transactions for key in transaction["attachmentIds"]}
    result, members = [], [member(prepared / "manifest.json", "evidence/preparation.json", "evidence", "application/json", {"sizeBytes": len(evidence_body), "sha256": hashlib.sha256(evidence_body).hexdigest()})]
    for source_id, original in capture["media"].items():
        mapped_id = mapped_key("attachment", source_id)
        if mapped_id not in live:
            continue
        row = index.get(source_id)
        if original.get("status") != "downloaded" or not row or row.get("sourceFile") != original.get("file") or row.get("sourceSha256") != original.get("sha256") or row.get("sourceSizeBytes") != original.get("sizeBytes") or row.get("sourceMimeType") != original.get("mimeType") or row.get("originalFileName") != original.get("originalFileName") or row.get("entryReferences") != original.get("entryReferences"):
            raise ValueError("A prepared receipt does not match its captured source identity.")
        candidate = data_file(prepared, row.get("file"), MEDIA)
        candidate_member = member(candidate, "receipts/" + candidate.name, "prepared", row.get("mimeType"), row)
        original_path = "source/" + original["file"]
        if row.get("decision") in ("original-smaller", "unchanged-pdf"):
            if row["sha256"] != original["sha256"] or row["mimeType"] != original["mimeType"]:
                raise ValueError("An unchanged receipt has different source bytes or type.")
            target = original_path
        elif row.get("decision") == "optimized" and original["mimeType"] in ("image/jpeg", "image/png") and row.get("mimeType") == "image/webp" and row["sizeBytes"] < original["sizeBytes"]:
            target = candidate_member[1]["path"]
            members.append(candidate_member)
        else:
            raise ValueError("A receipt has an unqualified preparation decision.")
        source = capture["imageSources"].get(source_id)
        if not source:
            raise ValueError("A live attachment has no captured metadata provenance.")
        result.append({"id": mapped_id, "originalFileName": row["originalFileName"],
                       "originalFile": original_path, "file": target, "source": source})
    if {row["id"] for row in result} != live:
        raise ValueError("Some live entry attachments have no prepared receipt.")
    return result, members


def convert(source: Path, prepared: Path, output: Path, kinds: dict[str, str] | None = None) -> dict:
    source, prepared, output = source.expanduser().resolve(), prepared.expanduser().resolve(), output.expanduser().resolve()
    repository = Path(__file__).resolve().parents[2]
    if output.exists() or output.is_relative_to(repository) or any(output.is_relative_to(root) or root.is_relative_to(output) for root in (source, prepared)) or not output.parent.is_dir():
        raise ValueError("Use a new output directory outside Git and the input directories, with an existing parent.")
    capture = read_capture(source)
    records = map_records(capture["resources"], capture["currencies"], capture["manifest"]["accountIds"], kinds or {})
    attachments, prepared_members = prepare_attachments(capture, prepared, records["transactions"])
    members = capture["members"] + prepared_members
    paths = [row["path"] for _, row in members]
    if len(set(paths)) != len(paths) or len(paths) > 12000 or sum(row["sizeBytes"] for _, row in members) > MAX_BUNDLE:
        raise ValueError("The bundle repeats a member path or exceeds its preparation budget.")
    if sum(len(records[key]) for key in ("accounts", "categories", "tags", "transactions", "deletedEntries")) + len(attachments) > 50000:
        raise ValueError("The review bundle exceeds its 50,000-record preparation budget.")
    bundle = {"format": "delightful-finance-migration", "version": 1,
              "source": {"system": "toshl", "subjectId": identity(capture["resources"]["me"][0][0]), "captureManifest": "source/manifest.json"},
              "preservationAccess": "importer-only", **records, "attachments": attachments,
              "files": [row for _, row in members], "coverage": capture["coverage"]}
    document = json.dumps(bundle, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"
    if len(document) > MAX_FILE:
        raise ValueError("The review manifest exceeds its 32 MiB preparation budget.")
    output.mkdir(mode=0o700)
    for path, row in members:
        target = output / row["path"]
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with path.open("rb") as incoming, target.open("xb") as outgoing:
            target.chmod(0o600)
            copied = 0
            while chunk := incoming.read(min(256 * 1024, row["sizeBytes"] - copied + 1)):
                copied += len(chunk)
                if copied > row["sizeBytes"]:
                    raise ValueError("An input member changed size during copying.")
                outgoing.write(chunk)
        member(target, row["path"], row["role"], row["mediaType"], row)
    temporary = output / "bundle.json.part"
    with temporary.open("xb") as file:
        temporary.chmod(0o600)
        file.write(document)
    temporary.rename(output / "bundle.json")
    return bundle


def choose_account_kinds(capture: dict) -> dict[str, str]:
    """Collect explicit terminal choices for selected accounts before creating output."""
    records = map_records(capture["resources"], capture["currencies"], capture["manifest"]["accountIds"], {})
    kinds = {}
    for account in records["accounts"]:
        label = json.dumps(account["name"], ensure_ascii=False)
        while True:
            try:
                choice = input(f'Account type for {label} ({account["currency"]}) [cash/bank/card; no default]: ').strip().lower()
            except (EOFError, KeyboardInterrupt):
                raise ValueError("Account type selection was cancelled; no bundle was written.") from None
            if choice in ("cash", "bank", "card"):
                kinds[account["source"]["id"]] = choice
                break
            print("Choose Cash, Bank or Card for each account mapping.", file=sys.stderr)
    return kinds


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True, type=Path)
    parser.add_argument("--prepared", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--account-kind", choices=("cash", "bank", "card"), help="Explicit kind for one selected account; otherwise ask in a terminal or leave unresolved for non-interactive review.")
    parser.add_argument("--account-kinds-file", type=Path)
    args = parser.parse_args()
    try:
        mapping = {}
        if args.account_kind and args.account_kinds_file:
            raise ValueError("Choose one account-kind mapping option.")
        if args.account_kinds_file:
            mapping_path = args.account_kinds_file.expanduser()
            info = mapping_path.stat()
            if info.st_uid != os.getuid() or info.st_mode & 0o077 or mapping_path.is_symlink():
                raise ValueError("Use an owner-only account-kind mapping file.")
            mapping, _ = read_document(mapping_path)
            selected = read_capture(args.capture.expanduser().resolve())["manifest"]["accountIds"]
            if not isinstance(mapping, dict) or set(mapping) != set(selected) or any(kind not in ("cash", "bank", "card") for kind in mapping.values()):
                raise ValueError("Map exactly the captured account selection to Cash, Bank or Card.")
        if args.account_kind:
            capture = read_capture(args.capture.expanduser().resolve())
            selected = capture["manifest"]["accountIds"]
            if len(selected) != 1:
                raise ValueError("The single account-kind option requires exactly one selected account.")
            mapping[selected[0]] = args.account_kind
        if not args.account_kind and not args.account_kinds_file and sys.stdin.isatty():
            mapping = choose_account_kinds(read_capture(args.capture.expanduser().resolve()))
        bundle = convert(args.capture, args.prepared, args.output, mapping)
        print(json.dumps({"status": "review-bundle-written", "accounts": len(bundle["accounts"]), "transactions": len(bundle["transactions"]), "deletedEntriesPreserved": len(bundle["deletedEntries"]), "attachments": len(bundle["attachments"]), "pendingAccountKinds": sum(row["kind"] is None for row in bundle["accounts"]), "destinationWrites": False}))
    except (ValueError, OSError) as error:
        print(str(error) if isinstance(error, ValueError) else "A local file operation failed.", file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
