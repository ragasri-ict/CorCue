"""Resumable parallel HTTP Range downloader for PhysioNet Challenge 2015 training.zip."""

from __future__ import annotations

import concurrent.futures
from pathlib import Path
import sys
import threading
import time
import zipfile

import requests
from requests.adapters import HTTPAdapter

URL = "https://physionet.org/files/challenge-2015/1.0.0/training.zip"
OUT_ZIP = Path("data/raw/training.zip")
CHUNKS_DIR = Path("data/raw/chunks")
CHUNK_SIZE = 2 * 1024 * 1024  # 2 MiB
MAX_WORKERS = 8

_thread_local = threading.local()


def get_session() -> requests.Session:
    sess = getattr(_thread_local, "session", None)
    if sess is None:
        sess = requests.Session()
        adapter = HTTPAdapter(pool_connections=4, pool_maxsize=4)
        sess.mount("https://", adapter)
        _thread_local.session = sess
    return sess


def seed_chunks_from_existing_zip() -> int:
    """Salvage complete leading chunks from a partial training.zip if present."""
    if not OUT_ZIP.exists():
        return 0
    existing_size = OUT_ZIP.stat().st_size
    n_full = existing_size // CHUNK_SIZE
    if n_full <= 0:
        return 0
    salvaged = 0
    with OUT_ZIP.open("rb") as f:
        for idx in range(n_full):
            part_path = CHUNKS_DIR / f"chunk_{idx:04d}.part"
            data = f.read(CHUNK_SIZE)
            if len(data) == CHUNK_SIZE and not part_path.exists():
                part_path.write_bytes(data)
                salvaged += 1
    return salvaged


def download_chunk(task: tuple[int, int, int]) -> tuple[int, int, bool]:
    idx, start, end = task
    expected = end - start + 1
    part_path = CHUNKS_DIR / f"chunk_{idx:04d}.part"
    if part_path.exists() and part_path.stat().st_size == expected:
        return idx, expected, True

    sess = get_session()
    for attempt in range(10):
        try:
            with sess.get(
                URL,
                headers={"Range": f"bytes={start}-{end}"},
                timeout=(15, 30),
                stream=True,
            ) as r:
                if r.status_code in (200, 206):
                    buf = bytearray()
                    for piece in r.iter_content(chunk_size=65536):
                        if piece:
                            buf.extend(piece)
                    if len(buf) == expected:
                        tmp_part = part_path.with_suffix(".part.tmp")
                        tmp_part.write_bytes(buf)
                        tmp_part.replace(part_path)
                        return idx, expected, False
        except requests.RequestException:
            pass
        time.sleep(min(1.0 * (attempt + 1), 8.0))
    raise RuntimeError(f"Failed chunk {idx} ({start}-{end}) after retries")


def main() -> int:
    head = requests.head(URL, allow_redirects=True, timeout=20)
    head.raise_for_status()
    total_size = int(head.headers["Content-Length"])
    print(f"Target size: {total_size} bytes ({total_size / (1024 * 1024):.2f} MiB)", flush=True)

    CHUNKS_DIR.mkdir(parents=True, exist_ok=True)
    salvaged = seed_chunks_from_existing_zip()
    if salvaged:
        print(f"Salvaged {salvaged} complete 2-MiB chunks from existing partial file.", flush=True)

    tasks = []
    idx = 0
    for start in range(0, total_size, CHUNK_SIZE):
        end = min(start + CHUNK_SIZE - 1, total_size - 1)
        tasks.append((idx, start, end))
        idx += 1

    t0 = time.time()
    done_bytes = 0
    net_bytes = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futures = [ex.submit(download_chunk, t) for t in tasks]
        for i, fut in enumerate(concurrent.futures.as_completed(futures), start=1):
            _, nbytes, cached = fut.result()
            done_bytes += nbytes
            if not cached:
                net_bytes += nbytes
            if i % 15 == 0 or i == len(tasks):
                elapsed = max(time.time() - t0, 1e-6)
                rate = net_bytes / 1024 / elapsed
                print(
                    f"Progress: {i}/{len(tasks)} chunks "
                    f"({done_bytes / (1024 * 1024):.1f}/{total_size / (1024 * 1024):.1f} MiB, net {rate:.1f} KB/s)",
                    flush=True,
                )

    print("Assembling training.zip...", flush=True)
    tmp_zip = OUT_ZIP.with_suffix(".zip.tmp")
    with tmp_zip.open("wb") as out_f:
        for c_idx, _, _ in tasks:
            part_path = CHUNKS_DIR / f"chunk_{c_idx:04d}.part"
            out_f.write(part_path.read_bytes())
    tmp_zip.replace(OUT_ZIP)

    actual_size = OUT_ZIP.stat().st_size
    if actual_size != total_size:
        print(f"ERROR: size mismatch {actual_size} != {total_size}", file=sys.stderr)
        return 1

    print("Verifying ZIP integrity...", flush=True)
    with zipfile.ZipFile(OUT_ZIP, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            print(f"ERROR: corrupted zip member {bad}", file=sys.stderr)
            return 1
        print(f"ZIP OK! Members: {len(zf.namelist())}", flush=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
