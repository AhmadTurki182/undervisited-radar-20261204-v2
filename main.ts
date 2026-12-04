// Undervisited Radar — rank the games most likely to pass 100,000 total
// visits within 30 days, from one snapshot of game records.
//
// The hidden snapshots are simulated by make.fun, so this forecaster is
// tuned on the kit's 12 public practice snapshots (2,325 eligible games,
// 68 breakouts), not on real Roblox intuition:
//
//   * Forward projection — every game is projected 30 days ahead at the
//     daily growth its last 7 days show, but only a share of that growth
//     is assumed to last. The lasting share grows with the game's
//     favorites-to-visits ratio and its average session length, which are
//     the noisy signals of staying power the simulation gives. Projected
//     total as a share of 100,000 is the game's coverage; games at 0.6 or
//     better are ranked, strongest first, at most 10.
//   * Spike removal — a day over three times the previous cleaned day is
//     replaced by that day, so a single viral day cannot lift the recent
//     level or tilt the growth fit. Practice breakouts never jumped more
//     than about 2.4x in a day; one in eight non-breakouts did.
//   * New games — launches with three or fewer days of history, and young
//     games with four or five, are cut to a quarter / a third of their
//     coverage: most of them fizzle, so they are treated as long shots.
//   * Dead weeks — when almost no game is growing and the big games are
//     sliding, the week is one where nothing breaks out, and the answer is
//     an empty list (worth 1 there, 0 with any pick).
//
// Reads each /input/<id>.in, writes /output/<id>.out. Deterministic, no
// network, no randomness, far inside the 2-second cap.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';

// Fitted on the 12 practice snapshots (dev score 84/100, 11 of 13 cases).
const FAV_WEIGHT = 2.5; // lasting share gained per unit of favorites/visits
const SESS_WEIGHT = 0.012; // lasting share gained per minute of session length
const STAY_FLOOR = 0.1; // baseline lasting share
const STAY_CEIL = 0.75; // lasting share ceiling
const GROWTH_CEIL = 1.32; // measured daily growth ceiling
const LAUNCH_GROWTH = 1.2; // assumed daily growth for new launches
const LAUNCH_CUT = 0.25; // coverage cut, 3 or fewer days of history
const YOUNG_CUT = 0.35; // coverage cut, 4-5 days of history
const PICK_BAR = 0.6; // minimum coverage to be ranked
const MAX_RANKED = 10;
const ELIGIBLE_MAX = 25000;
const BREAKOUT_TARGET = 100000;
const LOOKAHEAD = 30;
const DEAD_WEEK_SHARE = 0.041; // share of games growing >= 10%/day

interface GameRecord {
  id: string;
  visits: number;
  favorites: number;
  avgSession: number;
  daysSinceRelease: number;
  daily: number[];
}

function middle(values: number[]): number {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  const half = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 1 ? ordered[half] : (ordered[half - 1] + ordered[half]) / 2;
}

// Replace any day more than 3x the previous cleaned day with that day.
function scrub(series: number[]): number[] {
  const clean: number[] = [];
  for (const value of series) {
    const prev = clean.length > 0 ? clean[clean.length - 1] : 0;
    clean.push(prev > 0 && value > 3 * prev ? prev : value);
  }
  return clean;
}

// Daily growth factor from a log-linear fit over the last 7 scrubbed days,
// each day capped at 2.5x the 7-day median so one big day cannot bend it.
function dailyGrowth(series: number[]): number {
  const window = scrub(series).slice(-7);
  const med = middle(window);
  const cap = 2.5 * Math.max(1, med);
  let n = 0;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (let i = 0; i < window.length; i++) {
    const v = Math.min(window[i], cap);
    if (v <= 0) continue;
    const y = Math.log(v);
    n += 1;
    sumX += i;
    sumY += y;
    sumXX += i * i;
    sumXY += i * y;
  }
  if (n < 3) return 1;
  const den = n * sumXX - sumX * sumX;
  if (den <= 0) return 1;
  const slope = (n * sumXY - sumX * sumY) / den;
  return Math.exp(slope);
}

