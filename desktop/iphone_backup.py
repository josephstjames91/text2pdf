"""Read iPhone SMS/iMessage history from a local Windows backup.

Supports Microsoft Store Apple Devices and classic iTunes backup folders.
All parsing is offline and uses only the local backup files.
"""

from __future__ import annotations

import os
import plistlib
import re
import sqlite3
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable

SMS_DB_HASH = "3d0d7e5fb2ce288813306e4d4636395e047a3d28"
ADDRESSBOOK_HASH = "31bb7ba8914766d4ba40d6dfb6113c8b614be442"

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)
NANOSECOND_THRESHOLD = 10**12

ENCRYPTION_HELP = (
    "This iPhone backup is encrypted, so Text2PDF cannot read the messages yet.\n\n"
    "To make an unencrypted backup:\n"
    "1. Open Apple Devices (Microsoft Store) or iTunes.\n"
    "2. Select your iPhone.\n"
    "3. Uncheck “Encrypt local backup”.\n"
    "4. Click Back Up Now, then click Refresh in Text2PDF."
)

PHONE_PROPERTY = 3
EMAIL_PROPERTY = 4
GROUP_CHAT_STYLE = 43


@dataclass
class BackupInfo:
    path: Path
    device_name: str
    ios_version: str
    last_backup: datetime | None
    is_encrypted: bool
    phone_number: str = ""
    encryption_help: str = ENCRYPTION_HELP

    @property
    def label(self) -> str:
        stamp = ""
        if self.last_backup:
            stamp = self.last_backup.strftime("%b %d, %Y %I:%M %p")
        bits = [self.device_name or self.path.name]
        if self.ios_version:
            bits.append(f"iOS {self.ios_version}")
        if stamp:
            bits.append(stamp)
        if self.is_encrypted:
            bits.append("Encrypted")
        return "  ·  ".join(bits)


@dataclass
class Conversation:
    chat_id: int
    display_name: str
    identifier: str
    is_group: bool
    message_count: int
    last_date: datetime | None
    participants: list[str] = field(default_factory=list)


@dataclass
class ChatMessage:
    rowid: int
    text: str
    is_from_me: bool
    sender_name: str
    timestamp: datetime
    attachments: list[str] = field(default_factory=list)
    handle: str = ""


@dataclass
class DemoThread:
    display_name: str
    identifier: str
    messages: list[ChatMessage]


def default_backup_roots() -> list[Path]:
    """Return the standard Windows iPhone backup locations."""
    roots: list[Path] = []
    userprofile = os.environ.get("USERPROFILE")
    appdata = os.environ.get("APPDATA")
    home = Path.home()

    if userprofile:
        roots.append(Path(userprofile) / "Apple" / "MobileSync" / "Backup")
    else:
        roots.append(home / "Apple" / "MobileSync" / "Backup")

    if appdata:
        roots.append(Path(appdata) / "Apple Computer" / "MobileSync" / "Backup")
    else:
        roots.append(
            home / "AppData" / "Roaming" / "Apple Computer" / "MobileSync" / "Backup"
        )
    return roots


def discover_backups(extra_roots: Iterable[Path] | None = None) -> list[BackupInfo]:
    """Scan standard locations plus any extra folders for iPhone backups."""
    roots = list(default_backup_roots())
    if extra_roots:
        roots.extend(Path(p) for p in extra_roots)

    found: list[BackupInfo] = []
    seen: set[Path] = set()
    for root in roots:
        for backup_dir in _iter_backup_dirs(root):
            resolved = backup_dir.resolve()
            if resolved in seen:
                continue
            seen.add(resolved)
            try:
                found.append(load_backup(backup_dir))
            except Exception:
                continue
    found.sort(key=lambda item: item.last_backup or datetime.min, reverse=True)
    return found


def resolve_backup_selection(path: Path) -> list[Path]:
    """Accept either a Backup parent folder or a single device backup folder."""
    path = Path(path)
    if _is_backup_dir(path):
        return [path]
    return list(_iter_backup_dirs(path))


