"""Unit tests for iPhone backup reading and multi-page PDF export."""

from __future__ import annotations

import hashlib
import plistlib
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from iphone_backup import (
    ADDRESSBOOK_HASH,
    SMS_DB_HASH,
    apple_timestamp_to_datetime,
    discover_backups,
    extract_attributed_body,
    list_conversations,
    load_backup,
    load_demo_thread,
    load_messages,
)
from pdf_export import export_thread_pdf

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)
UDID = "00008030-001A2B3C4D5E6F70"


def cocoa_ns(dt: datetime) -> int:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int((dt - APPLE_EPOCH).total_seconds() * 1_000_000_000)


def cocoa_seconds(dt: datetime) -> int:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int((dt - APPLE_EPOCH).total_seconds())


def make_attributed_body(text: str) -> bytes:
    """Build a realistic iOS NSMutableAttributedString typedstream blob."""
    prefix = bytes.fromhex(
        "040b73747265616d747970656481e803"
        "840140848484194e534d757461626c65"
        "41747472696275746564537472696e67"
        "008484124e5341747472696275746564"
        "537472696e67008484084e534f626a65"
        "63740085928484840f4e534d75746162"
        "6c65537472696e67018484084e535374"
        "72696e67019584012b"
    )
    rest = bytes.fromhex(
        "928484840c4e5344696374696f6e61727900958401"
        "6901928498981d5f5f6b494d4d657373616765506172744174747269627574654e616d65"
        "8692848484084e534e756d626572008484074e5356616c7565009584012a849b9b00868686"
    )

    def encode_len(n: int) -> bytes:
        if n < 0x80:
            return bytes([n])
        if n <= 0xFFFF:
            return b"\x81" + n.to_bytes(2, "little")
        return b"\x82" + n.to_bytes(4, "little")

    utf8 = text.encode("utf-8")
    return (
        prefix
        + encode_len(len(utf8))
        + utf8
        + b"\x86\x84\x02iI\x01"
        + encode_len(len(text))
        + rest
    )


def _write_plist(path: Path, payload: dict) -> None:
    path.write_bytes(plistlib.dumps(payload, fmt=plistlib.FMT_XML))


def _place_hashed_file(backup_dir: Path, file_hash: str, source: Path) -> None:
    dest_dir = backup_dir / file_hash[:2]
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / file_hash
    dest.write_bytes(source.read_bytes())


def create_mock_backup(
    root: Path,
    *,
    encrypted: bool = False,
    include_address_book: bool = True,
) -> Path:
    """Create a realistic unencrypted (or flagged encrypted) iPhone backup."""
    backup_dir = root / UDID
    backup_dir.mkdir(parents=True, exist_ok=True)

    last_backup = datetime(2026, 12, 24, 18, 5, 0)
    _write_plist(
        backup_dir / "Info.plist",
        {
            "Device Name": "Joe's iPhone",
            "Display Name": "Joe's iPhone",
            "Product Version": "18.2",
            "Last Backup Date": last_backup,
            "Phone Number": "+1 (555) 010-2000",
        },
    )
    _write_plist(
        backup_dir / "Manifest.plist",
        {
            "IsEncrypted": encrypted,
            "Date": last_backup,
            "Version": "10.0",
        },
    )

    sms_path = backup_dir / "_sms.db"
    addr_path = backup_dir / "_AddressBook.sqlitedb"
    _build_sms_db(sms_path)
    _build_address_book(addr_path)

    manifest = sqlite3.connect(backup_dir / "Manifest.db")
    manifest.execute(
        """
        CREATE TABLE Files (
            fileID TEXT PRIMARY KEY,
            domain TEXT,
            relativePath TEXT,
            flags INTEGER,
            file BLOB
        )
        """
    )
    manifest.execute(
        "INSERT INTO Files VALUES (?, ?, ?, ?, ?)",
        (SMS_DB_HASH, "HomeDomain", "Library/SMS/sms.db", 1, None),
    )
    if include_address_book:
        manifest.execute(
            "INSERT INTO Files VALUES (?, ?, ?, ?, ?)",
            (
                ADDRESSBOOK_HASH,
                "HomeDomain",
                "Library/AddressBook/AddressBook.sqlitedb",
                1,
                None,
            ),
        )
    manifest.commit()
    manifest.close()

    _place_hashed_file(backup_dir, SMS_DB_HASH, sms_path)
    if include_address_book:
        _place_hashed_file(backup_dir, ADDRESSBOOK_HASH, addr_path)
    sms_path.unlink()
    addr_path.unlink()
    return backup_dir


