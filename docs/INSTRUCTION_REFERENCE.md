# PaperCode instruction reference

> Generated from `src/core/language/registry.ts` by `scripts/gen-instruction-docs.ts`. Do not edit by hand.

52 instructions in 8 categories.

## ■ Structure

Program boundaries and reusable modules.

### `START` — Start

First card of every program.

Top level only. At most one per program.

```
START
```

### `END` — End

Last card of every program. Execution stops here.

Top level only. At most one per program.

```
END
```

### `MODULE` — Module

Defines a reusable block of cards that runs only when called.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Name used by CALL. Max 32 chars. |

Block card: open of MODULE. Top level only.

```
MODULE name=summarize
```

### `END_MODULE` — End module

Closes a MODULE block.

Block card: close of MODULE.

```
END_MODULE
```

### `CALL` — Call module

Runs a MODULE, then continues with the next card.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Module to run. Max 32 chars. |

```
CALL name=summarize
```

## ▼ Input

Bring values and datasets into the program.

### `INPUT` — Input

Asks the user for a value before the program runs.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Variable that receives the value. Max 32 chars. |
| `type` | enum (number \| text \| bool) | yes | Kind of value to ask for. |
| `label` | text | no | Question shown to the user. Max 60 chars. |
| `default` | text | no | Value used when the user accepts the default. Max 40 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `name`.

```
INPUT name=budget type=number label="Monthly budget" default="1200"
```

### `PARAMETER` — Parameter

A named constant you can change on the card.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Constant name. Max 32 chars. |
| `value` | expr | yes | Constant value or expression. Max 80 chars. |

Declares/updates the variable in `name`.

```
PARAMETER name=taxRate value="0.18"
```

### `READ_CSV` — Read CSV

Loads a CSV dataset attached at run time into a table.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `source` | text | yes | Name of the dataset slot. You attach a file with this name when running. Max 40 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `into`.

```
READ_CSV into=expenses source="expenses.csv"
```

### `READ_JSON` — Read JSON

Loads a JSON dataset attached at run time.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `source` | text | yes | Name of the dataset slot. Max 40 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `into`.

```
READ_JSON into=orders source="orders.json"
```

### `READ_FORM` — Read form

Loads verified PaperForms submissions as a table.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `form` | text | yes | Id of the PaperForm whose verified submissions to read. Max 40 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `into`.

```
READ_FORM into=responses form="survey-01"
```

## ◆ Variables

Declare and update named values.

### `DECLARE` — Declare

Creates a new variable with a type and starting value.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | New variable name. Max 32 chars. |
| `type` | enum (number \| text \| bool \| list \| record \| any) | yes | Value type. |
| `value` | expr | no | Starting value. Defaults to 0, "", false, [] or {}. Max 80 chars. |

Declares/updates the variable in `name`.

```
DECLARE name=total type=number value="0"
```

### `SET` — Set

Changes the value of an existing variable.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | var | yes | Existing variable to update. Max 32 chars. |
| `value` | expr | yes | Expression for the new value. Max 120 chars. |

```
SET name=total value="total + row.amount"
```

### `CALCULATE` — Calculate

Evaluates an expression and stores the result.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `expr` | expr | yes | Arithmetic, text or logic expression. Max 120 chars. |

Declares/updates the variable in `into`.

```
CALCULATE into=net expr="gross * (1 - taxRate)"
```

### `ARRAY` — List

Creates a list from comma-separated values.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | List variable name. Max 32 chars. |
| `items` | expr | yes | Comma-separated expressions, e.g. 10, 20, 30. Max 120 chars. |

Declares/updates the variable in `name`.

```
ARRAY name=scores items="72, 88, 95"
```

### `OBJECT` — Record

Creates a record from key: value pairs.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Record variable name. Max 32 chars. |
| `fields` | expr | yes | Pairs like name: "Ada", age: 36. Max 120 chars. |

Declares/updates the variable in `name`.

```
OBJECT name=client fields="name: \"Ada\", tier: 2"
```

### `GET_FIELD` — Get field

Reads a field from a record or an item from a list.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | expr | yes | Record or list expression. Max 60 chars. |
| `field` | text | yes | Field name, or 0-based index for lists. Max 40 chars. |

Declares/updates the variable in `into`.

```
GET_FIELD into=top from=ranked field="0"
```

