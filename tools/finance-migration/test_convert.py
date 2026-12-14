"""Synthetic offline conversion and cross-language receiver contract fixtures."""

from contextlib import contextmanager, redirect_stdout, redirect_stderr
from decimal import Decimal, localcontext
import hashlib
import io
import json
from pathlib import Path
import shutil
import unittest
from unittest.mock import patch

import capture
import convert
import mapping
from test_capture import PDF, PNG, image, network, response, routes, reject


@contextmanager
def fixture(*, multiple=False):
    entry = {"id": "entry", "account": "selected", "amount": -12.34,
             "currency": {"code": "USD", "rate": 1}, "date": "2026-01-02",
             "category": "food", "tags": ["tag"], "images": [{"id": "receipt"}],
             "completed": False, "deleted": False, "desc": " Original receipt ", "unknown": {"precision": "preserved"}}
    images = [image()]
    if multiple:
        images.append(image("pdf", "document.pdf"))
        entry["images"] = [{"id": "pdf"}, {"id": "receipt"}]
    supplied = routes(images=images, entries=[entry, {"id": "deleted", "deleted": True}])
    supplied[("api.toshl.com", "/accounts", "0")] = response([
        {"id": "selected", "name": " Cash ", "type": "custom", "status": "active", "deleted": False,
         "currency": {"code": "USD"}, "initial_balance": 0, "balance": -12.34, "count": 1},
        {"id": "unselected", "name": "Private other account", "status": "active"}])
    supplied[("api.toshl.com", "/categories", "0")] = response([
        {"id": "food", "name": " Food ", "type": "expense", "deleted": False},
        {"id": "system", "name": "Unsorted", "type": "system", "deleted": False},
        {"id": "unused", "name": "Private unused category", "type": "income", "deleted": False}])
    supplied[("api.toshl.com", "/tags", "0")] = response([
        {"id": "tag", "name": "Cafe\u0301", "type": "expense", "category": "system", "deleted": False},
        {"id": "unused", "name": "Private unused tag", "type": "expense", "deleted": False}])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    if multiple:
        supplied[("img.toshl.com", "/originals/document.pdf", "0")] = response(PDF)
    with network(supplied) as (source, calls, log):
        capture.capture(source, "1970-01-01", "2100-12-31", "synthetic-token", lambda _: ["selected"])
        manifest_bytes = (source / "manifest.json").read_bytes()
        manifest = json.loads(manifest_bytes)
        prepared = source.parent / "prepared"
        prepared.mkdir(mode=0o700)
        (prepared / "media").mkdir(mode=0o700)
        records = []
        for row in manifest["media"]:
            shutil.copyfile(source / row["file"], prepared / row["file"])
            records.append({"attachmentId": row["attachmentId"], "sourceFile": row["file"],
                            "sourceSha256": row["sha256"], "sourceSizeBytes": row["sizeBytes"],
                            "sourceMimeType": row["mimeType"], "entryReferences": row["entryReferences"],
                            "originalFileName": row["originalFileName"], "file": row["file"],
                            "sha256": row["sha256"], "sizeBytes": row["sizeBytes"], "mimeType": row["mimeType"],
                            "decision": "unchanged-pdf" if row["mimeType"] == "application/pdf" else "original-smaller"})
        (prepared / "manifest.json").write_text(json.dumps({"format": "toshl-image-preparation-review", "version": 1,
            "status": "prepared", "sourceManifestSha256": hashlib.sha256(manifest_bytes).hexdigest(), "files": records}))
        yield source, prepared, source.parent / "bundle", calls


def synthetic_bundle():
    with fixture() as (source, prepared, output, _):
        return convert.convert(source, prepared, output)


def write_synthetic_bundle(target, native_prepare=False):
    """Emit real directory members for Finance's offline/native integration tests."""
    import struct
    import zlib
    global PNG
    original_png = PNG
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    PNG = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress((b"\0" + bytes([30, 80, 120, 255]) * 2) * 2)) + chunk(b"IEND", b"")
    try:
        with fixture(multiple=True) as (source, prepared, output, _):
            if native_prepare:
                import prepare
                prepared = source.parent / "native-prepared"
                prepare.prepare(source, prepared)
            result = convert.convert(source, prepared, output, {"selected": "cash"})
            shutil.copytree(output, target)
            return result
    finally:
        PNG = original_png


