# 008. A flow model from published measurements

Status: accepted

## Context

Dial-In's numbers came from hand-picked windows and invented sample shots. Nothing could be checked against coffee that someone had measured.

## Decision

`packages/model` is a small TypeScript model of water through an espresso puck, written from [Waszkiewicz et al., 2025](https://arxiv.org/abs/2512.21528) (CC BY 4.0), with the authors' fitted numbers and their source beside each one. Their measured shots are in [packages/model/measured](../../packages/model/measured/README.md) under GPL-3.0, in their own folder. Tests read them, and the page fetches `brews.csv` as a file of its own, with the licence beside it, to draw each shot next to the model. The measurements are not compiled into the code.

## What it scores

Predicting the flow at a pressure it was not fitted to, the model misses by 0.30 g/s (root mean square over 11 pressures). A straight line through the other ten misses by 0.73, and their average by 0.72.

## Limits

One grind, one dose, one coffee and one basket. The paper's puck passes far less water than a typical home shot, so nothing here predicts a visitor's machine until it is fitted to that machine. The paper is a preprint.