def load_backup(path: Path) -> BackupInfo:
    path = Path(path)
    if not _is_backup_dir(path):
        nested = list(_iter_backup_dirs(path))
        if len(nested) == 1:
            path = nested[0]
        else:
            raise FileNotFoundError(f"No iPhone backup found at {path}")

    info_plist = _read_plist(path / "Info.plist")
    manifest_plist = _read_plist(path / "Manifest.plist")

    last_backup = info_plist.get("Last Backup Date") or manifest_plist.get("Date")
    if isinstance(last_backup, datetime) and last_backup.tzinfo is None:
        last_backup = last_backup.replace(tzinfo=timezone.utc).astimezone()

    is_encrypted = bool(manifest_plist.get("IsEncrypted"))
    device_name = (
        str(info_plist.get("Device Name") or info_plist.get("Display Name") or path.name)
    )
    ios_version = str(info_plist.get("Product Version") or "")
    phone_number = str(info_plist.get("Phone Number") or "")
    return BackupInfo(
        path=path,
        device_name=device_name,
        ios_version=ios_version,
        last_backup=last_backup if isinstance(last_backup, datetime) else None,
        is_encrypted=is_encrypted,
        phone_number=phone_number,
    )


def list_conversations(backup_path: Path) -> list[Conversation]:
    backup = load_backup(backup_path)
    if backup.is_encrypted:
        raise PermissionError(backup.encryption_help)

    sms_db = locate_backup_file(
        backup.path, SMS_DB_HASH, "HomeDomain", "Library/SMS/sms.db"
    )
    contacts = load_contacts(backup.path)
    conversations: list[Conversation] = []

    with _connect(sms_db) as conn:
        chats = conn.execute(
            """
            SELECT ROWID, guid, style, chat_identifier, service_name, display_name
            FROM chat
            """
        ).fetchall()
        for chat in chats:
            chat_id = int(chat["ROWID"])
            identifier = str(chat["chat_identifier"] or "")
            style = int(chat["style"] or 0)
            is_group = style == GROUP_CHAT_STYLE or identifier.startswith("chat")
            participants = _chat_participants(conn, chat_id, contacts)
            display_name = (chat["display_name"] or "").strip()
            if not display_name:
                if is_group:
                    display_name = ", ".join(participants) if participants else "Group Chat"
                else:
                    display_name = contacts.resolve(identifier) or identifier or "Unknown"

            stats = conn.execute(
                """
                SELECT COUNT(*) AS n, MAX(m.date) AS last_date
                FROM chat_message_join cmj
                JOIN message m ON m.ROWID = cmj.message_id
                WHERE cmj.chat_id = ?
                  AND IFNULL(m.associated_message_type, 0) = 0
                """,
                (chat_id,),
            ).fetchone()
            count = int(stats["n"] or 0)
            if count == 0:
                continue
            last_date = apple_timestamp_to_datetime(stats["last_date"])
            conversations.append(
                Conversation(
                    chat_id=chat_id,
                    display_name=display_name,
                    identifier=identifier,
                    is_group=is_group,
                    message_count=count,
                    last_date=last_date,
                    participants=participants,
                )
            )

    conversations.sort(
        key=lambda item: item.last_date or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    return conversations


def load_messages(
    backup_path: Path,
    chat_id: int,
    start_date: date | None = None,
    end_date: date | None = None,
) -> list[ChatMessage]:
    backup = load_backup(backup_path)
    if backup.is_encrypted:
        raise PermissionError(backup.encryption_help)

    sms_db = locate_backup_file(
        backup.path, SMS_DB_HASH, "HomeDomain", "Library/SMS/sms.db"
    )
    contacts = load_contacts(backup.path)
    conversation = next(
        (c for c in list_conversations(backup.path) if c.chat_id == chat_id), None
    )
    contact_fallback = conversation.display_name if conversation else "Contact"

    messages: list[ChatMessage] = []
    with _connect(sms_db) as conn:
        rows = conn.execute(
            """
            SELECT
                m.ROWID,
                m.text,
                m.attributedBody,
                m.date,
                m.is_from_me,
                m.handle_id,
                m.cache_has_attachments,
                m.associated_message_type,
                h.id AS handle
            FROM chat_message_join cmj
            JOIN message m ON m.ROWID = cmj.message_id
            LEFT JOIN handle h ON h.ROWID = m.handle_id
            WHERE cmj.chat_id = ?
            ORDER BY m.date ASC, m.ROWID ASC
            """,
            (chat_id,),
        ).fetchall()

        for row in rows:
            if int(row["associated_message_type"] or 0) != 0:
                continue
            timestamp = apple_timestamp_to_datetime(row["date"])
            if timestamp is None:
                continue
            local_day = timestamp.astimezone().date()
            if start_date and local_day < start_date:
                continue
            if end_date and local_day > end_date:
                continue

            attachments = _message_attachments(conn, int(row["ROWID"]))
            text = _message_text(row["text"], row["attributedBody"], attachments)
            if not text:
                continue

            is_from_me = bool(row["is_from_me"])
            handle = str(row["handle"] or "")
            if is_from_me:
                sender = "Me"
            else:
                sender = contacts.resolve(handle) or handle or contact_fallback

            messages.append(
                ChatMessage(
                    rowid=int(row["ROWID"]),
                    text=text,
                    is_from_me=is_from_me,
                    sender_name=sender,
                    timestamp=timestamp,
                    attachments=attachments,
                    handle=handle,
                )
            )
    return messages


def load_contacts(backup_path: Path) -> "ContactBook":
    book = ContactBook()
    try:
        db_path = locate_backup_file(
            Path(backup_path),
            ADDRESSBOOK_HASH,
            "HomeDomain",
            "Library/AddressBook/AddressBook.sqlitedb",
        )
    except FileNotFoundError:
        return book

    try:
        with _connect(db_path) as conn:
            people = {
                int(row["ROWID"]): _person_name(row)
                for row in conn.execute("SELECT * FROM ABPerson")
            }
            try:
                values = conn.execute(
                    "SELECT record_id, property, value FROM ABMultiValue"
                ).fetchall()
            except sqlite3.Error:
                values = []
            for row in values:
                name = people.get(int(row["record_id"] or 0))
                raw = str(row["value"] or "").strip()
                if not name or not raw:
                    continue
                prop = int(row["property"] or 0)
                if prop == EMAIL_PROPERTY or "@" in raw:
                    book.add_email(raw, name)
                else:
                    book.add_phone(raw, name)
    except sqlite3.Error:
        return book
    return book


def locate_backup_file(
    backup_path: Path, file_hash: str, domain: str, relative_path: str
) -> Path:
    backup_path = Path(backup_path)
    candidates = [
        backup_path / file_hash[:2] / file_hash,
        backup_path / file_hash,
        backup_path / domain / relative_path,
        backup_path / relative_path,
    ]
    manifest = backup_path / "Manifest.db"
    if manifest.exists():
        try:
            with _connect(manifest) as conn:
                row = conn.execute(
                    """
                    SELECT fileID FROM Files
                    WHERE fileID = ? OR (domain = ? AND relativePath = ?)
                    LIMIT 1
                    """,
                    (file_hash, domain, relative_path),
                ).fetchone()
                if row and row["fileID"]:
                    hashed = str(row["fileID"])
                    candidates.insert(0, backup_path / hashed[:2] / hashed)
                    candidates.insert(1, backup_path / hashed)
        except sqlite3.Error:
            pass

    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        f"Could not find {domain}/{relative_path} in backup {backup_path}"
    )


