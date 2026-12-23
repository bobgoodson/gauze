# gauze_dhcp: takeover mode

Most routers let you change the DNS server they give to devices. Some don't, the BT Smart Hub 2
being the best-known in the UK. For those, Gauze can hand out the addresses itself: you turn the
router's DHCP server off, Gauze's on, and every device that joins the network is told "use Gauze
for DNS". This is **takeover mode**. It is off unless the user turns it on in the setup wizard.

## How it works

DHCP is how a device gets its address. When a phone joins Wi-Fi it shouts DISCOVER; a server
answers OFFER (an address plus the router and DNS server to use); the phone says REQUEST; the
server says ACK. That's DORA. Gauze answers with:

- an address from its pool (by default `.100`-`.199` of the network, or the range in settings),
- the router (`settings.dhcp.router`, e.g. the BT Hub at `192.168.1.254`) as the gateway,
- **Gauze's own address as the only DNS server**,
- the subnet mask, and the domain (`home`) / broadcast address when asked,
- a short lease (default one hour, never more than a week) so undoing it is quick.

What the server does (`handle`, pure and fully tested):

- **Sticky addresses**: the same device (MAC address) gets the same address back, even long
  after its lease ran out, unless the pool fills up.
- **Reservations**: `State.set_static(mac, ip, name)` (stored as `Lease.static_lease`); the
  device always gets that address, nobody else ever does, release doesn't end it.
- Never hands out Gauze's own address, the router's, or the subnet's network/broadcast ends.
- **Full pool**: no offer. Expired leases of other devices are reclaimed, longest-expired first.
- **DECLINE** (a device found the address already in use): the address is kept out of the pool
  for an hour.
- **RELEASE**: the lease ends; the record stays so the device gets the same address next time.
- **INFORM**: configuration only, no address.
- **Authoritative**: a REQUEST for an address Gauze can't give (wrong network, someone else's,
  outside the pool) gets a NAK, so the device starts over and picks up Gauze's settings. A device
  still holding a router lease *inside* Gauze's pool keeps it when it renews (it's adopted).
- Device names (option 12) are recorded, cleaned to letters, digits, `-`, `_`, `.`.
- Hostile packets (truncated, wrong magic cookie, overlong options, broadcast MAC...) get no
  reply and never crash it.

## Undoing it

1. Turn the router's DHCP server back **on** (same page you turned it off on).
2. Then switch Gauze's DHCP **off** (Settings, or the wizard).
3. Devices move back as their leases end (at most an hour with the default), or straight away
   if you turn their Wi-Fi off and on, or restart the router.

Router first, then Gauze: that way there's never a moment with no DHCP server at all. If Gauze's
machine dies while in takeover mode, devices keep working until their lease ends, then can't
join; the fix is step 1 above.

## Safety checks the wizard does

- **Refuse to start if another DHCP server answers.** `find_servers(3000)` sends one DISCOVER
  and lists every server that offers (ignore Gauze's own address in the list if Gauze is already
  serving). Two DHCP servers on one network hand out clashing addresses. The wizard says "turn
  your router's DHCP off first" and checks again.
- **Gauze's own address must not change.** Before takeover, Gauze's machine needs a fixed
  address: a reservation in the router, or a static address set on the machine, outside Gauze's
  pool. (Once the router's DHCP is off, nothing else will give Gauze an address.)
- **Short leases** (default 3600 s) so undo is quick.
- Pool must be in the same network as Gauze and the router; bad settings mean Gauze answers
  nobody rather than answering wrongly.
- **Devices still on router leases**: right after takeover, some devices hold addresses from
  the router that Gauze doesn't know about. Gauze can't ping before offering, so the app should
  feed what it sees in the ARP table into `State.note_seen(mac, ip, until, now)`; those
  addresses aren't offered to anyone else. Devices also check (ARP) before using an address and
  DECLINE it if taken, which Gauze honours.
- **IPv6**: if the router advertises its own IPv6 DNS (RDNSS / DHCPv6), devices can skip Gauze
  entirely. The guide should tell the user to turn IPv6 allocation off on the hub where possible.

## BT Smart Hub 2 (as best known, not tested by us)

Hub Manager (http://192.168.1.254, admin password on the hub's card):
**Advanced settings → My Network → IPv4 configuration → DHCP server: Off**, then Save. Note
the DHCP range first (default `192.168.1.64`-`192.168.1.253`, hub `192.168.1.254`). BT
community reports say the hub may silently reset the page to defaults if the range doesn't
match its own address, so check it stayed off. **Advanced settings → My Network → IPv6
configuration**: turn IPv6 allocation off. Some menu names differ between hub models and
firmware; the wizard should show the steps with "if you can't find this, …" help.

## Wiring (for the app)

The app's supervisor is `app/takeover.blood` (`keep_takeover`, always running, idle while
takeover is off). Each serving session:

1. Picks the network from the `interface` setting (`pick_takeover`): empty means "the only
   network this computer is on". It refuses with a message on the dashboard if the interface
   is missing or has no IPv4 address, its address isn't private (10/8, 172.16/12,
   192.168/16), or another network is also connected (replies are broadcasts and could leave
   by the wrong one). The netmask comes from the interface; the range and router must be on
   that network (`takeover_cfg`).
