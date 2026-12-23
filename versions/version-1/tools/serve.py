"""Local server for the ORBIX preview.

Same as `python -m http.server`, but every response tells the browser to check with the server before reusing
its saved copy (Cache-Control: no-cache). Unchanged files come back as "304 Not Modified" (no download),
changed files are always fetched, so pages loaded inside ORBIX are never out of date and the 14 MB Studio
is not downloaded again on every visit.

Run:  python serve.py            (serves the 'app' folder of this package on http://localhost:8000)
"""
import functools, http.server, os, socket, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    # A page asks for many images at once; the default queue of 5 waiting connections made the extra ones
    # fail with "connection refused" (blank images). Queue up to 256, and listen on IPv6 and IPv4 so
    # "localhost" works whichever address the browser tries first.
    request_queue_size = 256
    daemon_threads = True
    address_family = socket.AF_INET6

    def server_bind(self):
        try:
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        except OSError:
            pass
        super().server_bind()


if __name__ == '__main__':
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with Server(('::', PORT), handler) as httpd:
        print(f'ORBIX preview on http://localhost:{PORT}  (serving {ROOT}, browser checks for updates)', flush=True)
        httpd.serve_forever()
