#!/usr/bin/env python3
"""Capture Toshl records and full receipt files locally; never write to Toshl."""

import argparse
import base64
from datetime import date, datetime, timezone
from decimal import Decimal
import getpass
import hashlib
import http.client
import json
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, quote, urlencode, urljoin, urlsplit

from media import capture_media


API = "https://api.toshl.com"
MAX_RESPONSE = 32 * 1024 * 1024


def calendar_date(value: str) -> str:
    try:
        if date.fromisoformat(value).isoformat() != value:
            raise ValueError()
    except ValueError:
        raise argparse.ArgumentTypeError("Use YYYY-MM-DD.") from None
    return value


def timestamp() -> str:
    return datetime.now(timezone.utc).isoformat()


def read_json(body: bytes) -> object:
    def unique_fields(pairs: list[tuple[str, object]]) -> dict[str, object]:
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate JSON field.")
            result[key] = value
        return result

    def invalid_constant(value: str) -> None:
        raise ValueError("Invalid JSON number.")

    try:
        return json.loads(
            body.decode("utf-8-sig"), parse_float=Decimal,
            parse_constant=invalid_constant, object_pairs_hook=unique_fields,
        )
    except (ValueError, UnicodeError):
        raise ValueError("The API returned invalid JSON; capture remains incomplete.") from None


def request(url: str, authorization: str) -> tuple[bytes, dict[str, str]]:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc != "api.toshl.com" or parsed.fragment:
        raise ValueError("Refusing an API link outside https://api.toshl.com.")
    connection = http.client.HTTPSConnection("api.toshl.com", timeout=60)
    try:
        path = parsed.path + ("?" + parsed.query if parsed.query else "")
        connection.request("GET", path, headers={
            "Authorization": authorization,
            "Accept": "application/vnd.toshl+json; version=1, application/json",
            "User-Agent": "Delightful-Finance-Migration-Research/1",
        })
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError(
                f"Toshl returned HTTP {response.status}. No retry was made; "
                "check token permissions or rate limits before starting a fresh capture."
            )
        headers = {name.lower(): value for name, value in response.getheaders()}
        length = headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > MAX_RESPONSE):
            raise ValueError("Invalid or excessive metadata response length.")
        body = response.read(MAX_RESPONSE + 1)
        if len(body) > MAX_RESPONSE:
            raise ValueError("An API response exceeded the 32 MiB capture limit.")
        if length is not None and len(body) != int(length):
            raise ValueError("A metadata response was truncated; capture remains incomplete.")
        return body, headers
    finally:
        connection.close()


def next_page(link: str, current: str, endpoint: str) -> str | None:
    matches = re.findall(r'<([^>]+)>\s*;\s*rel="([^"]+)"', link)
    next_links = [target for target, relations in matches if "next" in relations.split()]
    if not next_links:
        # Refuse ambiguous Link syntax rather than silently omit later pages.
        if link and (not matches or re.search(r'\bnext\b', link)):
            raise ValueError("Unrecognized pagination header; inspect before continuing.")
        return None
    if len(next_links) != 1:
        raise ValueError("Ambiguous pagination header.")
    target = urljoin(current, next_links[0])
    parsed = urlsplit(target)
    if parsed.path != endpoint:
        raise ValueError("Pagination changed the requested resource.")
    parameters = dict(parse_qsl(parsed.query, keep_blank_values=True))
    for name, value in parse_qsl(urlsplit(current).query, keep_blank_values=True):
        if name != "page":
            if name in parameters and parameters[name] != value:
                raise ValueError("Pagination changed the request filters.")
            parameters[name] = value
    return parsed._replace(query=urlencode(parameters)).geturl()


