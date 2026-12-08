# Conditions and expressions

## Conditions

Used by `filter`, by `join.on` and by `case.when`. A comparison has exactly one of `field` and `expr`. `and` and `or` take a non-empty list.

| `operator`                                 | `value`                                              | Meaning                                     |
| ------------------------------------------ | ---------------------------------------------------- | ------------------------------------------- |
| `==` `!=` `>` `>=` `<` `<=`                | An expression                                        | Comparison                                  |
| `in`, `not_in`                             | Non-empty list of expressions                        | Equal to one of them, or to none            |
| `between`                                  | `[min, max]`; one of the two may be `null` (open)    | Inclusive range                             |
| `is_null`, `is_not_null`                   | None: a `value` is an error                          | Comparison with `null`                      |
| `contains`, `starts_with`, `ends_with`     | A string                                             | Text match                                  |
| `icontains`, `istarts_with`, `iends_with`  | A string                                             | Text match on both sides in lower case      |
| `regex`                                    | A string                                             | Regular expression match                    |

An unknown operator is `unknown_operator`. A `value` of the wrong kind, a missing `value`, or a `between` with both bounds `null` is `invalid_operator_value`.

```json
{
  "source": "employees",
  "transforms": [
    {
      "filter": {
        "or": [
          {
            "and": [
              { "field": "age", "operator": "between", "value": [18, 30] },
              { "field": "name", "operator": "icontains", "value": "ana" }
            ]
          },
          { "not": { "field": "id", "operator": "in", "value": [1, 2, 3] } },
          { "field": "deleted_at", "operator": "is_null" }
        ]
      }
    }
  ]
}
```
```prql
from employees
filter ((this.age | in 18..30) && (this.name | text.lower | text.contains (text.lower "ana"))) || !(this.id | in [1, 2, 3]) || this.deleted_at == null
```

The left side can be an expression, and the right side a column:

```json
{
  "source": "products",
  "transforms": [
    {
      "filter": [
        { "expr": { "fn": "lower", "args": [{ "field": "name" }] }, "operator": "==", "value": "ana" },
        { "field": "price", "operator": ">", "value": { "field": "cost" } },
        { "expr": { "field": "active" } }
      ]
    }
  ]
}
```
```prql
from products
filter (this.name | text.lower) == "ana" && this.price > this.cost && this.active
```

## Expressions

An expression is a literal (string, number, boolean, `null`) or an object with exactly one of the principal keys `field`, `date`, `time`, `timestamp`, `interval`, `op`, `fn`, `case`, `cast`, `concat`, `prql`.

### Dates, times and intervals

| JSON                                              | Format                                       |
| ------------------------------------------------- | -------------------------------------------- |
| `{ "date": "2024-01-01" }`                        | `YYYY-MM-DD`                                 |
| `{ "time": "14:30" }`                             | `HH:MM[:SS[.ffffff]]`                        |
| `{ "timestamp": "2024-01-01T14:30:00Z" }`         | `YYYY-MM-DDTHH:MM:SS[.ffffff][Z\|±HH:MM]`    |
| `{ "interval": { "value": 30, "unit": "days" } }` | `value` is an integer; `unit` from the list  |

Interval units: `years`, `months`, `weeks`, `days`, `hours`, `minutes`, `seconds`, `milliseconds`, `microseconds`.

Dates and times are checked: real calendar dates, hours below 24, minutes and seconds below 60, at most 6 fractional digits. A timestamp always has seconds. Anything else is `invalid_literal`.

```json
{
  "source": "employees",
  "transforms": [
    {
      "filter": [
        { "field": "born_on", "operator": "between", "value": [{ "date": "1990-01-01" }, null] },
        {
          "field": "hired_at",
          "operator": ">=",
          "value": {
            "op": "-",
            "args": [{ "fn": "now" }, { "interval": { "value": 30, "unit": "days" } }]
          }
        }
      ]
    }
  ]
}
```
```prql
from employees
filter (this.born_on | in @1990-01-01..) && this.hired_at >= (date.now - 30days)
```

### Operators

`{ "op": name, "args": [...] }`.

| `op`                        | Arguments | Meaning               |
| --------------------------- | --------- | --------------------- |
| `+` `-` `*` `/`             | 2         | Arithmetic            |
| `//`                        | 2         | Integer division      |
| `%`                         | 2         | Remainder             |
| `**`                        | 2         | Power                 |
| `neg`                       | 1         | Negation of a number  |
| `==` `!=` `>` `>=` `<` `<=` | 2         | Comparison            |
| `and`, `or`                 | 2 or more | Boolean               |
| `not`                       | 1         | Boolean negation      |
| `coalesce`                  | 2 or more | First non-null value  |
| `regex`                     | 2         | Regular expression match |

An unknown `op` is `unknown_operator`; a wrong number of arguments is `invalid_arguments`.

### `case`

The first branch whose condition holds gives the value. Without `else`, the result is `null` when nothing matches.

```json
{
  "source": "employees",
  "transforms": [
    {
      "derive": [
        {
          "alias": "level",
          "expr": {
            "case": [
              { "when": { "field": "salary", "operator": ">=", "value": 10000 }, "then": "high" },
              { "when": { "field": "salary", "operator": ">=", "value": 5000 }, "then": "medium" }
            ],
            "else": "low"
          }
        }
      ]
    }
  ]
}
```
```prql
from employees
derive {level = case [this.salary >= 10000 => "high", this.salary >= 5000 => "medium", true => "low"]}
```

### `cast`

`{ "cast": Expr, "to": Type }`. Types: `int`, `float`, `bool`, `text`, `date`, `time`, `timestamp`, `decimal`.

The type name reaches the SQL untranslated (`CAST(x AS text)`), so **`cast` depends on the SQL dialect**: `text` is valid in PostgreSQL and not in MySQL or BigQuery.

### `concat`

A non-empty list of strings and `{ "field" }`, joined into one string. A column used here cannot contain `"`, `{` or `}` in its name.

```json
{
  "source": "employees",
  "transforms": [
    {
      "derive": [
        {
          "alias": "full_name",
          "expr": { "concat": [{ "field": "first_name" }, " ", { "field": "last_name" }] }
        }
      ]
    }
  ]
}
```
```prql
from employees
derive {full_name = f"{this.first_name} {this.last_name}"}
```

### `prql`

`{ "prql": "..." }` is raw PRQL text. It is rejected with `raw_prql_disabled` unless the back end enables `allow_raw_prql`, which removes every guarantee of the policy. Build the expression from the other forms.
