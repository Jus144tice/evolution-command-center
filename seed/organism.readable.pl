#!/usr/bin/perl
# ============================================================================
# organism.readable.pl — HUMAN-READABLE REFERENCE for organism.pl
#
# organism.pl is the live "genome": deliberately minified — no comments, no
# whitespace, no `use strict`/`use warnings`, no `my`, single-letter gene names —
# so that random byte mutations land on real, dense code and are *impactful*
# (spec §3, §6). That file is what the experiment runs and mutates.
#
# THIS file is the readable, annotated equivalent: same behaviour, normal style,
# kept in sync BY HAND. It is NOT used by the experiment and is never mutated.
# (A drift guard in t/organism.t checks that organism.pl's `M` and this file's
# `mutate` produce identical output.)
#
# Gene map  (organism.pl name -> this file):
#   R -> read_file     W -> write_file    J -> read_json    E -> write_json
#   X -> next_child_index   M -> mutate   Q -> request_spawn   G -> run
# Full prose docs: organism.md.
# ============================================================================
use strict;
use warnings;
use JSON::PP;

run() unless caller;

# R — slurp a file as raw bytes (undef if missing; binmode so hashes are byte-exact).
sub read_file {
    my ($path) = @_;
    open(my $fh, "<", $path) or return undef;
    binmode($fh);
    local $/;
    return <$fh>;
}

# W — write raw bytes to a file.
sub write_file {
    my ($path, $data) = @_;
    open(my $fh, ">", $path) or die "cannot write $path: $!";
    binmode($fh);
    print $fh $data;
}

# J — read + decode a JSON file ({} on any error).
sub read_json {
    my ($path) = @_;
    my $obj = eval { JSON::PP->new->decode(read_file($path)) };
    return $obj || {};
}

# E — encode + write a JSON file.
sub write_json {
    my ($path, $obj) = @_;
    write_file($path, JSON::PP->new->canonical->encode($obj));
}

# X — next free child index by scanning child-NNNNNN dirs (max + 1).
sub next_child_index {
    my ($root) = @_;
    my $max = 0;
    if (opendir(my $dh, $root)) {
        while (my $e = readdir($dh)) {
            $max = $1 if $e =~ /^child-(\d+)$/ and $1 > $max;
        }
        closedir $dh;
    }
    return $max + 1;
}

# M — per-character mutation pass (spec §6). Returns (mutated_source, \@ops).
# Each character has `rate` chance of being replaced / having a char inserted
# before it / deleted. RNG order is: rand() gate, then (if mutating) rand for the
# operation, then rand for the inserted/replacement character.
sub mutate {
    my ($src, $rate, $pool) = @_;
    my (@out, @ops);
    my $offset = 0;
    for my $ch (split //, $src) {
        if (rand() < $rate) {
            my $type = (qw(replace insert delete))[int rand 3];
            my $repl = $pool->[int rand @$pool];
            if ($type eq "replace") {
                push @out, $repl;
                push @ops, { offset => $offset, type => $type, before => $ch, after => $repl };
            } elsif ($type eq "insert") {
                push @out, $repl, $ch;
                push @ops, { offset => $offset, type => $type, before => "", after => $repl };
            } else {    # delete
                push @ops, { offset => $offset, type => $type, before => $ch, after => "" };
            }
        } else {
            push @out, $ch;
        }
        $offset++;
    }
    return (join("", @out), \@ops);
}

# Q — drop an atomic spawn request into the spool for the supervisor to gate + run.
{
    my $seq = 0;
    sub request_spawn {
        my ($spool, $req) = @_;
        mkdir $spool;
        my $name = sprintf "req-%d-%d-%d", $$, ++$seq, time;
        write_file("$spool/.$name", JSON::PP->new->encode($req));
        rename "$spool/.$name", "$spool/$name.json";    # atomic: daemon reads only *.json
    }
}

# G — the life of an organism: read self, write mutated children + spawn requests,
# then idle until the supervisor ends our lifespan (spec §5).
sub run {
    my $dir   = $ENV{EVO_ORGANISM_DIR} || ".";
    my $cfg   = read_json($ENV{EVO_CONFIG} || "config.json");
    my $spool = $ENV{EVO_SPOOL}
        || ($ENV{EVO_EXPERIMENT_DIR} ? "$ENV{EVO_EXPERIMENT_DIR}/spool" : "spool");
    my $gen    = $ENV{EVO_GENERATION} // 0;
    my $rate   = $cfg->{mutation_rate} // 0.01;
    my $budget = $ENV{EVO_CHILDREN_BUDGET} // $cfg->{max_children_per_organism} // 10;
    my $every  = $cfg->{reproduction_interval_seconds} // 0.5;
    my $pool   = [split //, $cfg->{mutation_alphabet} // join("", ("a" .. "z"), ("A" .. "Z"), 0 .. 9)];

    my $src = read_file("$dir/organism.pl") or return;    # can't read self -> lineage ends
    mkdir "$dir/children";

    for (1 .. $budget) {
        my $cid  = sprintf "child-%06d", next_child_index("$dir/children");
        my $cdir = "$dir/children/$cid";
        mkdir $cdir;
        mkdir "$cdir/children";

        my ($mutated, $ops) = mutate($src, $rate, $pool);
        write_file("$cdir/organism.pl", $mutated);
        write_json("$cdir/mutation.json",
            { mutation_rate => $rate, mutation_count => scalar(@$ops), mutations => $ops });
        request_spawn($spool, {
            child_dir  => $cdir,
            child_id   => $cid,
            parent_dir => $dir,
            parent_id  => $ENV{EVO_ID} || "seed",
            generation => $gen + 1,
        });
        select undef, undef, undef, $every;    # fractional sleep without Time::HiRes
    }

    sleep 1 while $cfg->{idle_after_reproduction} // 1;    # live until the supervisor kills us
    exit 0;
}
