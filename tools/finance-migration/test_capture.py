"""Offline contract checks using synthetic responses and private temporary files."""

from contextlib import contextmanager, redirect_stderr, redirect_stdout, ExitStack
import base64
import hashlib
import io
import json
from pathlib import Path
import ssl
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import capture
import media


TOKEN = "synthetic-token-for-offline-checks"
PNG = b"\x89PNG\r\n\x1a\nsynthetic-image"
PDF = b"%PDF-1.7\n" + b"synthetic-content\n" * 40000


def response(value=b"", status=200, headers=None):
    body = value if isinstance(value, bytes) else json.dumps(value).encode()
    supplied = {"Content-Length": str(len(body)), **(headers or {})}
    source = io.BytesIO(body)
    reads = []

    def read(amount):
        reads.append(amount)
        return source.read(amount)

    return SimpleNamespace(status=status, read=read, getheaders=lambda: list(supplied.items()),
                           getheader=lambda key: supplied.get(key), reads=reads)


def image(key="receipt", filename="wrong.jpg", **extra):
    return {"id": key, "path": "https://img.toshl.com/originals/", "filename": filename,
            "status": "uploaded", **extra}


def routes(images=None, entries=None):
    if entries is None:
        entries = ([{"id": "entry", "images": [{"id": row["id"]} for row in images]}]
                   if images else [])
    entries = [{"account": "selected", **entry} for entry in entries]
    values = {"/me": {"id": "user"}, "/currencies": {"USD": {"precision": 2}},
              "/accounts": [{"id": "selected", "name": "Checking", "status": "active"},
                            {"id": "other", "name": "Savings", "status": "archived"}],
              "/categories": [], "/tags": [],
              "/images": images or [], "/entries": entries or [],
              "/entries/locations": [], "/budgets": []}
    return {("api.toshl.com", path, "0"): response(value) for path, value in values.items()}


@contextmanager
def network(supplied):
    calls = []
    log = io.StringIO()

    def connection(host, timeout):
        state = {}

        def request(method, target, headers):
            parsed = urlsplit(target)
            page = parse_qs(parsed.query).get("page", ["0"])[0]
            calls.append((host, method, target, headers.copy()))
            key = (host, parsed.path, page)
            if key not in supplied:
                raise AssertionError(f"Unexpected synthetic request: {host} {target}")
            state["response"] = supplied[key]

        return SimpleNamespace(request=request, getresponse=lambda: state["response"], close=lambda: None)

    with TemporaryDirectory() as temporary, ExitStack() as stack:
        stack.enter_context(patch("http.client.HTTPSConnection", side_effect=connection))
        stack.enter_context(redirect_stdout(log))
        yield Path(temporary) / "capture", calls, log


def run(output):
    capture.capture(output, "1970-01-01", "2100-12-31", TOKEN, lambda accounts: ["selected"])


def manifest(output):
    return json.loads((output / "manifest.json").read_bytes())


def reject(operation, text):
    with unittest.TestCase().assertRaisesRegex(ValueError, text):
        operation()


def test_capture_preserves_raw_decimals_unknown_fields_and_pagination():
    first = b'[{"id":"one","account":"selected","amount":-9007199254740993.123456789,"unknown":{"flag":true}}]'
    second = b'[{"id":"two","account":"selected","amount":0.000000001}]'
    supplied = routes()
    supplied[("api.toshl.com", "/entries", "0")] = response(first, headers={
        "Link": '</entries?page=1>; rel="next"', "Toshl-Modified": "opaque-server-cursor"})
    supplied[("api.toshl.com", "/entries", "1")] = response(second)
    with network(supplied) as (output, calls, log):
        run(output)
        assert (output / "entries-0000.json").read_bytes() == first
        assert (output / "entries-0001.json").read_bytes() == second
        summary = manifest(output)
        assert summary["status"] == "captured"
        for row in summary["pages"]:
            data = (output / row["file"]).read_bytes()
            assert hashlib.sha256(data).hexdigest() == row["sha256"]
        assert all(method == "GET" for _, method, _, _ in calls)
        encoded = base64.b64encode((TOKEN + ":").encode())
        assert all(headers["Authorization"] == "Basic " + encoded.decode()
                   for host, _, _, headers in calls if host == "api.toshl.com")
        assert TOKEN not in log.getvalue()
        assert output.stat().st_mode & 0o777 == 0o700
        for file in output.rglob("*"):
            if file.is_file():
                assert file.stat().st_mode & 0o777 == 0o600
                assert TOKEN.encode() not in file.read_bytes()
                assert encoded not in file.read_bytes()


