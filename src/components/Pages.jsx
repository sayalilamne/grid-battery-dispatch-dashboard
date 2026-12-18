import { fmtGW } from '../lib/util'
import Info from './Info'
import Icon from './Icons'

const REPO = 'https://github.com/sayalilamne/grid-battery-dispatch-dashboard'
const hi = (t) => <span className="hi">{t}</span>

export function Overview({ data, onOpen }) {
  const hc = data.levers.hosting_capacity_mw, w = data.levers.waterfalls
  return (
    <>
      <div className="cols g-3">
        <div className="card ov"><div className="ov-head"><Icon name="problem" badge /><small>The problem</small></div><div className="num">{fmtGW(data.grid_conditions.q3_when_does_the_evening_ramp_occur.median_ramp_mw)}</div><p>California’s typical evening ramp in 2025: before batteries, net load climbs this much in 3 hours as solar fades. The real battery fleet cut it to about {fmtGW(data.levers.layers.baseline.median_ramp_mw)}. Meanwhile {(data.grid_conditions.curtailment.annual_mwh / 1e6).toFixed(1)} TWh of midday wind and solar was curtailed. New data-center load makes the evening harder.</p></div>
        <div className="card ov"><div className="ov-head"><Icon name="target" badge /><small>The target</small></div><div className="num">{fmtGW(data.targets.peak_mw)}</div><p>Hold the grid to 2025’s own limits: other resources never cover a higher evening peak, or a steeper 3-hour ramp ({fmtGW(data.targets.max_ramp_mw)}), than in 2025, even as new load arrives.</p></div>
        <div className="card ov"><div className="ov-head"><Icon name="answer" badge /><small>The answer</small></div><div className="num">{fmtGW(hc.operate_smarter)} → {fmtGW(hc.flexible_dc_with_all_levers)}</div><p>New load the grid can host. Smarter scheduling of today’s batteries frees {hi(fmtGW(hc.operate_smarter))} with no new hardware. Flexible data centers plus the other levers raise it to {hi(fmtGW(hc.flexible_dc_with_all_levers))}. Rigid load beyond {fmtGW(hc.plus_storage_any_amount)} cannot be held by 4-hour batteries alone.</p></div>
      </div>
      <div className="card gap">
        <h2>How to use it</h2>
        <ol className="how">
          <li><h3>See the answer</h3><p>The <b>Executive summary</b> shows the result against the targets, and the baseline and assumptions behind it. Then open the <b>Dashboard</b>: pick a day, or select any day on the year map, and press <b>Play the day</b> to watch the duck curve form.</p></li>
          <li><h3>Add new load and levers</h3><p>Set the <b>new data-center load</b>, make it rigid or flexible, and choose the levers. The model re-runs all 8,760 hours of 2025 and solves for the storage still needed.</p></li>
          <li><h3>Read the decision</h3><p>The <b>gap waterfall</b> shows what closes the gap. <b>Recommendation &amp; delivery</b> turns it into a decision memo, with who owns each lever and how long each takes.</p></li>
        </ol>
      </div>
      <div className="cols g-2 gap">
        <div className="card"><h3>In one line</h3><p>For the CEC’s 2030 forecast (+1.8 GW of data centers): operating today’s batteries smarter and 1 GW of demand response hold the evening peak with {hi(w.cec_2030_rigid.storage_needed_mw > 0 ? fmtGW(w.cec_2030_rigid.storage_needed_mw, 2) + ' of new storage' : 'no new storage')}. For the 5.1 GW already signed: {hi(fmtGW(w.signed_2025_rigid.storage_needed_mw))} of storage if rigid, {hi(fmtGW(w.signed_2025_flexible.storage_needed_mw, 2))} if flexible.</p></div>
        <div className="card"><h3>Resources</h3><ul className="list"><li>Real 2025 CAISO data, hour by hour. Nothing is made up; illustrative sizes are labelled.</li><li>Every rule is tested in Python and re-checked in the browser.</li></ul>
          <p className="links"><a className="btn" href={REPO} target="_blank" rel="noopener">View the code on GitHub <span className="arr" aria-hidden="true">↗</span></a></p></div>
      </div>
      <div className="page-nav"><span /><button className="btn primary" onClick={onOpen}>See the executive summary <span className="arr" aria-hidden="true">→</span></button></div>
    </>
  )
}

