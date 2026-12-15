"""Offline regression tests for the 2027 catalog importer."""
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

spec = importlib.util.spec_from_file_location("sync", Path(__file__).with_name("sync_events.py"))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


class SyncTests(unittest.TestCase):
    @patch.dict(os.environ, TICKETMASTER_API_KEY="test-only")
    @patch.object(sync.time, "sleep")
    def test_calendar_split_and_pagination(self, _sleep):
        requests = []

        def download(url):
            params = parse_qs(urlparse(url).query)
            start, end = params["localStartDateTime"][0].split(",")
            page = int(params["page"][0])
            requests.append((start, end, page))
            if len(requests) == 1:
                return json.dumps({"page": {"totalElements": 1200}})
            event = {
                "id": str(len(requests)), "name": "Concert du soir", "url": "https://example.org",
                "dates": {"start": {"localDate": start[:10], "localTime": "20:30:00"}},
                "_embedded": {"venues": [{"city": {"name": "Lyon"},
                                          "location": {"latitude": "45.75", "longitude": "4.85"}}]},
            }
            return json.dumps({"page": {"totalElements": 201}, "_embedded": {"events": [event]}})

        with patch.object(sync, "download", download):
            events = list(sync.ticketmaster())
        self.assertEqual([x[2] for x in requests], [0, 0, 1, 0, 1])
        self.assertEqual(sync.datetime.fromisoformat(requests[2][1]) + sync.timedelta(seconds=1),
                         sync.datetime.fromisoformat(requests[3][0]))
        self.assertEqual(len(events), 4)
        self.assertTrue(all(e["startTime"] == "20:30" and e["categories"]["concert"] for e in events))

    @patch.dict(os.environ, TICKETMASTER_API_KEY="test-only")
    @patch.object(sync.time, "sleep")
    def test_provider_failure_preserves_catalog_and_hides_credentials(self, _sleep):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "eventMock.json"
            target.write_text("original")
            with patch.object(sync, "TARGET", target), patch.object(sync, "download", side_effect=OSError("test-only")):
                with self.assertRaises(RuntimeError) as caught:
                    sync.main(target)
            self.assertNotIn("test-only", str(caught.exception))
            self.assertEqual(target.read_text(), "original")



class StorageTests(unittest.TestCase):
    def setUp(self):
        import event_storage
        self.store = event_storage
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name)
        record = '{"city":"Évry"}'.encode()
        prefix = b'{"generatedAt":"test","events":['
        (self.folder / "eventMock.json").write_bytes(prefix + record + b"]}")
        (self.folder / "eventIndex.json").write_text(json.dumps({
            "generatedAt": "test", "cities": {"evry": [len(prefix), len(record)]}
        }))

    def test_bad_read_does_not_replace_manifest(self):
        with patch.object(self.store, "storage", return_value=b"wrong") as request:
            with self.assertRaises(ValueError):
                self.store.publish(self.folder)
        self.assertFalse(any(c.args[0].endswith("current.gz") for c in request.call_args_list))

    def test_published_index_points_at_verified_blob(self):
        import gzip
        blob, _ = self.store.pack(self.folder)
        with patch.object(self.store, "storage", side_effect=[None, blob, None]) as request:
            self.assertEqual(self.store.publish(self.folder), "test")
        upload, check, activate = request.call_args_list
        index = json.loads(gzip.decompress(activate.args[1]))
        self.assertTrue(upload.args[0].endswith(index["file"]))
        self.assertEqual(check.kwargs["extra"]["Range"], f"bytes=0-{len(blob)-1}")
        self.assertEqual(json.loads(gzip.decompress(blob)), [{"city": "Évry"}])


if __name__ == "__main__":
    unittest.main()
