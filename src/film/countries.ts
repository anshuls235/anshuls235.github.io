// Where Anshul has lived (home) and been. The shapes on the globe come from
// public/assets/earth/visited-4k.webp (scripts/build-visited-mask.py); these
// points are where each name and flight line meet the country.
export interface Place { name: string; label: string; lon: number; lat: number; home?: boolean }

export const PLACES: Place[] = [
  { name: "India", label: "India", lon: 78.9, lat: 22.5, home: true },
  { name: "the UAE", label: "UAE", lon: 54.4, lat: 24.0, home: true },
  { name: "Sri Lanka", label: "Sri Lanka", lon: 80.7, lat: 7.8 },
  { name: "Singapore", label: "Singapore", lon: 103.8, lat: 1.35 },
  { name: "Malaysia", label: "Malaysia", lon: 102.0, lat: 4.2 },
  { name: "Thailand", label: "Thailand", lon: 100.9, lat: 15.5 },
  { name: "Australia", label: "Australia", lon: 134.0, lat: -25.0 },
  { name: "the USA", label: "USA", lon: -98.5, lat: 39.5 },
  { name: "France", label: "France", lon: 2.4, lat: 46.6 },
  { name: "Switzerland", label: "Switzerland", lon: 8.2, lat: 46.8 },
  { name: "Germany", label: "Germany", lon: 10.4, lat: 51.1 },
  { name: "Austria", label: "Austria", lon: 14.5, lat: 47.5 },
  { name: "the Netherlands", label: "Netherlands", lon: 5.3, lat: 52.2 },
  { name: "the Czech Republic", label: "Czech Republic", lon: 15.4, lat: 49.8 },
  { name: "Hungary", label: "Hungary", lon: 19.4, lat: 47.1 },
  { name: "England", label: "England", lon: -1.6, lat: 52.6 },
  { name: "Scotland", label: "Scotland", lon: -4.2, lat: 56.9 },
  { name: "Turkey", label: "Turkey", lon: 35.0, lat: 39.0 },
];

/** Every flight line on the opening globe starts from Dubai. */
export const HUB = { lon: 55.3, lat: 25.2 };