## ◇ Logic

Branches and loops. Blocks open and close with matching cards.

### `IF` — If

Runs the following cards only when the condition is true.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `condition` | expr | yes | Expression that is true or false. Max 120 chars. |

Block card: open of IF.

```
IF condition="total > budget"
```

### `ELSE` — Else

Starts the cards that run when the IF condition is false.

Block card: middle of IF.

```
ELSE
```

### `END_IF` — End if

Closes an IF block.

Block card: close of IF.

```
END_IF
```

### `REPEAT` — Repeat

Runs the enclosed cards a fixed number of times.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `times` | expr | yes | Number of repetitions (whole number). Max 60 chars. |
| `counter` | ident | no, default `i` | Loop counter variable, starting at 1. Max 32 chars. |

Block card: open of REPEAT.

```
REPEAT times="3" counter=i
```

### `END_REPEAT` — End repeat

Closes a REPEAT block.

Block card: close of REPEAT.

```
END_REPEAT
```

### `FOR_EACH` — For each

Runs the enclosed cards once for every item of a list or table.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `item` | ident | yes | Variable holding the current item. Max 32 chars. |
| `in` | expr | yes | List or table to iterate. Max 60 chars. |

Block card: open of FOR_EACH.

```
FOR_EACH item=row in=expenses
```

### `END_FOR_EACH` — End for each

Closes a FOR_EACH block.

Block card: close of FOR_EACH.

```
END_FOR_EACH
```

## ▤ Data

Filter, sort, group, aggregate and clean tables.

### `FILTER` — Filter

Keeps the rows where the condition is true.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `where` | rowexpr | yes | Condition per row. Use row.field. Max 120 chars. |

Declares/updates the variable in `into`.

```
FILTER into=large from=expenses where="row.amount > 100"
```

### `SORT` — Sort

Orders rows by a column.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `by` | column | yes | Column to sort by. Max 40 chars. |
| `order` | enum (asc \| desc) | no, default `asc` | Ascending or descending. |

Declares/updates the variable in `into`.

```
SORT into=ranked from=totals by=value order=desc
```

### `GROUP_BY` — Group by

Groups rows by a column and aggregates each group.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `by` | column | yes | Column whose values form the groups. Max 40 chars. |
| `measure` | enum (count \| sum \| average \| min \| max) | yes | Aggregate per group. |
| `field` | column | no | Column to aggregate (not needed for count). Max 40 chars. |
| `as` | column | no, default `value` | Name of the aggregated column. Max 40 chars. |

Declares/updates the variable in `into`.

```
GROUP_BY into=byCategory from=expenses by=category measure=sum field=amount
```

### `SUM` — Sum

Adds up a numeric column or list.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `field` | column | no | Column to aggregate. Leave empty when the list holds plain numbers. Max 40 chars. |

Declares/updates the variable in `into`.

```
SUM into=total from=expenses field=amount
```

### `COUNT` — Count

Counts rows, optionally only those matching a condition.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `where` | rowexpr | no | Optional condition per row. Max 120 chars. |

Declares/updates the variable in `into`.

```
COUNT into=n from=expenses
```

### `AVERAGE` — Average

Mean of a numeric column or list.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `field` | column | no | Column to aggregate. Leave empty when the list holds plain numbers. Max 40 chars. |

Declares/updates the variable in `into`.

```
AVERAGE into=mean from=expenses field=amount
```

### `MIN` — Minimum

Smallest value of a numeric column or list.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `field` | column | no | Column to aggregate. Leave empty when the list holds plain numbers. Max 40 chars. |

Declares/updates the variable in `into`.

```
MIN into=lowest from=expenses field=amount
```

### `MAX` — Maximum

Largest value of a numeric column or list.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `field` | column | no | Column to aggregate. Leave empty when the list holds plain numbers. Max 40 chars. |

Declares/updates the variable in `into`.

```
MAX into=highest from=expenses field=amount
```

### `DEDUPLICATE` — Deduplicate

Removes repeated rows, keeping the first.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `by` | columns | no | Comma-separated columns that identify a duplicate. Empty = whole row. Max 80 chars. |

Declares/updates the variable in `into`.

```
DEDUPLICATE into=unique from=contacts by="email"
```

### `TRANSFORM` — Transform

