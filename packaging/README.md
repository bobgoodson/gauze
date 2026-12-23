# Packaging Gauze

Gauze ships as one file per platform. Everything below builds on a single Apple-silicon Mac.

| Asset | For | How it's built |
|---|---|---|
| `gauze-macos-arm64` | Macs with Apple silicon, macOS 15+ | native `blood build --release` |
| `gauze-linux-x86_64` | any 64-bit Intel/AMD Linux box (old NUCs and Celerons too) | static musl, `BLOOD_CPU=generic` |
| `gauze-linux-arm64` | Raspberry Pi 4 and 5 (64-bit Raspberry Pi OS), other arm64 Linux | static musl, `BLOOD_CPU=generic` |

The Linux binaries are fully static (no glibc, no loader), so the same file runs on Debian,
Ubuntu, Raspberry Pi OS, Alpine, or an empty container.

## Build everything

```sh
packaging/fetch-toolchains.sh   # once: musl sysroots + a clang wrapper, in ~/Projects/gauze-toolchains
packaging/build-all.sh          # dist/gauze-* and dist/SHA256SUMS
```

Needs Blood 0.0.19 (`~/.local/blood-0.0.19`) and Homebrew `llvm` + `lld`. The toolchain fetch is
about 36 MB of Alpine packages (pinned by SHA-256) and stays outside the repository.

### Why the extra toolchain

Blood cross-compiles to Linux out of the box, but the link step needs a Linux C library.
`fetch-toolchains.sh` unpacks Alpine's `musl` and `musl-dev` (for `BLOOD_MUSL_SYSROOT`) and the
`compiler-rt` builtins, and writes `gauze-<arch>-clang`, a `BLOOD_CC` wrapper that links with
`lld` and compiler-rt instead of GCC's `libgcc` (which macOS doesn't have). Details and the dead
ends are in `BLOOD-NOTES.md` (notes 2 and 5).

### CPU baseline

Blood's defaults are x86-64-v3 (AVX2) and Armv8.2 with dot product. A DNS filter gains nothing
from either, and they would shut out older home hardware (the Raspberry Pi 4's Cortex-A72 is
Armv8.0), so both Linux builds use `BLOOD_CPU=generic`. A cross build can only choose between the
default and `generic`. One arm64 binary covers both Pi 4 and Pi 5.

### Checking a build

```sh
file dist/gauze-linux-*                         # "statically linked", right machine
llvm-objdump -d dist/gauze-linux-x86_64 | grep -c '%ymm'                         # 0: no AVX
llvm-objdump -d dist/gauze-linux-arm64 | grep -cE '\s(sdot|udot|ldadd|casal)\s'  # 0: Armv8.0
```

This Mac has no Linux emulator, so the Linux binaries are checked statically here; the GitHub
workflow below runs each one on a real Linux runner.

### On GitHub instead

`.github/workflows/ci.yml` runs on every push and pull request to `main` (and `ci/**` branches, and
by hand). On `ubuntu-24.04` (x86_64) and `ubuntu-24.04-arm` (arm64) it installs Blood 0.0.19 from
its public release, runs `blood check` and `blood test`, builds the static musl release binary for
that machine with `BLOOD_CPU=generic`, then runs that binary through `tests/integration/run.sh`,
`tests/smoke.sh` and `tests/privacy_probe.sh` on loopback high ports. A third job cross-builds both
Linux binaries with `packaging/build-all.sh` (the same Alpine musl route as on a Mac, with the
runner's clang). Each job uploads its binaries with SHA-256 sums as artifacts. About 3 minutes per
job.

`.github/workflows/release.yml` (manual trigger only) builds the same three assets on
`ubuntu-latest`, `ubuntu-24.04-arm` and `macos-15`, runs `gauze version` on each, and uploads them
with `SHA256SUMS` as a workflow artifact. It creates no release.

## Releasing

1. `packaging/build-all.sh`
2. Create a GitHub release on `bobgoodson/gauze` (tag `vX.Y.Z`) and attach every file in `dist/`
   including `SHA256SUMS`. Asset names must stay exactly as above: `install.sh` relies on them.

## install.sh

```sh
curl -fsSL https://raw.githubusercontent.com/bobgoodson/gauze/main/packaging/install.sh | sh
# later: curl -fsSL https://gauze.dev/install.sh | sh  (once the domain is set up)
```

Picks the asset for this OS and CPU, downloads it with `SHA256SUMS` from the latest release
(`GAUZE_VERSION=0.1.0` for a specific one), refuses to install on a checksum mismatch, and puts
the binary in `/usr/local/bin` (`GAUZE_INSTALL_DIR` to change). The next step it prints is
`sudo gauze install`, which sets up the launchd/systemd service. It changes nothing else, except
on macOS with the application firewall on: there it allows Gauze through it
(`socketfilterfw --add` and `--unblockapp`, with sudo). 32-bit
Raspberry Pi OS gets a plain message asking for the 64-bit OS.

Test it without GitHub: `GAUZE_BASE_URL=file://$PWD/dist GAUZE_INSTALL_DIR=/tmp/g/bin sh packaging/install.sh`.

## Docker

```sh
packaging/build-all.sh
docker buildx build --platform linux/amd64,linux/arm64 -t gauze .
docker run -d --name gauze --network host -v gauze-data:/data --restart unless-stopped gauze
```

`FROM scratch` plus the static binary and the CA roots (about 0.6 MB in total). Host networking is
recommended: with Docker's port mapping every query appears to come from the bridge, so Gauze
can't tell the children's tablet from the TV. Settings live in the `/data` volume.

## Who can read Gauze's files

Gauze's files say a lot about a family: which devices belong to whom, what they looked up
and when, and, until setup is finished, the setup code that lets someone choose the dashboard
password. So only the account Gauze runs as can read them. On macOS that's root: the data
folder (`/Library/Application Support/Gauze`) is mode 0700 and every file in it 0600, and
`gauze install` creates the service log (`/Library/Logs/Gauze.log`, where the setup code is
printed) as root-only (0600) before the service first starts. On Linux, systemd runs Gauze as
its own throwaway user (`DynamicUser`) with a private data folder (`/var/lib/gauze`, 0700) and
`UMask=0077`; its messages go to the system journal, which only administrators can read. On
every start Gauze checks its data folder and log and tightens anything that has become
readable by others (for example after restoring a backup), and says so in the log. To see
the setup code, use `sudo gauze status`.
