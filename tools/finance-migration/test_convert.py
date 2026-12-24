"""Synthetic offline conversion and cross-language receiver contract fixtures."""

from contextlib import contextmanager, redirect_stdout, redirect_stderr
from decimal import Decimal, localcontext
import hashlib
import base64
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import capture
import backup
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
        yield source, prepared, source.parent / "import.dlf", calls


def open_backup(path):
    envelope = json.loads(Path(path).read_bytes())
    assert envelope["magic"] == "DLF-BACKUP" and envelope["version"] == 1 and envelope["protection"] == "none"
    body = base64.b64decode(envelope["payload"], validate=True)
    assert hashlib.sha256(body).hexdigest() == envelope["sha256"]
    payload = json.loads(body)
    for attachment in payload["attachments"]:
        data = base64.b64decode(attachment["data"], validate=True)
        assert len(data) == attachment["sizeBytes"] and hashlib.sha256(data).hexdigest() == attachment["sha256"]
    return payload


def rows(payload, table):
    return [{"id": record["id"], **{key: value.get("value", value.get("id")) for key, value in record["fields"].items()}}
            for record in payload["records"] if record["type"] == table]


@contextmanager
def native_fixture():
    """A complete decodable image for native preparation and browser fixtures."""
    import struct
    import zlib
    global PNG
    original_png = PNG
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    PNG = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress((b"\0" + bytes([30, 80, 120, 255]) * 2) * 2)) + chunk(b"IEND", b"")
    try:
        with fixture(multiple=True) as value:
            yield value
    finally:
        PNG = original_png


def write_synthetic_backup(target):
    """Create the actual standalone Python output consumed by Finance tests."""
    with native_fixture() as (source, prepared, output, _):
        result = convert.convert(source, prepared, output, {"selected": "cash"}, "Exact household")
        shutil.copy2(output, target)
        return result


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


def test_converter_writes_regular_backup_with_only_selected_ledger_and_receipts():
    with fixture() as (source, prepared, output, calls):
        original = (source / "entries-0000.json").read_bytes()
        before_calls = len(calls)
        result = convert.convert(source, prepared, output, {"selected": "cash"})
        payload = open_backup(output)
        assert len(calls) == before_calls
        assert result["transactions"] == 1 and result["deletedEntriesExcluded"] == 1
        assert payload["profile"] == {"id": "delightful.finance.workspace", "version": 2}
        assert payload["coverage"]["consistency"] == "quiescent-single-user"
        assert rows(payload, "accounts")[0]["kind"] == "cash"
        transaction = rows(payload, "transactions")[0]
        assert transaction["description"] == " Original receipt " and transaction["amountMinor"] == "1234"
        assert transaction["externalId"] == "toshl:entry" and transaction["source"] == "manual"
        assert rows(payload, "tags")[0]["name"] == "Café"
        assert {row["name"] for row in rows(payload, "categories")} == {"Food", "Unsorted", "Uncategorized"}
        assert len(payload["attachments"]) == 1 and payload["references"] == []
        assert base64.b64decode(payload["attachments"][0]["data"]) == PNG
        assert all(file["mediaType"] != "application/json" for file in payload["attachments"])
        assert not any(row["type"].startswith("migration") for row in payload["records"])
        assert "Private other account" not in output.read_text() and "Private unused tag" not in json.dumps(payload)
        assert output.stat().st_mode & 0o077 == 0
        assert (source / "entries-0000.json").read_bytes() == original
        assert not output.with_name(output.name + ".part").exists()


