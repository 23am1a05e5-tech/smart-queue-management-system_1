import React, { useCallback, useEffect, useMemo, useState } from "react";
import api, { getErrorMsg } from "../services/api";
import { DashboardLayout } from "../layouts/DashboardLayout";

export function LocationManagementPage({ initialView = "cities" }) {
  const isCities = initialView === "cities";
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ text: "", type: "success" });

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [countryId, setCountryId] = useState("");
  const [stateId, setStateId] = useState("");
  const [cityId, setCityId] = useState("");
  const [name, setName] = useState("");
  const [postalCode, setPostalCode] = useState("");

  const notify = (text, type = "success") => setMsg({ text, type });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [co, st, ci, ar] = await Promise.all([
        api.get("/locations/countries/"),
        api.get("/locations/states/"),
        api.get("/locations/cities/"),
        api.get("/locations/areas/"),
      ]);
      const coList = Array.isArray(co.data) ? co.data : co.data.results || [];
      setCountries(coList);
      setStates(Array.isArray(st.data) ? st.data : st.data.results || []);
      setCities(Array.isArray(ci.data) ? ci.data : ci.data.results || []);
      setAreas(Array.isArray(ar.data) ? ar.data : ar.data.results || []);
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    setShowForm(false);
    setEditingId(null);
    setSearch("");
  }, [loadAll, initialView]);

  const formStates = useMemo(
    () => (countryId ? states.filter((s) => s.country === countryId) : states),
    [states, countryId]
  );

  const formCities = useMemo(
    () => (stateId ? cities.filter((c) => c.state === stateId) : cities),
    [cities, stateId]
  );

  const filteredCities = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cities;
    return cities.filter((c) =>
      `${c.name} ${c.state_name || ""}`.toLowerCase().includes(q)
    );
  }, [cities, search]);

  const filteredAreas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return areas;
    return areas.filter((a) =>
      `${a.name} ${a.city_name || ""} ${a.state_name || ""} ${a.postal_code || ""}`.toLowerCase().includes(q)
    );
  }, [areas, search]);

  const resetForm = () => {
    setEditingId(null);
    setCountryId(countries[0]?.id || "");
    setStateId("");
    setCityId("");
    setName("");
    setPostalCode("");
    setShowForm(false);
  };

  const openAdd = () => {
    setEditingId(null);
    setCountryId(countries[0]?.id || "");
    setStateId("");
    setCityId("");
    setName("");
    setPostalCode("");
    setShowForm(true);
  };

  const startEditCity = (c) => {
    const stObj = states.find((s) => s.id === c.state);
    setEditingId(c.id);
    setCountryId(stObj?.country || countries[0]?.id || "");
    setStateId(c.state);
    setName(c.name);
    setShowForm(true);
  };

  const startEditArea = (a) => {
    const ciObj = cities.find((c) => c.id === a.city);
    const stObj = states.find((s) => s.id === ciObj?.state);
    setEditingId(a.id);
    setCountryId(stObj?.country || countries[0]?.id || "");
    setStateId(ciObj?.state || "");
    setCityId(a.city);
    setName(a.name);
    setPostalCode(a.postal_code || "");
    setShowForm(true);
  };

  const saveCity = async (e) => {
    e.preventDefault();
    try {
      const payload = { state: stateId, name: name.trim() };
      if (editingId) {
        await api.patch(`/locations/cities/${editingId}/`, payload);
        notify(`City "${payload.name}" updated.`);
      } else {
        await api.post("/locations/cities/", { ...payload, is_active: true });
        notify(`City "${payload.name}" added.`);
      }
      resetForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const saveArea = async (e) => {
    e.preventDefault();
    try {
      const payload = { city: cityId, name: name.trim(), postal_code: postalCode.trim() };
      if (editingId) {
        await api.patch(`/locations/areas/${editingId}/`, payload);
        notify(`Area "${payload.name}" updated.`);
      } else {
        await api.post("/locations/areas/", { ...payload, is_active: true });
        notify(`Area "${payload.name}" added.`);
      }
      resetForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const toggleActive = async (resource, item) => {
    try {
      await api.patch(`/locations/${resource}/${item.id}/`, { is_active: !item.is_active });
      notify(`"${item.name}" marked ${!item.is_active ? "Active" : "Inactive"}.`);
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  return (
    <DashboardLayout title={isCities ? "Location Management — Cities" : "Location Management — Areas / Localities"}>
      {msg.text && <div className={`alert alert-${msg.type} py-2 small mb-3`}>{msg.text}</div>}

      <div className="sq-card p-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div>
            <h5 className="fw-bold mb-0">
              {isCities ? `Cities (${filteredCities.length})` : `Areas / Localities (${filteredAreas.length})`}
            </h5>
            <div className="small text-muted">
              Active {isCities ? "cities" : "areas"} appear automatically in Hospital, Bank, and Customer Booking dropdowns.
            </div>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <input
              className="form-control form-control-sm"
              style={{ minWidth: 220 }}
              placeholder={isCities ? "Search city or state..." : "Search area, city, or state..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button" className="btn btn-primary btn-sm fw-semibold text-nowrap" onClick={() => (showForm ? resetForm() : openAdd())}>
              <i className="bi bi-plus-lg me-1" /> {isCities ? "Add City" : "Add Area"}
            </button>
          </div>
        </div>

        {showForm && (
          <form onSubmit={isCities ? saveCity : saveArea} className="bg-light border rounded-3 p-3 mb-3">
            <h6 className="fw-bold mb-2">
              {editingId ? (isCities ? "Edit City" : "Edit Area / Locality") : (isCities ? "Add New City" : "Add New Area / Locality")}
            </h6>
            <div className="row g-2 align-items-end">
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Country</label>
                <select
                  className="form-select form-select-sm"
                  value={countryId}
                  onChange={(e) => { setCountryId(e.target.value); setStateId(""); setCityId(""); }}
                >
                  <option value="">All Countries</option>
                  {countries.map((co) => <option key={co.id} value={co.id}>{co.name}</option>)}
                </select>
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">State *</label>
                <select
                  className="form-select form-select-sm"
                  value={stateId}
                  onChange={(e) => { setStateId(e.target.value); setCityId(""); }}
                  required
                >
                  <option value="">Select State</option>
                  {formStates.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {!isCities && (
                <div className="col-md-3">
                  <label className="form-label small fw-semibold mb-1">City *</label>
                  <select
                    className="form-select form-select-sm"
                    value={cityId}
                    onChange={(e) => setCityId(e.target.value)}
                    required
                  >
                    <option value="">Select City</option>
                    {formCities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div className={isCities ? "col-md-4" : "col-md-3"}>
                <label className="form-label small fw-semibold mb-1">{isCities ? "City Name *" : "Area / Locality Name *"}</label>
                <input
                  className="form-control form-control-sm"
                  placeholder={isCities ? "e.g. Nandyal" : "e.g. Padmavathi Nagar"}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              {!isCities && (
                <div className="col-md-3">
                  <label className="form-label small fw-semibold mb-1">Postal Code (optional)</label>
                  <input className="form-control form-control-sm" placeholder="e.g. 518501" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
                </div>
              )}
              <div className="col-md-2 d-flex gap-1">
                <button className="btn btn-primary btn-sm flex-grow-1" type="submit">{editingId ? "Update" : "Save"}</button>
                <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetForm}>Cancel</button>
              </div>
            </div>
          </form>
        )}

        {loading ? (
          <div className="text-center text-muted py-4">Loading locations...</div>
        ) : isCities ? (
          <div className="table-responsive">
            <table className="table table-hover align-middle small mb-0">
              <thead className="table-light">
                <tr>
                  <th>City</th>
                  <th>State</th>
                  <th>Areas</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCities.length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-muted py-3">No cities found.</td></tr>
                ) : filteredCities.map((c) => (
                  <tr key={c.id}>
                    <td className="fw-semibold">{c.name}</td>
                    <td>{c.state_name}</td>
                    <td className="tabular-nums">{c.areas_count ?? 0}</td>
                    <td>
                      <span className={`badge ${c.is_active ? "bg-success" : "bg-secondary"}`}>
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="text-end text-nowrap">
                      <button className="btn btn-sm btn-outline-primary me-1" onClick={() => startEditCity(c)}>Edit</button>
                      <button className="btn btn-sm btn-outline-warning" onClick={() => toggleActive("cities", c)}>
                        {c.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover align-middle small mb-0">
              <thead className="table-light">
                <tr>
                  <th>Area / Locality</th>
                  <th>City</th>
                  <th>State</th>
                  <th>Postal Code</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAreas.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-muted py-3">No areas found.</td></tr>
                ) : filteredAreas.map((a) => (
                  <tr key={a.id}>
                    <td className="fw-semibold">{a.name}</td>
                    <td>{a.city_name}</td>
                    <td>{a.state_name}</td>
                    <td className="text-muted">{a.postal_code || "—"}</td>
                    <td>
                      <span className={`badge ${a.is_active ? "bg-success" : "bg-secondary"}`}>
                        {a.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="text-end text-nowrap">
                      <button className="btn btn-sm btn-outline-primary me-1" onClick={() => startEditArea(a)}>Edit</button>
                      <button className="btn btn-sm btn-outline-warning" onClick={() => toggleActive("areas", a)}>
                        {a.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
