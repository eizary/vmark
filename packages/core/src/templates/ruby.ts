import { NameSet, toConstantCase, toPascalCase, wrapNumbers } from "./common";

export function renderRuby(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toConstantCase(names.table);
  const base = toConstantCase(names.baseConst);
  const helper = names.helper;
  const accumulator = names.accumulator;
  const weight = names.weight;
  const param = names.param;
  const body = wrapNumbers(values, 6, "    ");
  return `# ${names.comment}

module ${className}
  ${table} = [
${body},
  ].freeze

  ${base} = ${baseValue}

  def self.${helper}(${param})
    ${accumulator} = ${base}
    ${table}.each do |${weight}|
      ${accumulator} = ((${accumulator} * 33) ^ ${weight}) & 0xFFFFFFFF
    end

    ${accumulator} % (${param} > 0 ? ${param} : 1)
  end
end
`;
}
