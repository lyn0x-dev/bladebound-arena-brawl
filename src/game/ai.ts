/*
 * ذكاء القتال — combat AI rules for ساحة السيف.
 * Plain TypeScript: no three.js, no DOM (the scene in startGame.ts only executes what this decides).
 * Layers: behaviour tree (structure) → utility scores (which option) → GOAP plan (how to land a hit),
 * plus an influence map (where to stand) and an adaptive director (who to spawn).
 */

export type ActionId =
  | "approach"
  | "flank"
  | "feint"
  | "light"
  | "heavy"
  | "parry"
  | "dodge"
  | "taunt"
  | "hold";

export type PlayerAct = "idle" | "atk" | "block" | "roll" | "skill" | "hurt" | "dead";

/** نمط العدو: شخصية قتالية يختارها المخرج */
export interface Archetype {
  aggr: number; // eagerness to attack, 0..1
  guard: number; // tendency to parry, 0..1
  flank: number; // tendency to circle behind, 0..1
  heavy: number; // tendency to use guard breaks, 0..1
  feint: number; // tendency to bait a parry, 0..1
  speed: number; // move speed multiplier
}

export type Composition = "duelists" | "rushers" | "flankers" | "bruisers";
export const COMPOSITIONS: readonly Composition[] = ["duelists", "rushers", "flankers", "bruisers"];

export const ARCHETYPES: Record<Composition | "boss", Archetype> = {
  duelists: { aggr: 0.45, guard: 0.8, flank: 0.3, heavy: 0.3, feint: 0.6, speed: 1 },
  rushers: { aggr: 0.9, guard: 0.15, flank: 0.2, heavy: 0.25, feint: 0.2, speed: 1.25 },
  flankers: { aggr: 0.6, guard: 0.3, flank: 0.95, heavy: 0.2, feint: 0.4, speed: 1.15 },
  bruisers: { aggr: 0.55, guard: 0.35, flank: 0.25, heavy: 0.9, feint: 0.3, speed: 0.9 },
  boss: { aggr: 0.7, guard: 0.6, flank: 0.6, heavy: 0.6, feint: 0.7, speed: 1.1 },
};

export interface AiContext {
  dist: number; // distance to the player
  reach: number; // own weapon reach
  hpFrac: number; // own health, 0..1
  playerAct: PlayerAct;
  playerThreat: boolean; // the player's swing or skill is about to connect with me
  behindPlayer: boolean; // I am outside the player's guard arc
  playerBlockRate: number; // how often this player blocks, 0..1 (from the director)
  attackers: number; // allies currently attacking
  maxAttackers: number; // attack slots this wave
  cooldown: number; // seconds until I may attack again
  momentum: number; // global enemy momentum, 0..1
  crowd: number; // ally influence where I stand, 0..1
  boss: boolean;
  phase: 1 | 2 | 3;
  arch: Archetype;
  rand: () => number;
}

export interface AiMemory {
  plan: ActionId[];
  planAge: number;
  taunted: boolean;
}

export const newMemory = (): AiMemory => ({ plan: [], planAge: 0, taunted: false });

// ===== شجرة السلوك: Selector / Sequence / Parallel =====
export type Status = "success" | "failure" | "running";
export type BtNode<B> = (bb: B) => Status;

export const selector =
  <B>(...nodes: BtNode<B>[]): BtNode<B> =>
  (bb) => {
    for (const n of nodes) {
      const s = n(bb);
      if (s !== "failure") return s;
    }
    return "failure";
  };

export const sequence =
  <B>(...nodes: BtNode<B>[]): BtNode<B> =>
  (bb) => {
    for (const n of nodes) {
      const s = n(bb);
      if (s !== "success") return s;
    }
    return "success";
  };

/** Runs every child; succeeds when at least `need` succeed. */
export const parallel =
  <B>(need: number, ...nodes: BtNode<B>[]): BtNode<B> =>
  (bb) => {
    let ok = 0;
    let running = false;
    for (const n of nodes) {
      const s = n(bb);
      if (s === "success") ok++;
      else if (s === "running") running = true;
    }
    return ok >= need ? "success" : running ? "running" : "failure";
  };

