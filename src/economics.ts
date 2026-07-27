import type {
  AicTranche,
  ContributionLine,
  GlobalAssumptions,
  JCurvePoint,
  RecoveryResult,
  ScenarioAssumptions,
  ScenarioEconomics,
  TierDiscounts,
} from "./types";

const EPSILON = 1e-9;

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function rate(value: number): number {
  return Math.min(1, nonNegative(value));
}

export function getBillableFactor(
  autoModeShare: number,
  autoDiscount: number,
): number {
  return Math.max(EPSILON, 1 - rate(autoModeShare) * rate(autoDiscount));
}

export function calculateProgressiveAicOverage(
  grossOverageValue: number,
  billableFactor: number,
  supplierDiscount: number,
  discounts: TierDiscounts,
  threshold1: number,
  threshold2: number,
): AicTranche[] {
  const gross = nonNegative(grossOverageValue);
  const firstThreshold = nonNegative(threshold1);
  const secondThreshold = Math.max(firstThreshold, nonNegative(threshold2));
  const widths = [
    firstThreshold,
    secondThreshold - firstThreshold,
    Number.POSITIVE_INFINITY,
  ];
  const labels = [
    `First $${firstThreshold.toLocaleString()}`,
    `Next $${(secondThreshold - firstThreshold).toLocaleString()}`,
    `Above $${secondThreshold.toLocaleString()}`,
  ];
  let remaining = gross;

  return widths.map((width, index) => {
    const trancheGross = Math.min(remaining, width);
    remaining -= trancheGross;
    const discount = rate(discounts[index]);
    const revenue = trancheGross * billableFactor * (1 - discount);
    const cogs = trancheGross * (1 - rate(supplierDiscount));
    return {
      label: labels[index],
      grossValue: trancheGross,
      discount,
      revenue,
      cogs,
      gp: revenue - cogs,
    };
  });
}

function featureContribution(
  key: "actions" | "codespaces" | "mai",
  label: string,
  usage: number,
  included: number,
  unitCogs: number,
  targetMargin: number,
): ContributionLine {
  const safeUsage = nonNegative(usage);
  const safeIncluded = nonNegative(included);
  const safeUnitCogs = nonNegative(unitCogs);
  const safeTargetMargin = Math.min(1 - EPSILON, rate(targetMargin));
  const overage = Math.max(0, safeUsage - safeIncluded);
  const cogs = safeUsage * safeUnitCogs;
  const overageCogs = overage * safeUnitCogs;
  const revenue = overageCogs / (1 - safeTargetMargin);

  return {
    key,
    label,
    usage: safeUsage,
    included: Math.min(safeUsage, safeIncluded),
    overage,
    revenue,
    cogs,
    gp: revenue - cogs,
  };
}

