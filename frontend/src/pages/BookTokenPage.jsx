import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { getErrorMsg } from "../services/api";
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

  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);
  const [stateId, setStateId] = useState("");
  const [cityId, setCityId] = useState("");
  const [areaId, setAreaId] = useState("");

  const [hospitals, setHospitals] = useState([]);
  const [selectedHospital, setSelectedHospital] = useState("");
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState("");
  const [doctors, setDoctors] = useState([]);
  const [selectedDoctor, setSelectedDoctor] = useState("");

  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState("");
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [bankServices, setBankServices] = useState([]);
  const [selectedBankService, setSelectedBankService] = useState("");
  const [loadingBankServices, setLoadingBankServices] = useState(false);

  const [bookingDate, setBookingDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState(DEFAULT_TIME_SLOTS[1]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const selectedDoctorObj =
    category === "HOSPITAL" ? doctors.find((d) => d.id === selectedDoctor) : null;
  const selectedBranchObj =
    category === "BANK" ? branches.find((b) => b.id === selectedBranch) : null;
  const availableSlots =
    category === "HOSPITAL" && selectedDoctorObj
      ? buildDoctorSlots(selectedDoctorObj)
      : category === "BANK" && selectedBranchObj
        ? buildBranchSlots(selectedBranchObj)
        : DEFAULT_TIME_SLOTS;

  useEffect(() => {
    if (!availableSlots.includes(slot)) {
      setSlot(availableSlots[0]);
    }
  }, [availableSlots, slot]);

  useEffect(() => {
    api.get("/locations/states/").then((r) => setStates(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!stateId) { setCities([]); return; }
    api.get("/locations/cities/", { params: { state: stateId } }).then((r) => setCities(r.data)).catch(() => setCities([]));
  }, [stateId]);

  useEffect(() => {
    if (!cityId) { setAreas([]); return; }
    api.get("/locations/areas/", { params: { city: cityId } }).then((r) => setAreas(r.data)).catch(() => setAreas([]));
  }, [cityId]);

  useEffect(() => {
    const q = {};
    if (stateId) q.state = stateId;
    if (cityId) q.city = cityId;
    if (areaId) q.area = areaId;
    if (category === "HOSPITAL") {
      api.get("/hospitals/", { params: q }).then((r) => setHospitals(r.data.results || r.data)).catch(() => setHospitals([]));
    } else {
      setLoadingBranches(true);
      api
        .get("/banks/branches/", { params: q })
        .then((r) => setBranches(r.data.results || r.data))
        .catch(() => setBranches([]))
        .finally(() => setLoadingBranches(false));
    }
  }, [category, stateId, cityId, areaId]);

  useEffect(() => {
    setSelectedDept(""); setSelectedDoctor(""); setDoctors([]);
    if (!selectedHospital) { setDepartments([]); return; }
    api.get("/hospitals/departments/", { params: { hospital: selectedHospital } }).then((r) => setDepartments(r.data)).catch(() => {});
  }, [selectedHospital]);

  useEffect(() => {
    setSelectedDoctor("");
    if (!selectedDept) { setDoctors([]); return; }
    api.get("/hospitals/doctors/", { params: { department: selectedDept } }).then((r) => setDoctors(r.data)).catch(() => {});
  }, [selectedDept]);

  useEffect(() => {
    setSelectedBankService("");
    if (!selectedBranch) { setBankServices([]); return; }
    const br = branches.find((b) => b.id === selectedBranch);
    if (!br) return;
    setLoadingBankServices(true);
    api
      .get("/banks/services/", { params: { bank: br.bank } })
      .then((r) => setBankServices(r.data.results || r.data))
      .catch(() => setBankServices([]))
      .finally(() => setLoadingBankServices(false));
  }, [selectedBranch, branches]);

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
          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <label className="form-label small fw-semibold">State</label>
              <select
                className="form-select"
                value={stateId}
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
            <div className="col-md-4">
              <label className="form-label small fw-semibold">City</label>
              <select
                className="form-select"
                value={cityId}
                disabled={!stateId}
                onChange={(e) => {
                  setCityId(e.target.value);
                  setAreaId("");
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">{stateId ? "All Cities" : "Select State first"}</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Area</label>
              <select
                className="form-select"
                value={areaId}
                disabled={!cityId}
                onChange={(e) => {
                  setAreaId(e.target.value);
                  setSelectedHospital("");
                  setSelectedBranch("");
                }}
              >
                <option value="">{cityId ? "All Areas" : "Select City first"}</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>

          {category === "HOSPITAL" ? (
            <div className="row g-3 mb-3">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Select Hospital</label>
                <select className="form-select" value={selectedHospital} onChange={(e) => setSelectedHospital(e.target.value)} required>
                  <option value="">Choose Hospital ({hospitals.length})</option>
                  {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} — {h.area_name}, {h.city_name}</option>)}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Department</label>
                <select className="form-select" value={selectedDept} disabled={!selectedHospital} onChange={(e) => setSelectedDept(e.target.value)} required>
                  <option value="">Choose Department</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name} (~{d.avg_consultation_minutes}m)</option>)}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Doctor (optional)</label>
                <select className="form-select" value={selectedDoctor} disabled={!selectedDept} onChange={(e) => setSelectedDoctor(e.target.value)}>
                  <option value="">Any Available Doctor</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.qualification})</option>)}
                </select>
              </div>
            </div>
          ) : (
            <div className="row g-3 mb-3">
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Select Bank Branch</label>
                <select className="form-select" value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} required disabled={loadingBranches}>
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
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Banking Service</label>
                <select className="form-select" value={selectedBankService} disabled={!selectedBranch || loadingBankServices} onChange={(e) => setSelectedBankService(e.target.value)} required>
                  <option value="">
                    {!selectedBranch
                      ? "Select branch first"
                      : loadingBankServices
                        ? "Loading services..."
                        : bankServices.length === 0
                          ? "No services configured for this branch"
                          : `Choose Service (${bankServices.length})`}
                  </option>
                  {bankServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (~{s.avg_service_minutes}m)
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
              <label className="form-label small fw-semibold">Time Slot</label>
              <select className="form-select" value={slot} onChange={(e) => setSlot(e.target.value)}>
                {availableSlots.map((t) => <option key={t} value={t}>{t}</option>)}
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
