import React from 'react';

/*
 * Illustrative PFD for the hero: a copper leach – SX – EW circuit.
 * Grinding (100) → agitated leach (200) → CCD washing (300) → solvent extraction (400)
 * → electrowinning (500), with CCD underflow sent to neutralization (600).
 * All geometry is hand-placed on an 800 × 480 grid; lines are drawn first, equipment on top.
 */

const INK = '#0F172A';
const ACCENT = '#0E7490';
const ORGANIC = '#B45309';
const UTILITY = '#94A3B8';
const MUTED = '#64748B';

type Pts = [number, number][];
type Kind = 'process' | 'organic' | 'utility';

const toPoints = (p: Pts) => p.map(q => q.join(',')).join(' ');

const STYLE: Record<Kind, { stroke: string; width: number; dash?: string; marker: string }> = {
    process: { stroke: ACCENT, width: 1.5, marker: 'url(#pfd-arrow-p)' },
    organic: { stroke: ORGANIC, width: 1.5, dash: '5 3', marker: 'url(#pfd-arrow-o)' },
    utility: { stroke: UTILITY, width: 1.2, marker: 'url(#pfd-arrow-u)' },
};

// [points, kind, arrow at end, white halo so it reads as crossing over earlier lines]
const STREAMS: [Pts, Kind, boolean?, boolean?][] = [
    // Grinding
    [[[6, 122], [40, 122]], 'process'],
    [[[120, 126], [128, 126], [128, 172], [132, 172]], 'process'],
    [[[140, 164], [140, 68], [165, 68]], 'process'],
    [[[178, 108], [178, 190], [30, 190], [30, 132], [40, 132]], 'process'],
    [[[178, 60], [178, 45], [236, 45], [236, 80]], 'process'],
    // Leach cascade
    [[[283, 92], [308, 92]], 'process'],
    [[[363, 92], [388, 92]], 'process'],
    [[[443, 92], [452, 92], [452, 82], [495, 82], [495, 95]], 'process'],
    // CCD: underflow forward, overflow countercurrent
    [[[520, 132], [520, 160]], 'process', false],
    [[[528, 168], [567, 168], [567, 108], [578, 108]], 'process'],
    [[[615, 132], [615, 160]], 'process', false],
    [[[623, 168], [662, 168], [662, 108], [673, 108]], 'process'],
    [[[710, 132], [710, 160]], 'process', false],
    [[[718, 168], [740, 168], [740, 300]], 'process'],
    [[[685, 95], [685, 70], [640, 70], [640, 95]], 'process'],
    [[[590, 95], [590, 70], [545, 70], [545, 95]], 'process'],
    // PLS to storage and SX
    [[[483, 100], [465, 100], [465, 255], [650, 255], [650, 305]], 'process'],
    [[[660, 365], [660, 390]], 'process', false],
    [[[652, 398], [587, 398], [587, 345]], 'process'],
    [[[480, 340], [450, 340]], 'process'],
    [[[330, 340], [318, 340], [318, 418]], 'process', false],
    // Strip ↔ EW electrolyte loop
    [[[170, 340], [135, 340]], 'process'],
    [[[95, 365], [95, 385], [277, 385], [277, 345]], 'process'],
    [[[45, 365], [45, 408]], 'process'],
    // Neutralization discharge
    [[[757, 365], [757, 390]], 'process', false],
    [[[765, 398], [796, 398]], 'process'],
    // Organic loop: E2 → E1 → S1 → E2
    [[[330, 320], [325, 320], [325, 290], [578, 290], [578, 312]], 'organic'],
    [[[170, 320], [165, 320], [165, 280], [428, 280], [428, 312]], 'organic', true, true],
    [[[480, 320], [475, 320], [475, 270], [300, 270], [300, 325], [290, 325]], 'organic', true, true],
    // Utilities
    [[[268, 40], [268, 80]], 'utility'],
    [[[209, 175], [400, 175]], 'utility', false],
    [[[240, 175], [240, 150]], 'utility'],
    [[[320, 175], [320, 150]], 'utility'],
    [[[400, 175], [400, 150]], 'utility'],
    [[[792, 105], [747, 105]], 'utility'],
    [[[797, 318], [785, 318]], 'utility'],
];

