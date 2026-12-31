import { describe, expect, it } from "vitest";
import {
  ARCHETYPES,
  Director,
  InfluenceMap,
  bossPhase,
  decide,
  newMemory,
  planAttack,
  type AiContext,
} from "@/game/ai";

const ctx = (over: Partial<AiContext> = {}): AiContext => ({
  dist: 6,
  reach: 1.9,
  hpFrac: 1,
  playerAct: "idle",
  playerThreat: false,
  behindPlayer: false,
  playerBlockRate: 0.25,
  attackers: 0,
  maxAttackers: 1,
  cooldown: 0,
  momentum: 0.25,
  crowd: 0,
  boss: false,
  phase: 1,
  arch: ARCHETYPES.duelists,
  rand: () => 0.5,
  ...over,
});

describe("GOAP planner", () => {
  it("closes the distance before striking", () => {
    const plan = planAttack(ctx(), newMemory());
    expect(plan[0]).toBe("approach");
    expect(["light", "heavy"]).toContain(plan.at(-1));
  });

  it("opens a blocking player's guard before a light hit, or breaks it with a heavy", () => {
    const plan = planAttack(ctx({ dist: 1.5, playerAct: "block", playerBlockRate: 0.6 }), newMemory());
    const last = plan.at(-1);
    if (last === "light") expect(plan.some((s) => s === "feint" || s === "flank")).toBe(true);
    else expect(last).toBe("heavy");
  });

  it("answers an incoming swing before attacking", () => {
    const plan = planAttack(ctx({ dist: 1.5, playerThreat: true }), newMemory());
    expect(["parry", "dodge"]).toContain(plan[0]);
  });
});

describe("behaviour tree", () => {
  it("defends when the player's swing is about to land", () => {
    expect(["parry", "dodge"]).toContain(decide(ctx({ dist: 1.5, playerThreat: true }), newMemory()));
  });

  it("does not attack without a free attack slot", () => {
    const a = decide(ctx({ dist: 1.5, attackers: 1, maxAttackers: 1 }), newMemory());
    expect(["light", "heavy", "feint"]).not.toContain(a);
  });

  it("does not attack while on cooldown", () => {
    const a = decide(ctx({ dist: 1.5, cooldown: 1 }), newMemory());
    expect(["light", "heavy", "feint"]).not.toContain(a);
  });
});

describe("boss phases", () => {
  it("change at 66% and 33% health", () => {
    expect(bossPhase(1)).toBe(1);
    expect(bossPhase(0.67)).toBe(1);
    expect(bossPhase(0.66)).toBe(2);
    expect(bossPhase(0.34)).toBe(2);
    expect(bossPhase(0.33)).toBe(3);
  });
});

describe("influence map", () => {
  it("steers away from crowded cells", () => {
    const map = new InfluenceMap();
    map.stamp(0, 3, 3); // allies stacked in front (+z) of a target at the origin
    const a = map.bestAngle(0, 0, 3, 0, 0, 0);
    expect(Math.cos(a)).toBeLessThan(0.9);
  });
});

describe("adaptive director", () => {
  it("reads the player's style", () => {
    const d = new Director();
    for (let i = 0; i < 10; i++) d.record("block");
    d.record("light");
    expect(d.classify()).toBe("turtle");
    d.beginWave(() => 0.9);
    for (let i = 0; i < 10; i++) d.record("light");
    expect(d.classify()).toBe("aggressive");
    d.beginWave(() => 0.9);
    for (let i = 0; i < 6; i++) d.record("skill");
    d.record("light");
    expect(d.classify()).toBe("spammer");
  });

  it("learns: a wave that was too easy lowers that composition's value", () => {
    const d = new Director();
    const { profile, comp } = d.beginWave(() => 0.9);
    const before = d.q[profile][comp];
    d.endWave(0); // the player took no damage
    expect(d.q[profile][comp]).toBeLessThan(before);
    const again = d.beginWave(() => 0.9);
    d.endWave(Director.TARGET_DAMAGE);
    expect(d.q[again.profile][again.comp]).toBeGreaterThan(0.7);
  });
});
