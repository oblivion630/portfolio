"use client";

/**
 * Renders a Diagram from layout.ts as SVG. Only inline attributes are used (no CSS
 * classes), so an exported SVG or PNG looks exactly like the on-screen drawing.
 */

import React, { forwardRef } from 'react';
import { Diagram, Primitive, Pt, LineKind, FOOTER } from '@/lib/pid/layout';

const INK = '#0F172A', MUTED = '#64748B', UTIL = '#0E7490', ACCENT = '#0E7490', ALARM = '#B45309', SELECT = '#F59E0B';
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';

const LINE_STYLE: Record<LineKind, { stroke: string; width: number; dash?: string }> = {
    process: { stroke: INK, width: 2.6 },
    chemical: { stroke: INK, width: 1.6 },
    utility: { stroke: UTIL, width: 1.4 },
    signal: { stroke: MUTED, width: 1.1, dash: '5 3' },
    impulse: { stroke: INK, width: 1 },
};

const path = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');

/** Bowtie valve body centred on (0,0), horizontal. */
const BOWTIE = 'M-9 -6 L9 6 L9 -6 L-9 6 Z';

function Valve({ p, selected }: { p: Extract<Primitive, { kind: 'valve' }>; selected: boolean }) {
    const stroke = selected ? SELECT : INK;
    return (
        <g transform={`translate(${p.x} ${p.y}) rotate(${p.vertical ? -90 : 0})`}>
            <path d={BOWTIE} fill="#fff" stroke={stroke} strokeWidth={1.4} strokeLinejoin="round" />
            {p.valve === 'control' && <>
                <line x1={0} y1={0} x2={0} y2={-13} stroke={stroke} strokeWidth={1.2} />
                <path d="M-8 -13 A8 8 0 0 1 8 -13 Z" fill="#fff" stroke={stroke} strokeWidth={1.3} />
            </>}
            {p.valve === 'check' && <path d="M-9 -6 L0 0 L-9 6 Z" fill={stroke} />}
        </g>
    );
}

function Psv({ p, selected }: { p: Extract<Primitive, { kind: 'psv' }>; selected: boolean }) {
    const stroke = selected ? SELECT : INK;
    return (
        <g transform={`translate(${p.x} ${p.y})`}>
            {/* inlet from below, outlet to the right, spring on top */}
            <path d="M-7 10 L7 10 L0 0 Z" fill="#fff" stroke={stroke} strokeWidth={1.3} strokeLinejoin="round" />
            <path d="M0 0 L10 -7 L10 7 Z" fill="#fff" stroke={stroke} strokeWidth={1.3} strokeLinejoin="round" />
            <path d="M0 0 L0 -3 L-4 -5 L4 -8 L-4 -11 L4 -14 L0 -16" fill="none" stroke={stroke} strokeWidth={1.1} />
        </g>
    );
}

function Instrument({ p, selected }: { p: Extract<Primitive, { kind: 'instrument' }>; selected: boolean }) {
    const r = 17, stroke = selected ? SELECT : INK;
    return (
        <g>
            <circle cx={p.x} cy={p.y} r={r} fill="#fff" stroke={stroke} strokeWidth={selected ? 2.4 : 1.4} />
            {p.dcs && <line x1={p.x - r} y1={p.y} x2={p.x + r} y2={p.y} stroke={stroke} strokeWidth={1.1} />}
            <text x={p.x} y={p.y - 3.5} textAnchor="middle" fontSize={p.letters.length > 3 ? 8.5 : 9.5} fontWeight={700} fill={INK} fontFamily={FONT}>{p.letters}</text>
            <text x={p.x} y={p.y + 10} textAnchor="middle" fontSize={8} fill={INK} fontFamily={FONT}>{p.loop}</text>
        </g>
    );
}

