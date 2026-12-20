"""Fetch the CC0 instruments used by the offline orchestra."""
import hashlib
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

SOURCE = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/'
destination = Path(sys.argv[1])
destination.mkdir(parents=True, exist_ok=True)


def fetch(row):
    checksum, name, path = row.split('\t')
    local = destination / name
    if local.is_file() and hashlib.sha256(local.read_bytes()).hexdigest() == checksum:
        return
    with urlopen(SOURCE + quote(path), timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError('Unexpected sample content for ' + path)
    local.write_bytes(data)


entries = Path(__file__).with_name('library.tsv').read_text().splitlines()
with ThreadPoolExecutor(max_workers=6) as workers:
    list(workers.map(fetch, entries))
print('Verified', len(entries), 'samples')