// Stream numbers [x, y, n]
const STREAM_TAGS: [number, number, number][] = [
    [22, 122, 1], [207, 45, 2], [474, 82, 3], [465, 200, 4], [560, 255, 5], [740, 240, 6],
    [388, 270, 7], [152, 340, 8], [318, 385, 9], [780, 398, 10], [770, 105, 11],
];

const eq = { fill: 'white', stroke: INK, strokeWidth: 1.4 };

function Tag({ x, y, children, anchor = 'middle' }: { x: number; y: number; children: React.ReactNode; anchor?: 'start' | 'middle' | 'end' }) {
    return <text x={x} y={y} textAnchor={anchor} fontSize={9} fill={INK}>{children}</text>;
}

function Pump({ cx, cy }: { cx: number; cy: number }) {
    return (
        <g>
            <polygon points={`${cx - 6},${cy + 5} ${cx + 6},${cy + 5} ${cx + 8},${cy + 11} ${cx - 8},${cy + 11}`} {...eq} />
            <circle cx={cx} cy={cy} r={8} {...eq} />
            <polygon points={`${cx - 3},${cy - 4} ${cx + 4},${cy} ${cx - 3},${cy + 4}`} fill={INK} />
        </g>
    );
}

function AgitatedTank({ x, y, w, h, tag }: { x: number; y: number; w: number; h: number; tag: string }) {
    const cx = x + w / 2, imp = y + h - 25;
    return (
        <g>
            <rect x={x} y={y} width={w} height={h} rx={3} {...eq} />
            <rect x={cx - 4} y={y - 10} width={8} height={8} fill={INK} />
            <line x1={cx} y1={y - 2} x2={cx} y2={imp} stroke={INK} strokeWidth={1.2} />
            <line x1={cx - 9} y1={imp} x2={cx + 9} y2={imp} stroke={INK} strokeWidth={2.2} />
            <Tag x={cx} y={y + h - 6}>{tag}</Tag>
        </g>
    );
}

function Thickener({ c, tag }: { c: number; tag: string }) {
    return (
        <g>
            <path d={`M${c - 37},95 V118 L${c - 5},132 H${c + 5} L${c + 37},118 V95`} {...eq} />
            <line x1={c - 20} y1={92} x2={c + 20} y2={92} stroke={INK} strokeWidth={1.4} />
            <rect x={c - 6} y={84} width={12} height={8} fill={INK} />
            <line x1={c} y1={92} x2={c} y2={125} stroke={INK} strokeWidth={1.2} />
            <polyline points={`${c - 26},116 ${c},125 ${c + 26},116`} fill="none" stroke={INK} strokeWidth={1.2} />
            <Tag x={c + 10} y={148} anchor="start">{tag}</Tag>
        </g>
    );
}

// Mixer-settler: settler on the left, mixer box on the right; dashed line is the organic/aqueous interface
function MixerSettler({ x, tag }: { x: number; tag: string }) {
    const m = x + 94;
    return (
        <g>
            <rect x={x} y={315} width={94} height={30} {...eq} />
            <line x1={x + 4} y1={331} x2={x + 90} y2={331} stroke={MUTED} strokeWidth={0.8} strokeDasharray="3 2" />
            <rect x={m} y={312} width={26} height={33} {...eq} />
            <rect x={m + 9} y={302} width={8} height={8} fill={INK} />
            <line x1={m + 13} y1={310} x2={m + 13} y2={335} stroke={INK} strokeWidth={1.2} />
            <line x1={m + 6} y1={335} x2={m + 20} y2={335} stroke={INK} strokeWidth={2.2} />
            <Tag x={x + 60} y={360}>{tag}</Tag>
        </g>
    );
}