2. Looks for other DHCP servers (`find_servers`, 3 s, its own answers ignored). While one
   answers it refuses and looks again every 30 s, so "turn the router's DHCP off" can come
   before or after switching takeover on.
3. Loads `leases.json`, applies the reservations from `settings.dhcp.statics`
   (`State.sync_statics`) and forks `serve`.
4. Every 2 s: saves `leases.json` when `State.rev` changed (atomic tmp + rename, mode 0600,
   through `gauze_store`); applies reservation edits live; stops the session when takeover is
   switched off or another `dhcp` setting changes (a new session starts at once). Every
   minute: feeds the neighbour (ARP) table to `State.note_seen`. Every 10 minutes (30 s while
   a conflict lasts): checks for other DHCP servers; if one appears it sets
   `State.hold_new` (no offers, no NAKs; only Gauze's own leases are renewed) and posts a
   "Takeover mode: ..." warning, which `/api/status` and the Home page show.
5. On stop it sets `State.stop` (`serve_on` is non-blocking and returns within ~50 ms once
   the socket is idle) and saves the leases one last time.

The app has no SIGTERM hook, so a kill loses at most the last ~2 s of lease changes; devices
renewing get their address back anyway.

**Broadcast needs `SO_BROADCAST`.** `std.sys.Net` (Blood 0.0.19) has no op for it, and
`std.os.set_option` needs FFI, which `gauze_dhcp` doesn't hold (`caps: [.Net, .Clock]`, no
`ffi`). So `serve` and `find_servers` need the `gauze.dhcp.Broadcast` service; its default
layer refuses with "can't send DHCP broadcasts on this platform yet". The app supplies the real
one. This exact code was compile-checked and tested (it turns `SO_BROADCAST` on for a
loopback socket; no packet sent) in a scratch copy of the workspace:

```blood
// app/package.blood: add `ffi: Ffi {}`; main: provide { std.sys.Host, ..., std.os.Libc }
namespace gauze

/// `SO_BROADCAST`: 6 on Linux, 0x20 on macOS.
priv const SO_BROADCAST: i32 = match std.os.target() { .Linux => 6, .MacOs => 32, .Windows => 32, .Wasm => 0 }

pub layer gauze.dhcp.Broadcast.Libc: gauze.dhcp.Broadcast needs { std.os.Libc } {
    fn enable(fd: std.os.Fd) fails { std.sys.IoError } {
        try {
            std.os.set_option(fd, std.os.SOL_SOCKET, SO_BROADCAST, 1)?
        } catch {
            std.os.Errno { code } => fail std.sys.io_of(code, "SO_BROADCAST"),
        }
    }
}

```

## What has and hasn't been verified

Verified (automated tests, `blood test dhcp/`, 45 tests incl. seeds, plus a 30 s
`blood test dhcp/ -k tape --fuzz 30s` run of ~20,000 cases):

- every protocol path above, with golden OFFER bytes, on pure packets;
- the `serve_on` loop and `collect_offers` on `std.sim.SimNet` (simulated network, loopback
  addresses, unicast in place of broadcast);
- the `Broadcast.Libc` layer turns `SO_BROADCAST` on (getsockopt reads it back) on macOS.

**Not verified** (never run on a real network, by rule: this is a family home network):

- `find_servers` and `serve` on a real LAN: binding 67/68 as root, a real broadcast leaving
  the right interface (on a machine with several interfaces the kernel picks the default
  route's), real clients (iOS, Android, Windows, macOS, consoles, smart plugs) accepting the
  replies, the BT Hub's DHCP really staying off. Suggested first real test: an isolated
  network (a spare router with its own DHCP off and nothing else on it, or a VM bridge), one
  laptop as client, `sudo gauze run --dhcp`, then `ipconfig getpacket en0` (macOS) or
  `dhclient -v` (Linux) on the client.
- Linux musl build of this path.

Known limits: one network only (no relays from other subnets); keyed by MAC address, not
client identifier (option 61), so devices using randomised "private" Wi-Fi addresses look new
when they rotate; a device inventing MAC addresses can use up the pool for a minute at a time
(offers are held 60 s); leases are capped at 4096.
