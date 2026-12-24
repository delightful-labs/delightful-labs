"""Write Finance's existing v2 profile in a plaintext DLF v1 envelope.

This module has no Finance, Jazz, Node or third-party dependencies. Source captures
are inputs to conversion only; the backup contains ordinary ledger rows and receipts.
"""

import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import uuid


MIB = 1024 * 1024
MAX_BACKUP_BYTES = 512 * MIB
MAX_ATTACHMENT_BYTES = 50 * MIB
MAX_PAYLOAD_BYTES = 1024 * MIB
MAX_TOTAL_ATTACHMENT_BYTES = 768 * MIB
RECORD_TYPES = [
    "sourceDocuments", "organizations", "organizationMembers", "profiles", "accounts",
    "accountMemberships", "categories", "tags", "transactions", "transactionTags",
    "checks", "internalTransfers", "transactionBatches", "batchTemplates",
    "transactionAttachments", "files", "simplefinConnections", "simplefinAccountLinks",
    "simplefinSyncAttempts", "simplefinSyncAccountResults",
]
REFERENCES = {
    "organizationId": "organizations", "accountId": "accounts", "categoryId": "categories",
    "transactionId": "transactions", "tagId": "tags", "fileId": "files",
}
AUDIT_FIELDS = [
    "sourceCreatedAt", "sourceUpdatedAt", "sourceCreatedBy", "sourceUpdatedBy",
    "sourceCreatedIssuer", "sourceCreatedSubject", "sourceUpdatedIssuer", "sourceUpdatedSubject",
]


