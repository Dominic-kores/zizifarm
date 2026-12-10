// Fixed colours for the main feeds.
export const FEED_COLORS = {
  Hay: "#16a34a", // green
  Silage: "#8b5a2b", // brown
  "Dairy meal": "#2563eb", // blue
  "Not specified": "#94a3b8", // grey
};

// Other feeds take the next free colour from this list.
const OTHER_COLORS = [
  "#d97706", // amber
  "#9333ea", // purple
  "#0d9488", // teal
  "#db2777", // pink
  "#ca8a04", // mustard
  "#dc2626", // red
  "#4f46e5", // indigo
  "#65a30d", // lime
];

// Give every feed type on the page a stable colour.
export function feedColours(types) {
  const colours = {};
  let next = 0;

  for (const type of types) {
    colours[type] =
      FEED_COLORS[type] || OTHER_COLORS[next++ % OTHER_COLORS.length];
  }

  return colours;
}