def test_backup_includes_both_finance_defaults_without_replacing_source_categories():
    for system_kinds in ([], ["expense"], ["income"], ["expense", "income"]):
        mapped = {"accounts": [{"id": "account", "name": "Cash", "kind": "cash", "currency": "USD",
                                "archived": False, "openingBalanceMinor": "0"}],
                  "categories": [{"id": "source-" + kind, "name": "Source " + kind,
                                  "kind": kind, "isSystem": True} for kind in system_kinds],
                  "tags": [], "transactions": []}
        original = json.dumps(mapped, sort_keys=True)
        payload = backup.create_backup(mapped, [], [], "Imported")
        categories = rows(payload, "categories")
        assert sorted(row["kind"] for row in categories if row["isSystem"]) == ["expense", "income"]
        for kind in system_kinds:
            assert any(row["name"] == "Source " + kind and row["kind"] == kind for row in categories)
        assert json.dumps(mapped, sort_keys=True) == original


def test_source_digest_failure_happens_before_output_creation():
    with fixture() as (source, prepared, output, _):
        (source / "entries-0000.json").write_bytes(b"[]")
        reject(lambda: convert.convert(source, prepared, output), "recorded size and digest")
        assert not output.exists()


def test_smaller_derivative_and_unchanged_pdf_are_the_only_delivered_media():
    with fixture(multiple=True) as (source, prepared, output, _):
        path = prepared / "manifest.json"
        evidence = json.loads(path.read_bytes())
        receipt = next(row for row in evidence["files"] if row["attachmentId"] == "receipt")
        original = (source / receipt["sourceFile"]).read_bytes()
        webp = b"RIFF\x08\x00\x00\x00WEBPtest"
        receipt.update(file=receipt["file"].removesuffix(".png") + ".webp", mimeType="image/webp",
                       sizeBytes=len(webp), sha256=hashlib.sha256(webp).hexdigest(), decision="optimized")
        (prepared / receipt["file"]).write_bytes(webp)
        path.write_text(json.dumps(evidence))
        convert.convert(source, prepared, output, {"selected": "cash"})
        payload = open_backup(output)
        bodies = {value["mediaType"]: base64.b64decode(value["data"]) for value in payload["attachments"]}
        assert bodies == {"application/pdf": PDF, "image/webp": webp}
        assert len(rows(payload, "transactionAttachments")) == 2
        assert (source / receipt["sourceFile"]).read_bytes() == original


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
        reject(lambda: convert.convert(source, prepared, output), "new output file")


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
        convert.convert(source, prepared, output, {"selected": "cash"})
        assert rows(open_backup(output), "accounts")[0]["kind"] == "cash"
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


def test_invalid_extensions_stop_conversion_before_input_reads_or_output_writes():
    with TemporaryDirectory() as directory:
        root = Path(directory)
        for name in ("import.dlfbackup", "import", "import.json", "import.dlf.zip", "import.DLF"):
            output = root / name
            reject(lambda: convert.convert(root / "missing-capture", root / "missing-prepared", output),
                   "output filename must end in .dlf")
        assert list(root.iterdir()) == []


def test_writer_rejects_invalid_extensions_without_publishing_or_leaving_partial_files():
    with TemporaryDirectory() as directory:
        root = Path(directory)
        for name in ("import.dlfbackup", "import", "import.json", "import.dlf.zip", "import.DLF"):
            reject(lambda: backup.write_backup(root / name, {}), "output filename must end in .dlf")
        assert list(root.iterdir()) == []


def test_cli_rejects_invalid_extensions_before_prompts_or_mapping_file_reads():
    with TemporaryDirectory() as directory:
        root = Path(directory)
        for name in ("import.dlfbackup", "import", "import.json", "import.dlf.zip", "import.DLF"):
            for terminal, options in ((True, ()), (False, ("--account-kind", "cash")),
                                      (False, ("--account-kinds-file", str(root / "missing-mapping.json")))):
                with cli(root / "missing-capture", root / "missing-prepared", root / name,
                         terminal=terminal, options=options) as (ask, stdout, stderr):
                    try:
                        convert.main()
                    except SystemExit as result:
                        assert result.code == 1
                    else:
                        raise AssertionError("An invalid output extension must stop conversion")
                    ask.assert_not_called()
                    assert stdout.getvalue() == ""
                    assert stderr.getvalue().strip() == "The output filename must end in .dlf."
        assert list(root.iterdir()) == []