def test_exact_minor_units_do_not_use_decimal_context_rounding():
    with localcontext() as context:
        context.prec = 2
        assert mapping.minor(Decimal("90071992547409.91"), 2) == mapping.SAFE_INTEGER
        assert mapping.minor(Decimal("-12.3400"), 2) == -1234
        assert mapping.minor(Decimal("1e-2"), 2) == 1
        assert mapping.minor(Decimal("-0.00"), 2) == 0
    reject(lambda: mapping.minor(Decimal("90071992547409.92"), 2), "safe integer")
    reject(lambda: mapping.minor(Decimal("0.001"), 2), "without rounding")
    reject(lambda: mapping.minor(Decimal("1e100000"), 2), "safe integer")
    reject(lambda: mapping.minor(True, 2), "exact finite")


def test_converter_preserves_indexed_bytes_and_only_maps_selected_supporting_catalogs():
    with fixture() as (source, prepared, output, calls):
        before_calls = len(calls)
        bundle = convert.convert(source, prepared, output)
        assert len(calls) == before_calls
        assert len(bundle["transactions"]) == 1 and len(bundle["deletedEntries"]) == 1
        assert bundle["accounts"][0]["kind"] is None
        assert bundle["accounts"][0]["checkpointBalanceMinor"] == "-1234"
        assert bundle["transactions"][0]["description"] == " Original receipt "
        assert bundle["transactions"][0]["amountMinor"] == "1234"
        assert bundle["tags"][0]["name"] == "Café"
        assert {row["name"] for row in bundle["categories"]} == {"Food", "Unsorted"}
        assert bundle["attachments"][0]["file"] == bundle["attachments"][0]["originalFile"]
        assert bundle["preservationAccess"] == "importer-only"
        assert any(row == {"resource": "entries", "field": "unknown", "disposition": "preserved"} for row in bundle["coverage"])
        assert json.loads((output / "bundle.json").read_bytes()) == bundle
        for row in bundle["files"]:
            data = (output / row["path"]).read_bytes()
            assert len(data) == row["sizeBytes"] and hashlib.sha256(data).hexdigest() == row["sha256"]
            assert (output / row["path"]).stat().st_mode & 0o077 == 0
        assert (output / "source/accounts-0000.json").read_bytes() == (source / "accounts-0000.json").read_bytes()
        assert "Private other account" not in json.dumps(bundle["accounts"])
        assert "Private unused tag" not in json.dumps(bundle["tags"])
        assert output.stat().st_mode & 0o077 == 0


def test_source_digest_failure_happens_before_output_creation():
    with fixture() as (source, prepared, output, _):
        (source / "entries-0000.json").write_bytes(b"[]")
        reject(lambda: convert.convert(source, prepared, output), "recorded size and digest")
        assert not output.exists()


def test_smaller_derivative_and_unchanged_pdf_preserve_originals_and_entry_order():
    with fixture(multiple=True) as (source, prepared, output, _):
        path = prepared / "manifest.json"
        evidence = json.loads(path.read_bytes())
        row = next(row for row in evidence["files"] if row["attachmentId"] == "receipt")
        original = (source / row["sourceFile"]).read_bytes()
        # Signature-level fixture only; decoder/readability review is a separate stage.
        webp = b"RIFF\x08\x00\x00\x00WEBPtest"
        row.update(file=row["file"].removesuffix(".png") + ".webp", mimeType="image/webp",
                   sizeBytes=len(webp), sha256=hashlib.sha256(webp).hexdigest(), decision="optimized")
        (prepared / row["file"]).write_bytes(webp)
        path.write_text(json.dumps(evidence))
        bundle = convert.convert(source, prepared, output)
        assert bundle["transactions"][0]["attachmentIds"] == ["attachment:pdf", "attachment:receipt"]
        attachments = {value["id"]: value for value in bundle["attachments"]}
        receipt, pdf = attachments["attachment:receipt"], attachments["attachment:pdf"]
        assert (output / receipt["originalFile"]).read_bytes() == original
        assert (output / receipt["file"]).read_bytes() == webp
        assert pdf["file"] == pdf["originalFile"]
        assert (output / pdf["file"]).read_bytes() == PDF
        assert len([file for file in bundle["files"] if file["role"] == "prepared"]) == 1
        assert (source / row["sourceFile"]).read_bytes() == original


