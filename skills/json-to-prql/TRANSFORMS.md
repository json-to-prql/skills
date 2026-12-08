# Transforms

One section per principal key. "Root" is any full pipeline (the main one, a `let`, a subquery); a transform used where it is not allowed is `transform_not_allowed_here`. An object with no principal key is `unknown_transform`; with more than one, `ambiguous_transform` (`group` with its modifier `aggregate` is one transform).

## `select`

Allowed in root and group. A non-empty list; each item is a column name, `{ "field", "alias"? }` or `{ "expr", "alias" }`.

```json
{
  "source": "employees",
  "transforms": [
    {
      "select": [
        "id",
        { "field": "salary", "alias": "wage" },
        { "expr": { "op": "*", "args": [{ "field": "salary" }, 12] }, "alias": "yearly" }
      ]
    }
  ]
}
```
```prql
from employees
select {this.id, wage = this.salary, yearly = this.salary * 12}
```

Two items that produce the same column name (the alias, or the last segment of the column) are `duplicate_column_name`. The same holds for the lists of `derive`, `aggregate` and `group`. The format has no "every column except" form: list the columns to keep.

## `derive`

Allowed in root, group and window. A non-empty list of `{ "alias", "field" }`, `{ "alias", "expr" }` or an aggregation `{ "alias", "type", "field" | "expr" }`. `alias` is required. An aggregation here is a window function: over the group inside `group`, over the frame inside `window`, over all rows at the root.

```json
{
  "source": "employees",
  "transforms": [
    {
      "derive": [
        {
          "alias": "gross",
          "expr": { "op": "+", "args": [{ "field": "salary" }, { "field": "bonus" }] }
        },
        { "alias": "company_total", "type": "sum", "field": "salary" }
      ]
    }
  ]
}
```
```prql
from employees
derive {gross = this.salary + this.bonus, company_total = sum this.salary}
```

## `filter`

Allowed in root. One condition, or a non-empty list of conditions joined by `and`.

```json
{
  "source": "employees",
  "transforms": [
    {
      "filter": [
        { "field": "age", "operator": ">=", "value": 18 },
        {
          "or": [
            { "field": "country", "operator": "==", "value": "BR" },
            { "field": "country", "operator": "==", "value": "PT" }
          ]
        }
      ]
    }
  ]
}
```
```prql
from employees
filter this.age >= 18 && (this.country == "BR" || this.country == "PT")
```

A `filter` after a `group` with `aggregate` filters the aggregated rows (`HAVING` in SQL):

```json
{
  "source": "employees",
  "transforms": [
    { "group": ["department"], "aggregate": [{ "alias": "headcount", "type": "count" }] },
    { "filter": { "field": "headcount", "operator": ">", "value": 5 } }
  ]
}
```
```prql
from employees
group {this.department} (aggregate {headcount = count this})
filter this.headcount > 5
```

## `sort`

Allowed in root, group and window. A non-empty list; each item is a string (`"col"` or `"+col"` ascending, `"-col"` descending), `{ "field", "direction"? }` or `{ "expr", "direction"? }`. `direction` is `asc` (default) or `desc`.

```json
{
  "source": "employees",
  "transforms": [{ "sort": ["-created_at", { "field": "name", "direction": "asc" }] }]
}
```
```prql
from employees
sort {-this.created_at, this.name}
```

## `take`

Allowed in root and group. `take` is an integer of at least 1. The modifier `offset` is an integer of at least 0 and defaults to 0: page `n` (from 0) of size `s` is `{ "take": s, "offset": n * s }`.

```json
{ "source": "employees", "transforms": [{ "take": 10, "offset": 20 }] }
```
```prql
from employees
take 21..30
```

## `group`

Allowed in root. A non-empty list of columns (same items as `select`), and **exactly one** of the modifiers:

- `aggregate`: the list of an `aggregate` transform, one row per group;
- `transforms`: a non-empty pipeline of `aggregate`, `derive`, `select`, `sort`, `take`, `window`, applied to each group.

```json
{
  "source": "employees",
  "transforms": [
    {
      "group": ["department"],
      "transforms": [
        { "sort": ["-salary"] },
        { "derive": [{ "alias": "position", "expr": { "fn": "rank" } }] }
      ]
    }
  ]
}
```
```prql
from employees
group {this.department} (
  sort {-this.salary}
  derive {position = rank 1}
)
```

`sort` followed by `take` 1 inside a group is "the first row of each group":

```json
{
  "source": "employees",
  "transforms": [
    { "group": ["department"], "transforms": [{ "sort": ["-salary"] }, { "take": 1 }] }
  ]
}
```
```prql
from employees
group {this.department} (
  sort {-this.salary}
  take 1
)
```

An aggregation named like a key of its group is `duplicate_column_name`.

## `aggregate`

Allowed in root (one row for the whole relation) and in group. A non-empty list of `{ "alias", "type", "field"? }`, `{ "alias", "type", "expr" }` or `{ "alias", "expr" }`, where the expression already contains aggregation functions.

| `type`                                                                                 | Operand (`field` or `expr`) |
| -------------------------------------------------------------------------------------- | --------------------------- |
| `count`                                                                                | none: it counts rows        |
| `count_distinct`, `sum`, `average`, `min`, `max`, `stddev`, `any`, `all`, `concat_array` | required                    |

An unknown `type` is `unknown_function`; a missing or extra operand is `invalid_arguments`.

```json
{
  "source": "orders",
  "transforms": [
    {
      "aggregate": [
        { "alias": "total", "type": "count" },
        {
          "alias": "revenue",
          "type": "sum",
          "expr": { "op": "*", "args": [{ "field": "price" }, { "field": "qty" }] }
        }
      ]
    }
  ]
}
```
```prql
from orders
aggregate {total = count this, revenue = sum (this.price * this.qty)}
```