def apple_timestamp_to_datetime(value: int | float | None) -> datetime | None:
    if value in (None, 0, ""):
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None
    if abs(numeric) >= NANOSECOND_THRESHOLD:
        seconds = numeric / 1_000_000_000
    else:
        seconds = numeric
    try:
        utc_dt = APPLE_EPOCH + timedelta(seconds=seconds)
    except OverflowError:
        return None
    return utc_dt.astimezone()


def extract_attributed_body(blob: bytes | None) -> str | None:
    """Extract plain text from an iOS 16+ attributedBody typedstream blob."""
    if not blob:
        return None
    if isinstance(blob, memoryview):
        blob = blob.tobytes()
    if not isinstance(blob, (bytes, bytearray)):
        return None
    data = bytes(blob)

    text = _extract_via_typedstream(data)
    if text:
        return text
    text = _extract_via_nsstring_marker(data)
    if text:
        return text
    return _extract_via_plus_marker(data)


def load_demo_thread() -> DemoThread:
    """Return a built-in conversation so PDF export can be tested immediately."""
    base = datetime(2026, 12, 20, 9, 15).astimezone()
    lines = [
        (False, "Jane Doe", "Hey Joe — are we still on for dinner this week?"),
        (True, "Me", "Yes! Thursday works. Luigi's at 7?"),
        (False, "Jane Doe", "Perfect. I'll reserve a table by the window."),
        (True, "Me", "I'll bring the printed papers we talked about."),
        (False, "Jane Doe", "Thank you. Also, can you send the photos from Saturday?"),
        (True, "Me", "[Photo/Attachment: saturday-park.jpg]"),
        (False, "Jane Doe", "These are wonderful. Let's print a couple for Mom."),
        (True, "Me", "Already on it. I'll make a PDF of this thread too."),
        (False, "Jane Doe", "You're the best. See you Thursday."),
        (True, "Me", "See you then!"),
        (False, "Jane Doe", "Running five minutes late — order the garlic knots?"),
        (True, "Me", "Already ordered. Drive safe."),
    ]
    messages: list[ChatMessage] = []
    for index, (is_me, sender, text) in enumerate(lines, start=1):
        day_offset = 0 if index <= 6 else (1 if index <= 10 else 4)
        stamp = base + timedelta(days=day_offset, minutes=index * 17)
        attachments = ["saturday-park.jpg"] if "saturday-park.jpg" in text else []
        messages.append(
            ChatMessage(
                rowid=index,
                text=text,
                is_from_me=is_me,
                sender_name=sender,
                timestamp=stamp,
                attachments=attachments,
                handle="+15551234567",
            )
        )
    return DemoThread(
        display_name="Jane Doe",
        identifier="+1 (555) 123-4567",
        messages=messages,
    )


