import type { Metadata } from 'next';
import PidGenerator from '@/components/pid/PidGenerator';
import { RULES, UNIT_TYPES, UnitType } from '@/lib/pid/rules';
import { profile } from '@/data/profile';

export const metadata: Metadata = {
    title: `P&ID Generator | ${profile.name}`,
    description: 'Build a simple process and get a conceptual P&ID with ISA 5.1 tags, standard instrumentation and control loops, each explained.',
};

const UNIT_ORDER = Object.keys(UNIT_TYPES) as UnitType[];

export default function PidGeneratorPage() {
    return (
        <main className="min-h-screen">
            <header className="border-b border-line bg-white print:hidden">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
                    <a href="/" className="font-bold text-ink hover:text-accent">{profile.name}</a>
                    <a href="/projects/pid-rules-cheat-sheet.md" download className="text-sm font-medium text-muted hover:text-accent">
                        Download rules cheat sheet
                    </a>
                </div>
            </header>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-12">
                <section className="max-w-3xl print:hidden">
                    <div className="text-xs font-semibold tracking-[0.18em] uppercase text-accent mb-2">Process control</div>
                    <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-ink">Rule-Based P&amp;ID Generator</h1>
                    <div className="mt-4 space-y-3 text-body leading-relaxed">
                        <p>
                            A piping and instrumentation diagram (P&amp;ID) shows a process&apos;s equipment, piping, valves and
                            instruments, and how the control loops tie them together. It is the drawing operators, engineers and
                            safety reviews work from.
                        </p>
                        <p>
                            Add units in flow order and choose their options. The generator applies a control philosophy to each
                            unit, adding the standard instruments, valves and loops, tags everything to ISA 5.1, and draws the result.
                            Drag units to reorder them, branch a stream off any unit, and click anything on the drawing
                            to see why it is there.
                        </p>
                        <p>
                            I defined the control philosophy rules below and implemented the tool with AI-assisted development.
                        </p>
                    </div>
                </section>

                <PidGenerator />

                <section className="print:hidden">
                    <div className="text-xs font-semibold tracking-[0.18em] uppercase text-accent mb-2">Engineering logic</div>
                    <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">Control philosophy</h2>
                    <p className="mt-2 mb-6 text-body max-w-3xl">
                        Every rule the generator applies, and the reasoning behind it. The drawing and this table are generated
                        from the same rule set, so they always match.
                    </p>
                    <div className="overflow-x-auto rounded-xl border border-line bg-white">
                        <table className="w-full text-sm">
                            <thead className="bg-paper text-left">
                                <tr>
                                    <th className="px-4 py-3 font-semibold text-ink w-36">Unit</th>
                                    <th className="px-4 py-3 font-semibold text-ink w-72">Instrument / loop</th>
                                    <th className="px-4 py-3 font-semibold text-ink">Why</th>
                                </tr>
                            </thead>
                            <tbody>
                                {UNIT_ORDER.flatMap(type => RULES.filter(r => r.unit === type).map((r, i, group) => (
                                    <tr key={r.id} className="border-t border-line align-top">
                                        {i === 0 && (
                                            <td rowSpan={group.length} className="px-4 py-3 font-semibold text-ink bg-paper/60">
                                                {UNIT_TYPES[type].label}
                                                <div className="text-xs font-normal text-muted">{UNIT_TYPES[type].prefix}-{UNIT_TYPES[type].series + 1}</div>
                                            </td>
                                        )}
                                        <td className="px-4 py-3 text-ink">
                                            {r.adds}
                                            {r.when && (
                                                <div className="mt-1 text-xs text-muted">
                                                    {r.when.startsWith('!') ? 'Default' : 'Option'}{r.extension ? ' · added beyond the original brief' : ''}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-body">{r.why}</td>
                                    </tr>
                                )))}
                            </tbody>
                        </table>
                    </div>
                    <p className="mt-4 text-sm text-muted">
                        Tagging follows ISA 5.1: the first letter is the measured variable (T temperature, L level, P pressure,
                        F flow, A analysis) and the following letters are the function (T transmitter, I indicator, C controller,
                        V valve, AH/AL alarms). Each equipment type has its own number series, so a loop number always matches its
                        equipment (TIC-301 belongs to R-301). Analyzer loops on one reactor are told apart by suffix: A = pH, B = DO, C = ORP.
                    </p>
                </section>
            </div>
        </main>
    );
}