function calculateRecovery(
  scenario: ScenarioAssumptions,
  globals: GlobalAssumptions,
  billableFactor: number,
  fixedContributions: ContributionLine[],
): RecoveryResult {
  const includedUnderlyingCredits =
    nonNegative(scenario.aicAllowanceCredits) / billableFactor;
  const includedAicCogs =
    includedUnderlyingCredits *
    nonNegative(globals.aicListValuePerCredit) *
    (1 - rate(globals.supplierDiscount));
  const nonAicRevenue = fixedContributions.reduce(
    (sum, line) => sum + line.revenue,
    nonNegative(scenario.seatPrice),
  );
  const nonAicCogs = fixedContributions.reduce(
    (sum, line) => sum + line.cogs,
    0,
  );
  const gpAtAllowance = nonAicRevenue - nonAicCogs - includedAicCogs;

  if (gpAtAllowance >= -EPSILON) {
    return { status: "none", gpAtAllowance };
  }
  if (globals.aicListValuePerCredit <= EPSILON) {
    return { status: "not-recoverable", gpAtAllowance };
  }

  const listValue = nonNegative(globals.aicListValuePerCredit);
  if (listValue <= EPSILON) {
    return { status: "not-recoverable", gpAtAllowance };
  }

  const threshold1 = nonNegative(globals.aicTierThreshold1);
  const threshold2 = Math.max(
    threshold1,
    nonNegative(globals.aicTierThreshold2),
  );
  const widths = [
    threshold1,
    threshold2 - threshold1,
    Number.POSITIVE_INFINITY,
  ];
  let remainingDeficit = -gpAtAllowance;
  let grossOverage = 0;

  for (let index = 0; index < widths.length; index += 1) {
    const marginalGpPerDollar =
      billableFactor * (1 - rate(scenario.tierDiscounts[index])) -
      (1 - rate(globals.supplierDiscount));
    const width = widths[index];

    if (marginalGpPerDollar > EPSILON) {
      const grossNeeded = remainingDeficit / marginalGpPerDollar;
      if (grossNeeded <= width + EPSILON) {
        grossOverage += grossNeeded;
        const incrementalOverageCredits = grossOverage / listValue;
        const totalUnderlyingCredits =
          includedUnderlyingCredits + incrementalOverageCredits;
        return {
          status: "recovered",
          gpAtAllowance,
          totalUnderlyingCredits,
          grossAicUsageValue: totalUnderlyingCredits * listValue,
          incrementalOverageCredits,
          overageDollars: grossOverage,
        };
      }
      remainingDeficit -= width * marginalGpPerDollar;
    } else if (Number.isFinite(width)) {
      remainingDeficit -= width * marginalGpPerDollar;
    } else {
      return { status: "not-recoverable", gpAtAllowance };
    }

    grossOverage += width;
  }

  return { status: "not-recoverable", gpAtAllowance };
}

export function calculateScenario(
  scenario: ScenarioAssumptions,
  globals: GlobalAssumptions,
  includeRecovery = true,
): ScenarioEconomics {
  const billableFactor = getBillableFactor(
    globals.autoModeShare,
    scenario.autoDiscount,
  );
  const underlyingAicCredits =
    nonNegative(scenario.usage.aicDeductedCredits) / billableFactor;
  const includedUnderlyingAicCredits =
    Math.min(
      nonNegative(scenario.usage.aicDeductedCredits),
      nonNegative(scenario.aicAllowanceCredits),
    ) / billableFactor;
  const underlyingAicOverageCredits = Math.max(
    0,
    underlyingAicCredits - includedUnderlyingAicCredits,
  );
  const grossAicOverageValue =
    underlyingAicOverageCredits * globals.aicListValuePerCredit;
  const aicTranches = calculateProgressiveAicOverage(
    grossAicOverageValue,
    billableFactor,
    globals.supplierDiscount,
    scenario.tierDiscounts,
    globals.aicTierThreshold1,
    globals.aicTierThreshold2,
  );
  const aicRevenue = aicTranches.reduce(
    (sum, tranche) => sum + tranche.revenue,
    0,
  );
  const aicCogs =
    underlyingAicCredits *
    nonNegative(globals.aicListValuePerCredit) *
    (1 - rate(globals.supplierDiscount));

  const actions = featureContribution(
    "actions",
    "Actions",
    scenario.usage.actionsMinutes,
    scenario.actionsAllowanceMinutes,
    globals.actionsCostPerMinute,
    globals.sharedTargetMargin,
  );
  const codespaces = featureContribution(
    "codespaces",
    "Codespaces",
    scenario.usage.codespacesMinutes,
    scenario.codespacesAllowanceMinutes,
    globals.codespacesCostPerMinute,
    globals.sharedTargetMargin,
  );
  const mai = featureContribution(
    "mai",
    "MAI",
    scenario.usage.maiFaceValue,
    scenario.maiAllowanceValue,
    globals.maiCogsRatio,
    globals.sharedTargetMargin,
  );
  const seat: ContributionLine = {
    key: "seat",
    label: "Seat",
    usage: 1,
    included: 1,
    overage: 0,
    revenue: nonNegative(scenario.seatPrice),
    cogs: 0,
    gp: nonNegative(scenario.seatPrice),
  };
  const aic: ContributionLine = {
    key: "aic",
    label: "AIC",
    usage: underlyingAicCredits,
    included: includedUnderlyingAicCredits,
    overage: underlyingAicOverageCredits,
    revenue: aicRevenue,
    cogs: aicCogs,
    gp: aicRevenue - aicCogs,
  };
  const contributions = [seat, aic, actions, codespaces, mai];
  const revenue = contributions.reduce((sum, line) => sum + line.revenue, 0);
  const cogs = contributions.reduce((sum, line) => sum + line.cogs, 0);
  const gp = revenue - cogs;
  const gm = revenue > 0 ? gp / revenue : 0;
  const fixedContributions = [actions, codespaces, mai];
  const recovery = includeRecovery
    ? calculateRecovery(scenario, globals, billableFactor, fixedContributions)
    : { status: "none" as const, gpAtAllowance: 0 };

  return {
    billableFactor,
    underlyingAicCredits,
    includedUnderlyingAicCredits,
    underlyingAicOverageCredits,
    grossAicOverageValue,
    aicTranches,
    contributions,
    revenue,
    cogs,
    gp,
    gm,
    recovery,
  };
}

