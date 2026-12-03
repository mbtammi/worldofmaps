---
title: "What the Human Development Index Actually Measures (and Where It Misleads)"
description: "How UNDP builds the HDI from health, schooling and income, who leads the 2026 ranking, and why Guyana, Tonga and Cuba sit far from where their income says they should."
slug: "human-development-index-explained"
date: "2026-12-03"
tags: [economy, health, analysis]
datasets: [life-expectancy, gni-per-capita]
---

On 1 December 2026 the UN Development Programme published its latest Human Development Report, and with it a fresh ranking of 193 countries. Iceland is first at **0.975**. South Sudan is last at **0.410**. In between, China and Mexico have both crossed 0.800 into the "very high" group, and India has reached 0.700, which puts it in the "high" group for the first time.

Those numbers get quoted constantly and explained rarely. The Human Development Index is one figure per country, built from three ingredients, and the way they are combined decides who looks good.

## The three ingredients

The HDI was designed in 1990 as an answer to ranking countries by income alone. It asks three questions:

- **A long and healthy life.** Measured by life expectancy at birth.
- **Knowledge.** Measured by two numbers: the years of schooling a child starting school today can expect to receive, and the average years of schooling adults aged 25 and over have actually completed.
- **A decent standard of living.** Measured by gross national income (GNI) per person, adjusted for purchasing power and expressed in 2021 international dollars.

Each one is rescaled to a number between 0 and 1 using fixed minimums and maximums. Life expectancy runs from 20 to 85 years, expected schooling from 0 to 18, adult schooling from 0 to 15, and income from $100 to $75,000. The two schooling numbers are averaged into one education score.

## How the number is calculated

Two choices in the recipe matter more than the rest.

**Income is logged.** The income score uses the logarithm of GNI, so every doubling of income adds the same amount, about 0.105 on the income scale. Going from $2,000 to $4,000 a year moves the score as much as going from $37,500 to $75,000. The idea is that the first extra dollars change a life far more than the last ones. Anything above $75,000 is ignored: Norway's $111,360 and Singapore's $115,117 both count as $75,000.

**The three scores are combined with a geometric mean.** That means multiplying them and taking the cube root, rather than averaging. A weak score in one dimension drags the total down, and a strong score elsewhere cannot fully cover for it.

You can check this against the published tables. India's 2025 figures are life expectancy 72.5, expected schooling 13.0 years, adult schooling 7.3 years and income $10,332. That gives a health score of 0.808, an education score of 0.604 and an income score of 0.701. The cube root of their product is 0.699. UNDP, working from unrounded data, publishes 0.700. Iceland and Niger come out the same way to within a thousandth.

The labels are a convention. UNDP calls 0.800 and above "very high", 0.700 to 0.799 "high", 0.550 to 0.699 "medium" and anything lower "low". This year's table also marks off the top 37 countries, those at 0.900 or above, as "ultra high". Estonia is the last one in at 0.904. Qatar misses it at 0.898.

## The top, the bottom, and the middle

The top five are Iceland (0.975), Norway (0.973), Switzerland (0.971), Hong Kong (0.970) and Denmark (0.964). The United States is 18th at 0.940. The gap between fourth and ninth place is 0.010, which is small enough that a revision to one country's schooling estimate could reshuffle the order. Belgium and Ireland tie for tenth at 0.956.

At the bottom: South Sudan (0.410), Somalia (0.416), Mali (0.427), the Central African Republic (0.432) and Chad (0.435). Monaco and North Korea are not ranked at all because UNDP does not have enough data to calculate a score.

The world as a whole sits at 0.764. UNDP's headline finding this year is that progress has nearly stalled: the global figure rose by only 0.001 in 2025, against roughly 0.005 a year before 2020.

## Where income and development disagree

UNDP's table includes a column that subtracts each country's HDI rank from its income rank. Large gaps show where money and human development have come apart.

- **Guyana** has income of $64,060 per person, higher than Austria or Japan, yet ranks 92nd at 0.778. Life expectancy is 70.4 years and adults average 8.9 years of schooling. Income jumped after offshore oil production began in 2019, and health and schooling have not caught up with it. It is the largest negative gap in the table, 72 places.
- **Qatar** has $114,816 of income per person but ranks 38th, because adults average 11.5 years of schooling and children can expect 13.3.
- **Tonga** has income of just $7,597 and still ranks 93rd, 45 places above where income alone would put it. Children there can expect 18.2 years of schooling, above the 18-year cap.
- **Cuba** ranks 101st with income of $8,264, 31 places higher than its income rank, on life expectancy of 78.4 years. Its HDI has slipped from 0.783 in 2010 to 0.761 now.

## Climbing, and falling

UNDP's trend table shows that this is an index that can fall as well as rise. China's HDI went from 0.492 in 1990 to 0.813. India's went from 0.436 to 0.700. Niger, still near the bottom at 0.466, has more than doubled from 0.221 in 1990.

Going the other way, Ukraine slid from 0.732 in 1990 to 0.675 in 2000 before recovering to 0.807, and Syria dropped from 0.665 in 2010 to 0.563.

## What it leaves out

UNDP is open about the limits. Its own description says the HDI "does not reflect on inequalities, poverty, human security, empowerment, etc." A few things follow from that.

**It is an average.** A country with a large gap between its richest and poorest residents can score the same as one with a narrow gap. UNDP publishes a separate inequality-adjusted version, along with gender and poverty indices, but the headline ranking is the unadjusted one.

**It ignores the environment.** UNDP publishes a planetary-pressures-adjusted version that counts carbon emissions and material use, and countries can move a long way up or down the table once those are included. The standard HDI treats a country that burns through resources the same as one that doesn't.

**The inputs are uneven.** Several schooling figures in the table are estimates from regression models rather than surveys, and a few countries are carried forward from older data.

**Values from different reports do not mix.** Each edition revises the whole historical series. Compare a country's 2025 number against other 2025 numbers, or use UNDP's consistent trend table, but not against what an older report said.

Used for what it is, the HDI is a quick way to spot the Guyanas and the Tongas. It is not a substitute for the numbers underneath it.

Two of the three ingredients are maps you can explore yourself: [life expectancy by country](/atlas/life-expectancy) and [GNI per capita](/atlas/gni-per-capita). If you play the [daily game](/), you will already have a feel for how closely they track each other, and how often they don't. For more on reading composite numbers carefully, see [how to read country statistics without being fooled](/blog/how-to-read-country-statistics), and for how health and income pull apart, [healthcare spending vs life expectancy](/blog/healthcare-spending-vs-life-expectancy).

Source: UNDP, Human Development Report 2026, Statistical Annex Tables 1 and 2 (data for 2025, published 1 December 2026), and the UNDP Human Development Index methodology page. Calculations are ours.
