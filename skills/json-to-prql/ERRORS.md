# Validation errors

Every error is `{ "code", "path", "message" }`. Map `code` to a message of your own; `message` is English text for developers.

## Codes

| Code                         | Cause                                                                                           | `path` points at                              | Fix                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------- |
| `invalid_document`           | Wrong JSON type, missing or unknown key, value out of range, text that is not JSON              | The node, or the unknown key                  | Match the shape of the format; leave empty lists and unset keys out       |
| `unknown_transform`          | A transform with no known principal key                                                         | The transform                                 | Use one of the principal keys                                             |
| `ambiguous_transform`        | A transform with more than one principal key                                                    | The transform                                 | Split it into one object per transform                                    |
| `transform_not_allowed_here` | A transform in a pipeline that does not accept it, such as `filter` inside `group`              | The transform                                 | Move it to a pipeline that accepts it                                     |
| `invalid_identifier`         | A name that is empty, is `this`, `that` or `*`, or holds a backtick, backslash or control character | The name                                      | Use the real column or table name                                         |
| `unknown_operator`           | Unknown `operator` or `op`                                                                      | The `operator` or `op` key                    | Use an operator of the format                                             |
| `invalid_operator_value`     | `value` does not fit the operator                                                               | `value`, or the condition when it is missing  | Give the kind of `value` the operator takes                               |
| `unknown_function`           | Unknown `fn` or aggregation `type`                                                              | The `fn` or `type` key                        | Use a function of the format                                              |
| `invalid_arguments`          | Wrong number or kind of arguments                                                               | The expression or item, or the wrong argument | Give the arguments the function, operator or aggregation takes            |
| `unknown_ref`                | `ref` does not name an earlier `let`                                                            | The `ref` key                                 | Define the `let` before its use                                           |
| `duplicate_name`             | Repeated `let` name or relation alias; a table named like a `let`                               | The second name                               | Rename one; reach a `let` through `{ "ref" }`                             |
| `duplicate_column_name`      | Two items of a list produce the same column; an aggregation named like a group key              | The second item                               | Give one of them another `alias`                                          |
| `table_name_conflict`        | A table without schema, or a `let`, named like the PRQL standard library                        | The source, or the `name`                     | Give the schema of the table; rename the `let`                            |
| `invalid_literal`            | Malformed date, time or timestamp; a number that cannot be represented; a rejected string       | The literal                                   | Correct the value; send large integers as strings                         |
| `source_not_allowed`         | Policy: the table is not in `allowed_sources`                                                   | The source                                    | Use a table the back end allows, spelled the same way                     |
| `function_not_allowed`       | Policy: the function or aggregation is not in `allowed_functions`                               | The `fn` or `type` key                        | Use a function the back end allows                                        |
| `take_exceeds_limit`         | Policy: a `take` above `max_take`                                                               | The `take` key                                | Lower the `take`                                                          |
| `depth_exceeded`             | JSON nested deeper than `max_depth` (64 unless the back end changes it)                         | The node                                      | Reduce the nesting of the document                                        |
| `joins_exceeded`             | Policy: more `join` transforms than `max_joins`                                                 | `""`                                          | Remove joins                                                              |
| `raw_prql_disabled`          | `{ "prql" }` without `allow_raw_prql`                                                           | The expression                                | Build the expression from the other forms                                 |
| `inline_data_disabled`       | Inline data without `allow_inline_data`                                                         | The source                                    | Read from a table                                                         |

A rejected string (`invalid_literal`) has two single quotes in a row, a backslash together with a single quote, a lone surrogate, or a backslash while the back end has not enabled `allow_backslashes`.

## How the list is built

- **Every error, once.** At most one error for each pair of `path` and `code`.
- **Sorted** by `path`, then by `code`, comparing strings by Unicode code point: `/transforms/10` comes before `/transforms/2`.
- **A rejected node hides what is inside it.** Nothing is validated inside a node of the wrong JSON type, an unknown or ambiguous transform, a transform that is not allowed where it is, an unknown or ambiguous expression or condition, an unknown operator or function, or disabled inline data or raw PRQL. Fix it and validate again to see the rest.
- **An unknown key is reported at its own path**, and the known keys beside it are still validated. A missing required key is reported at the object that lacks it.
- **`null` is a value**: a key set to `null` is present. Leave an unset key out of the document.
- **Depth first**: when any node is nested deeper than `max_depth`, only `depth_exceeded` errors are reported.

## Examples

<!-- invalid: [{"code":"invalid_document","path":"/transforms/0/take"},{"code":"unknown_operator","path":"/transforms/1/filter/operator"}] -->
```json
{
  "source": "employees",
  "transforms": [
    { "take": 0 },
    { "filter": { "field": "name", "operator": "like", "value": "A%" } }
  ]
}
```

<!-- invalid: [{"code":"invalid_operator_value","path":"/transforms/0/filter/0"},{"code":"invalid_operator_value","path":"/transforms/0/filter/1/value"},{"code":"transform_not_allowed_here","path":"/transforms/1/transforms/0"},{"code":"duplicate_column_name","path":"/transforms/2/select/1"},{"code":"unknown_transform","path":"/transforms/3"}] -->
```json
{
  "source": "employees",
  "transforms": [
    {
      "filter": [
        { "field": "country", "operator": "==" },
        { "field": "id", "operator": "in", "value": [] }
      ]
    },
    {
      "group": ["department"],
      "transforms": [{ "filter": { "field": "salary", "operator": ">", "value": 1000 } }]
    },
    { "select": ["name", "manager.name"] },
    { "limit": 10 }
  ]
}
```

With a policy, the same list carries what the back end refuses:

<!-- options: {"policy":{"allowed_sources":["employees"],"max_take":100,"max_joins":0}} -->
<!-- invalid: [{"code":"joins_exceeded","path":""},{"code":"source_not_allowed","path":"/transforms/0/join"},{"code":"take_exceeds_limit","path":"/transforms/1/take"}] -->
```json
{
  "source": "employees",
  "transforms": [{ "join": "salaries", "using": ["employee_id"] }, { "take": 5000 }]
}
```
