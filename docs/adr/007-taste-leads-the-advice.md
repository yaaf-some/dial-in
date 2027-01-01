# 007. Taste leads the advice

Status: accepted

## Context

The advice picked the number furthest outside its window and ignored the taste. Over 2,944 espresso brews, "sour" and "bitter" got the same words in about 96 % of cases, and some sour shots were told to stop sooner, which extracts less.

## Decision

A complaint about the taste sets the direction of the next change and the numbers set its size:

- Sour asks for more extraction, bitter and astringent for less, hollow for a stronger cup.
- Only a wrong number whose correction moves that way is offered. Dose is the exception: the basket or the recipe sets it.
- When no number explains the taste, the advice says so. For a shot that ran long and sour, or short and bitter, it keeps the grind and works on the puck.
- A balanced cup is left alone, even outside the usual numbers.
- Without a taste the numbers decide, as before.

## Consequences

The score and the compass still come from the numbers alone. The direction rules are common dialling-in practice, not a measurement of flavour: Dial-In cannot taste the cup. [brew-engine.test.ts](../../packages/shared/src/brew-engine.test.ts) checks over a grid of brews that sour is never told to extract less, and bitter never to extract more.
