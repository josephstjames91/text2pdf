"""Text2PDF Desktop — offline Windows app for exporting iPhone texts to PDF."""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import webbrowser
from datetime import date, datetime
from pathlib import Path
from tkinter import filedialog, messagebox
from urllib.parse import quote

# Allow `python desktop/app.py` and PyInstaller onefile launches.
APP_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))
DESKTOP_DIR = Path(__file__).resolve().parent
if str(DESKTOP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_DIR))

import customtkinter as ctk
from PIL import Image, ImageTk

from iphone_backup import (
    ENCRYPTION_HELP,
    BackupInfo,
    ChatMessage,
    Conversation,
    discover_backups,
    list_conversations,
    load_backup,
    load_demo_thread,
    load_messages,
    resolve_backup_selection,
)
from pdf_export import default_subtitle, default_title, export_thread_pdf

NAVY = "#1B365D"
NAVY_DARK = "#12243F"
CHARCOAL = "#1E242B"
CHARCOAL_PANEL = "#262E38"
INK = "#F4F7FA"
MUTED = "#A8B3BE"
ACCENT = "#C9A227"
ME_BUBBLE = "#1B365D"
THEM_BUBBLE = "#314155"
GUIDE = (
    "No iPhone backup found yet.\n\n"
    "1. Plug your iPhone into this PC with USB.\n"
    "2. Open Apple Devices (free from the Microsoft Store) and click Back Up Now.\n"
    "3. Click Refresh here.\n\n"
    "You can also Browse Folder if the backup lives somewhere else, "
    "or click Demo Mode to try PDF export immediately."
)


