export interface Project {
    id: string;
    title: string;
    category: string;
    impact: string; // 1-line impact statement
    tools: string[];
    description: string;
    bullets: string[]; // Achievements
    problem?: string;
    solution?: string;
    results?: string; // Detailed metrics
    links?: { label: string; url: string }[];
    featured?: boolean;
}

export interface Experience {
    id: string;
    role: string;
    company: string;
    location: string;
    date: string;
    bullets: string[];
}

export interface Profile {
    name: string;
    title: string;
    tagline: string;
    location: string;
    email: string;
    linkedin: string;
    resumeUrl: string;
    stats: { value: string; label: string; gauge: number }[]; // gauge: needle position 0–1
    about: {
        summary: string;
        highlights: string[];
        education: {
            degree: string;
            school: string;
            graduation: string;
            gpa?: string;
        }
    };
    skills: {
        category: string;
        items: string[];
    }[];
    experience: Experience[];
    projects: Project[];
}

export const profile: Profile = {
    name: "Hekmat Kawas",
    title: "B.Eng. Chemical Engineering (Dec 2026) · Process & Metallurgy",
    tagline: "Open to full-time new graduate roles in process engineering, metallurgy, and R&D. Bridging pilot-scale operations, process design, and data-driven optimization.",
    location: "Toronto, ON",
    email: "kawas.hekmat@gmail.com",
    linkedin: "https://linkedin.com/in/hekmat-kawas/",
    resumeUrl: "/resume.pdf",
    stats: [
        { value: "$725K+", label: "recurring revenue from 75+ formulations taken to production", gauge: 0.85 },
        { value: "89 → 91%", label: "Mg extraction after optimizing a pilot-scale HCl leach", gauge: 0.91 },
        { value: "23%", label: "faster filtration from a redesigned startup procedure", gauge: 0.6 },
        { value: "15,000 t/yr", label: "lithium recycling plant designed (capstone)", gauge: 0.75 },
    ],
    about: {
        summary: "B.Eng, Chemical Engineering (Dec 2026) from Toronto Metropolitan University. As a Junior Metallurgist at Process Research Ortech, I ran a 5-stage continuous pilot bioleaching circuit, improved filtration and leach procedures, and commissioned pilot equipment. Before that, at Protech Group, I took 75+ powder coating formulations from R&D into full-scale production. I'm open to full-time process engineering and metallurgy roles.",
        highlights: [
            "Mass & energy balances, equipment & piping sizing (NPSH)",
            "PFDs, P&IDs (ISA 5.1), process control (pH, ORP, DO)",
            "Pilot plant operation, bioleaching and acid leaching, commissioning",
            "Root cause analysis, risk assessment, SOP development (WHMIS)",
            "Filter press & vacuum filtration, hazardous material handling",
            "Aspen Plus, Aspen HYSYS, Python, SolidWorks, Excel, MATLAB"
        ],
        education: {
            degree: "B.Eng, Chemical Engineering (Dec 2026)",
            school: "Toronto Metropolitan University",
            graduation: "Completed",
            gpa: undefined,
        }
    },
    skills: [
        {
            category: "Process Engineering",
            items: ["Mass & energy balances", "Equipment & piping sizing (NPSH)", "PFDs", "P&IDs (ISA 5.1)", "Process control (pH, ORP, DO)", "Commissioning", "Root cause analysis", "Risk assessment"]
        },
        {
            category: "Software & Programming Languages",
            items: ["Aspen Plus", "Aspen HYSYS", "Python", "SolidWorks", "Excel", "MATLAB"]
        },
        {
            category: "Lab & Process Skills",
            items: ["Bioleaching and acid leaching", "Pilot plant operation", "Filter press & vacuum filtration", "Hazardous material handling (WHMIS)", "SOP development"]
        }
    ],
    experience: [
        {
            id: "exp2",
            role: "Junior Metallurgist",
            company: "Process Research Ortech Inc.",
            location: "Mississauga, ON",
            date: "May 2026 – Dec 2026",
            bullets: [
                "Operated a 5-stage continuous pilot bioleaching circuit recovering nickel from sulphide tailings, controlling pH, ORP, dissolved oxygen and temperature through acid/base dosing and aeration",
                "Redesigned the filter press startup procedure, replacing manual bucket recirculation with a direct filtrate return to the feed drum; adopted as standard practice, cutting filtration time by 23%",
                "Optimized Mg extraction for a pilot-scale HCl leach by testing 10–20% acid in the lab and showing extraction plateaued above 16%; set 16% as the operating point, raising extraction from 89% to 91% without excess acid use",
                "Solved a filtration failure in the NaOH leach of MgCl₂ residue, where the viscous slurry could not be filter-pressed: proposed water dilution and vacuum filtration, enabling recovery of 93% purity silica",
                "Eliminated recurring acid leaks by recommissioning acid-resistant piping from a previous pilot setup, and caught dosing pump drift through timed flow checks, cutting chemical use by 5% and downtime by 1 h/day",
                "Co-authored a technical report on pilot leach results, contributing the mass and energy balances and 3 SOPs for HCl charging and acid transfers; used the SOPs to train a new hire on safe acid handling"
            ]
        },
        {
            id: "exp1",
            role: "R&D Lab Technician",
            company: "Protech Group",
            location: "Toronto, ON",
            date: "Jan 2025 – Aug 2025",
            bullets: [
                "Developed and validated powder coating formulations (mixing, extrusion, grinding), moving 75+ into full-scale production: 70 t/yr and $725K+ in recurring revenue",
                "Resolved 5+ contamination cases through root cause analysis, isolating raw materials, equipment and process steps to raise batch pass rates by 20% and add $15K+ in profit",
                "Analyzed Excel batch data (resin ratio, cure time, pigment load) to find success drivers, saving 5 hours per formulation",
                "Digitized batch records for 200+ formulations, cutting retrieval time and downtime by 7% ($10.5K+ annual savings)",
                "Troubleshot dispersion and formulation-balance failures in client samples, adjusting formulations, grinding, bake times and extruder settings until samples passed client evaluation"
            ]
        },
    ],
    projects: [
        {
            id: "p1",
            title: "Lithium Recycling Plant Design (Capstone)",
            category: "Process Design",
            impact: "Designed a 15,000 t/yr battery bioleaching plant recovering ~86% Li as Li₂CO₃.",
            tools: ["Bioleaching", "Mass & Energy Balances", "Equipment & Piping Sizing", "Risk Assessment"],
            description: "Capstone design of a 15,000 t/yr battery bioleaching plant using batch bioleaching reactors, with ~86% lithium recovery as Li₂CO₃ (~1,930 t/yr).",
            featured: true,
            bullets: [
                "Sized equipment and piping, including 2 bioleaching batch reactors (54 m³ each), 4 membrane filter presses, and 35 pipelines and pumps with pressure drop and NPSH checks",
                "Built mass balances for a 15,000 t/yr battery bioleaching plant, with ~86% Li recovery as Li₂CO₃ (~1,930 t/yr)",
                "Completed energy balances for 15 major units (incl. 443 kW aeration compressors, 325 kW heat exchanger) and the risk assessment"
            ],
            links: [
                { label: "Report 1 (Nov 2025)", url: "/projects/lithium-recycling-report.pdf" },
                { label: "Report 2 (Mar 2026)", url: "/projects/lithium-recycling-report-2.pdf" }
            ]
        },
        {
            id: "p4",
            title: "Rule-Based P&ID Generator",
            category: "Process Control",
            impact: "Interactive tool that turns a process sketch into a conceptual P&ID with ISA 5.1 tags and explained control loops.",
            tools: ["P&IDs", "ISA 5.1", "Control Philosophy", "AI-Assisted Development"],
            description: "Users search for and add units in flow order (tanks, pumps, reactors, exchangers, distillation columns, separators, compressors, crystallizers, thickeners and more), and the generator applies my control philosophy rules to add standard instrumentation, valves and control loops, tag them to ISA 5.1, and draw the diagram. Clicking any item explains why it is there.",
            featured: true,
            bullets: [
                "Defined control philosophy for 17 unit types and built an AI-assisted tool that generates ISA 5.1-tagged P&IDs",
                "Each instrument, valve and control loop is explained on click",
                "Includes a 5-stage continuous bioleaching circuit example, modelled on the pilot circuit I operated."
            ],
            links: [
                { label: "Open P&ID Generator", url: "/pid-generator" },
                { label: "Rules Cheat Sheet", url: "/projects/pid-rules-cheat-sheet.md" }
            ]
        },
        {
            id: "p3",
            title: "Process Equipment Sizing Program",
            category: "Coding",
            impact: "Built a Python app for pump, pipe hydraulics and reactor sizing.",
            tools: ["Python", "Fluid Mechanics", "Design Correlations"],
            description: "Developed a Python-based process equipment sizing application integrating fluid mechanics and reaction engineering to evaluate pump performance, pipe hydraulics, and reactor sizing under user-defined conditions.",
            featured: true,
            bullets: [
                "Built a Python app for pump, pipe hydraulics and reactor sizing (flow regime, friction factor, TDH correlations)",
                "Ported to a live in-browser calculator, extended with heat exchanger, storage tank, PFR and flash drum modules."
            ],
            links: [
                { label: "Open Calculator", url: "/calculator" }
            ]
        },
        {
            id: "p2",
            title: "Liquid-Liquid Blending Unit Design",
            category: "Equipment Design",
            impact: "Designed a stirred-tank blending system in SolidWorks.",
            tools: ["SolidWorks", "Process Control", "Impeller Design"],
            description: "Designed a stirred-tank blending system for miscible liquids in SolidWorks, optimizing impeller/tank geometry and control strategy.",
            featured: true,
            bullets: [
                "Designed a stirred-tank blending system in SolidWorks, optimizing impeller/tank geometry and control strategy"
            ],
            links: [
                { label: "View 3D Model", url: "/projects/blending-unit-3d.html" },
                { label: "Design Report", url: "/projects/blending-unit-design.pdf" }
            ]
        }
    ]
};