// ===== GOAP: مخطِّط A* صغير فوق حالة عالم من 4 بتات =====
const IN_RANGE = 1;
const GUARD_OPEN = 2;
const THREAT = 4;
const BOLD = 8;
const DAMAGED = 16;

interface GoapAction {
  id: ActionId;
  pre: (s: number) => boolean;
  apply: (s: number) => number;
  cost: (s: number, c: AiContext) => number;
}

const GOAP: GoapAction[] = [
  { id: "approach", pre: (s) => !(s & IN_RANGE), apply: (s) => s | IN_RANGE, cost: () => 1 },
  {
    id: "flank",
    pre: (s) => !(s & GUARD_OPEN),
    apply: (s) => s | IN_RANGE | GUARD_OPEN,
    cost: (_s, c) => 3 - c.arch.flank * 2 + c.playerBlockRate * -1,
  },
  {
    id: "feint",
    pre: (s) => !!(s & IN_RANGE) && !(s & GUARD_OPEN),
    apply: (s) => s | GUARD_OPEN,
    cost: (_s, c) => 2.2 - c.arch.feint * 1.4 - c.playerBlockRate,
  },
  {
    id: "parry",
    pre: (s) => !!(s & IN_RANGE) && !!(s & THREAT),
    apply: (s) => (s | GUARD_OPEN) & ~THREAT,
    cost: (_s, c) => 1.6 - c.arch.guard,
  },
  {
    id: "dodge",
    pre: (s) => !!(s & THREAT),
    apply: (s) => s & ~THREAT & ~IN_RANGE,
    cost: (_s, c) => 1.2 + c.arch.guard * 0.6,
  },
  {
    id: "taunt",
    pre: (s) => !(s & IN_RANGE) && !(s & BOLD),
    apply: (s) => s | BOLD,
    cost: (_s, c) => 2.6 - c.momentum,
  },
  {
    id: "light",
    pre: (s) => !!(s & IN_RANGE) && !!(s & GUARD_OPEN) && !(s & THREAT),
    apply: (s) => s | DAMAGED,
    cost: () => 1,
  },
  {
    id: "heavy",
    pre: (s) => !!(s & IN_RANGE) && !(s & THREAT),
    apply: (s) => s | DAMAGED,
    cost: (s, c) => 3.4 - c.arch.heavy * 1.6 - (s & BOLD ? 1.2 : 0) - (s & GUARD_OPEN ? 0.4 : 0),
  },
];

export function worldState(c: AiContext, m: AiMemory): number {
  let s = 0;
  if (c.dist <= c.reach) s |= IN_RANGE;
  const open =
    c.behindPlayer || c.playerAct === "hurt" || (c.playerAct !== "block" && c.playerBlockRate < 0.3);
  if (open) s |= GUARD_OPEN;
  if (c.playerThreat) s |= THREAT;
  if (m.taunted) s |= BOLD;
  return s;
}

/** Cheapest action sequence that ends with the player damaged. */
export function planAttack(c: AiContext, m: AiMemory): ActionId[] {
  const start = worldState(c, m);
  const best = new Map<number, number>([[start, 0]]);
  const from = new Map<number, { prev: number; id: ActionId }>();
  const open: number[] = [start];
  let goal = -1;
  while (open.length) {
    open.sort((a, b) => (best.get(a) ?? 0) - (best.get(b) ?? 0));
    const s = open.shift();
    if (s === undefined) break;
    if (s & DAMAGED) {
      goal = s;
      break;
    }
    const g = best.get(s) ?? 0;
    for (const a of GOAP) {
      if (!a.pre(s)) continue;
      const n = a.apply(s);
      const cost = g + Math.max(0.2, a.cost(s, c));
      if (cost < (best.get(n) ?? Infinity)) {
        best.set(n, cost);
        from.set(n, { prev: s, id: a.id });
        if (!open.includes(n)) open.push(n);
      }
    }
  }
  const plan: ActionId[] = [];
  for (let s = goal; s !== start && s >= 0; ) {
    const step = from.get(s);
    if (!step) break;
    plan.unshift(step.id);
    s = step.prev;
  }
  return plan;
}