def test_pagination_keeps_date_and_deletion_filters():
    supplied = routes()
    supplied[("api.toshl.com", "/entries", "0")] = response([], headers={
        "Link": '</entries?page=1>; rel="next"'})
    supplied[("api.toshl.com", "/entries", "1")] = response([])
    with network(supplied) as (output, calls, log):
        run(output)
        targets = [target for _, _, target, _ in calls if urlsplit(target).path == "/entries"]
        assert len(targets) == 2
        for target in targets:
            query = parse_qs(urlsplit(target).query)
            assert query.get("from") == ["1970-01-01"]
            assert query.get("to") == ["2100-12-31"]
            assert query.get("include_deleted") == ["true"]
            assert query.get("expand") == ["false"]
            assert query.get("accounts") == ["selected"]


def test_pagination_rejects_changed_scope():
    reject(lambda: capture.next_page('</entries?page=1&from=2026-01-01>; rel="next"',
                                    capture.API + "/entries?from=1970-01-01", "/entries"),
           "changed.*filter")


def test_repeated_pagination_stops_incomplete():
    supplied = routes()
    supplied[("api.toshl.com", "/entries", "1")] = response([], headers={
        "Link": '</entries?page=1>; rel="next"'})
    supplied[("api.toshl.com", "/entries", "0")] = response([], headers={
        "Link": '</entries?page=1>; rel="next"'})
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "repeated a page")
        assert manifest(output)["status"] == "incomplete"
        assert len([c for c in calls if urlsplit(c[2]).path == "/entries"]) == 2


def test_external_pagination_cannot_receive_credentials():
    supplied = routes()
    supplied[("api.toshl.com", "/entries", "0")] = response([], headers={
        "Link": '<https://example.invalid/entries?page=1>; rel="next"'})
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "outside")
        assert {host for host, _, _, _ in calls} == {"api.toshl.com"}
        assert manifest(output)["status"] == "incomplete"


def test_api_authorization_and_throttling_stop_without_retry():
    for status in (401, 403, 429):
        supplied = routes()
        supplied[("api.toshl.com", "/me", "0")] = response(status=status)
        with network(supplied) as (output, calls, log):
            reject(lambda: run(output), f"HTTP {status}")
            assert len(calls) == 1
            assert manifest(output)["status"] == "incomplete"


def test_truncated_metadata_is_rejected_even_if_json_parses():
    supplied = routes()
    supplied[("api.toshl.com", "/me", "0")] = response(b'{}', headers={"Content-Length": "100"})
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "truncated|length")
        assert manifest(output)["status"] == "incomplete"


def test_png_wrong_extension_shared_links_and_pdf():
    supplied = routes(images=[image(), image("invoice", "invoice.pdf")], entries=[
        {"id": "first", "images": [{"id": "receipt"}, {"id": "invoice"}]},
        {"id": "second", "images": [{"id": "receipt"}]}])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    pdf = response(PDF)
    supplied[("img.toshl.com", "/originals/invoice.pdf", "0")] = pdf
    with network(supplied) as (output, calls, log):
        run(output)
        rows = {r["attachmentId"]: r for r in manifest(output)["media"]}
        assert len(list((output / "media").iterdir())) == 2
        receipt = rows["receipt"]
        assert receipt["originalFileName"] == "wrong.jpg"
        assert receipt["mimeType"] == "image/png"
        assert receipt["file"].endswith(".png")
        assert receipt["entryReferences"] == [
            {"entryId": "first", "position": 0, "entryDeleted": False},
            {"entryId": "second", "position": 0, "entryDeleted": False}]
        assert rows["invoice"]["entryReferences"] == [
            {"entryId": "first", "position": 1, "entryDeleted": False}]
        for key, data in (("receipt", PNG), ("invoice", PDF)):
            row = rows[key]
            assert (output / row["file"]).read_bytes() == data
            assert row["sha256"] == hashlib.sha256(data).hexdigest()
            assert row["sizeBytes"] == len(data)
        assert len(pdf.reads) > 2 and max(pdf.reads) == 256 * 1024
        assert all("Authorization" not in headers for host, _, _, headers in calls if host == "img.toshl.com")