export default function HeroPFD() {
    return (
        <svg
            viewBox="0 0 800 480"
            className="w-full h-auto font-mono"
            role="img"
            aria-label="Illustrative process flow diagram of a copper leach, solvent extraction and electrowinning circuit"
        >
            <defs>
                <pattern id="pfd-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M20 0H0V20" fill="none" stroke="#EEF2F6" strokeWidth={1} />
                </pattern>
                {(['p', 'o', 'u'] as const).map(k => (
                    <marker key={k} id={`pfd-arrow-${k}`} viewBox="0 0 10 10" refX={10} refY={5}
                        markerWidth={7} markerHeight={7} markerUnits="userSpaceOnUse" orient="auto">
                        <path d="M0,0 L10,5 L0,10 z" fill={k === 'p' ? ACCENT : k === 'o' ? ORGANIC : UTILITY} />
                    </marker>
                ))}
            </defs>
            <rect width={800} height={480} fill="url(#pfd-grid)" />

            {/* Section headers */}
            <g fontSize={9} fill={MUTED} letterSpacing={1.5} textAnchor="middle">
                <text x={90} y={18}>GRINDING</text>
                <text x={335} y={18}>LEACH</text>
                <text x={615} y={18}>CCD WASHING</text>
                <text x={80} y={240}>ELECTROWINNING</text>
                <text x={385} y={240}>SOLVENT EXTRACTION</text>
            </g>

            {/* Streams */}
            {STREAMS.map(([p, kind, arrow = true, halo], i) => {
                const s = STYLE[kind];
                return (
                    <g key={i}>
                        {halo && <polyline points={toPoints(p)} fill="none" stroke="white" strokeWidth={5} />}
                        <polyline points={toPoints(p)} fill="none" stroke={s.stroke} strokeWidth={s.width}
                            strokeDasharray={s.dash} markerEnd={arrow ? s.marker : undefined} />
                        {kind !== 'utility' && (
                            <polyline points={toPoints(p)} fill="none" stroke={kind === 'process' ? '#67E8F9' : '#FCD34D'}
                                strokeWidth={1.5} strokeDasharray="2 18" className="pfd-flow" />
                        )}
                    </g>
                );
            })}

            {/* Stream labels */}
            <g fontSize={9} fill={MUTED}>
                <text x={8} y={113}>Ore</text>
                <text x={268} y={34} textAnchor="middle">H₂SO₄ + raffinate</text>
                <text x={600} y={249} textAnchor="middle">PLS</text>
                <text x={770} y={93} textAnchor="middle">Wash water</text>
                <text x={797} y={296} textAnchor="end">Lime</text>
                <text x={45} y={422} textAnchor="middle">Cu cathode</text>
                <text x={796} y={421} textAnchor="end">To TSF</text>
                <text x={332} y={429}>To TK-201</text>
            </g>

            {/* Grinding */}
            <polygon points="40,118 50,110 110,110 120,118 120,134 110,142 50,142 40,134" {...eq} />
            <line x1={62} y1={110} x2={62} y2={142} stroke={INK} strokeWidth={1} />
            <line x1={98} y1={110} x2={98} y2={142} stroke={INK} strokeWidth={1} />
            <Tag x={80} y={129}>ML-101</Tag>
            <Pump cx={140} cy={172} />
            <Tag x={140} y={203}>P-101</Tag>
            <rect x={165} y={60} width={26} height={16} {...eq} />
            <polygon points="165,76 191,76 181,108 175,108" {...eq} />
            <Tag x={160} y={56} anchor="end">CY-101</Tag>

            {/* Leach */}
            <circle cx={200} cy={175} r={9} {...eq} />
            <path d="M194,171 L206,175 L194,179" fill="none" stroke={INK} strokeWidth={1.2} />
            <Tag x={200} y={161}>B-201</Tag>
            <AgitatedTank x={228} y={80} w={55} h={70} tag="TK-201" />
            <AgitatedTank x={308} y={80} w={55} h={70} tag="TK-202" />
            <AgitatedTank x={388} y={80} w={55} h={70} tag="TK-203" />

            {/* CCD */}
            <Thickener c={520} tag="TH-301" />
            <Thickener c={615} tag="TH-302" />
            <Thickener c={710} tag="TH-303" />
            {[520, 615, 710].map((c, i) => (
                <g key={c}>
                    <Pump cx={c} cy={168} />
                    <Tag x={c} y={192}>P-30{i + 1}</Tag>
                </g>
            ))}

            {/* PLS storage + SX */}
            <rect x={630} y={305} width={60} height={60} rx={3} {...eq} />
            <Tag x={660} y={339}>TK-401</Tag>
            <Pump cx={660} cy={398} />
            <Tag x={672} y={420} anchor="start">P-401</Tag>
            <MixerSettler x={480} tag="MS-402 · E1" />
            <MixerSettler x={330} tag="MS-403 · E2" />
            <MixerSettler x={170} tag="MS-404 · S1" />

            {/* EW */}
            <rect x={55} y={272} width={50} height={18} {...eq} />
            <text x={80} y={284} textAnchor="middle" fontSize={8} fill={INK}>RT-501</text>
            <line x1={70} y1={290} x2={70} y2={305} stroke={INK} strokeWidth={1} />
            <line x1={90} y1={290} x2={90} y2={305} stroke={INK} strokeWidth={1} />
            <rect x={25} y={305} width={110} height={60} rx={2} {...eq} />
            {Array.from({ length: 12 }, (_, i) => (
                <line key={i} x1={33 + i * 8.5} y1={i % 2 ? 313 : 311} x2={33 + i * 8.5} y2={i % 2 ? 352 : 356}
                    stroke={i % 2 ? MUTED : INK} strokeWidth={i % 2 ? 1 : 1.6} />
            ))}
            <Tag x={120} y={378}>EW-501</Tag>

            {/* Neutralization */}
            <AgitatedTank x={730} y={300} w={55} h={65} tag="TK-601" />
            <Pump cx={757} cy={398} />
            <Tag x={745} y={402} anchor="end">P-601</Tag>

            {/* Off-page connector: raffinate back to leach */}
            <polygon points="310,418 326,418 326,428 318,435 310,428" fill="white" stroke={ACCENT} strokeWidth={1.4} />

            {/* Stream numbers */}
            {STREAM_TAGS.map(([x, y, n]) => (
                <g key={n}>
                    <polygon points={`${x},${y - 7} ${x + 7},${y} ${x},${y + 7} ${x - 7},${y}`} fill="white" stroke={INK} strokeWidth={1} />
                    <text x={x} y={y + 2.8} textAnchor="middle" fontSize={7} fill={INK}>{n}</text>
                </g>
            ))}

            {/* Legend */}
            <g fontSize={8.5} fill={MUTED}>
                <line x1={20} y1={458} x2={42} y2={458} stroke={ACCENT} strokeWidth={1.5} />
                <text x={47} y={461}>Aqueous / slurry</text>
                <line x1={140} y1={458} x2={162} y2={458} stroke={ORGANIC} strokeWidth={1.5} strokeDasharray="5 3" />
                <text x={167} y={461}>Organic</text>
                <line x1={218} y1={458} x2={240} y2={458} stroke={UTILITY} strokeWidth={1.2} />
                <text x={245} y={461}>Utility</text>
            </g>

            {/* Title block */}
            <rect x={470} y={440} width={325} height={34} fill="white" stroke={INK} strokeWidth={1.2} />
            <line x1={700} y1={440} x2={700} y2={474} stroke={INK} strokeWidth={1} />
            <text x={480} y={454} fontSize={10} fontWeight={700} fill={INK}>LEACH – SX – EW FLOWSHEET</text>
            <text x={480} y={467} fontSize={8} fill={MUTED}>Illustrative PFD · conceptual only</text>
            <text x={747} y={454} fontSize={8.5} textAnchor="middle" fill={INK}>PFD-001</text>
            <text x={747} y={467} fontSize={8} textAnchor="middle" fill={MUTED}>REV A</text>
        </svg>
    );
}