// ===== Utility AI: درجات رغبة لكل خيار =====
export function scoreActions(c: AiContext): Record<ActionId, number> {
  const a = c.arch;
  const near = c.dist <= c.reach;
  const slot = c.attackers < c.maxAttackers && c.cooldown <= 0;
  const fury = a.aggr * (0.7 + c.momentum * 0.6) * (c.phase === 3 ? 1.3 : 1);
  const hurt = 1 - c.hpFrac;
  const guardUp = c.playerAct === "block" && !c.behindPlayer;
  const noise = () => (c.rand() - 0.5) * 0.16;
  return {
    approach: (near ? 0 : 0.5 + fury * 0.3) + noise(),
    flank: (guardUp ? 0.35 : 0.1) + a.flank * 0.45 + c.crowd * 0.4 + (slot ? 0 : 0.25) + noise(),
    feint: slot && near ? a.feint * (0.3 + c.playerBlockRate * 0.9) + noise() : 0,
    light: slot && near ? fury * (guardUp ? 0.25 : 0.85) + noise() : 0,
    heavy: slot && near ? a.heavy * (guardUp ? 1 : 0.45) + fury * 0.2 + noise() : 0,
    parry: c.playerThreat ? a.guard * (0.75 + hurt * 0.3) + (c.boss ? 0.15 : 0) + noise() : 0,
    dodge: c.playerThreat ? (1 - a.guard) * 0.45 + hurt * 0.35 + (c.phase > 1 ? 0.2 : 0) + noise() : 0,
    taunt: !near && !slot && c.dist > c.reach + 2 ? 0.12 + c.momentum * 0.25 + noise() : 0,
    hold: 0.15,
  };
}

const bestOf = (scores: Record<ActionId, number>, ids: ActionId[]): ActionId => {
  let top: ActionId = "hold";
  let v = -Infinity;
  for (const id of ids) {
    if (scores[id] > v) {
      v = scores[id];
      top = id;
    }
  }
  return top;
};

interface Board {
  c: AiContext;
  m: AiMemory;
  scores: Record<ActionId, number>;
  out: ActionId;
}

const stepValid = (id: ActionId, c: AiContext): boolean => {
  const near = c.dist <= c.reach;
  if (id === "approach") return !near;
  if (id === "light" || id === "heavy" || id === "feint") return near;
  if (id === "parry" || id === "dodge") return c.playerThreat;
  return true;
};

// الشجرة: دافع أولاً، ثم نفّذ الخطة، وإلا تموضع
const TREE: BtNode<Board> = selector(
  // 1) رد فعل دفاعي على تهديد اللاعب
  sequence(
    (b) => (b.c.playerThreat ? "success" : "failure"),
    (b) => {
      const pick = bestOf(b.scores, ["parry", "dodge"]);
      if (b.scores[pick] < 0.42) return "failure";
      b.out = pick;
      return "success";
    },
  ),
  // 2) هجوم: يلزم خانة هجوم + انتهاء التهدئة معاً (Parallel)، ثم خطوة من خطة GOAP
  sequence(
    parallel<Board>(
      2,
      (b) => (b.c.attackers < b.c.maxAttackers ? "success" : "failure"),
      (b) => (b.c.cooldown <= 0 ? "success" : "failure"),
    ),
    (b) => {
      const first = b.m.plan[0];
      if (first === undefined || b.m.planAge > 1.6 || !stepValid(first, b.c)) {
        b.m.plan = planAttack(b.c, b.m);
        b.m.planAge = 0;
      }
      return b.m.plan.length ? "success" : "failure";
    },
    (b) => {
      let step = b.m.plan[0] ?? "hold";
      // الـ Utility يقدر يبدّل نوع الضربة النهائية حسب الموقف
      if (step === "light" || step === "heavy") step = bestOf(b.scores, ["light", "heavy", "feint"]);
      if (!stepValid(step, b.c)) return "failure";
      b.out = step;
      return "success";
    },
  ),
  // 3) تموضع: اقترب / التف / استفز / انتظر
  (b) => {
    b.out = bestOf(b.scores, ["approach", "flank", "taunt", "hold"]);
    return "success";
  },
);

