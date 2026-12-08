// One name and one sentence per dataset, used by every surface that shows a dataset to a
// person: the daily game's answer options and result panel, and the atlas pages that
// scripts/build-atlas-data.js writes.
//
// It lives here rather than in the build script because the game needs it at runtime and
// cannot import from scripts/. Before this file the game had its own six-entry table and
// fell back to the id with hyphens swapped for spaces, so the correct answer read
// "Trade Goods Services Percent Gdp" while all nine wrong answers read like English. The
// answer was the only option that looked machine-made, which gave the game away without
// looking at the map.
//
// A title is what the player has to recognise, so it names the concept and leaves units to
// the description. Two datasets must never share a title: the game would then offer the same
// answer twice. Spelling follows British usage, matching the entries written first.

export const DATASET_META = {
  'population-density': ['Population Density', 'People per square kilometer of land area, by country.'],
  'gdp-per-capita': ['GDP per Capita', 'Gross domestic product per person, in current US dollars.'],
  'life-expectancy': ['Life Expectancy', 'Average number of years a newborn is expected to live.'],
  'internet-users': ['Internet Users', 'Share of the population using the internet (%).'],
  'literacy-rate': ['Adult Literacy Rate', 'Share of adults aged 15+ who can read and write (%).'],
  'unemployment-rate': ['Unemployment Rate', 'Share of the labor force that is unemployed (%).'],
  'forest-coverage': ['Forest Coverage', 'Share of land area covered by forest (%).'],
  'renewable-energy': ['Renewable Energy Use', 'Renewable energy as a share of total final energy use (%).'],
  'co2-emissions-per-capita': ['CO₂ Emissions per Capita', 'Metric tons of CO₂ emitted per person per year.'],
  'healthcare-expenditure': ['Healthcare Expenditure', 'Current health expenditure as a share of GDP (%).'],
  'fertility-rate': ['Fertility Rate', 'Average number of births per woman.'],
  'gdp-per-capita-ppp': ['GDP per Capita (PPP)', 'GDP per person adjusted for purchasing power parity.'],
  'urban-population': ['Urban Population', 'Number of people living in urban areas.'],
  'exports-goods-services': ['Exports of Goods and Services', 'Total value of exported goods and services, in current US dollars.'],
  'imports-goods-services': ['Imports of Goods and Services', 'Total value of imported goods and services, in current US dollars.'],
  'access-clean-fuels-cooking': ['Access to Clean Cooking Fuels', 'Share of the population cooking with clean fuels and technologies (%).'],
  'adolescent-fertility-rate': ['Adolescent Fertility Rate', 'Births per 1,000 women aged 15 to 19.'],
  'agricultural-land-percent-land-area': ['Agricultural Land', 'Share of land area used for agriculture (%).'],
  'capital-formation-percent-gdp': ['Gross Capital Formation', 'Investment in fixed assets and inventories as a share of GDP (%).'],
  'cause-communicable-mortality-percent': ['Deaths from Communicable Disease', 'Share of deaths caused by communicable diseases and maternal, prenatal and nutrition conditions (%).'],
  'cause-injury-mortality-percent': ['Deaths from Injury', 'Share of deaths caused by injuries (%).'],
  'dependency-ratio': ['Age Dependency Ratio', 'Dependants under 15 and over 64 per 100 working-age people.'],
  'diabetes-prevalence-total': ['Diabetes Prevalence', 'Share of adults aged 20 to 79 living with diabetes (%).'],
  'education-completion-lower-secondary': ['Lower Secondary Completion Rate', 'Share of the relevant age group completing lower secondary school (%).'],
  'education-completion-primary': ['Primary Completion Rate', 'Share of the relevant age group completing primary school (%).'],
  'female-population-percent': ['Female Share of Population', 'Women as a share of the total population (%).'],
  'government-consumption-percent-gdp': ['Government Consumption', 'General government final consumption expenditure as a share of GDP (%).'],
  'high-technology-exports-percent-manufactured': ['High-Technology Exports', 'High-technology goods as a share of manufactured exports (%).'],
  'household-consumption-percent-gdp': ['Household Consumption', 'Household final consumption expenditure as a share of GDP (%).'],
  'industry-value-added-percent-gdp': ['Industry Value Added', 'Industry, including construction, as a share of GDP (%).'],
  'labor-force-participation-female': ['Working-Age Female Participation', 'Share of women aged 15 to 64 in the labour force (%).'],
  'labor-force-participation-male': ['Working-Age Male Participation', 'Share of men aged 15 to 64 in the labour force (%).'],
  'marine-protected-areas-percent': ['Marine Protected Areas', 'Share of territorial waters under protection (%).'],
  'mental-health-proxy-suicide-rate': ['Suicide Rate', 'Deaths by suicide per 100,000 people.'],
  'military-expenditure-percent-gdp': ['Military Expenditure', 'Military spending as a share of GDP (%).'],
  'obesity-prevalence-female': ['Female Obesity Rate', 'Share of women aged 18 and over classified as obese (%).'],
  'obesity-prevalence-male': ['Male Obesity Rate', 'Share of men aged 18 and over classified as obese (%).'],
  'population-exposed-air-pm25-above-who': ['Population Breathing Unsafe Air', 'Share of the population exposed to PM2.5 above WHO guideline levels (%).'],
  'prevalence-anemia-pregnant-women': ['Anaemia in Pregnant Women', 'Share of pregnant women with anaemia (%).'],
  'primary-enrollment-gross': ['Primary School Enrolment', 'Gross enrolment in primary education (%), which can exceed 100% where pupils repeat years.'],
  'remittance-inflows-percent-gdp': ['Remittance Inflows', 'Money sent home by workers abroad as a share of GDP (%).'],
  'renewable-electricity-percent-total': ['Renewable Electricity', 'Share of electricity generated from renewable sources (%).'],
  'secondary-enrollment-gross': ['Secondary School Enrolment', 'Gross enrolment in secondary education (%).'],
  'services-value-added-percent-gdp': ['Services Value Added', 'Services as a share of GDP (%).'],
  'terrestrial-protected-areas-percent-total': ['Protected Land Areas', 'Share of land area under protection (%).'],
  'threatened-fish-species': ['Threatened Fish Species', 'Number of fish species assessed as threatened.'],
  'threatened-mammal-species': ['Threatened Mammal Species', 'Number of mammal species assessed as threatened.'],
  'total-reserves-in-months-imports': ['Reserves in Months of Imports', 'How many months of imports a country could cover from its foreign reserves.'],
  'tuberculosis-detection-rate': ['Tuberculosis Detection Rate', 'Share of estimated tuberculosis cases that are detected and reported (%).'],
  'unemployment-youth-female': ['Female Youth Unemployment', 'Share of women aged 15 to 24 in the labour force who are unemployed (%).'],
  'unemployment-youth-male': ['Male Youth Unemployment', 'Share of men aged 15 to 24 in the labour force who are unemployed (%).'],

  // Trade and output. The dollar-value series and the share-of-GDP series sit next to each
  // other as answer options, so each name has to say which one it is.
  'exports-percent-gdp': ['Export Share of GDP', 'Exports of goods and services as a share of GDP (%).'],
  'imports-percent-gdp': ['Import Share of GDP', 'Imports of goods and services as a share of GDP (%).'],
  'trade-goods-services-percent-gdp': ['Trade Share of GDP', 'Exports plus imports of goods and services as a share of GDP (%).'],
  'merchandise-trade-percent-gdp': ['Merchandise Trade', 'Exports plus imports of goods, excluding services, as a share of GDP (%).'],
  // TM.VAL.SERV.CD.WT is a dollar value, so the id's "percent total" is simply wrong. The
  // data runs from 2.9e7 to 8.2e11, which is money. The title follows the data, not the id.
  'services-imports-percent-total': ['Services Imports', 'Value of imported commercial services, in current US dollars.'],
  'gdp-total': ['Total GDP', 'Gross domestic product, in current US dollars.'],
  'gdp-growth': ['GDP Growth', 'Annual growth in gross domestic product (%).'],
  'gni-per-capita': ['GNI per Capita', 'Gross national income per person, in current US dollars.'],
  'agriculture-value': ['Agriculture Value Added', 'Agriculture, forestry and fishing as a share of GDP (%).'],
  'manufacturing-value': ['Manufacturing Value Added', 'Manufacturing as a share of GDP (%).'],
  'foreign-investment': ['Foreign Direct Investment', 'Net inflows of foreign direct investment as a share of GDP (%).'],
  'high-technology-exports': ['High-Technology Export Value', 'Value of high-technology exports, in current US dollars.'],
  'tariff-rate-applied-weighted': ['Average Tariff Rate', 'Weighted mean applied tariff across all products (%).'],
  'energy-imports': ['Net Energy Imports', 'Net energy imports as a share of energy use (%). Negative values mark net exporters.'],

  // People.
  'population-total': ['Total Population', 'Number of people living in the country.'],
  'population-ages-0-14': ['Population Under 15', 'Children under 15 as a share of the population (%).'],
  'population-ages-65': ['Population Aged 65 and Over', 'People aged 65 and over as a share of the population (%).'],
  'population-largest-city': ['Population of the Largest City', 'Number of people living in the largest city.'],
  'rural-population-percent': ['Rural Population Share', 'People living in rural areas as a share of the population (%).'],
  'urban-population-percent': ['Urban Population Share', 'People living in urban areas as a share of the population (%).'],
  'urban-population-living-slums': ['Urban Population in Slums', 'Share of the urban population living in slums (%).'],
  'proportion-seats-held-women-parliament': ['Women in Parliament', 'Share of national parliament seats held by women (%).'],

  // Labour. The World Bank carries two series per sex: CACT covers everyone aged 15 and over,
  // ACTI only the 15 to 64 working-age band, which is why ACTI averages run about seven points
  // higher. Inferred from the indicator codes and those averages, not from a published note.
  'female-labor-force-participation': ['Female Labour Force Participation', 'Share of women aged 15 and over in the labour force (%).'],
  'male-labor-force-participation': ['Male Labour Force Participation', 'Share of men aged 15 and over in the labour force (%).'],
  'ratio-female-male-labor-participation': ['Female to Male Labour Ratio', 'Female labour force participation as a share of the male rate (%).'],
  'female-entrepreneurs-percent': ['Firms with Female Owners', 'Share of firms with women among their owners (%).'],

  // Health.
  'immunization-dpt': ['DPT Immunisation', 'Share of children aged 12 to 23 months immunised against diphtheria, pertussis and tetanus (%).'],
  'immunization-measles': ['Measles Immunisation', 'Share of children aged 12 to 23 months immunised against measles (%).'],
  'nurses-midwives': ['Nurses and Midwives', 'Nurses and midwives per 1,000 people.'],
  'physicians-density': ['Physicians', 'Physicians per 1,000 people.'],
  'hospital-beds': ['Hospital Beds', 'Hospital beds per 1,000 people.'],

  // Knowledge.
  'literacy-rate-youth': ['Youth Literacy Rate', 'Share of people aged 15 to 24 who can read and write (%).'],
  'gender-parity-index-education': ['Gender Parity in Primary School', 'Girls per boy enrolled in primary education, where 1.0 is parity.'],
  'tertiary-enrollment': ['Tertiary Enrolment', 'Gross enrolment in tertiary education (%), which can exceed 100% where students fall outside the standard age range.'],
  'research-development-expenditure': ['Research and Development Spending', 'Research and development expenditure as a share of GDP (%).'],
  'researchers-rd-per-million': ['Researchers per Million People', 'Researchers working in research and development, per million people.'],
  'scientific-technical-journal-articles': ['Scientific Publications', 'Number of scientific and technical journal articles published.'],
  'patent-applications-residents': ['Patent Applications by Residents', 'Patent applications filed by residents of the country.'],
  'patent-applications-nonresidents': ['Patent Applications by Non-Residents', 'Patent applications filed from outside the country.'],

  // Infrastructure.
  'fixed-broadband': ['Fixed Broadband Subscriptions', 'Fixed broadband subscriptions per 100 people.'],
  'mobile-subscriptions': ['Mobile Subscriptions', 'Mobile cellular subscriptions per 100 people, which passes 100 where people hold more than one.'],
  'telephone-lines': ['Fixed Telephone Lines', 'Fixed telephone lines per 100 people.'],
  'languages-count': ['Number of Languages', 'Count of officially recognised languages.'],
  'timezones-count': ['Number of Timezones', 'Count of time zones observed within the country.'],
}

/** The name a player sees. Falls back to the id, which is why every rotation dataset needs an entry. */
export const titleFor = (id) =>
  DATASET_META[id]?.[0] || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

/** The sentence under the answer, and the atlas page's summary. */
export const descFor = (id) =>
  DATASET_META[id]?.[1] ||
  `${titleFor(id)} by country, shown on a world map with full country rankings.`

export default { DATASET_META, titleFor, descFor }
