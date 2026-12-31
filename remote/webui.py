"""Loopback-only UI transport shared by the kiosk and desktop manager."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import secrets
import threading
from urllib.parse import unquote, urlsplit


def serve(root, api, role):
    token = secrets.token_urlsafe(32)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, body, mime="application/json", status=200):
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                             "frame-src http://127.0.0.1:*; frame-ancestors 'none'; "
                             "base-uri 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            name = unquote(urlsplit(self.path).path).lstrip("/") or "live.html"
            path = (root / name).resolve()
            if not path.is_relative_to(root) or not path.is_file():
                return self.send_error(404)
            mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
            data = path.read_bytes()
            if name == "live.html":
                data = data.replace(b"DEVICE_ROLE", role.encode())
            if name.endswith(".css"):
                mime = "text/css"
            if name.endswith(".js"):
                mime = "text/javascript"
            self.send(data, mime)

        def do_POST(self):
            if (self.headers.get("Host") != host
                    or self.headers.get("Origin") != "http://" + host
                    or not secrets.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token)):
                return self.send_error(403)
            try:
                length = int(self.headers["Content-Length"])
                if length <= 0:
                    return self.send_error(400)
                if role == "manager" and self.path in ("/upload.dapp", "/upload.dplugin"):
                    result = api.upload(self.path[7:], self.rfile, length)
                elif self.path == "/api":
                    result = api(json.loads(self.rfile.read(length)))
                else:
                    return self.send_error(404)
                self.send(json.dumps({"value": result}).encode())
            except Exception as error:
                self.send(json.dumps({"error": str(error)[:500] or "Operation failed"}).encode(), status=400)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    host = "127.0.0.1:" + str(server.server_port)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, "http://" + host + "/#" + token
