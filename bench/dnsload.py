#!/usr/bin/env python3
"""Small DNS load and timing tools for the Gauze benchmarks (standard library only).

  dnsload.py rate   --server 127.0.0.1:53542 --names FILE --qps 1000 --seconds 10 [--qtype A]
      Open-loop load at a fixed rate; prints one JSON line: sent, answered, lost, rcodes,
      p50/p90/p99/p999/max latency in microseconds. dnsperf reports only avg/min/max/stddev, and
      it measures a closed loop (it waits for answers), so this gives the percentiles at a rate a
      real house produces.

  dnsload.py ready  --server 127.0.0.1:53542 --name example.com [--expect-rcode 3] [--timeout 120]
      Polls every 5 ms until the server answers (and, with --expect-rcode, answers with that
      rcode, e.g. 3 = NXDOMAIN once the blocklist is live). Prints the seconds waited as JSON.
      Pass --since-epoch T to measure from a start time taken by the caller.

  dnsload.py garbage --server 127.0.0.1:53542 [--count 2000] [--seed 1]
      Sends malformed packets (empty, short headers, bad label lengths, compression loops,
      huge counts, random bytes) and prints how many got any reply. Used by the integration test.
"""

import argparse
import json
import os
import random
import select
import socket
import struct
import sys
import time

QTYPES = {"A": 1, "NS": 2, "CNAME": 5, "SOA": 6, "PTR": 12, "MX": 15, "TXT": 16, "AAAA": 28, "SRV": 33, "HTTPS": 65, "ANY": 255}


def parse_server(s):
    host, _, port = s.rpartition(":")
    return (host or "127.0.0.1", int(port))


def encode_name(name):
    out = bytearray()
    for label in name.strip(".").split("."):
        b = label.encode("idna") if label else b""
        if not b or len(b) > 63:
            return None
        out.append(len(b))
        out += b
    out.append(0)
    return bytes(out) if len(out) <= 255 else None


def query(qid, name, qtype=1):
    qn = encode_name(name)
    if qn is None:
        return None
    return struct.pack("!HHHHHH", qid, 0x0100, 1, 0, 0, 0) + qn + struct.pack("!HH", qtype, 1)


def load_names(path, limit=None):
    names = []
    with open(path) as f:
        for line in f:
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            name = line.split()[0]
            if encode_name(name) is not None:
                names.append(name)
            if limit and len(names) >= limit:
                break
    if not names:
        sys.exit("no usable names in %s" % path)
    return names


def pct(sorted_vals, p):
    if not sorted_vals:
        return None
    i = min(len(sorted_vals) - 1, int(round(p / 100.0 * (len(sorted_vals) - 1))))
    return sorted_vals[i]


def cmd_rate(a):
    server = parse_server(a.server)
    names = load_names(a.names)
    qtype = QTYPES[a.qtype]
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 << 20)
    sock.setblocking(False)
    total = int(a.qps * a.seconds)
    interval = 1.0 / a.qps
    pending = {}  # qid -> send time
    lat = []
    rcodes = {}
    sent = 0
    late = 0
    rng = random.Random(a.seed)
    ids = list(range(65536))
    rng.shuffle(ids)
    start = time.perf_counter()
    end_wait = None
    i = 0
    while True:
        now = time.perf_counter()
        # Send everything that is due (open loop: never wait for answers).
        while sent < total and now >= start + sent * interval:
            qid = ids[sent % 65536]
            if qid in pending:  # wrapped around with an answer still outstanding: count it lost
                del pending[qid]
            pkt = query(qid, names[i % len(names)], qtype)
            i += 1
            try:
                sock.sendto(pkt, server)
                pending[qid] = time.perf_counter()
            except (BlockingIOError, OSError):
                late += 1
            sent += 1
            now = time.perf_counter()
        if sent >= total and end_wait is None:
            end_wait = now + a.timeout
        if end_wait is not None and (not pending or now >= end_wait):
            break
        next_due = start + sent * interval if sent < total else now + 0.01
        r, _, _ = select.select([sock], [], [], max(0.0, min(next_due - now, 0.01)))
        if r:
            while True:
                try:
                    data, _ = sock.recvfrom(65535)
                except (BlockingIOError, OSError):
                    break
                t = time.perf_counter()
                if len(data) < 4:
                    continue
                qid = struct.unpack("!H", data[:2])[0]
                st = pending.pop(qid, None)
                if st is None:
                    continue
                lat.append((t - st) * 1e6)
                rc = data[3] & 0x0F
                rcodes[rc] = rcodes.get(rc, 0) + 1
    elapsed = time.perf_counter() - start
    lat.sort()
    res = {
        "mode": "rate", "server": a.server, "names": len(names), "qtype": a.qtype,
        "target_qps": a.qps, "seconds": round(elapsed, 2), "sent": sent, "answered": len(lat),
        "lost": sent - len(lat), "send_errors": late,
        "achieved_qps": round(len(lat) / elapsed, 1) if elapsed else 0,
        "rcodes": {str(k): v for k, v in sorted(rcodes.items())},
        "p50_us": round(pct(lat, 50) or 0, 1), "p90_us": round(pct(lat, 90) or 0, 1),
        "p99_us": round(pct(lat, 99) or 0, 1), "p999_us": round(pct(lat, 99.9) or 0, 1),
        "max_us": round(lat[-1], 1) if lat else 0,
    }
    print(json.dumps(res))


