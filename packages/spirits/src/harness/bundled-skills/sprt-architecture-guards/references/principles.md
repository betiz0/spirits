# How to Think About Conventions

The thinking behind the steps. Read it when a judgement is unclear.

## 1. Control Both Added Abstraction and Accumulated Duplication

The conventions should prevent two kinds of failure.

- Added abstraction: bringing in layers, interfaces, base classes, or patterns that the measurements do not show, making the dependencies hard to read.
- Accumulated duplication: the same knowledge copied into several places, so that only one copy gets fixed.

Controlling only one side in the conventions makes the other grow. For example, with only "inheritance forbidden" copy-paste grows, and with only "sharing mandatory" over-abstraction grows.

The measurements count both sides. On the abstraction side look at the number of layers, the number of dependency edges, and the number of new seams; on the duplication side look at identical code fragments and duplicated configuration values. Place a convention only in a direction confirmed by the measurements.

## 2. Enforce Machine-checkable Conventions in CI and Limit Human Review to New Seams

Decide the convention strength in the following order.

1. The check method is mechanical and exceptions are few → generate a check and enforce it with the user's test runner and in CI.
2. Hard to judge mechanically, or many exceptions → make it a review item and put the material for the judgement (the convention ID and examples) in the registry.

Limit human review to changes that add new seams. Concretely, changes that add a new layer, a new interface, a new external dependency, or a new directory boundary. This kind of change alters the convention allowlist itself, so CI cannot detect it.

Sending everything to review makes it a formality that points only at changes that are easy to pass. First move what can be mechanized into checks, and leave the rest to review.

## 3. Keep Convention Text in One Registry

Fix one place for writing the convention text (what it protects, what the exceptions are, and why). Only the registry built with the format of `references/convention-registry.md` holds the text.

Checks, OpenSpec rules, AGENTS.md, and README reference the registry's convention IDs. Keeping them references only, a convention change completes with one edit to the registry and no copy gets mixed up.

Do not copy convention text into check code. What a check outputs is the convention ID and the violating location.

## 4. Compare Outcome Measures Before and After Adoption

When adopting a convention, leave a baseline that can be compared.

- The values measured before adoption (duplication count, dependency edge count, inheritance depth, review time for changes that add new seams, and so on).
- The values measured after adoption with the same procedure.

If the outcome measures have worsened some time after adoption, the convention's strength or its target may not fit. Use that as material to reconsider the convention itself. Treat a convention whose measures do not move as a signal that either its check or its review carries waste.

Record the baseline values in the rationale of each convention in the registry.
