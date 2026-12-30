import { NameSet, toConstantCase, wrapNumbers } from "./common";

export function renderJava(names: NameSet, values: number[], baseValue: number): string {
  const base = toConstantCase(names.baseConst);
  const table = toConstantCase(names.table);
  const digest = toConstantCase(names.digest);
  const body = wrapNumbers(values, 4, "        ", ", ");
  return `/**
 * ${names.comment}
 */
final class ${names.className} {

    private static final int ${base} = ${baseValue};

    private static final int[] ${table} = {
${body}
    };

    private static final int ${digest};

    static {
        int ${names.accumulator} = ${base};
        for (int ${names.index} = 0; ${names.index} < ${table}.length; ${names.index}++) {
            ${names.accumulator} = (${names.accumulator} * 33) ^ ${table}[${names.index}];
        }
        ${digest} = ${names.accumulator};
    }

    private ${names.className}() {
    }

    static int ${names.helper}(int ${names.param}) {
        return ${digest} % (${names.param} > 0 ? ${names.param} : 1);
    }
}
`;
}
