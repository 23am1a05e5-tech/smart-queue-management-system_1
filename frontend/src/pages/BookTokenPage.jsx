import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { WS_URL, getErrorMsg } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { TokenReceiptModal } from "../components/Common";

const DEFAULT_TIME_SLOTS = [
  "09:00 AM - 09:30 AM",
  "09:30 AM - 10:00 AM",
  "10:00 AM - 10:30 AM",
  "10:30 AM - 11:00 AM",
  "11:00 AM - 11:30 AM",
  "11:30 AM - 12:00 PM",
  "02:00 PM - 02:30 PM",
  "02:30 PM - 03:00 PM",
  "03:00 PM - 03:30 PM",
  "04:00 PM - 04:30 PM",
];

function formatTime12h(totalMinutes) {
  const h24 = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

function parseHHMM(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function buildDoctorSlots(doctor) {
  const avails = doctor?.availabilities || [];
  if (avails.length === 0) return DEFAULT_TIME_SLOTS;
  const slots = [];
  for (const av of avails) {
    const start = parseHHMM(av.start_time);
    const end = parseHHMM(av.end_time);
    const step = Math.max(10, Number(av.slot_duration_minutes) || 30);
    for (let cur = start; cur + step <= end; cur += step) {
      slots.push(`${formatTime12h(cur)} - ${formatTime12h(cur + step)}`);
    }
  }
  return slots.length > 0 ? slots : DEFAULT_TIME_SLOTS;
}

function buildBranchSlots(branch) {
  if (!branch?.opening_time || !branch?.closing_time) return DEFAULT_TIME_SLOTS;
  const start = parseHHMM(branch.opening_time);
  const end = parseHHMM(branch.closing_time);
  const slots = [];
  for (let cur = start; cur + 30 <= end; cur += 30) {
    slots.push(`${formatTime12h(cur)} - ${formatTime12h(cur + 30)}`);
  }
  return slots.length > 0 ? slots : DEFAULT_TIME_SLOTS;
}

export function BookTokenPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [category, setCategory] = useState(params.get("category") === "BANK" ? "BANK" : "HOSPITAL");

  const [countries, setCountries] = useState([]);
  const [country, setCountry] = useState("");
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);
  const [stateId, setStateId] = useState("");
  const [cityId, setCityId] = useState("");
  const [areaId, setAreaId] = useState("");

  const [hospitals, setHospitals] = useState([]);
  const [loadingHospitals, setLoadingHospitals] = useState(false);
  const [selectedHospital, setSelectedHospital] = useState("");
  const [departments, setDepartments] = useState([]);
  const [loadingDepts, setLoadingDepts] = useState(false);
  const [selectedDept, setSelectedDept] = useState("");
  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState("");

  const [banks, setBanks] = useState([]);
  const [selectedBank, setSelectedBank] = useState("");
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState("");
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [bankServices, setBankServices] = useState([]);
  const [selectedBankService, setSelectedBankService] = useState("");
  const [loadingBankServices, setLoadingBankServices] = useState(false);

  const [bookingDate, setBookingDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState(DEFAULT_TIME_SLOTS[1]);
  const [liveSlots, setLiveSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const selectedHospitalObj =
    category === "HOSPITAL" ? hospitals.find((h) => h.id === selectedHospital) : null;
  const selectedDoctorObj =
    category === "HOSPITAL" ? doctors.find((d) => d.id === selectedDoctor) : null;
  const selectedBranchObj =
    category === "BANK" ? branches.find((b) => b.id === selectedBranch) : null;
  const availableSlots =
    liveSlots.length > 0
      ? liveSlots
      : (category === "HOSPITAL" && selectedDoctorObj
          ? buildDoctorSlots(selectedDoctorObj)
          : category === "BANK" && selectedBranchObj
            ? buildBranchSlots(selectedBranchObj)
            : DEFAULT_TIME_SLOTS
        ).map((label) => ({ label, booked: 0, capacity: null, remaining: null, is_full: false }));

  useEffect(() => {
    const labels = availableSlots.map((s) => s.label);
    if (!labels.includes(slot)) {
      const firstOpen = availableSlots.find((s) => !s.is_full) || availableSlots[0];
      if (firstOpen) setSlot(firstOpen.label);
    }
  }, [availableSlots, slot]);

  useEffect(() => {
    let active = true;
    api
      .get("/locations/countries/", { params: { is_active: "true" } })
      .then((r) => {
        if (!active) return;
        const list = Array.isArray(r.data) ? r.data : r.data.results || [];
        setCountries(list);
        if (list.length > 0) {
          setCountry((prev) => prev || list[0].id);
        }
      })
      .catch(() => { if (active) setCountries([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const params = { is_active: "true" };
    if (country) params.country = country;
    api
      .get("/locations/states/", { params })
      .then((r) => { if (active) setStates(Array.isArray(r.data) ? r.data : r.data.results || []); })
      .catch(() => { if (active) setStates([]); });
    return () => { active = false; };
  }, [country]);

  useEffect(() => {
    let active = true;
    const params = { category, booking_date: bookingDate };
    if (category === "HOSPITAL") {
      if (selectedHospital) params.hospital = selectedHospital;
      if (selectedDept) params.department = selectedDept;
      if (selectedDoctor) params.doctor = selectedDoctor;
    } else {
      if (!selectedBranch) { setLiveSlots([]); return () => { active = false; }; }
      params.bank_branch = selectedBranch;
      if (selectedBankService) params.bank_service = selectedBankService;
    }
    const fetchSlots = () => {
      setLoadingSlots(true);
      api
        .get("/tokens/available-slots/", { params })
        .then((r) => { if (active) setLiveSlots(r.data?.slots || []); })
        .catch(() => { if (active) setLiveSlots([]); })
        .finally(() => { if (active) setLoadingSlots(false); });
    };
    fetchSlots();
    const ws = new WebSocket(WS_URL);
    ws.onmessage = () => fetchSlots();
    return () => { active = false; ws.close(); };
  }, [category, bookingDate, selectedHospital, selectedDept, selectedDoctor, selectedBranch, selectedBankService]);

  useEffect(() => {
    let active = true;
    const params = { is_active: "true" };
    if (stateId) params.state = stateId;
    api
      .get("/locations/cities/", { params })
      .then((r) => { if (active) setCities(Array.isArray(r.data) ? r.data : r.data.results || []); })
      .catch(() => { if (active) setCities([]); });
    return () => { active = false; };
  }, [stateId]);

  useEffect(() => {
    let active = true;
    const params = { is_active: "true" };
    if (cityId) params.city = cityId;
    api
      .get("/locations/areas/", { params })
      .then((r) => { if (active) setAreas(Array.isArray(r.data) ? r.data : r.data.results || []); })
      .catch(() => { if (active) setAreas([]); });
    return () => { active = false; };
  }, [cityId]);

  useEffect(() => {
    let active = true;
    const q = { is_active: "true" };
    if (stateId) q.state = stateId;
    if (cityId) q.city = cityId;
    if (areaId) q.area = areaId;
    if (category === "HOSPITAL") {
      setLoadingHospitals(true);
      api
        .get("/hospitals/", { params: q })
        .then((r) => { if (active) setHospitals(r.data.results || r.data); })
        .catch(() => { if (active) setHospitals([]); })
        .finally(() => { if (active) setLoadingHospitals(false); });
    } else {
      api
        .get("/banks/", { params: { is_active: "true" } })
        .then((r) => { if (active) setBanks(Array.isArray(r.data) ? r.data : r.data.results || []); })
        .catch(() => { if (active) setBanks([]); });
      if (selectedBank) q.bank = selectedBank;
      setLoadingBranches(true);
      api
        .get("/banks/branches/", { params: q })
        .then((r) => { if (active) setBranches(r.data.results || r.data); })
        .catch(() => { if (active) setBranches([]); })
        .finally(() => { if (active) setLoadingBranches(false); });
    }
    return () => { active = false; };
  }, [category, stateId, cityId, areaId, selectedBank]);

  const clearFilters = () => {
    setCountry("");
    setStateId("");
    setCityId("");
    setAreaId("");
    setCities([]);
    setAreas([]);
    setSelectedHospital("");
    setSelectedDept("");
    setSelectedDoctor("");
    setDepartments([]);
    setDoctors([]);
    setSelectedBank("");
    setSelectedBranch("");
    setSelectedBankService("");
    setBankServices([]);
    setNotes("");
    setError("");
  };

  useEffect(() => {
    let active = true;
    const q = { is_active: "true" };
    if (selectedHospital) q.hospital = selectedHospital;
    setLoadingDepts(true);
    api
      .get("/hospitals/departments/", { params: q })
      .then((r) => { if (active) setDepartments(Array.isArray(r.data) ? r.data : r.data.results || []); })
      .catch(() => { if (active) setDepartments([]); })
      .finally(() => { if (active) setLoadingDepts(false); });
    return () => { active = false; };
  }, [selectedHospital]);

  useEffect(() => {
    let active = true;
    const q = { is_available: "true" };
    if (selectedDept) q.department = selectedDept;
    else if (selectedHospital) q.hospital = selectedHospital;
    setLoadingDoctors(true);
    api
      .get("/hospitals/doctors/", { params: q })
      .then((r) => { if (active) setDoctors(Array.isArray(r.data) ? r.data : r.data.results || []); })
      .catch(() => { if (active) setDoctors([]); })
      .finally(() => { if (active) setLoadingDoctors(false); });
    return () => { active = false; };
  }, [selectedHospital, selectedDept]);

  useEffect(() => {
    let active = true;
    const q = { is_active: "true" };
    if (selectedBranch) q.for_branch = selectedBranch;
    else if (selectedBank) q.bank = selectedBank;
    setLoadingBankServices(true);
    api
      .get("/banks/services/", { params: q })
      .then((r) => { if (active) setBankServices(r.data.results || r.data); })
      .catch(() => { if (active) setBankServices([]); })
      .finally(() => { if (active) setLoadingBankServices(false); });
    return () => { active = false; };
  }, [selectedBranch, selectedBank]);

  const handleBook = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const payload =
        category === "HOSPITAL"
          ? { category, hospital: selectedHospital, department: selectedDept, doctor: selectedDoctor || null, booking_date: bookingDate, booking_time_slot: slot, notes }
          : { category, bank_branch: selectedBranch, bank_service: selectedBankService, booking_date: bookingDate, booking_time_slot: slot, notes };
      const { data } = await api.post("/tokens/book/", payload);
      setReceipt(data.token);
    } catch (err) {
      setError(getErrorMsg(err, "Booking failed."));
    } finally {
      setBusy(false);
    }
  };

  const inner = (
    <div className={isAuthenticated ? "" : "container py-4"}>
      <div className="sq-card p-4">
        <div className="d-flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            className={`btn flex-grow-1 fw-semibold py-2 ${category === "HOSPITAL" ? "btn-primary" : "btn-outline-primary"}`}
            onClick={() => { setCategory("HOSPITAL"); setSelectedBranch(""); setSelectedBankService(""); }}
          >
            <i className="bi bi-hospital me-2" /> Hospital Token (H001...)
          </button>
          <button
            type="button"
            className={`btn flex-grow-1 fw-semibold py-2 ${category === "BANK" ? "btn-primary" : "btn-outline-primary"}`}
            onClick={() => { setCategory("BANK"); setSelectedHospital(""); setSelectedDept(""); setSelectedDoctor(""); }}
          >
            <i className="bi bi-bank me-2" /> Bank Token (B001...)
          </button>
        </div>

        {error && <div className="alert alert-danger py-2 small">{error}</div>}

        <form onSubmit={handleBook}>
          <div className="row g-3 mb-3 align-items-end">
            <div className="col-sm-6 col-lg-2">
              <label className="form-label small fw-semibold">Country</label>
              <select
                className="form-select"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setStateId("");
                  setCityId("");
                  setAreaId("");
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">All Countries</option>
                {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-sm-6 col-lg-2">
              <label className="form-label small fw-semibold">State</label>
              <select
                className="form-select"
                value={stateId}
                disabled={!country && states.length === 0}
                onChange={(e) => {
                  setStateId(e.target.value);
                  setCityId("");
                  setAreaId("");
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">All States</option>
                {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="col-sm-6 col-lg-2">
              <label className="form-label small fw-semibold">City</label>
              <select
                className="form-select"
                value={cityId}
                onChange={(e) => {
                  setCityId(e.target.value);
                  setAreaId("");
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">All Cities ({cities.length})</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}{stateId ? "" : ` (${c.state_name})`}</option>)}
              </select>
            </div>
            <div className="col-sm-6 col-lg-2">
              <label className="form-label small fw-semibold">Area / Locality</label>
              <select
                className="form-select"
                value={areaId}
                onChange={(e) => {
                  setAreaId(e.target.value);
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">All Areas ({areas.length})</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}{cityId ? "" : ` (${a.city_name})`}</option>)}
              </select>
            </div>
            <div className="col-sm-6 col-lg-2">
              <label className="form-label small fw-semibold">Service Category</label>
              <select
                className="form-select"
                value={category}
                onChange={(e) => {
                  const next = e.target.value;
                  setCategory(next);
                  setSelectedHospital("");
                  setSelectedDept("");
                  setSelectedDoctor("");
                  setSelectedBranch("");
                  setSelectedBankService("");
                }}
              >
                <option value="HOSPITAL">Hospitals</option>
                <option value="BANK">Banks</option>
              </select>
            </div>
            <div className="col-sm-6 col-lg-2 d-grid">
              <button type="button" className="btn btn-outline-secondary" onClick={clearFilters}>
                <i className="bi bi-x-lg me-1" /> Clear
              </button>
            </div>
          </div>

          {category === "HOSPITAL" && !loadingHospitals && hospitals.length === 0 && (
            <div className="alert alert-warning py-2 small">
              No service centres found for the selected location and category.
            </div>
          )}
          {category === "BANK" && !loadingBranches && branches.length === 0 && (
            <div className="alert alert-warning py-2 small">
              No service centres found for the selected location and category.
            </div>
          )}

          {category === "HOSPITAL" ? (
            <div className="row g-3 mb-3">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Service Centre (Hospital)</label>
                <select className="form-select" value={selectedHospital} onChange={(e) => setSelectedHospital(e.target.value)} required disabled={loadingHospitals}>
                  <option value="">
                    {loadingHospitals
                      ? "Loading hospitals..."
                      : hospitals.length === 0
                        ? "No service centres found"
                        : `Choose Hospital (${hospitals.length})`}
                  </option>
                  {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} — {h.area_name}, {h.city_name}</option>)}
                </select>
                {selectedHospitalObj && (
                  <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                    Hours: {selectedHospitalObj.opening_time?.slice(0, 5)}–{selectedHospitalObj.closing_time?.slice(0, 5)} · {selectedHospitalObj.address}
                    {selectedHospitalObj.phone ? ` · ${selectedHospitalObj.phone}` : ""}
                  </div>
                )}
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Department</label>
                <select
                  className="form-select"
                  value={selectedDept}
                  disabled={loadingDepts}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedDept(id);
                    setSelectedDoctor("");
                    const found = departments.find((d) => d.id === id);
                    if (found && !selectedHospital) setSelectedHospital(found.hospital);
                  }}
                  required
                >
                  <option value="">
                    {loadingDepts
                      ? "Loading departments..."
                      : departments.length === 0
                        ? "No active departments found"
                        : `Choose Department (${departments.length})`}
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}{selectedHospital ? "" : ` — ${d.hospital_name}`} (~{d.avg_consultation_minutes}m)
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Doctor (optional)</label>
                <select
                  className="form-select"
                  value={selectedDoctor}
                  disabled={loadingDoctors}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedDoctor(id);
                    const found = doctors.find((d) => d.id === id);
                    if (found) {
                      if (!selectedHospital) setSelectedHospital(found.hospital);
                      if (!selectedDept) setSelectedDept(found.department);
                    }
                  }}
                >
                  <option value="">
                    {loadingDoctors
                      ? "Loading doctors..."
                      : `Any Available Doctor (${doctors.length})`}
                  </option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.qualification}){selectedDept ? "" : ` — ${d.department_name}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="row g-3 mb-3">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Select Bank</label>
                <select
                  className="form-select"
                  value={selectedBank}
                  onChange={(e) => {
                    setSelectedBank(e.target.value);
                    setSelectedBranch("");
                    setSelectedBankService("");
                  }}
                >
                  <option value="">All Banks ({banks.length})</option>
                  {banks.map((bk) => (
                    <option key={bk.id} value={bk.id}>{bk.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Select Bank Branch</label>
                <select
                  className="form-select"
                  value={selectedBranch}
                  onChange={(e) => {
                    setSelectedBranch(e.target.value);
                    setSelectedBankService("");
                  }}
                  required
                  disabled={loadingBranches}
                >
                  <option value="">
                    {loadingBranches
                      ? "Loading branches..."
                      : branches.length === 0
                        ? "No bank branches found for this location"
                        : `Choose Branch (${branches.length})`}
                  </option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} — {b.name} ({b.area_name}, {b.city_name})
                    </option>
                  ))}
                </select>
                {selectedBranchObj && (
                  <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                    Hours: {selectedBranchObj.opening_time?.slice(0, 5)}–{selectedBranchObj.closing_time?.slice(0, 5)} · {selectedBranchObj.address}
                  </div>
                )}
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Banking Service</label>
                <select
                  className="form-select"
                  value={selectedBankService}
                  disabled={loadingBankServices}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedBankService(id);
                    const found = bankServices.find((s) => s.id === id);
                    if (found) {
                      if (!selectedBank) setSelectedBank(found.bank);
                      if (found.branch && !selectedBranch) setSelectedBranch(found.branch);
                    }
                  }}
                  required
                >
                  <option value="">
                    {loadingBankServices
                      ? "Loading services..."
                      : bankServices.length === 0
                        ? "No services configured"
                        : `Choose Service (${bankServices.length})`}
                  </option>
                  {bankServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}{selectedBank ? "" : ` — ${s.bank_name}`} (~{s.avg_service_minutes}m)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Booking Date</label>
              <input type="date" className="form-control" value={bookingDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setBookingDate(e.target.value)} required />
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">
                Time Slot {loadingSlots && <span className="text-muted fw-normal">(checking...)</span>}
              </label>
              <select className="form-select" value={slot} onChange={(e) => setSlot(e.target.value)}>
                {availableSlots.map((t) => (
                  <option key={t.label} value={t.label} disabled={t.is_full}>
                    {t.label}
                    {t.capacity != null
                      ? t.is_full
                        ? " (FULL)"
                        : ` (${t.remaining} left)`
                      : ""}
                  </option>
                ))}
              </select>
              {selectedDoctorObj?.availabilities?.length > 0 && (
                <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                  Available: {selectedDoctorObj.availabilities.map((a) => `${a.day_of_week} (${a.start_time.slice(0, 5)}–${a.end_time.slice(0, 5)})`).join(", ")}
                </div>
              )}
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Notes (optional)</label>
              <input className="form-control" placeholder="Any notes for staff" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <button className="btn btn-primary btn-lg w-100 fw-semibold" disabled={busy}>
            {busy ? "Generating Token..." : isAuthenticated ? "Book Digital Token & Generate QR" : "Sign In to Book Token"}
          </button>
        </form>
      </div>

      <TokenReceiptModal
        token={receipt}
        onClose={() => { setReceipt(null); navigate("/customer/dashboard"); }}
      />
    </div>
  );

  return isAuthenticated ? (
    <DashboardLayout title="Book Digital Token">{inner}</DashboardLayout>
  ) : (
    <PublicLayout>{inner}</PublicLayout>
  );
}