class ContactBook:
    def __init__(self) -> None:
        self._phones: dict[str, str] = {}
        self._emails: dict[str, str] = {}

    def add_phone(self, value: str, name: str) -> None:
        key = normalize_phone(value)
        if key:
            self._phones[key] = name
            if len(key) > 10:
                self._phones[key[-10:]] = name

    def add_email(self, value: str, name: str) -> None:
        self._emails[value.strip().lower()] = name

    def resolve(self, handle: str) -> str | None:
        if not handle:
            return None
        if "@" in handle:
            return self._emails.get(handle.strip().lower())
        key = normalize_phone(handle)
        if not key:
            return None
        return self._phones.get(key) or (
            self._phones.get(key[-10:]) if len(key) >= 10 else None
        )


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    if len(digits) == 11 and digits.startswith("1"):
        return digits[1:]
    return digits


def _iter_backup_dirs(root: Path) -> Iterable[Path]:
    root = Path(root)
    if not root.exists():
        return []
    if _is_backup_dir(root):
        return [root]
    found: list[Path] = []
    try:
        children = list(root.iterdir())
    except OSError:
        return []
    for child in children:
        if child.is_dir() and _is_backup_dir(child):
            found.append(child)
    return found


def _is_backup_dir(path: Path) -> bool:
    return path.is_dir() and (
        (path / "Manifest.db").exists() or (path / "Info.plist").exists()
    ) and ((path / "Manifest.plist").exists() or (path / "Info.plist").exists())


