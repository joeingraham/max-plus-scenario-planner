import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Calculator,
  ChevronRight,
  Gauge,
  Info,
  RefreshCcw,
  Settings2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  cloneDefaultGlobals,
  cloneDefaultScenarios,
  DEFAULT_GLOBAL_ASSUMPTIONS,
  DEFAULT_SCENARIOS,
  SCENARIO_ORDER,
} from "./defaults";
import {
  buildContributionChartData,
  buildJCurve,
  calculateScenario,
} from "./economics";
import type {
  GlobalAssumptions,
  RecoveryResult,
  ScenarioAssumptions,
  ScenarioId,
  ScenarioEconomics,
} from "./types";

const STORAGE_KEY = "max-plus-scenario-planner-v2";
const LEGACY_STORAGE_KEY = "max-plus-scenario-planner-v1";

interface PersistedState {
  scenarios: Record<ScenarioId, ScenarioAssumptions>;
  globals: GlobalAssumptions;
  selectedId: ScenarioId;
}

function money(value: number, digits = 0): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function number(value: number, digits = 0): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
  }).format(value);
}

function percent(value: number, digits = 1): string {
  return `${number(value * 100, digits)}%`;
}

function compact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function loadState(): PersistedState {
  const fallback: PersistedState = {
    scenarios: cloneDefaultScenarios(),
    globals: cloneDefaultGlobals(),
    selectedId: "medium",
  };
  try {
    const currentState = localStorage.getItem(STORAGE_KEY);
    const raw = currentState ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!parsed.scenarios || !parsed.globals) return fallback;
    return {
      scenarios: parsed.scenarios,
      globals: currentState
        ? parsed.globals
        : {
            ...parsed.globals,
            actionsCostPerMinute:
              DEFAULT_GLOBAL_ASSUMPTIONS.actionsCostPerMinute,
            codespacesCostPerMinute:
              DEFAULT_GLOBAL_ASSUMPTIONS.codespacesCostPerMinute,
          },
      selectedId: parsed.selectedId ?? "medium",
    };
  } catch {
    return fallback;
  }
}

function recoveryLabel(recovery: RecoveryResult): string {
  if (recovery.status === "none") return "No recovery required";
  if (recovery.status === "not-recoverable") return "Not recoverable";
  return `${compact(recovery.totalUnderlyingCredits)} credits`;
}

function RecoveryDetails({ recovery }: { recovery: RecoveryResult }) {
  if (recovery.status === "none") {
    return (
      <div className="recovery-state recovery-state--positive">
        <Zap size={18} aria-hidden="true" />
        <div>
          <strong>No recovery required</strong>
          <span>GP remains nonnegative when the AIC allowance is exhausted.</span>
        </div>
      </div>
    );
  }
  if (recovery.status === "not-recoverable") {
    return (
      <div className="recovery-state recovery-state--warning">
        <Info size={18} aria-hidden="true" />
        <div>
          <strong>Not recoverable</strong>
          <span>Final-tier AIC overage has nonpositive marginal GP.</span>
        </div>
      </div>
    );
  }
  return (
    <div className="recovery-grid">
      <Metric
        label="Total underlying AIC"
        value={number(recovery.totalUnderlyingCredits)}
        detail="credits at recovery"
      />
      <Metric
        label="Gross AIC usage value"
        value={money(recovery.grossAicUsageValue)}
        detail="included + overage"
      />
      <Metric
        label="Incremental overage"
        value={number(recovery.incrementalOverageCredits)}
        detail="underlying credits"
      />
      <Metric
        label="Overage dollars"
        value={money(recovery.overageDollars)}
        detail="gross list value"
      />
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function ScenarioCard({
  scenario,
  economics,
  selected,
  onSelect,
}: {
  scenario: ScenarioAssumptions;
  economics: ScenarioEconomics;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      className={`scenario-card scenario-card--${scenario.id} ${
        selected ? "scenario-card--selected" : ""
      }`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="scenario-card__top">
        <div>
          <span className="eyebrow">{scenario.name} preset</span>
          <h2>{money(scenario.seatPrice)}<small>/seat/mo</small></h2>
        </div>
        <span className="select-indicator">
          {selected ? "Editing" : "View"} <ChevronRight size={15} />
        </span>
      </div>
      <p>{scenario.description}</p>
      <div className="scenario-card__metrics">
        <Metric label="GM" value={percent(economics.gm)} />
        <Metric label="GP" value={money(economics.gp)} />
        <Metric label="Revenue" value={money(economics.revenue)} />
        <Metric label="COGS" value={money(economics.cogs)} />
      </div>
      <div className="scenario-card__recovery">
        <span>Recovery break-even</span>
        <strong>{recoveryLabel(economics.recovery)}</strong>
      </div>
    </button>
  );
}

function NumericField({
  id,
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  prefix,
  suffix,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  hint?: string;
}) {
  const update = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChange(Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min, parsed)));
  };
  return (
    <label className="numeric-field" htmlFor={id}>
      <span className="field-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="input-shell">
        {prefix && <span>{prefix}</span>}
        <input
          id={id}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => update(event.target.value)}
        />
        {suffix && <span>{suffix}</span>}
      </span>
    </label>
  );
}

