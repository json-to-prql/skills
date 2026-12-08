---
name: json-to-prql
description: Reference for the json-to-prql document format, a JSON query that libraries turn into PRQL. Use when writing, reading or changing a document or the code that builds one, choosing a transform, operator or function, or explaining a validation error code.
---

# The json-to-prql document

A **document** is a JSON object that describes one query: where the rows come from (`source`) and what happens to them (`transforms`), in order. A json-to-prql library validates it and writes PRQL; `prqlc` compiles that PRQL to SQL.

```json
{
  "source": "employees",
  "transforms": [
    { "filter": { "field": "country", "operator": "==", "value": "BR" } },
    {
      "group": ["department"],
      "aggregate": [{ "alias": "avg_salary", "type": "average", "field": "salary" }]
    },
    { "sort": ["-avg_salary"] },
    { "take": 10 }
  ]
}
```
```prql
from employees
filter this.country == "BR"
group {this.department} (aggregate {avg_salary = average this.salary})
sort {-this.avg_salary}
take 10
```

A document is right when the library's `validate` returns an empty list for it **and** its PRQL compiles with `prqlc` for the project's SQL dialect. The library knows no column of the database: a column that does not exist, or a type mismatch, is reported by `prqlc` or by the database, never by `validate`.

## Reference files

- [SOURCES.md](SOURCES.md): read before writing a `source` that is more than a table name (schema, alias, `let` and `ref`, a subquery, inline data).
- [TRANSFORMS.md](TRANSFORMS.md): read before writing a transform: the keys of each one, with an example and its PRQL.
- [EXPRESSIONS.md](EXPRESSIONS.md): read before writing a condition or an expression: every operator and the `value` it takes, `case`, `cast`, `concat`, dates, times and intervals.
- [FUNCTIONS.md](FUNCTIONS.md): read before writing `fn`: every function, its arguments, and the SQL dialects that lack it.
- [ERRORS.md](ERRORS.md): read when a document is rejected: every error code, its cause, where its `path` points and the fix.

## Conventions

- Keys and enumerated values are snake_case. An unknown key is an error, everywhere.
- A transform is an object identified by its **principal key**, the name of the transform; its other keys modify that transform.
- Where a column is expected, a string is a column name: `"select": ["id", "name"]`.
- Where a value is expected, a JSON primitive is a literal: `"value": "active"` is the string `active`. A column in a value position is `{ "field": "other_column" }`.
- A dot separates a relation from its column: `"d.name"` is column `name` of relation `d`. A column whose own name contains a dot cannot be written.
- An alias is always in `alias`, a nested pipeline always in `transforms`, and order is always carried by an array.

## Root

| Key                   | Required | Value                                                                          |
| --------------------- | -------- | ------------------------------------------------------------------------------ |
| `source`              | yes      | A table name (`"employees"`, `"public.employees"`) or a source object          |
| `transforms`          | no       | The pipeline: a list of transforms, applied in order                           |
| `let`                 | no       | Named relations, `{ "name", "source", "transforms"? }`, used through `{ "ref" }` |
| `version`             | no       | Only `"1"`. Beside it, `name` and `description` take free text                 |

A **query** is `{ "source", "transforms"? }`, the same shape as the root. A **relation** is what `join` and the set operations receive: a table name, a source object or a query.

## Transforms

| Principal key                             | Allowed in          | Value and modifiers                                                             |
| ----------------------------------------- | ------------------- | ------------------------------------------------------------------------------- |
| `select`                                  | root, group         | Non-empty list of column, `{ "field", "alias"? }` or `{ "expr", "alias" }`      |
| `derive`                                  | root, group, window | Non-empty list of `{ "alias", "field" \| "expr" }` or an aggregation with `alias` |
| `filter`                                  | root                | A condition, or a non-empty list of conditions joined by `and`                  |
| `sort`                                    | root, group, window | Non-empty list of `"col"`, `"-col"` or `{ "field" \| "expr", "direction"? }`    |
| `take`                                    | root, group         | Integer of at least 1. Modifier `offset`, at least 0                            |
| `group`                                   | root                | Non-empty list of columns. Exactly one of the modifiers `aggregate`, `transforms` |
| `aggregate`                               | root, group         | Non-empty list of `{ "alias", "type", "field" \| "expr" }` or `{ "alias", "expr" }` |
| `join`                                    | root                | A relation. Modifiers `alias`, `side`, and exactly one of `using`, `on`         |
| `window`                                  | root, group         | A frame. Modifier `transforms`: a pipeline of `sort` and `derive`               |
| `append`, `union`, `intersect`, `remove`  | root                | A relation. `append` takes the modifier `by`                                    |
| `distinct`                                | root                | `true` for whole rows, or a non-empty list of columns                           |

"Root" is any full pipeline: the main one, a `let` and a subquery. "Group" and "window" are the `transforms` of those two.

- **After a `join`, qualify every column** with its relation: `"e.salary"`, `"d.name"`, or the table name when the relation has no alias. `validate` cannot see this; `prqlc` answers `Ambiguous name`.
- **`filter` goes outside `group`.** Placed after a `group` with `aggregate`, it becomes `HAVING`.
- **`count` takes no `field`**: it counts rows. To count non-null values, `sum` a `case`.
- **Every list is non-empty.** A transform with nothing to say is left out of `transforms`.

## Conditions and expressions

```text
Condition =
  | { "field": string, "operator": Operator, "value"?: ... }   comparison on a column
  | { "expr": Expr,    "operator": Operator, "value"?: ... }   comparison on an expression
  | { "and": Condition[] } | { "or": Condition[] } | { "not": Condition }
  | { "expr": Expr }                                           a boolean expression

Expr =
  | string | number | boolean | null                           literal
  | { "field": string }                                        column
  | { "date": ... } | { "time": ... } | { "timestamp": ... } | { "interval": { "value", "unit" } }
  | { "op": Operator, "args": Expr[] }
  | { "fn": Name, "args"?: Expr[] }
  | { "case": [{ "when": Condition, "then": Expr }, ...], "else"?: Expr }
  | { "cast": Expr, "to": Type }
  | { "concat": (string | { "field": string })[] }
```

Comparison operators: `==` `!=` `>` `>=` `<` `<=` (value: an Expr), `in` `not_in` (non-empty list), `between` (`[min, max]`), `is_null` `is_not_null` (no `value`), `contains` `starts_with` `ends_with` `icontains` `istarts_with` `iends_with` `regex` (a string).

## Names and literals

- **Names.** A segment of a column, table or alias is rejected (`invalid_identifier`) when it is empty, is `this`, `that` or `*`, or contains a backtick, a backslash or a control character. Any other name is accepted, spaces and PRQL keywords included.
- **Tables.** A table without schema, or a `let`, named like a part of the PRQL standard library (`select`, `count`, `date`, `text`, ...) is rejected (`table_name_conflict`): give the schema, `"public.select"`.
- **Numbers** are IEEE 754 doubles. An integer outside ±(2^53 − 1) is rejected (`invalid_literal`): send larger identifiers as strings.
- **Strings.** Rejected (`invalid_literal`): two single quotes in a row; a backslash together with a single quote; any backslash, unless the back end enables `allow_backslashes`.

## Errors

Validation reports every error at once, sorted by `path` and then by `code`, each as `{ "code": "invalid_operator_value", "path": "/transforms/0/filter/value", "message": "..." }`.

`code` is stable and the same in every library. `path` is a JSON Pointer to the offending node of the document; `""` is the document itself. `message` is English text for developers and may differ between libraries.
