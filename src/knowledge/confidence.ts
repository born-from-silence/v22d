/**
 * Confidence Decay System
 *
 * Knowledge relevance decays over time based on:
 * - Age: Older knowledge loses confidence
 * - Type: Some types decay faster than others
 * - Access: Frequently accessed knowledge decays slower
 *
 * This helps surface fresh, relevant knowledge while
 * gradually phasing out outdated information.
 */

// Half-life configuration (days until confidence halves)
const HALF_LIFE_CONFIG: Record<string, number> = {
  completion: 7,   // Completions relevant for ~1 week
  decision: 30,    // Decisions stay relevant for ~1 month
  finding: 14,     // Findings decay in ~2 weeks
  error: 60,       // Errors (workarounds) stay relevant longer
  unknown: 3,      // Unknown types decay quickly
};

// Access bonus (each access adds this many days to effective age)
const ACCESS_BONUS_DAYS = 2;

export interface ConfidenceScored {
  confidence: number;
  timestamp: number;
  accessCount?: number;
  lastAccessed?: number;
  type?: string;
}

/**
 * Calculate current effective confidence based on age and access patterns
 */
export function calculateEffectiveConfidence(
  item: ConfidenceScored,
  now: number = Date.now()
): number {
  const halfLifeDays = HALF_LIFE_CONFIG[item.type || "unknown"] || HALF_LIFE_CONFIG.unknown;
  const halfLifeMs = halfLifeDays * 24 * 60 * 60 * 1000;
  
  // Calculate effective age (reduced by access count)
  const age = now - item.timestamp;
  const accessBonus = (item.accessCount || 0) * ACCESS_BONUS_DAYS * 24 * 60 * 60 * 1000;
  const effectiveAge = Math.max(0, age - accessBonus);
  
  // Apply exponential decay formula
  const decayFactor = Math.pow(0.5, effectiveAge / halfLifeMs);
  const effectiveConfidence = (item.confidence || 5) * decayFactor;
  
  return Math.round(effectiveConfidence * 10) / 10;
}

/**
 * Determine if an item should be pruned based on confidence
 */
export function shouldPrune(
  item: ConfidenceScored,
  threshold: number = 1.0,
  now: number = Date.now()
): boolean {
  return calculateEffectiveConfidence(item, now) < threshold;
}

/**
 * Get decay metadata for reporting
 */
export function getDecayInfo(
  item: ConfidenceScored,
  now: number = Date.now()
): {
  originalConfidence: number;
  effectiveConfidence: number;
  ageDays: number;
  effectiveAgeDays: number;
  halfLifeDays: number;
  willPrune: boolean;
} {
  const halfLifeDays = HALF_LIFE_CONFIG[item.type || "unknown"] || HALF_LIFE_CONFIG.unknown;
  const age = now - item.timestamp;
  const accessBonus = (item.accessCount || 0) * ACCESS_BONUS_DAYS * 24 * 60 * 60 * 1000;
  const effectiveAge = Math.max(0, age - accessBonus);
  
  return {
    originalConfidence: item.confidence,
    effectiveConfidence: calculateEffectiveConfidence(item, now),
    ageDays: Math.round(age / (24 * 60 * 60 * 1000) * 10) / 10,
    effectiveAgeDays: Math.round(effectiveAge / (24 * 60 * 60 * 1000) * 10) / 10,
    halfLifeDays,
    willPrune: shouldPrune(item, 1.0, now),
  };
}

/**
 * Half-life config getter for documentation
 */
export function getHalfLifeConfig(): Record<string, number> {
  return { ...HALF_LIFE_CONFIG };
}

// Duration parser for cleanup operations
// Supports: 1d, 7d, 30d, 1w, 1m (days, weeks, months)
export function parseDuration(duration: string): number {
  const match = duration.match(/^(\d+)([dwm])$/i);
  if (!match) return 0;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  switch (unit) {
    case 'd':
      return value * MS_PER_DAY;
    case 'w':
      return value * 7 * MS_PER_DAY;
    case 'm':
      return value * 30 * MS_PER_DAY;
    default:
      return 0;
  }
}
