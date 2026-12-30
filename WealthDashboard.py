#!/usr/bin/env python3
"""Local persistence server for the Net Wealth Dashboard.

Serves static assets from ./public and persists household wealth data to a local
JSON file with atomic writes and rolling timestamped backups.
"""

from __future__ import annotations

import argparse
import hashlib
import http.server
import json
import mimetypes
import os
import posixpath
import shutil
import socket
import tempfile
import threading
import time
import urllib.parse
import webbrowser
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


BASE_DIR = Path(__file__).resolve().parent
DEFAULT_PUBLIC_DIR = BASE_DIR / "public"
DEFAULT_DATA_FILE = BASE_DIR / "data" / "wealth-data.json"
DEFAULT_PORT = 8765
MAX_BACKUPS = 30
BACKUP_THROTTLE_SECONDS = 60


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def create_default_data() -> dict[str, Any]:
    """Return a clean, generic starter schema ready for the First-Time Setup Wizard."""
    now_iso = utc_now_iso()
    return {
        "version": 1,
        "lastModified": now_iso,
        "household": {
            "name": "My Household",
            "currency": "GBP",
            "members": [
                {"id": "member_1", "name": "Person 1"},
                {"id": "joint", "name": "Joint"},
            ],
        },
        "settings": {
            "setupComplete": False,
            "retirementEnabled": True,
            "propertiesEnabled": True,
            "debtsEnabled": True,
            "pinEnabled": False,
            "pinHash": "",
            "theme": "light",
            "privacyBlurDefault": False,
        },
        "accounts": [],
        "properties": [],
        "planner": {
            "targetYear": 2040,
            "currentAge": 41,
            "stopContributingAge": 55,
            "drawdownStartAge": 57,
            "statePensionAge": 67,
            "growthRate": 6.0,
            "inflationRate": 3.0,
            "annualPensionContribution": 20000,
            "annualIsaContribution": 10000,
            "annualGiaContribution": 0,
            "safeWithdrawalRate": 4.0,
            "targetAnnualIncome": 45000,
            "adjustForInflation": True,
            "scope": "pensions",
            "includeStatePension": True,
            "statePensionAnnual": 23946,
        },
        "debts": [],
        "snapshots": [],
    }


class WealthDataStore:
    """Thread-safe JSON file store with atomic writes and rolling backups."""

    def __init__(self, data_file: Path):
        self.data_file = Path(data_file).resolve()
        self.backup_dir = self.data_file.parent / "backups"
        self._lock = threading.Lock()
        self._last_backup_ts = 0.0

    def ensure_initialized(self) -> dict[str, Any]:
        with self._lock:
            self.data_file.parent.mkdir(parents=True, exist_ok=True)
            self.backup_dir.mkdir(parents=True, exist_ok=True)
            if not self.data_file.exists():
                default_data = create_default_data()
                self._atomic_write(default_data)
                return default_data
            return self._read_unlocked()

    def _read_unlocked(self) -> dict[str, Any]:
        with self.data_file.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            data.setdefault("debts", [])
        return data

    def _atomic_write(self, payload: dict[str, Any]) -> None:
        self.data_file.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(
            prefix=".wealth-data-",
            suffix=".tmp",
            dir=str(self.data_file.parent),
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, indent=2, ensure_ascii=False)
                fh.write("\n")
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_path, self.data_file)
        except Exception:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
            raise

    def read(self) -> dict[str, Any]:
        return self.ensure_initialized()

    def write(self, payload: Any, force_backup: bool = False) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ValueError("Payload must be a JSON object.")
        if not isinstance(payload.get("accounts"), list):
            raise ValueError("Payload must contain an 'accounts' array.")
        if not isinstance(payload.get("properties"), list):
            raise ValueError("Payload must contain a 'properties' array.")
        if "debts" in payload and not isinstance(payload.get("debts"), list):
            raise ValueError("Payload 'debts' must be an array.")

        with self._lock:
            self.data_file.parent.mkdir(parents=True, exist_ok=True)
            self.backup_dir.mkdir(parents=True, exist_ok=True)

            now_ts = time.time()
            should_backup = self.data_file.exists() and (
                force_backup or (now_ts - self._last_backup_ts) >= BACKUP_THROTTLE_SECONDS
            )
            if should_backup:
                self._create_backup_unlocked()
                self._last_backup_ts = now_ts

            updated = dict(payload)
            updated.setdefault("version", 1)
            updated.setdefault("debts", [])
            updated["lastModified"] = utc_now_iso()
            self._atomic_write(updated)
            return updated

    def _create_backup_unlocked(self) -> None:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        candidate = self.backup_dir / f"wealth-data-{stamp}.json"
        counter = 1
        while candidate.exists():
            candidate = self.backup_dir / f"wealth-data-{stamp}-{counter}.json"
            counter += 1
        shutil.copy2(self.data_file, candidate)

        backups = sorted(
            self.backup_dir.glob("wealth-data-*.json"),
            key=lambda p: (p.stat().st_mtime, p.name),
            reverse=True,
        )
        for old_file in backups[MAX_BACKUPS:]:
            old_file.unlink(missing_ok=True)

    def list_backups(self) -> list[dict[str, Any]]:
        self.ensure_initialized()
        backups = sorted(
            self.backup_dir.glob("wealth-data-*.json"),
            key=lambda p: (p.stat().st_mtime, p.name),
            reverse=True,
        )
        items: list[dict[str, Any]] = []
        for path in backups:
            stat = path.stat()
            items.append(
                {
                    "filename": path.name,
                    "modifiedAt": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc)
                    .replace(microsecond=0)
                    .isoformat()
                    .replace("+00:00", "Z"),
                    "sizeBytes": stat.st_size,
                }
            )
        return items

    def health(self) -> dict[str, Any]:
        data = self.ensure_initialized()
        backups = list(self.backup_dir.glob("wealth-data-*.json"))
        return {
            "ok": True,
            "dataFile": str(self.data_file),
            "backupDir": str(self.backup_dir),
            "backupCount": len(backups),
            "lastModified": data.get("lastModified"),
        }