/** One decision for one enemy. Call `advancePlan` when the returned step has been carried out. */
export function decide(c: AiContext, m: AiMemory): ActionId {
  const board: Board = { c, m, scores: scoreActions(c), out: "hold" };
  TREE(board);
  return board.out;
}

export function advancePlan(m: AiMemory, done: ActionId): void {
  if (m.plan[0] === done) m.plan.shift();
  else if (done === "light" || done === "heavy") m.plan = [];
  if (done === "taunt") m.taunted = true;
  if (done === "heavy" || done === "light") m.taunted = false;
}

// ===== Influence Map: شبكة 8×8 لتفادي التكدس واختيار زاوية الهجوم =====
export class InfluenceMap {
  static readonly N = 8;
  readonly cells = new Float32Array(InfluenceMap.N * InfluenceMap.N);
  constructor(readonly half = 16) {}

  clear(): void {
    this.cells.fill(0);
  }

  private index(x: number, z: number): number {
    const n = InfluenceMap.N;
    const i = Math.min(n - 1, Math.max(0, Math.floor(((x + this.half) / (this.half * 2)) * n)));
    const j = Math.min(n - 1, Math.max(0, Math.floor(((z + this.half) / (this.half * 2)) * n)));
    return j * n + i;
  }

  /** Adds `v` at the cell and half of it to the four neighbours. */
  stamp(x: number, z: number, v = 1): void {
    const n = InfluenceMap.N;
    const k = this.index(x, z);
    const i = k % n;
    const j = (k - i) / n;
    this.cells[k] = (this.cells[k] ?? 0) + v;
    if (i > 0) this.cells[k - 1] = (this.cells[k - 1] ?? 0) + v / 2;
    if (i < n - 1) this.cells[k + 1] = (this.cells[k + 1] ?? 0) + v / 2;
    if (j > 0) this.cells[k - n] = (this.cells[k - n] ?? 0) + v / 2;
    if (j < n - 1) this.cells[k + n] = (this.cells[k + n] ?? 0) + v / 2;
  }

  sample(x: number, z: number): number {
    return this.cells[this.index(x, z)] ?? 0;
  }

  /**
   * Best standing angle (radians, around the target) at `radius`: least crowded, inside the arena,
   * preferring the target's back by `backBias` and a short walk from `fromAngle`.
   */
  bestAngle(
    tx: number,
    tz: number,
    radius: number,
    targetYaw: number,
    fromAngle: number,
    backBias: number,
    arena = 15,
  ): number {
    let best = fromAngle;
    let bestScore = Infinity;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = tx + Math.sin(a) * radius;
      const z = tz + Math.cos(a) * radius;
      if (Math.hypot(x, z) > arena) continue;
      const walk = Math.abs(Math.atan2(Math.sin(a - fromAngle), Math.cos(a - fromAngle)));
      const front = Math.cos(a - targetYaw); // 1 = in front of the target
      const score = this.sample(x, z) * 1.5 + walk * 0.35 + front * backBias;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }
}

// ===== Momentum: زخم عالمي للأعداء =====
export const MOMENTUM = { base: 0.25, onEnemyHit: 0.14, onPerfectParry: -0.3, onTaunt: 0.1, decay: 0.04 };

