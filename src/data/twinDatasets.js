// Datasets that paint the same map, and so must never be offered as each other's wrong answer.
// With both on screen the question has two defensible answers and the globe stops deciding it.
//
// Derived from the atlas snapshots in public/data/atlas: Spearman rank correlation over the
// countries both datasets cover, keeping pairs at or above 0.9. Rank, not value, because the
// globe colours by rank. Only positive pairs are listed. A strongly negative pair, such as
// life expectancy against infant mortality, paints the inverse map and stays a fair question.
//
// Pairs are also kept at or above 0.7 when the two titles share two or more meaningful
// words. Those names leave the player little to choose on, so the map would have to decide
// it, and at that much agreement it cannot.
//
// Regenerate when VALID_DATASET_IDS changes or the snapshots are rebuilt. Nothing enforces
// that, so a dataset added without rerunning the calculation keeps its twins on the table.
//
// 29 pairs across 31 datasets, from 125 in rotation.

export const TWIN_DATASETS = {
  'birth-rate': ['fertility-rate', 'population-ages-0-14'],
  'crop-production-index': ['food-production-index'],
  'electricity-consumption': ['gdp-per-capita', 'gni-per-capita'],
  'exports-goods-services': ['gdp-total', 'high-technology-exports', 'imports-goods-services', 'scientific-technical-journal-articles', 'services-imports-percent-total'],
  'female-labor-force-participation': ['labor-force-participation-female', 'ratio-female-male-labor-participation'],
  'fertility-rate': ['birth-rate', 'population-ages-0-14'],
  'food-production-index': ['crop-production-index'],
  'gdp-per-capita': ['electricity-consumption', 'gni-per-capita'],
  'gdp-total': ['exports-goods-services', 'imports-goods-services', 'scientific-technical-journal-articles', 'services-imports-percent-total'],
  'gni-per-capita': ['electricity-consumption', 'gdp-per-capita'],
  'high-technology-exports': ['exports-goods-services', 'imports-goods-services'],
  'imports-goods-services': ['exports-goods-services', 'gdp-total', 'high-technology-exports', 'scientific-technical-journal-articles', 'services-imports-percent-total'],
  'imports-percent-gdp': ['trade-goods-services-percent-gdp'],
  'labor-force-participation-female': ['female-labor-force-participation'],
  'labor-force-participation-male': ['male-labor-force-participation'],
  'literacy-rate': ['literacy-rate-youth'],
  'literacy-rate-youth': ['literacy-rate'],
  'male-labor-force-participation': ['labor-force-participation-male'],
  'patent-applications-residents': ['scientific-technical-journal-articles'],
  'population-ages-0-14': ['birth-rate', 'fertility-rate'],
  'population-growth': ['rural-population-growth', 'urban-population-growth'],
  'population-total': ['urban-population'],
  'ratio-female-male-labor-participation': ['female-labor-force-participation'],
  'rural-population-growth': ['population-growth'],
  'scientific-technical-journal-articles': ['exports-goods-services', 'gdp-total', 'imports-goods-services', 'patent-applications-residents', 'services-imports-percent-total'],
  'services-imports-percent-total': ['exports-goods-services', 'gdp-total', 'imports-goods-services', 'scientific-technical-journal-articles'],
  'trade-goods-services-percent-gdp': ['imports-percent-gdp'],
  'unemployment-youth-female': ['unemployment-youth-male'],
  'unemployment-youth-male': ['unemployment-youth-female'],
  'urban-population': ['population-total'],
  'urban-population-growth': ['population-growth'],
}

/** The ids that must not appear opposite `id`, itself included. */
export const twinsOf = (id) => [id, ...(TWIN_DATASETS[id] ?? [])]

export default { TWIN_DATASETS, twinsOf }
