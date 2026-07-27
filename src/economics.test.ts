import { describe, expect, it } from "vitest";
import {
  DEFAULT_GLOBAL_ASSUMPTIONS,
  DEFAULT_SCENARIOS,
} from "./defaults";
import {
  buildContributionChartData,
  calculateProgressiveAicOverage,
  calculateScenario,
  getBillableFactor,
} from "./economics";
import type { ScenarioAssumptions } from "./types";

describe("Max Plus economics", () => {
  it("uses $0.001 per minute for Actions and Codespaces", () => {
    expect(DEFAULT_GLOBAL_ASSUMPTIONS.actionsCostPerMinute).toBe(0.001);
    expect(DEFAULT_GLOBAL_ASSUMPTIONS.codespacesCostPerMinute).toBe(0.001);
  });

  it("matches all default scenario recovery anchors", () => {
    const conservative = calculateScenario(
      DEFAULT_SCENARIOS.conservative,
      DEFAULT_GLOBAL_ASSUMPTIONS,
    );
    const medium = calculateScenario(
      DEFAULT_SCENARIOS.medium,
      DEFAULT_GLOBAL_ASSUMPTIONS,
    );
    const aggressive = calculateScenario(
      DEFAULT_SCENARIOS.aggressive,
      DEFAULT_GLOBAL_ASSUMPTIONS,
    );

    expect(conservative.recovery.status).toBe("recovered");
    expect(medium.recovery.status).toBe("recovered");
    expect(aggressive.recovery.status).toBe("recovered");
    if (
      conservative.recovery.status === "recovered" &&
      medium.recovery.status === "recovered" &&
      aggressive.recovery.status === "recovered"
    ) {
      expect(conservative.recovery.totalUnderlyingCredits).toBeCloseTo(
        77_983.25,
        1,
      );
      expect(medium.recovery.totalUnderlyingCredits).toBeCloseTo(180_318, 0);
      expect(aggressive.recovery.totalUnderlyingCredits).toBeCloseTo(
        344_794,
        0,
      );
    }
  });

  it("applies exact progressive boundaries at $1k and $3k", () => {
    const atOneThousand = calculateProgressiveAicOverage(
      1_000,
      0.975,
      0.4,
      [0.1, 0.15, 0.2],
      1_000,
      3_000,
    );
    const atThreeThousand = calculateProgressiveAicOverage(
      3_000,
      0.975,
      0.4,
      [0.1, 0.15, 0.2],
      1_000,
      3_000,
    );

    expect(atOneThousand.map((tier) => tier.grossValue)).toEqual([1_000, 0, 0]);
    expect(atThreeThousand.map((tier) => tier.grossValue)).toEqual([
      1_000, 2_000, 0,
    ]);
    expect(atThreeThousand[0].revenue).toBeCloseTo(877.5);
    expect(atThreeThousand[1].revenue).toBeCloseTo(1_657.5);
  });

  it("stacks Auto and tier discounts multiplicatively", () => {
    const factor = getBillableFactor(0.25, 0.1);
    const [tier] = calculateProgressiveAicOverage(
      100,
      factor,
      0.4,
      [0.1, 0.15, 0.2],
      1_000,
      3_000,
    );

    expect(factor).toBe(0.975);
    expect(tier.revenue).toBeCloseTo(100 * 0.975 * 0.9);
    expect(tier.cogs).toBeCloseTo(60);
  });

  it("prices Actions, Codespaces, and MAI overage to a 20% margin", () => {
    const scenario: ScenarioAssumptions = {
      ...DEFAULT_SCENARIOS.conservative,
      usage: {
        aicDeductedCredits: 0,
        actionsMinutes: 8_433,
        codespacesMinutes: 3_700,
        maiFaceValue: 100,
      },
    };
    const result = calculateScenario(scenario, DEFAULT_GLOBAL_ASSUMPTIONS);

    for (const key of ["actions", "codespaces", "mai"] as const) {
      const line = result.contributions.find((item) => item.key === key);
      expect(line).toBeDefined();
      if (line) {
        const overageCogs =
          key === "mai" ? line.overage * 0.8 : line.overage * 0.001;
        expect(line.revenue).toBeCloseTo(overageCogs / 0.8);
      }
    }
  });

  it("maps stacked revenue and every COGS category in display order", () => {
    const scenario: ScenarioAssumptions = {
      ...DEFAULT_SCENARIOS.conservative,
      usage: {
        aicDeductedCredits: 150_000,
        actionsMinutes: 8_433,
        codespacesMinutes: 3_700,
        maiFaceValue: 100,
      },
    };
    const result = calculateScenario(scenario, DEFAULT_GLOBAL_ASSUMPTIONS);
    const chartData = buildContributionChartData(result);
    const contribution = (key: "aic" | "actions" | "codespaces" | "mai") =>
      result.contributions.find((line) => line.key === key)?.cogs;

    expect(chartData.map((row) => row.category)).toEqual([
      "Revenue",
      "AIC",
      "Actions",
      "Codespaces",
      "MAI",
    ]);
    expect(chartData[0].seatRevenue).toBe(200);
    expect(chartData[0].overageRevenue).toBeCloseTo(result.revenue - 200);
    expect(chartData[1].aicCogs).toBeCloseTo(contribution("aic") ?? 0);
    expect(chartData[2].actionsCogs).toBeCloseTo(contribution("actions") ?? 0);
    expect(chartData[3].codespacesCogs).toBeCloseTo(
      contribution("codespaces") ?? 0,
    );
    expect(chartData[4].maiCogs).toBeCloseTo(contribution("mai") ?? 0);
  });

  it("returns no recovery when GP at the allowance is nonnegative", () => {
    const scenario = {
      ...DEFAULT_SCENARIOS.conservative,
      seatPrice: 1_000,
      usage: {
        aicDeductedCredits: 50_000,
        actionsMinutes: 0,
        codespacesMinutes: 0,
        maiFaceValue: 0,
      },
    };
    expect(
      calculateScenario(scenario, DEFAULT_GLOBAL_ASSUMPTIONS).recovery.status,
    ).toBe("none");
  });

  it("returns not recoverable when final-tier marginal GP is nonpositive", () => {
    const scenario = {
      ...DEFAULT_SCENARIOS.aggressive,
      tierDiscounts: [0.5, 0.5, 0.5] as [number, number, number],
    };
    expect(
      calculateScenario(scenario, DEFAULT_GLOBAL_ASSUMPTIONS).recovery.status,
    ).toBe("not-recoverable");
  });

  it("returns not recoverable when AIC has no list value", () => {
    const globals = {
      ...DEFAULT_GLOBAL_ASSUMPTIONS,
      aicListValuePerCredit: 0,
    };
    const scenario = {
      ...DEFAULT_SCENARIOS.medium,
      seatPrice: 0,
    };
    expect(
      calculateScenario(scenario, globals).recovery.status,
    ).toBe("not-recoverable");
  });

  it("returns not recoverable when editable AIC list value is zero", () => {
    const globals = {
      ...DEFAULT_GLOBAL_ASSUMPTIONS,
      aicListValuePerCredit: 0,
    };
    const scenario = {
      ...DEFAULT_SCENARIOS.conservative,
      seatPrice: 0,
    };

    expect(calculateScenario(scenario, globals).recovery.status).toBe(
      "not-recoverable",
    );
  });

  it("stores Codespaces presets as correctly converted minutes", () => {
    expect(DEFAULT_SCENARIOS.conservative.codespacesAllowanceMinutes).toBe(
      60 * 60,
    );
    expect(DEFAULT_SCENARIOS.medium.codespacesAllowanceMinutes).toBe(90 * 60);
    expect(DEFAULT_SCENARIOS.aggressive.codespacesAllowanceMinutes).toBe(
      180 * 60,
    );
  });
});