function Equipment({ p, selected }: { p: Extract<Primitive, { kind: 'equipment' }>; selected: boolean }) {
    const { x, y, w, h } = p;
    const stroke = selected ? SELECT : INK, sw = selected ? 2.8 : 2, fill = '#F8FAFC';
    switch (p.equipment) {
        case 'tank':
            return <rect x={x} y={y} width={w} height={h} rx={14} fill={fill} stroke={stroke} strokeWidth={sw} />;
        case 'reactor': {
            const cx = x + w / 2;
            return (
                <g>
                    {/* jacket around the lower part of the shell */}
                    <rect x={x - 8} y={y + 80} width={w + 16} height={h - 72} rx={18} fill="none" stroke={UTIL} strokeWidth={1.3} />
                    <rect x={x} y={y} width={w} height={h} rx={22} fill={fill} stroke={stroke} strokeWidth={sw} />
                    {/* agitator: motor, shaft, pitched-blade impeller */}
                    <rect x={cx - 10} y={y - 30} width={20} height={22} rx={3} fill="#fff" stroke={stroke} strokeWidth={1.4} />
                    <line x1={cx} y1={y - 8} x2={cx} y2={y + h - 45} stroke={stroke} strokeWidth={1.6} />
                    <path d={`M${cx - 22} ${y + h - 52} L${cx} ${y + h - 45} L${cx + 22} ${y + h - 38} M${cx - 22} ${y + h - 38} L${cx} ${y + h - 45} L${cx + 22} ${y + h - 52}`} fill="none" stroke={stroke} strokeWidth={2.2} />
                    {p.flags?.sparger && <path d={`M${x + 36} ${y} L${x + 36} ${y + h - 18} M${x + 22} ${y + h - 18} L${x + 50} ${y + h - 18}`} fill="none" stroke={UTIL} strokeWidth={1.4} strokeDasharray="3 2" />}
                </g>
            );
        }
        case 'pump': {
            const cx = x + w / 2, cy = y + h / 2, r = w / 2;
            return (
                <g>
                    <path d={`M${cx - 14} ${cy + r + 6} L${cx + 14} ${cy + r + 6} L${cx} ${cy + r - 6} Z`} fill={fill} stroke={stroke} strokeWidth={1.4} />
                    <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={sw} />
                    <path d={`M${cx - 9} ${cy - 9} L${cx + 11} ${cy} L${cx - 9} ${cy + 9}`} fill="none" stroke={stroke} strokeWidth={1.4} />
                </g>
            );
        }
        case 'dosingPump': {
            const cx = x + w / 2, cy = y + h / 2;
            return (
                <g>
                    <circle cx={cx} cy={cy} r={w / 2} fill={fill} stroke={stroke} strokeWidth={1.6} />
                    <path d={`M${cx - 5} ${cy - 5} L${cx + 6} ${cy} L${cx - 5} ${cy + 5} Z`} fill={stroke} />
                </g>
            );
        }
        case 'hx': {
            const tubes = [0.3, 0.5, 0.7].map(f => y + h * f);
            return (
                <g>
                    <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
                    <line x1={x + 18} y1={y} x2={x + 18} y2={y + h} stroke={stroke} strokeWidth={1.2} />
                    <line x1={x + w - 18} y1={y} x2={x + w - 18} y2={y + h} stroke={stroke} strokeWidth={1.2} />
                    {tubes.map(ty => <line key={ty} x1={x + 18} y1={ty} x2={x + w - 18} y2={ty} stroke={MUTED} strokeWidth={1} />)}
                </g>
            );
        }
        case 'filter':
            return (
                <g>
                    <rect x={x} y={y} width={w} height={h} rx={8} fill={fill} stroke={stroke} strokeWidth={sw} />
                    <line x1={x + 6} y1={y + h - 10} x2={x + w - 6} y2={y + 10} stroke={stroke} strokeWidth={1.4} strokeDasharray="4 3" />
                </g>
            );
        case 'blower': {
            const cx = x + w / 2, cy = y + h / 2, r = w / 2;
            return (
                <g>
                    <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={sw} />
                    <path d={`M${cx - r * 0.6} ${cy - r * 0.55} L${cx + r * 0.7} ${cy - r * 0.15} M${cx - r * 0.6} ${cy + r * 0.55} L${cx + r * 0.7} ${cy + r * 0.15}`} stroke={stroke} strokeWidth={1.4} />
                </g>
            );
        }
        default:
            return null;
    }
}

const TONE = { ink: INK, muted: MUTED, alarm: ALARM, accent: ACCENT };

