# Functions

`{ "fn": name, "args": [...] }`. The main value comes first and the parameters after it, as in SQL: `round(x, 2)` is `{ "fn": "round", "args": [{ "field": "x" }, 2] }`. `args` may be left out when the function takes none.

An unknown name is `unknown_function`. A wrong number of arguments, or an expression where a literal is required, is `invalid_arguments`. The library always writes the PRQL; `prqlc` reports the error when the SQL dialect lacks the function.

```json
{
  "source": "orders",
  "transforms": [
    {
      "derive": [
        {
          "alias": "unit_price",
          "expr": {
            "fn": "round",
            "args": [{ "op": "/", "args": [{ "field": "total" }, { "field": "qty" }] }, 2]
          }
        },
        { "alias": "month", "expr": { "fn": "date_trunc", "args": [{ "field": "created_at" }, "month"] } }
      ]
    }
  ]
}
```
```prql
from orders
derive {unit_price = ((this.total / this.qty) | math.round 2), month = (this.created_at | date.trunc "month")}
```

## Text

| `fn`                                                 | Arguments                 | Notes                  |
| ---------------------------------------------------- | ------------------------- | ---------------------- |
| `lower`, `upper`, `trim`, `ltrim`, `rtrim`, `length` | (v)                       |                        |
| `substring`                                          | (v, start, length)        | `start` is 1-based     |
| `replace`                                            | (v, pattern, replacement) |                        |
| `contains`, `starts_with`, `ends_with`               | (v, s)                    | A boolean              |

## Math

| `fn`                                                              | Arguments       | Notes                                        |
| ----------------------------------------------------------------- | --------------- | -------------------------------------------- |
| `abs`, `floor`, `ceil`, `sqrt`, `exp`, `ln`, `log10`              | (v)             |                                              |
| `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `degrees`, `radians` | (v)             |                                              |
| `round`                                                           | (v, digits = 0) | `digits` is an integer literal               |
| `pow`                                                             | (v, exponent)   |                                              |
| `log`                                                             | (v, base)       |                                              |
| `pi`                                                              | ()              |                                              |

## Dates

| `fn`          | Arguments          | Notes                                                                     | SQL dialects                         |
| ------------- | ------------------ | ------------------------------------------------------------------------- | ------------------------------------ |
| `now`         | ()                 | The current timestamp                                                     | all                                  |
| `format_date` | (v, format)        | `format` is a string literal with `chrono` specifiers (`"%Y-%m-%d"`)      | all but SQLite                       |
| `date_trunc`  | (v, unit)          | `unit` is a string literal                                                | all but SQLite                       |
| `date_diff`   | (unit, start, end) | `unit` comes first, as a string literal                                   | all but PostgreSQL and SQLite        |

`unit` is one of `year`, `quarter`, `month`, `week`, `day`, `hour`, `minute`, `second`.

## Aggregation

`count` (no arguments), and `count_distinct`, `sum`, `average`, `min`, `max`, `stddev`, `any`, `all`, `concat_array` (one argument each). They are the `type` values of `aggregate`; the `fn` form lets them be combined in one expression:

```json
{
  "source": "games",
  "transforms": [
    {
      "aggregate": [
        {
          "alias": "win_rate",
          "expr": {
            "op": "/",
            "args": [{ "fn": "sum", "args": [{ "field": "won" }] }, { "fn": "count" }]
          }
        }
      ]
    }
  ]
}
```
```prql
from games
aggregate {win_rate = (sum this.won) / (count this)}
```

## Window

Used in a `derive`, after a `sort` that gives the order.

| `fn`                       | Arguments       | Notes                                          |
| -------------------------- | --------------- | ---------------------------------------------- |
| `row_number`               | ()              |                                                |
| `rank`, `rank_dense`       | ()              | The order comes from the `sort` before         |
| `lag`, `lead`              | (v, offset = 1) | `offset` is an integer literal of at least 0   |
| `first`, `last`            | (v)             |                                                |

```json
{
  "source": "orders",
  "transforms": [
    { "sort": ["day"] },
    { "derive": [{ "alias": "previous", "expr": { "fn": "lag", "args": [{ "field": "total" }] } }] }
  ]
}
```
```prql
from orders
sort {this.day}
derive {previous = lag 1 this.total}
```