def _read_plist(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        with path.open("rb") as handle:
            data = plistlib.load(handle)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _connect(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _person_name(row: sqlite3.Row) -> str:
    keys = row.keys()
    first = str(row["First"] or "").strip() if "First" in keys else ""
    last = str(row["Last"] or "").strip() if "Last" in keys else ""
    org = str(row["Organization"] or "").strip() if "Organization" in keys else ""
    display = str(row["DisplayName"] or "").strip() if "DisplayName" in keys else ""
    name = " ".join(part for part in (first, last) if part).strip()
    return name or display or org


def _chat_participants(
    conn: sqlite3.Connection, chat_id: int, contacts: ContactBook
) -> list[str]:
    rows = conn.execute(
        """
        SELECT h.id
        FROM chat_handle_join chj
        JOIN handle h ON h.ROWID = chj.handle_id
        WHERE chj.chat_id = ?
        """,
        (chat_id,),
    ).fetchall()
    names: list[str] = []
    for row in rows:
        handle = str(row["id"] or "")
        names.append(contacts.resolve(handle) or handle)
    return names


def _message_attachments(conn: sqlite3.Connection, message_id: int) -> list[str]:
    try:
        rows = conn.execute(
            """
            SELECT a.transfer_name, a.filename
            FROM message_attachment_join maj
            JOIN attachment a ON a.ROWID = maj.attachment_id
            WHERE maj.message_id = ?
            """,
            (message_id,),
        ).fetchall()
    except sqlite3.Error:
        return []
    names: list[str] = []
    for row in rows:
        name = (row["transfer_name"] or "").strip()
        if not name:
            filename = str(row["filename"] or "").replace("\\", "/")
            name = filename.rsplit("/", 1)[-1]
        if name:
            names.append(name)
    return names


def _message_text(
    raw_text: str | None, attributed_body: bytes | None, attachments: list[str]
) -> str:
    text = (raw_text or "").strip()
    if not text:
        extracted = extract_attributed_body(attributed_body)
        text = (extracted or "").strip()
        if text and all(ch == "\ufffd" for ch in text):
            text = ""
    notes = [f"[Photo/Attachment: {name}]" for name in attachments]
    if text and notes:
        missing = [note for note in notes if note not in text]
        if missing:
            text = text + "\n" + "\n".join(missing)
    elif notes:
        text = "\n".join(notes)
    return text


def _extract_via_typedstream(data: bytes) -> str | None:
    try:
        from typedstream import Unarchiver
    except Exception:
        return None
    try:
        decoded = Unarchiver.from_data(data).decode_all()
    except Exception:
        return None
    for item in decoded:
        found = _walk_typedstream_text(item)
        if found:
            return found
    return None


def _walk_typedstream_text(obj: object, depth: int = 0) -> str | None:
    if obj is None or depth > 12:
        return None
    if isinstance(obj, str):
        stripped = obj.strip()
        return stripped or None
    value = getattr(obj, "value", None)
    if isinstance(value, str) and value.strip():
        return value
    contents = getattr(obj, "contents", None)
    if contents:
        for child in contents:
            found = _walk_typedstream_text(child, depth + 1)
            if found:
                return found
    values = getattr(obj, "values", None)
    if values:
        for child in values:
            found = _walk_typedstream_text(child, depth + 1)
            if found:
                return found
    if value is not None and value is not obj:
        return _walk_typedstream_text(value, depth + 1)
    return None


def _extract_via_nsstring_marker(data: bytes) -> str | None:
    for marker in (b"NSString", b"NSMutableString"):
        idx = data.find(marker)
        if idx < 0:
            continue
        plus = data.find(b"+", idx)
        if plus < 0:
            continue
        text = _read_typedstream_string(data, plus + 1)
        if text:
            return text
    return None


def _extract_via_plus_marker(data: bytes) -> str | None:
    idx = 0
    while True:
        plus = data.find(b"\x01+", idx)
        if plus < 0:
            plus = data.find(b"+", idx)
        if plus < 0:
            return None
        text = _read_typedstream_string(data, plus + 1)
        if text and len(text) >= 1:
            return text
        idx = plus + 1


def _read_typedstream_string(data: bytes, pos: int) -> str | None:
    if pos >= len(data):
        return None
    length_byte = data[pos]
    pos += 1
    if length_byte < 0x80:
        length = length_byte
    elif length_byte == 0x81 and pos + 2 <= len(data):
        length = int.from_bytes(data[pos : pos + 2], "little")
        pos += 2
    elif length_byte == 0x82 and pos + 3 <= len(data):
        length = int.from_bytes(data[pos : pos + 3], "little")
        pos += 3
    elif length_byte == 0x83 and pos + 4 <= len(data):
        length = int.from_bytes(data[pos : pos + 4], "little")
        pos += 4
    else:
        return None
    if length <= 0 or pos + length > len(data):
        return None
    try:
        text = data[pos : pos + length].decode("utf-8")
    except UnicodeDecodeError:
        text = data[pos : pos + length].decode("utf-8", errors="replace")
    text = text.strip("\x00").strip()
    return text or None
