import React, { useCallback, useEffect, useMemo, useState } from "react";
import api, { getErrorMsg } from "../services/api";

const EMPTY_FORM = {
  name: "",
  description: "",
  country: "",
  state: "",
  city: "",
  area: "",
  bank: "",
  branch: "",
  available_days: "MON-SAT",
  available_time_slots: "",
  max_tokens_per_slot: 5,
  avg_service_minutes: 10,
  slot_duration_minutes: 30,
  is_active: true,
};

export function BankServicesManager({ banks, branches, onChanged }) {
  const [services, setServices] = useState([]);
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);

  const [search, setSearch] = useState("");
  const [bankFilter, setBankFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [msg, setMsg] = useState({ text: "", type: "info" });

  const notify = (text, type = "success") => setMsg({ text, type });

  const loadServices = useCallback(async () => {
    try {
      const { data } = await api.get("/banks/services/");
      setServices(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  }, []);

  useEffect(() => {
    loadServices();
    api.get("/locations/countries/").then((r) => setCountries(Array.isArray(r.data) ? r.data : r.data.results || [])).catch(() => {});
  }, [loadServices]);

  useEffect(() => {
    if (!showForm) return;
    const p = form.country ? { country: form.country } : {};
    api.get("/locations/states/", { params: p }).then((r) => setStates(Array.isArray(r.data) ? r.data : r.data.results || [])).catch(() => {});
  }, [showForm, form.country]);

  useEffect(() => {
    if (!form.state) { setCities([]); return; }
    api.get("/locations/cities/", { params: { state: form.state } }).then((r) => setCities(Array.isArray(r.data) ? r.data : r.data.results || [])).catch(() => {});
  }, [form.state]);

  useEffect(() => {
    if (!form.city) { setAreas([]); return; }
    api.get("/locations/areas/", { params: { city: form.city } }).then((r) => setAreas(Array.isArray(r.data) ? r.data : r.data.results || [])).catch(() => {});
  }, [form.city]);

  const matchingBranches = useMemo(() => {
    return branches.filter((br) => {
      if (form.bank && br.bank !== form.bank) return false;
      if (form.state && br.state !== form.state) return false;
      if (form.city && br.city !== form.city) return false;
      if (form.area && br.area !== form.area) return false;
      return true;
    });
  }, [branches, form.bank, form.state, form.city, form.area]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (bankFilter && s.bank !== bankFilter) return false;
      if (statusFilter === "ACTIVE" && !s.is_active) return false;
      if (statusFilter === "INACTIVE" && s.is_active) return false;
      if (q) {
        const hay = `${s.name} ${s.description || ""} ${s.bank_name || ""} ${s.branch_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [services, search, bankFilter, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, bank: banks[0]?.id || "" });
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      bank: form.bank,
      branch: form.branch || null,
      available_days: form.available_days.trim() || "MON-SAT",
      available_time_slots: form.available_time_slots.trim(),
      max_tokens_per_slot: Number(form.max_tokens_per_slot) || 5,
      avg_service_minutes: Number(form.avg_service_minutes) || 10,
      slot_duration_minutes: Number(form.slot_duration_minutes) || 30,
      is_active: Boolean(form.is_active),
    };
    try {
      if (editingId) {
        await api.patch(`/banks/services/${editingId}/`, payload);
        notify(`Banking service "${payload.name}" updated.`);
      } else {
        await api.post("/banks/services/", payload);
        notify(`Banking service "${payload.name}" added.`);
      }
      resetForm();
      await loadServices();
      onChanged?.();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEdit = (s) => {
    setEditingId(s.id);
    setForm({
      name: s.name || "",
      description: s.description || "",
      country: "",
      state: "",
      city: "",
      area: "",
      bank: s.bank || "",
      branch: s.branch || "",
      available_days: s.available_days || "MON-SAT",
      available_time_slots: s.available_time_slots || "",
      max_tokens_per_slot: s.max_tokens_per_slot ?? 5,
      avg_service_minutes: s.avg_service_minutes ?? 10,
      slot_duration_minutes: s.slot_duration_minutes ?? 30,
      is_active: Boolean(s.is_active),
    });
    setShowForm(true);
  };

  const toggleActive = async (s) => {
    try {
      await api.patch(`/banks/services/${s.id}/`, { is_active: !s.is_active });
      notify(`"${s.name}" marked ${!s.is_active ? "Active" : "Inactive"}.`);
      await loadServices();
      onChanged?.();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const deleteService = async (s) => {
    if (!window.confirm(`Delete banking service "${s.name}"? Historical bookings will be preserved.`)) return;
    try {
      await api.delete(`/banks/services/${s.id}/`);
      notify(`"${s.name}" deleted (existing booking history preserved).`);
      await loadServices();
      onChanged?.();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  return (
    <div className="sq-card p-3">
      {msg.text && <div className={`alert alert-${msg.type} py-2 small`}>{msg.text}</div>}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 className="fw-bold mb-0">BANKING SERVICE MANAGEMENT ({filteredServices.length})</h5>
          <div className="small text-muted">Assign custom services to banks or specific branches; changes sync automatically to booking dropdowns.</div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm fw-semibold"
          onClick={() => {
            if (showForm) resetForm();
            else {
              setEditingId(null);
              setForm({ ...EMPTY_FORM, bank: banks[0]?.id || "" });
              setShowForm(true);
            }
          }}
        >
          <i className="bi bi-plus-lg me-1" /> Add Bank Service
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-light border rounded-3 p-3 mb-3">
          <h6 className="fw-bold mb-2">{editingId ? "Edit Bank Service" : "Add Bank Service"}</h6>
          <div className="row g-2">
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Service Name *</label>
              <input className="form-control form-control-sm" placeholder="e.g. ATM Card Services" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="col-md-8">
              <label className="form-label small fw-semibold mb-1">Service Description</label>
              <input className="form-control form-control-sm" placeholder="Short description for customers" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">Country</label>
              <select className="form-select form-select-sm" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value, state: "", city: "", area: "", branch: "" })}>
                <option value="">All Countries</option>
                {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">State</label>
              <select className="form-select form-select-sm" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value, city: "", area: "", branch: "" })}>
                <option value="">All States</option>
                {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">City</label>
              <select className="form-select form-select-sm" value={form.city} disabled={!form.state} onChange={(e) => setForm({ ...form, city: e.target.value, area: "", branch: "" })}>
                <option value="">All Cities</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">Area / Locality</label>
              <select className="form-select form-select-sm" value={form.area} disabled={!form.city} onChange={(e) => setForm({ ...form, area: e.target.value, branch: "" })}>
                <option value="">All Areas</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Bank Name *</label>
              <select className="form-select form-select-sm" value={form.bank} onChange={(e) => setForm({ ...form, bank: e.target.value, branch: "" })} required>
                <option value="">Select Bank</option>
                {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Bank Branch (blank = all branches)</label>
              <select className="form-select form-select-sm" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                <option value="">All Branches of Selected Bank</option>
                {matchingBranches.map((br) => <option key={br.id} value={br.id}>{br.name} ({br.city_name})</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Available Days</label>
              <input className="form-control form-control-sm" placeholder="MON-SAT" value={form.available_days} onChange={(e) => setForm({ ...form, available_days: e.target.value })} />
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Available Time Slots (comma-separated, optional)</label>
              <input className="form-control form-control-sm" placeholder="09:30 AM - 10:00 AM, 10:00 AM - 10:30 AM" value={form.available_time_slots} onChange={(e) => setForm({ ...form, available_time_slots: e.target.value })} />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">Max Tokens/Slot</label>
              <input type="number" min={1} max={100} className="form-control form-control-sm" value={form.max_tokens_per_slot} onChange={(e) => setForm({ ...form, max_tokens_per_slot: e.target.value })} />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">Est. Duration (m)</label>
              <input type="number" min={1} max={180} className="form-control form-control-sm" value={form.avg_service_minutes} onChange={(e) => setForm({ ...form, avg_service_minutes: e.target.value })} />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">Status</label>
              <select className="form-select form-select-sm" value={form.is_active ? "ACTIVE" : "INACTIVE"} onChange={(e) => setForm({ ...form, is_active: e.target.value === "ACTIVE" })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
            <div className="col-md-2 d-flex align-items-end gap-1">
              <button className="btn btn-primary btn-sm flex-grow-1" type="submit">{editingId ? "Update" : "Save"}</button>
              <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetForm}>Cancel</button>
            </div>
          </div>
        </form>
      )}

      <div className="row g-2 mb-3">
        <div className="col-md-5">
          <input className="form-control form-control-sm" placeholder="Search services, banks, or branches..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="col-md-4">
          <select className="form-select form-select-sm" value={bankFilter} onChange={(e) => setBankFilter(e.target.value)}>
            <option value="">All Banks</option>
            {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="col-md-3">
          <select className="form-select form-select-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      </div>

      <div className="table-responsive">
        <table className="table table-hover align-middle small mb-0">
          <thead className="table-light">
            <tr>
              <th>Service Name</th>
              <th>Bank</th>
              <th>Branch</th>
              <th>Days / Slots</th>
              <th>Cap / Dur</th>
              <th>Status</th>
              <th className="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredServices.length === 0 ? (
              <tr><td colSpan={7} className="text-center text-muted py-3">No banking services match the filters.</td></tr>
            ) : filteredServices.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="fw-semibold">{s.name}</div>
                  {s.description && <div className="text-muted" style={{ fontSize: "0.72rem" }}>{s.description}</div>}
                </td>
                <td>{s.bank_name}</td>
                <td>{s.branch ? `${s.branch_name} (${s.city_name})` : "All Branches"}</td>
                <td>
                  <div>{s.available_days}</div>
                  {s.available_time_slots && <div className="text-muted" style={{ fontSize: "0.7rem" }}>{s.available_time_slots}</div>}
                </td>
                <td>{s.max_tokens_per_slot}/slot · {s.avg_service_minutes}m</td>
                <td>
                  <span className={`badge ${s.is_active ? "bg-success" : "bg-secondary"}`}>
                    {s.is_active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="text-end text-nowrap">
                  <button className="btn btn-sm btn-outline-primary me-1" onClick={() => startEdit(s)}>Edit</button>
                  <button className="btn btn-sm btn-outline-warning me-1" onClick={() => toggleActive(s)}>{s.is_active ? "Deactivate" : "Activate"}</button>
                  <button className="btn btn-sm btn-outline-danger" onClick={() => deleteService(s)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
