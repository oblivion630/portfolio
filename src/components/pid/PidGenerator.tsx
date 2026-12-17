"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Download, Image as ImageIcon, Printer, Trash2, Maximize2, Minimize2, Plus, Minus, Search, GripVertical, GitBranch } from 'lucide-react';
import { UnitSpec, UnitType, UNIT_TYPES, PRESETS, RULE_BY_ID, newUnit, equipmentTags, searchUnits } from '@/lib/pid/rules';
import { buildDiagram } from '@/lib/pid/layout';
import PidDiagram from './PidDiagram';

const CATEGORIES = ['Storage & mixing', 'Fluid handling', 'Reaction', 'Heat transfer', 'Separation', 'Solids'] as const;

/** Serialise the live SVG at full size so exports don't depend on the on-screen zoom. */
function svgMarkup(svg: SVGSVGElement, width: number, height: number) {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.removeAttribute('style');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

function download(href: string, filename: string) {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
}

/** Which stream a branch from this unit takes: its second product if it has one, otherwise a tee on the outlet. */
function branchStream(u: UnitSpec): string {
    const c = u.options.continue;
    switch (u.type) {
        case 'separator': return c === 'vapour' ? 'liquid' : 'vapour';
        case 'column': return c === 'distillate' ? 'bottoms' : 'distillate';
        case 'centrifuge': return c === 'solids' ? 'centrate' : 'solids';
        case 'thickener': return c === 'overflow' ? 'underflow' : 'overflow';
        case 'cyclone': return c === 'underflow' ? 'overflow' : 'underflow';
        case 'absorber': return 'rich solvent';
        case 'evaporator': return 'vapour';
        default: return 'tee off outlet';
    }
}

function UnitChips({ types, canAdd, onAdd, button }: { types: UnitType[]; canAdd: (t: UnitType) => boolean; onAdd: (t: UnitType) => void; button: string }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {types.map(t => (
                <button key={t} className={`${button} !px-2.5 !py-1.5 !text-xs`} disabled={!canAdd(t)}
                    title={canAdd(t) ? `${UNIT_TYPES[t].label} (${UNIT_TYPES[t].prefix})` : 'v1 draws one air blower'} onClick={() => onAdd(t)}>
                    <Plus size={13} /> {UNIT_TYPES[t].label}
                </button>
            ))}
        </div>
    );
}

