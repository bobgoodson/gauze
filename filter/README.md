# gauze_filter

List parsing, the compact domain index, the built-in service table, the bypass list and the
list catalog. Pure: `caps: []`.

## Using it

```blood
let b = gauze.filter.Builder.new()
b.add_builtin()                                           // services + bypass list
let st = b.add_text(list_bytes, .Auto, gauze.filter.TAG_ADS | gauze.filter.TAG_TRACKERS)
b.add_name("homework-blocker.example", .Subtree, false, gauze.filter.TAG_USER_BLOCK)
let ix = b.finish()
let hit = ix.lookup("ads.example.com")                    // Hit { block, allow }
```

- `add_text` parses and hashes in one pass and never builds strings: use it for downloaded
  lists. `parse` returns `Rule`s (with `str` names) for small lists, tests and the dashboard.
- Allow rules (`@@||x^`) land on `Hit.allow`; the policy decides that allow beats block.
- `is_canary(name)` / `canary_names()`: the names the policy answers with NXDOMAIN
  (Firefox DoH canary, iCloud Private Relay). They are *not* in the index.
- `catalog()` / `catalog_entry(id)`: lists Gauze offers; `default_on` marks the defaults.
- `services()` / `service_index(id)` / `service_bit(i)`: one-click services.
- `valid_domain(name)`: the same name rules as list entries (for the parent's own lists).
- `sniff(text)`: what a list looks like (for the dashboard).

## Matching rules

Hosts and plain-domain lists are Exact (as in Pi-hole); Adblock `||x^` and `*.x` are Subtree
(as in AdGuard Home; `*.x` also covers `x`). A bare `x` inside an Adblock list is Exact.
Services and the bypass list are Subtree. Comments (`#`, `!`, `[`), cosmetic rules, URL paths,
regexes and rules with modifiers other than `$important` / `$all` are skipped and counted.

## The index

One sorted `Vec<u64>` of 64-bit name hashes (`name_hash`: FNV-1a over the lower-cased name
read backwards, then MurmurHash3 `fmix64`), a parallel `Vec<u16>` palette number per name, and
a directory over the top hash bits (about four keys per bucket). A palette entry holds the
four masks a name can carry (block / allow x exact / subtree). Hashing backwards gives the hash
of every parent suffix in the same pass, so a lookup is one probe per label and never
allocates. Duplicates across lists merge in `finish` (an LSD radix sort, then OR).

False positives (64-bit hashes): about `entries / 2^64` per probe; with 2 million names, about
one wrong answer per 2 * 10^12 queries.

## Numbers (Mac mini M1, blood 0.0.19, 23 Dec 2026)

Thirteen real lists (HaGeZi Multi, Pro, TIF medium, NSFW, Gambling medium, Social, Fake,
Bypass; OISD big; StevenBlack unified and porn; Phishing Army; BLP drugs): 38.6 MB of text,
1 749 212 rules, 1 210 543 distinct names.

| What | Result |
|---|---|
| Parse + hash all 13 lists | 391 ms (about 22 ns per rule) |
| `finish` (sort, merge, pack) | 55 ms |
| Index size | 13.2 MB, 10.9 bytes per name |
| Lookup, names on the lists (cold-ish, 106k distinct names) | 162 ns |
| Lookup, four-label names on no list (200k distinct) | 293 ns |
| Lookup, hot (`blood bench`, 1M synthetic names) | 77 ns hit, 112 ns miss |
| False hits in 200 000 made-up names | 0 |
| Entry counts | match each list's own header exactly |

The default lists alone (Multi, TIF medium, Fake, NSFW, Gambling medium, Social, drugs, bypass,
nosafesearch): about 970 000 rules.

`blood bench filter/` runs the synthetic benchmarks. The real-list numbers came from a small
throwaway program (a `main` with `needs { std.sys.Fs }` calling `Builder.add_text` on each file
and timing `finish` and `lookup` with `std.perf.now_ns`), built in a temp workspace beside a
copy of this package, since this package may not read files itself.