def test_corrupt_prepared_receipt_blocks_output():
    with fixture() as (source, prepared, output, _):
        evidence = json.loads((prepared / "manifest.json").read_bytes())
        (prepared / evidence["files"][0]["file"]).write_bytes(b"corrupt")
        reject(lambda: convert.convert(source, prepared, output), "recorded size and digest")
        assert not output.exists()


def test_preparation_is_bound_to_the_capture_and_source_receipt_identity():
    with fixture() as (source, prepared, output, _):
        path = prepared / "manifest.json"
        data = json.loads(path.read_bytes())
        data["sourceManifestSha256"] = "0" * 64
        path.write_text(json.dumps(data))
        reject(lambda: convert.convert(source, prepared, output), "different capture")
        assert not output.exists()
    with fixture() as (source, prepared, output, _):
        path = prepared / "manifest.json"
        data = json.loads(path.read_bytes())
        data["files"][0]["sourceSha256"] = "0" * 64
        path.write_text(json.dumps(data))
        reject(lambda: convert.convert(source, prepared, output), "source identity")
        assert not output.exists()


def test_converter_refuses_path_traversal_and_existing_output():
    with fixture() as (source, prepared, output, _):
        path = prepared / "manifest.json"
        data = json.loads(path.read_bytes())
        data["files"][0]["file"] = "../private.json"
        path.write_text(json.dumps(data))
        reject(lambda: convert.convert(source, prepared, output), "member path")
    with fixture() as (source, prepared, output, _):
        output.mkdir()
        reject(lambda: convert.convert(source, prepared, output), "new output directory")


def test_mapping_rejects_unqualified_financial_features_or_unreconciled_counts():
    for field, value in (("pending", True), ("transaction", {"id": "other"}), ("split", {"parent": "parent"}), ("repeat", {"id": "repeat"})):
        with fixture() as (source, _, _, _):
            capture_data = convert.read_capture(source)
            capture_data["resources"]["entries"][0][0][field] = value
            reject(lambda: mapping.map_records(capture_data["resources"], capture_data["currencies"], ["selected"], {}), "not qualified")
    with fixture() as (source, _, _, _):
        capture_data = convert.read_capture(source)
        capture_data["resources"]["accounts"][0][0]["count"] = 2
        reject(lambda: mapping.map_records(capture_data["resources"], capture_data["currencies"], ["selected"], {}), "does not reconcile")


def test_explicit_account_kind_and_wrong_currency_precision_are_checked():
    with fixture() as (source, prepared, output, _):
        assert convert.convert(source, prepared, output, {"selected": "cash"})["accounts"][0]["kind"] == "cash"
    with fixture() as (source, _, _, _):
        capture_data = convert.read_capture(source)
        capture_data["currencies"]["USD"]["precision"] = 3
        reject(lambda: mapping.map_records(capture_data["resources"], capture_data["currencies"], ["selected"], {}), "precision")


@contextmanager
def cli(source, prepared, output, *, terminal=True, answers=(), options=()):
    arguments = ["convert.py", "--capture", str(source), "--prepared", str(prepared), "--output", str(output), *options]
    stdout, stderr = io.StringIO(), io.StringIO()
    with patch.object(convert.sys, "argv", arguments), patch.object(convert.sys.stdin, "isatty", return_value=terminal), patch("builtins.input", side_effect=answers) as ask, redirect_stdout(stdout), redirect_stderr(stderr):
        yield ask, stdout, stderr