export function Recommendation({ data }) {
  const hc = data.levers.hosting_capacity_mw, w = data.levers.waterfalls
  const flex = w.signed_2025_flexible.flex
  return (
    <>
      <div className="page-head"><h2 className="page-title">Recommendation &amp; delivery<Info text="A one-page decision memo for a grid planner, then what implementing it would take: owners, timelines and dependencies." /></h2></div>
      <div className="card memo">
        <h3><Icon name="memo" />Decision memo</h3>
        <dl className="memo-dl">
          <dt>Decision</dt><dd>Which flexibility levers should CAISO and California regulators pursue so that new data-center load does not raise the evening reliability risk above 2025’s?</dd>
          <dt>Problem</dt><dd>High solar leaves a deep midday surplus and a {fmtGW(data.grid_conditions.q3_when_does_the_evening_ramp_occur.median_ramp_mw)} typical evening ramp before batteries ({fmtGW(data.levers.layers.baseline.median_ramp_mw)} after the real fleet). Every MW of flat new load adds a MW to the evening peak. The CEC’s 2025 forecast adds 1.8 GW of data centers in CAISO by 2030 and 4.9 GW by 2040; utilities have already signed agreements for 5.1 GW.</dd>
          <dt>Goals</dt><dd>Keep the worst evening peak at or below {fmtGW(data.targets.peak_mw)} and the steepest 3-hour ramp at or below {fmtGW(data.targets.max_ramp_mw)} (both 2025 levels). Use midday surplus rather than curtail it.</dd>
          <dt>Non-goals</dt><dd>Project economics, market design detail, transmission siting. Those follow once the size of each lever is agreed.</dd>
        </dl>
        <h3 className="gap-sm"><Icon name="options" />Options</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>Option</th><th>Effect in the model</th><th>Time to deliver</th><th>Main risk</th></tr></thead>
          <tbody>
            <tr><th>1. Operate today’s fleet grid-led</th><td>Frees {fmtGW(hc.operate_smarter)} of hosting capacity, same energy per day</td><td>Months to 2 years</td><td>Needs perfect-foresight-like forecasts; can steepen the ramp slightly</td></tr>
            <tr><th>2. Flexible data-center connections</th><td>5.1 GW flexible needs {fmtGW(w.signed_2025_flexible.storage_needed_mw, 2)} of storage instead of {fmtGW(w.signed_2025_rigid.storage_needed_mw)}; curtails in {flex.hours_cut} hours ({flex.share_of_dc_energy_pct}% of energy)</td><td>At connection</td><td>Customers must accept and verify curtailment</td></tr>
            <tr><th>3. Demand response and TOU</th><td>1 GW adds {fmtGW(hc.plus_shift_demand - hc.operate_smarter)} of hosting capacity</td><td>1 to 2 years</td><td>Participation and fatigue on heat waves</td></tr>
            <tr><th>4. Build 4-hour storage</th><td>Closes what remains, up to about {fmtGW(hc.plus_storage_any_amount)} of rigid load</td><td>3 to 5 years</td><td>Interconnection queue; energy-limited on multi-day heat waves</td></tr>
          </tbody>
        </table></div>
        <div className="rec">
          <h3><Icon name="recommend" />Recommendation</h3>
          <p>{hi('Do all four, in that order, and make flexibility a condition of large new connections.')} Smarter scheduling and flexible connections are the cheapest megawatts and the fastest. For the CEC’s forecast they are enough on the peak. If the 5.1 GW already signed connects rigid, storage is needed: size it to the gap the faster levers leave ({fmtGW(w.signed_2025_rigid.storage_needed_mw)}), not to the full new load. Beyond about {fmtGW(hc.plus_storage_any_amount)} of rigid load, plan firm or longer-duration capacity: 4-hour batteries run out of energy on long heat-wave evenings.</p>
        </div>
        <h3 className="gap-sm"><Icon name="risk" />Risks to watch</h3>
        <ul className="list">
          <li><b>Forecast error.</b> The model knows each day in advance. Real dispatch must hold back for uncertainty, so treat lever 1 as an upper bound.</li>
          <li><b>Ramp vs peak.</b> Peak-first scheduling can steepen the worst ramp by about 1 GW. Ramp products and state-of-charge rules need to cover both.</li>
          <li><b>Location.</b> 83% of 2025 curtailment was local congestion. Siting new storage and flexible load matters as much as the MW.</li>
        </ul>
      </div>
      <div className="card gap">
        <h3><Icon name="owners" />What it would take</h3>
        <p className="sub">Who owns each lever, how it changes, and what it depends on.</p>
        <div className="table-scroll"><table className="owners">
          <thead><tr><th>Lever</th><th>Owner</th><th>Mechanism</th><th>Time</th><th>Dependencies</th></tr></thead>
          <tbody>
            <tr><th>Operate smarter</th><td>CAISO (market rules, approved by FERC); CPUC and utilities (contracts)</td><td>State-of-charge expectations on tight days, reserve and ramp products, resource adequacy contract terms that reward evening availability</td><td>Months to 2 years</td><td>Stakeholder process; battery owners’ energy-management software and bidding; better day-ahead forecasts</td></tr>
            <tr><th>Flexible data centers</th><td>Utilities and CAISO (interconnection); data-center operators</td><td>Connection agreements with curtailment in a few stress hours; on-site batteries; workload shifting</td><td>At connection</td><td>Telemetry and verification; tariff or rule allowing conditional service; operator sign-off on uptime</td></tr>
            <tr><th>Demand response and TOU</th><td>CPUC and utilities (rates, programs); CEC (load-management standards)</td><td>TOU periods aligned to the 4–9 pm peak; emergency demand-response programs; automated thermostats and EV charging</td><td>1 to 2 years</td><td>Rate cases; customer enrolment; metering</td></tr>
            <tr><th>Build storage</th><td>Developers; CPUC (procurement orders); CAISO (interconnection queue)</td><td>Procurement sized to the remaining gap, sited where curtailment and congestion are</td><td>3 to 5 years</td><td>Queue position, transmission upgrades, supply chain, permitting</td></tr>
          </tbody>
        </table></div>
      </div>
    </>
  )
}