def json_bytes(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def scalar(field: str, value: object) -> dict:
    if value is None:
        return {"kind": "null"}
    if field in REFERENCES:
        return {"kind": "reference", "type": REFERENCES[field], "id": value}
    if type(value) is bool:
        return {"kind": "boolean", "value": value}
    if type(value) is int:
        return {"kind": "integer", "value": str(value)}
    if not isinstance(value, str) or len(value.encode("utf-8")) > MIB:
        raise ValueError("A ledger text field exceeds Finance's supported text bound.")
    return {"kind": "date" if field == "bookedOn" else "timestamp" if field == "archivedAt" else "text", "value": value}


def create_backup(mapped: dict, receipts: list[dict], members: list[tuple[Path, dict]], name: str) -> dict:
    name = name.strip()
    if not name or len(name.encode("utf-8")) > MIB:
        raise ValueError("Choose a nonempty workspace name within Finance's text limit.")
    if any(row["kind"] is None for row in mapped["accounts"]):
        raise ValueError("Choose Cash, Bank or Card for every selected account before creating a backup.")
    if any(row["openingBalanceMinor"] != "0" for row in mapped["accounts"]):
        raise ValueError("Nonzero opening balances need a supported Finance mapping before import.")
    captured_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    workspace_id = str(uuid.uuid4())
    identities = {row["id"]: str(uuid.uuid4()) for table in ("accounts", "categories", "tags", "transactions") for row in mapped[table]}
    records, attachments = [], []

    def row(table: str, record_id: str, **fields):
        values = {key: None for key in AUDIT_FIELDS}
        values.update(fields)
        encoded = {key: scalar(key, value) for key, value in values.items()}
        if table == "files":
            encoded["originalBytes"] = {"kind": "attachment", "id": record_id}
        records.append({"type": table, "id": record_id, "fields": encoded})

    row("organizations", workspace_id, name=name, kind="personal", defaultCurrency=mapped["accounts"][0]["currency"], ownerId=str(uuid.uuid4()))
    for value in mapped["accounts"]:
        row("accounts", identities[value["id"]], organizationId=workspace_id, name=value["name"], kind=value["kind"], currency=value["currency"], archivedAt=captured_at if value["archived"] else None)
    for value in mapped["categories"]:
        row("categories", identities[value["id"]], organizationId=workspace_id, name=value["name"], kind=value["kind"], isSystem=value["isSystem"], archivedAt=None)
    # Finance needs an active system category for each transaction kind even
    # when Toshl's selected history never referenced that kind's default.
    for kind in ("expense", "income"):
        if not any(value["isSystem"] and value["kind"] == kind for value in mapped["categories"]):
            row("categories", str(uuid.uuid4()), organizationId=workspace_id,
                name="Uncategorized", kind=kind, isSystem=True, archivedAt=None)
    for value in mapped["tags"]:
        row("tags", identities[value["id"]], organizationId=workspace_id, name=value["name"], kind=value["kind"], categoryId=identities[value["categoryId"]] if value["categoryId"] else None, archivedAt=None)
    receipt_index = {value["id"]: value for value in receipts}
    file_index = {metadata["path"]: (path, metadata) for path, metadata in members}
    for value in mapped["transactions"]:
        transaction_id = identities[value["id"]]
        row("transactions", transaction_id, organizationId=workspace_id,
            accountId=identities[value["accountId"]], categoryId=identities[value["categoryId"]],
            amountMinor=int(value["amountMinor"]), kind=value["kind"], currency=value["currency"],
            bookedOn=value["bookedOn"], description=value.get("description"), memo=None,
            paymentMethod=None, checkId=None, checkDetailsId=None, internalTransferId=None,
            source="manual", externalId="toshl:" + value["source"]["id"], batchId=None)
        for tag_id in value["tagIds"]:
            row("transactionTags", str(uuid.uuid4()), organizationId=workspace_id, transactionId=transaction_id, tagId=identities[tag_id], assigned=True)
        for receipt_id in value["attachmentIds"]:
            receipt = receipt_index[receipt_id]
            path, metadata = file_index[receipt["file"]]
            body = path.read_bytes()
            if len(body) != metadata["sizeBytes"] or hashlib.sha256(body).hexdigest() != metadata["sha256"]:
                raise ValueError("A receipt changed after input verification.")
            if len(body) > MAX_ATTACHMENT_BYTES:
                raise ValueError(f'Attachment “{receipt["originalFileName"]}” is {len(body)} bytes; the maximum attachment size is {MAX_ATTACHMENT_BYTES} bytes.')
            if not body:
                raise ValueError("An attachment is empty.")
            extension = {"image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf"}[metadata["mediaType"]]
            original_name = receipt["originalFileName"].replace("\\", "/").rsplit("/", 1)[-1] or "receipt"
            file_name = original_name.rsplit(".", 1)[0] + "." + extension
            file_id = str(uuid.uuid4())
            row("files", file_id, organizationId=workspace_id, accountId=None, transactionId=transaction_id, fileName=file_name, mimeType=metadata["mediaType"], sizeBytes=len(body))
            row("transactionAttachments", str(uuid.uuid4()), transactionId=transaction_id, fileId=file_id)
            attachments.append({"id": file_id, "fileName": file_name, "mediaType": metadata["mediaType"], "sizeBytes": len(body), "sha256": metadata["sha256"], "data": base64.b64encode(body).decode("ascii")})
    return {
        "archiveId": str(uuid.uuid4()), "profile": {"id": "delightful.finance.workspace", "version": 2},
        "source": {"applicationId": "delightful-finances", "workspaceId": workspace_id},
        "capturedAt": captured_at,
        "coverage": {"mode": "complete-supported-graph", "recordTypes": RECORD_TYPES,
                     "history": "current-data", "deletedRecords": "excluded", "consistency": "quiescent-single-user"},
        "records": sorted(records, key=lambda item: (item["type"], item["id"])),
        "references": [], "attachments": sorted(attachments, key=lambda item: item["id"]),
    }


def validate_output_extension(output: Path) -> None:
    if output.suffix != ".dlf":
        raise ValueError("The output filename must end in .dlf.")


def write_backup(output: Path, payload: dict) -> int:
    validate_output_extension(output)

    def value_count(value):
        children = value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()
        return 1 + sum(value_count(child) for child in children)

    body = json_bytes(payload)
    receipt_bytes = sum(value["sizeBytes"] for value in payload["attachments"])
    # Existing Restore retains its Finance payload. Reserve room for that and a
    # later regular backup, including conservative native audit/metadata growth.
    if (value_count(payload) > 500_000
            or len(payload["records"]) + 4 > 50_000 or len(payload["attachments"]) + 1 > 5000
            or receipt_bytes + len(body) > MAX_TOTAL_ATTACHMENT_BYTES
            or len(body) + 4 * ((len(body) + 2) // 3) + len(payload["records"]) * 16384 > MAX_PAYLOAD_BYTES):
        raise ValueError("The import exceeds Finance's backup/restore capacity.")
    envelope = json_bytes({"magic": "DLF-BACKUP", "version": 1, "protection": "none",
                           "payload": base64.b64encode(body).decode("ascii"), "sha256": hashlib.sha256(body).hexdigest()})
    if len(envelope) > MAX_BACKUP_BYTES:
        raise ValueError(f"This backup is {len(envelope)} bytes; the maximum file size is {MAX_BACKUP_BYTES} bytes.")
    temporary = output.with_name(output.name + ".part")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, "wb") as file:
            file.write(envelope)
            file.flush()
            os.fsync(file.fileno())
        os.link(temporary, output)
    finally:
        temporary.unlink()
    return len(envelope)