def test_identical_bytes_keep_distinct_attachment_identities():
    supplied = routes(images=[image("a"), image("b", "other.jpg")])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    supplied[("img.toshl.com", "/originals/other.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log):
        run(output)
        a, b = manifest(output)["media"]
        assert a["attachmentId"] != b["attachmentId"]
        assert a["file"] != b["file"] and a["sha256"] == b["sha256"]


def test_missing_inventory_record_is_resolved_by_explicit_id():
    supplied = routes(entries=[{"id": "entry", "images": [{"id": "receipt"}]}])
    supplied[("api.toshl.com", "/images/receipt", "0")] = response(image())
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log):
        run(output)
        summary = manifest(output)
        assert summary["media"][0]["entryReferences"][0]["entryId"] == "entry"
        assert any(row["resource"].startswith("image-details-") for row in summary["pages"])


def test_deleted_tombstone_needs_no_download_but_live_reference_blocks_completion():
    for linked in (False, True):
        supplied = routes(images=[{"id": "deleted", "deleted": True}], entries=(
            [{"id": "entry", "deleted": not linked, "images": [{"id": "deleted"}]}]))
        with network(supplied) as (output, calls, log):
            if linked:
                reject(lambda: run(output), "unavailable")
            else:
                run(output)
            summary = manifest(output)
            assert summary["status"] == ("incomplete" if linked else "captured")
            assert summary["media"][0]["status"] == ("unavailable" if linked else "deleted")
            assert all(host != "img.toshl.com" for host, _, _, _ in calls)


def test_unavailable_attachment_prevents_completion():
    supplied = routes(images=[image(status="error")])
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "unavailable")
        summary = manifest(output)
        assert summary["status"] == "incomplete" and summary["mediaDownloaded"] is False
        assert summary["media"][0]["status"] == "unavailable"


def test_media_redirect_does_not_forward_token_or_follow_location():
    supplied = routes(images=[image()])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(
        status=302, headers={"Location": "https://example.invalid/file"})
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "HTTP 302")
        assert len([call for call in calls if call[0] == "img.toshl.com"]) == 1
        assert all("Authorization" not in headers for host, _, _, headers in calls if host != "api.toshl.com")
        assert not list((output / "media").iterdir())
        assert manifest(output)["media"][0]["status"] == "failed"


def test_truncated_media_removes_partial_file():
    supplied = routes(images=[image()])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(
        PNG, headers={"Content-Length": str(len(PNG) + 100)})
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "truncated")
        assert not list((output / "media").iterdir())
        assert manifest(output)["status"] == "incomplete"


def test_media_limits_leave_capture_incomplete():
    for header in ({}, {"Content-Length": str(len(PNG))}):
        supplied = routes(images=[image()])
        media_response = response(PNG, headers=header)
        if not header:
            media_response.getheader = lambda key: None
        supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = media_response
        with network(supplied) as (output, calls, log), patch.object(media, "MAX_FILE_BYTES", 4):
            reject(lambda: run(output), "excessive|budget")
            assert not list((output / "media").iterdir())
            assert manifest(output)["status"] == "incomplete"


