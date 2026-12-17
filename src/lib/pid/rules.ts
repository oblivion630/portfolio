/**
 * P&ID Generator — control philosophy rules.
 *
 * This file is the single source of truth for the engineering logic. The layout engine
 * (layout.ts) only draws an item when its rule applies to a unit, the click-to-inspect
 * panel shows each rule's "why", and the Control Philosophy table on the page is rendered
 * straight from RULES. Change a rule here and all three update together.
 */

export type UnitType =
    | 'tank' | 'pump' | 'reactor' | 'hx' | 'filter' | 'blower'
    | 'separator' | 'column' | 'absorber' | 'mixer' | 'crystallizer' | 'evaporator'
    | 'compressor' | 'centrifuge' | 'thickener' | 'cyclone' | 'dryer';

export type OptionValue = boolean | string;
export type Options = Record<string, OptionValue>;

/** One piece of equipment the user has added to the process. */
export interface UnitSpec {
    id: string;
    type: UnitType;
    service: string;   // plain-language service description, e.g. "Feed tank"
    options: Options;
    /** When set, this unit starts a new branch fed from that earlier unit; the units after it continue the branch. */
    branchFrom?: string;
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
export interface UnitTypeDef {
    label: string;
    prefix: string;
    series: number;
    service: string;
    category: 'Storage & mixing' | 'Fluid handling' | 'Reaction' | 'Heat transfer' | 'Separation' | 'Solids';
    keywords: string;   // extra words the unit search matches on
    options: OptionDef[];
}

/** Which outlet carries on to the next unit, for equipment with two product streams. */
const continueWith = (a: [string, string], b: [string, string]): OptionDef =>
    ({ key: 'continue', label: 'Continue with', kind: 'choice', choices: [{ value: a[0], label: a[1] }, { value: b[0], label: b[1] }] });

export const UNIT_TYPES: Record<UnitType, UnitTypeDef> = {
    tank: { label: 'Tank', prefix: 'TK', series: 100, service: 'Storage tank', category: 'Storage & mixing', keywords: 'storage vessel buffer surge atmospheric holding', options: [] },
    pump: {
        label: 'Pump', prefix: 'P', series: 200, service: 'Transfer pump', category: 'Fluid handling', keywords: 'centrifugal transfer feed liquid',
        options: [{ key: 'flowControl', label: 'Flow control', kind: 'toggle' }],
    },
    reactor: {
        label: 'Reactor (CSTR)', prefix: 'R', series: 300, service: 'CSTR', category: 'Reaction', keywords: 'stirred tank reactor jacketed bioleach leach bioreactor fermenter',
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
        label: 'Heat exchanger', prefix: 'E', series: 400, service: 'Heat exchanger', category: 'Heat transfer', keywords: 'shell and tube cooler heater preheater condenser exchanger',
        options: [
            { key: 'utility', label: 'Duty', kind: 'choice', choices: [{ value: 'cooling', label: 'Cooling' }, { value: 'heating', label: 'Heating' }] },
            { key: 'thermalRelief', label: 'Thermal relief', kind: 'toggle' },
        ],
    },
    filter: { label: 'Filter', prefix: 'F', series: 500, service: 'Strainer / filter', category: 'Separation', keywords: 'strainer cartridge filtration', options: [] },
    blower: { label: 'Air blower', prefix: 'B', series: 600, service: 'Air blower', category: 'Fluid handling', keywords: 'fan aeration air supply', options: [] },
    separator: {
        label: 'Two-phase separator', prefix: 'V', series: 700, service: 'Flash drum', category: 'Separation',
        keywords: 'flash drum knock-out ko drum vapor liquid separator gas liquid vessel',
        options: [continueWith(['liquid', 'Liquid'], ['vapour', 'Vapour'])],
    },
    column: {
        label: 'Distillation column', prefix: 'C', series: 800, service: 'Distillation column', category: 'Separation',
        keywords: 'distillation tower fractionator fractionation still rectifier stripper reboiler condenser reflux',
        options: [continueWith(['bottoms', 'Bottoms'], ['distillate', 'Distillate'])],
    },
    absorber: {
        label: 'Absorber / scrubber', prefix: 'AB', series: 900, service: 'Gas absorber', category: 'Separation',
        keywords: 'absorption scrubber packed column gas cleaning amine wash tower',
        options: [{ key: 'analyte', label: 'Outlet gas analyzer', kind: 'text', placeholder: 'e.g. CO₂' }],
    },
    mixer: { label: 'Mixing tank', prefix: 'MX', series: 1000, service: 'Mixing tank', category: 'Storage & mixing', keywords: 'agitated tank blend blending makeup make-up mixer', options: [] },
    crystallizer: {
        label: 'Crystallizer', prefix: 'CR', series: 1100, service: 'Cooling crystallizer', category: 'Solids',
        keywords: 'crystallization crystallise crystallize precipitation precipitator',
        options: [
            { key: 'setpoint', label: 'Temperature setpoint', kind: 'text', placeholder: 'e.g. 15 °C' },
            { key: 'density', label: 'Slurry density', kind: 'toggle' },
        ],
    },
    evaporator: {
        label: 'Evaporator', prefix: 'EV', series: 1200, service: 'Evaporator', category: 'Heat transfer',
        keywords: 'concentrator calandria falling film forced circulation boil off concentrate',
        options: [{ key: 'density', label: 'Concentrate density', kind: 'toggle' }],
    },
    compressor: { label: 'Compressor', prefix: 'K', series: 1300, service: 'Gas compressor', category: 'Fluid handling', keywords: 'gas compression centrifugal compressor surge', options: [] },
    centrifuge: {
        label: 'Centrifuge', prefix: 'CF', series: 1400, service: 'Centrifuge', category: 'Solids',
        keywords: 'decanter basket separator solid liquid dewatering',
        options: [continueWith(['liquid', 'Centrate'], ['solids', 'Solids'])],
    },
    thickener: {
        label: 'Thickener / clarifier', prefix: 'TH', series: 1500, service: 'Thickener', category: 'Solids',
        keywords: 'clarifier settler settling tank sedimentation dewatering tailings',
        options: [continueWith(['underflow', 'Underflow'], ['overflow', 'Overflow'])],
    },
    cyclone: {
        label: 'Hydrocyclone', prefix: 'CY', series: 1600, service: 'Hydrocyclone', category: 'Solids',
        keywords: 'cyclone classifier classification cyclone grinding circuit',
        options: [continueWith(['overflow', 'Overflow'], ['underflow', 'Underflow'])],
    },
    dryer: {
        label: 'Rotary dryer', prefix: 'D', series: 1700, service: 'Rotary dryer', category: 'Solids',
        keywords: 'drier drying kiln rotary dryer moisture',
        options: [{ key: 'moisture', label: 'Product moisture analyzer', kind: 'toggle' }],
    },
};

export type RuleId =
    | 'tank.level' | 'tank.vent' | 'tank.isolation'
    | 'pump.isolation' | 'pump.check' | 'pump.pi' | 'pump.flow'
    | 'reactor.agitator' | 'reactor.temperature' | 'reactor.level' | 'reactor.overflow' | 'reactor.pi'
    | 'reactor.pressure' | 'reactor.ph' | 'reactor.do' | 'reactor.orp'
    | 'hx.temperature' | 'hx.ti' | 'hx.relief'
    | 'filter.dp' | 'filter.isolation'
    | 'blower.discharge'
    | 'separator.pressure' | 'separator.level' | 'separator.psv'
    | 'column.pressure' | 'column.drum' | 'column.reflux' | 'column.temperature' | 'column.bottoms' | 'column.dp'
    | 'absorber.solvent' | 'absorber.level' | 'absorber.dp' | 'absorber.analyzer'
    | 'mixer.agitator' | 'mixer.level' | 'mixer.vent' | 'mixer.isolation'
    | 'crystallizer.agitator' | 'crystallizer.temperature' | 'crystallizer.level' | 'crystallizer.density'
    | 'evaporator.pressure' | 'evaporator.steam' | 'evaporator.level' | 'evaporator.density'
    | 'compressor.antisurge' | 'compressor.discharge' | 'compressor.check' | 'compressor.psv' | 'compressor.isolation'
    | 'centrifuge.speed' | 'centrifuge.vibration' | 'centrifuge.isolation'
    | 'thickener.density' | 'thickener.flocculant' | 'thickener.bed' | 'thickener.clarity'
    | 'cyclone.pressure' | 'cyclone.isolation'
    | 'dryer.inlet' | 'dryer.exhaust' | 'dryer.moisture';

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

