// Rating bands: score = Impact × Likelihood. Every badge, chip and legend reads from here.
export type Rating = 'Low' | 'Low-Medium' | 'Medium' | 'High' | 'Very High'

export interface Band {
  rating: Rating
  min: number
  max: number
  color: string
  textColor: string
}

const LIGHT = '#ffffff'
const DARK = '#1f2a3d'

export const BANDS: Band[] = [
  { rating: 'Low', min: 1, max: 4, color: '#2E9E4F', textColor: LIGHT },
  { rating: 'Low-Medium', min: 5, max: 7, color: '#8BC34A', textColor: DARK },
  { rating: 'Medium', min: 8, max: 14, color: '#F4C430', textColor: DARK },
  { rating: 'High', min: 15, max: 19, color: '#F57C1F', textColor: LIGHT },
  { rating: 'Very High', min: 20, max: 25, color: '#E53935', textColor: LIGHT },
]

export const RATING_ORDER: Rating[] = BANDS.map((b) => b.rating)

export const scale = { min: 1, max: 5 }
export const scaleLabels = ['Very Low', 'Low', 'Medium', 'High', 'Very High'] as const

export function bandOf(rating: Rating): Band {
  return BANDS.find((b) => b.rating === rating)!
}

export function ratingFromScore(score: number): Rating {
  return (BANDS.find((b) => score >= b.min && score <= b.max) ?? BANDS[BANDS.length - 1]).rating
}

export function ratingIndex(rating: Rating): number {
  return RATING_ORDER.indexOf(rating)
}

/**
 * The Impact/Likelihood pair (each 1-5) whose product is closest to `score`, preferring the same band.
 * Some category scores in the brief (7, 11, 13, 14, 18) are not a product of two 1-5 numbers,
 * so for those the pair is the nearest in-band approximation and the score stays authoritative.
 */
export function bestPair(score: number): { impact: number; likelihood: number } {
  const target = ratingFromScore(score)
  let best = { impact: 1, likelihood: 1, d: Infinity }
  for (let i = scale.max; i >= scale.min; i--) {
    for (let l = scale.max; l >= scale.min; l--) {
      const p = i * l
      const d = Math.abs(p - score) + (ratingFromScore(p) === target ? 0 : 100)
      if (d < best.d) best = { impact: i, likelihood: l, d }
    }
  }
  return { impact: best.impact, likelihood: best.likelihood }
}
