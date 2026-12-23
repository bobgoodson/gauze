# Blood notes (bugs and papercuts met while building Gauze)

Version: blood 0.0.19 (#54f5e63e) on macOS arm64 unless stated. Checked against anomalyco/blood on 23 Dec 2026: see ~/Projects/blood-ideas/blood-issues-filed-23dec.md.

## 1. A dependency's manifest caps are all-or-nothing (papercut, design) [GitHub: not filed: design]

`pkg/tls` declares `caps: [.Fs]` only because `TrustStore.system()` reads the OS root store.
Any package depending on `tls` (or `http`, `tls.io`) must therefore hold `.Fs`, even if it never
calls that function. A DNS core that wants to prove "no filesystem" can't use the stock TLS.
Repro: package with `caps: [.Net]` and `Dep { name: "tls", source: .Blood, caps: [] }` ->
`pkg: tls exceeds its package.blood edge: capability Fs`; with `caps: [.Fs]` on the Dep ->
`core/package.blood hands 'tls' the capability 'Fs' it may not reach`.
Workaround: vendored as `gauze_tls` with `system()` removed. Suggestion: split the OS-roots
function into its own tiny package, or let manifests scope caps per function/namespace.

## 2. Cross-compiling to Linux needs a sysroot (expected, undocumented in the skill) [GitHub: not filed: docs]

`blood build --target x86_64-unknown-linux-gnu` from macOS fails at link (`unable to find
library -lc`, `crtendS.o`). `BLOOD_SYSROOT` / `BLOOD_MUSL_SYSROOT` exist in the driver but
aren't in `blood guide`. (See packaging notes for what worked.)
What worked (track/ops, `packaging/fetch-toolchains.sh`): target `<arch>-unknown-linux-musl`
(not `-gnu`), `BLOOD_MUSL_SYSROOT` = Alpine `musl` + `musl-dev` apks unpacked (the driver accepts
`usr/lib` once it sees `lib/ld-musl-<arch>.so.1`). That alone still fails: clang's Linux driver
then wants GCC's `crtbeginT.o`, `-lgcc`, `-lgcc_eh`, which a Mac lacks. Fix: a `BLOOD_CC` wrapper
(name must end in `-clang` so the driver treats it as clang) that appends
`-fuse-ld=lld --rtlib=compiler-rt --unwindlib=none -resource-dir=<dir>` on link lines, with
`<dir>/lib/linux/` holding Alpine's `libclang_rt.builtins-<arch>.a` + `clang_rt.crtbegin/end`.
Result: fully static ELF, `--release` works (LTO included). Not run (no qemu/VM on this Mac).
Papercut: a cross build ignores `BLOOD_CPU` values other than `generic` (docs/blood-defaults.md),
so from a Mac the x86_64 choice is x86-64-v3 (AVX2, default) or `generic`; no `x86-64-v2`.

## 3. Stripping a macOS build breaks its signature (papercut, platform) [GitHub: not filed: not Blood]

`strip -x` on Blood's arm64 Mach-O output invalidates the ad-hoc signature (`codesign -v`:
"invalid signature"), and macOS kills unsigned arm64 binaries at launch. Blood's output has no
debug info anyway (351 KB either way); re-signing with `codesign -s - -f` makes it 16 KB larger.
Workaround: don't strip macOS builds. Linux ELF output from `--target` is already stripped.

## 4. `out.slice_mut(a, b)[0] = x` is `invalid_place` (papercut) [GitHub: not filed: intended]

Writing one byte of a `Bytes` needs a place; the obvious spelling is refused. Workaround: build
the bytes in order with `push_byte`, or bind `let s = out.slice_mut(a, b)` first.

## 5. Library `needs` aren't checked against the package's caps (by design, worth documenting) [GitHub: dup of #952]

