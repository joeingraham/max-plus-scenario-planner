import type {
  GlobalAssumptions,
  ScenarioAssumptions,
  ScenarioId,
} from "./types";

export const SCENARIO_ORDER: ScenarioId[] = [
  "conservative",
  "medium",
  "aggressive",
];

export const DEFAULT_GLOBAL_ASSUMPTIONS: GlobalAssumptions = {
  aicListValuePerCredit: 0.01,
  supplierDiscount: 0.4,
  autoModeShare: 0.25,
  actionsCostPerMinute: 0.001,
  codespacesCostPerMinute: 0.001,
  maiCogsRatio: 0.8,
  sharedTargetMargin: 0.2,
  aicTierThreshold1: 1_000,
  aicTierThreshold2: 3_000,
};

export const DEFAULT_SCENARIOS: Record<ScenarioId, ScenarioAssumptions> = {
  conservative: {
    id: "conservative",
    name: "Conservative",
    description: "Baseline bundle with no incremental discounting.",
    seatPrice: 200,
    aicAllowanceCredits: 50_000,
    actionsAllowanceMinutes: 8_333,
    codespacesAllowanceMinutes: 3_600,
    maiAllowanceValue: 0,
    autoDiscount: 0,
    tierDiscounts: [0, 0, 0],
    usage: {
      aicDeductedCredits: 50_000,
      actionsMinutes: 8_333,
      codespacesMinutes: 3_600,
      maiFaceValue: 0,
    },
  },
  medium: {
    id: "medium",
    name: "Medium",
    description: "Balanced allowance with a modest Auto incentive.",
    seatPrice: 200,
    aicAllowanceCredits: 80_000,
    actionsAllowanceMinutes: 13_333,
    codespacesAllowanceMinutes: 5_400,
    maiAllowanceValue: 100,
    autoDiscount: 0.05,
    tierDiscounts: [0, 0, 0],
    usage: {
      aicDeductedCredits: 80_000,
      actionsMinutes: 13_333,
      codespacesMinutes: 5_400,
      maiFaceValue: 100,
    },
  },
  aggressive: {
    id: "aggressive",
    name: "Aggressive",
    description: "Maximum bundle value with progressive AIC pricing.",
    seatPrice: 200,
    aicAllowanceCredits: 100_000,
    actionsAllowanceMinutes: 16_667,
    codespacesAllowanceMinutes: 10_800,
    maiAllowanceValue: 200,
    autoDiscount: 0.1,
    tierDiscounts: [0.1, 0.15, 0.2],
    usage: {
      aicDeductedCredits: 100_000,
      actionsMinutes: 16_667,
      codespacesMinutes: 10_800,
      maiFaceValue: 200,
    },
  },
};

export function cloneDefaultScenarios(): Record<ScenarioId, ScenarioAssumptions> {
  return structuredClone(DEFAULT_SCENARIOS);
}

export function cloneDefaultGlobals(): GlobalAssumptions {
  return { ...DEFAULT_GLOBAL_ASSUMPTIONS };
}
