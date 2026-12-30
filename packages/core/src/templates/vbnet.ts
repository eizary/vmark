import { NameSet, toCamelCase, toPascalCase, wrapNumbers } from "./common";

export function renderVbnet(names: NameSet, values: number[], baseValue: number): string {
  const className = toPascalCase(names.className);
  const table = toPascalCase(names.table);
  const base = toPascalCase(names.baseConst);
  const digest = toPascalCase(names.digest);
  const helper = toPascalCase(names.helper);
  const accumulator = toCamelCase(names.accumulator);
  const weight = toCamelCase(names.weight);
  const param = toCamelCase(names.param);
  const body = wrapNumbers(values, 6, "        ");
  return `' ${names.comment}
Friend NotInheritable Class ${className}
    Private Shared ReadOnly ${table} As Integer() = New Integer() {
${body}
    }

    Private Const ${base} As Integer = ${baseValue}

    Private Shared Function ${digest}() As Integer
        Dim ${accumulator} As Integer = ${base}
        For Each ${weight} As Integer In ${table}
            ${accumulator} = (${accumulator} * 33) Xor ${weight}
        Next
        Return ${accumulator}
    End Function

    Friend Shared Function ${helper}(${param} As Integer) As Integer
        Dim divisor As Integer = If(${param} > 0, ${param}, 1)
        Return ${digest}() Mod divisor
    End Function
End Class
`;
}
