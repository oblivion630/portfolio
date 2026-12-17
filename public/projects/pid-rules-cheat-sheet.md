# P&ID Generator: Control Rules Cheat Sheet

Plain-language notes on every rule the generator applies, written for interview prep.
For each loop: what it does, why it is built that way, and the follow-up question you are likely to get.

---

## How to read a tag (ISA 5.1)

- **First letter = what is measured:** T temperature, L level, P pressure, F flow, A analysis (pH, DO, ORP), PD differential pressure.
- **Next letters = what the instrument does:** T transmitter, I indicator, C controller, V valve, AH / AL high and low alarm, SV safety valve.
- **Number = the loop.** It matches the equipment it serves: TIC-301 belongs to R-301.
- **Number series per equipment type:** tanks 100s, pumps 200s, reactors 300s, exchangers 400s, filters 500s, blowers 600s, separators 700s, columns 800s, absorbers 900s, then 1000s and up for the rest (MX-1001, CR-1101 …). This keeps every tag unique. Without it, R-101 and E-101 would both have a TIC-101.
- **Suffixes** tell apart loops of the same type on one unit: AIC-301A (pH), AIC-301B (DO), AI-301C (ORP).
- **Bubble with a line through it** = in the control room (DCS). **Plain bubble** = mounted in the field.

**A loop reads left to right:** the transmitter measures, the controller compares the measurement to the setpoint, and the final element (usually a control valve) moves to correct it. FT-201 → FIC-201 → FV-201 is one flow loop.

---

## Tank

**Level: LT → LI with LAH / LAL**
- The level transmitter sends the level to an indicator in the control room, which raises a high alarm and a low alarm.
- **Why:** operators need to see inventory. The high alarm warns before an overflow, and the low alarm warns before the pump downstream runs dry and gets damaged.
- **Likely question:** *"Why indicate rather than control the tank level?"* A storage tank is a buffer, so its level is meant to swing. The alarms protect the limits without fighting the swings.

**Vent to atmosphere**
- **Why:** when liquid flows in, the gas above it must escape, and when liquid flows out, air must get in. Without a vent, the tank would pressurise or pull a vacuum and could collapse.

**Manual isolation valve on the outlet**
- **Why:** it lets you isolate the tank for maintenance.

---

## Pump

**Isolation valves on suction and discharge**
- **Why:** you can close both and remove the pump without draining the whole system.

**Check valve on the discharge**
- **Why:** when the pump stops, liquid downstream wants to flow backwards. The check valve stops backflow, which would otherwise spin the pump in reverse and could drain the line.

**PI on the discharge**
- **Why:** a quick local check that the pump is actually making pressure. It is very useful for troubleshooting, for example a worn impeller or a blocked suction.

**Flow control (option): FT → FIC → FV on the DISCHARGE**
- **Why discharge, not suction:** throttling the suction lowers the pressure at the pump inlet. If it drops below the liquid's vapour pressure plus a margin (NPSH required), the liquid flashes and the pump **cavitates**, causing noise, vibration and impeller damage.
- **Likely question:** *"Where do you put the control valve on a centrifugal pump, and why?"* On the discharge, to protect NPSH available.

---

## Reactor (CSTR)

**Agitator**
- **Why:** it keeps the contents well mixed, so the composition and temperature are the same everywhere. That is the core assumption of a CSTR.

**Temperature: TT → TIC → TV on the UTILITY line, plus TAH**
- The controller adjusts the cooling or heating medium flowing through the jacket.
- **Why on the utility side:** you change the heat removed or added without touching the process flow. Throttling the process flow to control temperature would change the residence time and production rate.
- **TAH:** a high-temperature alarm warns of a runaway or a cooling failure. It matters most for exothermic reactions.
- **Likely question:** *"Why not control reactor temperature with the feed?"* The feed rate sets production and residence time. Temperature is handled by the heat balance, so you manipulate the utility.

**Level: LT → LIC → LV on the OUTLET**
- **Why the outlet:** in a continuous reactor, level sets the liquid volume, and with it the **residence time** (τ = V / Q). The feed rate is usually set upstream, so level is held by adjusting how much leaves.
- **Likely question:** *"Why is the level control valve on the reactor outlet?"* Because the inlet flow is the throughput set by the upstream process. Controlling level on the outlet holds the volume, and therefore the residence time, without disturbing the feed.

**Gravity overflow (option, added beyond the original brief): LT → LI with LAH, no control valve**
- In reactors in series by overflow (common in bioleaching), the overflow nozzle height fixes the level.
- **Why no LV:** a control valve would just fight the overflow. A high-level alarm is still needed in case the overflow line blocks.

**PI on the vessel**
- **Why:** a local check of vessel pressure.

**Pressurized (option): PT → PIC → PV on the off-gas, plus a PSV**
- The pressure controller holds pressure by venting off-gas.
- The **PSV** (pressure safety valve) is the independent, mechanical last line of defence. It opens by itself if pressure exceeds the design rating and discharges to a safe location, such as a flare or scrubber.
- **Likely question:** *"Why have both a PIC and a PSV?"* The PIC is for normal control and can fail. The PSV needs no power or signal and protects the vessel if everything else fails. Control and protection should be independent layers.

