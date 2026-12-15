"""Prepare the runtime and optionally serve SOLO on loopback."""
from hashlib import sha256
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
import argparse
import urllib.request

root = Path(__file__).resolve().parent
runtime = root / 'vendor' / 'ort-wasm-simd-threaded.asyncify.wasm'
url = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/' + runtime.name
digest = 'babec0bbddb6d3082623b99b7e1391b75e0729bcca076ff8424d7753af97fada'

def prepare():
    if runtime.exists() and sha256(runtime.read_bytes()).hexdigest() == digest:
        return
    print('Downloading ONNX Runtime Web 1.23.2 (25.5 MB)', flush=True)
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read(25499391)
    if sha256(data).hexdigest() != digest:
        raise SystemExit('Runtime verification failed. Check your connection and retry.')
    tmp = runtime.with_suffix('.part')
    tmp.write_bytes(data)
    tmp.replace(runtime)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepare-only', action='store_true')
    args = parser.parse_args()
    prepare()
    print('Runtime verified.', flush=True)
    if not args.prepare_only:
        class Handler(SimpleHTTPRequestHandler):
            extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                              '.wasm': 'application/wasm', '.mjs': 'text/javascript'}
        with ThreadingHTTPServer(('127.0.0.1', 8080), partial(Handler, directory=str(root))) as server:
            print('Open http://127.0.0.1:8080/', flush=True)
            server.serve_forever()
