import React, { useState } from "react";
import api, { getErrorMsg } from "../services/api";

export function LocationQuickAdd({ states = [], cities = [], onChanged }) {
  const [open, setOpen] = useState(false);
  const [cityForm, setCityForm] = useState({ state: "", name: "" });
  const [areaForm, setAreaForm] = useState({ city: "", name: "" });
  const [msg, setMsg] = useState({ text: "", type: "success" });

  const addCity = async (e) => {
    e.preventDefault();
    try {
      await api.post("/locations/cities/", { state: cityForm.state, name: cityForm.name.trim(), is_active: true });
      setMsg({ text: `City "${cityForm.name.trim()}" added — now available in User Booking!`, type: "success" });
      setCityForm({ ...cityForm, name: "" });
      onChanged?.();
    } catch (err) {
      setMsg({ text: getErrorMsg(err), type: "danger" });
    }
  };

  const addArea = async (e) => {
    e.preventDefault();
    try {
      await api.post("/locations/areas/", { city: areaForm.city, name: areaForm.name.trim(), is_active: true });
      setMsg({ text: `Area "${areaForm.name.trim()}" added — now available in User Booking!`, type: "success" });
      setAreaForm({ ...areaForm, name: "" });
      onChanged?.();
    } catch (err) {
      setMsg({ text: getErrorMsg(err), type: "danger" });
    }
  };

  return (
    <div className="sq-card p-3 mb-3">
      <div className="d-flex justify-content-between align-items-center">
        <span className="fw-semibold small">
          <i className="bi bi-geo-alt-fill text-primary me-1" />
          Manage Cities &amp; Areas ({cities.length} cities)
        </span>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide" : "+ Add City / Area"}
        </button>
      </div>
      {open && (
        <div className="mt-3 pt-3 border-top">
          {msg.text && <div className={`alert alert-${msg.type} py-1 px-2 small mb-2`}>{msg.text}</div>}
          <div className="row g-3">
            <div className="col-md-6">
              <form onSubmit={addCity} className="row g-2 align-items-end">
                <div className="col-5">
                  <label className="form-label small fw-semibold mb-1">State</label>
                  <select className="form-select form-select-sm" value={cityForm.state} onChange={(e) => setCityForm({ ...cityForm, state: e.target.value })} required>
                    <option value="">Select State</option>
                    {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div className="col-5">
                  <label className="form-label small fw-semibold mb-1">New City</label>
                  <input className="form-control form-control-sm" placeholder="e.g. Nandyal" value={cityForm.name} onChange={(e) => setCityForm({ ...cityForm, name: e.target.value })} required />
                </div>
                <div className="col-2 d-grid">
                  <button className="btn btn-primary btn-sm" type="submit">Add</button>
                </div>
              </form>
            </div>
            <div className="col-md-6">
              <form onSubmit={addArea} className="row g-2 align-items-end">
                <div className="col-5">
                  <label className="form-label small fw-semibold mb-1">City</label>
                  <select className="form-select form-select-sm" value={areaForm.city} onChange={(e) => setAreaForm({ ...areaForm, city: e.target.value })} required>
                    <option value="">Select City</option>
                    {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="col-5">
                  <label className="form-label small fw-semibold mb-1">New Area / Locality</label>
                  <input className="form-control form-control-sm" placeholder="e.g. Padmavathi Nagar" value={areaForm.name} onChange={(e) => setAreaForm({ ...areaForm, name: e.target.value })} required />
                </div>
                <div className="col-2 d-grid">
                  <button className="btn btn-primary btn-sm" type="submit">Add</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
