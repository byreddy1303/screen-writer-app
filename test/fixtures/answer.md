# How Many Functions Can Be Built

**Topic:** Boolean functions  
**Level:** Revision  
**Uses:** Truth tables, Powers of two, Counting by rows  
**Time:** About ten minutes

---

## The question

Let \(n\) be the number of inputs of a circuit, each of them 0 or 1, and let \(f\) be its one output. With \(n = 2\), how many different functions \(f\) are there, and how does that grow with \(n\)?

Two circuits count as the same function when they give the same output for every choice of inputs, however differently they are wired inside.

---

## Step 1 — Count the rows

A function of this kind is a rule that takes every row to a bit:

\[
f : \{0, 1\}^n \to \{0, 1\}
\]

So the first thing to know is how many rows there are, and then what may stand in each.

| Part | What it is | Free to choose |
|---|---|---|
| \(n\) | Number of inputs | Given |
| \(2^n\) | Rows of the table | Follows from \(n\) |
| \(f(0, 0)\) | Output of the first row | **Yes** |
| \(f(0, 1)\) | Output of the second row | **Yes** |
| \(f(1, 1)\) | Output of the last row | **Yes** |

No row says anything about another, so the choices for all of them are multiplied together.

\[
\#\text{functions} = \underbrace{2 \times 2 \times \dots \times 2}_{\text{once for every row}} = 2^{\#\text{rows}}
\]

## Step 2 — Put in the numbers

With inputs \(a\) and \(b\) the rows are for:

- both 0
- one of them 1
- both 1

Which makes four rows, so

\[
2^{2^2} = 2^4 = 16
\]

### Common mistake

> Taking \(2^n\) for the answer counts the rows of one table, and not the tables that can be written.

## Step 3 — Try it out

1. List every way of filling in the outputs.
2. Count them, and compare.

```python
from itertools import product
def tables(n):
    rows = 2 ** n
    return len(list(product((0, 1), repeat=rows)))
print(tables(2))   # 16
```

One more input squares the number, since \(2^{2^{n+1}} = \left(2^{2^n}\right)^2\).

## In the end

\[
\boxed{16}
\]
