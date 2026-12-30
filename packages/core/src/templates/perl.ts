import { NameSet, wrapNumbers } from "./common";

export function renderPerl(names: NameSet, values: number[], baseValue: number): string {
  const table = names.table;
  const base = names.baseConst;
  const digest = names.digest;
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `# ${names.comment}
use strict;
use warnings;

my @${table} = (
${body}
);

my $${base} = ${baseValue};

sub ${digest} {
    my $${accumulator} = $${base};
    for my $${weight} (@${table}) {
        $${accumulator} = (($${accumulator} * 33) ^ $${weight}) & 0xFFFFFFFF;
    }
    return $${accumulator};
}

sub ${helper} {
    my ($${param}) = @_;
    return ${digest}() % ($${param} > 0 ? $${param} : 1);
}

1;
`;
}