def capture(output: Path, start: str, end: str, token: str) -> None:
    authorization = "Basic " + base64.b64encode((token + ":").encode()).decode("ascii")
    output.mkdir(mode=0o700)
    manifest: dict[str, object] = {
        "format": "delightful-finance-toshl-research", "version": 2,
        "status": "incomplete", "startedAt": timestamp(),
        "entryDateRange": {"from": start, "to": end},
        "coverage": "Requested API records and media; source completeness and consistency unverified.",
        "mediaDownloaded": False, "pages": [],
    }
    pages: list[dict[str, object]] = []
    manifest["pages"] = pages
    media: list[dict[str, object]] = []
    manifest["media"] = media

    def save_manifest() -> None:
        path = output / "manifest.json"
        with path.open("w", encoding="utf-8") as file:
            path.chmod(0o600)
            json.dump(manifest, file, indent=2, ensure_ascii=False)
            file.write("\n")

    def resource(name: str, endpoint: str, params: dict[str, str], shape: str) -> object:
        query = urlencode(params)
        url = API + endpoint + ("?" + query if query else "")
        seen = set()
        rows: list[object] = []
        result: object = None
        page = 0
        while url:
            if url in seen:
                raise ValueError("Pagination repeated a page; capture remains incomplete.")
            seen.add(url)
            body, headers = request(url, authorization)
            value = read_json(body)
            result = value
            if (shape == "list" and not isinstance(value, list)) or (
                shape == "object" and not isinstance(value, dict)
            ):
                raise ValueError("Unexpected API response shape; capture remains incomplete.")
            filename = f"{name}-{page:04d}.json"
            with (output / filename).open("xb") as file:
                (output / filename).chmod(0o600)
                file.write(body)  # Preserve original numeric lexemes and unknown fields.
            count = len(value) if isinstance(value, (list, dict)) else 0
            pages.append({
                "resource": name, "request": urlsplit(url).path + "?" + urlsplit(url).query,
                "file": filename, "sizeBytes": len(body),
                "sha256": hashlib.sha256(body).hexdigest(), "items": count,
                "headers": {key: headers[key] for key in (
                    "toshl-modified", "etag", "link", "x-ratelimit-limit", "x-ratelimit-remaining"
                ) if key in headers},
            })
            save_manifest()
            print(f"Saved {name}, page {page}: {count} items.")
            if name == "budgets" and isinstance(value, list):
                rows.extend(value)
            url = next_page(headers.get("link", ""), url, endpoint)
            page += 1
        return rows if shape == "list" else result

    def lookup_image(identity: str) -> object:
        key = hashlib.sha256(identity.encode()).hexdigest()
        return resource("image-details-" + key, "/images/" + quote(identity, safe=""), {}, "object")

    save_manifest()
    all_rows = {"include_deleted": "true", "per_page": "500"}
    dates = {"from": start, "to": end, "expand": "false"}
    try:
        resource("me", "/me", {}, "object")
        resource("currencies", "/currencies", {}, "object")
        for name in ("accounts", "categories", "tags", "images"):
            resource(name, "/" + name, all_rows, "list")
        resource("entries", "/entries", {**all_rows, **dates}, "list")
        resource("locations", "/entries/locations", {
            "include_unused": "true", "per_page": "500"
        }, "list")
        budgets = resource("budgets", "/budgets", {**all_rows, **dates}, "list")
        if not isinstance(budgets, list):
            raise ValueError("Expected a budget list.")
        ids = set()
        for budget in budgets:
            if isinstance(budget, dict) and not budget.get("deleted"):
                identity = budget.get("id")
                if not isinstance(identity, str) or not identity:
                    raise ValueError("A budget has no usable ID for history capture.")
                ids.add(identity)
        for index, identity in enumerate(sorted(ids)):
            resource(f"budget-history-{index:04d}", "/budgets/" + quote(identity, safe="") + "/history", {
                "from": start, "to": end, "per_page": "500"
            }, "list")
        if not capture_media(output, pages, media, read_json, lookup_image):
            raise ValueError("Some attachments are unavailable; inspect the media manifest before a fresh capture.")
        manifest["mediaDownloaded"] = True
        manifest["status"] = "captured"
        manifest["finishedAt"] = timestamp()
        save_manifest()
        print("Records and receipts captured. Source coverage still needs inspection; no Finance data changed.")
    except BaseException:
        manifest["status"] = "incomplete"
        save_manifest()
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from", dest="start", required=True, type=calendar_date)
    parser.add_argument("--to", dest="end", required=True, type=calendar_date)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    output = args.output.expanduser().resolve()
    if args.start > args.end:
        parser.error("The start date must be on or before the end date.")
    if output.exists():
        parser.error("Choose a new output directory; existing captures are never overwritten.")
    if output.is_relative_to(Path(__file__).resolve().parents[2]):
        parser.error("Save private capture data outside the repository.")
    if not output.parent.is_dir():
        parser.error("The output directory's parent must already exist.")
    if not sys.stdin.isatty():
        parser.error("Run in an interactive terminal for the hidden token prompt.")
    token = getpass.getpass("Toshl read-only personal token (hidden): ")
    if not token or any(character in token for character in "\r\n:"):
        parser.error("A valid personal token is required.")
    try:
        capture(output, args.start, args.end, token)
    except (ValueError, OSError, http.client.HTTPException) as error:
        # Never expose response bodies, request headers or the token in errors.
        message = str(error) if isinstance(error, ValueError) else "Network or file operation failed."
        print(message, file=sys.stderr)
        print("Capture incomplete. Inspect it or start again in a new directory.", file=sys.stderr)
        raise SystemExit(1) from None
    except KeyboardInterrupt:
        print("Capture stopped; it cannot be resumed. Use a new directory next time.", file=sys.stderr)
        raise SystemExit(130) from None


if __name__ == "__main__":
    main()
