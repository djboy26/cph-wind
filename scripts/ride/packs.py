"""The small container build.py, model.py and the browser (src/ride/pack.ts) share: u32 header length, a JSON
header {name: [dtype, offset, count]}, then the arrays; gzipped."""
import gzip, json, os, struct
import numpy as np


def pack(path, arrays, extra=None):
    head, off, blobs = {}, 0, []
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        if a.size == 0: continue
        pad = (-off) % 4
        blobs.append(b"\0" * pad); off += pad
        head[k] = [a.dtype.str[1:], off, int(a.size)]
        b = a.tobytes(); blobs.append(b); off += len(b)
    if extra: head["_"] = extra
    h = json.dumps(head, separators=(",", ":")).encode()
    h += b" " * ((-(len(h) + 4)) % 4)
    raw = struct.pack("<I", len(h)) + h + b"".join(blobs)
    with open(path, "wb") as f: f.write(gzip.compress(raw, 9, mtime=0))
    return os.path.getsize(path)