To count the rows where a column is not null, `sum` a `case`:

```json
{
  "source": "employees",
  "transforms": [
    {
      "aggregate": [
        {
          "alias": "with_email",
          "type": "sum",
          "expr": {
            "case": [{ "when": { "field": "email", "operator": "is_not_null" }, "then": 1 }],
            "else": 0
          }
        }
      ]
    }
  ]
}
```
```prql
from employees
aggregate {with_email = sum (case [this.email != null => 1, true => 0])}
```

## `join`

Allowed in root.

| Key     | Value                                                                                        |
| ------- | -------------------------------------------------------------------------------------------- |
| `join`  | The relation: a table name, `{ "table" }`, `{ "ref" }`, inline data or a query               |
| `alias` | Optional. Name of the joined relation in the rest of the pipeline                            |
| `side`  | `inner` (default), `left`, `right`, `full`                                                   |
| `using` | Non-empty list of column names present on both sides                                         |
| `on`    | Non-empty list of `{ "left", "right" }` pairs (equalities joined by `and`), or a condition   |

Exactly one of `using` and `on`. In a pair, a column without relation belongs to the left side (`left`) or to the joined relation (`right`).

```json
{
  "source": { "table": "employees", "alias": "e" },
  "transforms": [
    {
      "join": "departments",
      "alias": "d",
      "side": "left",
      "on": [{ "left": "department_id", "right": "id" }]
    },
    { "select": ["e.name", { "field": "d.name", "alias": "department" }] }
  ]
}
```
```prql
from e = employees
join side:left d = departments (this.department_id == that.id)
select {e.name, department = d.name}
```

After a join, qualify the columns (`"e.name"`, `"d.name"`). Without an alias the prefix is the table name (`"employees.name"`).

When `on` is a condition, qualify both sides in it:

```json
{
  "source": { "table": "employees", "alias": "e" },
  "transforms": [
    {
      "join": "departments",
      "alias": "d",
      "on": {
        "and": [
          { "field": "e.department_id", "operator": "==", "value": { "field": "d.id" } },
          { "field": "d.active", "operator": "==", "value": true }
        ]
      }
    }
  ]
}
```
```prql
from e = employees
join d = departments (e.department_id == d.id && d.active == true)
```

## `window`

Allowed in root and group. The value is the frame; the modifier `transforms` is a non-empty pipeline of `sort` and `derive`.

| Frame                                               | Rows of the frame                                   |
| --------------------------------------------------- | --------------------------------------------------- |
| `{}`                                                | Every row                                           |
| `{ "rows": { "preceding": 3, "following": 0 } }`    | The 3 rows before, and the current one              |
| `{ "rows": { "preceding": null, "following": 0 } }` | Every row before, and the current one               |
| `{ "range": { "preceding": 7, "following": 7 } }`   | Rows whose sort value is within 7 of the current one |
| `{ "expanding": true }`                             | Every row before, and the current one               |
| `{ "rolling": 7 }`                                  | The last 7 rows, the current one included           |

`preceding` and `following` are both required: an integer of at least 0, or `null` for unbounded. `rolling` is an integer of at least 1.

```json
{
  "source": "prices",
  "transforms": [
    {
      "window": { "rolling": 7 },
      "transforms": [
        { "sort": ["day"] },
        { "derive": [{ "alias": "avg_7d", "type": "average", "field": "price" }] }
      ]
    }
  ]
}
```
```prql
from prices
window rolling:7 (
  sort {this.day}
  derive {avg_7d = average this.price}
)
```

Inside a `group`, the window runs per group (a running total per customer):

```json
{
  "source": "orders",
  "transforms": [
    {
      "group": ["customer_id"],
      "transforms": [
        {
          "window": { "expanding": true },
          "transforms": [
            { "sort": ["day"] },
            { "derive": [{ "alias": "running", "type": "sum", "field": "total" }] }
          ]
        }
      ]
    }
  ]
}
```
```prql
from orders
group {this.customer_id} (
  window expanding:true (
    sort {this.day}
    derive {running = sum this.total}
  )
)
```

## `append`, `union`, `intersect`, `remove`

Allowed in root. Each receives a relation.

| Principal key | SQL (PostgreSQL)                                              |
| ------------- | ------------------------------------------------------------- |
| `append`      | `UNION ALL`                                                   |
| `union`       | `UNION DISTINCT`                                              |
| `intersect`   | `INTERSECT ALL`                                               |
| `remove`      | `EXCEPT ALL`                                                  |

`append` takes the modifier `by`: `position` (default) or `name`, which matches the columns by name. Give both relations a `select` so their columns are known.

```json
{
  "source": "employees",
  "transforms": [
    { "select": ["id", "email"] },
    {
      "append": { "source": "contractors", "transforms": [{ "select": ["email", "id"] }] },
      "by": "name"
    }
  ]
}
```
```prql
from employees
select {this.id, this.email}
append by:name (
  from contractors
  select {this.email, this.id}
)
```

```json
{
  "source": "employees",
  "transforms": [
    { "select": ["email"] },
    { "union": { "source": "contractors", "transforms": [{ "select": ["email"] }] } }
  ]
}
```
```prql
from employees
select {this.email}
append (
  from contractors
  select {this.email}
)
group this (take 1)
```

## `distinct`

Allowed in root. `true` keeps one of each whole row (`SELECT DISTINCT`); a non-empty list of columns keeps one row for each value of those columns (`DISTINCT ON` in PostgreSQL).

```json
{
  "source": "employees",
  "transforms": [{ "select": ["country", "city"] }, { "distinct": true }]
}
```
```prql
from employees
select {this.country, this.city}
group this (take 1)
```