**pH control (option): AT (pH) → AIC → dosing pump speed**
- The controller speeds up or slows down a metering pump that adds acid or base.
- **Why:** many reactions only work in a narrow pH window. Bioleaching microbes, for example, are typically most active around pH 1.5 to 2.0. Adjusting pump speed gives fine, continuous reagent addition.
- **Likely question:** *"Why is pH control hard?"* The response is very non-linear near neutral pH, so a small reagent change can swing pH a lot. Careful tuning and small dosing steps help.

**Aerated (option): AT (DO) → AIC → air supply control valve**
- A dissolved-oxygen analyzer adjusts the air valve on that reactor's branch of the air header. On a single-reactor system, it could adjust the blower speed instead.
- **Why:** biological and oxidation processes need a controlled oxygen supply. Too little stalls the reaction, and too much wastes blower energy.
- **Likely question:** *"With one blower feeding five reactors, how do you control each reactor's DO?"* Each reactor gets its own air control valve on its branch, and the blower keeps the header pressure up.

**ORP monitoring (option): AT (ORP) → AI**
- **Why:** oxidation-reduction potential shows the oxidising conditions. In bioleaching, it tracks the ferric-to-ferrous iron ratio and microbial activity. It is usually **monitored, not controlled**, because there isn't one simple valve that sets ORP directly.

---

## Heat exchanger

**Temperature: TT on the process OUTLET → TIC → TV on the UTILITY INLET**
- **Why measure the process outlet:** the outlet temperature is the thing you actually care about.
- **Why manipulate the utility:** changing the cooling or heating flow changes the heat duty (Q = U·A·ΔT_lm) without restricting the process stream.

**TI on the process inlet and outlet**
- **Why:** comparing temperatures shows the approach and whether the exchanger is **fouling**. If the duty slowly drops at the same utility flow, the surfaces need cleaning.

**Thermal relief (option): PSV on the utility side**
- **Why:** if liquid is trapped between two closed valves and gets heated, for example by the hot process side, it expands and can burst the shell. A small relief valve prevents this.

---

## Filter

**PDI across the filter with a high alarm (PDAH)**
- **Why:** as the filter collects solids, the pressure drop across it rises. A high-ΔP alarm says it is time to clean or change the element, before flow is restricted or the element ruptures.

**Isolation valves upstream and downstream, plus a drain**
- **Why:** you can isolate, drain and service the filter without shutting down the whole line. Plants often install two filters in parallel (duty and standby) for this reason.

---

## Air blower

**FI on the discharge, plus isolation and check valves**
- **FI:** confirms air is actually being delivered.
- **Check valve:** stops air flowing back into the blower when it trips, especially when other blowers share the header.
- **Isolation valve:** lets the blower be maintained.

---

## Two-phase separator / flash drum (V)

**Pressure: PT → PIC → PV on the vapour outlet**
- **Why:** drum pressure sets how much of the feed flashes to vapour, and keeps flow to the next units steady. Pressure is held by letting vapour out.

**Level: LT → LIC → LV on the liquid outlet, with LAH / LAL**
- **Why:** the liquid level acts as a seal. Too low and gas blows through into the liquid line (**gas blow-by**); too high and liquid carries over into the vapour line.

**PSV on the vessel**
- **Why:** protects the drum if the vapour outlet is blocked.

---

## Distillation column (C)

This is the classic "material balance" scheme. Each loop has one job:

| Loop | Measures | Moves | Why |
|---|---|---|---|
| PIC | Overhead pressure | Condenser cooling water | Pressure sets the boiling point on every tray; condensing faster lowers pressure |
| LIC (reflux drum) | Drum level | Distillate draw | Drum level is a product balance, so the product rate takes it |
| FIC (reflux) | Reflux flow | Reflux valve | Reflux ratio sets the separation, so hold it steady |
| TIC (tray) | A sensitive tray temperature | Reboiler steam | Tray temperature infers composition; boil-up corrects it |
| LIC (sump) | Bottoms level | Bottoms draw | Keeps liquid for the reboiler, so it never runs dry |
| PDI | Top-to-bottom pressure drop | (alarm) | A sharp rise means **flooding** |

- **Likely question:** *"Why control a tray temperature instead of product composition?"* Online analyzers are slow and expensive. At a fixed pressure, a tray's temperature tracks its composition, so it is a fast **inferential** measurement.
- **Likely question:** *"Why is pressure control important in distillation?"* Every boiling point depends on pressure. If pressure swings, tray temperatures swing too, and the temperature controller is fooled.

---

## Absorber / scrubber (AB)

- **FT → FIC → FV on the lean solvent:** the solvent-to-gas ratio sets how much is absorbed. Too little and the gas is off-spec; too much wastes solvent and regeneration energy.
- **LT → LIC → LV on the rich solvent:** a liquid seal in the bottom stops gas leaving with the liquid.
- **PDI with PDAH:** rising pressure drop means flooding or fouled packing.
- **AT → AI on the outlet gas (e.g. CO₂):** confirms the treated gas meets spec.

