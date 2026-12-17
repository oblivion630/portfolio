/**
 * P&ID Generator — control philosophy rules.
 *
 * This file is the single source of truth for the engineering logic. The layout engine
 * (layout.ts) only draws an item when its rule applies to a unit, the click-to-inspect
 * panel shows each rule's "why", and the Control Philosophy table on the page is rendered
 * straight from RULES. Change a rule here and all three update together.
 */

export type UnitType = 'tank' | 'pump' | 'reactor' | 'hx' | 'filter' | 'blower';

export type OptionValue = boolean | string;
export type Options = Record<string, OptionValue>;

/** One piece of equipment the user has added to the process. */
export interface UnitSpec {
    id: string;
    type: UnitType;
    service: string;   // plain-language service description, e.g. "Feed tank"
    options: Options;
}

export type OptionDef =
    | { key: string; label: string; kind: 'toggle' }
    | { key: string; label: string; kind: 'choice'; choices: { value: string; label: string }[] }
    | { key: string; label: string; kind: 'text'; placeholder: string };

/**
 * Equipment catalogue. Each type has its own tag prefix and number series
 * (TK-101, P-201, R-301 ...), so loop numbers can match their equipment and still be
 * unique across the drawing (TIC-301 belongs to R-301, TIC-401 belongs to E-401).
 */
export const UNIT_TYPES: Record<UnitType, { label: string; prefix: string; series: number; service: string; options: OptionDef[] }> = {
    tank: { label: 'Tank', prefix: 'TK', series: 100, service: 'Storage tank', options: [] },
    pump: {
        label: 'Pump', prefix: 'P', series: 200, service: 'Transfer pump',
        options: [{ key: 'flowControl', label: 'Flow control', kind: 'toggle' }],
    },
    reactor: {
        label: 'Reactor (CSTR)', prefix: 'R', series: 300, service: 'CSTR',
        options: [
            { key: 'utility', label: 'Temperature duty', kind: 'choice', choices: [{ value: 'cooling', label: 'Cooling' }, { value: 'heating', label: 'Heating' }] },
            { key: 'setpoint', label: 'Temperature setpoint', kind: 'text', placeholder: 'e.g. 28–32 °C' },
            { key: 'overflow', label: 'Gravity overflow outlet', kind: 'toggle' },
            { key: 'pressurized', label: 'Pressurized', kind: 'toggle' },
            { key: 'phControl', label: 'pH control', kind: 'toggle' },
            { key: 'aerated', label: 'Aerated (DO control)', kind: 'toggle' },
            { key: 'orp', label: 'ORP monitoring', kind: 'toggle' },
        ],
    },
    hx: {
        label: 'Heat exchanger', prefix: 'E', series: 400, service: 'Heat exchanger',
        options: [
            { key: 'utility', label: 'Duty', kind: 'choice', choices: [{ value: 'cooling', label: 'Cooling' }, { value: 'heating', label: 'Heating' }] },
            { key: 'thermalRelief', label: 'Thermal relief', kind: 'toggle' },
        ],
    },
    filter: { label: 'Filter', prefix: 'F', series: 500, service: 'Strainer / filter', options: [] },
    blower: { label: 'Air blower', prefix: 'B', series: 600, service: 'Air blower', options: [] },
};

export type RuleId =
    | 'tank.level' | 'tank.vent' | 'tank.isolation'
    | 'pump.isolation' | 'pump.check' | 'pump.pi' | 'pump.flow'
    | 'reactor.agitator' | 'reactor.temperature' | 'reactor.level' | 'reactor.overflow' | 'reactor.pi'
    | 'reactor.pressure' | 'reactor.ph' | 'reactor.do' | 'reactor.orp'
    | 'hx.temperature' | 'hx.ti' | 'hx.relief'
    | 'filter.dp' | 'filter.isolation'
    | 'blower.discharge';

export interface Rule {
    id: RuleId;
    unit: UnitType;
    /** Option key that switches the rule on; "!key" means the rule applies when the option is off. */
    when?: string;
    /** What gets added to the P&ID. */
    adds: string;
    /** The engineering reason, shown when the item is clicked. */
    why: string;
    /** True for rules added beyond the original brief, so the table can flag them. */
    extension?: boolean;
}