    // ---- Two-phase separator / flash drum ----
    { id: 'separator.pressure', unit: 'separator', adds: 'PT → PIC → PV on the vapour outlet',
        why: 'Drum pressure sets the flash conditions (how much vaporises) and keeps flow to downstream units steady. It is held by releasing vapour.' },
    { id: 'separator.level', unit: 'separator', adds: 'LT → LIC → LV on the liquid outlet, with LAH / LAL',
        why: 'Holding a liquid level keeps a seal so gas cannot blow through into the liquid line, and keeps liquid from carrying over into the vapour line.' },
    { id: 'separator.psv', unit: 'separator', adds: 'PSV on the vessel',
        why: 'Protects the drum if the vapour outlet is blocked or the pressure control fails.' },

    // ---- Distillation column ----
    { id: 'column.pressure', unit: 'column', adds: 'PT on the overhead → PIC → PV on the condenser cooling water',
        why: 'Column pressure sets the boiling point on every tray. It is held by changing how fast the overhead vapour is condensed.' },
    { id: 'column.drum', unit: 'column', adds: 'Reflux drum LT → LIC → LV on the distillate draw',
        why: 'Drum level is held by the distillate product rate (material balance control), which leaves reflux free to stay on flow control.' },
    { id: 'column.reflux', unit: 'column', adds: 'Reflux pump with FT → FIC → FV on the reflux line',
        why: 'The reflux rate sets the reflux ratio and so the separation. A steady reflux flow keeps the top composition stable.' },
    { id: 'column.temperature', unit: 'column', adds: 'Tray TT → TIC → TV on the reboiler steam',
        why: 'A sensitive tray temperature is an inferred measure of composition. Adjusting the reboiler duty (boil-up) holds it.' },
    { id: 'column.bottoms', unit: 'column', adds: 'Sump LT → LIC → LV on the bottoms',
        why: 'Sump level is held by the bottoms product rate. It keeps a liquid head for the reboiler and stops it running dry.' },
    { id: 'column.dp', unit: 'column', adds: 'PDI across the column with PDAH',
        why: 'A sharp rise in pressure drop is the first sign of flooding, when liquid backs up and separation collapses.' },

