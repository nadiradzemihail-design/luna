function normalize(name) {
  return name.trim().toLowerCase().replaceAll("ё", "е")
    .normalize("NFD").replace(/\p{M}/gu, "");
}

let catalog;
const countryNames = new Intl.DisplayNames(["ru"], { type: "region" });

export async function findCities(input) {
  const query = normalize(input);
  if (query.length < 2) return [];
  if (!catalog) {
    catalog = fetch(new URL("./cities.json", import.meta.url)).then(response => {
      if (!response.ok) throw new Error("Справочник городов недоступен.");
      return response.json();
    }).then(data => ({
      regions: data.regions,
      cities: data.cities.map(record => ({
        record, names: record[0].map(normalize),
      })),
    })).catch(error => {
      catalog = undefined;
      throw error;
    });
  }
  const { cities, regions } = await catalog;
  const exact = [];
  const partial = [];
  for (const { record, names } of cities) {
    const index = names.indexOf(query);
    if (index >= 0) {
      exact.push([record, record[0][index]]);
    } else if (partial.length < 20) {
      const prefix = names.findIndex(name => name.startsWith(query));
      if (prefix >= 0) partial.push([record, record[0][prefix]]);
    }
    if (exact.length === 20) break;
  }
  return [...exact, ...partial].slice(0, 20).map(([[, lat, lon, zone, country, region], city]) => ({
    city, lat, lon, zone, label: [city, regions[region], countryNames.of(country)].filter(Boolean).join(" · "),
  }));
}