function Legend() {
    const y = FOOTER.y, row = (i: number) => y + 34 + i * 22;
    const COL = [36, 300, 560];
    const label = (col: number, i: number, text: string) =>
        <text x={COL[col] + 56} y={row(i) + 3.5} fontSize={10} fill={INK} fontFamily={FONT}>{text}</text>;
    const lineSample = (i: number, kind: LineKind, text: string) => {
        const s = LINE_STYLE[kind];
        return (
            <g key={text}>
                <line x1={COL[0]} y1={row(i)} x2={COL[0] + 44} y2={row(i)} stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} />
                {label(0, i, text)}
            </g>
        );
    };
    const symbol = (col: number, i: number, text: string, node: React.ReactNode) => (
        <g key={text}>
            <g transform={`translate(${COL[col] + 22} ${row(i)})`}>{node}</g>
            {label(col, i, text)}
        </g>
    );
    const bubble = (dcs: boolean) => (
        <g>
            <circle r={9} fill="#fff" stroke={INK} strokeWidth={1.2} />
            {dcs && <line x1={-9} x2={9} stroke={INK} strokeWidth={1} />}
        </g>
    );
    const body = <path d={BOWTIE} fill="#fff" stroke={INK} strokeWidth={1.2} />;
    return (
        <g>
            <rect x={20} y={y} width={780} height={150} rx={6} fill="#fff" stroke="#CBD5E1" />
            <text x={36} y={y + 18} fontSize={10.5} fontWeight={700} fill={INK} fontFamily={FONT} letterSpacing={1}>LEGEND</text>
            {lineSample(0, 'process', 'Process line')}
            {lineSample(1, 'chemical', 'Minor process / reagent line')}
            {lineSample(2, 'utility', 'Utility line (water, air, heating)')}
            {lineSample(3, 'signal', 'Instrument signal')}
            {lineSample(4, 'impulse', 'Instrument process connection')}
            {symbol(1, 0, 'Field-mounted instrument', bubble(false))}
            {symbol(1, 1, 'Control room / DCS instrument', bubble(true))}
            {symbol(1, 2, 'Manual isolation (gate) valve', body)}
            {symbol(1, 3, 'Control valve', <g>{body}<line y2={-12} stroke={INK} /><path d="M-7 -12 A7 7 0 0 1 7 -12 Z" fill="#fff" stroke={INK} /></g>)}
            {symbol(1, 4, 'Check valve', <g>{body}<path d="M-9 -6 L0 0 L-9 6 Z" fill={INK} /></g>)}
            {symbol(2, 0, 'Pressure safety / relief valve', <g transform="translate(-3 2) scale(0.85)">
                <path d="M-7 10 L7 10 L0 0 Z M0 0 L10 -7 L10 7 Z" fill="#fff" stroke={INK} strokeWidth={1.2} />
                <path d="M0 0 L0 -3 L-4 -5 L4 -8 L-4 -11 L4 -14 L0 -16" fill="none" stroke={INK} strokeWidth={1} />
            </g>)}
            {symbol(2, 1, 'Alarm (H = high, L = low)', <text x={0} y={3.5} textAnchor="middle" fontSize={9} fontWeight={700} fill={ALARM} fontFamily={FONT} textDecoration="underline">LAH</text>)}
            {symbol(2, 2, 'Controller setpoint', <text x={0} y={3.5} textAnchor="middle" fontSize={9} fill={ACCENT} fontFamily={FONT}>SP</text>)}
            {symbol(2, 3, 'Analyzer measurement', <text x={0} y={3.5} textAnchor="middle" fontSize={9} fontWeight={700} fill={ACCENT} fontFamily={FONT}>pH</text>)}
            {symbol(2, 4, 'Click any item for details', <circle r={5} fill={SELECT} />)}
        </g>
    );
}

