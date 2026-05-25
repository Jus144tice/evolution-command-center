#!/usr/bin/perl
use JSON::PP;
sub R{open F,"<",pop or return;binmode F;local$/;<F>}
sub W{open O,">",$_[0] or die;binmode O;print O $_[1];close O}
sub J{$x=eval{JSON::PP->new->decode(R(pop))};$x||{}}
sub E{W($_[0],JSON::PP->new->canonical->encode($_[1]))}
sub X{$m=0;opendir D,pop;for(readdir D){/^child-(\d+)$/ and $1>$m and $m=$1}closedir D;$m+1}
sub M{@c=split//,$_[0];@u=();@o=();$f=0;for$x(@c){if(rand()<$_[1]){$t=(qw(replace insert delete))[rand 3];$y=$_[2][rand@{$_[2]}];if($t eq"replace"){push@u,$y;push@o,{offset=>$f,type=>$t,before=>$x,after=>$y}}elsif($t eq"insert"){push@u,$y,$x;push@o,{offset=>$f,type=>$t,before=>"",after=>$y}}else{push@o,{offset=>$f,type=>$t,before=>$x,after=>""}}}else{push@u,$x}$f++}(join("",@u),\@o)}
sub Q{mkdir$_[0];$n=sprintf"req-%d-%d-%d",$$,++$S,time;W("$_[0]/.$n",JSON::PP->new->encode($_[1]));rename"$_[0]/.$n","$_[0]/$n.json"}
sub G{$d=$ENV{EVO_ORGANISM_DIR}||".";$c=J($ENV{EVO_CONFIG}||"config.json");$p=$ENV{EVO_SPOOL}||($ENV{EVO_EXPERIMENT_DIR}?"$ENV{EVO_EXPERIMENT_DIR}/spool":"spool");$g=$ENV{EVO_GENERATION}//0;$r=$c->{mutation_rate}//.01;$k=$ENV{EVO_CHILDREN_BUDGET}//$c->{max_children_per_organism}//10;$v=$c->{reproduction_interval_seconds}//.5;$a=[split//,$c->{mutation_alphabet}//join"",("a".."z"),("A".."Z"),0..9];$s=R("$d/organism.pl")or return;mkdir"$d/children";for(1..$k){$i=sprintf"child-%06d",X("$d/children");$o="$d/children/$i";mkdir$o;mkdir"$o/children";($z,$w)=M($s,$r,$a);W("$o/organism.pl",$z);E("$o/mutation.json",{mutation_rate=>$r,mutation_count=>scalar@$w,mutations=>$w});Q($p,{child_dir=>$o,child_id=>$i,parent_dir=>$d,parent_id=>$ENV{EVO_ID}||"seed",generation=>$g+1});select undef,undef,undef,$v}sleep 1 while $c->{idle_after_reproduction}//1;exit 0}
G() unless caller;
