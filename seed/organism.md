print "organism.pl = minified Perl genome (DNA). Readable twin: seed/organism.readable.pl. Genes: R W J E X M Q G (translation table below). Run: perl seed/organism.pl\n";
__END__

# organism.md — the genome translation layer

This documents `seed/organism.pl`, the **minified "genome" (DNA)** the experiment
runs and mutates. It is deliberately written against every readability principle
so that random byte mutations land on **real, dense code** and are *impactful*
(no comments or whitespace to absorb them) — spec §3, §6.

There are three files, the "translation layer":

| File | Role |
|------|------|
| `organism.pl` | the live **DNA** — minified, runs, and is what gets mutated |
| `organism.readable.pl` | the **human-readable twin** — same behaviour, normal style, kept in sync, never mutated |
| `organism.md` | this doc (gene/register maps). Also a **polyglot**: the first two lines make `perl seed/organism.md` print a one-line summary, then `__END__` hides this Markdown from Perl. |

A drift guard in `t/organism.t` asserts the DNA's `M` and the twin's `mutate`
produce identical output, so the two never silently diverge.

## Genes (subroutines)

| DNA | readable name | what it does |
|-----|---------------|--------------|
| `R` | `read_file` | slurp a file as raw bytes (`undef` if missing; `binmode` so hashes are byte-exact) |
| `W` | `write_file` | write raw bytes to a file |
| `J` | `read_json` | read + decode a JSON file (`{}` on any error) |
| `E` | `write_json` | encode + write a JSON file |
| `X` | `next_child_index` | scan `child-NNNNNN/` dirs, return max + 1 |
| `M` | `mutate` | per-character mutation pass → `(mutated_source, \@ops)` |
| `Q` | `request_spawn` | drop an atomic spawn request into the spool |
| `G` | `run` | the life loop: read self, write mutated children + requests, then idle |

## Registers (globals — there is no `my`)

| var | meaning (in `G` unless noted) |
|-----|------------------------------|
| `$d` | this organism's directory (`EVO_ORGANISM_DIR`) |
| `$c` | decoded config hashref |
| `$p` | spool directory |
| `$g` | generation |
| `$r` | mutation rate |
| `$k` | reproduction budget (remaining children this life) |
| `$v` | reproduction interval (seconds) |
| `$a` | alphabet as an arrayref of chars |
| `$s` | this organism's own source (the genome being copied) |
| `$i`/`$o` | current child id / dir |
| `$z`/`$w` | mutated child source / ops arrayref |
| `@c`,`@u`,`@o`,`$f`,`$x`,`$y`,`$t` | inside `M`: chars, output, ops, offset, current char, chosen char, op type |
| `$m` | inside `X`: highest child index seen |
| `$n`,`$S` | inside `Q`: request filename, monotonic sequence counter |
| `F`,`O`,`D` | bareword filehandles (read / write / dir) — reused, so no leaks and no `my` |

## Environment consumed

`EVO_ORGANISM_DIR`, `EVO_CONFIG`, `EVO_SPOOL` (or `EVO_EXPERIMENT_DIR`),
`EVO_GENERATION`, `EVO_ID`, `EVO_CHILDREN_BUDGET`.

## Config keys read

`mutation_rate`, `max_children_per_organism` (budget fallback),
`reproduction_interval_seconds`, `mutation_alphabet`, `idle_after_reproduction`.

## Lifecycle (`G`)

1. Read env + config; read own source from `$d/organism.pl` (if unreadable, the
   lineage ends).
2. For up to `$k` children: allocate `child-NNNNNN/`, `M`utate the source, `W`rite
   the child `organism.pl` + `E`mit `mutation.json`, `Q`ueue a spawn request, then
   fractional-sleep `$v`.
3. Idle (`sleep 1 while ...`) until the supervisor ends the lifespan — unless
   `idle_after_reproduction` is false, in which case exit cleanly.

The immutable supervisor does everything dangerous (the SHA256 anti-clone gate,
limits, execution, reaping) — see [SPEC.md](../SPEC.md) §7, §16. Nothing the
organism does (or any mutation of it) can bypass that.

## Perl magic / anti-principles used

No `use strict`, no `use warnings`, no `my`, no comments, minimal whitespace,
single-letter genes. Plus: `pop`/`$_[n]` for args, `$_` aliasing in loops, reused
bareword filehandles, `local $/` slurp, defined-or `//` for defaults, statement
modifiers, implicit returns, `select undef,undef,undef,$t` for sub-second sleep
(no `Time::HiRes`), and `__END__` for the doc polyglot. `mutation.json` records
the ops (and counts) but not hashes — the supervisor computes hashes itself.

## Tuning mutations

Mutations are **per character**, so expected mutations per child ≈
`mutation_rate × genome_length`. The genome is ~1.7 KB, so e.g. a rate of
`0.0005` ≈ ~0.9 edits/child (about one impactful change), `0.001` ≈ ~1.7,
`0.01` ≈ ~17 (usually lethal on code this dense). Tune `mutation_rate` on the
Settings page. Because the code is dense, even a single edit is usually
meaningful — which is the whole point.

## Keep in sync

When you change `organism.pl`, update `organism.readable.pl` and this file, and
rebuild the Docker image (the genome is baked in). The drift-guard test will fail
if `organism.pl` and `organism.readable.pl` disagree.