export default function PidGenerator() {
    const [units, setUnits] = useState<UnitSpec[]>(() => PRESETS.jacketed.build());
    const [selected, setSelected] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const svgRef = useRef<SVGSVGElement>(null);

    // Fullscreen: the browser's Fullscreen API where it exists, a full-window overlay otherwise (iPhone Safari)
    const stageRef = useRef<HTMLElement>(null);
    const viewRef = useRef<HTMLDivElement>(null);
    const [full, setFull] = useState(false);
    const [scale, setScale] = useState<number | null>(null);   // null = fit the screen
    const enterFull = async () => {
        setScale(null);
        const el = stageRef.current;
        if (el?.requestFullscreen) {
            try { await el.requestFullscreen(); return; } catch { /* fall back to the overlay */ }
        }
        setFull(true);
    };
    const exitFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else setFull(false); };
    useEffect(() => {
        const sync = () => setFull(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', sync);
        return () => document.removeEventListener('fullscreenchange', sync);
    }, []);
    useEffect(() => {
        if (!full) return;
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
        document.addEventListener('keydown', esc);
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
    }, [full]);
    /** Zoom in or out from wherever we are, starting from the fit-to-screen scale. */
    const zoom = (factor: number) => {
        const box = viewRef.current;
        const fitScale = box ? Math.min(box.clientWidth / diagram.width, box.clientHeight / diagram.height) : 1;
        setScale(s => Math.min(3, Math.max(0.2, (s ?? fitScale) * factor)));
    };

    useEffect(() => {
        // ?example=bioleach (or jacketed) opens straight into a preset, so examples can be linked.
        const params = new URLSearchParams(window.location.search);
        const example = params.get('example');
        if (example && example in PRESETS) setUnits(PRESETS[example as keyof typeof PRESETS].build());
        // ?units=tank,pump,column builds any process from a link (unknown names are skipped)
        const list = params.get('units')?.split(',').filter((t): t is UnitType => t in UNIT_TYPES);
        if (list?.length) setUnits(list.map(t => newUnit(t)));
    }, []);

    const diagram = useMemo(() => buildDiagram(units), [units]);
    const tags = useMemo(() => equipmentTags(units), [units]);
    const detail = selected ? diagram.details[selected] : null;
    const hasBlower = units.some(u => u.type === 'blower');

    // ---- Unit list editing ----
    const update = (id: string, patch: Partial<UnitSpec>) => setUnits(us => us.map(u => u.id === id ? { ...u, ...patch } : u));
    const setOption = (u: UnitSpec, key: string, value: boolean | string) => update(u.id, { options: { ...u.options, [key]: value } });
    const moveTo = (id: string, to: number) => setUnits(us => {
        const item = us.find(u => u.id === id)!;
        const rest = us.filter(u => u.id !== id);
        rest.splice(to, 0, item);
        return rest;
    });

    // ---- Drag to reorder ----
    // While dragging, the card follows the pointer and a drop line shows where it will land.
    // `to` is the insert position among the other cards.
    const asideRef = useRef<HTMLElement>(null);
    const cardRefs = useRef<Record<string, HTMLLIElement | null>>({});
    const [drag, setDrag] = useState<{ id: string; startY: number; dy: number; to: number } | null>(null);
    const dropIndex = (id: string, clientY: number) =>
        units.filter(u => u.id !== id).filter(u => {
            const r = cardRefs.current[u.id]?.getBoundingClientRect();
            return r ? r.top + r.height / 2 < clientY : false;
        }).length;
    const onGripDown = (e: React.PointerEvent, id: string, index: number) => {
        e.preventDefault();
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* keep dragging without capture */ }
        setDrag({ id, startY: e.clientY, dy: 0, to: index });
    };
    const onGripMove = (e: React.PointerEvent) => {
        if (!drag) return;
        // Scroll the unit list when dragging near its top or bottom edge
        const box = asideRef.current?.getBoundingClientRect();
        if (box && asideRef.current!.scrollHeight > asideRef.current!.clientHeight) {
            if (e.clientY < box.top + 50) asideRef.current!.scrollBy(0, -12);
            else if (e.clientY > box.bottom - 50) asideRef.current!.scrollBy(0, 12);
        }
        setDrag({ ...drag, dy: e.clientY - drag.startY, to: dropIndex(drag.id, e.clientY) });
    };
    const onGripUp = () => {
        if (drag) moveTo(drag.id, drag.to);
        setDrag(null);
    };
    const onGripKey = (e: React.KeyboardEvent, id: string, index: number) => {
        const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!d || index + d < 0 || index + d >= units.length) return;
        e.preventDefault();
        moveTo(id, index + d);
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-grip="${id}"]`)?.focus());
    };
    const remove = (id: string) => { setUnits(us => us.filter(u => u.id !== id)); setSelected(null); };
    const load = (key: keyof typeof PRESETS) => { setUnits(PRESETS[key].build()); setSelected(null); };
    const matches = useMemo(() => searchUnits(query), [query]);
    const canAdd = (t: UnitType) => !(t === 'blower' && hasBlower);
    const add = (t: UnitType) => { if (canAdd(t)) setUnits(us => [...us, newUnit(t)]); };

    // Which units sit in a branch (for indenting the list), mirroring the layout engine's rule
    const inBranch = useMemo(() => {
        const seen = new Set<string>(), result: Record<string, boolean> = {};
        let branch = false;
        for (const u of units) {
            if (u.type === 'blower') continue;
            if (u.branchFrom && seen.has(u.branchFrom)) branch = true;
            result[u.id] = branch;
            seen.add(u.id);
        }
        return result;
    }, [units]);

    // ---- Exports ----
    const exportSvg = () => {
        if (!svgRef.current) return;
        const blob = new Blob([svgMarkup(svgRef.current, diagram.width, diagram.height)], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        download(url, 'pid-generator.svg');
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const exportPng = () => {
        if (!svgRef.current) return;
        const img = new Image();
        img.onload = () => {
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = diagram.width * scale;
            canvas.height = diagram.height * scale;
            const g = canvas.getContext('2d')!;
            g.fillStyle = '#fff';
            g.fillRect(0, 0, canvas.width, canvas.height);
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(blob => {
                if (!blob) return;
                const url = URL.createObjectURL(blob);
                download(url, 'pid-generator.png');
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }, 'image/png');
        };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup(svgRef.current, diagram.width, diagram.height));
    };

    const button = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-semibold border border-line bg-white text-ink hover:border-accent hover:text-accent transition-colors disabled:opacity-40 disabled:pointer-events-none';

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2 print:hidden">
                <label className="flex items-center gap-2 text-sm font-semibold text-muted">
                    Load example
                    <select value="" onChange={e => e.target.value && load(e.target.value as keyof typeof PRESETS)}
                        className="rounded-md border border-line bg-white px-2 py-2 text-sm font-semibold text-ink outline-none focus:border-accent">
                        <option value="">Choose…</option>
                        {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map(k => <option key={k} value={k}>{PRESETS[k].label}</option>)}
                    </select>
                </label>
                <span className="hidden md:block flex-1" />
                <button className={button} onClick={exportSvg} disabled={!units.length}><Download size={15} /> SVG</button>
                <button className={button} onClick={exportPng} disabled={!units.length}><ImageIcon size={15} /> PNG</button>
                <button className={button} onClick={() => window.print()} disabled={!units.length}><Printer size={15} /> Print / PDF</button>
                <button className={button} onClick={() => { setUnits([]); setSelected(null); }}><Trash2 size={15} /> Clear</button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
                {/* Builder */}
                <aside ref={asideRef} className="rounded-xl border border-line bg-white p-4 space-y-4 print:hidden lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto lg:sticky lg:top-4">
                    <div>
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-accent mb-2">Add a unit (flow order)</h2>
                        <div className="relative">
                            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                            <input type="search" value={query} placeholder="Search units, e.g. column, flash, cyclone"
                                aria-label="Search units" onChange={e => setQuery(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && matches[0]) { add(matches[0]); setQuery(''); } }}
                                className="w-full rounded-md border border-line bg-white py-2 pl-8 pr-2 text-sm text-ink outline-none focus:border-accent" />
                        </div>
                        <div className="mt-2 max-h-64 overflow-y-auto pr-1 space-y-2">
                            {query
                                ? (matches.length
                                    ? <UnitChips types={matches} canAdd={canAdd} onAdd={t => { add(t); setQuery(''); }} button={button} />
                                    : <p className="text-sm text-muted">No unit matches &ldquo;{query}&rdquo;.</p>)
                                : CATEGORIES.map(cat => (
                                    <div key={cat}>
                                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{cat}</div>
                                        <UnitChips types={matches.filter(t => UNIT_TYPES[t].category === cat)} canAdd={canAdd} onAdd={add} button={button} />
                                    </div>
                                ))}
                        </div>
                        {query && matches[0] && <p className="mt-1 text-xs text-muted">Press Enter to add {UNIT_TYPES[matches[0]].label}.</p>}
                    </div>

                    {!units.length && <p className="text-sm text-muted">Add units left to right in flow order, or load an example.</p>}

                    <ol className="space-y-2.5" onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}>
                        {units.map((u, i) => {
                            const others = drag ? units.filter(v => v.id !== drag.id) : [];
                            const dropHere = drag && drag.id !== u.id && others[drag.to]?.id === u.id;
                            const upstream = units.slice(0, i).filter(v => v.type !== 'blower');
                            const source = u.branchFrom ? units.find(v => v.id === u.branchFrom) : undefined;
                            return (
                                <React.Fragment key={u.id}>
                                    {dropHere && <li aria-hidden className="h-1 rounded-full bg-accent" />}
                                    {source && upstream.some(v => v.id === source.id) && (
                                        <li className="flex items-center gap-1.5 pt-1 text-xs font-semibold text-accent">
                                            <GitBranch size={13} /> Branch from {tags[source.id].tag} ({
                                                // Only the first branch from a unit takes its second stream; later ones tee off the outlet
                                                units.slice(0, i).some(v => v.branchFrom === source.id) ? 'tee off outlet' : branchStream(source)})
                                        </li>
                                    )}
                                    <li ref={el => { cardRefs.current[u.id] = el; }}
                                        className={`rounded-lg border border-line bg-paper p-3 ${inBranch[u.id] ? 'ml-3 border-l-4 border-l-accent' : ''} ${drag?.id === u.id ? 'relative z-10 shadow-xl ring-2 ring-accent bg-white' : ''}`}
                                        style={drag?.id === u.id ? { transform: `translateY(${drag.dy}px)` } : undefined}>
                                        <div className="flex items-center gap-2">
                                            <button data-grip={u.id} aria-label={`Reorder ${tags[u.id].tag}: drag, or use the arrow keys`}
                                                className="-ml-1 p-1 text-muted hover:text-accent cursor-grab active:cursor-grabbing touch-none rounded focus-visible:ring-2 focus-visible:ring-accent"
                                                onPointerDown={e => onGripDown(e, u.id, i)} onKeyDown={e => onGripKey(e, u.id, i)}>
                                                <GripVertical size={16} />
                                            </button>
                                            <span className="font-bold text-ink tabular-nums whitespace-nowrap">{tags[u.id].tag}</span>
                                            <span className="flex-1 min-w-0 truncate text-xs text-muted">{UNIT_TYPES[u.type].label}</span>
                                            <button aria-label={`Remove ${tags[u.id].tag}`} className="p-1 text-muted hover:text-red-600" onClick={() => remove(u.id)}><X size={15} /></button>
                                        </div>
                                        <input value={u.service} onChange={e => update(u.id, { service: e.target.value })} aria-label="Service description"
                                            className="mt-2 w-full rounded-md border border-line bg-white px-2 py-1 text-sm text-ink outline-none focus:border-accent" />
                                        {u.type === 'blower' && <p className="mt-1.5 text-xs text-muted">Feeds the air header above the process. Turn on &quot;Aerated&quot; for reactors to connect them.</p>}
                                        {!!UNIT_TYPES[u.type].options.length && (
                                            <div className="mt-2 space-y-1.5">
                                                {UNIT_TYPES[u.type].options.map(o => {
                                                    if (o.kind === 'toggle') return (
                                                        <label key={o.key} className="flex items-center gap-2 text-sm text-body cursor-pointer">
                                                            <input type="checkbox" checked={!!u.options[o.key]} onChange={e => setOption(u, o.key, e.target.checked)} className="accent-[#0E7490]" />
                                                            {o.label}
                                                        </label>
                                                    );
                                                    if (o.kind === 'choice') return (
                                                        <div key={o.key} className="flex items-center gap-2 text-sm">
                                                            <span className="text-body">{o.label}</span>
                                                            <div className="flex rounded-md border border-line bg-white p-0.5">
                                                                {o.choices.map(ch => (
                                                                    <button key={ch.value} onClick={() => setOption(u, o.key, ch.value)}
                                                                        className={`px-2 py-0.5 rounded text-xs font-semibold ${u.options[o.key] === ch.value ? 'bg-ink text-white' : 'text-body'}`}>{ch.label}</button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    );
                                                    return (
                                                        <label key={o.key} className="flex items-center gap-2 text-sm text-body">
                                                            <span className="whitespace-nowrap">{o.label}</span>
                                                            <input value={String(u.options[o.key] ?? '')} placeholder={o.placeholder} onChange={e => setOption(u, o.key, e.target.value)}
                                                                className="w-full min-w-0 rounded-md border border-line bg-white px-2 py-0.5 text-sm outline-none focus:border-accent" />
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        {u.type !== 'blower' && upstream.length > 0 && (
                                            <label className="mt-2 flex items-center gap-2 text-sm text-body">
                                                <GitBranch size={14} className="text-muted flex-shrink-0" />
                                                <span className="whitespace-nowrap">Branch from</span>
                                                <select value={u.branchFrom && upstream.some(v => v.id === u.branchFrom) ? u.branchFrom : ''}
                                                    onChange={e => update(u.id, { branchFrom: e.target.value || undefined })}
                                                    className="w-full min-w-0 rounded-md border border-line bg-white px-1.5 py-0.5 text-sm outline-none focus:border-accent">
                                                    <option value="">None (continue the line)</option>
                                                    {upstream.map(v => <option key={v.id} value={v.id}>{tags[v.id].tag} · {branchStream(v)}</option>)}
                                                </select>
                                            </label>
                                        )}
                                    </li>
                                </React.Fragment>
                            );
                        })}
                        {drag && drag.to === units.length - 1 && units[units.length - 1].id !== drag.id && <li aria-hidden className="h-1 rounded-full bg-accent" />}
                    </ol>
                </aside>

                {/* Drawing */}
                <section ref={stageRef}
                    className={`min-w-0 border border-line bg-white pid-print ${full ? 'fixed inset-0 z-[60] flex flex-col rounded-none' : 'relative rounded-xl'}`}>
                    <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-line text-xs text-muted print:hidden">
                        <span className="min-w-0 truncate">Click any instrument, valve or equipment to see why it is there.</span>
                        {full ? (
                            <div className="flex items-center gap-1">
                                <button aria-label="Zoom out" className="p-1.5 rounded text-ink hover:bg-paper" onClick={() => zoom(1 / 1.25)}><Minus size={15} /></button>
                                <button className="px-2 py-1 rounded font-semibold text-ink hover:bg-paper" onClick={() => setScale(null)}>Fit</button>
                                <button aria-label="Zoom in" className="p-1.5 rounded text-ink hover:bg-paper" onClick={() => zoom(1.25)}><Plus size={15} /></button>
                                <button className="ml-2 inline-flex items-center gap-1 px-2 py-1 rounded font-semibold text-ink hover:text-accent" onClick={exitFull}>
                                    <Minimize2 size={14} /> Exit
                                </button>
                            </div>
                        ) : (
                            <button className="inline-flex items-center gap-1 font-semibold text-ink hover:text-accent whitespace-nowrap" onClick={enterFull} disabled={!units.length}>
                                <Maximize2 size={13} /> Fullscreen
                            </button>
                        )}
                    </div>
                    {diagram.warnings.map(w => <p key={w} className="mx-3 mt-2 rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900 print:hidden">{w}</p>)}
                    <div ref={viewRef} className={full ? 'flex-1 min-h-0 overflow-auto' : 'overflow-x-auto'}>
                        {units.length
                            ? <PidDiagram ref={svgRef} diagram={diagram} selected={selected} onSelect={setSelected}
                                size={!full ? 'width' : scale === null ? 'screen' : scale} />
                            : <div className="h-72 grid place-items-center text-muted text-sm">Your P&amp;ID will appear here.</div>}
                    </div>

                    {/* Click-to-inspect panel: bottom sheet on phones, floating card on desktop */}
                    {detail && (
                        <div role="dialog" aria-label={`${detail.tag} details`}
                            className="fixed inset-x-0 bottom-0 z-50 max-h-[60vh] overflow-y-auto rounded-t-2xl border-t border-line bg-white p-5 shadow-2xl lg:absolute lg:inset-auto lg:top-12 lg:right-3 lg:w-80 lg:rounded-xl lg:border print:hidden">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <div className="text-xs font-semibold uppercase tracking-wider text-accent">{detail.unitTag}</div>
                                    <h3 className="text-lg font-bold text-ink">{detail.tag}</h3>
                                    <p className="text-sm text-muted">{detail.name}</p>
                                </div>
                                <button aria-label="Close" className="p-1 -mr-1 text-muted hover:text-ink" onClick={() => setSelected(null)}><X size={18} /></button>
                            </div>
                            <dl className="mt-3 space-y-3 text-sm">
                                <div><dt className="font-semibold text-ink">What it does</dt><dd className="text-body">{detail.what}</dd></div>
                                <div><dt className="font-semibold text-ink">Why it&apos;s here</dt><dd className="text-body">{RULE_BY_ID[detail.ruleId].why}</dd></div>
                                <div><dt className="font-semibold text-ink">Rule</dt><dd className="text-body">{UNIT_TYPES[RULE_BY_ID[detail.ruleId].unit].label}: {RULE_BY_ID[detail.ruleId].adds}</dd></div>
                            </dl>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