def make_handler(store: WealthDataStore, public_dir: Path):
    resolved_public = Path(public_dir).resolve()

    class DashboardRequestHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            # Quiet standard stderr noise unless debugging
            if os.environ.get("WEALTH_DEBUG"):
                super().log_message(format, *args)

        def _send_json(self, status: int, body: Any, cache_control: str = "no-store") -> None:
            encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(encoded)))
            self.send_header("Cache-Control", cache_control)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(encoded)

        def _send_error_json(self, status: int, message: str) -> None:
            self._send_json(status, {"ok": False, "error": message})

        def _serve_static(self, raw_path: str) -> None:
            clean_path = posixpath.normpath(urllib.parse.unquote(raw_path))
            if clean_path in ("/", "."):
                rel_path = "index.html"
            else:
                rel_path = clean_path.lstrip("/")

            target = (resolved_public / rel_path).resolve()
            try:
                target.relative_to(resolved_public)
            except ValueError:
                self._send_error_json(403, "Forbidden")
                return

            if target.is_dir():
                target = target / "index.html"

            if not target.is_file():
                self._send_error_json(404, "Not found")
                return

            content_type, _ = mimetypes.guess_type(str(target))
            if target.suffix == ".js":
                content_type = "application/javascript; charset=utf-8"
            elif target.suffix == ".css":
                content_type = "text/css; charset=utf-8"
            elif target.suffix == ".html":
                content_type = "text/html; charset=utf-8"
            elif target.suffix == ".svg":
                content_type = "image/svg+xml"
            elif target.suffix == ".ico":
                content_type = "image/x-icon"
            elif target.suffix == ".png":
                content_type = "image/png"
            elif target.suffix == ".webmanifest":
                content_type = "application/manifest+json; charset=utf-8"
            elif not content_type:
                content_type = "application/octet-stream"

            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)

        def _send_redirect(self, location: str) -> None:
            self.send_response(302)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            # Net Wealth Dashboard alias path (/NetWealthDashboard/)
            if path == "/NetWealthDashboard":
                self._send_redirect("/NetWealthDashboard/")
                return
            if path.startswith("/NetWealthDashboard/"):
                path = path[len("/NetWealthDashboard"):]

            if path == "/api/health":
                self._send_json(200, store.health())
                return
            if path == "/api/data":
                self._send_json(200, store.read())
                return
            if path == "/api/backups":
                self._send_json(200, {"ok": True, "backups": store.list_backups()})
                return
            self._serve_static(path)

        def do_POST(self) -> None:  # noqa: N802
            self._send_error_json(404, "Not found")

        def do_PUT(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            if path.startswith("/NetWealthDashboard/"):
                path = path[len("/NetWealthDashboard"):]
            if path != "/api/data":
                self._send_error_json(404, "Not found")
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send_error_json(400, "Invalid Content-Length header")
                return

            if length <= 0 or length > 20 * 1024 * 1024:
                self._send_error_json(400, "Request body missing or too large")
                return

            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                self._send_error_json(400, f"Invalid JSON: {exc}")
                return

            query = urllib.parse.parse_qs(parsed.query)
            force_backup = query.get("backup", [""])[0] == "force"

            try:
                saved = store.write(payload, force_backup=force_backup)
            except ValueError as exc:
                self._send_error_json(400, str(exc))
                return
            except OSError as exc:
                self._send_error_json(500, f"Failed to persist wealth data: {exc}")
                return

            self._send_json(200, saved)

    return DashboardRequestHandler


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def create_server(
    port: int = DEFAULT_PORT,
    data_file: Path | str | None = None,
    public_dir: Path | str | None = None,
) -> tuple[ReusableThreadingHTTPServer, WealthDataStore]:
    resolved_data = Path(
        data_file or os.environ.get("WEALTH_DATA_FILE") or DEFAULT_DATA_FILE
    ).expanduser()
    resolved_public = Path(public_dir or DEFAULT_PUBLIC_DIR).expanduser()
    store = WealthDataStore(resolved_data)
    store.ensure_initialized()
    handler = make_handler(store, resolved_public)
    httpd = ReusableThreadingHTTPServer(("127.0.0.1", port), handler)
    return httpd, store


def is_port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Net Wealth Dashboard local server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", DEFAULT_PORT)),
        help=f"Local port to bind on 127.0.0.1 (default: {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Open the dashboard in the default web browser once started",
    )
    parser.add_argument(
        "--data-file",
        default=None,
        help="Optional custom path to wealth-data.json",
    )
    args = parser.parse_args()

    url = f"http://127.0.0.1:{args.port}"
    if is_port_in_use(args.port):
        print(f"Dashboard server already running at {url}")
        if args.open:
            webbrowser.open(url)
        return

    httpd, store = create_server(port=args.port, data_file=args.data_file)
    actual_port = httpd.server_address[1]
    actual_url = f"http://127.0.0.1:{actual_port}"
    print(f"Net Wealth Dashboard running at {actual_url}")
    print(f"Data stored at: {store.data_file}")

    if args.open:
        threading.Timer(0.35, lambda: webbrowser.open(actual_url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Net Wealth Dashboard...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
