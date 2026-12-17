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
    | { kind: 'equipment'; equipment: UnitType | 'dosingPump'; x: number; y: number; w: number; h: number; detail: string; flags?: Record<string, boolean> }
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
}

const has = (c: Ctx, id: RuleId) => ruleApplies(id, c.unit);
const utilityLabels = (u: UnitSpec) => u.options.utility === 'heating' ? ['HMS', 'HMR', 'heating medium'] : ['CWS', 'CWR', 'cooling water'];

// ---------------------------------------------------------------------------
// Module templates
// ---------------------------------------------------------------------------

function tankModule(c: Ctx): Module {
    const { sheet: s, x0, tag, loop, unit } = c;
    const W = 250, cx = x0 + 110;
    s.prims.push({ kind: 'equipment', equipment: 'tank', x: x0 + 60, y: 180, w: 100, h: 220,
        detail: s.detail(`${unit.id}:eq`, { tag, name: unit.service, what: 'Atmospheric storage tank that buffers flow between process steps.', ruleId: 'tank.level', unitTag: tag }) });

    s.line('process', [[x0, 155], [x0 + 85, 155], [x0 + 85, 180]], true);             // inlet into the roof

    // Vent to atmosphere (gooseneck on the roof)
    s.line('utility', [[x0 + 135, 180], [x0 + 135, 146]]);
    s.prims.push({ kind: 'text', x: x0 + 135, y: 136, text: 'VENT', size: 9, anchor: 'middle', tone: 'muted',
        detail: s.detail(`${unit.id}:vent`, { tag: 'Vent', name: 'Atmospheric vent', what: `Open vent on the roof of ${tag}.`, ruleId: 'tank.vent', unitTag: tag }) });

    // Outlet with manual isolation valve
    s.line('process', [[cx, 400], [cx, 440], [x0 + W, 440]]);
    s.valve(`${unit.id}:hv`, 'gate', x0 + 180, 440, { tag: 'Isolation valve', name: 'Manual isolation valve', what: `Hand valve on the ${tag} outlet.`, ruleId: 'tank.isolation', unitTag: tag });

    // Level: transmitter on the shell, indicator with alarms in the control room
    s.line('impulse', [[x0 + 160, 330], [x0 + 200 - R_BUBBLE, 330]]);
    s.instrument(`${unit.id}:lt`, x0 + 200, 330, 'LT', `${loop}`, false, { name: 'Level transmitter', what: `Measures the liquid level in ${tag}.`, ruleId: 'tank.level', unitTag: tag });
    s.line('signal', [[x0 + 200, 330 - R_BUBBLE], [x0 + 200, 265 + R_BUBBLE]]);
    s.instrument(`${unit.id}:li`, x0 + 200, 265, 'LI', `${loop}`, true, { name: 'Level indicator', what: `Shows ${tag} level in the control room and raises the high and low alarms.`, ruleId: 'tank.level', unitTag: tag });
    alarm(s, `${unit.id}:lah`, x0 + 200, 229, instrumentTag('LAH', loop), 'High level alarm', `Warns before ${tag} overflows.`, 'tank.level', tag);
    alarm(s, `${unit.id}:lal`, x0 + 200, 242, instrumentTag('LAL', loop), 'Low level alarm', `Warns before the downstream pump runs dry.`, 'tank.level', tag);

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
function alarm(s: Sheet, id: string, x: number, y: number, tag: string, name: string, what: string, ruleId: RuleId, unitTag: string, anchor: 'middle' | 'start' = 'middle') {
    s.text(x, y, tag, { size: 8.5, anchor, weight: 'bold', tone: 'alarm', detail: s.detail(id, { tag, name, what, ruleId, unitTag }) });
}

// ---------------------------------------------------------------------------
// Whole-drawing layout
// ---------------------------------------------------------------------------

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

    // Leave room on the left for the blower and its header when there is one.
    const LEFT = blower ? 290 : 90;
    let x = LEFT;
    let prev: { x: number; y: number } | null = null;
    const airDrops: number[] = [];

    train.forEach((unit, i) => {
        const ctx: Ctx = { sheet: s, unit, tag: tags[unit.id].tag, loop: tags[unit.id].number, x0: x, dosingTag: dosingTags[unit.id] };
        const m = { tank: tankModule, pump: pumpModule, reactor: reactorModule, hx: hxModule, filter: filterModule }[unit.type as Exclude<UnitType, 'blower'>](ctx);

        if (prev) {
            // Orthogonal connection through the gap: across, up/down, across into the next inlet
            const mid = prev.x + GAP / 2;
            s.line('process', prev.y === m.inY ? [[prev.x, prev.y], [x, m.inY]] : [[prev.x, prev.y], [mid, prev.y], [mid, m.inY], [x, m.inY]], true);
        } else {
            s.line('process', [[x - 60, m.inY], [x, m.inY]], true);
            s.text(x - 60, m.inY - 8, 'Feed', { size: 9, tone: 'muted' });
        }

        // Equipment tag and service under every unit
        s.text(m.eqX, EQ_LABEL_Y, ctx.tag, { size: 12, anchor: 'middle', weight: 'bold', detail: `${unit.id}:eq` });
        s.text(m.eqX, EQ_LABEL_Y + 15, unit.service, { size: 9.5, anchor: 'middle', tone: 'muted' });

        if (m.airDrop) airDrops.push(m.airDrop);
        prev = { x: x + m.width, y: m.outY };
        x += m.width + (i < train.length - 1 ? GAP : 0);
    });

    if (prev) {
        const p = prev as { x: number; y: number };
        s.line('process', [[p.x, p.y], [p.x + 60, p.y]], true);
        s.text(p.x + 64, p.y + 4, 'Product', { size: 9, tone: 'muted' });
        x = p.x + 130;
    }

    // Air header: from the blower (or an off-sheet supply) to the last aerated reactor
    if (blower || airDrops.length) {
        const start = blower ? blowerModule(s, blower, tags[blower.id].tag, tags[blower.id].number, 20) : 20;
        if (!blower) s.text(20, HEADER_Y - 8, 'Air supply', { size: 9, tone: 'muted' });
        const end = airDrops.length ? Math.max(...airDrops) : start + 170;
        s.line('utility', [[start, HEADER_Y], [end, HEADER_Y]], !airDrops.length);
        if (!airDrops.length) s.text(end + 6, HEADER_Y + 3, 'Air to users', { size: 9, tone: 'muted' });
        if (blower && !airDrops.length) warnings.push('The blower has no aerated reactor to supply. Turn on "Aerated" for a reactor to connect it.');
    }

    const width = Math.max(x, 1240);   // room for the legend and title block
    return { width, height: HEIGHT, prims: s.prims, details: s.details, warnings };
}

export const FOOTER = { y: FOOTER_Y };
export { RULE_BY_ID };