---

## Mixing tank (MX)

Same as a storage tank, plus an **agitator** to blend additions and keep solids suspended. The low-level alarm also matters because an impeller running near the surface splashes and pulls in air.

---

## Crystallizer (CR)

- **TT → TIC → TV on the coolant:** temperature sets **supersaturation**. Controlling the cooling rate controls crystal size: cooling too fast makes lots of fine crystals and crusts on the walls.
- **LT → LIC → LV on the slurry outlet:** level sets residence time, which is how long crystals have to grow.
- **Agitator:** keeps crystals suspended so they grow evenly and do not cake.
- **DT → DI (option):** slurry density tracks the solids content.

---

## Evaporator (EV)

- **PT → PIC → PV on the vapour outlet:** pressure sets the boiling temperature. Vacuum lowers it to protect heat-sensitive products.
- **FT → FIC → FV on the steam:** the steam rate sets the heat input, and so the evaporation rate.
- **LT → LIC → LV on the concentrate:** keeps the heating tubes covered. Dry tubes overheat and scale.
- **DT → DI (option):** confirms concentrate strength.

---

## Compressor (K)

- **Anti-surge: FT on the suction → FIC → recycle valve.** Below a minimum flow a centrifugal compressor **surges**: the flow reverses back and forth, with violent vibration that can wreck it. Recycling some discharge gas back to the suction keeps the flow above the surge line.
- **Check valve on the discharge:** stops high-pressure gas flowing back when the compressor trips.
- **PI, TI with TAH on the discharge:** compression heats the gas; high temperature damages seals and valves.
- **PSV on the discharge:** a blocked outlet could exceed the piping rating.
- **Likely question:** *"What is surge and how do you prevent it?"* Flow reversal at low flow; prevent it with an anti-surge recycle that opens before the operating point reaches the surge line.

---

## Centrifuge (CF)

- **ST → SI:** separation depends on g-force, which depends on speed.
- **VT → VI with VAH:** an unbalanced load or worn bearings show up as vibration. The alarm protects the machine.
- **Feed isolation valve:** stop feed for cleaning or rebalancing.

---

## Thickener / clarifier (TH)

- **Underflow DT → DIC → underflow pump speed:** holds the underflow solids at target and stops the bed building up until it bogs the rake.
- **FT → FIC → FV on the flocculant:** the dose sets settling rate and overflow clarity.
- **Bed level LT → LI with LAH:** a rising bed risks solids in the overflow and rake overload.
- **AT (turbidity) → AI on the overflow:** confirms the overflow is clear.
- **Likely question:** *"Why control underflow density with pump speed instead of a valve?"* Slurries are abrasive and can plug a throttling valve; a variable-speed pump avoids that.

---

## Hydrocyclone (CY)

- **PT → PI with PAH / PAL on the feed:** feed pressure sets the **cut size**. Low pressure sends coarse particles to the overflow; high pressure wears the cyclone quickly.
- **Feed isolation valve:** lets one cyclone in a cluster be taken offline, for example to change a worn apex.

---

## Rotary dryer (D)

- **Inlet air TT → TIC → TV on the heater steam:** inlet temperature sets the drying rate. Too hot can degrade the product or start a fire.
- **Exhaust TT → TI with TAH:** exhaust temperature is a good stand-in for product dryness, and the high alarm warns of overheating.
- **AT (moisture) → AI (option):** confirms the product meets its moisture spec.

---

## Quick answers to common interview questions

| Question | Short answer |
|---|---|
| Where does the control valve go on a pump? | The discharge, so the suction keeps enough NPSH and the pump doesn't cavitate. |
| Why is reactor level controlled on the outlet? | The feed is the throughput. The outlet sets the volume and therefore the residence time. |
| Why control temperature with the utility? | It changes the heat duty without disturbing the process flow or the residence time. |
| Why both a PIC and a PSV? | Control and protection must be independent. The PSV works with no power or signal. |
| What does a rising filter ΔP mean? | The filter is clogging and needs cleaning. |
| Why monitor ORP instead of controlling it? | No single valve sets ORP directly. It is a process health indicator. |
| What does a line through an instrument bubble mean? | It is accessible to the operator in the control room (DCS). A plain bubble is field-mounted. |
| What does a check valve do? | Allows flow in one direction only, preventing backflow. |
| How is a distillation column controlled? | Pressure by the condenser, reflux on flow, drum level by distillate, tray temperature by reboiler steam, sump level by bottoms. |
| What is compressor surge? | Flow reversal at low flow. An anti-surge recycle valve keeps flow above the surge line. |
| Why does a flash drum need level control? | To keep a liquid seal: no gas blow-by into the liquid line, no liquid carryover into the vapour line. |

---

*Conceptual only, not for construction. Rules defined by Hekmat Kawas; tool built with AI-assisted development.*