Sets a column on every row from an expression.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `column` | column | yes | Column to create or replace. Max 40 chars. |
| `value` | rowexpr | yes | Expression per row. Use row.field. Max 120 chars. |

Declares/updates the variable in `into`.

```
TRANSFORM into=withTax from=items column=gross value="row.price * 1.18"
```

### `VALIDATE` — Validate

Checks a rule on every row; drops failing rows or stops the program.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `rule` | rowexpr | yes | Condition every valid row satisfies. Max 120 chars. |
| `action` | enum (drop \| stop) | yes | Drop invalid rows or stop with an error. |
| `rejected` | ident | no | Optional variable receiving the rows that failed. Max 32 chars. |
| `message` | text | no | Explanation used when the program stops. Max 80 chars. |

Declares/updates the variable in `into`.

```
VALIDATE into=clean from=raw rule="row.amount >= 0" action=drop rejected=bad
```

### `FILL_MISSING` — Fill missing

Replaces empty values in a column.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `column` | column | yes | Column to fill. Max 40 chars. |
| `value` | rowexpr | yes | Value or per-row expression. Max 80 chars. |

Declares/updates the variable in `into`.

```
FILL_MISSING into=filled from=raw column=region value="\"Unknown\""
```

### `SELECT_COLUMNS` — Select columns

Keeps only the listed columns, in that order.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `columns` | columns | yes | Comma-separated column names. Max 120 chars. |

Declares/updates the variable in `into`.

```
SELECT_COLUMNS into=slim from=raw columns="name, email"
```

### `LIMIT` — Limit

Keeps the first N rows.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `from` | var | yes | Variable holding the table or list to read. Max 32 chars. |
| `count` | expr | yes | Number of rows to keep. Max 40 chars. |

Declares/updates the variable in `into`.

```
LIMIT into=top3 from=ranked count="3"
```

## ➜ Action

Notifications, local storage and file exports.

### `NOTIFY` — Notify

Shows an in-app notification. Nothing leaves your device.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `message` | template | yes | Text; put expressions in {braces}. Max 120 chars. |
| `level` | enum (info \| success \| warning) | no, default `info` | Notification style. |

Side effect: notify.

```
NOTIFY message="Over budget by {total - budget}" level=warning
```

### `SAVE` — Save

Stores a value in this program’s local storage on this device.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `key` | text | yes | Storage key. Max 40 chars. |
| `value` | expr | yes | Value to store. Max 80 chars. |

Side effect: storage.

```
SAVE key="lastTotal" value="total"
```

### `LOAD` — Load

Reads a value saved earlier by this program.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `into` | ident | yes | Variable that receives the result. Max 32 chars. |
| `key` | text | yes | Storage key. Max 40 chars. |
| `default` | expr | no | Value when nothing is stored. Max 60 chars. |

Side effect: storage. Declares/updates the variable in `into`.

```
LOAD into=previous key="lastTotal" default="0"
```

### `EXPORT` — Export

Produces a CSV or JSON file you can download after the run.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `from` | var | yes | Value or table to export. Max 32 chars. |
| `format` | enum (csv \| json) | yes | File format. |
| `filename` | text | yes | Name of the file. Max 60 chars. |

Side effect: export.

```
EXPORT from=clean format=csv filename="clean.csv"
```

## ▲ Output

Show values, tables, charts and reports.

### `DISPLAY` — Display

Shows a value in the output panel.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `value` | expr | yes | Expression to show. Max 120 chars. |
| `label` | text | no | Caption. Max 60 chars. |

```
DISPLAY value="total" label="Total spent"
```

### `TABLE` — Table

Shows a table.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `from` | var | yes | Table variable. Max 32 chars. |
| `title` | text | no | Table heading. Max 60 chars. |

```
TABLE from=byCategory title="Spending by category"
```

### `CHART` — Chart

Draws a bar, line or pie chart from a table.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `from` | var | yes | Table variable. Max 32 chars. |
| `kind` | enum (bar \| line \| pie) | yes | Chart style. |
| `x` | column | yes | Column for labels / x-axis. Max 40 chars. |
| `y` | column | yes | Numeric column for values. Max 40 chars. |
| `title` | text | no | Chart heading. Max 60 chars. |

```
CHART from=byCategory kind=bar x=category y=value title="By category"
```

### `REPORT` — Report

