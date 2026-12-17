"""Publish an immutable catalog, then atomically switch its small manifest."""
import gzip
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from uuid import uuid4

BUCKET = "event-catalog"


def storage(path, body=None, method=None, extra=None):
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"Authorization": "Bearer " + key, "apikey": key, **(extra or {})}
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/storage/v1/object/" + path
    with urlopen(Request(url, data=body, method=method, headers=headers), timeout=35) as response:
        return response.read()


def pack(folder):
    raw = (folder / "eventMock.json").read_bytes()
    index = json.loads((folder / "eventIndex.json").read_bytes())
    if index["generatedAt"].encode() not in raw[:100]:
        raise ValueError("Mismatched catalog and index")
    blob = bytearray()
    for city, (start, length) in index["cities"].items():
        block = gzip.compress(b"[" + raw[start:start+length] + b"]", compresslevel=5, mtime=0)
        index["cities"][city] = [len(blob), len(block)]
        blob.extend(block)
    return bytes(blob), index


def manifest(index):
    return gzip.compress(json.dumps(index, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)


def publish(folder):
    blob, index = pack(folder)
    name = uuid4().hex + ".bin"
    index["file"] = name
    headers = {"Content-Type": "application/octet-stream", "Cache-Control": "max-age=0"}
    storage(BUCKET + "/" + name, blob, extra=headers)
    start, size = next(iter(index["cities"].values()))
    check = storage("authenticated/" + BUCKET + "/" + name,
                    extra={"Range": f"bytes={start}-{start+size-1}"})
    if check != blob[start:start+size]:
        raise ValueError("Storage verification failed")
    storage(BUCKET + "/current.gz", manifest(index), extra={**headers, "x-upsert": "true"})
    return index["generatedAt"]


def prune():
    # Keep several generations for in-flight readers. Never remove the active file.
    current = json.loads(gzip.decompress(storage("authenticated/" + BUCKET + "/current.gz")))
    headers = {"Content-Type": "application/json"}
    objects = json.loads(storage("list/" + BUCKET, b'{"prefix":"","limit":1000}', extra=headers))
    cutoff = datetime.now(timezone.utc) - timedelta(days=3)
    old = [obj["name"] for obj in objects if obj["name"].endswith(".bin")
           and obj["name"] != current["file"] and datetime.fromisoformat(obj["created_at"]) < cutoff]
    if old:
        storage(BUCKET, json.dumps({"prefixes": old}).encode(), method="DELETE", extra=headers)


if __name__ == "__main__":
    folder = Path("src/data")
    blob, index = pack(folder)
    (folder / "fallback.bin").write_bytes(blob)
    (folder / "fallback.gz").write_bytes(manifest(index))
    print(index["generatedAt"], len(index["cities"]), "cities")
