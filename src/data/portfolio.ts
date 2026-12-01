export const portfolioMeta = {
  title: 'Portfolio Risk Overview',
  scope: 'INTERNAL AUDIT | MAS REGULATED ENTITY',
  asAt: 'As at 31 Aug 2026',
}

/** Heatmap cell tints, from the reference screenshot. Rows run Likelihood 5 (top) to 1; columns Impact 1 to 5. */
const tint = {
  darkGreen: '#2E9E4F',
  green: '#55B560',
  lightGreen: '#8BC34A',
  yellow: '#F6D43B',
  orange: '#F68B24',
  orangeRed: '#EE5A2B',
  red: '#E53935',
}

export const heatmapCells: string[][] = [
  [tint.yellow, tint.orange, tint.orangeRed, tint.red, tint.red],
  [tint.lightGreen, tint.yellow, tint.orange, tint.orangeRed, tint.red],
  [tint.green, tint.lightGreen, tint.yellow, tint.orange, tint.orange],
  [tint.green, tint.green, tint.lightGreen, tint.yellow, tint.yellow],
  [tint.darkGreen, tint.green, tint.green, tint.lightGreen, tint.yellow],
]

export const heatmapNavy = '#0F2A4A'