function UsageControl({
  id,
  label,
  value,
  allowance,
  onChange,
  unit,
  step = 1,
}: {
  id: string;
  label: string;
  value: number;
  allowance: number;
  onChange: (value: number) => void;
  unit: string;
  step?: number;
}) {
  const overage = Math.max(0, value - allowance);
  const sliderMax = Math.max(allowance * 6, value * 1.2, step * 10);
  return (
    <div className="usage-control">
      <div className="usage-control__heading">
        <label htmlFor={`${id}-number`}>
          <strong>{label}</strong>
          <span>
            Included: {number(allowance)} {unit}
          </span>
        </label>
        <span
          className={`usage-status ${
            overage > 0 ? "usage-status--overage" : "usage-status--included"
          }`}
        >
          {overage > 0
            ? `+${number(overage)} over`
            : `${number(allowance - value)} remaining`}
        </span>
      </div>
      <div className="usage-control__inputs">
        <input
          id={`${id}-range`}
          aria-label={`${label} usage slider`}
          type="range"
          min={0}
          max={sliderMax}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="input-shell input-shell--usage">
          <input
            id={`${id}-number`}
            type="number"
            min={0}
            step={step}
            value={value}
            onChange={(event) =>
              onChange(Math.max(0, Number(event.target.value) || 0))
            }
          />
          <span>{unit}</span>
        </span>
      </div>
    </div>
  );
}

