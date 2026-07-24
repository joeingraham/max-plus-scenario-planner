export type ScenarioId = "conservative" | "medium" | "aggressive";

export type TierDiscounts = [number, number, number];

export interface ScenarioAssumptions {
  id: ScenarioId;
  name: string;
  description: string;
  seatPrice: number;
  aicAllowanceCredits: number;
  actionsAllowanceMinutes: number;
  codespacesAllowanceMinutes: number;
  maiAllowanceValue: number;
  autoDiscount: number;
  tierDiscounts: TierDiscounts;
  usage: {
    aicDeductedCredits: number;
    actionsMinutes: number;
    codespacesMinutes: number;
    maiFaceValue: number;
  };
}

export interface GlobalAssumptions {
  aicListValuePerCredit: number;
  supplierDiscount: number;
  autoModeShare: number;
  actionsCostPerMinute: number;
  codespacesCostPerMinute: number;
  maiCogsRatio: number;
  sharedTargetMargin: number;
  aicTierThreshold1: number;
  aicTierThreshold2: number;
}

export interface AicTranche {
  label: string;
  grossValue: number;
  discount: number;
  revenue: number;
  cogs: number;
  gp: number;
}

export interface ContributionLine {
  key: "seat" | "aic" | "actions" | "codespaces" | "mai";
  label: string;
  usage: number;
  included: number;
  overage: number;
  revenue: number;
  cogs: number;
  gp: number;
}

export type RecoveryResult =
  | { status: "none"; gpAtAllowance: number }
  | { status: "not-recoverable"; gpAtAllowance: number }
  | {
      status: "recovered";
      gpAtAllowance: number;
      totalUnderlyingCredits: number;
      grossAicUsageValue: number;
      incrementalOverageCredits: number;
      overageDollars: number;
    };

export interface ScenarioEconomics {
  billableFactor: number;
  underlyingAicCredits: number;
  includedUnderlyingAicCredits: number;
  underlyingAicOverageCredits: number;
  grossAicOverageValue: number;
  aicTranches: AicTranche[];
  contributions: ContributionLine[];
  revenue: number;
  cogs: number;
  gp: number;
  gm: number;
  recovery: RecoveryResult;
}

export interface JCurvePoint {
  underlyingCredits: number;
  grossUsageValue: number;
  gp: number;
  isAllowance: boolean;
  isRecovery: boolean;
}