export function buildContributionChartData(economics: ScenarioEconomics) {
  const contributions = Object.fromEntries(
    economics.contributions.map((line) => [line.key, line]),
  ) as Partial<Record<ContributionLine["key"], ContributionLine>>;
  const { seat, aic, actions, codespaces, mai } = contributions;
  if (!seat || !aic || !actions || !codespaces || !mai) {
    throw new Error("Scenario contributions must include every modeled line.");
  }

  const overageRevenue = economics.contributions
    .filter((line) => line.key !== "seat")
    .reduce((sum, line) => sum + line.revenue, 0);
  const row = (
    category: string,
    values: Partial<{
      seatRevenue: number;
      overageRevenue: number;
      aicCogs: number;
      actionsCogs: number;
      codespacesCogs: number;
      maiCogs: number;
    }>,
  ) => ({
    category,
    seatRevenue: 0,
    overageRevenue: 0,
    aicCogs: 0,
    actionsCogs: 0,
    codespacesCogs: 0,
    maiCogs: 0,
    ...values,
  });

  return [
    row("Revenue", {
      seatRevenue: seat.revenue,
      overageRevenue,
    }),
    row("AIC", { aicCogs: aic.cogs }),
    row("Actions", { actionsCogs: actions.cogs }),
    row("Codespaces", { codespacesCogs: codespaces.cogs }),
    row("MAI", { maiCogs: mai.cogs }),
  ];
}

export function buildJCurve(
  scenario: ScenarioAssumptions,
  globals: GlobalAssumptions,
  pointCount = 72,
): JCurvePoint[] {
  const base = calculateScenario(scenario, globals);
  const allowanceUnderlying =
    scenario.aicAllowanceCredits / base.billableFactor;
  const currentUnderlying = base.underlyingAicCredits;
  const recoveryUnderlying =
    base.recovery.status === "recovered"
      ? base.recovery.totalUnderlyingCredits
      : allowanceUnderlying * 2;
  const maxUnderlying = Math.max(
    allowanceUnderlying * 1.25,
    currentUnderlying * 1.1,
    recoveryUnderlying * 1.15,
  );
  const xValues = new Set<number>([0, allowanceUnderlying, currentUnderlying]);

  if (base.recovery.status === "recovered") {
    xValues.add(base.recovery.totalUnderlyingCredits);
  }
  for (let index = 0; index <= pointCount; index += 1) {
    xValues.add((maxUnderlying * index) / pointCount);
  }

  return [...xValues]
    .sort((left, right) => left - right)
    .map((underlyingCredits) => {
      const pointScenario: ScenarioAssumptions = {
        ...scenario,
        usage: {
          ...scenario.usage,
          aicDeductedCredits: underlyingCredits * base.billableFactor,
        },
      };
      const economics = calculateScenario(pointScenario, globals, false);
      return {
        underlyingCredits,
        grossUsageValue:
          underlyingCredits * globals.aicListValuePerCredit,
        gp: economics.gp,
        isAllowance: Math.abs(underlyingCredits - allowanceUnderlying) < EPSILON,
        isRecovery:
          base.recovery.status === "recovered" &&
          Math.abs(
            underlyingCredits - base.recovery.totalUnderlyingCredits,
          ) < EPSILON,
      };
    });
}
