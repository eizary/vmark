import { NameSet, toCamelCase, toConstantCase, toPascalCase, wrapNumbers } from "./common";

export function renderPhp(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toConstantCase(names.table);
  const base = toConstantCase(names.baseConst);
  const helper = toCamelCase(names.helper);
  const accumulator = `$${toCamelCase(names.accumulator)}`;
  const weight = `$${toCamelCase(names.weight)}`;
  const param = `$${toCamelCase(names.param)}`;
  const body = wrapNumbers(values, 6, "        ");
  return `<?php

declare(strict_types=1);

/**
 * ${names.comment}
 */
final class ${className}
{
    private const ${table} = [
${body},
    ];

    private const ${base} = ${baseValue};

    public static function ${helper}(int ${param}): int
    {
        ${accumulator} = self::${base};
        foreach (self::${table} as ${weight}) {
            ${accumulator} = ((${accumulator} * 33) ^ ${weight}) & 0xFFFFFFFF;
        }

        return ${accumulator} % (${param} > 0 ? ${param} : 1);
    }
}
`;
}
