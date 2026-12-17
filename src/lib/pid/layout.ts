/**
 * P&ID Generator — layout engine.
 *
 * Turns the user's unit list into drawing primitives (lines, valves, instrument bubbles,
 * equipment, text) with absolute coordinates. Rendering to SVG happens separately in
 * PidDiagram.tsx, so this file is pure geometry plus the rule checks.
 *
 * How it works:
 *  1. Equipment is numbered and each unit is laid out left to right as a "module", a
 *     fixed template with its own width, an inlet point and an outlet point.
 *  2. A module only draws an instrument, valve or loop when ruleApplies() says so.
 *  3. Modules are joined with orthogonal process lines (horizontal, vertical, horizontal)
 *     in the gap between them.
 *  4. The drawing has horizontal bands so things don't collide:
 *        air header (top) → process equipment (middle) → utilities (bottom) →
 *        equipment labels → legend and title block.
 */

import {
    UnitSpec, UnitType, RuleId, RULE_BY_ID, ruleApplies, equipmentTags, instrumentTag, ANALYZERS, UNIT_TYPES,
} from './rules';

// ---------------------------------------------------------------------------
// Primitives produced by the layout and consumed by the renderer
// ---------------------------------------------------------------------------

export type Pt = [number, number];
export type LineKind = 'process' | 'chemical' | 'utility' | 'signal' | 'impulse';

export type Primitive =
    | { kind: 'line'; line: LineKind; points: Pt[]; arrow?: boolean }
    | { kind: 'instrument'; x: number; y: number; letters: string; loop: string; dcs: boolean; detail: string }
    | { kind: 'valve'; valve: 'gate' | 'control' | 'check'; x: number; y: number; vertical?: boolean; detail: string }
    | { kind: 'psv'; x: number; y: number; flip?: boolean; detail: string }
    | { kind: 'equipment'; equipment: UnitType | 'dosingPump' | 'condenser' | 'refluxDrum' | 'reboiler' | 'heater'; x: number; y: number; w: number; h: number; detail: string; flags?: Record<string, boolean> }
    | { kind: 'hop'; x: number; y: number; line: LineKind; under: LineKind }
    | { kind: 'text'; x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' | 'end'; weight?: 'bold' | 'normal'; tone?: 'ink' | 'muted' | 'alarm' | 'accent'; detail?: string };

/** What the side panel shows when an item is clicked. */
export interface Detail {
    tag: string;      // e.g. "TIC-301"
    name: string;     // e.g. "Temperature indicating controller"
    what: string;     // what the item does in this process
    ruleId: RuleId;   // links to the "why" in rules.ts
    unitTag: string;  // equipment it belongs to
}

export interface Diagram {
    width: number;
    height: number;
    footerY: number;   // top of the legend and title block
    prims: Primitive[];
    details: Record<string, Detail>;
    warnings: string[];
}

// ---------------------------------------------------------------------------
// Drawing bands and spacing (drawing units ≈ px at 100% zoom)
// ---------------------------------------------------------------------------

const HEADER_Y = 60;          // air header
const UTIL_SUPPLY_Y = 505;    // utility supply lines
const UTIL_RETURN_Y = 530;    // utility return lines
const EQ_LABEL_Y = 578;       // equipment tag row
const FOOTER_Y = 625;         // legend and title block
const HEIGHT = 790;
const GAP = 60;               // space between modules, used for line routing

/** Small helper that collects primitives and details while a layout runs. */
class Sheet {
    prims: Primitive[] = [];
    details: Record<string, Detail> = {};

    line(line: LineKind, points: Pt[], arrow = false) { this.prims.push({ kind: 'line', line, points, arrow }); }
    text(x: number, y: number, text: string, opts: Partial<Extract<Primitive, { kind: 'text' }>> = {}) {
        this.prims.push({ kind: 'text', x, y, text, ...opts });
    }
    detail(id: string, d: Detail) { this.details[id] = d; return id; }

    /** Instrument bubble. dcs = shared display / control room (bubble with a horizontal line). */
    instrument(id: string, x: number, y: number, letters: string, loop: string, dcs: boolean, d: Omit<Detail, 'tag'>) {
        this.prims.push({ kind: 'instrument', x, y, letters, loop, dcs, detail: this.detail(id, { tag: `${letters}-${loop}`, ...d }) });
    }
    valve(id: string, valve: 'gate' | 'control' | 'check', x: number, y: number, d: Detail, vertical = false) {
        this.prims.push({ kind: 'valve', valve, x, y, vertical, detail: this.detail(id, d) });
    }
}

const R_BUBBLE = 17;  // instrument bubble radius

/** What each module template returns so the next module can connect to it. */
interface Module { width: number; inY: number; outY: number; eqX: number; airDrop?: number }

interface Ctx {
    sheet: Sheet;
    unit: UnitSpec;
    tag: string;        // equipment tag, e.g. "R-301"
    loop: number;       // loop number, e.g. 301
    x0: number;         // module left edge
    dosingTag?: string; // tag for this reactor's dosing pump
    /** A branch takes this unit's second product stream; where that stream ends once drawn. */
    secondary?: { taken: boolean; end?: Pt };
}

const has = (c: Ctx, id: RuleId) => ruleApplies(id, c.unit);
const utilityLabels = (u: UnitSpec) => u.options.utility === 'heating' ? ['HMS', 'HMR', 'heating medium'] : ['CWS', 'CWR', 'cooling water'];

// ---------------------------------------------------------------------------
// Module templates
// ---------------------------------------------------------------------------

function tankModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 250, cx = x0 + 110;
    // A mixing tank is the same vessel with an agitator and its own rule set
    const mixer = unit.type === 'mixer';
    const rule = (k: 'level' | 'vent' | 'isolation') => (mixer ? `mixer.${k}` : `tank.${k}`) as RuleId;
    s.prims.push({ kind: 'equipment', equipment: 'tank', x: x0 + 60, y: 180, w: 100, h: 220, flags: { agitated: mixer },
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: mixer ? 'Agitated atmospheric tank for blending or make-up.' : 'Atmospheric storage tank that buffers flow between process steps.', ruleId: rule('level'), unitTag: tag }) });
    if (mixer) s.prims.push({ kind: 'text', x: cx, y: 165, text: 'M', size: 9, anchor: 'middle', weight: 'bold',
        detail: s.detail(`${unit.id}:agitator`, { tag: `${tag} agitator`, name: 'Agitator', what: 'Motor-driven impeller that blends the tank contents.', ruleId: 'mixer.agitator', unitTag: tag }) });

    s.line('process', [[x0, 155], [x0 + 85, 155], [x0 + 85, 180]], true);             // inlet into the roof

    // Vent to atmosphere (gooseneck on the roof)
    s.line('utility', [[x0 + 135, 180], [x0 + 135, 146]]);
    s.prims.push({ kind: 'text', x: x0 + 135, y: 136, text: 'VENT', size: 9, anchor: 'middle', tone: 'muted',
        detail: s.detail(`${unit.id}:vent`, { tag: 'Vent', name: 'Atmospheric vent', what: `Open vent on the roof of ${tag}.`, ruleId: rule('vent'), unitTag: tag }) });

    // Outlet with manual isolation valve
    s.line('process', [[cx, 400], [cx, 440], [x0 + W, 440]]);
    s.valve(`${unit.id}:hv`, 'gate', x0 + 180, 440, { tag: 'Isolation valve', name: 'Manual isolation valve', what: `Hand valve on the ${tag} outlet.`, ruleId: rule('isolation'), unitTag: tag });

    // Level: transmitter on the shell, indicator with alarms in the control room
    s.line('impulse', [[x0 + 160, 330], [x0 + 200 - R_BUBBLE, 330]]);
    s.instrument(`${unit.id}:lt`, x0 + 200, 330, 'LT', `${loop}`, false, { name: 'Level transmitter', what: `Measures the liquid level in ${tag}.`, ruleId: rule('level'), unitTag: tag });
    s.line('signal', [[x0 + 200, 330 - R_BUBBLE], [x0 + 200, 265 + R_BUBBLE]]);
    s.instrument(`${unit.id}:li`, x0 + 200, 265, 'LI', `${loop}`, true, { name: 'Level indicator', what: `Shows ${tag} level in the control room and raises the high and low alarms.`, ruleId: rule('level'), unitTag: tag });
    alarm(s, `${unit.id}:lah`, x0 + 200, 229, instrumentTag('LAH', loop), 'High level alarm', `Warns before ${tag} overflows.`, rule('level'), tag);
    alarm(s, `${unit.id}:lal`, x0 + 200, 242, instrumentTag('LAL', loop), 'Low level alarm', mixer ? `Warns before the level drops below the impeller.` : `Warns before the downstream pump runs dry.`, rule('level'), tag);

    return { width: W, inY: 155, outY: 440, eqX: cx };
}

function pumpModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const flow = has(c, 'pump.flow');
    const W = flow ? 360 : 250, px = x0 + 90;
    const iso = (id: string, x: number, y: number, side: string) =>
        s.valve(id, 'gate', x, y, { tag: 'Isolation valve', name: `Manual ${side} isolation valve`, what: `Isolates the ${side} of ${tag}.`, ruleId: 'pump.isolation', unitTag: tag });

    s.line('process', [[x0, 440], [px - 20, 440]], true);                                   // suction
    iso(`${unit.id}:hvs`, x0 + 35, 440, 'suction');
    s.prims.push({ kind: 'equipment', equipment: 'pump', x: px - 20, y: 420, w: 40, h: 40,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Centrifugal pump that moves liquid to the next unit.', ruleId: 'pump.isolation', unitTag: tag }) });
    s.line('process', [[px, 420], [px, 370], [x0 + W, 370]]);                               // discharge

    s.line('impulse', [[x0 + 118, 370], [x0 + 118, 330 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pi`, x0 + 118, 330, 'PI', `${loop}`, false, { name: 'Pressure indicator (gauge)', what: `Local discharge pressure gauge on ${tag}.`, ruleId: 'pump.pi', unitTag: tag });
    s.valve(`${unit.id}:check`, 'check', x0 + 155, 370, { tag: 'Check valve', name: 'Check (non-return) valve', what: `Stops reverse flow through ${tag} when it stops.`, ruleId: 'pump.check', unitTag: tag });
    iso(`${unit.id}:hvd`, x0 + 200, 370, 'discharge');

    if (flow) {
        s.line('impulse', [[x0 + 245, 370], [x0 + 245, 330 + R_BUBBLE]]);
        s.instrument(`${unit.id}:ft`, x0 + 245, 330, 'FT', `${loop}`, false, { name: 'Flow transmitter', what: `Measures the flow delivered by ${tag}.`, ruleId: 'pump.flow', unitTag: tag });
        s.line('signal', [[x0 + 245, 330 - R_BUBBLE], [x0 + 245, 270], [x0 + 285 - R_BUBBLE, 270]]);
        s.instrument(`${unit.id}:fic`, x0 + 285, 270, 'FIC', `${loop}`, true, { name: 'Flow indicating controller', what: `Compares measured flow to the setpoint and positions FV-${loop}.`, ruleId: 'pump.flow', unitTag: tag });
        s.line('signal', [[x0 + 285 + R_BUBBLE, 270], [x0 + 320, 270], [x0 + 320, 370 - 21]]);
        s.valve(`${unit.id}:fv`, 'control', x0 + 320, 370, { tag: instrumentTag('FV', loop), name: 'Flow control valve', what: `Throttles the ${tag} discharge to hold the flow setpoint.`, ruleId: 'pump.flow', unitTag: tag });
    }
    return { width: W, inY: 440, outY: 370, eqX: px };
}

function reactorModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const overflow = has(c, 'reactor.overflow');
    const pressure = has(c, 'reactor.pressure'), ph = has(c, 'reactor.ph'), aerated = has(c, 'reactor.do'), orp = has(c, 'reactor.orp');
    const needsLanes = ph || aerated || pressure;
    const W = needsLanes ? 480 : 430;
    const VX = x0 + 110, VW = 140, VTOP = 190, VBOT = 430, cx = VX + VW / 2, wall = VX + VW;
    const xf = x0 + 290, xc = x0 + 350;              // field and controller instrument columns
    const [sup, ret, medium] = utilityLabels(unit);

    s.prims.push({ kind: 'equipment', equipment: 'reactor', x: VX, y: VTOP, w: VW, h: VBOT - VTOP,
        flags: { sparger: aerated },
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: `Jacketed, continuously stirred tank reactor (${medium} in the jacket).`, ruleId: 'reactor.agitator', unitTag: tag }) });
    // Clickable agitator motor sits on the vessel's top head
    s.prims.push({ kind: 'text', x: cx, y: VTOP - 15, text: 'M', size: 9, anchor: 'middle', weight: 'bold', tone: 'ink',
        detail: s.detail(`${unit.id}:agitator`, { tag: `${tag} agitator`, name: 'Agitator', what: 'Motor-driven impeller that mixes the reactor contents.', ruleId: 'reactor.agitator', unitTag: tag }) });

    s.line('process', [[x0, 155], [VX + 10, 155], [VX + 10, VTOP]], true);                   // feed into the top

    // --- Temperature loop on the utility (jacket) side ---
    s.line('utility', [[x0 + 10, UTIL_SUPPLY_Y], [VX + 8, UTIL_SUPPLY_Y], [VX + 8, VBOT - 8]], true);
    s.text(x0 + 10, UTIL_SUPPLY_Y - 8, sup, { size: 9, tone: 'muted' });
    s.line('utility', [[wall - 8, VBOT - 8], [wall - 8, UTIL_RETURN_Y], [x0 + W - 10, UTIL_RETURN_Y]], true);
    s.text(x0 + W - 10, UTIL_RETURN_Y - 8, ret, { size: 9, anchor: 'end', tone: 'muted' });
    s.line('impulse', [[VX - 8, 345], [x0 + 70 + R_BUBBLE, 345]]);
    s.instrument(`${unit.id}:tt`, x0 + 70, 345, 'TT', `${loop}`, false, { name: 'Temperature transmitter', what: `Measures the temperature inside ${tag}.`, ruleId: 'reactor.temperature', unitTag: tag });
    s.line('signal', [[x0 + 70, 345 - R_BUBBLE], [x0 + 70, 280], [x0 + 40 + R_BUBBLE, 280]]);
    s.instrument(`${unit.id}:tic`, x0 + 40, 280, 'TIC', `${loop}`, true, { name: 'Temperature indicating controller',
        what: `Holds ${tag} at ${unit.options.setpoint || 'its setpoint'} by positioning TV-${loop} on the ${medium} supply.`, ruleId: 'reactor.temperature', unitTag: tag });
    alarm(s, `${unit.id}:tah`, x0 + 40, 254, instrumentTag('TAH', loop), 'High temperature alarm', `Warns of a runaway or loss of ${medium} in ${tag}.`, 'reactor.temperature', tag);
    if (unit.options.setpoint) s.text(x0 + 40, 240, `SP ${unit.options.setpoint}`, { size: 8.5, anchor: 'middle', tone: 'accent' });
    s.line('signal', [[x0 + 40, 280 + R_BUBBLE], [x0 + 40, UTIL_SUPPLY_Y - 21]]);
    s.valve(`${unit.id}:tv`, 'control', x0 + 40, UTIL_SUPPLY_Y, { tag: instrumentTag('TV', loop), name: 'Temperature control valve',
        what: `Adjusts ${medium} flow to the ${tag} jacket.`, ruleId: 'reactor.temperature', unitTag: tag });

    // --- Instrument rows on the right-hand side, top to bottom ---
    // Level is always the last row so its controller can drop straight down to the outlet valve.
    type Row = 'ph' | 'do' | 'orp' | 'pt' | 'pi' | 'level';
    const rows: Row[] = [];
    if (ph) rows.push('ph');
    if (aerated) rows.push('do');
    if (orp) rows.push('orp');
    if (pressure) rows.push('pt');
    rows.push('pi', 'level');
    const rowY = (i: number) => (overflow ? 225 : 210) + i * 40;
    const lanes = { ph: x0 + 375, do: x0 + 385, pt: x0 + 395 };   // vertical signal lanes, one per output

    rows.forEach((row, i) => {
        const y = rowY(i);
        s.line('impulse', [[wall, y], [xf - R_BUBBLE, y]]);
        if (row === 'ph' || row === 'do' || row === 'orp') {
            const a = ANALYZERS[row];
            const ruleId: RuleId = row === 'ph' ? 'reactor.ph' : row === 'do' ? 'reactor.do' : 'reactor.orp';
            s.instrument(`${unit.id}:at-${row}`, xf, y, 'AT', `${loop}${a.suffix}`, false, { name: `${a.label} analyzer transmitter`, what: `Measures ${a.label} in ${tag}.`, ruleId, unitTag: tag });
            s.text((xf + xc) / 2, y - 6, a.label, { size: 9, anchor: 'middle', weight: 'bold', tone: 'accent' });
            s.line('signal', [[xf + R_BUBBLE, y], [xc - R_BUBBLE, y]]);
            const controls = row !== 'orp';
            s.instrument(`${unit.id}:a${controls ? 'ic' : 'i'}-${row}`, xc, y, controls ? 'AIC' : 'AI', `${loop}${a.suffix}`, true, {
                name: controls ? `${a.label} indicating controller` : `${a.label} indicator`,
                what: row === 'ph' ? `Adjusts the speed of dosing pump ${c.dosingTag} to hold pH.`
                    : row === 'do' ? `Positions AV-${loop}B on the air supply to hold dissolved oxygen.`
                        : `Displays ORP in the control room; monitored, not controlled.`,
                ruleId, unitTag: tag,
            });
        } else if (row === 'pt') {
            s.instrument(`${unit.id}:pt`, xf, y, 'PT', `${loop}`, false, { name: 'Pressure transmitter', what: `Measures ${tag} pressure.`, ruleId: 'reactor.pressure', unitTag: tag });
            s.line('signal', [[xf + R_BUBBLE, y], [xc - R_BUBBLE, y]]);
            s.instrument(`${unit.id}:pic`, xc, y, 'PIC', `${loop}`, true, { name: 'Pressure indicating controller', what: `Positions PV-${loop} on the off-gas to hold ${tag} pressure.`, ruleId: 'reactor.pressure', unitTag: tag });
        } else if (row === 'pi') {
            s.instrument(`${unit.id}:pi`, xf, y, 'PI', `${loop}`, false, { name: 'Pressure indicator (gauge)', what: `Local pressure gauge on ${tag}.`, ruleId: 'reactor.pi', unitTag: tag });
        } else {
            const ruleId: RuleId = overflow ? 'reactor.overflow' : 'reactor.level';
            s.instrument(`${unit.id}:lt`, xf, y, 'LT', `${loop}`, false, { name: 'Level transmitter', what: `Measures the level in ${tag}.`, ruleId, unitTag: tag });
            s.line('signal', [[xf + R_BUBBLE, y], [xc - R_BUBBLE, y]]);
            if (overflow) {
                s.instrument(`${unit.id}:li`, xc, y, 'LI', `${loop}`, true, { name: 'Level indicator', what: `Shows ${tag} level; the overflow nozzle sets the level.`, ruleId, unitTag: tag });
                alarm(s, `${unit.id}:lah`, xc + R_BUBBLE + 4, y + 4, instrumentTag('LAH', loop), 'High level alarm', `Warns if the ${tag} overflow line blocks.`, ruleId, tag, 'start');
            } else {
                s.instrument(`${unit.id}:lic`, xc, y, 'LIC', `${loop}`, true, { name: 'Level indicating controller', what: `Holds ${tag} level (and residence time) by positioning LV-${loop} on the outlet.`, ruleId, unitTag: tag });
            }
        }
    });

    // --- Outlet ---
    let outY: number;
    if (overflow) {
        outY = 200;
        s.line('process', [[wall, outY], [x0 + W, outY]]);
        s.text(wall + 14, outY - 6, 'Overflow', { size: 8.5, tone: 'muted' });
    } else {
        outY = 455;
        s.line('process', [[cx, VBOT], [cx, outY], [x0 + W, outY]]);
        s.line('signal', [[xc, rowY(rows.length - 1) + R_BUBBLE], [xc, outY - 21]]);
        s.valve(`${unit.id}:lv`, 'control', xc, outY, { tag: instrumentTag('LV', loop), name: 'Level control valve', what: `Adjusts how much leaves ${tag} to hold the level.`, ruleId: 'reactor.level', unitTag: tag });
    }

    // --- Top head: air sparger, off-gas and relief, acid/base dosing ---
    let airDrop: number | undefined;
    if (aerated) {
        airDrop = VX + 36;
        s.line('utility', [[airDrop, HEADER_Y], [airDrop, VTOP]], true);
        s.valve(`${unit.id}:av`, 'control', airDrop, 118, { tag: instrumentTag('AV', loop, 'B'), name: 'Air supply control valve',
            what: `Adjusts air to the ${tag} sparger to hold dissolved oxygen.`, ruleId: 'reactor.do', unitTag: tag }, true);
        // AIC (DO) output: right to its lane, up, across the top, down onto the valve actuator
        const y = rowY(rows.indexOf('do'));
        s.line('signal', [[xc + R_BUBBLE, y], [lanes.do, y], [lanes.do, 100], [airDrop - 13, 100], [airDrop - 13, 118 - 8]]);
    }
    if (ph) {
        const pumpX = x0 + 75, pumpY = 115;
        s.line('chemical', [[x0 + 12, pumpY], [pumpX - 11, pumpY]]);
        s.text(x0 + 12, pumpY - 8, 'Acid / base', { size: 8.5, tone: 'muted' });
        s.prims.push({ kind: 'equipment', equipment: 'dosingPump', x: pumpX - 11, y: pumpY - 11, w: 22, h: 22,
            detail: s.detail(`${unit.id}:dosing`, { tag: c.dosingTag!, name: 'Acid/base dosing pump', what: `Metering pump whose speed is set by AIC-${loop}A to hold pH in ${tag}.`, ruleId: 'reactor.ph', unitTag: tag }) });
        s.line('chemical', [[pumpX, pumpY + 11], [pumpX, 155]], true);                       // doses into the reactor feed
        const y = rowY(rows.indexOf('ph'));
        s.line('signal', [[xc + R_BUBBLE, y], [lanes.ph, y], [lanes.ph, 92], [pumpX, 92], [pumpX, pumpY - 11]]);
    }
    if (pressure) {
        const offX = VX + 112, psvX = VX + 134;
        s.line('chemical', [[offX, VTOP], [offX, 135], [x0 + W, 135]], true);
        s.text(x0 + W, 129, 'Off-gas', { size: 8.5, anchor: 'end', tone: 'muted' });
        s.valve(`${unit.id}:pv`, 'control', x0 + 300, 135, { tag: instrumentTag('PV', loop), name: 'Pressure control valve', what: `Releases off-gas to hold ${tag} pressure.`, ruleId: 'reactor.pressure', unitTag: tag });
        const y = rowY(rows.indexOf('pt'));
        s.line('signal', [[xc + R_BUBBLE, y], [lanes.pt, y], [lanes.pt, 108], [x0 + 300, 108], [x0 + 300, 135 - 21]]);
        s.line('chemical', [[psvX, VTOP], [psvX, 176]]);
        s.prims.push({ kind: 'psv', x: psvX, y: 166, detail: s.detail(`${unit.id}:psv`, { tag: instrumentTag('PSV', loop), name: 'Pressure safety valve',
            what: `Opens automatically if ${tag} pressure exceeds its set pressure, discharging to a safe location.`, ruleId: 'reactor.pressure', unitTag: tag }) });
        s.line('chemical', [[psvX + 10, 166], [psvX + 28, 166], [psvX + 28, 88], [x0 + W, 88]], true);
        s.text(x0 + W, 82, 'To safe location', { size: 8.5, anchor: 'end', tone: 'muted' });
    }

    return { width: W, inY: 155, outY, eqX: cx, airDrop };
}

function hxModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 320;
    const [sup, ret, medium] = utilityLabels(unit);
    s.prims.push({ kind: 'equipment', equipment: 'hx', x: x0 + 60, y: 300, w: 140, h: 40,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: `Shell-and-tube exchanger: process in the tubes, ${medium} in the shell.`, ruleId: 'hx.temperature', unitTag: tag }) });

    s.line('process', [[x0, 320], [x0 + 60, 320]], true);
    s.line('process', [[x0 + 200, 320], [x0 + W, 320]]);

    s.line('impulse', [[x0 + 28, 320], [x0 + 28, 268 + R_BUBBLE]]);
    s.instrument(`${unit.id}:ti-in`, x0 + 28, 268, 'TI', `${loop}A`, false, { name: 'Temperature indicator, process inlet', what: `Local thermometer on the ${tag} process inlet.`, ruleId: 'hx.ti', unitTag: tag });
    s.line('impulse', [[x0 + 218, 320], [x0 + 218, 268 + R_BUBBLE]]);
    s.instrument(`${unit.id}:ti-out`, x0 + 218, 268, 'TI', `${loop}B`, false, { name: 'Temperature indicator, process outlet', what: `Local thermometer on the ${tag} process outlet.`, ruleId: 'hx.ti', unitTag: tag });

    s.line('impulse', [[x0 + 262, 320], [x0 + 262, 268 + R_BUBBLE]]);
    s.instrument(`${unit.id}:tt`, x0 + 262, 268, 'TT', `${loop}`, false, { name: 'Temperature transmitter', what: `Measures the ${tag} process outlet temperature.`, ruleId: 'hx.temperature', unitTag: tag });
    s.line('signal', [[x0 + 262 + R_BUBBLE, 268], [x0 + 297, 268], [x0 + 297, 410], [x0 + 262 + R_BUBBLE, 410]]);
    s.instrument(`${unit.id}:tic`, x0 + 262, 410, 'TIC', `${loop}`, true, { name: 'Temperature indicating controller', what: `Holds the ${tag} outlet temperature by positioning TV-${loop}.`, ruleId: 'hx.temperature', unitTag: tag });
    s.line('signal', [[x0 + 262, 410 + R_BUBBLE], [x0 + 262, UTIL_SUPPLY_Y - 21]]);

    // Utility in at the shell's far end, out at the near end (counter-current)
    s.line('utility', [[x0 + W - 10, UTIL_SUPPLY_Y], [x0 + 180, UTIL_SUPPLY_Y], [x0 + 180, 340]], true);
    s.text(x0 + W - 10, UTIL_SUPPLY_Y - 8, sup, { size: 9, anchor: 'end', tone: 'muted' });
    s.valve(`${unit.id}:tv`, 'control', x0 + 262, UTIL_SUPPLY_Y, { tag: instrumentTag('TV', loop), name: 'Temperature control valve', what: `Adjusts ${medium} flow to ${tag}, changing the heat duty.`, ruleId: 'hx.temperature', unitTag: tag });
    s.line('utility', [[x0 + 80, 340], [x0 + 80, UTIL_RETURN_Y], [x0 + 10, UTIL_RETURN_Y]], true);
    s.text(x0 + 10, UTIL_RETURN_Y - 8, ret, { size: 9, tone: 'muted' });

    if (has(c, 'hx.relief')) {
        s.line('utility', [[x0 + 80, 450], [x0 + 110, 450], [x0 + 110, 440]]);
        s.prims.push({ kind: 'psv', x: x0 + 110, y: 430, detail: s.detail(`${unit.id}:psv`, { tag: instrumentTag('PSV', loop), name: 'Thermal relief valve',
            what: `Relieves ${tag} utility-side pressure if liquid is trapped and heated.`, ruleId: 'hx.relief', unitTag: tag }) });
        s.line('utility', [[x0 + 120, 430], [x0 + 138, 430]], true);
        s.text(x0 + 142, 433, 'To drain', { size: 8.5, tone: 'muted' });
    }
    return { width: W, inY: 320, outY: 320, eqX: x0 + 130 };
}

function filterModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 230, fx = x0 + 110;
    s.prims.push({ kind: 'equipment', equipment: 'filter', x: x0 + 85, y: 270, w: 50, h: 100,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Removes solids from the process stream.', ruleId: 'filter.dp', unitTag: tag }) });
    const iso = (id: string, x: number, y: number, where: string, vertical = false) =>
        s.valve(id, 'gate', x, y, { tag: 'Isolation valve', name: `Manual ${where} valve`, what: `${where[0].toUpperCase() + where.slice(1)} valve for servicing ${tag}.`, ruleId: 'filter.isolation', unitTag: tag }, vertical);

    s.line('process', [[x0, 300], [x0 + 85, 300]], true);
    iso(`${unit.id}:hvu`, x0 + 40, 300, 'upstream isolation');
    s.line('process', [[x0 + 135, 300], [x0 + W, 300]]);
    iso(`${unit.id}:hvd`, x0 + 185, 300, 'downstream isolation');

    s.line('chemical', [[fx, 370], [fx, 420]], true);
    iso(`${unit.id}:drain`, fx, 395, 'drain', true);
    s.text(fx, 438, 'Drain', { size: 8.5, anchor: 'middle', tone: 'muted' });

    // Differential pressure: taps either side of the filter into one PDI
    s.line('impulse', [[x0 + 62, 300], [x0 + 62, 210], [fx - R_BUBBLE, 210]]);
    s.line('impulse', [[x0 + 160, 300], [x0 + 160, 210], [fx + R_BUBBLE, 210]]);
    s.instrument(`${unit.id}:pdi`, fx, 210, 'PDI', `${loop}`, true, { name: 'Differential pressure indicator', what: `Shows the pressure drop across ${tag} in the control room.`, ruleId: 'filter.dp', unitTag: tag });
    alarm(s, `${unit.id}:pdah`, fx, 184, instrumentTag('PDAH', loop), 'High differential pressure alarm', `Warns that ${tag} is clogging.`, 'filter.dp', tag);
    return { width: W, inY: 300, outY: 300, eqX: fx };
}

/** Blower sits in the top band and feeds the air header rather than the process line. */
function blowerModule(s: Sheet, unit: UnitSpec, tag: string, loop: number, bx: number) {
    s.line('utility', [[bx, HEADER_Y], [bx + 24, HEADER_Y]], true);
    s.text(bx, HEADER_Y - 8, 'Air', { size: 8.5, tone: 'muted' });
    s.prims.push({ kind: 'equipment', equipment: 'blower', x: bx + 24, y: HEADER_Y - 18, w: 36, h: 36,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Supplies compressed air to the air header.', ruleId: 'blower.discharge', unitTag: tag }) });
    s.text(bx + 42, HEADER_Y + 34, tag, { size: 10, anchor: 'middle', weight: 'bold', detail: `${unit.id}:eq` });
    s.valve(`${unit.id}:check`, 'check', bx + 95, HEADER_Y, { tag: 'Check valve', name: 'Check (non-return) valve', what: `Stops air flowing back into ${tag}.`, ruleId: 'blower.discharge', unitTag: tag });
    s.valve(`${unit.id}:hv`, 'gate', bx + 130, HEADER_Y, { tag: 'Isolation valve', name: 'Manual isolation valve', what: `Isolates ${tag} from the air header.`, ruleId: 'blower.discharge', unitTag: tag });
    s.line('impulse', [[bx + 170, HEADER_Y], [bx + 170, HEADER_Y + 40 - R_BUBBLE]]);
    s.instrument(`${unit.id}:fi`, bx + 170, HEADER_Y + 40, 'FI', `${loop}`, false, { name: 'Flow indicator', what: `Shows the air flow delivered by ${tag}.`, ruleId: 'blower.discharge', unitTag: tag });
    return bx + 60;  // header starts at the blower discharge
}

/** Alarm tags are drawn as clickable text next to their indicator or controller. */
function alarm(s: Sheet, id: string, x: number, y: number, tag: string, name: string, what: string, ruleId: RuleId, unitTag: string, anchor: 'middle' | 'start' | 'end' = 'middle') {
    s.text(x, y, tag, { size: 8.5, anchor, weight: 'bold', tone: 'alarm', detail: s.detail(id, { tag, name, what, ruleId, unitTag }) });
}

// ---------------------------------------------------------------------------
// Shared helpers for the newer templates
// ---------------------------------------------------------------------------

/**
 * A measurement loop drawn as a row: process connection → field transmitter → signal →
 * control-room bubble. Returns nothing; the caller routes the controller output.
 */
function loopRow(c: Ctx, o: {
    key: string; tap: Pt[]; fx: number; cx?: number; y: number;
    field: string; ctrl?: string; suffix?: string; ruleId: RuleId;
    fieldName: string; fieldWhat: string; ctrlName?: string; ctrlWhat?: string; analyte?: string;
}) {
    const { sheet: s, unit, tag, loop } = c;
    const num = `${loop}${o.suffix ?? ''}`;
    s.line('impulse', o.tap);
    s.instrument(`${unit.id}:${o.key}-t`, o.fx, o.y, o.field, num, false, { name: o.fieldName, what: o.fieldWhat, ruleId: o.ruleId, unitTag: tag });
    if (o.ctrl && o.cx !== undefined) {
        s.line('signal', [[o.fx + R_BUBBLE, o.y], [o.cx - R_BUBBLE, o.y]]);
        s.instrument(`${unit.id}:${o.key}-c`, o.cx, o.y, o.ctrl, num, true, { name: o.ctrlName!, what: o.ctrlWhat!, ruleId: o.ruleId, unitTag: tag });
        if (o.analyte) s.text((o.fx + o.cx) / 2, o.y - 6, o.analyte, { size: 9, anchor: 'middle', weight: 'bold', tone: 'accent' });
    }
}

/** Control valve with the standard tag (letter + V + loop number). */
function controlValve(c: Ctx, key: string, letter: string, suffix: string, x: number, y: number, name: string, what: string, ruleId: RuleId, vertical = false) {
    c.sheet.valve(`${c.unit.id}:${key}`, 'control', x, y, { tag: instrumentTag(`${letter}V`, c.loop, suffix), name, what, ruleId, unitTag: c.tag }, vertical);
}

/** Outlet that does not continue to the next unit: arrow off the sheet with a label above it. */
function offPage(c: Ctx, points: Pt[], label: string, labelX: number) {
    // If a branch takes this stream, stop at the module edge so the branch connector carries on from here
    if (c.secondary?.taken) {
        c.sheet.line('process', points);
        c.secondary.end = points[points.length - 1];
        return;
    }
    c.sheet.line('process', points, true);
    const [, y] = points[points.length - 1];
    c.sheet.text(labelX, y - 6, label, { size: 8.5, tone: 'muted' });
}

function psvOnTop(c: Ctx, x: number, top: number, ruleId: RuleId, toX: number, what: string) {
    const s = c.sheet;
    s.line('chemical', [[x, top], [x, top - 14]]);
    s.prims.push({ kind: 'psv', x, y: top - 24, detail: s.detail(`${c.unit.id}:psv`, { tag: instrumentTag('PSV', c.loop), name: 'Pressure safety valve', what, ruleId, unitTag: c.tag }) });
    s.line('chemical', [[x + 10, top - 24], [x + 26, top - 24], [x + 26, 100], [toX, 100]], true);
    s.text(toX, 94, 'To safe location', { size: 8.5, anchor: 'end', tone: 'muted' });
}

// ---------------------------------------------------------------------------
// Separation
// ---------------------------------------------------------------------------

function separatorModule(c: Ctx): Module {
    const { sheet: s, x0, tag, unit } = c;
    const W = 330, VX = x0 + 80, wall = x0 + 160, cx = x0 + 120;
    s.prims.push({ kind: 'equipment', equipment: 'separator', x: VX, y: 200, w: 80, h: 200,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Vertical drum where a two-phase feed splits into vapour (top) and liquid (bottom).', ruleId: 'separator.level', unitTag: tag }) });
    s.line('process', [[x0, 300], [VX, 300]], true);

    // Vapour outlet with pressure control
    const vapour: Pt[] = [[cx, 200], [cx, 150], [x0 + W, 150]];
    loopRow(c, { key: 'p', tap: [[wall, 240], [x0 + 200 - R_BUBBLE, 240]], fx: x0 + 200, cx: x0 + 260, y: 240, field: 'PT', ctrl: 'PIC', ruleId: 'separator.pressure',
        fieldName: 'Pressure transmitter', fieldWhat: `Measures ${tag} pressure.`, ctrlName: 'Pressure indicating controller', ctrlWhat: `Positions PV-${c.loop} on the vapour outlet to hold drum pressure.` });
    controlValve(c, 'pv', 'P', '', x0 + 250, 150, 'Pressure control valve', `Releases vapour to hold ${tag} pressure.`, 'separator.pressure');
    s.line('signal', [[x0 + 277, 240], [x0 + 297, 240], [x0 + 297, 118], [x0 + 250, 118], [x0 + 250, 150 - 21]]);

    // Liquid outlet with level control
    const liquid: Pt[] = [[cx, 400], [cx, 440], [x0 + W, 440]];
    loopRow(c, { key: 'l', tap: [[wall, 330], [x0 + 200 - R_BUBBLE, 330]], fx: x0 + 200, cx: x0 + 260, y: 330, field: 'LT', ctrl: 'LIC', ruleId: 'separator.level',
        fieldName: 'Level transmitter', fieldWhat: `Measures the liquid level in ${tag}.`, ctrlName: 'Level indicating controller', ctrlWhat: `Positions LV-${c.loop} on the liquid outlet to hold the level.` });
    alarm(s, `${unit.id}:lah`, x0 + 281, 327, instrumentTag('LAH', c.loop), 'High level alarm', `Warns before liquid carries over into the ${tag} vapour line.`, 'separator.level', tag, 'start');
    alarm(s, `${unit.id}:lal`, x0 + 281, 340, instrumentTag('LAL', c.loop), 'Low level alarm', `Warns before gas blows through into the liquid line.`, 'separator.level', tag, 'start');
    controlValve(c, 'lv', 'L', '', x0 + 260, 440, 'Level control valve', `Adjusts the liquid leaving ${tag} to hold the level.`, 'separator.level');
    s.line('signal', [[x0 + 260, 330 + R_BUBBLE], [x0 + 260, 440 - 21]]);

    psvOnTop(c, x0 + 145, 200, 'separator.psv', x0 + W, `Relieves ${tag} if the vapour outlet is blocked.`);

    const vapourOut = unit.options.continue === 'vapour';
    if (vapourOut) { s.line('process', vapour); offPage(c, liquid, 'Liquid', x0 + 180); }
    else { s.line('process', liquid); offPage(c, vapour, 'Vapour', x0 + 182); }
    return { width: W, inY: 300, outY: vapourOut ? 150 : 440, eqX: cx };
}

function columnModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 600, CX = x0 + 100, CW = 60, wall = CX + CW, cx = CX + CW / 2, TOP = 160, BOT = 450;
    const sub = (name: string, letter: string) => `${letter}-${loop}${name}`;
    s.prims.push({ kind: 'equipment', equipment: 'column', x: CX, y: TOP, w: CW, h: BOT - TOP,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Trayed distillation column: vapour rises from the reboiler, liquid reflux falls from the top, and the components separate by volatility.', ruleId: 'column.temperature', unitTag: tag }) });
    s.line('process', [[x0, 300], [CX, 300]], true);                                    // feed tray

    // --- Overhead: vapour → condenser → reflux drum ---
    s.line('process', [[cx, TOP], [cx, 104], [x0 + 250, 104]], true);
    s.prims.push({ kind: 'equipment', equipment: 'condenser', x: x0 + 250, y: 92, w: 80, h: 24,
        detail: s.detail(`${unit.id}:cond`, { tag: sub('A', 'E'), name: 'Overhead condenser', what: `Condenses the ${tag} overhead vapour with cooling water.`, ruleId: 'column.pressure', unitTag: tag }) });
    s.line('process', [[x0 + 330, 104], [x0 + 350, 104], [x0 + 350, 150]], true);
    s.prims.push({ kind: 'equipment', equipment: 'refluxDrum', x: x0 + 330, y: 150, w: 100, h: 36,
        detail: s.detail(`${unit.id}:drum`, { tag: sub('', 'V'), name: 'Reflux drum', what: 'Collects condensed overhead liquid for reflux and distillate.', ruleId: 'column.drum', unitTag: tag }) });
    // Condenser cooling water; the pressure loop throttles the return
    s.line('utility', [[x0 + W - 10, 72], [x0 + 310, 72], [x0 + 310, 92]], true);
    s.text(x0 + W - 10, 66, 'CWS', { size: 9, anchor: 'end', tone: 'muted' });
    s.line('utility', [[x0 + 270, 92], [x0 + 270, 84], [x0 + W - 10, 84]], true);
    s.text(x0 + W - 10, 97, 'CWR', { size: 9, anchor: 'end', tone: 'muted' });

    // Pressure: PT on the overhead riser, PIC → PV on the cooling water return
    s.line('impulse', [[cx, 130], [x0 + 75 + R_BUBBLE, 130]]);
    s.instrument(`${unit.id}:pt`, x0 + 75, 130, 'PT', `${loop}`, false, { name: 'Pressure transmitter', what: `Measures ${tag} overhead pressure.`, ruleId: 'column.pressure', unitTag: tag });
    s.line('signal', [[x0 + 75, 130 - R_BUBBLE], [x0 + 75, 70 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pic`, x0 + 75, 70, 'PIC', `${loop}`, true, { name: 'Pressure indicating controller', what: `Positions PV-${loop} on the condenser cooling water to hold column pressure.`, ruleId: 'column.pressure', unitTag: tag });
    controlValve(c, 'pv', 'P', '', x0 + 420, 84, 'Pressure control valve', `Adjusts cooling water through ${sub('A', 'E')}, changing how fast vapour condenses.`, 'column.pressure');
    s.line('signal', [[x0 + 75, 70 - R_BUBBLE], [x0 + 75, 44], [x0 + 420, 44], [x0 + 420, 84 - 21]]);

    // Reflux pump below the drum
    s.line('process', [[x0 + 340, 186], [x0 + 340, 250], [x0 + 356, 250]]);
    s.prims.push({ kind: 'equipment', equipment: 'pump', x: x0 + 356, y: 236, w: 28, h: 28,
        detail: s.detail(`${unit.id}:rpump`, { tag: sub('', 'P'), name: 'Reflux pump', what: 'Pumps drum liquid back to the column as reflux and out as distillate.', ruleId: 'column.reflux', unitTag: tag }) });
    s.line('process', [[x0 + 370, 236], [x0 + 370, 215]]);

    // Reflux back to the top tray, hopping over the drum outlet line
    s.line('process', [[x0 + 370, 215], [x0 + 175, 215], [x0 + 175, 185], [wall, 185]], true);
    s.prims.push({ kind: 'hop', x: x0 + 340, y: 215, line: 'process', under: 'process' });
    s.line('impulse', [[x0 + 205, 215], [x0 + 205, 165 + R_BUBBLE]]);
    s.instrument(`${unit.id}:ft`, x0 + 205, 165, 'FT', `${loop}`, false, { name: 'Reflux flow transmitter', what: `Measures the reflux returned to ${tag}.`, ruleId: 'column.reflux', unitTag: tag });
    s.line('signal', [[x0 + 205 + R_BUBBLE, 165], [x0 + 265 - R_BUBBLE, 165]]);
    s.instrument(`${unit.id}:fic`, x0 + 265, 165, 'FIC', `${loop}`, true, { name: 'Reflux flow controller', what: `Holds the reflux rate by positioning FV-${loop}.`, ruleId: 'column.reflux', unitTag: tag });
    controlValve(c, 'fv', 'F', '', x0 + 300, 215, 'Reflux control valve', `Sets the reflux rate to ${tag}.`, 'column.reflux');
    s.line('signal', [[x0 + 265 + R_BUBBLE, 165], [x0 + 300, 165], [x0 + 300, 215 - 21]]);

    // Distillate: drum level control on the product draw
    const distillate: Pt[] = [[x0 + 370, 215], [x0 + W, 215]];
    s.line('impulse', [[x0 + 430, 168], [x0 + 470 - R_BUBBLE, 168]]);
    s.instrument(`${unit.id}:lt-a`, x0 + 470, 168, 'LT', `${loop}A`, false, { name: 'Reflux drum level transmitter', what: 'Measures the reflux drum level.', ruleId: 'column.drum', unitTag: tag });
    s.line('signal', [[x0 + 470 + R_BUBBLE, 168], [x0 + 530 - R_BUBBLE, 168]]);
    s.instrument(`${unit.id}:lic-a`, x0 + 530, 168, 'LIC', `${loop}A`, true, { name: 'Reflux drum level controller', what: `Holds the drum level by positioning LV-${loop}A on the distillate.`, ruleId: 'column.drum', unitTag: tag });
    controlValve(c, 'lv-a', 'L', 'A', x0 + 530, 215, 'Distillate control valve', 'Adjusts the distillate draw to hold the reflux drum level.', 'column.drum');
    s.line('signal', [[x0 + 530, 168 + R_BUBBLE], [x0 + 530, 215 - 21]]);

    // Column instrument rows: tray temperature, differential pressure, sump level
    loopRow(c, { key: 'temp', tap: [[wall, 290], [x0 + 200 - R_BUBBLE, 290]], fx: x0 + 200, cx: x0 + 270, y: 290, field: 'TT', ctrl: 'TIC', ruleId: 'column.temperature',
        fieldName: 'Tray temperature transmitter', fieldWhat: `Measures a sensitive tray temperature in ${tag}.`, ctrlName: 'Tray temperature controller', ctrlWhat: `Holds the tray temperature by positioning TV-${loop} on the reboiler steam.` });
    s.line('impulse', [[wall, 240], [x0 + 235, 240], [x0 + 235, 345 - R_BUBBLE]]);
    s.line('impulse', [[wall, 440], [x0 + 235, 440], [x0 + 235, 345 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pdi`, x0 + 235, 345, 'PDI', `${loop}`, true, { name: 'Differential pressure indicator', what: `Shows the pressure drop from top to bottom of ${tag}.`, ruleId: 'column.dp', unitTag: tag });
    alarm(s, `${unit.id}:pdah`, x0 + 214, 349, instrumentTag('PDAH', loop), 'High differential pressure alarm', `Warns that ${tag} is starting to flood.`, 'column.dp', tag, 'end');
    loopRow(c, { key: 'sump', tap: [[wall, 400], [x0 + 200 - R_BUBBLE, 400]], fx: x0 + 200, cx: x0 + 270, y: 400, field: 'LT', ctrl: 'LIC', suffix: 'B', ruleId: 'column.bottoms',
        fieldName: 'Sump level transmitter', fieldWhat: `Measures the liquid level in the bottom of ${tag}.`, ctrlName: 'Sump level controller', ctrlWhat: `Holds the sump level by positioning LV-${loop}B on the bottoms.` });

    // Bottoms with level control
    const bottoms: Pt[] = [[cx, BOT], [cx, 470], [x0 + W, 470]];
    controlValve(c, 'lv-b', 'L', 'B', x0 + 270, 470, 'Bottoms control valve', 'Adjusts the bottoms draw to hold the sump level.', 'column.bottoms');
    s.line('signal', [[x0 + 270, 400 + R_BUBBLE], [x0 + 270, 470 - 21]]);

    // Reboiler: liquid from the sump, vapour back under the bottom tray, steam on the shell
    s.prims.push({ kind: 'equipment', equipment: 'reboiler', x: x0 + 20, y: 420, w: 60, h: 26,
        detail: s.detail(`${unit.id}:reb`, { tag: sub('B', 'E'), name: 'Reboiler', what: `Boils sump liquid with steam to make the vapour that rises through ${tag}.`, ruleId: 'column.temperature', unitTag: tag }) });
    s.line('process', [[CX, 433], [x0 + 80, 433]], true);
    s.line('process', [[x0 + 50, 420], [x0 + 50, 385], [CX, 385]], true);
    s.line('utility', [[x0 + W - 10, UTIL_SUPPLY_Y], [x0 + 62, UTIL_SUPPLY_Y], [x0 + 62, 446]], true);
    s.text(x0 + W - 10, UTIL_SUPPLY_Y - 8, 'LPS', { size: 9, anchor: 'end', tone: 'muted' });
    s.line('utility', [[x0 + 35, 446], [x0 + 35, UTIL_RETURN_Y], [x0 + W - 10, UTIL_RETURN_Y]], true);
    s.text(x0 + W - 10, UTIL_RETURN_Y - 8, 'Cond.', { size: 9, anchor: 'end', tone: 'muted' });
    controlValve(c, 'tv', 'T', '', x0 + 310, UTIL_SUPPLY_Y, 'Reboiler steam valve', 'Adjusts steam to the reboiler, setting the boil-up rate.', 'column.temperature');
    s.line('signal', [[x0 + 270 + R_BUBBLE, 290], [x0 + 310, 290], [x0 + 310, UTIL_SUPPLY_Y - 21]]);

    const topOut = unit.options.continue === 'distillate';
    if (topOut) { s.line('process', distillate); offPage(c, bottoms, 'Bottoms', x0 + 325); }
    else { s.line('process', bottoms); offPage(c, distillate, 'Distillate', x0 + 548); }
    return { width: W, inY: 300, outY: topOut ? 215 : 470, eqX: cx };
}

function absorberModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 390, CX = x0 + 100, wall = CX + 60, cx = CX + 30, TOP = 150, BOT = 450;
    const gas = String(unit.options.analyte || 'Outlet gas');
    s.prims.push({ kind: 'equipment', equipment: 'absorber', x: CX, y: TOP, w: 60, h: BOT - TOP,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Packed column: gas rises against falling solvent, which absorbs the target component.', ruleId: 'absorber.solvent', unitTag: tag }) });
    s.line('process', [[x0, 400], [CX, 400]], true);                                    // gas in at the bottom
    s.line('process', [[cx, TOP], [cx, 110], [x0 + W, 110]]);                           // treated gas out the top

    // Treated gas analyzer
    s.line('impulse', [[x0 + 330, 110], [x0 + 330, 145 - R_BUBBLE]]);
    s.instrument(`${unit.id}:at`, x0 + 330, 145, 'AT', `${loop}`, false, { name: `${gas} analyzer`, what: `Measures ${gas} in the treated gas leaving ${tag}.`, ruleId: 'absorber.analyzer', unitTag: tag });
    s.line('signal', [[x0 + 330 - R_BUBBLE, 145], [x0 + 270 + R_BUBBLE, 145]]);
    s.instrument(`${unit.id}:ai`, x0 + 270, 145, 'AI', `${loop}`, true, { name: `${gas} indicator`, what: 'Shows treated gas quality in the control room.', ruleId: 'absorber.analyzer', unitTag: tag });
    s.text(x0 + 300, 139, gas.length > 6 ? gas.slice(0, 6) : gas, { size: 9, anchor: 'middle', weight: 'bold', tone: 'accent' });

    // Lean solvent in at the top, flow controlled
    s.line('process', [[x0 + W - 10, 185], [wall, 185]], true);
    s.text(x0 + W - 10, 179, 'Lean solvent', { size: 8.5, anchor: 'end', tone: 'muted' });
    s.line('impulse', [[x0 + 290, 185], [x0 + 290, 230 - R_BUBBLE]]);
    s.instrument(`${unit.id}:ft`, x0 + 290, 230, 'FT', `${loop}`, false, { name: 'Solvent flow transmitter', what: `Measures lean solvent to ${tag}.`, ruleId: 'absorber.solvent', unitTag: tag });
    s.line('signal', [[x0 + 290 - R_BUBBLE, 230], [x0 + 230 + R_BUBBLE, 230]]);
    s.instrument(`${unit.id}:fic`, x0 + 230, 230, 'FIC', `${loop}`, true, { name: 'Solvent flow controller', what: `Holds the solvent rate by positioning FV-${loop}.`, ruleId: 'absorber.solvent', unitTag: tag });
    controlValve(c, 'fv', 'F', '', x0 + 200, 185, 'Solvent control valve', `Sets the lean solvent rate to ${tag}.`, 'absorber.solvent');
    s.line('signal', [[x0 + 230, 230 - R_BUBBLE], [x0 + 230, 158], [x0 + 200, 158], [x0 + 200, 185 - 21]]);

    // Packing differential pressure
    s.line('impulse', [[wall, 270], [x0 + 235, 270], [x0 + 235, 325 - R_BUBBLE]]);
    s.line('impulse', [[wall, 440], [x0 + 235, 440], [x0 + 235, 325 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pdi`, x0 + 235, 325, 'PDI', `${loop}`, true, { name: 'Differential pressure indicator', what: `Shows the pressure drop across the ${tag} packing.`, ruleId: 'absorber.dp', unitTag: tag });
    alarm(s, `${unit.id}:pdah`, x0 + 214, 329, instrumentTag('PDAH', loop), 'High differential pressure alarm', `Warns of flooding or fouled packing in ${tag}.`, 'absorber.dp', tag, 'end');

    // Rich solvent out the bottom, level controlled
    loopRow(c, { key: 'l', tap: [[wall, 395], [x0 + 300 - R_BUBBLE, 395]], fx: x0 + 300, cx: x0 + 360, y: 395, field: 'LT', ctrl: 'LIC', ruleId: 'absorber.level',
        fieldName: 'Level transmitter', fieldWhat: `Measures the liquid level in the bottom of ${tag}.`, ctrlName: 'Level indicating controller', ctrlWhat: `Holds the bottom level by positioning LV-${loop}.` });
    offPage(c, [[cx, BOT], [cx, 470], [x0 + W, 470]], 'Rich solvent', x0 + 180);
    controlValve(c, 'lv', 'L', '', x0 + 360, 470, 'Level control valve', `Adjusts rich solvent leaving ${tag} to hold the level.`, 'absorber.level');
    s.line('signal', [[x0 + 360, 395 + R_BUBBLE], [x0 + 360, 470 - 21]]);

    return { width: W, inY: 400, outY: 110, eqX: cx };
}

// ---------------------------------------------------------------------------
// Solids, crystallization and evaporation
// ---------------------------------------------------------------------------

function crystallizerModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 420, VX = x0 + 110, VW = 140, VTOP = 190, VBOT = 430, cx = VX + VW / 2, wall = VX + VW;
    const xf = x0 + 290, xc = x0 + 350;
    s.prims.push({ kind: 'equipment', equipment: 'reactor', x: VX, y: VTOP, w: VW, h: VBOT - VTOP, flags: { crystals: true },
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Jacketed, agitated vessel where cooling makes the solution supersaturated so crystals form and grow.', ruleId: 'crystallizer.temperature', unitTag: tag }) });
    s.prims.push({ kind: 'text', x: cx, y: VTOP - 15, text: 'M', size: 9, anchor: 'middle', weight: 'bold',
        detail: s.detail(`${unit.id}:agitator`, { tag: `${tag} agitator`, name: 'Agitator', what: 'Keeps the crystals suspended in the slurry.', ruleId: 'crystallizer.agitator', unitTag: tag }) });
    s.line('process', [[x0, 155], [VX + 10, 155], [VX + 10, VTOP]], true);

    // Cooling: TT → TIC → TV on the coolant to the jacket
    s.line('utility', [[x0 + 10, UTIL_SUPPLY_Y], [VX + 8, UTIL_SUPPLY_Y], [VX + 8, VBOT - 8]], true);
    s.text(x0 + 10, UTIL_SUPPLY_Y - 8, 'CWS', { size: 9, tone: 'muted' });
    s.line('utility', [[wall - 8, VBOT - 8], [wall - 8, UTIL_RETURN_Y], [x0 + W - 10, UTIL_RETURN_Y]], true);
    s.text(x0 + W - 10, UTIL_RETURN_Y - 8, 'CWR', { size: 9, anchor: 'end', tone: 'muted' });
    s.line('impulse', [[VX - 8, 345], [x0 + 70 + R_BUBBLE, 345]]);
    s.instrument(`${unit.id}:tt`, x0 + 70, 345, 'TT', `${loop}`, false, { name: 'Temperature transmitter', what: `Measures the slurry temperature in ${tag}.`, ruleId: 'crystallizer.temperature', unitTag: tag });
    s.line('signal', [[x0 + 70, 345 - R_BUBBLE], [x0 + 70, 280], [x0 + 40 + R_BUBBLE, 280]]);
    s.instrument(`${unit.id}:tic`, x0 + 40, 280, 'TIC', `${loop}`, true, { name: 'Temperature indicating controller', what: `Controls the cooling of ${tag} to ${unit.options.setpoint || 'its setpoint'} by positioning TV-${loop}.`, ruleId: 'crystallizer.temperature', unitTag: tag });
    alarm(s, `${unit.id}:tah`, x0 + 40, 254, instrumentTag('TAH', loop), 'High temperature alarm', `Warns that ${tag} has lost cooling.`, 'crystallizer.temperature', tag);
    if (unit.options.setpoint) s.text(x0 + 40, 240, `SP ${unit.options.setpoint}`, { size: 8.5, anchor: 'middle', tone: 'accent' });
    s.line('signal', [[x0 + 40, 280 + R_BUBBLE], [x0 + 40, UTIL_SUPPLY_Y - 21]]);
    controlValve(c, 'tv', 'T', '', x0 + 40, UTIL_SUPPLY_Y, 'Coolant control valve', `Adjusts cooling water to the ${tag} jacket.`, 'crystallizer.temperature');

    // Right-hand rows: slurry density (option), then level last so it drops to the outlet valve
    const rows: ('d' | 'l')[] = [...(has(c, 'crystallizer.density') ? ['d' as const] : []), 'l'];
    rows.forEach((row, i) => {
        const y = 290 + i * 60;
        if (row === 'd') loopRow(c, { key: 'd', tap: [[wall, y], [xf - R_BUBBLE, y]], fx: xf, cx: xc, y, field: 'DT', ctrl: 'DI', ruleId: 'crystallizer.density', analyte: 'ρ',
            fieldName: 'Slurry density transmitter', fieldWhat: `Measures the slurry density in ${tag}.`, ctrlName: 'Density indicator', ctrlWhat: 'Shows slurry density in the control room.' });
        else loopRow(c, { key: 'l', tap: [[wall, y], [xf - R_BUBBLE, y]], fx: xf, cx: xc, y, field: 'LT', ctrl: 'LIC', ruleId: 'crystallizer.level',
            fieldName: 'Level transmitter', fieldWhat: `Measures the slurry level in ${tag}.`, ctrlName: 'Level indicating controller', ctrlWhat: `Holds the level, and so the residence time, by positioning LV-${loop}.` });
    });
    const levelY = 290 + (rows.length - 1) * 60;
    s.line('process', [[cx, VBOT], [cx, 455], [x0 + W, 455]]);
    controlValve(c, 'lv', 'L', '', xc, 455, 'Slurry outlet valve', `Adjusts slurry leaving ${tag} to hold the level.`, 'crystallizer.level');
    s.line('signal', [[xc, levelY + R_BUBBLE], [xc, 455 - 21]]);
    return { width: W, inY: 155, outY: 455, eqX: cx };
}

function evaporatorModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 390, VX = x0 + 110, VW = 100, VTOP = 170, VBOT = 430, cx = VX + VW / 2, wall = VX + VW;
    const xf = x0 + 250, xc = x0 + 310;
    s.prims.push({ kind: 'equipment', equipment: 'evaporator', x: VX, y: VTOP, w: VW, h: VBOT - VTOP,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Vessel with a steam-heated tube bundle (calandria) that boils off solvent to concentrate the feed.', ruleId: 'evaporator.steam', unitTag: tag }) });
    s.line('process', [[x0, 300], [VX, 300]], true);

    // Vapour outlet with pressure (vacuum) control
    offPage(c, [[cx, VTOP], [cx, 130], [x0 + W, 130]], 'Vapour to condenser', x0 + 175);
    loopRow(c, { key: 'p', tap: [[wall, 200], [xf - R_BUBBLE, 200]], fx: xf, cx: xc, y: 200, field: 'PT', ctrl: 'PIC', ruleId: 'evaporator.pressure',
        fieldName: 'Pressure transmitter', fieldWhat: `Measures ${tag} vapour space pressure.`, ctrlName: 'Pressure indicating controller', ctrlWhat: `Positions PV-${loop} on the vapour line to hold pressure (and so boiling point).` });
    controlValve(c, 'pv', 'P', '', xc, 130, 'Vapour control valve', `Adjusts vapour leaving ${tag} to hold its pressure.`, 'evaporator.pressure');
    s.line('signal', [[xc + R_BUBBLE, 200], [xc + 35, 200], [xc + 35, 100], [xc, 100], [xc, 130 - 21]]);

    // Rows: density (option) then level, which drops to the concentrate valve
    const rows: ('d' | 'l')[] = [...(has(c, 'evaporator.density') ? ['d' as const] : []), 'l'];
    rows.forEach((row, i) => {
        const y = 245 + i * 45;
        if (row === 'd') loopRow(c, { key: 'd', tap: [[wall, y], [xf - R_BUBBLE, y]], fx: xf, cx: xc, y, field: 'DT', ctrl: 'DI', ruleId: 'evaporator.density', analyte: 'ρ',
            fieldName: 'Density transmitter', fieldWhat: `Measures the concentrate density in ${tag}.`, ctrlName: 'Density indicator', ctrlWhat: 'Shows concentrate strength in the control room.' });
        else loopRow(c, { key: 'l', tap: [[wall, y], [xf - R_BUBBLE, y]], fx: xf, cx: xc, y, field: 'LT', ctrl: 'LIC', ruleId: 'evaporator.level',
            fieldName: 'Level transmitter', fieldWhat: `Measures the liquid level in ${tag}.`, ctrlName: 'Level indicating controller', ctrlWhat: `Holds the level above the tubes by positioning LV-${loop}.` });
    });
    const levelY = 245 + (rows.length - 1) * 45;
    s.line('process', [[cx, VBOT], [cx, 455], [x0 + W, 455]]);
    controlValve(c, 'lv', 'L', '', xc, 455, 'Concentrate valve', `Adjusts concentrate leaving ${tag} to hold the level.`, 'evaporator.level');
    s.line('signal', [[xc, levelY + R_BUBBLE], [xc, 455 - 21]]);

    // Steam to the calandria with flow control; condensate out
    s.line('utility', [[x0 + 10, UTIL_SUPPLY_Y], [x0 + 92, UTIL_SUPPLY_Y], [x0 + 92, 370], [VX, 370]], true);
    s.text(x0 + 10, UTIL_SUPPLY_Y - 8, 'LPS', { size: 9, tone: 'muted' });
    s.line('impulse', [[x0 + 28, UTIL_SUPPLY_Y], [x0 + 28, 465 + R_BUBBLE]]);
    s.instrument(`${unit.id}:ft`, x0 + 28, 465, 'FT', `${loop}`, false, { name: 'Steam flow transmitter', what: `Measures steam to the ${tag} calandria.`, ruleId: 'evaporator.steam', unitTag: tag });
    s.line('signal', [[x0 + 28, 465 - R_BUBBLE], [x0 + 28, 420], [x0 + 62 - R_BUBBLE, 420]]);
    s.instrument(`${unit.id}:fic`, x0 + 62, 420, 'FIC', `${loop}`, true, { name: 'Steam flow controller', what: `Holds the steam rate, and so the evaporation rate, by positioning FV-${loop}.`, ruleId: 'evaporator.steam', unitTag: tag });
    controlValve(c, 'fv', 'F', '', x0 + 62, UTIL_SUPPLY_Y, 'Steam control valve', `Adjusts steam to the ${tag} calandria.`, 'evaporator.steam');
    s.line('signal', [[x0 + 62, 420 + R_BUBBLE], [x0 + 62, UTIL_SUPPLY_Y - 21]]);
    s.line('utility', [[wall, 405], [x0 + 230, 405], [x0 + 230, UTIL_RETURN_Y], [x0 + W - 10, UTIL_RETURN_Y]], true);
    s.text(x0 + W - 10, UTIL_RETURN_Y - 8, 'Cond.', { size: 9, anchor: 'end', tone: 'muted' });
    return { width: W, inY: 300, outY: 455, eqX: cx };
}

function centrifugeModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 300, BX = x0 + 80, cx = x0 + 120;
    s.prims.push({ kind: 'equipment', equipment: 'centrifuge', x: BX, y: 220, w: 80, h: 100,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Spins the slurry so solids are flung outward and separated from the liquid (centrate).', ruleId: 'centrifuge.speed', unitTag: tag }) });
    s.line('process', [[x0, 180], [cx - 10, 180], [cx - 10, 220]], true);
    s.valve(`${unit.id}:hv`, 'gate', x0 + 45, 180, { tag: 'Isolation valve', name: 'Feed isolation valve', what: `Stops feed to ${tag}.`, ruleId: 'centrifuge.isolation', unitTag: tag });

    // Speed on the drive (left), vibration on the casing (right)
    s.line('impulse', [[cx - 10, 336], [x0 + 50 + R_BUBBLE, 336]]);
    s.instrument(`${unit.id}:st`, x0 + 50, 336, 'ST', `${loop}`, false, { name: 'Speed transmitter', what: `Measures ${tag} bowl speed.`, ruleId: 'centrifuge.speed', unitTag: tag });
    s.line('signal', [[x0 + 50, 336 + R_BUBBLE], [x0 + 50, 396 - R_BUBBLE]]);
    s.instrument(`${unit.id}:si`, x0 + 50, 396, 'SI', `${loop}`, true, { name: 'Speed indicator', what: `Shows ${tag} speed in the control room.`, ruleId: 'centrifuge.speed', unitTag: tag });
    loopRow(c, { key: 'v', tap: [[BX + 80, 285], [x0 + 200 - R_BUBBLE, 285]], fx: x0 + 200, cx: x0 + 260, y: 285, field: 'VT', ctrl: 'VI', ruleId: 'centrifuge.vibration',
        fieldName: 'Vibration transmitter', fieldWhat: `Measures ${tag} casing vibration.`, ctrlName: 'Vibration indicator', ctrlWhat: 'Shows vibration and raises the high alarm.' });
    alarm(s, `${unit.id}:vah`, x0 + 260, 318, instrumentTag('VAH', loop), 'High vibration alarm', `Warns of an unbalanced load or bearing wear in ${tag}.`, 'centrifuge.vibration', tag);

    const centrate: Pt[] = [[BX + 80, 250], [x0 + W, 250]];
    const solids: Pt[] = [[BX + 68, 303], [BX + 68, 380], [x0 + W, 380]];
    const solidsOut = unit.options.continue === 'solids';
    if (solidsOut) { s.line('process', solids); offPage(c, centrate, 'Centrate', x0 + 175); }
    else { s.line('process', centrate); offPage(c, solids, 'Solids', x0 + 175); }
    return { width: W, inY: 180, outY: solidsOut ? 380 : 250, eqX: cx };
}

function thickenerModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 430, TX = x0 + 60, TW = 240, TOP = 250, cx = TX + TW / 2;
    s.prims.push({ kind: 'equipment', equipment: 'thickener', x: TX, y: TOP, w: TW, h: 120,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Large settling tank: solids settle into a thick underflow while clear liquid overflows the rim. A slow rake moves settled solids to the centre cone.', ruleId: 'thickener.density', unitTag: tag }) });
    s.prims.push({ kind: 'text', x: cx, y: 242, text: 'M', size: 9, anchor: 'middle', weight: 'bold',
        detail: s.detail(`${unit.id}:rake`, { tag: `${tag} rake drive`, name: 'Rake drive', what: 'Slowly turns the rake that moves settled solids to the underflow cone.', ruleId: 'thickener.density', unitTag: tag }) });
    s.line('process', [[x0, 220], [cx - 30, 220], [cx - 30, TOP + 20]], true);           // feed to the feedwell

    // Flocculant dosed into the feed under flow control
    s.line('chemical', [[x0 + 10, 180], [x0 + 140, 180], [x0 + 140, 220]], true);
    s.text(x0 + 10, 118, 'Flocculant', { size: 8.5, tone: 'muted' });
    s.line('impulse', [[x0 + 35, 180], [x0 + 35, 140 + R_BUBBLE]]);
    s.instrument(`${unit.id}:ft`, x0 + 35, 140, 'FT', `${loop}`, false, { name: 'Flocculant flow transmitter', what: `Measures flocculant to ${tag}.`, ruleId: 'thickener.flocculant', unitTag: tag });
    s.line('signal', [[x0 + 35 + R_BUBBLE, 140], [x0 + 95 - R_BUBBLE, 140]]);
    s.instrument(`${unit.id}:fic`, x0 + 95, 140, 'FIC', `${loop}`, true, { name: 'Flocculant flow controller', what: `Holds the flocculant dose by positioning FV-${loop}.`, ruleId: 'thickener.flocculant', unitTag: tag });
    controlValve(c, 'fv', 'F', '', x0 + 95, 180, 'Flocculant control valve', `Sets the flocculant dose to ${tag}.`, 'thickener.flocculant');
    s.line('signal', [[x0 + 95, 140 + R_BUBBLE], [x0 + 95, 180 - 21]]);

    // Overflow with turbidity analyzer
    const overflow: Pt[] = [[TX + TW, 262], [x0 + W, 262]];
    s.line('impulse', [[x0 + 330, 262], [x0 + 330, 225 + R_BUBBLE]]);
    s.instrument(`${unit.id}:at`, x0 + 330, 225, 'AT', `${loop}`, false, { name: 'Turbidity analyzer', what: `Measures overflow clarity from ${tag}.`, ruleId: 'thickener.clarity', unitTag: tag });
    s.line('signal', [[x0 + 330 + R_BUBBLE, 225], [x0 + 395 - R_BUBBLE, 225]]);
    s.instrument(`${unit.id}:ai`, x0 + 395, 225, 'AI', `${loop}`, true, { name: 'Turbidity indicator', what: 'Shows overflow clarity in the control room.', ruleId: 'thickener.clarity', unitTag: tag });
    s.text(x0 + 362, 219, 'NTU', { size: 9, anchor: 'middle', weight: 'bold', tone: 'accent' });

    // Bed level
    loopRow(c, { key: 'bed', tap: [[TX + TW, 305], [x0 + 335 - R_BUBBLE, 305]], fx: x0 + 335, cx: x0 + 395, y: 305, field: 'LT', ctrl: 'LI', ruleId: 'thickener.bed',
        fieldName: 'Bed level transmitter', fieldWhat: `Measures the height of the settled bed in ${tag}.`, ctrlName: 'Bed level indicator', ctrlWhat: 'Shows bed level and raises the high alarm.' });
    alarm(s, `${unit.id}:lah`, x0 + 395, 335, instrumentTag('LAH', loop), 'High bed level alarm', `Warns that solids may report to the ${tag} overflow.`, 'thickener.bed', tag);

    // Underflow pump, with density control on its speed
    s.line('process', [[cx, TOP + 120], [cx, 440], [x0 + 216, 440]]);
    s.prims.push({ kind: 'equipment', equipment: 'pump', x: x0 + 216, y: 426, w: 28, h: 28,
        detail: s.detail(`${unit.id}:upump`, { tag: `P-${loop}`, name: 'Underflow pump', what: `Variable-speed pump that draws thickened slurry from ${tag}.`, ruleId: 'thickener.density', unitTag: tag }) });
    const underflow: Pt[] = [[x0 + 230, 426], [x0 + 230, 410], [x0 + W, 410]];
    s.line('impulse', [[x0 + 300, 410], [x0 + 300, 375 + R_BUBBLE]]);
    s.instrument(`${unit.id}:dt`, x0 + 300, 375, 'DT', `${loop}`, false, { name: 'Underflow density transmitter', what: `Measures the solids density of the ${tag} underflow.`, ruleId: 'thickener.density', unitTag: tag });
    s.line('signal', [[x0 + 300 + R_BUBBLE, 375], [x0 + 365 - R_BUBBLE, 375]]);
    s.instrument(`${unit.id}:dic`, x0 + 365, 375, 'DIC', `${loop}`, true, { name: 'Underflow density controller', what: `Holds underflow density by adjusting the speed of P-${loop}.`, ruleId: 'thickener.density', unitTag: tag });
    s.line('signal', [[x0 + 365, 375 + R_BUBBLE], [x0 + 365, 478], [x0 + 230, 478], [x0 + 230, 454 + 6]]);

    const over = unit.options.continue === 'overflow';
    if (over) { s.line('process', overflow); offPage(c, underflow, 'Underflow', x0 + 245); }
    else { s.line('process', underflow); offPage(c, overflow, 'Overflow', x0 + 255); }
    return { width: W, inY: 220, outY: over ? 262 : 410, eqX: cx };
}

function cycloneModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 290, cx = x0 + 150;
    s.prims.push({ kind: 'equipment', equipment: 'cyclone', x: cx - 22, y: 250, w: 44, h: 110,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Feed enters tangentially and spins: coarse, heavy particles go down to the underflow, fines leave in the overflow.', ruleId: 'cyclone.pressure', unitTag: tag }) });
    s.line('process', [[x0, 265], [cx - 22, 265]], true);
    s.valve(`${unit.id}:hv`, 'gate', x0 + 35, 265, { tag: 'Isolation valve', name: 'Feed isolation valve', what: `Takes ${tag} offline.`, ruleId: 'cyclone.isolation', unitTag: tag });
    s.line('impulse', [[x0 + 85, 265], [x0 + 85, 220 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pt`, x0 + 85, 220, 'PT', `${loop}`, false, { name: 'Feed pressure transmitter', what: `Measures ${tag} feed pressure.`, ruleId: 'cyclone.pressure', unitTag: tag });
    s.line('signal', [[x0 + 85, 220 - R_BUBBLE], [x0 + 85, 160 + R_BUBBLE]]);
    s.instrument(`${unit.id}:pi`, x0 + 85, 160, 'PI', `${loop}`, true, { name: 'Feed pressure indicator', what: 'Shows feed pressure and raises the high and low alarms.', ruleId: 'cyclone.pressure', unitTag: tag });
    alarm(s, `${unit.id}:pah`, x0 + 85, 124, instrumentTag('PAH', loop), 'High feed pressure alarm', `Warns of excessive wear in ${tag}.`, 'cyclone.pressure', tag);
    alarm(s, `${unit.id}:pal`, x0 + 85, 137, instrumentTag('PAL', loop), 'Low feed pressure alarm', `Warns that ${tag} overflow will be too coarse.`, 'cyclone.pressure', tag);

    const overflow: Pt[] = [[cx, 250], [cx, 210], [x0 + W, 210]];
    const underflow: Pt[] = [[cx, 360], [cx, 400], [x0 + W, 400]];
    const under = unit.options.continue === 'underflow';
    if (under) { s.line('process', underflow); offPage(c, overflow, 'Overflow (fines)', x0 + 162); }
    else { s.line('process', overflow); offPage(c, underflow, 'Underflow (coarse)', x0 + 160); }
    return { width: W, inY: 265, outY: under ? 400 : 210, eqX: cx };
}

function dryerModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 450, DX = x0 + 130, DW = 190, cx = DX + DW / 2;
    s.prims.push({ kind: 'equipment', equipment: 'dryer', x: DX, y: 280, w: DW, h: 50,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Slowly rotating, slightly inclined drum that tumbles wet solids through hot air.', ruleId: 'dryer.inlet', unitTag: tag }) });
    s.line('process', [[x0, 250], [DX + 12, 250], [DX + 12, 280]], true);                 // wet feed

    // Hot air: air heater on the left, inlet temperature controls the heater steam
    s.line('utility', [[x0, 351], [x0 + 20, 351]], true);
    s.text(x0, 343, 'Air', { size: 8.5, tone: 'muted' });
    s.prims.push({ kind: 'equipment', equipment: 'heater', x: x0 + 20, y: 340, w: 60, h: 22,
        detail: s.detail(`${unit.id}:heater`, { tag: `E-${loop}`, name: 'Air heater', what: `Steam coil that heats the drying air for ${tag}.`, ruleId: 'dryer.inlet', unitTag: tag }) });
    s.line('utility', [[x0 + 80, 351], [x0 + 115, 351], [x0 + 115, 315], [DX, 315]], true);
    s.line('impulse', [[x0 + 98, 351], [x0 + 98, 391 - R_BUBBLE]]);
    s.instrument(`${unit.id}:tt-in`, x0 + 98, 391, 'TT', `${loop}A`, false, { name: 'Inlet air temperature transmitter', what: `Measures the hot air entering ${tag}.`, ruleId: 'dryer.inlet', unitTag: tag });
    s.line('signal', [[x0 + 98, 391 + R_BUBBLE], [x0 + 98, 435], [x0 + 150 - R_BUBBLE, 435]]);
    s.instrument(`${unit.id}:tic`, x0 + 150, 435, 'TIC', `${loop}A`, true, { name: 'Inlet air temperature controller', what: `Holds the inlet air temperature by positioning TV-${loop}A on the heater steam.`, ruleId: 'dryer.inlet', unitTag: tag });
    s.line('utility', [[x0 + W - 10, UTIL_SUPPLY_Y], [x0 + 62, UTIL_SUPPLY_Y], [x0 + 62, 362]], true);
    s.text(x0 + W - 10, UTIL_SUPPLY_Y - 8, 'LPS', { size: 9, anchor: 'end', tone: 'muted' });
    s.line('utility', [[x0 + 35, 362], [x0 + 35, UTIL_RETURN_Y], [x0 + W - 10, UTIL_RETURN_Y]], true);
    s.text(x0 + W - 10, UTIL_RETURN_Y - 8, 'Cond.', { size: 9, anchor: 'end', tone: 'muted' });
    controlValve(c, 'tv', 'T', 'A', x0 + 150, UTIL_SUPPLY_Y, 'Heater steam valve', 'Adjusts steam to the air heater.', 'dryer.inlet');
    s.line('signal', [[x0 + 150, 435 + R_BUBBLE], [x0 + 150, UTIL_SUPPLY_Y - 21]]);

    // Exhaust temperature with high alarm
    s.line('utility', [[DX + DW - 20, 280], [DX + DW - 20, 230], [x0 + W, 230]], true);
    s.text(x0 + 306, 224, 'Exhaust', { size: 8.5, tone: 'muted' });
    s.line('impulse', [[x0 + 355, 230], [x0 + 355, 195 + R_BUBBLE]]);
    s.instrument(`${unit.id}:tt-ex`, x0 + 355, 195, 'TT', `${loop}B`, false, { name: 'Exhaust temperature transmitter', what: `Measures the air leaving ${tag}.`, ruleId: 'dryer.exhaust', unitTag: tag });
    s.line('signal', [[x0 + 355 + R_BUBBLE, 195], [x0 + 415 - R_BUBBLE, 195]]);
    s.instrument(`${unit.id}:ti`, x0 + 415, 195, 'TI', `${loop}B`, true, { name: 'Exhaust temperature indicator', what: 'Shows exhaust temperature and raises the high alarm.', ruleId: 'dryer.exhaust', unitTag: tag });
    alarm(s, `${unit.id}:tah`, x0 + 415, 168, instrumentTag('TAH', loop, 'B'), 'High exhaust temperature alarm', `Warns of overheating or fire in ${tag}.`, 'dryer.exhaust', tag);

    // Dried product out, with optional moisture analyzer
    s.line('process', [[DX + DW - 10, 330], [DX + DW - 10, 380], [x0 + W, 380]]);
    if (has(c, 'dryer.moisture')) {
        s.line('impulse', [[x0 + 360, 380], [x0 + 360, 345 + R_BUBBLE]]);
        s.instrument(`${unit.id}:at`, x0 + 360, 345, 'AT', `${loop}`, false, { name: 'Moisture analyzer', what: `Measures moisture in the ${tag} product.`, ruleId: 'dryer.moisture', unitTag: tag });
        s.line('signal', [[x0 + 360 + R_BUBBLE, 345], [x0 + 420 - R_BUBBLE, 345]]);
        s.instrument(`${unit.id}:ai`, x0 + 420, 345, 'AI', `${loop}`, true, { name: 'Moisture indicator', what: 'Shows product moisture in the control room.', ruleId: 'dryer.moisture', unitTag: tag });
        s.text(x0 + 390, 339, 'H₂O', { size: 9, anchor: 'middle', weight: 'bold', tone: 'accent' });
    }
    return { width: W, inY: 250, outY: 380, eqX: cx };
}

// ---------------------------------------------------------------------------
// Compressor
// ---------------------------------------------------------------------------

function compressorModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 410, KX = x0 + 120, cx = KX + 30;
    s.prims.push({ kind: 'equipment', equipment: 'compressor', x: KX, y: 300, w: 60, h: 60,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Centrifugal compressor that raises gas pressure.', ruleId: 'compressor.antisurge', unitTag: tag }) });
    s.line('process', [[x0, 330], [KX, 330]], true);
    s.line('process', [[KX + 60, 330], [x0 + W, 330]]);
    const iso = (key: string, x: number, side: string) =>
        s.valve(`${unit.id}:${key}`, 'gate', x, 330, { tag: 'Isolation valve', name: `${side} isolation valve`, what: `Isolates the ${side.toLowerCase()} of ${tag}.`, ruleId: 'compressor.isolation', unitTag: tag });
    iso('hvs', x0 + 35, 'Suction');

    // Anti-surge: suction flow → FIC → recycle valve from discharge back to suction
    s.line('impulse', [[x0 + 85, 330], [x0 + 85, 380 - R_BUBBLE]]);
    s.instrument(`${unit.id}:ft`, x0 + 85, 380, 'FT', `${loop}`, false, { name: 'Suction flow transmitter', what: `Measures gas flow into ${tag}.`, ruleId: 'compressor.antisurge', unitTag: tag });
    s.line('signal', [[x0 + 85 + R_BUBBLE, 380], [x0 + 150 - R_BUBBLE, 380]]);
    s.instrument(`${unit.id}:fic`, x0 + 150, 380, 'FIC', `${loop}`, true, { name: 'Anti-surge flow controller', what: `Opens FV-${loop} to recycle gas whenever ${tag} flow approaches the surge limit.`, ruleId: 'compressor.antisurge', unitTag: tag });
    s.line('process', [[x0 + 225, 330], [x0 + 225, 250], [x0 + 60, 250], [x0 + 60, 330]], true);
    s.text(x0 + 95, 244, 'Recycle', { size: 8.5, tone: 'muted' });
    controlValve(c, 'fv', 'F', '', x0 + 160, 250, 'Anti-surge (recycle) valve', `Recycles discharge gas back to the ${tag} suction to keep flow above surge.`, 'compressor.antisurge');
    s.line('signal', [[x0 + 150 + R_BUBBLE, 380], [x0 + 205, 380], [x0 + 205, 215], [x0 + 160, 215], [x0 + 160, 250 - 21]]);

    // Discharge: check valve, gauges, isolation, PSV
    s.valve(`${unit.id}:check`, 'check', x0 + 248, 330, { tag: 'Check valve', name: 'Discharge check valve', what: `Stops gas flowing back into ${tag} when it trips.`, ruleId: 'compressor.check', unitTag: tag });
    s.line('impulse', [[x0 + 275, 330], [x0 + 275, 380 - R_BUBBLE]]);
    s.instrument(`${unit.id}:pi`, x0 + 275, 380, 'PI', `${loop}`, false, { name: 'Discharge pressure gauge', what: `Local discharge pressure on ${tag}.`, ruleId: 'compressor.discharge', unitTag: tag });
    iso('hvd', x0 + 300, 'Discharge');
    s.line('impulse', [[x0 + 325, 330], [x0 + 325, 380 - R_BUBBLE]]);
    s.instrument(`${unit.id}:ti`, x0 + 325, 380, 'TI', `${loop}`, true, { name: 'Discharge temperature indicator', what: `Shows ${tag} discharge temperature and raises the high alarm.`, ruleId: 'compressor.discharge', unitTag: tag });
    alarm(s, `${unit.id}:tah`, x0 + 325, 414, instrumentTag('TAH', loop), 'High discharge temperature alarm', `Warns of overheating in ${tag}.`, 'compressor.discharge', tag);
    s.line('chemical', [[x0 + 350, 330], [x0 + 350, 316]]);
    s.prims.push({ kind: 'psv', x: x0 + 350, y: 306, detail: s.detail(`${unit.id}:psv`, { tag: instrumentTag('PSV', loop), name: 'Pressure safety valve', what: `Relieves ${tag} discharge if it is blocked in.`, ruleId: 'compressor.psv', unitTag: tag }) });
    s.line('chemical', [[x0 + 360, 306], [x0 + 376, 306], [x0 + 376, 200], [x0 + W, 200]], true);
    s.text(x0 + W, 194, 'To safe location', { size: 8.5, anchor: 'end', tone: 'muted' });
    return { width: W, inY: 330, outY: 330, eqX: cx };
}

// ---------------------------------------------------------------------------
// Whole-drawing layout
// ---------------------------------------------------------------------------

const ROW_H = 620;   // vertical space for each line of the process (main line, then each branch)
const TEMPLATES: Record<Exclude<UnitType, 'blower'>, (c: Ctx) => Module> = {
    tank: tankModule, mixer: tankModule, pump: pumpModule, reactor: reactorModule, hx: hxModule, filter: filterModule,
    separator: separatorModule, column: columnModule, absorber: absorberModule, crystallizer: crystallizerModule,
    evaporator: evaporatorModule, compressor: compressorModule, centrifuge: centrifugeModule,
    thickener: thickenerModule, cyclone: cycloneModule, dryer: dryerModule,
};

/** Move every primitive added since index `from` down by dy (used to stack branch rows). */
function shiftDown(prims: Primitive[], from: number, dy: number) {
    for (let i = from; i < prims.length; i++) {
        const p = prims[i];
        if (p.kind === 'line') p.points = p.points.map(([x, y]) => [x, y + dy] as Pt);
        else p.y += dy;
    }
}

export function buildDiagram(units: UnitSpec[]): Diagram {
    const s = new Sheet();
    const warnings: string[] = [];
    const tags = equipmentTags(units);
    const blower = units.find(u => u.type === 'blower');
    const train = units.filter(u => u.type !== 'blower');

    // Dosing pumps continue the pump numbering after the process pumps.
    const processPumps = units.filter(u => u.type === 'pump').length;
    const dosingTags: Record<string, string> = {};
    units.filter(u => u.type === 'reactor' && u.options.phControl)
        .forEach((u, i) => { dosingTags[u.id] = `P-${UNIT_TYPES.pump.series + processPumps + i + 1}`; });

    // 1. Split the unit list into lines: the main line, then a new line wherever a unit
    //    starts a branch from an earlier unit. Units after a branch start continue that branch.
    const lines: { units: UnitSpec[]; from?: string }[] = [{ units: [] }];
    const seen = new Set<string>();
    for (const u of train) {
        if (u.branchFrom && seen.has(u.branchFrom) && lines[0].units.length) lines.push({ units: [u], from: u.branchFrom });
        else {
            if (u.branchFrom) warnings.push(`${tags[u.id].tag} branches from a unit that isn't upstream of it, so it continues the line instead.`);
            lines[lines.length - 1].units.push(u);
        }
        seen.add(u.id);
    }
    const branchCount: Record<string, number> = {};
    lines.slice(1).forEach(l => { branchCount[l.from!] = (branchCount[l.from!] ?? 0) + 1; });

    // Where each unit ended up, so branches can connect back to it
    const placed: Record<string, { x0: number; width: number; outY: number; dy: number; secondaryEnd?: Pt; branchesUsed: number; last: boolean }> = {};
    const LEFT = blower ? 290 : 90;   // room for the blower and air header on the main line
    let rightEdge = 0;

    // 2. Lay out each line left to right with the module templates, then shift it into its row.
    lines.forEach((line, row) => {
        const dy = row * ROW_H;
        const firstPrim = s.prims.length;
        const src = line.from ? placed[line.from] : undefined;
        const branchX = src ? src.x0 + src.width + 12 * (src.branchesUsed + 1) : 0;
        let x = src ? branchX + 50 : LEFT;
        let prev: { x: number; y: number } | null = null;
        const airDrops: number[] = [];
        let firstInY = 0;

        line.units.forEach((unit, i) => {
            const ctx: Ctx = { sheet: s, unit, tag: tags[unit.id].tag, loop: tags[unit.id].number, x0: x, dosingTag: dosingTags[unit.id],
                secondary: { taken: (branchCount[unit.id] ?? 0) > 0 } };
            const m = TEMPLATES[unit.type as Exclude<UnitType, 'blower'>](ctx);

            if (prev) {
                // Orthogonal connection through the gap: across, up/down, across into the next inlet
                const mid = prev.x + GAP / 2;
                s.line('process', prev.y === m.inY ? [[prev.x, prev.y], [x, m.inY]] : [[prev.x, prev.y], [mid, prev.y], [mid, m.inY], [x, m.inY]], true);
            } else if (!src) {
                s.line('process', [[x - 60, m.inY], [x, m.inY]], true);
                s.text(x - 60, m.inY - 8, 'Feed', { size: 9, tone: 'muted' });
            }
            if (i === 0) firstInY = m.inY;

            // Equipment tag and service under every unit
            s.text(m.eqX, EQ_LABEL_Y, ctx.tag, { size: 12, anchor: 'middle', weight: 'bold', detail: `${unit.id}:eq` });
            s.text(m.eqX, EQ_LABEL_Y + 15, unit.service, { size: 9.5, anchor: 'middle', tone: 'muted' });

            if (m.airDrop) airDrops.push(m.airDrop);
            const end = ctx.secondary?.end;
            placed[unit.id] = { x0: x, width: m.width, outY: m.outY + dy, dy, secondaryEnd: end ? [end[0], end[1] + dy] : undefined,
                branchesUsed: 0, last: i === line.units.length - 1 };
            prev = { x: x + m.width, y: m.outY };
            x += m.width + (i < line.units.length - 1 ? GAP : 0);
        });

        if (prev) {
            const p = prev as { x: number; y: number };
            s.line('process', [[p.x, p.y], [p.x + 60, p.y]], true);
            s.text(p.x + 64, p.y + 4, 'Product', { size: 9, tone: 'muted' });
            rightEdge = Math.max(rightEdge, p.x + 130);
        }

        // Air header: the blower feeds the main line; branches get their own header labelled with its source
        if (row === 0 && (blower || airDrops.length)) {
            const start = blower ? blowerModule(s, blower, tags[blower.id].tag, tags[blower.id].number, 20) : 20;
            if (!blower) s.text(20, HEADER_Y - 8, 'Air supply', { size: 9, tone: 'muted' });
            const end = airDrops.length ? Math.max(...airDrops) : start + 170;
            s.line('utility', [[start, HEADER_Y], [end, HEADER_Y]], !airDrops.length);
            if (!airDrops.length) s.text(end + 6, HEADER_Y + 3, 'Air to users', { size: 9, tone: 'muted' });
            if (blower && !airDrops.length) warnings.push('The blower has no aerated reactor to supply. Turn on "Aerated" for a reactor to connect it.');
        } else if (row > 0 && airDrops.length) {
            const start = Math.min(...airDrops) - 70;
            s.line('utility', [[start, HEADER_Y], [Math.max(...airDrops), HEADER_Y]]);
            s.text(start, HEADER_Y - 8, blower ? `Air from ${tags[blower.id].tag}` : 'Air supply', { size: 9, tone: 'muted' });
        }

        shiftDown(s.prims, firstPrim, dy);

        // 3. Connect the branch to its source: from the source's second product stream if it has
        //    one and it isn't already taken, otherwise from a tee on its outlet.
        if (src) {
            const useSecondary = src.branchesUsed === 0 && !!src.secondaryEnd;
            const from: Pt = useSecondary ? src.secondaryEnd! : [src.x0 + src.width, src.outY];
            const target: Pt = [branchX + 50, firstInY + dy];
            s.line('process', [from, [branchX, from[1]], [branchX, target[1]], target], true);
            // Hop over the source's main outlet if the branch drops across it
            if (useSecondary && src.outY > from[1] && src.outY < target[1]) s.prims.push({ kind: 'hop', x: branchX, y: src.outY, line: 'process', under: 'process' });
            if (++src.branchesUsed > 3) warnings.push('More than three branches from one unit will overlap. Spread them across different units.');
        }
    });

    const footerY = (lines.length - 1) * ROW_H + FOOTER_Y;
    const width = Math.max(rightEdge, 1240);   // room for the legend and title block
    return { width, height: footerY + (HEIGHT - FOOTER_Y), footerY, prims: s.prims, details: s.details, warnings };
}

export { RULE_BY_ID };