def asset_path(filename: str) -> Path:
    """Resolve bundled assets for both source runs and frozen PyInstaller builds."""
    candidates: list[Path] = []
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        candidates.extend(
            [
                Path(meipass) / "assets" / filename,
                Path(meipass) / filename,
            ]
        )
    desktop_dir = Path(__file__).resolve().parent
    candidates.extend(
        [
            desktop_dir / "assets" / filename,
            desktop_dir / filename,
            Path.cwd() / "desktop" / "assets" / filename,
            Path.cwd() / "assets" / filename,
        ]
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return candidates[0]


class Text2PDFDesktop(ctk.CTk):
    def __init__(self) -> None:
        super().__init__()
        self.title("Text2PDF Desktop")
        self.geometry("1280x820")
        self.minsize(1080, 700)
        ctk.set_appearance_mode("dark")
        ctk.set_default_color_theme("blue")
        self.configure(fg_color=CHARCOAL)

        self.backups: list[BackupInfo] = []
        self.conversations: list[Conversation] = []
        self.filtered: list[Conversation] = []
        self.current_backup: BackupInfo | None = None
        self.current_conversation: Conversation | None = None
        self.current_messages: list[ChatMessage] = []
        self.demo_mode = False
        self.last_pdf: Path | None = None
        self.style_mode = ctk.StringVar(value="bubbles")
        self._logo_image = None
        self._window_icon = None

        self._apply_window_icon()
        self._build_ui()
        self.after(150, self.refresh_backups)

    def _apply_window_icon(self) -> None:
        ico = asset_path("text2pdf.ico")
        png = asset_path("text2pdf-logo.png")
        if sys.platform == "win32" and ico.is_file():
            try:
                self.iconbitmap(default=str(ico))
            except Exception:
                try:
                    self.iconbitmap(str(ico))
                except Exception:
                    pass
        if png.is_file():
            try:
                icon = Image.open(png).convert("RGBA").resize((64, 64), Image.Resampling.LANCZOS)
                self._window_icon = ImageTk.PhotoImage(icon)
                self.iconphoto(True, self._window_icon)
            except Exception:
                pass

    def _build_ui(self) -> None:
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(1, weight=1)

        top = ctk.CTkFrame(self, fg_color=NAVY, corner_radius=0, height=108)
        top.grid(row=0, column=0, sticky="ew")
        top.grid_columnconfigure(2, weight=1)

        brand = ctk.CTkFrame(top, fg_color="transparent")
        brand.grid(row=0, column=0, padx=(16, 12), pady=8, sticky="w")
        logo_file = asset_path("text2pdf-logo.png")
        if logo_file.is_file():
            logo_pil = Image.open(logo_file).convert("RGBA")
            self._logo_image = ctk.CTkImage(
                light_image=logo_pil,
                dark_image=logo_pil,
                size=(92, 92),
            )
            ctk.CTkLabel(brand, text="", image=self._logo_image).pack(side="left")
        ctk.CTkLabel(
            brand,
            text="Desktop",
            font=ctk.CTkFont(family="Segoe UI", size=22, weight="bold"),
            text_color=INK,
        ).pack(side="left", padx=(10, 0))

        self.backup_menu = ctk.CTkOptionMenu(
            top,
            values=["No backup found"],
            command=self._on_backup_chosen,
            fg_color=NAVY_DARK,
            button_color=NAVY_DARK,
            button_hover_color="#1E3F6E",
            width=420,
        )
        self.backup_menu.grid(row=0, column=2, padx=8, pady=18, sticky="ew")

        btns = ctk.CTkFrame(top, fg_color="transparent")
        btns.grid(row=0, column=3, padx=16, pady=14, sticky="e")
        for text, command in (
            ("Refresh", self.refresh_backups),
            ("Browse Folder", self.browse_folder),
            ("Demo Mode", self.load_demo),
        ):
            ctk.CTkButton(
                btns,
                text=text,
                command=command,
                fg_color=ACCENT,
                hover_color="#B08E1C",
                text_color=NAVY_DARK,
                width=120,
                font=ctk.CTkFont(family="Segoe UI", size=13, weight="bold"),
            ).pack(side="left", padx=4)

        body = ctk.CTkFrame(self, fg_color=CHARCOAL, corner_radius=0)
        body.grid(row=1, column=0, sticky="nsew")
        body.grid_columnconfigure(1, weight=1)
        body.grid_rowconfigure(0, weight=1)

        left = ctk.CTkFrame(body, fg_color=CHARCOAL_PANEL, width=360, corner_radius=0)
        left.grid(row=0, column=0, sticky="nsw")
        left.grid_propagate(False)
        left.grid_rowconfigure(2, weight=1)
        left.grid_columnconfigure(0, weight=1)

        ctk.CTkLabel(
            left,
            text="Conversations",
            font=ctk.CTkFont(family="Segoe UI", size=16, weight="bold"),
            text_color=INK,
        ).grid(row=0, column=0, padx=16, pady=(16, 8), sticky="w")

        self.search_var = ctk.StringVar()
        self.search_var.trace_add("write", lambda *_: self._render_conversation_list())
        ctk.CTkEntry(
            left,
            textvariable=self.search_var,
            placeholder_text="Search name or number",
            fg_color=CHARCOAL,
            border_color=NAVY,
        ).grid(row=1, column=0, padx=16, pady=(0, 8), sticky="ew")

        self.thread_list = ctk.CTkScrollableFrame(left, fg_color=CHARCOAL_PANEL)
        self.thread_list.grid(row=2, column=0, sticky="nsew", padx=8, pady=(0, 12))

        right = ctk.CTkFrame(body, fg_color=CHARCOAL, corner_radius=0)
        right.grid(row=0, column=1, sticky="nsew")
        right.grid_columnconfigure(0, weight=1)
        right.grid_rowconfigure(3, weight=1)

        header = ctk.CTkFrame(right, fg_color=CHARCOAL)
        header.grid(row=0, column=0, sticky="ew", padx=20, pady=(16, 8))
        header.grid_columnconfigure(1, weight=1)

        self.thread_title = ctk.CTkLabel(
            header,
            text="Select a conversation",
            font=ctk.CTkFont(family="Segoe UI", size=20, weight="bold"),
            text_color=INK,
            anchor="w",
        )
        self.thread_title.grid(row=0, column=0, columnspan=2, sticky="ew")
        self.thread_meta = ctk.CTkLabel(
            header,
            text="Choose a thread on the left, or load the demo conversation.",
            font=ctk.CTkFont(family="Segoe UI", size=13),
            text_color=MUTED,
            anchor="w",
        )
        self.thread_meta.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(2, 0))

        form = ctk.CTkFrame(right, fg_color=CHARCOAL_PANEL, corner_radius=12)
        form.grid(row=1, column=0, sticky="ew", padx=20, pady=8)
        form.grid_columnconfigure(1, weight=1)
        form.grid_columnconfigure(3, weight=1)

        ctk.CTkLabel(form, text="Title", text_color=MUTED).grid(
            row=0, column=0, padx=(14, 8), pady=(12, 6), sticky="w"
        )
        self.title_entry = ctk.CTkEntry(form, fg_color=CHARCOAL, border_color=NAVY)
        self.title_entry.grid(row=0, column=1, columnspan=3, padx=(0, 14), pady=(12, 6), sticky="ew")

        ctk.CTkLabel(form, text="Subtitle", text_color=MUTED).grid(
            row=1, column=0, padx=(14, 8), pady=6, sticky="w"
        )
        self.subtitle_entry = ctk.CTkEntry(form, fg_color=CHARCOAL, border_color=NAVY)
        self.subtitle_entry.grid(
            row=1, column=1, columnspan=3, padx=(0, 14), pady=6, sticky="ew"
        )

        ctk.CTkLabel(form, text="Start date", text_color=MUTED).grid(
            row=2, column=0, padx=(14, 8), pady=6, sticky="w"
        )
        self.start_entry = ctk.CTkEntry(
            form, placeholder_text="YYYY-MM-DD", fg_color=CHARCOAL, border_color=NAVY
        )
        self.start_entry.grid(row=2, column=1, padx=(0, 14), pady=6, sticky="ew")

        ctk.CTkLabel(form, text="End date", text_color=MUTED).grid(
            row=2, column=2, padx=(8, 8), pady=6, sticky="w"
        )
        self.end_entry = ctk.CTkEntry(
            form, placeholder_text="YYYY-MM-DD", fg_color=CHARCOAL, border_color=NAVY
        )
        self.end_entry.grid(row=2, column=3, padx=(0, 14), pady=6, sticky="ew")

        style_row = ctk.CTkFrame(form, fg_color="transparent")
        style_row.grid(row=3, column=0, columnspan=4, sticky="ew", padx=14, pady=(4, 12))
        ctk.CTkLabel(style_row, text="PDF style", text_color=MUTED).pack(side="left")
        ctk.CTkRadioButton(
            style_row,
            text="Message bubbles",
            variable=self.style_mode,
            value="bubbles",
            fg_color=ACCENT,
            command=self._refresh_preview_style,
        ).pack(side="left", padx=12)
        ctk.CTkRadioButton(
            style_row,
            text="Transcript",
            variable=self.style_mode,
            value="transcript",
            fg_color=ACCENT,
            command=self._refresh_preview_style,
        ).pack(side="left")
        ctk.CTkButton(
            style_row,
            text="Apply date filter",
            command=self.apply_date_filter,
            fg_color=NAVY,
            hover_color=NAVY_DARK,
            width=140,
        ).pack(side="right")

        self.preview = ctk.CTkScrollableFrame(right, fg_color=CHARCOAL_PANEL, corner_radius=12)
        self.preview.grid(row=3, column=0, sticky="nsew", padx=20, pady=8)

        actions = ctk.CTkFrame(right, fg_color=CHARCOAL)
        actions.grid(row=4, column=0, sticky="ew", padx=20, pady=(4, 16))
        self.export_btn = ctk.CTkButton(
            actions,
            text="Export PDF",
            command=self.export_pdf,
            fg_color=ACCENT,
            hover_color="#B08E1C",
            text_color=NAVY_DARK,
            height=42,
            font=ctk.CTkFont(family="Segoe UI", size=16, weight="bold"),
        )
        self.export_btn.pack(side="left")
        self.status = ctk.CTkLabel(
            actions, text="Ready", text_color=MUTED, anchor="w"
        )
        self.status.pack(side="left", padx=16)

        self._show_guide(GUIDE)

    def refresh_backups(self) -> None:
        self.demo_mode = False
        self.status.configure(text="Scanning for iPhone backups…")
        self.update_idletasks()
        try:
            self.backups = discover_backups()
        except Exception as exc:
            self.backups = []
            messagebox.showerror("Backup scan failed", str(exc))
        self._populate_backup_menu()
        if not self.backups:
            self.conversations = []
            self._render_conversation_list()
            self._show_guide(GUIDE)
            self.status.configure(text="No iPhone backup found")
            return
        self._select_backup(self.backups[0])

    def browse_folder(self) -> None:
        chosen = filedialog.askdirectory(title="Choose an iPhone backup folder")
        if not chosen:
            return
        paths = resolve_backup_selection(Path(chosen))
        if not paths:
            messagebox.showinfo(
                "No backup found",
                "That folder does not look like an iPhone backup.\n\n"
                "Pick the Backup folder, or the folder named with your iPhone's identifier.",
            )
            return
        loaded: list[BackupInfo] = []
        for path in paths:
            try:
                loaded.append(load_backup(path))
            except Exception:
                continue
        if not loaded:
            messagebox.showerror("Could not read backup", "Text2PDF could not open that folder.")
            return
        self.demo_mode = False
        self.backups = loaded
        self._populate_backup_menu()
        self._select_backup(loaded[0])

    def load_demo(self) -> None:
        self.demo_mode = True
        self.current_backup = None
        thread = load_demo_thread()
        conversation = Conversation(
            chat_id=0,
            display_name=thread.display_name,
            identifier=thread.identifier,
            is_group=False,
            message_count=len(thread.messages),
            last_date=thread.messages[-1].timestamp,
            participants=[thread.display_name],
        )
        self.conversations = [conversation]
        self.backup_menu.configure(values=["Demo conversation"])
        self.backup_menu.set("Demo conversation")
        self._render_conversation_list()
        self._open_conversation(conversation, thread.messages)
        self.status.configure(text="Demo conversation loaded — export a PDF anytime")

    def apply_date_filter(self) -> None:
        if self.demo_mode:
            thread = load_demo_thread()
            messages = self._filter_messages(thread.messages)
            if self.current_conversation:
                self._open_conversation(self.current_conversation, messages)
            return
        if not self.current_backup or not self.current_conversation:
            return
        try:
            start, end = self._parse_date_range()
            messages = load_messages(
                self.current_backup.path,
                self.current_conversation.chat_id,
                start_date=start,
                end_date=end,
            )
        except Exception as exc:
            messagebox.showerror("Could not filter messages", str(exc))
            return
        self._open_conversation(self.current_conversation, messages)

    def export_pdf(self) -> None:
        if not self.current_messages:
            messagebox.showinfo("Nothing to export", "Select a conversation first.")
            return
        contact = (
            self.current_conversation.display_name
            if self.current_conversation
            else "Contact"
        )
        suggested = _safe_filename(f"{contact} texts.pdf")
        path = filedialog.asksaveasfilename(
            title="Save PDF",
            defaultextension=".pdf",
            initialfile=suggested,
            filetypes=[("PDF files", "*.pdf")],
        )
        if not path:
            return
        title = self.title_entry.get().strip() or default_title(contact)
        subtitle = self.subtitle_entry.get().strip() or default_subtitle(
            self.current_conversation.identifier if self.current_conversation else "",
            self.current_messages,
        )
        self.status.configure(text="Creating PDF…")
        try:
            export_thread_pdf(
                output_path=path,
                title=title,
                subtitle=subtitle,
                messages=self.current_messages,
                contact_name=contact,
                style=self.style_mode.get(),
            )
        except Exception as exc:
            messagebox.showerror("PDF export failed", str(exc))
            self.status.configure(text="PDF export failed")
            return
        self.last_pdf = Path(path)
        self.status.configure(text=f"Saved {self.last_pdf.name}")
        self._offer_pdf_actions(self.last_pdf)

    def _on_backup_chosen(self, label: str) -> None:
        for backup in self.backups:
            if backup.label == label:
                self._select_backup(backup)
                return

    def _select_backup(self, backup: BackupInfo) -> None:
        self.current_backup = backup
        self.backup_menu.set(backup.label)
        if backup.is_encrypted:
            self.conversations = []
            self._render_conversation_list()
            self._show_guide(backup.encryption_help or ENCRYPTION_HELP)
            self.status.configure(text="Encrypted backup — uncheck Encrypt local backup")
            return
        self.status.configure(text=f"Reading messages from {backup.device_name}…")
        self.update_idletasks()

        def worker() -> None:
            try:
                conversations = list_conversations(backup.path)
                error = None
            except Exception as exc:
                conversations = []
                error = str(exc)
            self.after(0, lambda: self._apply_conversations(conversations, error))

        threading.Thread(target=worker, daemon=True).start()

    def _apply_conversations(
        self, conversations: list[Conversation], error: str | None
    ) -> None:
        if error:
            self.conversations = []
            self._render_conversation_list()
            self._show_guide(error)
            self.status.configure(text="Could not read messages")
            return
        self.conversations = conversations
        self._render_conversation_list()
        if conversations:
            self.status.configure(
                text=f"{len(conversations)} conversations  ·  {self.current_backup.device_name if self.current_backup else ''}"
            )
            self._show_guide("Select a conversation on the left to preview and export it.")
        else:
            self._show_guide("This backup opened, but no text conversations were found.")
            self.status.configure(text="No conversations found")

    def _populate_backup_menu(self) -> None:
        labels = [backup.label for backup in self.backups] or ["No backup found"]
        self.backup_menu.configure(values=labels)
        self.backup_menu.set(labels[0])

    def _render_conversation_list(self) -> None:
        for child in self.thread_list.winfo_children():
            child.destroy()
        query = self.search_var.get().strip().lower()
        self.filtered = [
            conv
            for conv in self.conversations
            if not query
            or query in conv.display_name.lower()
            or query in conv.identifier.lower()
        ]
        if not self.filtered:
            ctk.CTkLabel(
                self.thread_list,
                text="No conversations to show",
                text_color=MUTED,
            ).pack(anchor="w", padx=8, pady=8)
            return
        for conv in self.filtered:
            last = conv.last_date.strftime("%b %d, %Y") if conv.last_date else ""
            subtitle = f"{conv.identifier}   ·   {conv.message_count} messages"
            if last:
                subtitle += f"   ·   {last}"
            selected = conv is self.current_conversation
            card = ctk.CTkFrame(
                self.thread_list,
                fg_color=NAVY if selected else CHARCOAL,
                corner_radius=10,
            )
            card.pack(fill="x", padx=4, pady=4)
            name_lbl = ctk.CTkLabel(
                card,
                text=conv.display_name,
                text_color=INK,
                font=ctk.CTkFont(family="Segoe UI", size=14, weight="bold"),
                anchor="w",
                justify="left",
            )
            name_lbl.pack(fill="x", padx=12, pady=(8, 0))
            meta_lbl = ctk.CTkLabel(
                card,
                text=subtitle,
                text_color="#D5DCE3",
                font=ctk.CTkFont(family="Segoe UI", size=11),
                anchor="w",
                justify="left",
                wraplength=300,
            )
            meta_lbl.pack(fill="x", padx=12, pady=(0, 8))
            for widget in (card, name_lbl, meta_lbl):
                widget.bind("<Button-1>", lambda _e, c=conv: self._choose_conversation(c))

    def _choose_conversation(self, conversation: Conversation) -> None:
        if self.demo_mode:
            messages = self._filter_messages(load_demo_thread().messages)
            self._open_conversation(conversation, messages)
            return
        if not self.current_backup:
            return
        try:
            start, end = self._parse_date_range()
            messages = load_messages(
                self.current_backup.path,
                conversation.chat_id,
                start_date=start,
                end_date=end,
            )
        except Exception as exc:
            messagebox.showerror("Could not open conversation", str(exc))
            return
        self._open_conversation(conversation, messages)

    def _open_conversation(
        self, conversation: Conversation, messages: list[ChatMessage]
    ) -> None:
        self.current_conversation = conversation
        self.current_messages = messages
        self.thread_title.configure(text=conversation.display_name)
        last = conversation.last_date.strftime("%B %d, %Y") if conversation.last_date else ""
        kind = "Group chat" if conversation.is_group else conversation.identifier
        self.thread_meta.configure(
            text=f"{kind}   ·   {len(messages)} messages" + (f"   ·   last {last}" if last else "")
        )
        self.title_entry.delete(0, "end")
        self.title_entry.insert(0, default_title(conversation.display_name))
        self.subtitle_entry.delete(0, "end")
        self.subtitle_entry.insert(
            0, default_subtitle(conversation.identifier, messages)
        )
        self._render_preview(messages)
        self._render_conversation_list()
        self.status.configure(text=f"Opened {conversation.display_name}")

    def _render_preview(self, messages: list[ChatMessage]) -> None:
        for child in self.preview.winfo_children():
            child.destroy()
        if not messages:
            ctk.CTkLabel(
                self.preview,
                text="No messages in this date range.",
                text_color=MUTED,
            ).pack(anchor="w", padx=12, pady=12)
            return
        transcript = self.style_mode.get() == "transcript"
        last_day = None
        for message in messages:
            local_dt = message.timestamp.astimezone()
            if local_dt.date() != last_day:
                ctk.CTkLabel(
                    self.preview,
                    text=local_dt.strftime("%B %d, %Y"),
                    text_color=ACCENT,
                    font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold"),
                ).pack(pady=(10, 4))
                last_day = local_dt.date()
            if transcript:
                block = ctk.CTkFrame(
                    self.preview,
                    fg_color="#243140" if message.is_from_me else CHARCOAL,
                    corner_radius=8,
                    border_width=1,
                    border_color=NAVY,
                )
                block.pack(fill="x", padx=12, pady=4)
                meta = (
                    f"{message.sender_name}   ·   "
                    f"{local_dt.strftime('%B %d, %Y  %I:%M:%S %p')}"
                )
                ctk.CTkLabel(
                    block,
                    text=meta,
                    text_color=ACCENT,
                    font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold"),
                    anchor="w",
                    justify="left",
                ).pack(anchor="w", padx=12, pady=(8, 0))
                ctk.CTkLabel(
                    block,
                    text=message.text,
                    text_color=INK,
                    font=ctk.CTkFont(family="Segoe UI", size=14),
                    wraplength=680,
                    anchor="w",
                    justify="left",
                ).pack(anchor="w", padx=12, pady=(2, 10))
                continue
            bubble = ctk.CTkFrame(
                self.preview,
                fg_color=ME_BUBBLE if message.is_from_me else THEM_BUBBLE,
                corner_radius=12,
            )
            bubble.pack(
                anchor="e" if message.is_from_me else "w",
                padx=12,
                pady=4,
            )
            meta = f"{message.sender_name}   ·   {local_dt.strftime('%b %d, %Y  %I:%M %p')}"
            ctk.CTkLabel(
                bubble,
                text=meta,
                text_color="#D5DCE3",
                font=ctk.CTkFont(family="Segoe UI", size=11),
                anchor="w",
                justify="left",
            ).pack(anchor="w", padx=12, pady=(8, 0))
            ctk.CTkLabel(
                bubble,
                text=message.text,
                text_color=INK,
                font=ctk.CTkFont(family="Segoe UI", size=14),
                wraplength=620,
                anchor="w",
                justify="left",
            ).pack(anchor="w", padx=12, pady=(2, 10))

    def _refresh_preview_style(self) -> None:
        if self.current_messages:
            self._render_preview(self.current_messages)

    def _show_guide(self, text: str) -> None:
        for child in self.preview.winfo_children():
            child.destroy()
        ctk.CTkLabel(
            self.preview,
            text=text,
            text_color=INK,
            font=ctk.CTkFont(family="Segoe UI", size=15),
            justify="left",
            wraplength=720,
            anchor="w",
        ).pack(anchor="w", padx=18, pady=18)
        self.thread_title.configure(text="Text2PDF Desktop")
        self.thread_meta.configure(
            text="Export any iPhone conversation to a print-ready PDF — fully offline."
        )

    def _parse_date_range(self) -> tuple[date | None, date | None]:
        return _parse_date(self.start_entry.get()), _parse_date(self.end_entry.get())

    def _filter_messages(self, messages: list[ChatMessage]) -> list[ChatMessage]:
        start, end = self._parse_date_range()
        filtered = []
        for message in messages:
            day = message.timestamp.astimezone().date()
            if start and day < start:
                continue
            if end and day > end:
                continue
            filtered.append(message)
        return filtered

    def _offer_pdf_actions(self, path: Path) -> None:
        dialog = ctk.CTkToplevel(self)
        dialog.title("PDF saved")
        dialog.geometry("460x220")
        dialog.configure(fg_color=CHARCOAL_PANEL)
        dialog.transient(self)
        dialog.grab_set()
        ctk.CTkLabel(
            dialog,
            text=f"Saved\n{path}",
            text_color=INK,
            wraplength=420,
            justify="left",
        ).pack(padx=18, pady=(18, 12), anchor="w")
        row = ctk.CTkFrame(dialog, fg_color="transparent")
        row.pack(pady=8)
        ctk.CTkButton(
            row, text="Open PDF", command=lambda: _open_path(path), fg_color=NAVY, width=120
        ).pack(side="left", padx=6)
        ctk.CTkButton(
            row,
            text="Reveal in Folder",
            command=lambda: _reveal_path(path),
            fg_color=NAVY,
            width=140,
        ).pack(side="left", padx=6)
        ctk.CTkButton(
            row,
            text="Email PDF",
            command=lambda: _email_pdf(path),
            fg_color=ACCENT,
            text_color=NAVY_DARK,
            width=120,
        ).pack(side="left", padx=6)
        ctk.CTkButton(
            dialog, text="Close", command=dialog.destroy, fg_color=CHARCOAL, width=100
        ).pack(pady=10)