export function stepMomentum(m: number, dt: number): number {
  const d = MOMENTUM.base - m;
  const step = MOMENTUM.decay * dt;
  return Math.abs(d) <= step ? MOMENTUM.base : m + Math.sign(d) * step;
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

// ===== Boss phases: ثلاث مراحل عند 66% و 33% =====
export function bossPhase(hpFrac: number): 1 | 2 | 3 {
  return hpFrac > 0.66 ? 1 : hpFrac > 0.33 ? 2 : 3;
}

// ===== Adaptive Director: يقرأ أسلوب اللاعب ويختار تكوين الموجة بجدول Q =====
export type Profile = "aggressive" | "turtle" | "spammer" | "balanced";
export const PROFILES: readonly Profile[] = ["aggressive", "turtle", "spammer", "balanced"];
export type PlayerEvent = "light" | "heavy" | "block" | "parry" | "roll" | "skill";
export type QTable = Record<Profile, Record<Composition, number>>;

const prior = (): QTable => ({
  aggressive: { duelists: 0.6, rushers: 0.3, flankers: 0.45, bruisers: 0.4 },
  turtle: { duelists: 0.3, rushers: 0.35, flankers: 0.5, bruisers: 0.65 },
  spammer: { duelists: 0.45, rushers: 0.5, flankers: 0.6, bruisers: 0.35 },
  balanced: { duelists: 0.5, rushers: 0.5, flankers: 0.5, bruisers: 0.5 },
});

export class Director {
  static readonly ALPHA = 0.5;
  static readonly EPSILON = 0.15;
  /** Share of the player's health a fair wave should cost. */
  static readonly TARGET_DAMAGE = 0.3;

  q: QTable;
  private counts: Record<PlayerEvent, number> = this.zero();
  private total: Record<PlayerEvent, number> = this.zero();
  private last: { profile: Profile; comp: Composition } | null = null;

  constructor(saved?: QTable | null) {
    this.q = prior();
    if (saved) {
      for (const p of PROFILES)
        for (const c of COMPOSITIONS) {
          const v = saved[p]?.[c];
          if (typeof v === "number" && Number.isFinite(v)) this.q[p][c] = v;
        }
    }
  }

  private zero(): Record<PlayerEvent, number> {
    return { light: 0, heavy: 0, block: 0, parry: 0, roll: 0, skill: 0 };
  }

  record(e: PlayerEvent): void {
    this.counts[e]++;
    this.total[e]++;
  }

  /** How often the player answers with a block, over the whole run. */
  blockRate(): number {
    const t = this.total;
    const all = t.light + t.heavy + t.block + t.parry + t.roll + t.skill;
    return all < 4 ? 0.25 : (t.block + t.parry) / all;
  }

  classify(): Profile {
    const c = this.counts;
    const attacks = c.light + c.heavy;
    const defence = c.block + c.parry + c.roll;
    const all = attacks + defence + c.skill;
    if (all < 5) return "balanced";
    if (c.skill / all > 0.3) return "spammer";
    if (defence / all > 0.45) return "turtle";
    if (attacks / all > 0.7) return "aggressive";
    return "balanced";
  }

  /** Picks the next wave's composition (epsilon-greedy) and starts counting a new wave. */
  beginWave(rand: () => number = Math.random): { profile: Profile; comp: Composition } {
    const profile = this.classify();
    let comp: Composition = COMPOSITIONS[Math.floor(rand() * COMPOSITIONS.length)] ?? "duelists";
    if (rand() >= Director.EPSILON) {
      let top = -Infinity;
      for (const c of COMPOSITIONS) {
        if (this.q[profile][c] > top) {
          top = this.q[profile][c];
          comp = c;
        }
      }
    }
    this.last = { profile, comp };
    this.counts = this.zero();
    return this.last;
  }

  /** Reward is highest when the wave cost the player about TARGET_DAMAGE of their health. */
  endWave(damageFrac: number): number {
    if (!this.last) return 0;
    const t = Director.TARGET_DAMAGE;
    const reward = 1 - Math.min(1, Math.abs(damageFrac - t) / t);
    const { profile, comp } = this.last;
    this.q[profile][comp] += Director.ALPHA * (reward - this.q[profile][comp]);
    return reward;
  }
}
