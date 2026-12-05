"""Kinara dev server.  python tools/serve.py [port] [--dist]

Like `python -m http.server`, but tells the browser never to cache, so an edited module can't be mixed with an old one
(that mix causes errors such as "does not provide an export named ...").  Local development only.
"""
import functools, http.server, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
if '--dist' in sys.argv:
    ROOT = os.path.join(ROOT, 'dist')
PORT = next((int(a) for a in sys.argv[1:] if a.isdigit()), 5173)


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows registry entries can serve .js as text/plain, which browsers refuse for modules.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json'}

    def send_head(self):
        # ignore "has it changed?" requests, so an already-cached stale copy gets replaced too
        for h in ('If-Modified-Since', 'If-None-Match'):
            del self.headers[h]
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    print(f'Kinara: http://localhost:{PORT}/   (Ctrl+C to stop)')
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Handler, directory=ROOT)).serve_forever()