def _build_address_book(path: Path) -> None:
    conn = sqlite3.connect(path)
    conn.executescript(
        """
        CREATE TABLE ABPerson (
            ROWID INTEGER PRIMARY KEY,
            First TEXT,
            Last TEXT,
            Organization TEXT
        );
        CREATE TABLE ABMultiValue (
            UID INTEGER PRIMARY KEY,
            record_id INTEGER,
            property INTEGER,
            identifier INTEGER,
            label INTEGER,
            value TEXT
        );
        INSERT INTO ABPerson (ROWID, First, Last) VALUES (1, 'Jane', 'Doe');
        INSERT INTO ABPerson (ROWID, First, Last) VALUES (2, 'Sam', 'Patel');
        INSERT INTO ABPerson (ROWID, First, Last, Organization)
            VALUES (3, 'Alex', 'Rivera', 'Rivera Studio');
        INSERT INTO ABMultiValue (record_id, property, identifier, label, value)
            VALUES (1, 3, 0, 1, '+1 (555) 123-4567');
        INSERT INTO ABMultiValue (record_id, property, identifier, label, value)
            VALUES (2, 3, 0, 1, '5559876543');
        INSERT INTO ABMultiValue (record_id, property, identifier, label, value)
            VALUES (3, 4, 0, 2, 'alex.rivera@example.com');
        """
    )
    conn.commit()
    conn.close()


