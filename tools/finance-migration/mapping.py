"""Pure, exact Toshl mapping into Finance's vendor-neutral review bundle records."""

from datetime import date
from decimal import Decimal
import hashlib
import json
import unicodedata

from media import deleted, identity


SAFE_INTEGER = 9007199254740991
PRECISIONS = {"USD": 2, "TZS": 2}
UNQUALIFIED = ("transaction", "split", "repeat", "location", "import", "review", "settle", "pending", "reminders")


def text(value: object, *, empty: bool = False) -> str:
    if not isinstance(value, str) or (not value and not empty):
        raise ValueError("A required source text field is missing.")
    try:
        value.encode("utf-8")
    except UnicodeError:
        raise ValueError("A source text field has unsupported Unicode.") from None
    return value


def minor(value: object, precision: int) -> int:
    if type(value) is int:
        value = Decimal(value)
    if not isinstance(value, Decimal) or not value.is_finite():
        raise ValueError("A financial amount is not an exact finite number.")
    parts = value.as_tuple()
    if value.is_zero():
        return 0
    digits = "".join(str(digit) for digit in parts.digits)
    shift = parts.exponent + precision
    if shift >= 0:
        if len(digits) + shift > 16:
            raise ValueError("An amount exceeds Finance's safe integer range.")
        result = int(digits) * 10 ** shift
    else:
        places = -shift
        if places >= len(digits) or any(digit != "0" for digit in digits[-places:]):
            raise ValueError("An amount cannot be represented without rounding.")
        result = int(digits[:-places])
    if result > SAFE_INTEGER:
        raise ValueError("An amount exceeds Finance's safe integer range.")
    return -result if parts.sign else result


def mapped_key(resource: str, source_id: str) -> str:
    return resource + ":" + source_id