`caps` limit what a package may *provide*, not what its functions may *need*: a function in a
`caps: [.Net]` package can declare `needs { std.sys.Fs }` and an all-caps app can satisfy it.
The guarantee comes from the `needs` row of the entry point (`gauze.core.serve`) plus the
package being unable to provide host layers itself. Fine, but the guide's wording ("allow only
some of .Fs .Net ...") suggests a stronger rule.
**Confirmed 23 Dec 2026** (also found independently by the Your-year project's reviewer): a
dependency's narrower `caps` list does not stop its functions requiring more; only the root's
permissions bound the program. What does hold, tested: (a) needs rows are checked transitively
across packages (a three-deep helper in another package needing `std.sys.Fs`, called from
`gauze.core.handle`, refuses the check and `blood build gauze.main`); (b) `provide` of a host
layer (`SystemFs`, `Libc`) in any non-entry function is refused, whatever the package's caps;
(c) Blood code can't call an `@export` root. Repro: workspace member `evil` with
`pub fn note(b: [u8]) needs { std.sys.Fs } { ... }` called from a function whose needs row lacks
Fs -> `this call needs std.sys.Fs`; same function with no needs row and
`provide { std.sys.SystemFs } { ... }` inside -> `cannot provide layer std.sys.SystemFs in a
non-entry function`. Suggestion: enforce a package's `caps` as a ceiling on the needs rows of
its own public functions too, so manifests can state a privacy boundary on their own.

## 6. `std.text.with_capacity` makes a function "host effectful" (papercut) [GitHub: commented on #1260]

A pure parser that starts its output with `let s: str = std.text.with_capacity(32)` can't be
used from a tape/seeded test: `blood test` refuses it with `host effects require native
execution` (the VM engine is needed for `mut t: std.Tape`). `let s: str = ""` works. Same
family as the documented `str.clear()` trap, but with_capacity isn't listed there.
Repro: `test "p" (seed: u64, mut t: std.Tape) { let x = t.pick(3); let s: str =
std.text.with_capacity(32); assert s.len() == 0 || x < 5 }`. Blood 0.0.19.

## 7. Tape tests hit "VM byte cap spent (67108864)" quickly (papercut) [GitHub: not filed]

A seeded fuzz test that parses and re-writes ~30 small DNS packets per case runs out of the
VM's 64 MiB byte budget (cumulative allocation, not live memory). Workaround: fewer packets
per case and more seeds (`--seeds 0:N`). The cap isn't adjustable from the CLI or test.

## 8. No `SO_BROADCAST` in `std.sys.Net` (gap, matters for DHCP) [GitHub: filed #2419]

`std.sys.Net` has no socket-option op, so a `caps: [.Net]` package can't send to
`255.255.255.255` (the kernel refuses with `EACCES` without `SO_BROADCAST`). `std.os.set_option`
can do it but needs `std.os.Libc`, i.e. `ffi: Ffi {}` in the manifest. A DHCP server (and any
LAN discovery protocol) needs it. Workaround in Gauze: `gauze.dhcp.Broadcast` service whose
default layer refuses; the app (which declares `ffi: Ffi {}`) supplies a layer calling
`std.os.set_option(fd, SOL_SOCKET, SO_BROADCAST, 1)` (see `dhcp/README.md`). Also: a layer op
in an `ffi` package can't `provide { std.os.Libc }` itself (`service_wiring`); the layer must
declare `needs { std.os.Libc }` and a root provides it. Suggestion: `Net.set_broadcast(fd, on)`.

## 9. A tape test written `(mut t: std.Tape)` alone is refused with `bad_test_arg` (papercut) [GitHub: dup of #226]

`test "x" (mut t: std.Tape) { .. }` -> `[solve] unsupported link: bad_test_arg`. It must be
`(seed: u64, mut t: std.Tape)`. The guide says "`(seed: u64)` seeds it; optional `mut t:
std.Tape` takes the tape", which reads as if the tape alone is fine. A clearer message would help.

## 10. `@overflow(wrap)` is not a block attribute (papercut) [GitHub: not filed]

`@overflow(wrap) { x << 13 }` inside a body is a `syntax_error` ("expected an unescaped
identifier"); it only goes on a `fn`. Workaround: a tiny `@overflow(wrap) priv fn`.

## 11. Derived `std.Json` enums can't tolerate an unknown variant (papercut) [GitHub: dup of #333]

A settings file written by a newer program with a new enum variant fails the whole
`std.json.decode<Settings>` (`Bad`), so older versions can't load it. There is no
`@std.Json(fallback: ...)`/`other` attribute. Workaround in `gauze.config`: hand-written
`impl std.Json` per enum (`std.json.get_str` + a name table, unknown -> a safe variant).
Suggestion: a variant-level `@std.Json(other: true)` like serde's `#[serde(other)]`.

## 12. A seeded Tape test needs `(seed: u64, mut t: std.Tape)`, not just the tape (papercut) [GitHub: dup of #226]

`blood guide testing` says "`(seed: u64)` seeds it; optional `mut t: std.Tape` takes the tape",
which reads as if `test "x" (mut t: std.Tape) { .. }` works. It is refused at solve time with
`unsupported link: bad_test_arg`, no hint. `test "x" (seed: u64, mut t: std.Tape)` works (and
`--fuzz 60s` then searches it). Suggestion: accept the tape alone, or name the fix.

## 13. A workspace member can't be a symlink (papercut) [GitHub: not filed: intended]

Benchmarking a pure package against files needs a `main` with `.Fs`, which can't live in the
`caps: []` package. A temp workspace with the package symlinked in is refused:
`error: filter: is a symbolic link, and a package path is a real directory inside the checkout`.
Workaround: `rsync` a copy into the temp workspace before each build.

## 14. `Map<u64, u16>.get_view(k)` gives `view u16`, which won't return as `u16` (papercut) [GitHub: dup of #2231]

`if m.get_view(k) is .Some(v) { return .Some(v) }` in a fn returning `Option<u16>` is
`type_mismatch: expected u16, found view u16` ("respell the value's own declaration"). For a
`Copy` value a view could just copy. Workaround: `m.lookup(k)` (clones; free for `Copy`).

## 15. `for d in mut v { d.list.retain { .. } }` refused as `block_expand` (papercut) [GitHub: not filed: known limit]

`a mut argument that is not a place cannot be expanded yet`. Workaround: index loop and
rebuild the inner `Vec`, then assign `v[i].list = keep`.

## 16. A `str` slice bound as `let x: str = s[a..b]` is still a view of `s` (papercut) [GitHub: filed #2417]

Returning `(x, ..)` or storing it gives `view_escapes` / "a value that is kept must be owned",
even with the `str` (not `view str`) annotation. Workaround: `.clone()` where it is kept.

## 17. `std.sys.Fs.write_atomic` always creates the file 0644 (papercut) [GitHub: not filed: AtomicFile.create(path, mode) exists]

No mode parameter, so a secret-holding file needs a hand-rolled temp + `open_mode_os(..,
CreateNew, 0o600)` + `write_all` + `rename` (Gauze's `gauze.store.write_private`).

## 18. No uid / "am I root" in std.sys (gap) [GitHub: not filed]

Gauze asks `id -u` through `std.sys.Process` to decide whether it may bind port 53.

## 19. No receive timeout on sockets (gap) [GitHub: not filed]

`std.sys.Net.recv` blocks forever; `gauze status` uses `set_nonblocking` + polling with
`Clock.sleep` instead.

## 20. `std.sys.Net` can't name the peer of an accepted socket (gap) [GitHub: dup of #315]

`accept` / `accept_nonblocking` return only an `Fd`; the peer address is `std.os.peer_addr`,
which needs `std.os.Libc` (so `ffi`). A `.Net`-only package (the dashboard) therefore can't
rate-limit sign-ins per client address. Workaround: one house-wide limit (10 tries a minute).
Suggestion: `accept_from(listener) -> (Fd, SocketAddr)` or `Net.peer(fd)`.
Update: solved with a one-symbol package (`peer/`, `ffi: Ffi { symbols: ["getpeername"] }`,
`shareable extern service`) that the app provides in `main`.

## 21. Only the manifest's `entry` can be a program root (papercut) [GitHub: dup of #399]

A second `main` (a dev server in a library or the app package) is refused (`service_wiring` /
`[solve] unsupported generics`), so trying a library's server by hand needs a long-running
`test` plus `curl`. Suggestion: allow extra roots under `blood run FILE` or `--entry`.

## 22. `std.Poll` is reachable from a `.Net` package by providing `std.sys.Poll.Live` (note) [GitHub: note]

`gauze_web` (caps `.Net .Clock .Random .Scheduler`) can `provide { std.sys.Poll.Live }` inside a
function that only `needs { std.sys.Net }`, so a poll-loop server doesn't change the public
`needs` row. Worth documenting which manifest cap covers `Poll` (it's `.Net`).

## 23. `std.text.ascii_lower_str(x)` result borrows `x` (papercut) [GitHub: commented on #363]

`let name = std.text.ascii_lower_str(line[0..k])` is `view_escapes`; pass an owned
`line[0..k].clone()`. Same for `registrable_domain(nm)` inside `Map.for_each`: the closure's
key view can't flow into a stored value even through a function returning an owned `str`;
iterate `keys_view()` with an index instead.

## 24. Embedding ~50 KB of bytes as `[u8; N]` byte literals works well (note, not a bug) [GitHub: note]

`web/assets.blood` (generated by `web/ui/embed.py`) holds the gzipped dashboard as
`const ASSET_n: [u8; N] = b"...\x8b..."` constants (printable ASCII kept literal, the rest as
`\xNN`), copied into a `Vec<u8>` with `Vec.with_capacity_u8(n)` + `push_bytes`. A 60 KB constant
checked and tested in ~2 s; the whole workspace `blood check` stays ~2.5 s. Papercut met on
the way: `let mut` is now a hard parse error ("locals are mutable until borrowed"), so older
snippets need `let`.

## 25. No peer address for an accepted TCP connection in `std.sys.Net` (gap) [GitHub: dup of #315]

`std.sys.Net.accept` returns only an `Fd`. `std.os.peer_addr` exists but needs `Libc` (not
grantable to a `[.Net, ...]` package) and is IPv4-only. A DNS server needs the client address
for per-device policy, so Gauze's TCP path guesses it (the UDP client that was just sent a TC
answer) and otherwise uses the default profile. Wanted: `accept` returning `(Fd, SocketAddr)`
or a `Net.peer_addr(fd)`. Blood 0.0.19.

## 26. `let x = mut l.stats` is a syntax error; `mut` borrows only exist as arguments (papercut) [GitHub: not filed]

Taking a mutable alias of a field to shorten a block of updates isn't possible; you repeat
`l.stats.` or pass `mut l.stats` to a helper. Not wrong, but the error ("expected expression")
doesn't hint at the helper-function spelling.

## 27. `assert` in a helper with `defer`-released linear values is refused (papercut) [GitHub: dup of #380 (closed)]

In a non-test `fn` holding `defer Shared.release_mutex(move live)`, an `assert` is refused with
`linear_not_consumed` on `live` (the assert's exit skips the defer). Works fine in `test` bodies.
Workaround: return the values and assert in the test. The message names the linear value but
not the `assert` as the exit path.

## 28. The test verdict cache ignores environment variables (papercut) [GitHub: didn't reproduce minimally]

A test gated on `std.sys.Env.var("GAUZE_LIVE")` passes as a skip, and a later
`GAUZE_LIVE=1 blood test` reuses the cached "passed" verdict without running it.
`BLOOD_NO_VERDICT_CACHE=1` is needed. Either key the cache on env reads or document it.

## 29. `if m.modify(k) { mut v => ... } { ... }` is refused; parenthesise the closure (papercut) [GitHub: not filed]

Trailing-brace closures can't appear in an `if` condition; the error message is clear and
suggests `m.modify(k, { mut v => ... })`. Noted only because it is easy to hit with `modify`.

## 30. A package without `ffi` can't provide a dependency's extern service, even in a test (papercut) [GitHub: didn't reproduce minimally]

`gauze_web` depends on `gauze_peer` with `allow_ffi: true`, but `provide { gauze.peer.PeerSys }`
in a web `test` is refused ("package does not declare capability `.Ffi`"), although the guide
says a direct dependency with that flag lets `main` or a test provide it. The loopback server
tests moved to the app package. Also: an `@export` function can't be called from Blood, so a
package can't wrap its own extern service behind a needs-free function.

## 31. A closure inside a closure argument is refused (papercut) [GitHub: same family as #1108]

Inside `update(live) { mut s => ... }`, `s.devices.retain { d => ... }` is "a closure is
second-class"; a plain `for` loop works. `with_mutex` closures nest fine.

## 32. No `Vec<u8>` method to append a byte slice (papercut) [GitHub: not filed]

`push_bytes_from` exists on `std.bytes.Bytes`, not `Vec<u8>`; use `slice.to_vec()` or go
through `str`.

## 33. A Dep's `caps` don't stop a library reaching Fs when its caller grants it (gap, important) [GitHub: dup of #952; a related issue was reported privately to the Blood team]

With `Dep { name: "gauze_core", caps: [.Net, .Clock, .Random, .Scheduler] }` in the app's
manifest, a function in core that needs `std.sys.Fs`, reached from `gauze.core.serve`, still
**builds** once `serve`'s needs row names `std.sys.Fs` and the app root provides it. What *is*
enforced: every function's `needs` row (core code can't touch Fs without the row of every caller
up to `serve` saying so; the app's `run` row then has to list it too). So the privacy guarantee
is really "the signature of `gauze.core.serve` is `needs { Net, Clock, Random, Tasks,
gauze.peer.PeerSys }`", checked by the compiler for every call inside it, not "the manifest
forbids it"; `tests/privacy_probe.sh` pins that signature. Wanted: Dep caps enforced against the
needs rows reachable through that dependency. Blood 0.0.19.

## Blood 0.0.19 on Linux (GitHub Actions, 23 Dec 2026)
No Blood issues on Linux. On `ubuntu-24.04` (x86_64) and `ubuntu-24.04-arm` (arm64), with the
official installer and Ubuntu's clang 18 + `musl-dev`: `blood check`, `blood test` (443 of 443),
`blood build --release --target <arch>-unknown-linux-musl` with `BLOOD_CPU=generic` (static, no
sysroot or wrapper needed: Debian's musl-dev layout is what the driver looks for), the integration,
smoke and privacy tests all passed first time. The macOS-hosted musl route
(`packaging/fetch-toolchains.sh` + wrapper) also works unchanged on Linux with `GAUZE_LLVM` set to
clang 18's bin dir. The only failure was ours: `tests/smoke.sh` used BSD `stat -f`.