    // ---- Absorber / scrubber ----
    { id: 'absorber.solvent', unit: 'absorber', adds: 'FT → FIC → FV on the lean solvent inlet',
        why: 'The solvent-to-gas ratio sets how much is absorbed. Too little and the gas goes off-spec, too much wastes solvent and regeneration energy.' },
    { id: 'absorber.level', unit: 'absorber', adds: 'LT → LIC → LV on the rich solvent outlet',
        why: 'A liquid seal in the bottom stops gas escaping with the rich solvent.' },
    { id: 'absorber.dp', unit: 'absorber', adds: 'PDI across the packing with PDAH',
        why: 'A rising pressure drop means flooding or fouled packing.' },
    { id: 'absorber.analyzer', unit: 'absorber', adds: 'AT → AI on the outlet gas',
        why: 'Confirms the treated gas meets its specification.' },

    // ---- Mixing tank ----
    { id: 'mixer.agitator', unit: 'mixer', adds: 'Agitator',
        why: 'Blends additions into a uniform batch and keeps any solids suspended.' },
    { id: 'mixer.level', unit: 'mixer', adds: 'LT → LI with LAH / LAL',
        why: 'Shows inventory and warns before overflow, or before the level drops below the impeller (which would splash and vortex).' },
    { id: 'mixer.vent', unit: 'mixer', adds: 'Vent to atmosphere',
        why: 'Prevents vacuum or pressure building up as the level changes.' },
    { id: 'mixer.isolation', unit: 'mixer', adds: 'Manual isolation valve on the outlet',
        why: 'Allows the tank to be isolated for maintenance.' },