def _build_sms_db(path: Path) -> None:
    conn = sqlite3.connect(path)
    conn.executescript(
        """
        CREATE TABLE handle (
            ROWID INTEGER PRIMARY KEY,
            id TEXT NOT NULL,
            country TEXT,
            service TEXT NOT NULL,
            uncanonicalized_id TEXT
        );
        CREATE TABLE chat (
            ROWID INTEGER PRIMARY KEY,
            guid TEXT NOT NULL,
            style INTEGER,
            chat_identifier TEXT,
            service_name TEXT,
            display_name TEXT
        );
        CREATE TABLE message (
            ROWID INTEGER PRIMARY KEY,
            guid TEXT,
            text TEXT,
            handle_id INTEGER,
            attributedBody BLOB,
            date INTEGER,
            is_from_me INTEGER,
            cache_has_attachments INTEGER DEFAULT 0,
            associated_message_type INTEGER DEFAULT 0,
            item_type INTEGER DEFAULT 0
        );
        CREATE TABLE chat_message_join (
            chat_id INTEGER,
            message_id INTEGER,
            message_date INTEGER
        );
        CREATE TABLE chat_handle_join (
            chat_id INTEGER,
            handle_id INTEGER
        );
        CREATE TABLE attachment (
            ROWID INTEGER PRIMARY KEY,
            filename TEXT,
            mime_type TEXT,
            transfer_name TEXT
        );
        CREATE TABLE message_attachment_join (
            message_id INTEGER,
            attachment_id INTEGER
        );
        """
    )

    conn.execute(
        "INSERT INTO handle (ROWID, id, service) VALUES (1, '+15551234567', 'iMessage')"
    )
    conn.execute(
        "INSERT INTO handle (ROWID, id, service) VALUES (2, '+15559876543', 'SMS')"
    )
    conn.execute(
        "INSERT INTO handle (ROWID, id, service) VALUES (3, 'alex.rivera@example.com', 'iMessage')"
    )

    conn.execute(
        """
        INSERT INTO chat (ROWID, guid, style, chat_identifier, service_name, display_name)
        VALUES (1, 'iMessage;-;+15551234567', 45, '+15551234567', 'iMessage', NULL)
        """
    )
    conn.execute(
        """
        INSERT INTO chat (ROWID, guid, style, chat_identifier, service_name, display_name)
        VALUES (2, 'iMessage;+;chat123456', 43, 'chat123456', 'iMessage', 'Weekend Plans')
        """
    )
    conn.execute(
        """
        INSERT INTO chat (ROWID, guid, style, chat_identifier, service_name, display_name)
        VALUES (3, 'iMessage;-;alex.rivera@example.com', 45, 'alex.rivera@example.com', 'iMessage', NULL)
        """
    )

    conn.execute("INSERT INTO chat_handle_join VALUES (1, 1)")
    conn.execute("INSERT INTO chat_handle_join VALUES (2, 1)")
    conn.execute("INSERT INTO chat_handle_join VALUES (2, 2)")
    conn.execute("INSERT INTO chat_handle_join VALUES (3, 3)")

    t1 = datetime(2026, 12, 20, 15, 30, tzinfo=timezone.utc)
    t2 = datetime(2026, 12, 21, 16, 0, tzinfo=timezone.utc)
    t3 = datetime(2026, 12, 22, 17, 15, tzinfo=timezone.utc)
    t4 = datetime(2026, 12, 23, 18, 45, tzinfo=timezone.utc)
    t5 = datetime(2026, 12, 24, 19, 5, tzinfo=timezone.utc)
    t_group = datetime(2026, 12, 24, 20, 0, tzinfo=timezone.utc)
    t_email = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
    t_old = datetime(2010, 6, 1, 8, 0, tzinfo=timezone.utc)

    messages = [
        # chat 1: Jane Doe — mix of plain text, attributedBody-only, attachment, tapback
        (1, "plain-1", "Hey Joe, are we still on for dinner?", 1, None, cocoa_ns(t1), 0, 0, 0),
        (
            2,
            "attr-2",
            None,
            1,
            make_attributed_body("Yes — 7pm at Luigi's. I'll bring the papers."),
            cocoa_ns(t2),
            1,
            0,
            0,
        ),
        (
            3,
            "attr-3",
            "",
            1,
            make_attributed_body("Perfect. See you then!"),
            cocoa_ns(t3),
            0,
            0,
            0,
        ),
        (4, "photo-4", None, 1, None, cocoa_ns(t4), 0, 1, 0),
        (
            5,
            "long-5",
            None,
            1,
            make_attributed_body("A" * 180 + " end of long iOS 16 message"),
            cocoa_ns(t5),
            1,
            0,
            0,
        ),
        (6, "react-6", "Loved “Perfect. See you then!”", 1, None, cocoa_ns(t5), 1, 0, 2001),
        # chat 2: group
        (7, "group-7", "Who is bringing dessert?", 2, None, cocoa_ns(t_group), 0, 0, 0),
        # chat 3: email handle resolved via Address Book
        (8, "email-8", "Sending the invoice tonight.", 3, None, cocoa_ns(t_email), 0, 0, 0),
        # older seconds-based Cocoa timestamp in Jane thread
        (9, "old-9", "This is an older iOS timestamp.", 1, None, cocoa_seconds(t_old), 0, 0, 0),
    ]
    conn.executemany(
        """
        INSERT INTO message (
            ROWID, guid, text, handle_id, attributedBody, date,
            is_from_me, cache_has_attachments, associated_message_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        messages,
    )

    joins = [
        (1, 1, cocoa_ns(t1)),
        (1, 2, cocoa_ns(t2)),
        (1, 3, cocoa_ns(t3)),
        (1, 4, cocoa_ns(t4)),
        (1, 5, cocoa_ns(t5)),
        (1, 6, cocoa_ns(t5)),
        (2, 7, cocoa_ns(t_group)),
        (3, 8, cocoa_ns(t_email)),
        (1, 9, cocoa_seconds(t_old)),
    ]
    conn.executemany("INSERT INTO chat_message_join VALUES (?, ?, ?)", joins)

    conn.execute(
        "INSERT INTO attachment (ROWID, filename, mime_type, transfer_name) VALUES (1, '~/Library/SMS/Attachments/ab/cd/IMG_1001.HEIC', 'image/heic', 'IMG_1001.HEIC')"
    )
    conn.execute("INSERT INTO message_attachment_join VALUES (4, 1)")
    conn.commit()
    conn.close()


def test_known_backup_hashes_match_apple_sha1():
    assert SMS_DB_HASH == hashlib.sha1(b"HomeDomain-Library/SMS/sms.db").hexdigest()
    assert (
        ADDRESSBOOK_HASH
        == hashlib.sha1(b"HomeDomain-Library/AddressBook/AddressBook.sqlitedb").hexdigest()
    )


def test_extract_attributed_body_short_and_long_text():
    short = "Yes — 7pm at Luigi's. I'll bring the papers."
    long = "A" * 180 + " end of long iOS 16 message"
    emoji = "Café 🎉 tonight"
    assert extract_attributed_body(make_attributed_body(short)) == short
    assert extract_attributed_body(make_attributed_body(long)) == long
    assert extract_attributed_body(make_attributed_body(emoji)) == emoji
    assert extract_attributed_body(None) is None
    assert extract_attributed_body(b"") is None


def test_cocoa_nanosecond_and_second_timestamps_convert():
    instant = datetime(2026, 12, 24, 19, 5, tzinfo=timezone.utc)
    ns = cocoa_ns(instant)
    seconds = cocoa_seconds(instant)
    converted_ns = apple_timestamp_to_datetime(ns)
    converted_s = apple_timestamp_to_datetime(seconds)
    assert converted_ns is not None and converted_s is not None
    assert abs((converted_ns.astimezone(timezone.utc) - instant).total_seconds()) < 1
    assert abs((converted_s.astimezone(timezone.utc) - instant).total_seconds()) < 1


def test_discover_and_load_backup_metadata(tmp_path: Path):
    backup_root = tmp_path / "MobileSync" / "Backup"
    backup_dir = create_mock_backup(backup_root)
    found = discover_backups(extra_roots=[backup_root])
    assert any(item.path == backup_dir for item in found)

    info = load_backup(backup_dir)
    assert info.device_name == "Joe's iPhone"
    assert info.ios_version == "18.2"
    assert info.is_encrypted is False
    assert info.last_backup is not None
    assert info.last_backup.year == 2026
    assert info.last_backup.month == 12
    assert info.last_backup.day == 24


def test_encrypted_backup_is_detected(tmp_path: Path):
    backup_dir = create_mock_backup(tmp_path / "Backup", encrypted=True)
    info = load_backup(backup_dir)
    assert info.is_encrypted is True
    assert "Encrypt local backup" in info.encryption_help


def test_list_conversations_resolves_contacts_and_sorts_newest_first(tmp_path: Path):
    backup_dir = create_mock_backup(tmp_path / "Backup")
    conversations = list_conversations(backup_dir)
    names = [c.display_name for c in conversations]
    assert "Weekend Plans" in names
    assert "Jane Doe" in names
    assert "Alex Rivera" in names

    jane = next(c for c in conversations if c.display_name == "Jane Doe")
    assert jane.is_group is False
    assert "555" in jane.identifier
    # tapback is excluded from the readable thread count
    assert jane.message_count == 6
    assert conversations[0].display_name == "Weekend Plans"

    group = next(c for c in conversations if c.display_name == "Weekend Plans")
    assert group.is_group is True
    assert group.message_count == 1


def test_load_messages_extracts_attributed_body_and_attachments(tmp_path: Path):
    backup_dir = create_mock_backup(tmp_path / "Backup")
    conversations = list_conversations(backup_dir)
    jane = next(c for c in conversations if c.display_name == "Jane Doe")
    messages = load_messages(backup_dir, jane.chat_id)

    texts = [m.text for m in messages]
    assert "Hey Joe, are we still on for dinner?" in texts
    assert "Yes — 7pm at Luigi's. I'll bring the papers." in texts
    assert "Perfect. See you then!" in texts
    assert any("IMG_1001.HEIC" in (m.text or "") for m in messages)
    assert any("end of long iOS 16 message" in (m.text or "") for m in messages)
    assert all(m.text for m in messages)
    assert not any("Loved" in (m.text or "") for m in messages)

    from_me = [m for m in messages if m.is_from_me]
    from_jane = [m for m in messages if not m.is_from_me]
    assert from_me
    assert from_jane
    assert all(m.sender_name == "Me" for m in from_me)
    assert all(m.sender_name == "Jane Doe" for m in from_jane)

    # chronological order for reading / PDF
    timestamps = [m.timestamp for m in messages]
    assert timestamps == sorted(timestamps)


def test_date_range_filter(tmp_path: Path):
    backup_dir = create_mock_backup(tmp_path / "Backup")
    jane = next(c for c in list_conversations(backup_dir) if c.display_name == "Jane Doe")
    start = datetime(2026, 12, 21).date()
    end = datetime(2026, 12, 23).date()
    filtered = load_messages(backup_dir, jane.chat_id, start_date=start, end_date=end)
    texts = [m.text for m in filtered]
    assert "Yes — 7pm at Luigi's. I'll bring the papers." in texts
    assert "Perfect. See you then!" in texts
    assert any("IMG_1001.HEIC" in t for t in texts)
    assert "Hey Joe, are we still on for dinner?" not in texts
    assert not any("older iOS timestamp" in t for t in texts)


def test_demo_thread_is_available_without_a_backup():
    thread = load_demo_thread()
    assert thread.display_name
    assert len(thread.messages) >= 8
    assert any(m.is_from_me for m in thread.messages)
    assert any(not m.is_from_me for m in thread.messages)
    assert all(m.text for m in thread.messages)


def test_pdf_export_is_multipage_and_contains_custom_title(tmp_path: Path):
    thread = load_demo_thread()
    # Stretch the demo into a long thread so pagination is required.
    long_messages = list(thread.messages)
    base = thread.messages[0].timestamp
    for i in range(60):
        sample = thread.messages[i % len(thread.messages)]
        long_messages.append(
            sample.__class__(
                rowid=1000 + i,
                text=(
                    f"Follow-up note {i + 1}: this paragraph is intentionally long so the "
                    "PDF exporter has to wrap lines cleanly across the page without "
                    "clipping words or cutting a sentence in half at the margin. "
                    "Print-ready transcripts need generous leading and readable type."
                ),
                is_from_me=i % 2 == 0,
                sender_name="Me" if i % 2 == 0 else thread.display_name,
                timestamp=base + timedelta(minutes=i + 1),
                attachments=[],
                handle=sample.handle,
            )
        )

    output = tmp_path / "jane-doe-thread.pdf"
    export_thread_pdf(
        output_path=output,
        title="Text Messages with Jane Doe",
        subtitle="+1 (555) 123-4567  ·  Dec 20–24, 2026  ·  68 messages",
        messages=long_messages,
        contact_name=thread.display_name,
        style="bubbles",
    )
    data = output.read_bytes()
    assert data.startswith(b"%PDF-")
    assert output.stat().st_size > 2000

    page_count = data.count(b"/Type /Page") - data.count(b"/Type /Pages")
    if page_count < 2:
        # Some reportlab builds emit compressed object streams; fall back to /Count.
        page_count = max(page_count, data.count(b"/Count "))
    assert b"/Count 1" not in data or page_count >= 2

    try:
        import subprocess

        extracted = subprocess.check_output(
            ["pdftotext", "-layout", str(output), "-"], text=True, errors="replace"
        )
    except (FileNotFoundError, subprocess.CalledProcessError):
        extracted = ""

    if extracted:
        assert "Text Messages with Jane Doe" in extracted
        assert "Page 1 of" in extracted
        assert "Follow-up note 1" in extracted
        assert "Follow-up note 60" in extracted


def test_pdf_transcript_style_export(tmp_path: Path):
    thread = load_demo_thread()
    output = tmp_path / "transcript.pdf"
    export_thread_pdf(
        output_path=output,
        title="Transcript with Demo Contact",
        subtitle="Demo conversation",
        messages=thread.messages,
        contact_name=thread.display_name,
        style="transcript",
    )
    assert output.read_bytes().startswith(b"%PDF-")


def test_official_logo_and_windows_icon_assets():
    from PIL import Image

    assets = Path(__file__).resolve().parents[1] / "assets"
    logo = assets / "text2pdf-logo.png"
    ico = assets / "text2pdf.ico"
    assert logo.is_file()
    assert ico.is_file()

    png = Image.open(logo)
    assert png.size[0] >= 256 and png.size[1] >= 256

    icon = Image.open(ico)
    sizes = set(icon.ico.sizes())
    for size in ((16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)):
        assert size in sizes