def test_interactive_conversion_asks_for_selected_account_and_rejects_empty_or_invalid_choices():
    with fixture() as (source, prepared, output, _):
        with cli(source, prepared, output, answers=["", "custom", "0", " CaSh "]) as (ask, stdout, stderr):
            convert.main()
        assert rows(open_backup(output), "accounts")[0]["kind"] == "cash"
        assert json.loads(stdout.getvalue())["status"] == "backup-written"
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
        with cli(source, prepared, output, terminal=False) as (ask, stdout, stderr):
            try:
                convert.main()
            except SystemExit as result:
                assert result.code == 1
            else:
                raise AssertionError("An unresolved account type must stop backup creation")
        ask.assert_not_called()
        assert not output.exists() and stdout.getvalue() == ""
        assert "Choose Cash, Bank or Card" in stderr.getvalue()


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
            assert rows(open_backup(output), "accounts")[0]["kind"] == "bank"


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
            assert "cancelled; no backup was written" in stderr.getvalue()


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


def test_copied_standalone_directory_converts_without_the_finance_checkout():
    with native_fixture() as (source, prepared, output, _):
        tool = source.parent / "standalone-tool"
        tool.mkdir()
        for path in Path(__file__).parent.glob("*.py"):
            if not path.name.startswith("test_"):
                shutil.copy2(path, tool / path.name)
        result = subprocess.run([sys.executable, "-B", str(tool / "convert.py"),
                                 "--capture", str(source), "--prepared", str(prepared),
                                 "--output", str(output), "--account-kind", "cash"],
                                cwd=source.parent, capture_output=True, check=True)
        assert json.loads(result.stdout)["status"] == "backup-written"
        assert len(rows(open_backup(output), "transactions")) == 1
        assert not (source.parent / "apps").exists()


def test_nonzero_opening_balance_stops_before_backup_creation():
    with fixture() as (source, prepared, output, _):
        original = convert.map_records
        def nonzero(*args):
            mapped = original(*args)
            mapped["accounts"][0]["openingBalanceMinor"] = "100"
            return mapped
        with patch.object(convert, "map_records", side_effect=nonzero):
            reject(lambda: convert.convert(source, prepared, output, {"selected": "cash"}), "Nonzero opening balances")
        assert not output.exists()


def test_oversized_receipt_reports_filename_actual_size_and_limit_without_output():
    with fixture() as (source, prepared, output, _):
        with patch.object(backup, "MAX_ATTACHMENT_BYTES", len(PNG) - 1):
            try:
                convert.convert(source, prepared, output, {"selected": "cash"})
            except ValueError as error:
                assert 'Attachment “wrong.jpg”' in str(error)
                assert f'is {len(PNG)} bytes' in str(error)
                assert f'is {len(PNG) - 1} bytes' in str(error)
            else:
                raise AssertionError("Oversized receipt must stop conversion")
        assert not output.exists() and not output.with_suffix('.dlf.part').exists()


def test_backup_file_limit_is_checked_before_publication():
    with fixture() as (source, prepared, output, _):
        convert.convert(source, prepared, output, {"selected": "cash"})
        size = output.stat().st_size
        other = output.with_name('too-big.dlf')
        with patch.object(backup, "MAX_BACKUP_BYTES", size - 1):
            reject(lambda: convert.convert(source, prepared, other, {"selected": "cash"}),
                   f"the maximum file size is {size - 1} bytes")
        assert not other.exists() and not other.with_suffix('.dlf.part').exists()
        assert output.stat().st_size == size


def load_tests(loader, standard_tests, pattern):
    functions = [value for name, value in sorted(globals().items()) if name.startswith("test_")]
    return unittest.TestSuite(unittest.FunctionTestCase(function) for function in functions)
