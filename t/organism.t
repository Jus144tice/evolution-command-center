#!/usr/bin/perl
# Unit tests for organism.pl's genes (minified DNA) + a drift guard against the
# human-readable twin organism.readable.pl. organism.pl is a modulino, so loading
# it via `do` defines the genes WITHOUT running the life loop.
#
# Run from the repo root:  perl t/organism.t
# (the local msys `prove` harness is broken, so we invoke perl directly).
use strict;
use warnings;
use Test::More;
use File::Temp qw(tempdir);
use FindBin;
use JSON::PP;

my $dna = "$FindBin::Bin/../seed/organism.pl";
do $dna;
die "failed to load organism.pl: $@" if $@;

# Genes are defined; the life loop did NOT run (modulino guard works).
ok(defined &M, "gene M (mutate) defined after load");
ok(defined &X, "gene X (next_child_index) defined");
ok(defined &R && defined &W, "genes R/W (read/write file) defined");
ok(defined &J && defined &E, "genes J/E (read/write json) defined");
ok(defined &Q, "gene Q (request_spawn) defined");

# M: rate 0 is a faithful copy.
{
    my ($out, $ops) = M("abcde", 0, ["X"]);
    is($out, "abcde", "rate 0 leaves source unchanged");
    is(scalar(@$ops), 0, "rate 0 records no mutations");
}

# M: rate 1 mutates every character.
{
    srand(123);
    my $in = "abcdefghij";
    my ($out, $ops) = M($in, 1, ["X"]);
    is(scalar(@$ops), length($in), "rate 1 records one op per character");
    for my $op (@$ops) {
        ok(exists $op->{offset} && $op->{type} =~ /^(replace|insert|delete)$/, "op well-formed");
    }
}

# X: next child index.
{
    my $d = tempdir(CLEANUP => 1);
    is(X($d), 1, "empty children dir -> 1");
    mkdir "$d/child-000001";
    mkdir "$d/child-000003";
    mkdir "$d/nope";
    is(X($d), 4, "max numbered child + 1");
}

# R/W roundtrip (byte-exact).
{
    my $d = tempdir(CLEANUP => 1);
    my $data = "line1\nline2\twith tab\n";
    W("$d/f", $data);
    is(R("$d/f"), $data, "W/R roundtrip");
    is(R("$d/missing"), undef, "R on missing returns undef");
}

# J/E roundtrip.
{
    my $d = tempdir(CLEANUP => 1);
    my $obj = { a => 1, b => [1, 2, 3], c => "x" };
    E("$d/j.json", $obj);
    is_deeply(J("$d/j.json"), $obj, "E/J roundtrip");
    is_deeply(J("$d/missing.json"), {}, "J on missing returns {}");
}

# Q: exactly one atomic request file.
{
    my $d = tempdir(CLEANUP => 1);
    my $spool = "$d/spool";
    Q($spool, { child_id => "child-000001", parent_id => "seed", generation => 1 });
    opendir(my $dh, $spool) or die "no spool dir";
    my @j = grep { /^req-.*\.json$/ } readdir($dh);
    closedir $dh;
    is(scalar(@j), 1, "exactly one request file written");
    my $req = JSON::PP->new->decode(R("$spool/$j[0]"));
    is($req->{child_id}, "child-000001", "request carries the child id");
    is($req->{generation}, 1, "request carries the generation");
}

# Drift guard: the minified gene M and the readable twin's mutate must agree.
{
    do "$FindBin::Bin/../seed/organism.readable.pl";
    die "failed to load organism.readable.pl: $@" if $@;
    ok(defined &mutate, "readable twin mutate() defined");
    my $in = "use JSON::PP;my \$x=1;# c\nopen F;print\n";
    my @pool = ("X", "y", "7", "\$", ";");
    srand(2024);
    my ($gm, $go) = M($in, 0.5, \@pool);
    srand(2024);
    my ($rm, $ro) = mutate($in, 0.5, \@pool);
    is($gm, $rm, "minified M and readable mutate produce identical output");
    is(scalar(@$go), scalar(@$ro), "...and identical op counts");
}

done_testing();
