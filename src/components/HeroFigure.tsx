"use client";

import React, { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import HeroPFD from './HeroPFD';

// Hero flowsheet: small in the hero, click to open it full size
export default function HeroFigure() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open]);

    return (
        <>
            <figure className="relative group rounded-xl overflow-hidden border border-line bg-white shadow-xl">
                <button type="button" onClick={() => setOpen(true)} className="block w-full text-left" aria-label="Enlarge process flow diagram">
                    <HeroPFD />
                    <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-white/90 border border-line px-2 py-1 text-xs text-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                        <Maximize2 size={12} /> Enlarge
                    </span>
                </button>
            </figure>

            {open && (
                <div className="fixed inset-0 z-[60] bg-ink/70 p-4 flex items-center justify-center" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Process flow diagram">
                    <div className="relative w-full max-w-6xl max-h-full overflow-auto rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
                        <button type="button" onClick={() => setOpen(false)} className="absolute top-2 right-2 p-1.5 rounded-md bg-white border border-line text-muted hover:text-ink" aria-label="Close" autoFocus>
                            <X size={16} />
                        </button>
                        <div className="min-w-[720px]"><HeroPFD /></div>
                    </div>
                </div>
            )}
        </>
    );
}