def test_total_media_budget_keeps_completed_files_and_stops_before_exceeding_limit():
    supplied = routes(images=[image("a"), image("b", "other.jpg")])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    supplied[("img.toshl.com", "/originals/other.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log), patch.object(media, "MAX_TOTAL_BYTES", len(PNG) * 2 - 1):
        reject(lambda: run(output), "excessive|budget")
        summary = manifest(output)
        assert summary["status"] == "incomplete"
        assert [row["status"] for row in summary["media"]] == ["downloaded", "failed"]
        assert len(list((output / "media").iterdir())) == 1
        assert (output / summary["media"][0]["file"]).read_bytes() == PNG


def test_jpeg_and_attachment_order_are_retained():
    jpeg = b"\xff\xd8\xffsynthetic-jpeg"
    supplied = routes(images=[image("a"), image("b", "other.jpg")], entries=[
        {"id": "entry", "images": [{"id": "b"}, {"id": "a"}]}])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(jpeg)
    supplied[("img.toshl.com", "/originals/other.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log):
        run(output)
        a, b = manifest(output)["media"]
        assert a["mimeType"] == "image/jpeg" and a["entryReferences"][0]["position"] == 1
        assert b["mimeType"] == "image/png" and b["entryReferences"][0]["position"] == 0
        assert (output / a["file"]).read_bytes() == jpeg


def test_budget_history_is_captured_without_expanding_templates():
    supplied = routes()
    supplied[("api.toshl.com", "/budgets", "0")] = response([
        {"id": "active"}, {"id": "removed", "deleted": True}])
    supplied[("api.toshl.com", "/budgets/active/history", "0")] = response([
        {"budget_id": "active", "from": "2020-01-01", "to": "2020-01-31", "amount": 12}])
    with network(supplied) as (output, calls, log):
        run(output)
        assert (output / "budget-history-0000-0000.json").exists()
        targets = [target for _, _, target, _ in calls]
        assert all("removed/history" not in target for target in targets)
        budget_request = next(target for target in targets if urlsplit(target).path == "/budgets")
        assert parse_qs(urlsplit(budget_request).query)["expand"] == ["false"]


def test_duplicate_resource_id_and_mismatched_lookup_are_rejected():
    supplied = routes(images=[image(), image()])
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "repeated an identity")
    supplied = routes(entries=[{"id": "entry", "images": [{"id": "receipt"}]}])
    supplied[("api.toshl.com", "/images/receipt", "0")] = response(image("different"))
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "different identity")
        assert manifest(output)["status"] == "incomplete"


def test_invalid_json_and_unrecognized_media_cannot_complete():
    for value in (b'{"id":"one","id":"two"}', b'{"amount":NaN}'):
        supplied = routes()
        supplied[("api.toshl.com", "/me", "0")] = response(value)
        with network(supplied) as (output, calls, log):
            reject(lambda: run(output), "invalid JSON")
    supplied = routes(images=[image()])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(b'<html>not a receipt</html>')
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "Unrecognized media")
        assert manifest(output)["status"] == "incomplete"


def test_account_selection_filters_requests_and_downloads_only_referenced_media():
    supplied = routes(images=[image("wanted"), image("unselected", "skip.jpg")], entries=[
        {"id": "entry", "account": "selected", "images": [{"id": "wanted"}]}])
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log):
        run(output)
        summary = manifest(output)
        assert summary["accountIds"] == ["selected"]
        assert [row["attachmentId"] for row in summary["media"]] == ["wanted"]
        assert len([call for call in calls if call[0] == "img.toshl.com"]) == 1
        for host, method, target, headers in calls:
            if urlsplit(target).path in ("/entries", "/entries/locations", "/budgets"):
                assert parse_qs(urlsplit(target).query)["accounts"] == ["selected"]


def test_unselected_entry_response_is_rejected_before_media_download():
    supplied = routes(entries=[{"id": "wrong", "account": "other"}])
    with network(supplied) as (output, calls, log):
        reject(lambda: run(output), "outside the selected accounts")
        assert manifest(output)["status"] == "incomplete"
        assert all(host != "img.toshl.com" for host, _, _, _ in calls)


def test_external_transfer_is_recorded_without_fetching_unselected_companion():
    supplied = routes(entries=[{"id": "outgoing", "transaction": {
        "id": "unselected-entry", "account": "other", "amount": 12}}])
    with network(supplied) as (output, calls, log):
        run(output)
        assert manifest(output)["externalTransfers"] == [
            {"entryId": "outgoing", "otherAccountId": "other"}]
        assert "Flagged 1 transfer" in log.getvalue()
        assert all("unselected-entry" not in target for _, _, target, _ in calls)


def test_interactive_account_choice_has_no_all_accounts_default():
    accounts = [{"id": "one", "name": "Checking", "status": "active"},
                {"id": "two", "name": "Savings", "status": "archived"}]
    with redirect_stdout(io.StringIO()), patch("builtins.input", return_value="2,2"):
        assert capture.choose_accounts(accounts) == ["two"]
    for value in ("", "all", "0", "3"):
        with redirect_stdout(io.StringIO()), patch("builtins.input", return_value=value):
            reject(lambda: capture.choose_accounts(accounts), "account number")


def test_certificate_failure_gives_macos_setup_guidance_without_retry():
    error = ssl.SSLCertVerificationError(1, "synthetic issuer error")
    with network(routes()) as (output, calls, log), ExitStack() as stack:
        errors = io.StringIO()
        stack.enter_context(redirect_stderr(errors))
        stack.enter_context(patch.object(sys, "argv", ["capture.py", "--from", "1970-01-01",
                                                      "--to", "2100-12-31", "--output", str(output)]))
        stack.enter_context(patch.object(sys, "platform", "darwin"))
        stack.enter_context(patch("sys.stdin.isatty", return_value=True))
        stack.enter_context(patch("getpass.getpass", return_value=TOKEN))
        connection = stack.enter_context(patch("http.client.HTTPSConnection", side_effect=error))
        with unittest.TestCase().assertRaises(SystemExit) as stopped:
            capture.main()
        assert stopped.exception.code == 1
        assert connection.call_count == 1
        assert manifest(output)["status"] == "incomplete"
        assert "Install Certificates.command" in errors.getvalue()
        assert "Certificate verification remains enabled" in errors.getvalue()
        assert TOKEN not in errors.getvalue()


