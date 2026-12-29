import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement } from "chart.js";
import { Doughnut, Bar } from "react-chartjs-2";
import api, { getErrorMsg } from "../services/api";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { StatCard, StatusBadge } from "../components/Common";

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

export function SuperAdminDashboard() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("overview");
  const [stats, setStats] = useState({});
  const [hospitals, setHospitals] = useState([]);
  const [banks, setBanks] = useState([]);
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [availabilities, setAvailabilities] = useState([]);
  const [bankServices, setBankServices] = useState([]);
  const [users, setUsers] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [msg, setMsg] = useState("");

  const [newCountry, setNewCountry] = useState({ name: "", code: "" });
  const [newState, setNewState] = useState({ country: "", name: "", code: "" });
  const [newCity, setNewCity] = useState({ state: "", name: "" });
  const [newArea, setNewArea] = useState({ city: "", name: "" });
  const [newAvail, setNewAvail] = useState({
    doctor: "", day_of_week: "MON-SAT", start_time: "09:00", end_time: "17:00",
    slot_duration_minutes: 15, max_tokens_per_day: 40, max_tokens_per_slot: 5,
  });
  const [serviceDrafts, setServiceDrafts] = useState({});
  const [queueCfg, setQueueCfg] = useState({
    no_show_timeout_seconds: 180,
    no_show_grace_seconds: 120,
    auto_cancel_enabled: false,
    sms_enabled: true,
    lunch_start_time: "12:30",
    lunch_end_time: "13:30",
    closing_time: "21:30",
  });

  const loadAll = useCallback(async () => {
    const [a, h, b, co, st, ci, ar, u, t, cfg, docs, avs, bsvcs] = await Promise.all([
      api.get("/tokens/analytics/"),
      api.get("/hospitals/"),
      api.get("/banks/"),
      api.get("/locations/countries/"),
      api.get("/locations/states/"),
      api.get("/locations/cities/"),
      api.get("/locations/areas/"),
      api.get("/auth/users/"),
      api.get("/tokens/"),
      api.get("/tokens/queue-config/"),
      api.get("/hospitals/doctors/"),
      api.get("/hospitals/availability/"),
      api.get("/banks/services/"),
    ]);
    setStats(a.data);
    setHospitals(h.data.results || h.data);
    setBanks(b.data.results || b.data);
    setCountries(Array.isArray(co.data) ? co.data : co.data.results || []);
    setStates(Array.isArray(st.data) ? st.data : st.data.results || []);
    setCities(Array.isArray(ci.data) ? ci.data : ci.data.results || []);
    setAreas(Array.isArray(ar.data) ? ar.data : ar.data.results || []);
    setUsers(u.data.results || u.data);
    setTokens(t.data.results || t.data);
    if (cfg.data) setQueueCfg(cfg.data);
    setDoctors(Array.isArray(docs.data) ? docs.data : docs.data.results || []);
    setAvailabilities(Array.isArray(avs.data) ? avs.data : avs.data.results || []);
    setBankServices(Array.isArray(bsvcs.data) ? bsvcs.data : bsvcs.data.results || []);
  }, []);

  const saveQueueCfg = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.patch("/tokens/queue-config/", queueCfg);
      setQueueCfg(data);
      setMsg("Queue automation & SMS settings saved.");
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  useEffect(() => { loadAll(); }, [loadAll]);

  const updateStatus = async (tok) => {
    const status = drafts[tok.id] || tok.status;
    try {
      await api.post(`/tokens/${tok.id}/update-status/`, { status });
      setMsg(`Token ${tok.token_number} updated to ${status}.`);
      loadAll();
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  const addCountry = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/countries/", newCountry); setNewCountry({ name: "", code: "" }); setMsg("Country added."); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addState = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/states/", { ...newState, country: newState.country || null }); setNewState({ ...newState, name: "", code: "" }); setMsg("State added."); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addCity = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/cities/", newCity); setNewCity({ ...newCity, name: "" }); setMsg("City added."); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addArea = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/areas/", newArea); setNewArea({ ...newArea, name: "" }); setMsg("Area added."); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const toggleLocationActive = async (resource, item) => {
    try {
      await api.patch(`/locations/${resource}/${item.id}/`, { is_active: !item.is_active });
      setMsg(`${item.name} marked ${!item.is_active ? "Active" : "Inactive"}.`);
      loadAll();
    } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const editLocation = async (resource, item) => {
    const nextName = window.prompt(`Rename "${item.name}":`, item.name);
    if (!nextName || !nextName.trim() || nextName.trim() === item.name) return;
    try {
      await api.patch(`/locations/${resource}/${item.id}/`, { name: nextName.trim() });
      setMsg(`Updated "${item.name}" to "${nextName.trim()}".`);
      loadAll();
    } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const deleteLocation = async (resource, item) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await api.delete(`/locations/${resource}/${item.id}/`);
      setMsg(`${item.name} deleted.`);
      loadAll();
    } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addDoctorAvail = async (e) => {
    e.preventDefault();
    try {
      await api.post("/hospitals/availability/", newAvail);
      setNewAvail({ ...newAvail, doctor: "" });
      setMsg("Doctor availability slot saved.");
      loadAll();
    } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const deleteDoctorAvail = async (id) => {
    try { await api.delete(`/hospitals/availability/${id}/`); setMsg("Availability removed."); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const saveBankServiceSlot = async (svc) => {
    const d = serviceDrafts[svc.id] || {};
    try {
      await api.patch(`/banks/services/${svc.id}/`, {
        slot_duration_minutes: Number(d.slot_duration_minutes ?? svc.slot_duration_minutes ?? 30),
        max_tokens_per_slot: Number(d.max_tokens_per_slot ?? svc.max_tokens_per_slot ?? 5),
        is_active: d.is_active ?? svc.is_active,
      });
      setMsg(`Updated slot capacity for ${svc.name}.`);
      loadAll();
    } catch (err) { setMsg(getErrorMsg(err)); }
  };

  return (
    <DashboardLayout title="Super Admin Dashboard">
      {msg && <div className="alert alert-info py-2 small">{msg}</div>}
      <div className="btn-group btn-group-sm mb-4 flex-wrap">
        {["overview", "bookings", "hospitals", "banks", "locations", "slots", "users"].map((t) => (
          <button key={t} className={`btn text-capitalize ${tab === t ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <div className="row g-3 mb-4">
        <div className="col-6 col-xl-3"><StatCard title="Customers" value={stats.total_customers ?? 0} icon="bi-people" color="primary" onClick={() => setTab("users")} /></div>
        <div className="col-6 col-xl-3"><StatCard title="Hospitals" value={stats.total_hospitals ?? 0} icon="bi-hospital" color="info" onClick={() => navigate("/hospital-admin/hospitals")} /></div>
        <div className="col-6 col-xl-3"><StatCard title="Banks / Branches" value={`${stats.total_banks ?? 0} / ${stats.total_branches ?? 0}`} icon="bi-bank" color="success" onClick={() => navigate("/bank-admin/banks")} /></div>
        <div className="col-6 col-xl-3"><StatCard title="Total Tokens" value={stats.total_tokens ?? 0} icon="bi-ticket-perforated" color="warning" onClick={() => setTab("bookings")} /></div>
      </div>

      {tab === "overview" && (
        <>
          <div className="row g-4 mb-4">
            <div className="col-md-6">
              <div className="sq-card p-4" style={{ height: 320 }}>
                <h6 className="fw-bold mb-2">Hospital vs Bank Tokens</h6>
                <Doughnut
                  data={{
                    labels: ["Hospitals", "Banks"],
                    datasets: [{ data: [stats.hospital_tokens || 0, stats.bank_tokens || 0], backgroundColor: ["#2563eb", "#0ea5e9"] }],
                  }}
                  options={{ maintainAspectRatio: false }}
                />
              </div>
            </div>
            <div className="col-md-6">
              <div className="sq-card p-4" style={{ height: 320 }}>
                <h6 className="fw-bold mb-2">Token Status Breakdown</h6>
                <Bar
                  data={{
                    labels: ["Waiting", "Called", "Serving", "Completed", "Cancelled", "Skipped"],
                    datasets: [{
                      label: "Tokens",
                      data: [stats.waiting_tokens || 0, stats.called_tokens || 0, stats.serving_tokens || 0, stats.completed_tokens || 0, stats.cancelled_tokens || 0, stats.skipped_tokens || 0],
                      backgroundColor: ["#3b82f6", "#8b5cf6", "#f97316", "#22c55e", "#ef4444", "#64748b"],
                    }],
                  }}
                  options={{ maintainAspectRatio: false }}
                />
              </div>
            </div>
          </div>

          <div className="sq-card p-4">
            <h6 className="fw-bold mb-3">
              <i className="bi bi-sliders text-primary me-2" />
              Automatic No-Show, Cancellation &amp; SMS Settings
            </h6>
            <form onSubmit={saveQueueCfg} className="row g-3 align-items-end">
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Arrival Waiting Time (sec)</label>
                <input
                  type="number"
                  min={15}
                  max={3600}
                  className="form-control form-control-sm"
                  value={queueCfg.no_show_timeout_seconds}
                  onChange={(e) => setQueueCfg({ ...queueCfg, no_show_timeout_seconds: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">No-Show Grace Period (sec)</label>
                <input
                  type="number"
                  min={15}
                  max={3600}
                  className="form-control form-control-sm"
                  value={queueCfg.no_show_grace_seconds}
                  onChange={(e) => setQueueCfg({ ...queueCfg, no_show_grace_seconds: Number(e.target.value) })}
                />
              </div>
              <div className="col-md-2">
                <div className="form-check form-switch mb-1">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="cfg-autocancel"
                    checked={queueCfg.auto_cancel_enabled}
                    onChange={(e) => setQueueCfg({ ...queueCfg, auto_cancel_enabled: e.target.checked })}
                  />
                  <label className="form-check-label small" htmlFor="cfg-autocancel">Auto-Cancel</label>
                </div>
              </div>
              <div className="col-md-2">
                <div className="form-check form-switch mb-1">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="cfg-sms"
                    checked={queueCfg.sms_enabled}
                    onChange={(e) => setQueueCfg({ ...queueCfg, sms_enabled: e.target.checked })}
                  />
                  <label className="form-check-label small" htmlFor="cfg-sms">SMS Alerts</label>
                </div>
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">Lunch Start (IST)</label>
                <input
                  type="time"
                  className="form-control form-control-sm"
                  value={queueCfg.lunch_start_time || "12:30"}
                  onChange={(e) => setQueueCfg({ ...queueCfg, lunch_start_time: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">Lunch End (IST)</label>
                <input
                  type="time"
                  className="form-control form-control-sm"
                  value={queueCfg.lunch_end_time || "13:30"}
                  onChange={(e) => setQueueCfg({ ...queueCfg, lunch_end_time: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">Closing Time (IST)</label>
                <input
                  type="time"
                  className="form-control form-control-sm"
                  value={queueCfg.closing_time || "18:00"}
                  onChange={(e) => setQueueCfg({ ...queueCfg, closing_time: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <button type="submit" className="btn btn-primary btn-sm w-100 fw-semibold">
                  Save Settings
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {tab === "bookings" && (
        <div className="sq-card p-3">
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle small mb-0">
              <thead className="table-light"><tr><th>Token</th><th>Category</th><th>Customer</th><th>Centre</th><th>Status</th><th>Update</th></tr></thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id}>
                    <td className="fw-bold">{t.token_number}</td>
                    <td>{t.category}</td>
                    <td>{t.customer_name}</td>
                    <td>{t.hospital_name || `${t.bank_name} (${t.branch_name})`}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td className="text-nowrap">
                      <select className="form-select form-select-sm d-inline-block w-auto me-1" value={drafts[t.id] ?? t.status} onChange={(e) => setDrafts({ ...drafts, [t.id]: e.target.value })}>
                        {["WAITING", "CALLED", "ARRIVED", "SERVING", "COMPLETED", "NO_SHOW", "SKIPPED", "CANCELLED"].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <button className="btn btn-sm btn-primary" onClick={() => updateStatus(t)}>Update</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "hospitals" && (
        <div className="sq-card p-3">
          <table className="table table-sm small mb-0">
            <thead className="table-light"><tr><th>Hospital</th><th>Type</th><th>Location</th><th>Depts</th><th>Doctors</th></tr></thead>
            <tbody>
              {hospitals.map((h) => (
                <tr key={h.id}><td className="fw-semibold">{h.name}</td><td>{h.hospital_type_display}</td><td>{h.area_name}, {h.city_name}, {h.state_name}</td><td>{h.departments_count}</td><td>{h.doctors_count}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "banks" && (
        <div className="sq-card p-3">
          <table className="table table-sm small mb-0">
            <thead className="table-light"><tr><th>Bank</th><th>Type</th><th>Branches</th><th>Services</th></tr></thead>
            <tbody>
              {banks.map((b) => (
                <tr key={b.id}><td className="fw-semibold">{b.name}</td><td>{b.bank_type_display}</td><td>{b.branches_count}</td><td>{b.services?.length || 0}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "locations" && (
        <div className="row g-3">
          <div className="col-md-3">
            <div className="sq-card p-3">
              <h6 className="fw-bold">Countries ({countries.length})</h6>
              <form onSubmit={addCountry} className="mb-2 d-flex gap-1">
                <input className="form-control form-control-sm" placeholder="Country name" value={newCountry.name} onChange={(e) => setNewCountry({ ...newCountry, name: e.target.value })} required />
                <input className="form-control form-control-sm" style={{ maxWidth: 60 }} placeholder="Code" value={newCountry.code} onChange={(e) => setNewCountry({ ...newCountry, code: e.target.value })} />
                <button className="btn btn-primary btn-sm">Add</button>
              </form>
              <div className="small" style={{ maxHeight: 240, overflowY: "auto" }}>
                {countries.map((co) => (
                  <div key={co.id} className="border-bottom py-1 d-flex justify-content-between align-items-center gap-1">
                    <span className={co.is_active ? "" : "text-muted text-decoration-line-through"}>{co.name}</span>
                    <span className="text-nowrap">
                      <button type="button" className="btn btn-link btn-sm text-secondary p-0 me-2" onClick={() => editLocation("countries", co)}>Edit</button>
                      <button type="button" className="btn btn-link btn-sm p-0 me-2" onClick={() => toggleLocationActive("countries", co)}>{co.is_active ? "Disable" : "Enable"}</button>
                      <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => deleteLocation("countries", co)}>Del</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="col-md-3">
            <div className="sq-card p-3">
              <h6 className="fw-bold">States ({states.length})</h6>
              <form onSubmit={addState} className="mb-2">
                <select className="form-select form-select-sm mb-1" value={newState.country} onChange={(e) => setNewState({ ...newState, country: e.target.value })}>
                  <option value="">Select Country</option>{countries.map((co) => <option key={co.id} value={co.id}>{co.name}</option>)}
                </select>
                <div className="d-flex gap-1">
                  <input className="form-control form-control-sm" placeholder="State name" value={newState.name} onChange={(e) => setNewState({ ...newState, name: e.target.value })} required />
                  <button className="btn btn-primary btn-sm">Add</button>
                </div>
              </form>
              <div className="small" style={{ maxHeight: 240, overflowY: "auto" }}>
                {states.map((s) => (
                  <div key={s.id} className="border-bottom py-1 d-flex justify-content-between align-items-center gap-1">
                    <span className={s.is_active ? "" : "text-muted text-decoration-line-through"}>{s.name}</span>
                    <span className="text-nowrap">
                      <button type="button" className="btn btn-link btn-sm text-secondary p-0 me-2" onClick={() => editLocation("states", s)}>Edit</button>
                      <button type="button" className="btn btn-link btn-sm p-0 me-2" onClick={() => toggleLocationActive("states", s)}>{s.is_active ? "Disable" : "Enable"}</button>
                      <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => deleteLocation("states", s)}>Del</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="col-md-3">
            <div className="sq-card p-3">
              <h6 className="fw-bold">Cities ({cities.length})</h6>
              <form onSubmit={addCity} className="mb-2">
                <select className="form-select form-select-sm mb-1" value={newCity.state} onChange={(e) => setNewCity({ ...newCity, state: e.target.value })} required>
                  <option value="">Select State</option>{states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <div className="d-flex gap-1"><input className="form-control form-control-sm" placeholder="City name" value={newCity.name} onChange={(e) => setNewCity({ ...newCity, name: e.target.value })} required /><button className="btn btn-primary btn-sm">Add</button></div>
              </form>
              <div className="small" style={{ maxHeight: 240, overflowY: "auto" }}>
                {cities.map((c) => (
                  <div key={c.id} className="border-bottom py-1 d-flex justify-content-between align-items-center gap-1">
                    <span className={c.is_active ? "" : "text-muted text-decoration-line-through"}>{c.name} ({c.state_name})</span>
                    <span className="text-nowrap">
                      <button type="button" className="btn btn-link btn-sm text-secondary p-0 me-2" onClick={() => editLocation("cities", c)}>Edit</button>
                      <button type="button" className="btn btn-link btn-sm p-0 me-2" onClick={() => toggleLocationActive("cities", c)}>{c.is_active ? "Disable" : "Enable"}</button>
                      <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => deleteLocation("cities", c)}>Del</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="col-md-3">
            <div className="sq-card p-3">
              <h6 className="fw-bold">Areas ({areas.length})</h6>
              <form onSubmit={addArea} className="mb-2">
                <select className="form-select form-select-sm mb-1" value={newArea.city} onChange={(e) => setNewArea({ ...newArea, city: e.target.value })} required>
                  <option value="">Select City</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <div className="d-flex gap-1"><input className="form-control form-control-sm" placeholder="Area name" value={newArea.name} onChange={(e) => setNewArea({ ...newArea, name: e.target.value })} required /><button className="btn btn-primary btn-sm">Add</button></div>
              </form>
              <div className="small" style={{ maxHeight: 240, overflowY: "auto" }}>
                {areas.map((a) => (
                  <div key={a.id} className="border-bottom py-1 d-flex justify-content-between align-items-center gap-1">
                    <span className={a.is_active ? "" : "text-muted text-decoration-line-through"}>{a.name} ({a.city_name})</span>
                    <span className="text-nowrap">
                      <button type="button" className="btn btn-link btn-sm text-secondary p-0 me-2" onClick={() => editLocation("areas", a)}>Edit</button>
                      <button type="button" className="btn btn-link btn-sm p-0 me-2" onClick={() => toggleLocationActive("areas", a)}>{a.is_active ? "Disable" : "Enable"}</button>
                      <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => deleteLocation("areas", a)}>Del</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "slots" && (
        <div className="row g-3">
          <div className="col-lg-6">
            <div className="sq-card p-3">
              <h6 className="fw-bold mb-2">Doctor Availability &amp; Slot Capacity</h6>
              <form onSubmit={addDoctorAvail} className="row g-2 mb-3">
                <div className="col-md-6">
                  <select className="form-select form-select-sm" value={newAvail.doctor} onChange={(e) => setNewAvail({ ...newAvail, doctor: e.target.value })} required>
                    <option value="">Select Doctor</option>
                    {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} — {d.department_name}</option>)}
                  </select>
                </div>
                <div className="col-md-3">
                  <input className="form-control form-control-sm" placeholder="Days" value={newAvail.day_of_week} onChange={(e) => setNewAvail({ ...newAvail, day_of_week: e.target.value })} required />
                </div>
                <div className="col-md-3">
                  <input type="number" min={1} max={100} className="form-control form-control-sm" placeholder="Cap/Slot" value={newAvail.max_tokens_per_slot} onChange={(e) => setNewAvail({ ...newAvail, max_tokens_per_slot: Number(e.target.value) })} required />
                </div>
                <div className="col-md-4"><input type="time" className="form-control form-control-sm" value={newAvail.start_time} onChange={(e) => setNewAvail({ ...newAvail, start_time: e.target.value })} required /></div>
                <div className="col-md-4"><input type="time" className="form-control form-control-sm" value={newAvail.end_time} onChange={(e) => setNewAvail({ ...newAvail, end_time: e.target.value })} required /></div>
                <div className="col-md-4"><button className="btn btn-primary btn-sm w-100">Add Schedule</button></div>
              </form>
              <div className="table-responsive" style={{ maxHeight: 280, overflowY: "auto" }}>
                <table className="table table-sm small mb-0">
                  <thead className="table-light"><tr><th>Doctor</th><th>Days</th><th>Hours</th><th>Cap/Slot</th><th /></tr></thead>
                  <tbody>
                    {availabilities.map((av) => (
                      <tr key={av.id}>
                        <td>{av.doctor_name}</td>
                        <td>{av.day_of_week}</td>
                        <td>{av.start_time?.slice(0, 5)}–{av.end_time?.slice(0, 5)}</td>
                        <td>{av.max_tokens_per_slot ?? 5}</td>
                        <td><button className="btn btn-link btn-sm text-danger p-0" onClick={() => deleteDoctorAvail(av.id)}>Del</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div className="col-lg-6">
            <div className="sq-card p-3">
              <h6 className="fw-bold mb-2">Bank Service Slot Duration &amp; Capacity</h6>
              <div className="table-responsive" style={{ maxHeight: 340, overflowY: "auto" }}>
                <table className="table table-sm small align-middle mb-0">
                  <thead className="table-light"><tr><th>Service</th><th>Bank</th><th>Slot (m)</th><th>Cap/Slot</th><th /></tr></thead>
                  <tbody>
                    {bankServices.map((svc) => {
                      const d = serviceDrafts[svc.id] || {};
                      return (
                        <tr key={svc.id}>
                          <td>{svc.name}</td>
                          <td className="text-muted">{svc.bank_name}</td>
                          <td style={{ width: 80 }}>
                            <input type="number" min={10} max={120} className="form-control form-control-sm" value={d.slot_duration_minutes ?? svc.slot_duration_minutes ?? 30} onChange={(e) => setServiceDrafts({ ...serviceDrafts, [svc.id]: { ...d, slot_duration_minutes: e.target.value } })} />
                          </td>
                          <td style={{ width: 80 }}>
                            <input type="number" min={1} max={100} className="form-control form-control-sm" value={d.max_tokens_per_slot ?? svc.max_tokens_per_slot ?? 5} onChange={(e) => setServiceDrafts({ ...serviceDrafts, [svc.id]: { ...d, max_tokens_per_slot: e.target.value } })} />
                          </td>
                          <td><button className="btn btn-sm btn-primary" onClick={() => saveBankServiceSlot(svc)}>Save</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="sq-card p-3">
          <table className="table table-sm small mb-0">
            <thead className="table-light"><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}><td className="fw-semibold">{u.full_name}</td><td>{u.email}</td><td><span className="badge bg-light text-dark border">{u.role}</span></td><td>{u.is_active ? "Active" : "Inactive"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardLayout>
  );
}
