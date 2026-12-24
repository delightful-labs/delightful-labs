"""Download Toshl originals and retain explicit entry/attachment relationships."""

from collections.abc import Callable
import hashlib
import http.client
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit


MAX_FILE_BYTES = 128 * 1024 * 1024
MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024


def deleted(record: dict[str, object]) -> bool:
    value = record.get("deleted")
    if value not in (None, False, True, 0, 1):
        raise ValueError("Unknown deletion flag in attachment capture.")
    return value in (True, 1)


def identity(record: object) -> str:
    if not isinstance(record, dict):
        raise ValueError("Expected an object with an API identity.")
    value = record.get("id")
    if not isinstance(value, str) or not value:
        raise ValueError("An entry or attachment has no usable API identity.")
    return value


def download(path: str, filename: str, directory: Path, key: str, remaining: int) -> dict[str, object]:
    parsed = urlsplit(path)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.password is not None or parsed.port not in (None, 443) or parsed.fragment):
        raise ValueError("Expected an HTTPS media address without URL credentials, a custom port or a fragment.")
    url = urlunsplit((parsed.scheme, parsed.netloc,
                     parsed.path.rstrip("/") + "/" + quote(filename, safe=""), parsed.query, ""))
    target = urlsplit(url)
    request_path = target.path + ("?" + target.query if target.query else "")
    limit = min(MAX_FILE_BYTES, remaining)
    if limit <= 0:
        raise ValueError("The capture exceeded the 2 GiB media budget.")
    connection = http.client.HTTPSConnection(parsed.hostname, timeout=60)
    temporary = directory / (key + ".part")
    try:
        # This host serves media; never forward the API Authorization header.
        connection.request("GET", request_path, headers={
            "Accept": "*/*", "User-Agent": "Delightful-Finance-Migration-Research/1",
        })
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError(f"Media download returned HTTP {response.status}; no redirect or retry was made.")
        length = response.getheader("Content-Length")
        if length is not None and (not length.isdigit() or int(length) > limit):
            raise ValueError("Invalid or excessive media length; capture remains incomplete.")
        digest = hashlib.sha256()
        size = 0
        header = b""
        with temporary.open("xb") as file:
            temporary.chmod(0o600)
            while chunk := response.read(256 * 1024):
                size += len(chunk)
                if size > limit:
                    raise ValueError("A media download exceeded the file or total capture budget.")
                header = (header + chunk)[:16]
                digest.update(chunk)
                file.write(chunk)
        if length is not None and size != int(length):
            raise ValueError("A media download was truncated; capture remains incomplete.")
        formats = (
            (b"\xff\xd8\xff", "image/jpeg", ".jpg"),
            (b"\x89PNG\r\n\x1a\n", "image/png", ".png"),
            (b"%PDF-", "application/pdf", ".pdf"),
        )
        matched = next((item for item in formats if header.startswith(item[0])), None)
        if matched is None:
            raise ValueError("Unrecognized media bytes; capture remains incomplete.")
        destination = directory / (key + matched[2])
        if destination.exists():
            raise ValueError("Refusing to replace an existing receipt file.")
        temporary.rename(destination)
        return {"file": "media/" + destination.name, "mimeType": matched[1],
                "sizeBytes": size, "sha256": digest.hexdigest()}
    finally:
        connection.close()
        temporary.unlink(missing_ok=True)


def capture_media(
    output: Path, pages: list[dict[str, object]], records: list[dict[str, object]],
    decode: Callable[[bytes], object], lookup: Callable[[str], object],
) -> bool:
    inventory: dict[str, dict[str, object]] = {}
    references: dict[str, list[dict[str, object]]] = {}
    entries = set()
    for page in pages:
        kind = page.get("resource")
        if kind not in ("images", "entries"):
            continue
        filename = page.get("file")
        if not isinstance(filename, str):
            raise ValueError("Missing metadata file in capture.")
        values = decode((output / filename).read_bytes())
        if not isinstance(values, list):
            raise ValueError("Expected an entry or attachment list.")
        for value in values:
            key = identity(value)
            if not isinstance(value, dict):
                raise ValueError("Expected an API resource object.")
            if kind == "images":
                if key in inventory:
                    raise ValueError("Attachment pagination repeated an identity; inspect source consistency.")
                inventory[key] = value
                continue
            if key in entries:
                raise ValueError("Entry pagination repeated an identity; inspect source consistency.")
            entries.add(key)
            links = value.get("images", [])
            if not isinstance(links, list):
                raise ValueError("Invalid entry attachment references.")
            for position, link in enumerate(links):
                attachment_id = identity(link)
                references.setdefault(attachment_id, []).append({
                    "entryId": key, "position": position, "entryDeleted": deleted(value),
                })

    # The global inventory cannot assign unreferenced files to selected accounts.
    for key in sorted(references):
        records.append({"attachmentId": key, "entryReferences": references.get(key, []),
                        "status": "pending"})
    directory = output / "media"
    directory.mkdir(mode=0o700)
    total = 0
    complete = True
    for index, record in enumerate(records):
        key = record["attachmentId"]
        if not isinstance(key, str):
            raise ValueError("Missing attachment identity.")
        try:
            image = inventory.get(key)
            if image is None or (not deleted(image) and not all(
                isinstance(image.get(field), str) and image.get(field)
                for field in ("path", "filename", "status")
            )):
                fetched = lookup(key)
                if not isinstance(fetched, dict) or identity(fetched) != key:
                    raise ValueError("Attachment lookup returned a different identity.")
                image = fetched
            if deleted(image):
                record["status"] = "deleted"
                if any(not ref["entryDeleted"] for ref in references.get(key, [])):
                    record["status"] = "unavailable"
                    record["reason"] = "A live entry references a deleted attachment."
                    complete = False
                continue
            if image.get("status") != "uploaded":
                record["status"] = "unavailable"
                record["reason"] = "The attachment is not in uploaded state."
                complete = False
                continue
            path, filename = image.get("path"), image.get("filename")
            if not isinstance(path, str) or not path or not isinstance(filename, str) or not filename:
                raise ValueError("Attachment lookup has no full-file path and filename.")
            record["originalFileName"] = filename
            artifact = download(path, filename, directory, hashlib.sha256(key.encode()).hexdigest(),
                                MAX_TOTAL_BYTES - total)
            size = artifact["sizeBytes"]
            if not isinstance(size, int):
                raise ValueError("Invalid downloaded byte count.")
            total += size
            record.update(artifact)
            record["status"] = "downloaded"
            print(f"Saved receipt {index + 1}/{len(records)}.")
        except BaseException:
            record["status"] = "failed"
            record["reason"] = "Capture stopped before this file completed."
            raise
    return complete