def test_media_certificate_failure_keeps_manifest_incomplete_and_removes_partial_file():
    supplied = routes(images=[image()])
    receipt = response(PNG)
    receipt.read = Mock(side_effect=ssl.SSLCertVerificationError(1, "synthetic media issuer error"))
    supplied[("img.toshl.com", "/originals/wrong.jpg", "0")] = receipt
    with network(supplied) as (output, calls, log):
        with unittest.TestCase().assertRaises(ssl.SSLCertVerificationError):
            run(output)
        summary = manifest(output)
        assert summary["status"] == "incomplete" and summary["mediaDownloaded"] is False
        assert summary["media"][0]["status"] == "failed"
        assert not list((output / "media").iterdir())


def test_api_supplied_https_cdn_host_preserves_query_without_receiving_token():
    supplied = routes(images=[image(path="https://receipts-cdn.example:443/originals/?signature=synthetic")])
    supplied[("receipts-cdn.example", "/originals/wrong.jpg", "0")] = response(PNG)
    with network(supplied) as (output, calls, log):
        run(output)
        row = manifest(output)["media"][0]
        assert (output / row["file"]).read_bytes() == PNG
        downloads = [call for call in calls if call[0] == "receipts-cdn.example"]
        assert len(downloads) == 1
        assert parse_qs(urlsplit(downloads[0][2]).query) == {"signature": ["synthetic"]}
        assert "Authorization" not in downloads[0][3]
        assert TOKEN not in log.getvalue()


def test_unsafe_media_addresses_fail_before_any_media_connection():
    for path in ("http://receipts-cdn.example/originals/", "https://user:password@receipts-cdn.example/originals/",
                 "https://receipts-cdn.example:8443/originals/", "https://receipts-cdn.example/originals/#fragment",
                 "https:///originals/"):
        supplied = routes(images=[image(path=path)])
        with network(supplied) as (output, calls, log):
            reject(lambda: run(output), "HTTPS media address")
            assert all(host == "api.toshl.com" for host, _, _, _ in calls)
            assert manifest(output)["status"] == "incomplete"


def test_private_env_file_reads_token_without_executing_shell_text():
    with TemporaryDirectory() as temporary:
        path = Path(temporary) / "toshl.env"
        path.write_text("# Private credential\nTOSHL_TOKEN='$(not-a-command)'\n")
        path.chmod(0o600)
        assert capture.read_token_file(path) == "$(not-a-command)"


def test_env_file_rejects_broad_permissions_and_malformed_contents():
    with TemporaryDirectory() as temporary:
        path = Path(temporary) / "toshl.env"
        path.write_text("TOSHL_TOKEN=" + TOKEN + "\n")
        path.chmod(0o644)
        reject(lambda: capture.read_token_file(path), "owner-only")
        path.chmod(0o600)
        for value in ("TOSHL_TOKEN=\n", "OTHER_TOKEN=value\n", "TOSHL_TOKEN=a\nTOSHL_TOKEN=b\n",
                      "TOSHL_TOKEN='unterminated\n", "TOSHL_TOKEN='two words'\n", "TOSHL_TOKEN='a:b'\n"):
            path.write_text(value)
            with unittest.TestCase().assertRaises(ValueError) as rejected:
                capture.read_token_file(path)
            assert TOKEN not in str(rejected.exception)


def test_cli_env_file_avoids_password_prompt_and_excludes_token_from_capture():
    with network(routes()) as (output, calls, log), ExitStack() as stack:
        path = output.parent / "toshl.env"
        path.write_text("TOSHL_TOKEN=" + TOKEN + "\n")
        path.chmod(0o600)
        stack.enter_context(patch.object(sys, "argv", ["capture.py", "--from", "1970-01-01", "--to", "2100-12-31",
                                                      "--output", str(output), "--env-file", str(path)]))
        stack.enter_context(patch("sys.stdin.isatty", return_value=True))
        prompt = stack.enter_context(patch("getpass.getpass", side_effect=AssertionError("No hidden prompt expected")))
        stack.enter_context(patch("builtins.input", return_value="1"))
        capture.main()
        assert prompt.call_count == 0
        assert manifest(output)["status"] == "captured"
        assert TOKEN not in log.getvalue()
        for saved in output.rglob("*"):
            if saved.is_file():
                assert TOKEN.encode() not in saved.read_bytes()


def load_tests(loader, standard_tests, pattern):
    functions = [value for name, value in sorted(globals().items()) if name.startswith("test_")]
    return unittest.TestSuite(unittest.FunctionTestCase(function) for function in functions)
