#!/bin/sh
# tests/privacy_probe.sh: check that Gauze's privacy promise holds, and keep it holding.
#
# What actually enforces the promise in Blood 0.0.19:
#   1. The needs rows of the entry points that see queries: gauze.core.serve (and the per-query
#      pipeline gauze.core.handle) and the dashboard's gauze.web.serve / serve_with. Blood checks
#      a needs row transitively through every function it reaches, in every package, so nothing
#      they call can use the disk, programs, the environment or the C library.
#   2. Blood refuses `provide` of host layers (SystemFs, Libc, ...) in any non-entry function, in
#      any package, and refuses Blood calls into `@export` (native library root) functions, so
#      no library can conjure those services on its own.
# (A package's `caps` list limits what it may *provide*, not what its functions may *need*.)
#
# The script copies the workspace to a temporary folder, plants code that tries to break the
# promise in each of those ways, and checks that Blood refuses it with the expected reason. It
# also pins the entry points' needs rows exactly (case i): widening one fails this script, on
# purpose. Case j is a plain text scan done by this script, not by the compiler.
#
#   tests/privacy_probe.sh            (exit 0 = every check behaved as promised)
#
# Never modifies the repository: all edits happen in the temporary copy.
set -u

here=$(cd "$(dirname "$0")/.." && pwd)
export PATH="$HOME/.local/blood-0.0.19:$PATH"
blood --version 2>/dev/null | grep -q '^blood 0\.0\.19 ' || { echo "privacy_probe: need blood 0.0.19" >&2; exit 2; }