function Panel({
  title,
  eyebrow,
  action,
  children,
  className = "",
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel__header">
        <div>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2>{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function AssumptionsDrawer({
  open,
  globals,
  onChange,
  onReset,
  onClose,
}: {
  open: boolean;
  globals: GlobalAssumptions;
  onChange: <K extends keyof GlobalAssumptions>(
    key: K,
    value: GlobalAssumptions[K],
  ) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="drawer-layer" role="presentation" onMouseDown={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="assumptions-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="drawer__header">
          <div>
            <span className="eyebrow">Shared across presets</span>
            <h2 id="assumptions-title">Global assumptions</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="drawer__body">
          <div className="form-section">
            <h3>AIC economics</h3>
            <NumericField
              id="global-aic-list"
              label="List value"
              value={globals.aicListValuePerCredit}
              onChange={(value) => onChange("aicListValuePerCredit", value)}
              prefix="$"
              suffix="/credit"
              step={0.001}
              min={0.000001}
            />
            <NumericField
              id="global-supplier-discount"
              label="Supplier discount"
              value={globals.supplierDiscount * 100}
              onChange={(value) => onChange("supplierDiscount", value / 100)}
              suffix="%"
              step={1}
              max={100}
              hint={`COGS ${money(
                globals.aicListValuePerCredit *
                  (1 - globals.supplierDiscount),
                3,
              )}/credit`}
            />
            <NumericField
              id="global-auto-share"
              label="Auto-mode share"
              value={globals.autoModeShare * 100}
              onChange={(value) => onChange("autoModeShare", value / 100)}
              suffix="%"
              step={1}
              max={99}
            />
          </div>
          <div className="form-section">
            <h3>Progressive tier thresholds</h3>
            <NumericField
              id="global-tier-one"
              label="End of first tranche"
              value={globals.aicTierThreshold1}
              onChange={(value) => {
                onChange("aicTierThreshold1", value);
                if (value > globals.aicTierThreshold2) {
                  onChange("aicTierThreshold2", value);
                }
              }}
              prefix="$"
              step={100}
              max={globals.aicTierThreshold2}
            />
            <NumericField
              id="global-tier-two"
              label="Start of final tranche"
              value={globals.aicTierThreshold2}
              onChange={(value) =>
                onChange(
                  "aicTierThreshold2",
                  Math.max(globals.aicTierThreshold1, value),
                )
              }
              prefix="$"
              step={100}
              min={globals.aicTierThreshold1}
            />
            <p className="form-note">
              Thresholds apply to gross, undiscounted AIC overage list value.
            </p>
          </div>
          <div className="form-section">
            <h3>Other feature economics</h3>
            <NumericField
              id="global-actions-cost"
              label="Actions marginal cost"
              value={globals.actionsCostPerMinute}
              onChange={(value) => onChange("actionsCostPerMinute", value)}
              prefix="$"
              suffix="/min"
              step={0.001}
            />
            <NumericField
              id="global-codespaces-cost"
              label="Codespaces marginal cost"
              value={globals.codespacesCostPerMinute}
              onChange={(value) => onChange("codespacesCostPerMinute", value)}
              prefix="$"
              suffix="/min"
              step={0.001}
            />
            <NumericField
              id="global-mai-ratio"
              label="MAI COGS ratio"
              value={globals.maiCogsRatio * 100}
              onChange={(value) => onChange("maiCogsRatio", value / 100)}
              suffix="%"
              max={100}
            />
            <NumericField
              id="global-target-margin"
              label="Shared overage target margin"
              value={globals.sharedTargetMargin * 100}
              onChange={(value) => onChange("sharedTargetMargin", value / 100)}
              suffix="%"
              max={95}
              hint="Actions, Codespaces, and MAI"
            />
          </div>
        </div>
        <div className="drawer__footer">
          <button className="button button--secondary" onClick={onReset}>
            <RefreshCcw size={16} /> Reset globals
          </button>
          <button className="button button--primary" onClick={onClose}>
            Apply assumptions
          </button>
        </div>
      </aside>
    </div>
  );
}

function App() {
  const initial = useMemo(loadState, []);
  const [scenarios, setScenarios] = useState(initial.scenarios);
  const [globals, setGlobals] = useState(initial.globals);
  const [selectedId, setSelectedId] = useState<ScenarioId>(initial.selectedId);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ scenarios, globals, selectedId }),
      );
    } catch (error) {
      console.warn("Could not save planner assumptions locally.", error);
    }
  }, [scenarios, globals, selectedId]);

  const economics = useMemo(
    () =>
      Object.fromEntries(
        SCENARIO_ORDER.map((id) => [
          id,
          calculateScenario(scenarios[id], globals),
        ]),
      ) as Record<ScenarioId, ScenarioEconomics>,
    [scenarios, globals],
  );
  const selectedScenario = scenarios[selectedId];
  const selectedEconomics = economics[selectedId];
  const jCurve = useMemo(
    () => buildJCurve(selectedScenario, globals),
    [selectedScenario, globals],
  );
  const allowanceUnderlying =
    selectedScenario.aicAllowanceCredits / selectedEconomics.billableFactor;
  const contributionData = useMemo(
    () => buildContributionChartData(selectedEconomics),
    [selectedEconomics],
  );
  const revenueBaseRadius: [number, number, number, number] =
    contributionData[0].overageRevenue > 0
      ? [0, 0, 6, 6]
      : [6, 6, 0, 0];

  const updateScenario = (
    updater: (scenario: ScenarioAssumptions) => ScenarioAssumptions,
  ) => {
    setScenarios((current) => ({
      ...current,
      [selectedId]: updater(current[selectedId]),
    }));
  };
  const updateScenarioField = <K extends keyof ScenarioAssumptions>(
    key: K,
    value: ScenarioAssumptions[K],
  ) => updateScenario((current) => ({ ...current, [key]: value }));
  const updateUsage = (
    key: keyof ScenarioAssumptions["usage"],
    value: number,
  ) =>
    updateScenario((current) => ({
      ...current,
      usage: { ...current.usage, [key]: value },
    }));
  const updateGlobal = <K extends keyof GlobalAssumptions>(
    key: K,
    value: GlobalAssumptions[K],
  ) => setGlobals((current) => ({ ...current, [key]: value }));

  const resetSelected = () => {
    setScenarios((current) => ({
      ...current,
      [selectedId]: structuredClone(DEFAULT_SCENARIOS[selectedId]),
    }));
  };
  const resetAll = () => {
    setScenarios(cloneDefaultScenarios());
    setGlobals(cloneDefaultGlobals());
    setSelectedId("medium");
  };

  const recovered =
    selectedEconomics.recovery.status === "recovered"
      ? selectedEconomics.recovery
      : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a href="#main" className="brand" aria-label="Max Plus planner home">
          <span className="brand__mark"><Sparkles size={20} /></span>
          <span>
            <strong>Max Plus</strong>
            <small>Scenario planner</small>
          </span>
        </a>
        <div className="topbar__actions">
          <span className="saved-state">
            <span aria-hidden="true" /> Saved locally
          </span>
          <button
            className="button button--secondary"
            onClick={() => setDrawerOpen(true)}
          >
            <Settings2 size={17} /> Global assumptions
          </button>
          <button className="icon-button" onClick={resetAll} aria-label="Reset all">
            <RefreshCcw size={18} />
          </button>
        </div>
      </header>

      <main id="main">
        <section className="hero">
          <div>
            <span className="eyebrow">
              One seat · one month · no core COGS allocation
            </span>
            <h1>Shape the bundle.<br /><span>See the economics.</span></h1>
          </div>
          <p>
            Stress-test included value, utilization, overage pricing, and the
            upward AIC recovery point with a fully traceable model.
          </p>
        </section>

        <section className="scenario-grid" aria-label="Scenario presets">
          {SCENARIO_ORDER.map((id) => (
            <ScenarioCard
              key={id}
              scenario={scenarios[id]}
              economics={economics[id]}
              selected={id === selectedId}
              onSelect={() => setSelectedId(id)}
            />
          ))}
        </section>

        <div className="workspace-grid">
          <Panel
            title={`${selectedScenario.name} scenario`}
            eyebrow="Selected preset"
            className="editor-panel"
            action={
              <button className="text-button" onClick={resetSelected}>
                <RefreshCcw size={14} /> Reset preset
              </button>
            }
          >
            <div className="editor-section">
              <div className="section-heading">
                <div className="section-icon"><Activity size={18} /></div>
                <div>
                  <h3>Monthly utilization</h3>
                  <p>Inputs may exceed included allowances.</p>
                </div>
              </div>
              <div className="usage-stack">
                <UsageControl
                  id="usage-aic"
                  label="AIC billable allowance credits"
                  value={selectedScenario.usage.aicDeductedCredits}
                  allowance={selectedScenario.aicAllowanceCredits}
                  onChange={(value) => updateUsage("aicDeductedCredits", value)}
                  unit="credits"
                  step={1_000}
                />
                <UsageControl
                  id="usage-actions"
                  label="Actions"
                  value={selectedScenario.usage.actionsMinutes}
                  allowance={selectedScenario.actionsAllowanceMinutes}
                  onChange={(value) => updateUsage("actionsMinutes", value)}
                  unit="min"
                  step={100}
                />
                <UsageControl
                  id="usage-codespaces"
                  label="Codespaces"
                  value={selectedScenario.usage.codespacesMinutes}
                  allowance={selectedScenario.codespacesAllowanceMinutes}
                  onChange={(value) => updateUsage("codespacesMinutes", value)}
                  unit="min"
                  step={60}
                />
                <UsageControl
                  id="usage-mai"
                  label="MAI utilized face value"
                  value={selectedScenario.usage.maiFaceValue}
                  allowance={selectedScenario.maiAllowanceValue}
                  onChange={(value) => updateUsage("maiFaceValue", value)}
                  unit="$"
                  step={10}
                />
              </div>
            </div>

            <div className="editor-section editor-section--assumptions">
              <div className="section-heading">
                <div className="section-icon section-icon--blue">
                  <Calculator size={18} />
                </div>
                <div>
                  <h3>Preset assumptions</h3>
                  <p>Edit bundle value and scenario-specific discounts.</p>
                </div>
              </div>
              <div className="field-grid">
                <NumericField
                  id="seat-price"
                  label="Monthly seat price"
                  value={selectedScenario.seatPrice}
                  onChange={(value) => updateScenarioField("seatPrice", value)}
                  prefix="$"
                />
                <NumericField
                  id="aic-allowance"
                  label="AIC allowance"
                  value={selectedScenario.aicAllowanceCredits}
                  onChange={(value) =>
                    updateScenarioField("aicAllowanceCredits", value)
                  }
                  suffix="credits"
                  step={1_000}
                />
                <NumericField
                  id="actions-allowance"
                  label="Actions allowance"
                  value={selectedScenario.actionsAllowanceMinutes}
                  onChange={(value) =>
                    updateScenarioField("actionsAllowanceMinutes", value)
                  }
                  suffix="min"
                  step={100}
                />
                <NumericField
                  id="codespaces-allowance"
                  label="Codespaces allowance"
                  value={selectedScenario.codespacesAllowanceMinutes}
                  onChange={(value) =>
                    updateScenarioField("codespacesAllowanceMinutes", value)
                  }
                  suffix="min"
                  step={60}
                  hint={`${number(
                    selectedScenario.codespacesAllowanceMinutes / 60,
                    1,
                  )} hours`}
                />
                <NumericField
                  id="mai-allowance"
                  label="MAI allowance"
                  value={selectedScenario.maiAllowanceValue}
                  onChange={(value) =>
                    updateScenarioField("maiAllowanceValue", value)
                  }
                  prefix="$"
                />
                <NumericField
                  id="auto-discount"
                  label="Incremental Auto discount"
                  value={selectedScenario.autoDiscount * 100}
                  onChange={(value) =>
                    updateScenarioField("autoDiscount", value / 100)
                  }
                  suffix="%"
                  max={99}
                />
              </div>
              <div className="tier-fields">
                <h4>AIC overage discount by progressive tranche</h4>
                {selectedScenario.tierDiscounts.map((discount, index) => (
                  <NumericField
                    key={index}
                    id={`tier-discount-${index}`}
                    label={
                      index === 0
                        ? `First ${money(globals.aicTierThreshold1)}`
                        : index === 1
                          ? `Next ${money(
                              globals.aicTierThreshold2 -
                                globals.aicTierThreshold1,
                            )}`
                          : `Above ${money(globals.aicTierThreshold2)}`
                    }
                    value={discount * 100}
                    onChange={(value) => {
                      const tierDiscounts = [
                        ...selectedScenario.tierDiscounts,
                      ] as [number, number, number];
                      tierDiscounts[index] = value / 100;
                      updateScenarioField("tierDiscounts", tierDiscounts);
                    }}
                    suffix="%"
                    max={100}
                  />
                ))}
              </div>
            </div>
          </Panel>

          <aside className="insight-column">
            <Panel
              title="Current economics"
              eyebrow={`${selectedScenario.name} · current usage`}
              className="economics-panel"
            >
              <div className="headline-metrics">
                <Metric label="Gross margin" value={percent(selectedEconomics.gm)} />
                <Metric label="Gross profit" value={money(selectedEconomics.gp)} />
              </div>
              <div className="economics-strip">
                <Metric label="Revenue" value={money(selectedEconomics.revenue)} />
                <span className="operator">−</span>
                <Metric label="COGS" value={money(selectedEconomics.cogs)} />
                <span className="operator">=</span>
                <Metric label="GP" value={money(selectedEconomics.gp)} />
              </div>
              <div className="factor-callout">
                <span>Billable factor</span>
                <strong>{percent(selectedEconomics.billableFactor, 2)}</strong>
                <small>
                  1 − {percent(globals.autoModeShare, 0)} Auto share ×{" "}
                  {percent(selectedScenario.autoDiscount, 0)} discount
                </small>
              </div>
            </Panel>

            <Panel
              title="Upward recovery"
              eyebrow="AIC break-even"
              className="recovery-panel"
            >
              <p className="panel-intro">
                Holds Actions, Codespaces, and MAI usage fixed. Starts at the
                end of included AIC and solves progressive overage GP until the
                cumulative deficit returns to zero.
              </p>
              <div className="deficit-row">
                <span>GP at included AIC exhaustion</span>
                <strong>{money(selectedEconomics.recovery.gpAtAllowance)}</strong>
              </div>
              <RecoveryDetails recovery={selectedEconomics.recovery} />
            </Panel>
          </aside>
        </div>

        <section className="visual-grid">
          <Panel
            title="Cumulative GP vs. underlying AIC"
            eyebrow="J-curve"
            className="chart-panel chart-panel--wide"
            action={
              <div className="chart-legend">
                <span><i className="legend-line" />Cumulative GP</span>
                <span><i className="legend-dot" />Upward recovery</span>
              </div>
            }
          >
            <div className="chart-copy">
              Only the post-allowance upward recovery is featured as
              break-even. Any earlier downward zero crossing is intentionally
              unlabeled.
            </div>
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={jCurve}
                  margin={{ top: 18, right: 22, bottom: 8, left: 8 }}
                >
                  <CartesianGrid stroke="#E8E7ED" strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey="underlyingCredits"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    tickFormatter={compact}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={42}
                    label={{
                      value: "Underlying AIC credits",
                      position: "insideBottom",
                      offset: -4,
                      fill: "#6E6A78",
                      fontSize: 12,
                    }}
                  />
                  <YAxis
                    tickFormatter={(value) => money(value)}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(value: number) => [money(value), "Cumulative GP"]}
                    labelFormatter={(value) =>
                      `${number(Number(value))} underlying credits`
                    }
                    contentStyle={{
                      border: "1px solid #E2E0E9",
                      borderRadius: 12,
                      boxShadow: "0 12px 32px rgba(35, 31, 48, .12)",
                    }}
                  />
                  <ReferenceLine y={0} stroke="#9792A3" strokeDasharray="4 4" />
                  <ReferenceLine
                    x={allowanceUnderlying}
                    stroke="#49CCF9"
                    strokeDasharray="4 4"
                    label={{
                      value: "Included AIC ends",
                      fill: "#167B9E",
                      fontSize: 11,
                      position: "insideTopLeft",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="gp"
                    stroke="#7B68EE"
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 5, fill: "#7B68EE" }}
                  />
                  {recovered && (
                    <ReferenceDot
                      x={recovered.totalUnderlyingCredits}
                      y={0}
                      r={7}
                      fill="#FD71AF"
                      stroke="#FFFFFF"
                      strokeWidth={3}
                      label={{
                        value: "Recovery",
                        position: "top",
                        fill: "#A92D68",
                        fontSize: 12,
                      }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Revenue & COGS"
            eyebrow="Contribution"
            className="chart-panel"
          >
            <div className="chart-copy">
              Seat plus total overage revenue alongside modeled COGS by
              service at the selected usage.
            </div>
            <div
              className="chart-wrap"
              role="img"
              aria-label={`${selectedScenario.name} scenario: ${money(
                contributionData[0].seatRevenue +
                  contributionData[0].overageRevenue,
                2,
              )} total revenue, including ${money(
                contributionData[0].overageRevenue,
                2,
              )} overage revenue; ${money(
                contributionData[1].aicCogs,
                2,
              )} AIC COGS; ${money(
                contributionData[2].actionsCogs,
                2,
              )} Actions COGS; ${money(
                contributionData[3].codespacesCogs,
                2,
              )} Codespaces COGS; and ${money(
                contributionData[4].maiCogs,
                2,
              )} MAI COGS.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={contributionData}
                  margin={{ top: 18, right: 8, bottom: 0, left: 0 }}
                  barCategoryGap="28%"
                  barGap={12}
                  accessibilityLayer
                >
                  <CartesianGrid stroke="#E8E7ED" strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "#6E6A78", fontSize: 10 }}
                  />
                  <YAxis
                    tickFormatter={(value) => money(value)}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      money(value, 2),
                      name,
                    ]}
                    contentStyle={{
                      border: "1px solid #E2E0E9",
                      borderRadius: 12,
                    }}
                  />
                  <Legend
                    formatter={(value) => value}
                  />
                  <Bar
                    dataKey="seatRevenue"
                    name="Seat revenue"
                    stackId="value"
                    fill="#7B68EE"
                    radius={revenueBaseRadius}
                  />
                  <Bar
                    dataKey="overageRevenue"
                    name="Overage revenue"
                    stackId="value"
                    fill="#49CCF9"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="aicCogs"
                    name="AIC COGS"
                    stackId="value"
                    fill="#FD71AF"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="actionsCogs"
                    name="Actions COGS"
                    stackId="value"
                    fill="#79D9B9"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="codespacesCogs"
                    name="Codespaces COGS"
                    stackId="value"
                    fill="#FFB08E"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="maiCogs"
                    name="MAI COGS"
                    stackId="value"
                    fill="#9D8FF4"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </section>

        <Panel
          title="Calculation audit"
          eyebrow="Trace every dollar"
          className="audit-panel"
          action={
            <span className="audit-note">
              <Info size={14} /> No core Copilot COGS allocated
            </span>
          }
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Modeled usage</th>
                  <th>Included</th>
                  <th>Overage</th>
                  <th>Revenue</th>
                  <th>COGS</th>
                  <th>Contribution GP</th>
                </tr>
              </thead>
              <tbody>
                {selectedEconomics.contributions.map((line) => {
                  const isAic = line.key === "aic";
                  const isSeat = line.key === "seat";
                  const unit = isAic ? " credits" : line.key === "mai" ? "" : " min";
                  return (
                    <tr key={line.key}>
                      <th>
                        <span className={`row-dot row-dot--${line.key}`} />
                        {line.label}
                      </th>
                      <td>
                        {isSeat
                          ? "1 seat"
                          : line.key === "mai"
                            ? money(line.usage)
                            : `${number(line.usage)}${unit}`}
                      </td>
                      <td>
                        {isSeat
                          ? "Seat revenue"
                          : line.key === "mai"
                            ? money(line.included)
                            : `${number(line.included)}${unit}`}
                      </td>
                      <td>
                        {isSeat
                          ? "—"
                          : line.key === "mai"
                            ? money(line.overage)
                            : `${number(line.overage)}${unit}`}
                      </td>
                      <td>{money(line.revenue, 2)}</td>
                      <td>{money(line.cogs, 2)}</td>
                      <td className={line.gp < 0 ? "negative" : "positive"}>
                        {money(line.gp, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td colSpan={3}>One seat · one month</td>
                  <td>{money(selectedEconomics.revenue, 2)}</td>
                  <td>{money(selectedEconomics.cogs, 2)}</td>
                  <td className={selectedEconomics.gp < 0 ? "negative" : "positive"}>
                    {money(selectedEconomics.gp, 2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="formula-strip">
            <div>
              <span>Underlying AIC</span>
              <strong>
                {number(selectedScenario.usage.aicDeductedCredits)} ÷{" "}
                {percent(selectedEconomics.billableFactor, 2)} ={" "}
                {number(selectedEconomics.underlyingAicCredits)}
              </strong>
            </div>
            <div>
              <span>AIC COGS</span>
              <strong>
                {number(selectedEconomics.underlyingAicCredits)} ×{" "}
                {money(globals.aicListValuePerCredit, 3)} ×{" "}
                {percent(1 - globals.supplierDiscount, 0)} ={" "}
                {money(
                  selectedEconomics.underlyingAicCredits *
                    globals.aicListValuePerCredit *
                    (1 - globals.supplierDiscount),
                  2,
                )}
              </strong>
            </div>
            <div>
              <span>Gross AIC overage</span>
              <strong>
                {number(selectedEconomics.underlyingAicOverageCredits)} ×{" "}
                {money(globals.aicListValuePerCredit, 3)} ={" "}
                {money(selectedEconomics.grossAicOverageValue, 2)}
              </strong>
            </div>
          </div>

          <div className="tranche-audit">
            <h3>Progressive AIC overage tranches</h3>
            <div className="tranche-grid">
              {selectedEconomics.aicTranches.map((tranche, index) => (
                <div className="tranche-card" key={tranche.label}>
                  <span>Tier {index + 1} · {tranche.label}</span>
                  <strong>{money(tranche.grossValue, 2)} gross</strong>
                  <dl>
                    <div>
                      <dt>Discount</dt>
                      <dd>{percent(tranche.discount, 0)}</dd>
                    </div>
                    <div>
                      <dt>Revenue</dt>
                      <dd>{money(tranche.revenue, 2)}</dd>
                    </div>
                    <div>
                      <dt>COGS</dt>
                      <dd>{money(tranche.cogs, 2)}</dd>
                    </div>
                    <div>
                      <dt>GP</dt>
                      <dd>{money(tranche.gp, 2)}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </main>

      <footer>
        <span><Gauge size={15} /> Max Plus economics model</span>
        <span>Assumptions persist in this browser only.</span>
        <span><BarChart3 size={15} /> Values shown per seat per month</span>
      </footer>

      <AssumptionsDrawer
        open={drawerOpen}
        globals={globals}
        onChange={updateGlobal}
        onReset={() => setGlobals(cloneDefaultGlobals())}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}

export default App;