def test_interactive_conversion_asks_for_selected_account_and_rejects_empty_or_invalid_choices():
    with fixture() as (source, prepared, output, _):
        with cli(source, prepared, output, answers=["", "custom", "0", " CaSh "]) as (ask, stdout, stderr):
            convert.main()
        bundle = json.loads((output / "bundle.json").read_bytes())
        assert bundle["accounts"][0]["kind"] == "cash"
        assert json.loads(stdout.getvalue())["pendingAccountKinds"] == 0
        assert ask.call_count == 4
        prompt = ask.call_args.args[0]
        assert '"Cash"' in prompt and "USD" in prompt and "no default" in prompt
        assert "Private other account" not in prompt
        assert stderr.getvalue().count("Choose Cash, Bank or Card") == 3


def test_interactive_types_follow_selected_source_identities_even_when_names_match():
    with fixture() as (source, _, _, _):
        data = convert.read_capture(source)
        first = data["resources"]["accounts"][0][0]
        second = {**first, "id": "second", "balance": 0, "count": 0}
        data["resources"]["accounts"].append((second, {"file": "source/accounts-0000.json", "pointer": "/2"}))
        data["manifest"]["accountIds"] = ["second", "selected"]
        with patch("builtins.input", side_effect=["bank", "card"]) as ask:
            kinds = convert.choose_account_kinds(data)
        assert kinds == {"second": "bank", "selected": "card"}
        assert ask.call_count == 2
        assert "unselected" not in kinds


def test_noninteractive_conversion_never_asks_or_guesses_account_types():
    with fixture() as (source, prepared, output, _):
        with cli(source, prepared, output, terminal=False) as (ask, stdout, _):
            convert.main()
        ask.assert_not_called()
        assert json.loads(stdout.getvalue())["pendingAccountKinds"] == 1
        assert json.loads((output / "bundle.json").read_bytes())["accounts"][0]["kind"] is None


def test_explicit_cli_type_options_skip_interactive_questions():
    for use_file in (False, True):
        with fixture() as (source, prepared, output, _):
            path = source.parent / "kinds.json"
            path.write_text(json.dumps({"selected": "bank"}))
            path.chmod(0o600)
            options = ["--account-kinds-file", str(path)] if use_file else ["--account-kind", "bank"]
            with cli(source, prepared, output, options=options) as (ask, _, _):
                convert.main()
            ask.assert_not_called()
            assert json.loads((output / "bundle.json").read_bytes())["accounts"][0]["kind"] == "bank"


def test_cancelled_interactive_selection_creates_no_output():
    for error in (EOFError(), KeyboardInterrupt()):
        with fixture() as (source, prepared, output, _):
            with cli(source, prepared, output, answers=[error]) as (_, stdout, stderr):
                try:
                    convert.main()
                except SystemExit as result:
                    assert result.code == 1
                else:
                    raise AssertionError("Cancelled selection should stop conversion")
            assert not output.exists()
            assert stdout.getvalue() == ""
            assert "cancelled; no bundle was written" in stderr.getvalue()


def test_tag_context_preserves_actual_classification_and_does_not_merge_source_ids():
    with fixture() as (source, _, _, _):
        data = convert.read_capture(source)
        mapped = mapping.map_records(data["resources"], data["currencies"], ["selected"], {})
        entry, tag = mapped["transactions"][0], mapped["tags"][0]
        assert tag["categoryId"] == entry["categoryId"]
        assert tag["source"]["id"] == "tag" and entry["tagIds"] == [tag["id"]]
        assert mapped["tagCategoryNormalizations"] == 1
        assert any(category["source"]["id"] == "system" for category in mapped["categories"])
        data["resources"]["tags"][0][0]["category"] = "food"
        matching = mapping.map_records(data["resources"], data["currencies"], ["selected"], {})
        assert matching["tagCategoryNormalizations"] == 0
        assert matching["tags"][0]["id"] != tag["id"]
        assert matching["tags"][0]["source"] == tag["source"]


def load_tests(loader, standard_tests, pattern):
    functions = [value for name, value in sorted(globals().items()) if name.startswith("test_")]
    return unittest.TestSuite(unittest.FunctionTestCase(function) for function in functions)