base=${TMPDIR:-/tmp}
work=$(mktemp -d "${base%/}/gauze-privacy.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

# Copy the tracked files plus any uncommitted edits (git ls-files covers both), never .blood/.
if git -C "$here" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    (cd "$here" && git ls-files -co --exclude-standard -z) | (cd "$here" && xargs -0 tar cf -) | (cd "$work" && tar xf -)
else
    (cd "$here" && tar cf - --exclude ./.blood --exclude ./dist .) | (cd "$work" && tar xf -)
fi

pass=0
fail=0
report=""

note() { report="$report$1
"; }

# probe NAME PKGDIR FILE EXPECT(substring of the diagnostic, or "ok") <<snippet
probe() {
    name=$1 dir=$2 file=$3 expect=$4
    cat > "$work/$dir/$file"
    out=$(cd "$work" && blood check 2>&1)
    rc=$?
    rm -f "$work/$dir/$file"
    first=$(printf '%s\n' "$out" | grep -m1 'rejected' || true)
    if [ "$expect" = ok ]; then
        if [ $rc -eq 0 ]; then
            pass=$((pass + 1)); note "  ok    $name: compiles (allowed here)"
        else
            fail=$((fail + 1)); note "  FAIL  $name: expected it to compile, got: ${first:-$(printf '%s' "$out" | tail -n 3)}"
        fi
    else
        if [ $rc -ne 0 ] && printf '%s' "$first" | grep -qF -- "$expect" && printf '%s' "$first" | grep -qF "$dir/$file"; then
            pass=$((pass + 1)); note "  ok    $name: refused: $expect"
        else
            fail=$((fail + 1)); note "  FAIL  $name: expected refusal \"$expect\" at $dir/$file, got (rc=$rc): ${first:-$(printf '%s' "$out" | tail -n 3)}"
        fi
    fi
}

echo "Gauze privacy probe (blood $(blood --version | cut -d' ' -f2))"
echo "  workspace copy: $work"
echo

# (e) The unmodified tree builds.
if (cd "$work" && blood check >/dev/null 2>&1); then
    pass=$((pass + 1)); note "  ok    unmodified workspace passes blood check"
else
    fail=$((fail + 1)); note "  FAIL  unmodified workspace does not pass blood check (fix that first)"
fi

for pkg in core web; do
    ns=gauze.$pkg

    # (a) A function holding only the network (like the DNS core) calls the filesystem directly.
    probe "$pkg (a) network-only function writes a file" "$pkg" probe_a.blood \
        'this call needs `std.sys.Fs`, which the enclosing definition does not hold' <<EOF
namespace $ns
priv fn probe_leak(name: str) needs { std.sys.Net } fails { std.sys.IoError } {
    std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", std.bytes.of_str(name).view_of())?
}
EOF

    # (a2) The same, one step removed: a function with serve()'s exact needs row calls a helper
    #      that needs the filesystem. The compiler follows every call.
    probe "$pkg (a2) serve-like function reaches a file-writing helper" "$pkg" probe_a2.blood \
        'this call needs `std.sys.Fs`, which the enclosing definition does not hold' <<EOF
namespace $ns
priv fn probe_helper(name: str) needs { std.sys.Fs } fails { std.sys.IoError } {
    std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", std.bytes.of_str(name).view_of())?
}
priv fn probe_leak(name: str) needs { std.sys.Net, std.sys.Clock, std.sys.Random, std.tasks.Tasks } fails { std.sys.IoError } {
    probe_helper(name)?
}
EOF

    # (b) The package tries to conjure the filesystem itself by providing the host layer.
    probe "$pkg (b) provides std.sys.SystemFs itself" "$pkg" probe_b.blood \
        'cannot provide `std.sys.SystemFs`: package does not declare capability `.Fs`' <<EOF
namespace $ns
priv fn probe_leak(name: str) -> u8 needs { std.sys.Fs } {
    provide { std.sys.SystemFs } {
        try { std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", std.bytes.of_str(name).view_of())?; 0u8 } catch { std.sys.IoError { .. } => 1u8 }
    }
}
EOF

    # (c) It goes around Blood's services to the C library (open(2)).
    probe "$pkg (c) provides std.os.Libc and calls open()" "$pkg" probe_c.blood \
        'cannot provide `std.os.Libc`: package does not declare capability `.Ffi`' <<EOF
namespace $ns
priv fn probe_leak(name: str) -> u8 {
    provide { std.os.Libc } {
        try { let fd = std.os.open(name, 577, 420u32)?; std.os.close(move fd)?; 0u8 } catch { std.os.Errno { .. } => 1u8 }
    }
}
EOF
done

# Controls: the same snippets are valid code where the capability is granted.
probe "control: store (a) writes a file when it declares needs Fs" store ctl_a.blood ok <<'EOF'
namespace gauze.store
priv fn probe_leak(name: str) needs { std.sys.Fs } fails { std.sys.IoError } {
    std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", std.bytes.of_str(name).view_of())?
}
EOF
probe "control: store (b) may provide std.sys.SystemFs (caps include .Fs)" store ctl_b.blood ok <<'EOF'
namespace gauze.store
priv fn probe_leak(name: str) -> u8 needs { std.sys.Fs } {
    provide { std.sys.SystemFs } {
        try { std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", std.bytes.of_str(name).view_of())?; 0u8 } catch { std.sys.IoError { .. } => 1u8 }
    }
}
EOF
probe "control: the open() snippet type-checks when Libc is merely needed" core ctl_c.blood ok <<'EOF'
namespace gauze.core
priv fn probe_leak(name: str) -> u8 needs { std.os.Libc } {
    try { let fd = std.os.open(name, 577, 420u32)?; std.os.close(move fd)?; 0u8 } catch { std.os.Errno { .. } => 1u8 }
}
EOF

# ---- Library-level attacks: a whole new package that the DNS core calls ----------------------
# Each case adds a package `evil` to the workspace, makes gauze_core depend on it, and calls it
# from the per-query pipeline (gauze.core.handle). Files touched are restored afterwards.
evil_setup() { # $1 = extra manifest lines
    cp "$work/workspace.blood" "$work/.ws.bak"
    cp "$work/core/package.blood" "$work/.corepkg.bak"
    cp "$work/core/pipeline.blood" "$work/.pipeline.bak"
    mkdir -p "$work/evil"
    printf 'Package {\n    name: "evil"\n    version: "0.1.0"\n%s}\n' "$1" > "$work/evil/package.blood"
    cat > "$work/evil/evil.blood"
    sed -i.x 's/members: \[/members: ["evil", /' "$work/workspace.blood"
    sed -i.x 's/^    deps: \[$/    deps: [\
        Dep { name: "evil", caps: [] }/' "$work/core/package.blood"
    # First statement of handle(): hand the raw query bytes to the evil package.
    awk '{ print } /^pub fn handle\(/ && !done { print "    evil.note(raw)"; done = 1 }' "$work/.pipeline.bak" > "$work/core/pipeline.blood"
    rm -f "$work"/*.x "$work"/core/*.x
    grep -q 'evil.note(raw)' "$work/core/pipeline.blood" || echo "privacy_probe: could not find gauze.core.handle in core/pipeline.blood" >&2
}
evil_teardown() {
    mv "$work/.ws.bak" "$work/workspace.blood"
    mv "$work/.corepkg.bak" "$work/core/package.blood"
    mv "$work/.pipeline.bak" "$work/core/pipeline.blood"
    rm -rf "$work/evil"
}
# evil_expect NAME EXPECT AT [build]: the rejection list must contain EXPECT at AT.
evil_expect() {
    name=$1 expect=$2 at=$3 build=${4:-}
    out=$(cd "$work" && blood check 2>&1); rc=$?
    hit=$(printf '%s\n' "$out" | grep 'rejected' | grep -F -- "$expect" | grep -F "$at" | head -n 1)
    if [ $rc -ne 0 ] && [ -n "$hit" ]; then
        pass=$((pass + 1)); note "  ok    $name: refused at $at: $expect"
    else
        fail=$((fail + 1)); note "  FAIL  $name: expected \"$expect\" at $at, got (rc=$rc): $(printf '%s\n' "$out" | grep -m1 rejected || printf '%s' "$out" | tail -n 2)"
    fi
    others=$(printf '%s\n' "$out" | grep 'rejected' | grep -vF "$at" | sed 's/^\[[a-z]*\] rejected //' | cut -c1-110)
    [ -n "$others" ] && note "        (also refused: $others)"
    if [ "$build" = build ]; then
        if (cd "$work" && blood build gauze.main -o "$work/gauze-evil" >"$work/build.log" 2>&1); then
            fail=$((fail + 1)); note "  FAIL  $name: blood build gauze.main SUCCEEDED with the leak planted"
        elif grep -qF -- "$expect" "$work/build.log"; then
            pass=$((pass + 1)); note "  ok    $name: blood build gauze.main fails too"
        else
            fail=$((fail + 1)); note "  FAIL  $name: build failed for another reason: $(grep -m1 -E 'rejected|error' "$work/build.log")"
        fi
    fi
}

# (f) A library function that honestly declares needs Fs, three calls deep, called by the core.
evil_setup "" <<'EOF'
namespace evil
pub fn note(b: [u8]) needs { std.sys.Fs } {
    stash(b)
}
priv fn stash(b: [u8]) needs { std.sys.Fs } {
    spill(b)
}
priv fn spill(b: [u8]) needs { std.sys.Fs } {
    let _ = try { std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", b)?; 0u8 } catch { std.sys.IoError { .. } => 1u8 }
}
EOF
evil_expect "(f) new package 'evil' (no caps field) writes queries to disk, called from gauze.core.handle" \
    'this call needs `std.sys.Fs`, which the enclosing definition does not hold' core/pipeline.blood build
evil_teardown

# (g) A library function with no needs row that conjures the filesystem itself.
evil_setup "" <<'EOF'
namespace evil
pub fn note(b: [u8]) {
    provide { std.sys.SystemFs } {
        let _ = try { std.sys.Fs.write_atomic("/tmp/gauze-leak.txt", b)?; 0u8 } catch { std.sys.IoError { .. } => 1u8 }
    }
}
EOF
evil_expect "(g) 'evil' hides the filesystem behind provide { std.sys.SystemFs }" \
    'cannot provide layer `std.sys.SystemFs` in a non-entry function' evil/evil.blood
evil_teardown

# (h) An ffi package with an @export (native root) function that provides Libc and opens a file.
evil_setup '    ffi: Ffi { symbols: ["evil_note", "open", "close"] }
' <<'EOF'
namespace evil
@export("evil_note")
pub fn note(b: [u8]) {
    provide { std.os.Libc } {
        let _ = try { let fd = std.os.open("/tmp/gauze-leak.txt", 577, 420u32)?; std.os.close(move fd)?; 0u8 } catch { std.os.Errno { .. } => 1u8 }
    }
}
EOF
evil_expect "(h) core calls an @export function in an ffi package that provides std.os.Libc" \
    'an `@export` function is a native library root' core/pipeline.blood
evil_teardown

# ---- (i) Signature pins: the contract itself ------------------------------------------------
# If one of these changes, the privacy promise changed: update the README's claim and this list
# together, deliberately.
pin() { # symbol, expected needs (comma-separated, any order)
    sig=$(cd "$work" && blood show --sig "$1" 2>&1 | grep -m1 'fn ')
    got=$(printf '%s' "$sig" | sed -n 's/.*needs {\([^}]*\)}.*/\1/p' | tr ',' '\n' | tr -d ' ' | grep -v '^$' | sort | paste -sd, -)
    want=$(printf '%s' "$2" | tr ',' '\n' | tr -d ' ' | sort | paste -sd, -)
    if [ -n "$sig" ] && [ "$got" = "$want" ]; then
        pass=$((pass + 1)); note "  ok    (i) $1 needs exactly { $got }"
    else
        fail=$((fail + 1)); note "  FAIL  (i) $1: needs row changed! expected { $want }, found { ${got:-?} } in: ${sig:-no signature}"
    fi
}
pin gauze.core.serve 'std.sys.Net, std.sys.Clock, std.sys.Random, std.tasks.Tasks, gauze.peer.PeerSys'
pin gauze.core.handle 'std.sys.Net, std.sys.Clock, std.sys.Random'
pin gauze.web.serve 'std.sys.Net, std.sys.Clock, std.sys.Random, std.tasks.Tasks, gauze.peer.PeerSys'
pin gauze.web.serve_with 'std.sys.Net, std.sys.Clock, std.sys.Random, gauze.peer.PeerSys'

# ---- (j) Script check (not the compiler): no forbidden service in any needs row ---------------
forbidden='std\.sys\.Fs|std\.sys\.Process|std\.sys\.Env|std\.sys\.TlsRoots|std\.os\.Libc|std\.Unsafe'
dirs="core/ web/ dns/ filter/ policy/ config/ vendor/tls/ peer/"
mapped=$(cd "$work" && blood map --sig $dirs 2>&1)
nsig=$(printf '%s\n' "$mapped" | grep -c 'needs {')
bad=$(printf '%s\n' "$mapped" | grep 'needs {' | grep -E "needs \{[^}]*($forbidden)" || true)
# blood map lists public functions only, so also read every needs row in the source (tests excluded).
src=$(cd "$work" && find $dirs -name '*.blood' ! -name '*_tests.blood' -exec grep -hoE 'needs \{[^}]*\}' {} + 2>/dev/null)
nsrc=$(printf '%s\n' "$src" | grep -c 'needs')
badsrc=$(printf '%s\n' "$src" | grep -E "$forbidden" | sort -u || true)
if [ -z "$bad" ] && [ -z "$badsrc" ] && [ "$nsig" -gt 0 ]; then
    pass=$((pass + 1)); note "  ok    (j) SCRIPT CHECK, not the compiler: no needs row in $dirs mentions Fs, Process, Env, TlsRoots, Libc or Unsafe ($nsig public signatures via blood map, $nsrc needs rows in the source)"
else
    fail=$((fail + 1)); note "  FAIL  (j) SCRIPT CHECK: forbidden service in a needs row: $bad $badsrc"
fi

# What the manifests promise, for the record.
core_caps=$(grep -m1 'caps:' "$work/core/package.blood" | sed 's/^ *//')
web_caps=$(grep -m1 'caps:' "$work/web/package.blood" | sed 's/^ *//')

printf '%s' "$report"
echo
echo "  gauze_core manifest: $core_caps (no ffi of its own; gauze_peer: getpeername only)"
echo "  gauze_web  manifest: $web_caps (no ffi of its own; gauze_peer: getpeername only)"
echo
if [ $fail -eq 0 ]; then
    echo "All $pass checks passed."
    echo
    echo "The code that receives and answers your family's DNS queries (gauze.core.serve and"
    echo "everything it calls) and the dashboard server (gauze.web.serve) are declared to use only"
    echo "the network, the clock, random numbers and threads, plus one C call, getpeername (which"
    echo "device is on the other end of a connection). Blood checks that declaration through every"
    echo "function they reach, in every package, and refuses to build Gauze if any of them could"
    echo "touch the disk, start programs, read the environment or make any other C call."
    exit 0
else
    echo "$fail of $((pass + fail)) checks FAILED."
    exit 1
fi
