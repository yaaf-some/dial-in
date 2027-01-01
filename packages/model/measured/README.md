# Measured brews

`brews.csv` holds espresso shots measured in a laboratory at 11 pump pressures.

- **Source:** [RadostW/espresso](https://github.com/RadostW/espresso) at commit `b71ac9a`, file `formatted_measurements/time_dependent.csv`.
- **Authors:** Radost Waszkiewicz, Franciszek Myck, Łukasz Białas, Maria Puciata-Mroczynska, Michał Dzikowski, Piotr Szymczak and Maciej Lisicki. Copyright (C) 2025.
- **Paper:** *Under pressure: poroelastic regulation of flow in espresso brewing*, [arXiv 2512.21528](https://arxiv.org/abs/2512.21528).
- **Licence:** GPL-3.0, the licence of the source repository. Its text is in [LICENSE](LICENSE). It covers this folder.
- **What changed:** on 2027-01-01 every tenth row was kept (about one sample a second), four of the columns and the pressure label were kept, and the numbers were rounded.

The columns are the reference pressure of the run (bar), time (s), pressure in the basket (bar), flow out of the basket (g/s) and coffee in the cup (g).

The shots were pulled with 18.5 g in a 56 mm basket at one grind setting. They say nothing about other grinds, doses or coffees.
