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
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);
  const [users, setUsers] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [msg, setMsg] = useState("");

  const [newState, setNewState] = useState({ name: "", code: "" });
  const [newCity, setNewCity] = useState({ state: "", name: "" });
  const [newArea, setNewArea] = useState({ city: "", name: "" });
  const [queueCfg, setQueueCfg] = useState({
    no_show_timeout_seconds: 180,
    no_show_grace_seconds: 120,
    auto_cancel_enabled: true,
    sms_enabled: true,
  });

  const loadAll = useCallback(async () => {
    const [a, h, b, st, ci, ar, u, t, cfg] = await Promise.all([
      api.get("/tokens/analytics/"),
      api.get("/hospitals/"),
      api.get("/banks/"),
      api.get("/locations/states/"),
      api.get("/locations/cities/"),
      api.get("/locations/areas/"),
      api.get("/auth/users/"),
      api.get("/tokens/"),
      api.get("/tokens/queue-config/"),
    ]);
    setStats(a.data);
    setHospitals(h.data.results || h.data);
    setBanks(b.data.results || b.data);
    setStates(st.data);
    setCities(ci.data);
    setAreas(ar.data);
    setUsers(u.data.results || u.data);
    setTokens(t.data.results || t.data);
    if (cfg.data) setQueueCfg(cfg.data);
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

  const addState = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/states/", newState); setNewState({ name: "", code: "" }); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addCity = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/cities/", newCity); setNewCity({ ...newCity, name: "" }); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };
  const addArea = async (e) => {
    e.preventDefault();
    try { await api.post("/locations/areas/", newArea); setNewArea({ ...newArea, name: "" }); loadAll(); } catch (err) { setMsg(getErrorMsg(err)); }
  };

  return (
    <DashboardLayout title="Super Admin Dashboard">
      {msg && <div className="alert alert-info py-2 small">{msg}</div>}
      <div className="btn-group btn-group-sm mb-4 flex-wrap">
        {["overview", "bookings", "hospitals", "banks", "locations", "users"].map((t) => (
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
          <div className="col-md-4">
            <div className="sq-card p-3">
              <h6 className="fw-bold">States ({states.length})</h6>
              <form onSubmit={addState} className="mb-2 d-flex gap-1">
                <input className="form-control form-control-sm" placeholder="State name" value={newState.name} onChange={(e) => setNewState({ ...newState, name: e.target.value })} required />
                <button className="btn btn-primary btn-sm">Add</button>
              </form>
              <div className="small" style={{ maxHeight: 220, overflowY: "auto" }}>{states.map((s) => <div key={s.id} className="border-bottom py-1">{s.name}</div>)}</div>
            </div>
          </div>
          <div className="col-md-4">
            <div className="sq-card p-3">
              <h6 className="fw-bold">Cities ({cities.length})</h6>
              <form onSubmit={addCity} className="mb-2">
                <select className="form-select form-select-sm mb-1" value={newCity.state} onChange={(e) => setNewCity({ ...newCity, state: e.target.value })} required>
                  <option value="">Select State</option>{states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <div className="d-flex gap-1"><input className="form-control form-control-sm" placeholder="City name" value={newCity.name} onChange={(e) => setNewCity({ ...newCity, name: e.target.value })} required /><button className="btn btn-primary btn-sm">Add</button></div>
              </form>
              <div className="small" style={{ maxHeight: 220, overflowY: "auto" }}>{cities.map((c) => <div key={c.id} className="border-bottom py-1">{c.name} ({c.state_name})</div>)}</div>
            </div>
          </div>
          <div className="col-md-4">
            <div className="sq-card p-3">
              <h6 className="fw-bold">Areas ({areas.length})</h6>
              <form onSubmit={addArea} className="mb-2">
                <select className="form-select form-select-sm mb-1" value={newArea.city} onChange={(e) => setNewArea({ ...newArea, city: e.target.value })} required>
                  <option value="">Select City</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <div className="d-flex gap-1"><input className="form-control form-control-sm" placeholder="Area name" value={newArea.name} onChange={(e) => setNewArea({ ...newArea, name: e.target.value })} required /><button className="btn btn-primary btn-sm">Add</button></div>
              </form>
              <div className="small" style={{ maxHeight: 220, overflowY: "auto" }}>{areas.map((a) => <div key={a.id} className="border-bottom py-1">{a.name} ({a.city_name})</div>)}</div>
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