    // ---- Crystallizer ----
    { id: 'crystallizer.agitator', unit: 'crystallizer', adds: 'Agitator',
        why: 'Keeps crystals suspended and the slurry uniform, so they grow evenly instead of settling and caking.' },
    { id: 'crystallizer.temperature', unit: 'crystallizer', adds: 'TT → TIC → TV on the coolant, plus TAH',
        why: 'Temperature sets the supersaturation. Controlling the cooling rate controls crystal size: cooling too fast makes fines and crusts on the walls.' },
    { id: 'crystallizer.level', unit: 'crystallizer', adds: 'LT → LIC → LV on the slurry outlet',
        why: 'Level sets the residence time, which is the time crystals have to grow.' },
    { id: 'crystallizer.density', unit: 'crystallizer', when: 'density', adds: 'DT → DI on the slurry',
        why: 'Slurry density tracks the solids content, showing whether crystals are forming as expected.' },

    // ---- Evaporator ----
    { id: 'evaporator.pressure', unit: 'evaporator', adds: 'PT → PIC → PV on the vapour outlet',
        why: 'Pressure sets the boiling temperature. Running under vacuum lowers it, protecting heat-sensitive products.' },
    { id: 'evaporator.steam', unit: 'evaporator', adds: 'FT → FIC → FV on the steam supply',
        why: 'The steam rate sets the heat input, and so the evaporation rate.' },
    { id: 'evaporator.level', unit: 'evaporator', adds: 'LT → LIC → LV on the concentrate outlet',
        why: 'Keeps the heating tubes covered. Dry tubes overheat and scale up.' },
    { id: 'evaporator.density', unit: 'evaporator', when: 'density', adds: 'DT → DI on the concentrate',
        why: 'Concentrate density confirms the product strength; it is often used to trim the steam or product rate.' },

    // ---- Compressor ----
    { id: 'compressor.antisurge', unit: 'compressor', adds: 'FT on the suction → FIC → recycle (anti-surge) valve',
        why: 'Below a minimum flow a centrifugal compressor surges: flow reverses with violent vibration. Recycling discharge gas back to suction keeps the flow above the surge line.' },
    { id: 'compressor.discharge', unit: 'compressor', adds: 'PI and TI on the discharge, with TAH',
        why: 'Compression heats the gas. High discharge temperature damages seals and valves and points to a problem.' },
    { id: 'compressor.check', unit: 'compressor', adds: 'Check valve on the discharge',
        why: 'Stops high-pressure gas flowing back and spinning the compressor in reverse when it trips.' },
    { id: 'compressor.psv', unit: 'compressor', adds: 'PSV on the discharge',
        why: 'A blocked discharge can push pressure past the piping design rating.' },
    { id: 'compressor.isolation', unit: 'compressor', adds: 'Isolation valves on suction and discharge',
        why: 'Lets the compressor be isolated and depressurised for maintenance.' },

    // ---- Centrifuge ----
    { id: 'centrifuge.speed', unit: 'centrifuge', adds: 'ST → SI on the drive',
        why: 'Separation depends on the g-force, which depends on speed.' },
    { id: 'centrifuge.vibration', unit: 'centrifuge', adds: 'VT → VI with VAH',
        why: 'An unbalanced load or worn bearings show up as vibration. The alarm protects the machine before damage.' },
    { id: 'centrifuge.isolation', unit: 'centrifuge', adds: 'Isolation valve on the feed',
        why: 'Stops feed so the centrifuge can be cleaned, balanced or serviced.' },

    // ---- Thickener / clarifier ----
    { id: 'thickener.density', unit: 'thickener', adds: 'Underflow DT → DIC → underflow pump speed',
        why: 'Holds the underflow solids at target and stops the bed building up until it bogs the rake.' },
    { id: 'thickener.flocculant', unit: 'thickener', adds: 'FT → FIC → FV on the flocculant',
        why: 'The flocculant dose sets how fast solids settle and how clear the overflow is. Too much wastes reagent.' },
    { id: 'thickener.bed', unit: 'thickener', adds: 'Bed level LT → LI with LAH',
        why: 'A rising bed means solids may report to the overflow, or the rake may overload.' },
    { id: 'thickener.clarity', unit: 'thickener', adds: 'AT (turbidity) → AI on the overflow',
        why: 'Confirms the overflow is clear enough to reuse or discharge.' },