def cmd_ready(a):
    server = parse_server(a.server)
    start = a.since_epoch if a.since_epoch else time.time()
    deadline = time.time() + a.timeout
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(0.005)
    qid = 1
    first_answer = None
    while time.time() < deadline:
        qid = (qid + 1) & 0xFFFF
        try:
            sock.sendto(query(qid, a.name, QTYPES[a.qtype]), server)
            while True:
                data, _ = sock.recvfrom(65535)
                if len(data) >= 4 and struct.unpack("!H", data[:2])[0] == qid:
                    break
            rc = data[3] & 0x0F
            if first_answer is None:
                first_answer = time.time() - start
            if a.expect_rcode is None or rc == a.expect_rcode:
                print(json.dumps({"mode": "ready", "first_answer_s": round(first_answer, 3),
                                  "ready_s": round(time.time() - start, 3), "rcode": rc}))
                return
        except (socket.timeout, ConnectionRefusedError, OSError):
            pass
        time.sleep(0.005)
    print(json.dumps({"mode": "ready", "first_answer_s": first_answer, "ready_s": None, "timeout": a.timeout}))
    sys.exit(1)


def garbage_packets(rng, count):
    yield b""
    yield b"\x00"
    yield b"\x12\x34\x01"
    yield struct.pack("!HHHHHH", 1, 0x0100, 1, 0, 0, 0)  # question count 1, no question
    yield struct.pack("!HHHHHH", 2, 0x0100, 65535, 65535, 65535, 65535) + b"\x00\x00\x01\x00\x01"
    yield struct.pack("!HHHHHH", 3, 0x0100, 1, 0, 0, 0) + b"\x3f" + b"a" * 10  # label runs off the end
    yield struct.pack("!HHHHHH", 4, 0x0100, 1, 0, 0, 0) + b"\xc0\x0c\x00\x01\x00\x01"  # pointer to itself
    yield struct.pack("!HHHHHH", 5, 0x0100, 1, 0, 0, 0) + b"\xc0\x0e\xc0\x0c\x00\x01\x00\x01"  # pointer loop
    yield struct.pack("!HHHHHH", 6, 0x0100, 1, 0, 0, 0) + b"\x40" + b"a" * 64 + b"\x00\x00\x01\x00\x01"  # 64-byte label
    yield struct.pack("!HHHHHH", 7, 0x0100, 1, 0, 0, 0) + (b"\x3f" + b"a" * 63) * 5 + b"\x00\x00\x01\x00\x01"  # name > 255
    yield struct.pack("!HHHHHH", 8, 0x8100, 1, 0, 0, 0) + b"\x01a\x00\x00\x01\x00\x01"  # a response, not a query
    yield struct.pack("!HHHHHH", 9, 0x0100, 1, 0, 0, 1) + b"\x01a\x00\x00\x01\x00\x01" + b"\x00\x00\x29\xff\xff"  # truncated OPT
    yield struct.pack("!HHHHHH", 10, 0x0100, 1, 0, 0, 1) + b"\x01a\x00\x00\x01\x00\x01" + b"\x00\x00\x29\x10\x00\x00\x00\x00\x00\xff\xff"  # OPT rdlen past end
    yield struct.pack("!HHHHHH", 11, 0x7900, 1, 0, 0, 0) + b"\x01a\x00\x00\x01\x00\x01"  # odd opcode
    yield b"\xff" * 65000
    for n in range(count):
        size = rng.choice([1, 2, 5, 11, 12, 13, 17, 30, 64, 300, 512, 1500, 4096])
        b = bytearray(rng.getrandbits(8) for _ in range(size))
        if size >= 12 and rng.random() < 0.7:  # mostly plausible headers with junk bodies
            b[2] = 0x01
            b[4:6] = b"\x00\x01"
        yield bytes(b)


def cmd_garbage(a):
    server = parse_server(a.server)
    rng = random.Random(a.seed)
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(0.002)
    sent = replies = 0
    for pkt in garbage_packets(rng, a.count):
        try:
            sock.sendto(pkt, server)
            sent += 1
        except OSError:
            continue
        try:
            while True:
                sock.recvfrom(65535)
                replies += 1
        except (socket.timeout, OSError):
            pass
    print(json.dumps({"mode": "garbage", "sent": sent, "replies": replies}))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("rate")
    r.add_argument("--server", required=True)
    r.add_argument("--names", required=True)
    r.add_argument("--qps", type=float, default=1000)
    r.add_argument("--seconds", type=float, default=10)
    r.add_argument("--qtype", default="A", choices=sorted(QTYPES))
    r.add_argument("--timeout", type=float, default=3.0, help="seconds to wait for stragglers")
    r.add_argument("--seed", type=int, default=1)
    d = sub.add_parser("ready")
    d.add_argument("--server", required=True)
    d.add_argument("--name", default="example.com")
    d.add_argument("--qtype", default="A", choices=sorted(QTYPES))
    d.add_argument("--expect-rcode", type=int)
    d.add_argument("--timeout", type=float, default=120)
    d.add_argument("--since-epoch", type=float)
    g = sub.add_parser("garbage")
    g.add_argument("--server", required=True)
    g.add_argument("--count", type=int, default=2000)
    g.add_argument("--seed", type=int, default=1)
    a = p.parse_args()
    {"rate": cmd_rate, "ready": cmd_ready, "garbage": cmd_garbage}[a.cmd](a)


if __name__ == "__main__":
    main()
