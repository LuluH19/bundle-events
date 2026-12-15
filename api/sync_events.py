import hmac
import os
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts import event_storage, sync_events


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        secret = os.environ.get("CRON_SECRET")
        if not secret or not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + secret):
            self.send_error(401)
            return
        try:
            with TemporaryDirectory() as temp:
                folder = Path(temp)
                sync_events.main(folder / "eventMock.json", parallel=True)
                generated = event_storage.publish(folder)
        except Exception as error:
            print("Catalog refresh failed:", type(error).__name__, getattr(error, "code", ""))
            self.send_error(503)
            return
        try:
            event_storage.prune()
        except Exception as error:
            print("Catalog cleanup failed:", type(error).__name__)
        self.send_response(200)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(generated.encode())