def map_records(resources: dict[str, list[tuple[dict, dict]]], currencies: dict,
                selected: list[str], kinds: dict[str, str]) -> dict:
    def index(resource):
        result = {}
        for record, source in resources.get(resource, []):
            key = identity(record)
            if key in result:
                raise ValueError("Source pagination repeated a record identity.")
            result[key] = (record, {"id": key, **source})
        return result

    account_index, category_index, tag_index = index("accounts"), index("categories"), index("tags")
    entry_index = index("entries")
    accounts, categories, tags, entries, tombstones = [], {}, {}, [], []
    normalized = 0

    def name(record, tag=False):
        nonlocal normalized
        original = text(record.get("name"))
        result = unicodedata.normalize("NFC", original.strip()) if tag else original.strip()
        if not result or (tag and len(result) > 64):
            raise ValueError("A source label cannot be represented by Finance.")
        normalized += result != original
        return result

    if not selected or len(set(selected)) != len(selected) or set(kinds) - set(selected):
        raise ValueError("The account mapping does not match the captured selection.")
    for key in selected:
        if key not in account_index:
            raise ValueError("A selected account is absent from source metadata.")
        record, source = account_index[key]
        if deleted(record) or record.get("status") not in ("active", "archived"):
            raise ValueError("A selected account has an unqualified source state.")
        currency_details = record.get("currency")
        if not isinstance(currency_details, dict):
            raise ValueError("A selected account has no source currency definition.")
        currency = currency_details.get("code")
        definition = currencies.get(currency) if isinstance(currency, str) else None
        precision = definition.get("precision") if isinstance(definition, dict) else None
        if currency not in PRECISIONS or type(precision) is not int or precision != PRECISIONS[currency]:
            raise ValueError("The source currency or precision is not supported by Finance.")
        kind = kinds.get(key)
        if kind is not None and kind not in ("cash", "bank", "card"):
            raise ValueError("Choose Cash, Bank or Card for each account mapping.")
        count = record.get("count")
        if type(count) is not int or not 0 <= count <= 50000:
            raise ValueError("The source account has no qualified live-entry checkpoint.")
        accounts.append({"id": mapped_key("account", key), "name": name(record), "kind": kind,
                         "currency": currency, "precision": precision, "archived": record["status"] == "archived",
                         "openingBalanceMinor": str(minor(record.get("initial_balance"), precision)),
                         "checkpointBalanceMinor": str(minor(record.get("balance"), precision)),
                         "sourceLiveEntryCount": count, "source": source})

    def category(key, kind):
        if key not in category_index:
            raise ValueError("An entry or tag references an absent category.")
        record, source = category_index[key]
        if deleted(record) or record.get("type") not in (kind, "system"):
            raise ValueError("A source category has an incompatible kind or deletion state.")
        mapped_id = mapped_key("category", kind + ":" + key)
        if mapped_id not in categories:
            categories[mapped_id] = {"id": mapped_id, "name": name(record), "kind": kind,
                                     "isSystem": record["type"] == "system", "source": source}
        return mapped_id

    def tag(key, kind, entry_category):
        if key not in tag_index:
            raise ValueError("An entry references an absent tag.")
        record, source = tag_index[key]
        if deleted(record) or record.get("type") != kind:
            raise ValueError("A source tag has an incompatible kind or deletion state.")
        mapped_id = mapped_key("tag", key)
        primary = record.get("category")
        native_category = category(primary, kind) if primary else None
        if native_category is not None and native_category != entry_category:
            # Toshl's default category does not constrain actual tag use; Finance's does.
            mapped_id = "tag-context:" + hashlib.sha256(json.dumps([key, entry_category], separators=(",", ":")).encode()).hexdigest()
            native_category = entry_category
        if mapped_id not in tags:
            tags[mapped_id] = {"id": mapped_id, "name": name(record, True), "kind": kind,
                               "categoryId": native_category, "source": source}
        return mapped_id

    by_source_account = {row["source"]["id"]: row for row in accounts}
    for key, (record, source) in entry_index.items():
        if record.get("account") not in by_source_account:
            raise ValueError("An entry is outside the selected financial accounts.")
        mapped_id = mapped_key("entry", key)
        if deleted(record):
            tombstones.append({"id": mapped_id, "source": source})
            continue
        if any(record.get(field) for field in UNQUALIFIED):
            raise ValueError("An entry contains a financial feature whose mapping is not qualified yet.")
        account = by_source_account[record["account"]]
        currency = record.get("currency")
        if not isinstance(currency, dict) or currency.get("code") != account["currency"] or type(currency.get("rate")) not in (int, Decimal) or currency.get("rate") != 1:
            raise ValueError("An entry needs an unqualified foreign-currency mapping.")
        amount = minor(record.get("amount"), account["precision"])
        original_category = category_index.get(record.get("category"))
        kind = "expense" if amount < 0 else "income" if amount > 0 else (original_category[0].get("type") if original_category else None)
        if kind not in ("expense", "income"):
            raise ValueError("A zero entry has no unambiguous financial direction.")
        booked = text(record.get("date"))
        try:
            valid_date = date.fromisoformat(booked).isoformat() == booked
        except ValueError:
            valid_date = False
        if not valid_date:
            raise ValueError("An entry has an unsupported calendar date.")
        source_tags, source_images = record.get("tags", []), record.get("images", [])
        if not isinstance(source_tags, list) or not isinstance(source_images, list) or len(source_images) > 5:
            raise ValueError("An entry has invalid attachment or tag references.")
        category_id = category(text(record.get("category")), kind)
        tag_ids = [tag(text(value), kind, category_id) for value in source_tags]
        attachment_ids = [mapped_key("attachment", identity(value)) for value in source_images]
        if len(set(tag_ids)) != len(tag_ids) or len(set(attachment_ids)) != len(attachment_ids):
            raise ValueError("An entry repeats a tag or attachment reference.")
        entry = {"id": mapped_id, "accountId": account["id"], "categoryId": category_id,
                 "tagIds": tag_ids, "attachmentIds": attachment_ids, "kind": kind,
                 "amountMinor": str(abs(amount)), "currency": account["currency"], "bookedOn": booked, "source": source}
        if "desc" in record:
            description = text(record["desc"], empty=True)
            if len(description.encode("utf-16-le")) // 2 > 3072:
                raise ValueError("An entry description exceeds its supported source bound.")
            entry["description"] = description
        entries.append(entry)

    for account in accounts:
        rows = [row for row in entries if row["accountId"] == account["id"]]
        total = int(account["openingBalanceMinor"]) + sum(int(row["amountMinor"]) * (1 if row["kind"] == "income" else -1) for row in rows)
        if len(rows) != account["sourceLiveEntryCount"] or total != int(account["checkpointBalanceMinor"]):
            raise ValueError("The selected ledger does not reconcile to its source count and balance checkpoints.")
    return {"accounts": accounts, "categories": list(categories.values()), "tags": list(tags.values()),
            "transactions": entries, "deletedEntries": tombstones, "labelNormalizations": normalized,
            "tagCategoryNormalizations": sum(row["id"].startswith("tag-context:") for row in tags.values())}