Writes a text report; put expressions in {braces}.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `title` | text | yes | Report heading. Max 60 chars. |
| `body` | template | yes | Report text with {expressions}. Max 240 chars. |

```
REPORT title="Summary" body="Spent {total} of {budget}."
```

## ▣ App

Build an interactive app: inputs, a button and downloads.

### `FORM` — App form

Turns the program into an interactive PaperApp with this title.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `title` | text | yes | Title shown above the inputs. Max 60 chars. |
| `description` | text | no | One-line explanation. Max 120 chars. |

Top level only. At most one per program.

```
FORM title="Quote generator"
```

### `NUMBER_INPUT` — Number field

A number field in the app (or a prompt when run directly).

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Variable that receives the number. Max 32 chars. |
| `label` | text | yes | Field label. Max 60 chars. |
| `default` | number | no, default `0` | Initial value. |
| `min` | number | no | Smallest allowed value. |
| `max` | number | no | Largest allowed value. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `name`.

```
NUMBER_INPUT name=hours label="Hours" default=10 min=0
```

### `TEXT_INPUT` — Text field

A text field in the app.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Variable that receives the text. Max 32 chars. |
| `label` | text | yes | Field label. Max 60 chars. |
| `default` | text | no | Initial text. Max 60 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `name`.

```
TEXT_INPUT name=client label="Client name"
```

### `SELECT` — Choice field

A drop-down choice in the app.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Variable that receives the chosen option. Max 32 chars. |
| `label` | text | yes | Field label. Max 60 chars. |
| `options` | columns | yes | Comma-separated options. Max 120 chars. |
| `default` | text | no | Initially selected option. Max 40 chars. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `name`.

```
SELECT name=tier label="Service tier" options="basic, pro, rush"
```

### `CHECKBOX` — Checkbox

A yes/no checkbox in the app.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `name` | ident | yes | Variable that receives true or false. Max 32 chars. |
| `label` | text | yes | Checkbox label. Max 60 chars. |
| `default` | bool | no, default `false` | Initially checked. |

Top level only. Value is supplied before the run starts. Declares/updates the variable in `name`.

```
CHECKBOX name=rush label="Rush delivery"
```

### `BUTTON` — Run button

The button that runs the app. Its label is shown in the app.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `label` | text | yes | Button text. Max 40 chars. |

Top level only. At most one per program.

```
BUTTON label="Calculate quote"
```

### `DOWNLOAD` — Download

Offers a file download in the app results.

| Setting | Kind | Required | Description |
|---|---|---|---|
| `from` | var | yes | Value or table to download. Max 32 chars. |
| `format` | enum (csv \| json \| txt) | yes | File format. |
| `filename` | text | yes | Name of the file. Max 60 chars. |
| `label` | text | no | Download button label. Max 40 chars. |

Side effect: export.

```
DOWNLOAD from=quoteText format=txt filename="quote.txt" label="Download quote"
```

## Expression functions

- `round(x, digits?)` — rounds to a number of decimal places.
- `floor(x)` — rounds down.
- `ceil(x)` — rounds up.
- `abs(x)` — absolute value.
- `sqrt(x)` — square root.
- `pow(x, y)` — x to the power y.
- `min(a, b, …) or min(list)` — smallest number.
- `max(a, b, …) or max(list)` — largest number.
- `sum(list)` — total of a list of numbers.
- `len(x)` — length of a text, list or record.
- `upper(t)` — uppercase text.
- `lower(t)` — lowercase text.
- `trim(t)` — removes surrounding spaces.
- `concat(a, b, …)` — joins values as text.
- `contains(textOrList, x)` — true when x occurs in it.
- `startsWith(t, prefix).` — 
- `replace(t, find, with)` — replaces every occurrence.
- `split(t, separator)` — list of parts.
- `join(list, separator).` — 
- `number(x)` — converts text to a number.
- `text(x)` — converts a value to text.
- `fixed(x, digits)` — number as text with fixed decimals.
- `if(condition, a, b)` — a when true, otherwise b.
- `coalesce(a, b, …)` — first value that is not empty.
- `isEmpty(x)` — true for empty value, "" or empty list.
- `keys(record)` — field names.
- `today()` — run date as YYYY-MM-DD (fixed for the whole run).
- `year(date)` — year of a YYYY-MM-DD date.
- `month(date)` — month 1–12.
- `daysBetween(a, b)` — whole days from date a to date b.