export const RULES: Rule[] = [
    // ---- Tank ----
    { id: 'tank.level', unit: 'tank', adds: 'LT → LI with high and low level alarms (LAH / LAL)',
        why: 'Operators need to see inventory and be warned before the tank overflows or the downstream pump runs dry.' },
    { id: 'tank.vent', unit: 'tank', adds: 'Vent to atmosphere',
        why: 'Prevents vacuum or pressure building up as the level rises and falls.' },
    { id: 'tank.isolation', unit: 'tank', adds: 'Manual isolation valve on the outlet',
        why: 'Allows the tank to be isolated for maintenance.' },

    // ---- Pump ----
    { id: 'pump.isolation', unit: 'pump', adds: 'Manual isolation valves on suction and discharge',
        why: 'Lets the pump be removed for maintenance without draining the system.' },
    { id: 'pump.check', unit: 'pump', adds: 'Check valve on the discharge',
        why: 'Prevents backflow and reverse rotation when the pump stops.' },
    { id: 'pump.pi', unit: 'pump', adds: 'PI on the discharge',
        why: 'Confirms the pump is delivering pressure and helps diagnose problems.' },
    { id: 'pump.flow', unit: 'pump', when: 'flowControl', adds: 'FT → FIC → FV control valve on the discharge',
        why: 'The control valve goes on the discharge because throttling the suction would lower suction pressure and risk cavitation (not enough NPSH).' },

    // ---- Reactor (CSTR) ----
    { id: 'reactor.agitator', unit: 'reactor', adds: 'Agitator',
        why: 'Keeps the reactor well mixed so composition and temperature are uniform.' },
    { id: 'reactor.temperature', unit: 'reactor', adds: 'TT → TIC → TV on the utility (jacket) line, plus TAH',
        why: 'Temperature is controlled on the utility side, by changing heat removal or addition, so the process flow is never restricted. The high-temperature alarm warns of a runaway or cooling failure.' },
    { id: 'reactor.level', unit: 'reactor', when: '!overflow', adds: 'LT → LIC → LV on the outlet',
        why: 'In a continuous reactor, level (and therefore residence time) is held by adjusting how much leaves.' },
    { id: 'reactor.overflow', unit: 'reactor', when: 'overflow', extension: true, adds: 'Gravity overflow outlet with LT → LI and LAH (no level control valve)',
        why: 'With a gravity overflow, the overflow nozzle height sets the level, so a control valve would only fight it. A high-level alarm warns if the overflow line blocks.' },
    { id: 'reactor.pi', unit: 'reactor', adds: 'PI on the vessel',
        why: 'Gives operators a local check of vessel pressure.' },
    { id: 'reactor.pressure', unit: 'reactor', when: 'pressurized', adds: 'PT → PIC → PV on the off-gas, plus a PSV routed to a safe location',
        why: 'The pressure loop holds operating pressure by releasing off-gas. The PSV is the independent last line of defence if pressure exceeds the vessel design rating.' },
    { id: 'reactor.ph', unit: 'reactor', when: 'phControl', adds: 'AT (pH) → AIC → acid/base dosing pump speed',
        why: 'Many reactions, including bioleaching, only work in a narrow pH window. The controller trims the dosing pump speed to add just enough reagent.' },
    { id: 'reactor.do', unit: 'reactor', when: 'aerated', adds: 'AT (DO) → AIC → air supply control valve',
        why: 'Biological and oxidation processes need a controlled oxygen supply: too little stalls the reaction, too much wastes blower power.' },
    { id: 'reactor.orp', unit: 'reactor', when: 'orp', adds: 'AT (ORP) → AI',
        why: 'ORP shows the oxidation conditions in the reactor. It is usually monitored rather than directly controlled.' },

    // ---- Heat exchanger ----
    { id: 'hx.temperature', unit: 'hx', adds: 'TT on the process outlet → TIC → TV on the utility inlet',
        why: 'The process outlet temperature is the target. Adjusting the utility flow changes the heat duty without restricting the process.' },
    { id: 'hx.ti', unit: 'hx', adds: 'TI on the process inlet and outlet',
        why: 'Lets operators check the approach temperature and spot fouling.' },
    { id: 'hx.relief', unit: 'hx', when: 'thermalRelief', adds: 'PSV on the utility side',
        why: 'Liquid trapped between closed valves expands when heated and can overpressure the exchanger.' },

    // ---- Filter ----
    { id: 'filter.dp', unit: 'filter', adds: 'PDI across the filter with a high alarm (PDAH)',
        why: 'A rising pressure drop means the filter is clogging and needs cleaning.' },
    { id: 'filter.isolation', unit: 'filter', adds: 'Isolation valves upstream and downstream, plus a drain',
        why: 'Allows the filter to be changed or cleaned without shutting down the whole line.' },

    // ---- Air blower ----
    { id: 'blower.discharge', unit: 'blower', adds: 'FI on the discharge, isolation valve and check valve',
        why: 'Confirms air is being delivered and prevents backflow into the blower.' },
];