export function Method({ data }) {
  return (
    <>
      <div className="page-head"><h2 className="page-title">Method &amp; sources<Info text="Scope, assumptions, data, how the rules work, how they are checked, and what the model leaves out." /></h2></div>
      <div className="cols g-3">
        <div className="card"><h3>Scope</h3><p>The CAISO balancing area, every hour of 2025, from a grid operator’s point of view. Physical grid impact, not revenue. Simple, transparent rules, not an optimizer.</p></div>
        <div className="card"><h3>Data</h3><p>CAISO demand, utility solar and wind, curtailment and battery-fleet output (Today’s Outlook, Production &amp; Curtailments); day-ahead and real-time LMP at SP15 (OASIS). Pacific time, hour-starting, checked for daylight saving.</p></div>
        <div className="card"><h3>Net load</h3><p>Demand − utility solar − wind. Published demand excludes storage charging, so this is net load {hi('before')} storage. “2025 as it ran” adds the real fleet’s charging and subtracts its discharging.</p></div>
      </div>
      <div className="cols g-2 gap">
        <div className="card">
          <h3>Layers and levers</h3>
          <ul className="list">
            <li><b>Counterfactual:</b> no storage at all. <b>Baseline:</b> 2025 as it ran, with the real fleet.</li>
            <li><b>Targets:</b> 2025’s own limits: worst evening peak {fmtGW(data.targets.peak_mw)}, steepest 3-hour ramp {fmtGW(data.targets.max_ramp_mw)}.</li>
            <li><b>Operate smarter:</b> the same fleet at its demonstrated size (up to {fmtGW(Math.max(...Object.values(data.fleet.power_mw)))} and {(Math.max(...Object.values(data.fleet.energy_mwh)) / 1000).toFixed(1)} GWh a day; measured round-trip efficiency {(data.fleet.rte * 100).toFixed(1)}%), delivering the same energy each day as it did, re-timed: fill the midday valley, flatten the evening top.</li>
            <li><b>Flexible data centers:</b> cut up to half their load in hours that would break the target. <b>Demand response / TOU:</b> move up to the chosen GW for 4 hours to the same day’s quietest hours.</li>
            <li><b>Build storage:</b> new 4-hour batteries (85% round trip, NREL), grid-led, solved for the smallest size that meets the peak target.</li>
            <li>Batteries plan morning to morning (7 am to 7 am), so long heat-wave evenings are not split at midnight. Charging never fills the valley above the level the top is cut to.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Validation</h3>
          <ul className="list">
            <li><b>73 Python checks:</b> data completeness and units; battery physics on every hour; each lever does only what it says; known-answer days worked by hand; each input moves results the right way.</li>
            <li><b>Planted bugs:</b> nine deliberate errors in the rules were each caught by the checks.</li>
            <li><b>Browser cross-check:</b> the dashboard’s JavaScript reproduces the Python results on the same data (8 checks, run on every deploy).</li>
          </ul>
          <h3 className="gap-sm">Limitations</h3>
          <ul className="list">
            <li>Perfect knowledge of each day; one charge cycle a day; no transmission limits or location; prices do not react to batteries.</li>
            <li>Demand-response size and data-center flexibility are illustrative. Data-center load is flat.</li>
            <li>Curtailment absorbed is an upper-bound estimate for system-wide oversupply only.</li>
          </ul>
        </div>
      </div>
      <div className="card gap">
        <h3>Sources</h3>
        <ul className="list src cols2">
          <li><b>CAISO</b> Today’s Outlook (demand, fuel mix, batteries); Production &amp; Curtailments data 2025; OASIS PRC_LMP and PRC_INTVL_LMP, TH_SP15_GEN-APND</li>
          <li><b>CAISO Department of Market Monitoring</b> 2024 Special Report on Battery Storage (fleet about 13 GW, Dec 2024)</li>
          <li><b>California Energy Commission</b> 2025 IEPR forecast: data centers in CAISO +1.8 GW by 2030, +4.9 GW by 2040 (as cited by CAISO, Jan 2026); utilities’ signed agreements 5,086 MW (Dec 2025)</li>
          <li><b>CAISO</b> 2025 Summer Loads and Resources Assessment: about 1.1 GW of demand response modelled in summer</li>
          <li><b>Duke Nicholas Institute</b> Rethinking Load Growth (2025): 76 GW of US flexible load at 0.25% curtailment</li>
          <li><b>NREL</b> Annual Technology Baseline: utility-scale battery round-trip efficiency 85%; <b>US EIA</b>: measured fleet 82% (2019)</li>
          <li><b>AES Alamitos</b> 100 MW / 400 MWh, Long Beach (2021): the size of the zoom-in battery</li>
          <li><b>PG&amp;E</b> Schedule B-19, effective 1 January 2024: time-of-use periods</li>
        </ul>
        <p className="links"><a className="btn" href={REPO} target="_blank" rel="noopener">View the code and methodology on GitHub <span className="arr" aria-hidden="true">↗</span></a></p>
      </div>
    </>
  )
}
