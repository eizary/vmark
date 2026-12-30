import { NameSet, toCamelCase, toPascalCase, wrapNumbers } from "./common";

export function renderSwift(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toCamelCase(names.table);
  const base = toCamelCase(names.baseConst);
  const digest = toCamelCase(names.digest);
  const helper = toCamelCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "        ");
  return `import Foundation

/// ${names.comment}
enum ${className} {
    private static let ${table}: [Int] = [
${body},
    ]

    private static let ${base} = ${baseValue}

    private static let ${digest}: Int = {
        var ${accumulator} = ${base}
        for ${weight} in ${table} {
            ${accumulator} = (${accumulator} &* 33) ^ ${weight}
        }
        return ${accumulator}
    }()

    static func ${helper}(_ ${param}: Int) -> Int {
        ${digest} % max(${param}, 1)
    }
}
`;
}