    // ---- Hydrocyclone ----
    { id: 'cyclone.pressure', unit: 'cyclone', adds: 'PT → PI on the feed, with PAH / PAL',
        why: 'Feed pressure sets the cut size. Low pressure sends coarse particles to the overflow; high pressure wears the cyclone fast.' },
    { id: 'cyclone.isolation', unit: 'cyclone', adds: 'Isolation valve on the feed',
        why: 'Lets one cyclone be taken offline, for example to replace a worn apex, while others in the cluster keep running.' },

    // ---- Rotary dryer ----
    { id: 'dryer.inlet', unit: 'dryer', adds: 'Inlet air TT → TIC → TV on the heater steam',
        why: 'Inlet air temperature sets the drying rate. Too hot can degrade the product or start a fire.' },
    { id: 'dryer.exhaust', unit: 'dryer', adds: 'Exhaust TT → TI with TAH',
        why: 'Exhaust temperature is a good indicator of how dry the product is, and a high alarm warns of overheating or fire.' },
    { id: 'dryer.moisture', unit: 'dryer', when: 'moisture', adds: 'AT (moisture) → AI on the product',
        why: 'Confirms the product meets its moisture specification.' },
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
    options: {
        ...Object.fromEntries(UNIT_TYPES[type].options.filter(o => o.kind === 'choice').map(o => [o.key, o.kind === 'choice' ? o.choices[0].value : ''])),
        ...(type === 'absorber' ? { analyte: 'CO₂' } : {}),
        ...options,
    },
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
    distillation: {
        label: 'Distillation with Feed Preheat',
        build: () => [
            newUnit('tank', 'Feed tank'),
            newUnit('pump', 'Column feed pump', { flowControl: true }),
            newUnit('hx', 'Feed preheater', { utility: 'heating' }),
            newUnit('column', 'Distillation column'),
            newUnit('tank', 'Bottoms product tank'),
        ],
    },
    flashBranch: {
        label: 'Flash Drum with Vapour Compression (branched)',
        build: () => {
            const flash = newUnit('separator', 'Flash drum');
            const compressor = { ...newUnit('compressor', 'Vapour compressor'), branchFrom: flash.id };
            return [
                newUnit('tank', 'Feed tank'),
                newUnit('pump', 'Feed pump', { flowControl: true }),
                newUnit('hx', 'Feed heater', { utility: 'heating' }),
                flash,
                newUnit('tank', 'Liquid product tank'),
                compressor,
                newUnit('hx', 'Aftercooler', { utility: 'cooling' }),
            ];
        },
    },
    crystallization: {
        label: 'Crystallization, Dewatering & Drying',
        build: () => [
            newUnit('mixer', 'Dissolving tank'),
            newUnit('pump', 'Crystallizer feed pump', { flowControl: true }),
            newUnit('crystallizer', 'Cooling crystallizer', { setpoint: '15 °C', density: true }),
            newUnit('centrifuge', 'Crystal centrifuge', { continue: 'solids' }),
            newUnit('dryer', 'Product dryer', { moisture: true }),
        ],
    },
} as const;

/**
 * Unit search: matches the name, tag prefix, category and keywords. Results are ranked so a
 * name that starts with the query comes first, then names containing it, then keyword hits.
 */
export function searchUnits(query: string): UnitType[] {
    const all = Object.keys(UNIT_TYPES) as UnitType[];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const score = (t: UnitType) => {
        const u = UNIT_TYPES[t], name = u.label.toLowerCase();
        if (name.startsWith(q) || u.prefix.toLowerCase() === q) return 0;
        if (name.includes(q)) return 1;
        if (u.keywords.toLowerCase().split(/\s+/).some(k => k.startsWith(q)) || u.keywords.toLowerCase().includes(q)) return 2;
        if (u.category.toLowerCase().includes(q) || u.service.toLowerCase().includes(q)) return 3;
        return 9;
    };
    return all.map(t => [t, score(t)] as const).filter(([, s]) => s < 9).sort((a, b) => a[1] - b[1]).map(([t]) => t);
}