function TitleBlock({ width }: { width: number }) {
    const x = width - 400, y = FOOTER.y, w = 380;
    const cells = [
        { label: 'DRAWING', value: 'P&ID Generator', bold: true },
        { label: 'DESIGNED BY', value: 'Hekmat Kawas' },
        { label: 'METHOD', value: 'Built with AI-assisted development' },
        { label: 'STATUS', value: 'Conceptual only, not for construction', alarm: true },
    ];
    return (
        <g>
            <rect x={x} y={y} width={w} height={150} rx={6} fill="#fff" stroke={INK} strokeWidth={1.4} />
            {cells.map((c, i) => (
                <g key={c.label}>
                    {i > 0 && <line x1={x} y1={y + i * 37.5} x2={x + w} y2={y + i * 37.5} stroke="#CBD5E1" />}
                    <text x={x + 12} y={y + i * 37.5 + 14} fontSize={8} fontWeight={700} fill={MUTED} fontFamily={FONT} letterSpacing={1}>{c.label}</text>
                    <text x={x + 12} y={y + i * 37.5 + 29} fontSize={c.bold ? 13 : 11} fontWeight={c.bold || c.alarm ? 700 : 500} fill={c.alarm ? ALARM : INK} fontFamily={FONT}>{c.value}</text>
                </g>
            ))}
        </g>
    );
}

interface Props { diagram: Diagram; selected: string | null; onSelect: (id: string | null) => void; fit: boolean }

const PidDiagram = forwardRef<SVGSVGElement, Props>(function PidDiagram({ diagram, selected, onSelect, fit }, ref) {
    const { width, height, prims } = diagram;
    const clickable = (detail: string | undefined, node: React.ReactNode, key: React.Key) =>
        detail ? (
            <g key={key} data-detail={detail} style={{ cursor: 'pointer' }} role="button" tabIndex={0}
                onClick={e => { e.stopPropagation(); onSelect(detail); }}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(detail); } }}>{node}</g>
        ) : <React.Fragment key={key}>{node}</React.Fragment>;

    return (
        <svg
            ref={ref}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${width} ${height}`}
            width={fit ? '100%' : width}
            height={fit ? undefined : height}
            style={{ display: 'block', background: '#fff', maxWidth: fit ? '100%' : 'none' }}
            onClick={() => onSelect(null)}
            role="img"
            aria-label="Generated piping and instrumentation diagram"
        >
            <defs>
                {(['process', 'chemical', 'utility'] as LineKind[]).map(k => (
                    <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={k === 'process' ? 4 : 6} markerHeight={k === 'process' ? 4 : 6} orient="auto-start-reverse">
                        <path d="M0 0 L10 5 L0 10 Z" fill={LINE_STYLE[k].stroke} />
                    </marker>
                ))}
            </defs>
            <rect x={0} y={0} width={width} height={height} fill="#fff" />

            {/* Lines first so symbols sit on top of them */}
            {prims.map((p, i) => p.kind === 'line' && (
                <path key={i} d={path(p.points)} fill="none" stroke={LINE_STYLE[p.line].stroke} strokeWidth={LINE_STYLE[p.line].width}
                    strokeDasharray={LINE_STYLE[p.line].dash} strokeLinejoin="round" markerEnd={p.arrow ? `url(#arrow-${p.line})` : undefined} />
            ))}
            {prims.map((p, i) => {
                const isSel = 'detail' in p && !!p.detail && p.detail === selected;
                switch (p.kind) {
                    case 'equipment': return clickable(p.detail, <Equipment p={p} selected={isSel} />, i);
                    case 'valve': return clickable(p.detail, <Valve p={p} selected={isSel} />, i);
                    case 'psv': return clickable(p.detail, <Psv p={p} selected={isSel} />, i);
                    case 'instrument': return clickable(p.detail, <Instrument p={p} selected={isSel} />, i);
                    case 'text': return clickable(p.detail,
                        <text x={p.x} y={p.y} fontSize={p.size ?? 10} textAnchor={p.anchor ?? 'start'} fontWeight={p.weight === 'bold' ? 700 : 400}
                            fill={isSel ? SELECT : TONE[p.tone ?? 'ink']} fontFamily={FONT}
                            textDecoration={p.detail && p.tone === 'alarm' ? 'underline' : undefined}>{p.text}</text>, i);
                    default: return null;
                }
            })}

            <Legend />
            <TitleBlock width={width} />
        </svg>
    );
});

export default PidDiagram;