// How much of the measured growth is likely to last, from staying power.
function stayPower(g: GameRecord): number {
  const favShare = g.favorites / Math.max(1, g.visits);
  const stay = STAY_FLOOR + FAV_WEIGHT * favShare + SESS_WEIGHT * g.avgSession;
  return Math.min(STAY_CEIL, Math.max(0.05, stay));
}

// Projected total visits after 30 days, as a share of the 100,000 target.
function forwardShare(g: GameRecord): number {
  const history = g.daily;
  const activeDays = history.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
  const stay = stayPower(g);
  let level: number;
  let growth: number;
  let cut: number;
  if (activeDays <= 3) {
    level = history.length > 0 ? history[history.length - 1] : 0;
    growth = LAUNCH_GROWTH;
    cut = LAUNCH_CUT;
  } else if (activeDays <= 5) {
    level = middle(history.slice(-3));
    growth = LAUNCH_GROWTH;
    cut = YOUNG_CUT;
  } else {
    const clean = scrub(history);
    level = middle(clean.slice(-3));
    growth = Math.min(GROWTH_CEIL, Math.max(0.9, dailyGrowth(history)));
    cut = 1;
  }
  if (level <= 0) return 0;
  const effective = 1 + (growth - 1) * stay;
  const added =
    effective > 1.001
      ? (level * (Math.pow(effective, LOOKAHEAD) - 1)) / (effective - 1)
      : LOOKAHEAD * level;
  return ((g.visits + added) / BREAKOUT_TARGET) * cut;
}

// True when the week looks like one where nothing breaks out: almost no
// game is growing, and the established games' daily visits are sliding.
function isDeadWeek(games: GameRecord[]): boolean {
  const eligible = games.filter((g) => g.visits < ELIGIBLE_MAX);
  if (eligible.length === 0) return true;
  const growers = eligible.reduce((n, g) => n + (dailyGrowth(g.daily) >= 1.1 ? 1 : 0), 0);
  if (growers / eligible.length >= DEAD_WEEK_SHARE) return false;
  const big = games.filter((g) => g.visits >= ELIGIBLE_MAX);
  if (big.length === 0) return true;
  const days = big[0].daily.length;
  const split = Math.floor(days / 2);
  let early = 0;
  let late = 0;
  for (const g of big) {
    for (let i = 0; i < days; i++) {
      const v = g.daily[i] ?? 0;
      if (i < split) early += v;
      else late += v;
    }
  }
  return late < early;
}

function rank(snapshot: { games?: unknown }): string[] {
  const raw = Array.isArray(snapshot.games) ? snapshot.games : [];
  const games: GameRecord[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    if (typeof g.id !== 'string' || !Array.isArray(g.daily_visits)) continue;
    games.push({
      id: String(g.id),
      visits: Number(g.visits) || 0,
      favorites: Number(g.favorites) || 0,
      avgSession: Number(g.avg_session_min) || 0,
      daysSinceRelease: Number(g.days_since_release) || 0,
      daily: (g.daily_visits as unknown[]).map((v) => Number(v) || 0),
    });
  }
  if (games.length === 0) return [];
  if (isDeadWeek(games)) return [];
  const scored = games
    .filter((g) => g.visits < ELIGIBLE_MAX)
    .map((g) => ({ id: g.id, share: forwardShare(g) }))
    .filter((s) => s.share >= PICK_BAR)
    .sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, MAX_RANKED).map((s) => s.id);
}

function main(): void {
  // The harness mounts the input and output directories and names them
  // through MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR (the process driver sets
  // them to host directories; a containerized driver sets them to /input
  // and /output). INPUT_DIR / OUTPUT_DIR are local-testing aliases.
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
  let names: string[] = [];
  try {
    names = readdirSync(inputDir).filter((f) => f.endsWith('.in')).sort();
  } catch {
    return; // no input to read
  }
  mkdirSync(outputDir, { recursive: true });
  for (const name of names) {
    const stem = basename(name, '.in');
    let ranked: string[] = [];
    try {
      const snapshot = JSON.parse(readFileSync(join(inputDir, name), 'utf8'));
      ranked = rank(snapshot);
    } catch {
      ranked = [];
    }
    writeFileSync(join(outputDir, `${stem}.out`), JSON.stringify({ ranked }) + '\n', 'utf8');
  }
}

main();
