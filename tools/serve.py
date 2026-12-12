# Local server for the site: `python3 -m http.server` plus Cache-Control: no-cache.
# Without it the browser guesses freshness for each ES module separately, and a
# reload can pair a new module with a stale one, which stops startup.
# It also answers byte ranges: Safari only plays <video> from servers that do.
# Usage: python3 tools/serve.py [port] [--lan]
#   With no port, the OS picks a free one and the browser opens that address.
#   --lan also lets phones on the same Wi-Fi open it (and anyone else on that network, while it runs).
#   The chosen address is printed, and written to tools/.serve-url for the checks.
import functools, http.server, os, pathlib, shutil, signal, socket, subprocess, sys, threading, webbrowser

args = [a for a in sys.argv[1:] if a != '--lan']
lan = '--lan' in sys.argv[1:]
chosen = int(args[0]) if args else 0
root = pathlib.Path(__file__).resolve().parent.parent
url_file = root / 'tools' / '.serve-url'

class Handler(http.server.SimpleHTTPRequestHandler):
    left = None  # bytes still to send for a range reply

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        if self.path.split('?', 1)[0] in ['/homecraft.json', '/examples/terry-home/homecraft.json']:
            self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def send_head(self):
        spec = self.headers.get('Range', '')
        path = self.translate_path(self.path)
        if not spec.startswith('bytes=') or not os.path.isfile(path):
            return super().send_head()
        first, _, last = spec[6:].split(',')[0].strip().partition('-')
        try:
            f = open(path, 'rb')
        except OSError:
            self.send_error(404)
            return None
        size = os.fstat(f.fileno()).st_size
        try:
            start, end = (int(first), int(last) if last else size - 1) if first else (size - int(last), size - 1)
        except ValueError:
            f.close()
            return super().send_head()
        start, end = max(0, start), min(end, size - 1)
        if start > end:
            f.close()
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.end_headers()
            return None
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        f.seek(start)
        self.left = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        if self.left is None:
            return super().copyfile(source, outputfile)
        while self.left > 0:
            chunk = source.read(min(64 * 1024, self.left))
            if not chunk:
                break
            outputfile.write(chunk)
            self.left -= len(chunk)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()

    def do_POST(self):
        clean_path = self.path.split('?', 1)[0]
        if clean_path == '/api/chat':
            import json, urllib.request, urllib.error
            length = int(self.headers.get('Content-Length', 0))
            body_bytes = self.rfile.read(length) if length > 0 else b'{}'

            # Only forward to the adapter started by this preview.
            try:
                if not dev_api_port or dev_api_proc.poll() is not None:
                    raise ConnectionError('Local chat adapter unavailable')
                fwd = urllib.request.Request(
                    f'http://127.0.0.1:{dev_api_port}/api/chat',
                    data=body_bytes,
                    headers={'Content-Type': 'application/json'},
                    method='POST',
                )
                with urllib.request.urlopen(fwd, timeout=20) as resp:
                    resp_bytes = resp.read()
                    self.send_response(resp.status)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Cache-Control', 'no-cache')
                    self.end_headers()
                    self.wfile.write(resp_bytes)
                    return
            except urllib.error.HTTPError as e:
                # The adapter answered (e.g. a 503/429/403 from api/chat.js's
                # own logic) — relay its body as-is rather than falling back.
                resp_bytes = e.read()
                self.send_response(e.code)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Cache-Control', 'no-cache')
                self.end_headers()
                self.wfile.write(resp_bytes)
                return
            except Exception:
                pass

            fallback = json.dumps({
                'unavailable': True,
            }).encode('utf-8')
            self.send_response(503)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.wfile.write(fallback)
            return

        self.send_error(404, 'Not Found')

host = '0.0.0.0' if lan else '127.0.0.1'
try:
    server = http.server.ThreadingHTTPServer((host, chosen), functools.partial(Handler, directory=str(root)))
except OSError:
    raise SystemExit(f'Port {chosen} is already in use.')

# Let Node bind a free loopback port and report it once it is listening.
# Start it after binding the site so a busy site port cannot orphan an adapter.
dev_api_proc = None
dev_api_port = None
node_bin = shutil.which('node')
if node_bin:
    dev_api_proc = subprocess.Popen(
        [node_bin, str(root / 'tools' / 'dev-api.mjs')],
        cwd=str(root), env={**os.environ, 'DEV_API_PORT': '0'},
        stdout=subprocess.PIPE, text=True,
    )
    with dev_api_proc.stdout as output:
        dev_api_port = output.readline().strip()
    if not dev_api_port.isdecimal():
        dev_api_port = None
        print('Local chat adapter failed to start. Serving the site without chat.', file=sys.stderr)
else:
    print('node not found on PATH — /api/chat will be unavailable locally.', flush=True)

port = server.server_address[1]
url = f'http://127.0.0.1:{port}/'
print(url, flush=True)
if lan:
    # The address this computer uses on the local network (nothing is sent).
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(('10.255.255.255', 1))
        print(f'http://{probe.getsockname()[0]}:{port}/   (phones on the same Wi-Fi)', flush=True)
    except OSError:
        pass
    finally:
        probe.close()
url_file.write_text(url)
def open_browser():
    try:
        webbrowser.open(url)
    except OSError:
        pass
if not chosen:
    threading.Timer(0.2, open_browser).start()
def stop(_signum, _frame):
    raise KeyboardInterrupt
for name in ('SIGTERM', 'SIGHUP'):
    if hasattr(signal, name):
        signal.signal(getattr(signal, name), stop)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
    if dev_api_proc:
        dev_api_proc.terminate()
        try:
            dev_api_proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            dev_api_proc.kill()
    try:
        if url_file.read_text() == url:
            url_file.unlink()
    except OSError:
        pass
