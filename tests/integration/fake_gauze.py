#!/usr/bin/env python3
"""A stand-in for the gauze binary, used only to check the integration harness itself
(`tests/integration/run.sh --bin tests/integration/fake_gauze.py --offline`).

It answers every DNS query with NXDOMAIN over UDP and TCP and serves /api/health. Most
behaviour checks are expected to FAIL against it; the point is that the harness starts,
patches settings, talks to the server and reports without hanging.
"""
import json, os, socket, struct, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


data = arg("--data", ".")
dns_host, dns_port = arg("--dns", "127.0.0.1:53545").rsplit(":", 1)
web_host, web_port = arg("--web", "127.0.0.1:53585").rsplit(":", 1)
path = os.path.join(data, "gauze.json")
if not os.path.exists(path):
    json.dump({"version": 1, "profiles": []}, open(path, "w"))


def answer(q):
    if len(q) < 12:
        return None
    return q[:2] + bytes([0x81, 0x83]) + q[4:6] + b"\x00\x00\x00\x00\x00\x00" + q[12:]


def udp():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind((dns_host, int(dns_port)))
    while True:
        q, a = s.recvfrom(65535)
        r = answer(q)
        if r:
            s.sendto(r, a)


def tcp_conn(c):
    try:
        c.settimeout(2)
        n = struct.unpack("!H", c.recv(2))[0]
        r = answer(c.recv(n))
        if r:
            c.sendall(struct.pack("!H", len(r)) + r)
    except Exception:
        pass
    c.close()


def tcp():
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind((dns_host, int(dns_port)))
    s.listen(128)
    while True:
        c, _ = s.accept()
        threading.Thread(target=tcp_conn, args=(c,), daemon=True).start()


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b'{"ok": true, "version": "fake"}' if self.path == "/api/health" else b"{}"
        self.send_response(200 if self.path in ("/api/health", "/") else 401)
        self.end_headers()
        self.wfile.write(body)

    do_PUT = do_POST = lambda self: (self.send_response(401), self.end_headers())

    def log_message(self, *a):
        pass


threading.Thread(target=udp, daemon=True).start()
threading.Thread(target=tcp, daemon=True).start()
ThreadingHTTPServer((web_host, int(web_port)), H).serve_forever()