export const RULE_BY_ID = Object.fromEntries(RULES.map(r => [r.id, r])) as Record<RuleId, Rule>;

/** Does this rule apply to this unit, given the unit's options? */
export function ruleApplies(id: RuleId, unit: UnitSpec): boolean {
    const rule = RULE_BY_ID[id];
    if (rule.unit !== unit.type) return false;
    if (!rule.when) return true;
    return rule.when.startsWith('!') ? !unit.options[rule.when.slice(1)] : !!unit.options[rule.when];
}

// ---------------------------------------------------------------------------
// Tagging (ISA 5.1)
// ---------------------------------------------------------------------------

/** Analyzer loops on one reactor share its loop number, so a suffix tells them apart. */
export const ANALYZERS = {
    ph: { suffix: 'A', label: 'pH' },
    do: { suffix: 'B', label: 'DO' },
    orp: { suffix: 'C', label: 'ORP' },
} as const;

/**
 * Equipment tags: each type counts up within its own series, in flow order.
 * Returns the tag and the number used as the loop number for that unit's instruments.
 */
export function equipmentTags(units: UnitSpec[]) {
    const counts: Partial<Record<UnitType, number>> = {};
    const tags: Record<string, { tag: string; number: number }> = {};
    for (const u of units) {
        const n = (counts[u.type] = (counts[u.type] ?? 0) + 1);
        const { prefix, series } = UNIT_TYPES[u.type];
        tags[u.id] = { tag: `${prefix}-${series + n}`, number: series + n };
    }
    return tags;
}

/** Instrument tag: function letters + loop number (+ optional suffix), e.g. "TIC-301", "AIC-301A". */
export const instrumentTag = (letters: string, loop: number, suffix = '') => `${letters}-${loop}${suffix}`;

// ---------------------------------------------------------------------------
// Example processes
// ---------------------------------------------------------------------------

let nextId = 0;
export const newUnit = (type: UnitType, service?: string, options: Options = {}): UnitSpec => ({
    id: `u${++nextId}`,
    type,
    service: service ?? UNIT_TYPES[type].service,
    options: type === 'reactor' || type === 'hx' ? { utility: 'cooling', ...options } : options,
});

export const PRESETS = {
    jacketed: {
        label: 'Jacketed Reactor with Heat Exchanger',
        build: () => [
            newUnit('tank', 'Feed tank'),
            newUnit('pump', 'Reactor feed pump', { flowControl: true }),
            newUnit('reactor', 'Jacketed CSTR', { utility: 'cooling' }),
            newUnit('hx', 'Product cooler', { utility: 'cooling' }),
            newUnit('tank', 'Product tank'),
        ],
    },
    bioleach: {
        label: '5-Stage Continuous Bioleaching Circuit',
        build: () => [
            newUnit('tank', 'Stock tank'),
            newUnit('pump', 'Leach feed pump', { flowControl: true }),
            ...[1, 2, 3, 4, 5].map(stage => newUnit('reactor', `Bioleach reactor, stage ${stage}`, {
                utility: 'cooling', setpoint: '28–32 °C', overflow: true, phControl: true, aerated: true, orp: true,
            })),
            newUnit('blower', 'Aeration blower'),
            newUnit('tank', 'Product tank'),
        ],
    },
} as const;