def _parse_date(value: str) -> date | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError("Dates must use YYYY-MM-DD, for example 2026-12-24.") from exc


def _safe_filename(name: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in " .-_()" else "_" for ch in name)
    return cleaned.strip() or "texts.pdf"


def _open_path(path: Path) -> None:
    if sys.platform == "win32":
        os.startfile(path)  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


def _reveal_path(path: Path) -> None:
    if sys.platform == "win32":
        subprocess.Popen(["explorer", "/select,", str(path)])
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path.parent)])


def _email_pdf(path: Path) -> None:
    subject = quote(f"Text messages PDF: {path.stem}")
    if sys.platform == "win32":
        script = f"""
$ErrorActionPreference = 'Stop'
try {{
  $outlook = New-Object -ComObject Outlook.Application
  $mail = $outlook.CreateItem(0)
  $mail.Subject = '{path.stem.replace("'", "''")}'
  $mail.Attachments.Add('{str(path).replace("'", "''")}')
  $mail.Display()
}} catch {{
  Start-Process 'mailto:?subject={subject}'
  Start-Process explorer.exe '/select,\"{str(path)}\"'
}}
"""
        subprocess.Popen(
            ["powershell", "-NoProfile", "-Command", script],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return
    webbrowser.open(f"mailto:?subject={subject}")
    _reveal_path(path)


def main() -> None:
    app = Text2PDFDesktop()
    app.mainloop()


if __name__ == "__main__":
    main()
