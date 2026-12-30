import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { WS_URL, getErrorMsg } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { StatCard, StatusBadge, TokenReceiptModal } from "../components/Common";
import { LocationQuickAdd } from "../components/LocationQuickAdd";

const HOSPITAL_TYPES = [
  { value: "GOVERNMENT", label: "Government Hospital" },
  { value: "PRIVATE", label: "Private Hospital" },
  { value: "MULTI_SPECIALITY", label: "Multi-speciality Hospital" },
  { value: "GENERAL", label: "General Hospital" },
  { value: "CLINIC", label: "Clinic" },
];

const TOKEN_STATUSES = ["WAITING", "CALLED", "SERVING", "COMPLETED", "SKIPPED", "CANCELLED"];
const PAGE_SIZE = 10;

const formatDateTime = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
};

function PaginationBar({ page, totalPages, onPage }) {
  if (totalPages <= 1) return null;
  return (
    <div className="d-flex justify-content-between align-items-center pt-3 mt-2 border-top small">
      <span className="text-muted">
        Page {page} of {totalPages}
      </span>
      <div className="btn-group btn-group-sm">
        <button
          type="button"
          className="btn btn-outline-secondary"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Prev
        </button>
        <button
          type="button"
          className="btn btn-outline-secondary"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function HospitalAdminDashboard({ initialView = "dashboard" }) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const view = initialView;

  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ text: "", type: "info" });

  // Dashboard quick-create forms (existing UI preserved)
  const [newDept, setNewDept] = useState({ hospital: "", name: "", description: "", avg_consultation_minutes: 10, is_active: true });
  const [newDoc, setNewDoc] = useState({
    hospital: "",
    department: "",
    name: "",
    qualification: "MBBS, MD",
    experience_years: 5,
    consultation_fee: 400,
    is_available: true,
  });

  // Hospitals view state
  const [hospSearch, setHospSearch] = useState("");
  const [hospTypeFilter, setHospTypeFilter] = useState("");
  const [hospPage, setHospPage] = useState(1);
  const [showHospForm, setShowHospForm] = useState(false);
  const [editingHospId, setEditingHospId] = useState(null);
  const [selectedHospView, setSelectedHospView] = useState(null);
  const [hospForm, setHospForm] = useState({
    name: "",
    hospital_type: "MULTI_SPECIALITY",
    state: "",
    city: "",
    area: "",
    address: "",
    phone: "",
    email: "",
    opening_time: "08:00",
    closing_time: "20:00",
    is_active: true,
  });

  // Departments view state
  const [deptHospFilter, setDeptHospFilter] = useState(searchParams.get("hospital") || "");
  const [deptSearch, setDeptSearch] = useState("");
  const [deptPage, setDeptPage] = useState(1);
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState(null);
  const [selectedDeptView, setSelectedDeptView] = useState(null);

  // Doctors view state
  const [docSearch, setDocSearch] = useState("");
  const [docHospFilter, setDocHospFilter] = useState(searchParams.get("hospital") || "");
  const [docDeptFilter, setDocDeptFilter] = useState(searchParams.get("department") || "");
  const [docPage, setDocPage] = useState(1);
  const [showDocForm, setShowDocForm] = useState(false);
  const [editingDocId, setEditingDocId] = useState(null);
  const [selectedDocView, setSelectedDocView] = useState(null);

  // Tokens view state
  const [tokHospFilter, setTokHospFilter] = useState(searchParams.get("hospital") || "");
  const [tokDeptFilter, setTokDeptFilter] = useState(searchParams.get("department") || "");
  const [tokStatusFilter, setTokStatusFilter] = useState(searchParams.get("status") || "");
  const [tokPage, setTokPage] = useState(1);
  const [receiptToken, setReceiptToken] = useState(null);

  useEffect(() => {
    setDeptHospFilter(searchParams.get("hospital") || "");
    setDocHospFilter(searchParams.get("hospital") || "");
    setDocDeptFilter(searchParams.get("department") || "");
    setTokHospFilter(searchParams.get("hospital") || "");
    setTokDeptFilter(searchParams.get("department") || "");
    setTokStatusFilter(searchParams.get("status") || "");
    setHospPage(1);
    setDeptPage(1);
    setDocPage(1);
    setTokPage(1);
  }, [searchParams, view]);

  const notify = (text, type = "success") => setMsg({ text, type });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, d, doc, t, st, ci, ar] = await Promise.all([
        api.get("/hospitals/"),
        api.get("/hospitals/departments/"),
        api.get("/hospitals/doctors/"),
        api.get("/tokens/", { params: { category: "HOSPITAL" } }),
        api.get("/locations/states/"),
        api.get("/locations/cities/"),
        api.get("/locations/areas/"),
      ]);
      const hList = h.data.results || h.data;
      setHospitals(hList);
      setDepartments(d.data.results || d.data);
      setDoctors(doc.data.results || doc.data);
      setTokens(t.data.results || t.data);
      setStates(st.data.results || st.data);
      setCities(ci.data.results || ci.data);
      setAreas(ar.data.results || ar.data);
      if (hList.length > 0) {
        setNewDept((p) => ({ ...p, hospital: p.hospital || hList[0].id }));
        setNewDoc((p) => ({ ...p, hospital: p.hospital || hList[0].id }));
      }
    } catch (err) {
      notify(getErrorMsg(err, "Failed to load hospital data."), "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const ws = new WebSocket(WS_URL);
    ws.onmessage = () => loadAll();
    return () => ws.close();
  }, [loadAll]);

  // --- Hospital CRUD ---
  const resetHospForm = () => {
    setEditingHospId(null);
    setHospForm({
      name: "",
      hospital_type: "MULTI_SPECIALITY",
      state: "",
      city: "",
      area: "",
      address: "",
      phone: "",
      email: "",
      opening_time: "08:00",
      closing_time: "20:00",
      is_active: true,
    });
    setShowHospForm(false);
  };

  const saveHospital = async (e) => {
    e.preventDefault();
    try {
      if (editingHospId) {
        await api.patch(`/hospitals/${editingHospId}/`, hospForm);
        notify("Hospital updated successfully.");
      } else {
        await api.post("/hospitals/", hospForm);
        notify("Hospital added successfully.");
      }
      resetHospForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditHospital = (h) => {
    setEditingHospId(h.id);
    setHospForm({
      name: h.name || "",
      hospital_type: h.hospital_type || "MULTI_SPECIALITY",
      state: h.state || "",
      city: h.city || "",
      area: h.area || "",
      address: h.address || "",
      phone: h.phone || "",
      email: h.email || "",
      opening_time: (h.opening_time || "08:00").slice(0, 5),
      closing_time: (h.closing_time || "20:00").slice(0, 5),
      is_active: h.is_active ?? true,
    });
    setShowHospForm(true);
  };

  const deleteHospital = async (h) => {
    if (!window.confirm(`Delete hospital "${h.name}" and its departments/doctors?`)) return;
    try {
      await api.delete(`/hospitals/${h.id}/`);
      if (selectedHospView?.id === h.id) setSelectedHospView(null);
      notify("Hospital deleted successfully.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Department CRUD ---
  const resetDeptForm = () => {
    setEditingDeptId(null);
    setNewDept({ hospital: hospitals[0]?.id || "", name: "", description: "", avg_consultation_minutes: 10, is_active: true });
    setShowDeptForm(false);
  };

  const saveDept = async (e) => {
    e.preventDefault();
    try {
      if (editingDeptId) {
        await api.patch(`/hospitals/departments/${editingDeptId}/`, newDept);
        notify("Department updated successfully.");
      } else {
        await api.post("/hospitals/departments/", newDept);
        notify("Department added successfully.");
      }
      resetDeptForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditDept = (d) => {
    setEditingDeptId(d.id);
    setNewDept({
      hospital: d.hospital,
      name: d.name || "",
      description: d.description || "",
      avg_consultation_minutes: d.avg_consultation_minutes ?? 10,
      is_active: d.is_active ?? true,
    });
    setShowDeptForm(true);
  };

  const deleteDept = async (d) => {
    if (!window.confirm(`Delete department "${d.name}"?`)) return;
    try {
      await api.delete(`/hospitals/departments/${d.id}/`);
      if (selectedDeptView?.id === d.id) setSelectedDeptView(null);
      notify("Department deleted successfully.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Doctor CRUD ---
  const resetDocForm = () => {
    setEditingDocId(null);
    setNewDoc({
      hospital: hospitals[0]?.id || "",
      department: "",
      name: "",
      qualification: "MBBS, MD",
      experience_years: 5,
      consultation_fee: 400,
      is_available: true,
    });
    setShowDocForm(false);
  };

  const saveDoc = async (e) => {
    e.preventDefault();
    const payload = {
      ...newDoc,
      experience_years: Number(newDoc.experience_years) || 0,
      consultation_fee: Number(newDoc.consultation_fee) || 0,
    };
    try {
      if (editingDocId) {
        await api.patch(`/hospitals/doctors/${editingDocId}/`, payload);
        notify("Doctor updated successfully.");
      } else {
        await api.post("/hospitals/doctors/", payload);
        notify("Doctor added successfully.");
      }
      resetDocForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditDoc = (doc) => {
    setEditingDocId(doc.id);
    setNewDoc({
      hospital: doc.hospital,
      department: doc.department,
      name: doc.name || "",
      qualification: doc.qualification || "MBBS, MD",
      experience_years: doc.experience_years ?? 5,
      consultation_fee: doc.consultation_fee ?? 0,
      is_available: doc.is_available ?? true,
    });
    setShowDocForm(true);
  };

  const deleteDoc = async (doc) => {
    if (!window.confirm(`Delete doctor "${doc.name}"?`)) return;
    try {
      await api.delete(`/hospitals/doctors/${doc.id}/`);
      if (selectedDocView?.id === doc.id) setSelectedDocView(null);
      notify("Doctor deleted successfully.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Token status ---
  const updateStatus = async (tok, status) => {
    try {
      const { data } = await api.post(`/tokens/${tok.id}/update-status/`, { status });
      if (data?.token) {
        setTokens((prev) => prev.map((item) => (item.id === tok.id ? data.token : item)));
      }
      notify(`Token ${tok.token_number} marked ${status}.`);
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Filtered + paginated lists ---
  const filteredHospitals = useMemo(
    () =>
      hospitals.filter((h) => {
        if (hospTypeFilter && h.hospital_type !== hospTypeFilter) return false;
        if (hospSearch.trim()) {
          const q = hospSearch.toLowerCase();
          const hit = [h.name, h.address, h.city_name, h.area_name, h.email, h.phone].some((v) =>
            (v || "").toLowerCase().includes(q)
          );
          if (!hit) return false;
        }
        return true;
      }),
    [hospitals, hospTypeFilter, hospSearch]
  );

  const filteredDepts = useMemo(
    () =>
      departments.filter((d) => {
        if (deptHospFilter && d.hospital !== deptHospFilter) return false;
        if (deptSearch.trim()) {
          const q = deptSearch.toLowerCase();
          if (!`${d.name} ${d.hospital_name}`.toLowerCase().includes(q)) return false;
        }
        return true;
      }),
    [departments, deptHospFilter, deptSearch]
  );

  const docDeptsForFilter = useMemo(
    () => (docHospFilter ? departments.filter((d) => d.hospital === docHospFilter) : departments),
    [departments, docHospFilter]
  );

  const filteredDoctors = useMemo(
    () =>
      doctors.filter((doc) => {
        if (docHospFilter && doc.hospital !== docHospFilter) return false;
        if (docDeptFilter && doc.department !== docDeptFilter) return false;
        if (docSearch.trim()) {
          const q = docSearch.toLowerCase();
          if (!`${doc.name} ${doc.qualification} ${doc.department_name} ${doc.hospital_name}`.toLowerCase().includes(q)) {
            return false;
          }
        }
        return true;
      }),
    [doctors, docHospFilter, docDeptFilter, docSearch]
  );

  const tokDeptsForFilter = useMemo(
    () => (tokHospFilter ? departments.filter((d) => d.hospital === tokHospFilter) : departments),
    [departments, tokHospFilter]
  );

  const filteredTokens = useMemo(
    () =>
      tokens.filter((t) => {
        if (tokHospFilter && t.hospital !== tokHospFilter) return false;
        if (tokDeptFilter && t.department !== tokDeptFilter) return false;
        if (tokStatusFilter && t.status !== tokStatusFilter) return false;
        return true;
      }),
    [tokens, tokHospFilter, tokDeptFilter, tokStatusFilter]
  );

  const paginate = (items, page) => {
    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const slice = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
    return { slice, totalPages, safePage };
  };

  const ACTIVE_STATUSES = ["WAITING", "ARRIVED", "CALLED", "SERVING"];
  const activeFilteredTokens = useMemo(
    () => filteredTokens.filter((t) => ACTIVE_STATUSES.includes(t.status)),
    [filteredTokens]
  );
  const historyFilteredTokens = useMemo(
    () => filteredTokens.filter((t) => !ACTIVE_STATUSES.includes(t.status)),
    [filteredTokens]
  );

  const hospPaged = paginate(filteredHospitals, hospPage);
  const deptPaged = paginate(filteredDepts, deptPage);
  const docPaged = paginate(filteredDoctors, docPage);
  const tokPaged = paginate(activeFilteredTokens, tokPage);

  const pageTitles = {
    dashboard: "Hospital Admin Dashboard",
    hospitals: "Hospitals Management",
    departments: "Departments Management",
    doctors: "Doctors Management",
    tokens: "Hospital Tokens",
  };

  const renderStatCards = () => (
    <div className="row g-3 mb-4">
      <div className="col-6 col-md-3">
        <StatCard
          title="Hospitals"
          value={hospitals.length}
          icon="bi-hospital"
          color="primary"
          onClick={() => navigate("/hospital-admin/hospitals")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Departments"
          value={departments.length}
          icon="bi-diagram-3"
          color="info"
          onClick={() => navigate("/hospital-admin/departments")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Doctors"
          value={doctors.length}
          icon="bi-person-heart"
          color="success"
          onClick={() => navigate("/hospital-admin/doctors")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Hospital Tokens"
          value={tokens.length}
          icon="bi-ticket-perforated"
          color="warning"
          onClick={() => navigate("/hospital-admin/tokens")}
        />
      </div>
    </div>
  );

  const renderBackBar = (subtitle) => (
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div className="d-flex align-items-center gap-2">
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm fw-semibold"
          onClick={() => navigate("/hospital-admin/dashboard")}
        >
          <i className="bi bi-arrow-left me-1" /> Back to Dashboard
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            className="btn btn-outline-primary btn-sm"
            onClick={() => navigate("/super-admin/dashboard")}
          >
            Super Admin Home
          </button>
        )}
        <span className="small text-muted">{subtitle}</span>
      </div>
    </div>
  );

  return (
    <DashboardLayout title={pageTitles[view] || "Hospital Admin Dashboard"}>
      {msg.text && (
        <div className={`alert alert-${msg.type} py-2 small d-flex justify-content-between align-items-center`}>
          <span>{msg.text}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setMsg({ text: "", type: "info" })} />
        </div>
      )}

      {renderStatCards()}

      {loading && (
        <div className="text-center text-muted py-4 small">
          <span className="spinner-border spinner-border-sm me-2" /> Loading hospital data...
        </div>
      )}

      {/* ---------------- OVERVIEW DASHBOARD ---------------- */}
      {!loading && view === "dashboard" && (
        <>
          <div className="row g-4 mb-4">
            <div className="col-md-6">
              <div className="sq-card p-3">
                <h6 className="fw-bold mb-2">Add Department</h6>
                <form onSubmit={saveDept}>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={newDept.hospital}
                    onChange={(e) => setNewDept({ ...newDept, hospital: e.target.value })}
                    required
                  >
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="form-control form-control-sm mb-2"
                    placeholder="Department Name"
                    value={newDept.name}
                    onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                    required
                  />
                  <button className="btn btn-primary btn-sm w-100">Add Department</button>
                </form>
              </div>
            </div>
            <div className="col-md-6">
              <div className="sq-card p-3">
                <h6 className="fw-bold mb-2">Add Doctor</h6>
                <form onSubmit={saveDoc}>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={newDoc.hospital}
                    onChange={(e) => setNewDoc({ ...newDoc, hospital: e.target.value, department: "" })}
                    required
                  >
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={newDoc.department}
                    onChange={(e) => setNewDoc({ ...newDoc, department: e.target.value })}
                    required
                  >
                    <option value="">Select Department</option>
                    {departments
                      .filter((d) => d.hospital === newDoc.hospital)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                  <input
                    className="form-control form-control-sm mb-2"
                    placeholder="Doctor Name (e.g. Dr. Mehta)"
                    value={newDoc.name}
                    onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })}
                    required
                  />
                  <button className="btn btn-primary btn-sm w-100">Add Doctor</button>
                </form>
              </div>
            </div>
          </div>

          <div className="sq-card p-3 mb-4">
            <h6 className="fw-bold mb-3">
              Active Hospital Queue ({tokens.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)).length})
            </h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Hospital</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)).length === 0 ? (
                    <tr><td colSpan={6} className="text-center text-muted py-3">No active hospital tokens right now.</td></tr>
                  ) : (
                  tokens.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)).map((t) => (
                    <tr key={t.id}>
                      <td className="fw-bold">{t.token_number}</td>
                      <td>{t.customer_name}</td>
                      <td>{t.hospital_name}</td>
                      <td>{t.department_name}</td>
                      <td>
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-sm btn-outline-primary me-1"
                          disabled={["COMPLETED", "CANCELLED", "CALLED", "SERVING"].includes(t.status)}
                          onClick={() => updateStatus(t, "CALLED")}
                        >
                          Call
                        </button>
                        <button
                          className="btn btn-sm btn-outline-warning me-1"
                          disabled={!["WAITING", "CALLED", "ARRIVED"].includes(t.status)}
                          onClick={() => updateStatus(t, "SERVING")}
                        >
                          Serving
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger me-1"
                          disabled={["COMPLETED", "CANCELLED"].includes(t.status)}
                          onClick={() => {
                            if (window.confirm(`Cancel token ${t.token_number}?`)) {
                              updateStatus(t, "CANCELLED");
                            }
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          className="btn btn-sm btn-outline-success me-1"
                          disabled={t.status !== "SERVING"}
                          onClick={() => updateStatus(t, "COMPLETED")}
                        >
                          Complete
                        </button>
                        <button
                          className="btn btn-sm btn-outline-info"
                          onClick={() => setReceiptToken(t)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sq-card p-3">
            <h6 className="fw-bold mb-3">
              Completed / History Tokens ({tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length})
            </h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Hospital</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Completed / Cancelled At</th>
                    <th>View</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length === 0 ? (
                    <tr><td colSpan={7} className="text-center text-muted py-3">No completed or cancelled tokens yet.</td></tr>
                  ) : (
                    tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).map((t) => (
                      <tr key={t.id}>
                        <td className="fw-bold">{t.token_number}</td>
                        <td>{t.customer_name}</td>
                        <td>{t.hospital_name}</td>
                        <td>{t.department_name}</td>
                        <td><StatusBadge status={t.status} /></td>
                        <td className="text-muted tabular-nums">{formatDateTime(t.completed_at || t.cancelled_at || t.updated_at)}</td>
                        <td><button className="btn btn-sm btn-outline-info" onClick={() => setReceiptToken(t)}>View</button></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ---------------- HOSPITALS DETAILED PAGE ---------------- */}
      {!loading && view === "hospitals" && (
        <>
          {renderBackBar(`Showing ${filteredHospitals.length} of ${hospitals.length} hospital(s)`)}
          <LocationQuickAdd states={states} cities={cities} onChanged={loadAll} />

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">All Registered Hospitals ({filteredHospitals.length})</h5>
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <input
                  className="form-control form-control-sm w-auto"
                  placeholder="Search hospitals..."
                  value={hospSearch}
                  onChange={(e) => {
                    setHospSearch(e.target.value);
                    setHospPage(1);
                  }}
                />
                <select
                  className="form-select form-select-sm w-auto"
                  value={hospTypeFilter}
                  onChange={(e) => {
                    setHospTypeFilter(e.target.value);
                    setHospPage(1);
                  }}
                >
                  <option value="">All Types</option>
                  {HOSPITAL_TYPES.map((ht) => (
                    <option key={ht.value} value={ht.value}>
                      {ht.label}
                    </option>
                  ))}
                </select>
                {isSuperAdmin && (
                  <button
                    className="btn btn-primary btn-sm fw-semibold"
                    onClick={() => {
                      if (showHospForm && !editingHospId) {
                        resetHospForm();
                      } else {
                        setEditingHospId(null);
                        setHospForm({
                          name: "",
                          hospital_type: "MULTI_SPECIALITY",
                          state: "",
                          city: "",
                          area: "",
                          address: "",
                          phone: "",
                          email: "",
                          opening_time: "08:00",
                          closing_time: "20:00",
                          is_active: true,
                        });
                        setShowHospForm(true);
                      }
                    }}
                  >
                    <i className="bi bi-plus-lg me-1" /> Add Hospital
                  </button>
                )}
              </div>
            </div>

            {showHospForm && (
              <form onSubmit={saveHospital} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingHospId ? "Edit Hospital" : "Add New Hospital"}</h6>
                <div className="row g-2">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Hospital Name</label>
                    <input
                      className="form-control form-control-sm"
                      value={hospForm.name}
                      onChange={(e) => setHospForm({ ...hospForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={hospForm.hospital_type}
                      onChange={(e) => setHospForm({ ...hospForm, hospital_type: e.target.value })}
                    >
                      {HOSPITAL_TYPES.map((ht) => (
                        <option key={ht.value} value={ht.value}>
                          {ht.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Phone</label>
                    <input
                      className="form-control form-control-sm"
                      value={hospForm.phone}
                      onChange={(e) => setHospForm({ ...hospForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">State</label>
                    <select
                      className="form-select form-select-sm"
                      value={hospForm.state}
                      onChange={(e) =>
                        setHospForm({ ...hospForm, state: e.target.value, city: "", area: "" })
                      }
                      required
                    >
                      <option value="">Select State</option>
                      {states.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">City</label>
                    <select
                      className="form-select form-select-sm"
                      value={hospForm.city}
                      disabled={!hospForm.state}
                      onChange={(e) => setHospForm({ ...hospForm, city: e.target.value, area: "" })}
                      required
                    >
                      <option value="">Select City</option>
                      {cities
                        .filter((c) => c.state === hospForm.state)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Area</label>
                    <select
                      className="form-select form-select-sm"
                      value={hospForm.area}
                      disabled={!hospForm.city}
                      onChange={(e) => setHospForm({ ...hospForm, area: e.target.value })}
                      required
                    >
                      <option value="">Select Area</option>
                      {areas
                        .filter((a) => a.city === hospForm.city)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Email</label>
                    <input
                      type="email"
                      className="form-control form-control-sm"
                      value={hospForm.email}
                      onChange={(e) => setHospForm({ ...hospForm, email: e.target.value })}
                    />
                  </div>
                  <div className="col-md-5">
                    <label className="form-label small fw-semibold mb-1">Address</label>
                    <input
                      className="form-control form-control-sm"
                      value={hospForm.address}
                      onChange={(e) => setHospForm({ ...hospForm, address: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-3 d-flex align-items-end gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingHospId ? "Update" : "Save"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetHospForm}>
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Hospital Name</th>
                    <th>Address &amp; Location</th>
                    <th>Contact</th>
                    <th>Admin</th>
                    <th>Depts / Docs</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {hospPaged.slice.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No hospitals found.
                      </td>
                    </tr>
                  ) : (
                    hospPaged.slice.map((h) => (
                      <tr key={h.id}>
                        <td>
                          <button
                            type="button"
                            className="btn btn-link p-0 fw-semibold text-decoration-none text-start"
                            onClick={() => setSelectedHospView(h)}
                          >
                            {h.name}
                          </button>
                          <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                            {h.hospital_type_display}
                          </div>
                        </td>
                        <td>
                          <div>{h.address}</div>
                          <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                            {h.area_name}, {h.city_name}, {h.state_name}
                          </div>
                        </td>
                        <td>
                          <div>{h.phone || "—"}</div>
                          <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                            {h.email || "—"}
                          </div>
                        </td>
                        <td>
                          {h.admins_info?.length > 0 ? (
                            h.admins_info.map((a) => (
                              <div key={a.id}>
                                <div className="fw-semibold">{a.full_name}</div>
                                <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                                  {a.email}
                                </div>
                              </div>
                            ))
                          ) : (
                            <span className="text-muted">Unassigned</span>
                          )}
                        </td>
                        <td className="tabular-nums">
                          <span className="badge bg-info bg-opacity-10 text-info me-1">
                            {h.departments_count ?? 0} Depts
                          </span>
                          <span className="badge bg-success bg-opacity-10 text-success">
                            {h.doctors_count ?? 0} Docs
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-info me-1"
                            onClick={() => setSelectedHospView(h)}
                          >
                            View
                          </button>
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditHospital(h)}
                          >
                            Edit
                          </button>
                          {isSuperAdmin && (
                            <button
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => deleteHospital(h)}
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={hospPaged.safePage} totalPages={hospPaged.totalPages} onPage={setHospPage} />
          </div>

          {selectedHospView && (
            <div className="sq-card p-3">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div>
                  <h6 className="fw-bold mb-0">{selectedHospView.name}</h6>
                  <div className="small text-muted">
                    {selectedHospView.address} · {selectedHospView.area_name}, {selectedHospView.city_name}, {selectedHospView.state_name}
                  </div>
                </div>
                <div className="d-flex gap-2">
                  <button
                    className="btn btn-sm btn-outline-info"
                    onClick={() => navigate(`/hospital-admin/departments?hospital=${selectedHospView.id}`)}
                  >
                    Manage Departments
                  </button>
                  <button
                    className="btn btn-sm btn-outline-success"
                    onClick={() => navigate(`/hospital-admin/doctors?hospital=${selectedHospView.id}`)}
                  >
                    Manage Doctors
                  </button>
                  <button className="btn-close" onClick={() => setSelectedHospView(null)} />
                </div>
              </div>
              <div className="row g-3 small">
                <div className="col-md-6">
                  <div className="fw-bold mb-2">
                    Departments ({departments.filter((d) => d.hospital === selectedHospView.id).length})
                  </div>
                  <div className="border rounded p-2" style={{ maxHeight: 220, overflowY: "auto" }}>
                    {departments.filter((d) => d.hospital === selectedHospView.id).map((d) => (
                      <div key={d.id} className="d-flex justify-content-between py-1 border-bottom">
                        <span>{d.name}</span>
                        <span className="text-muted">{d.doctors_count} doctor(s)</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="fw-bold mb-2">
                    Doctors ({doctors.filter((doc) => doc.hospital === selectedHospView.id).length})
                  </div>
                  <div className="border rounded p-2" style={{ maxHeight: 220, overflowY: "auto" }}>
                    {doctors.filter((doc) => doc.hospital === selectedHospView.id).map((doc) => (
                      <div key={doc.id} className="d-flex justify-content-between py-1 border-bottom">
                        <span>{doc.name} ({doc.qualification})</span>
                        <span className="text-muted">{doc.department_name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- DEPARTMENTS DETAILED PAGE ---------------- */}
      {!loading && view === "departments" && (
        <>
          {renderBackBar(`Showing ${filteredDepts.length} of ${departments.length} department(s)`)}

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Hospital Departments ({filteredDepts.length})</h5>
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <input
                  className="form-control form-control-sm w-auto"
                  placeholder="Search departments..."
                  value={deptSearch}
                  onChange={(e) => {
                    setDeptSearch(e.target.value);
                    setDeptPage(1);
                  }}
                />
                <select
                  className="form-select form-select-sm w-auto"
                  value={deptHospFilter}
                  onChange={(e) => {
                    setDeptHospFilter(e.target.value);
                    setDeptPage(1);
                  }}
                >
                  <option value="">All Hospitals</option>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary btn-sm fw-semibold"
                  onClick={() => {
                    if (showDeptForm && !editingDeptId) {
                      resetDeptForm();
                    } else {
                      setEditingDeptId(null);
                      setNewDept({
                        hospital: deptHospFilter || hospitals[0]?.id || "",
                        name: "",
                        description: "",
                        avg_consultation_minutes: 10,
                        is_active: true,
                      });
                      setShowDeptForm(true);
                    }
                  }}
                >
                  <i className="bi bi-plus-lg me-1" /> Add Department
                </button>
              </div>
            </div>

            {showDeptForm && (
              <form onSubmit={saveDept} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingDeptId ? "Edit Department" : "Add Department"}</h6>
                <div className="row g-2 align-items-end">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Hospital</label>
                    <select
                      className="form-select form-select-sm"
                      value={newDept.hospital}
                      onChange={(e) => setNewDept({ ...newDept, hospital: e.target.value })}
                      required
                    >
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Department Name</label>
                    <input
                      className="form-control form-control-sm"
                      value={newDept.name}
                      onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold mb-1">Avg Mins</label>
                    <input
                      type="number"
                      min={1}
                      className="form-control form-control-sm"
                      value={newDept.avg_consultation_minutes}
                      onChange={(e) =>
                        setNewDept({ ...newDept, avg_consultation_minutes: Number(e.target.value) || 10 })
                      }
                    />
                  </div>
                  <div className="col-md-3 d-flex gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingDeptId ? "Update" : "Save"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetDeptForm}>
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Department</th>
                    <th>Hospital</th>
                    <th>Avg Consult</th>
                    <th>Doctors</th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {deptPaged.slice.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No departments found.
                      </td>
                    </tr>
                  ) : (
                    deptPaged.slice.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <button
                            type="button"
                            className="btn btn-link p-0 fw-semibold text-decoration-none text-start"
                            onClick={() => setSelectedDeptView(d)}
                          >
                            {d.name}
                          </button>
                        </td>
                        <td>{d.hospital_name}</td>
                        <td className="tabular-nums">{d.avg_consultation_minutes} mins</td>
                        <td className="tabular-nums">
                          <span className="badge bg-success bg-opacity-10 text-success">
                            {d.doctors_count ?? 0}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${d.is_active ? "bg-success" : "bg-secondary"}`}>
                            {d.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-info me-1"
                            onClick={() => setSelectedDeptView(d)}
                          >
                            View
                          </button>
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditDept(d)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => deleteDept(d)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={deptPaged.safePage} totalPages={deptPaged.totalPages} onPage={setDeptPage} />
          </div>

          {selectedDeptView && (
            <div className="sq-card p-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold mb-0">
                  {selectedDeptView.name} — {selectedDeptView.hospital_name}
                </h6>
                <button className="btn-close" onClick={() => setSelectedDeptView(null)} />
              </div>
              <div className="small">
                {doctors.filter((doc) => doc.department === selectedDeptView.id).length === 0 ? (
                  <div className="text-muted">No doctors assigned to this department yet.</div>
                ) : (
                  doctors
                    .filter((doc) => doc.department === selectedDeptView.id)
                    .map((doc) => (
                      <div key={doc.id} className="d-flex justify-content-between border-bottom py-2">
                        <span>
                          <strong>{doc.name}</strong> ({doc.qualification})
                        </span>
                        <span className="text-muted">
                          {doc.experience_years} yrs · ₹{doc.consultation_fee}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- DOCTORS DETAILED PAGE ---------------- */}
      {!loading && view === "doctors" && (
        <>
          {renderBackBar(`Showing ${filteredDoctors.length} of ${doctors.length} doctor(s)`)}

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Registered Doctors ({filteredDoctors.length})</h5>
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <input
                  className="form-control form-control-sm w-auto"
                  placeholder="Search doctor name..."
                  value={docSearch}
                  onChange={(e) => {
                    setDocSearch(e.target.value);
                    setDocPage(1);
                  }}
                />
                <select
                  className="form-select form-select-sm w-auto"
                  value={docHospFilter}
                  onChange={(e) => {
                    setDocHospFilter(e.target.value);
                    setDocDeptFilter("");
                    setDocPage(1);
                  }}
                >
                  <option value="">All Hospitals</option>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={docDeptFilter}
                  onChange={(e) => {
                    setDocDeptFilter(e.target.value);
                    setDocPage(1);
                  }}
                >
                  <option value="">All Departments</option>
                  {docDeptsForFilter.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary btn-sm fw-semibold"
                  onClick={() => {
                    if (showDocForm && !editingDocId) {
                      resetDocForm();
                    } else {
                      setEditingDocId(null);
                      setNewDoc({
                        hospital: docHospFilter || hospitals[0]?.id || "",
                        department: docDeptFilter || "",
                        name: "",
                        qualification: "MBBS, MD",
                        experience_years: 5,
                        consultation_fee: 400,
                        is_available: true,
                      });
                      setShowDocForm(true);
                    }
                  }}
                >
                  <i className="bi bi-plus-lg me-1" /> Add Doctor
                </button>
              </div>
            </div>

            {showDocForm && (
              <form onSubmit={saveDoc} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingDocId ? "Edit Doctor" : "Add New Doctor"}</h6>
                <div className="row g-2 align-items-end">
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Hospital</label>
                    <select
                      className="form-select form-select-sm"
                      value={newDoc.hospital}
                      onChange={(e) => setNewDoc({ ...newDoc, hospital: e.target.value, department: "" })}
                      required
                    >
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Department</label>
                    <select
                      className="form-select form-select-sm"
                      value={newDoc.department}
                      onChange={(e) => setNewDoc({ ...newDoc, department: e.target.value })}
                      required
                    >
                      <option value="">Select Department</option>
                      {departments
                        .filter((d) => d.hospital === newDoc.hospital)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Doctor Name</label>
                    <input
                      className="form-control form-control-sm"
                      value={newDoc.name}
                      onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Qualification</label>
                    <input
                      className="form-control form-control-sm"
                      value={newDoc.qualification}
                      onChange={(e) => setNewDoc({ ...newDoc, qualification: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold mb-1">Experience (yrs)</label>
                    <input
                      type="number"
                      min={0}
                      className="form-control form-control-sm"
                      value={newDoc.experience_years}
                      onChange={(e) => setNewDoc({ ...newDoc, experience_years: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold mb-1">Fee (₹)</label>
                    <input
                      type="number"
                      min={0}
                      className="form-control form-control-sm"
                      value={newDoc.consultation_fee}
                      onChange={(e) => setNewDoc({ ...newDoc, consultation_fee: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <div className="form-check mb-1">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="doc-available"
                        checked={newDoc.is_available}
                        onChange={(e) => setNewDoc({ ...newDoc, is_available: e.target.checked })}
                      />
                      <label className="form-check-label small" htmlFor="doc-available">
                        Available
                      </label>
                    </div>
                  </div>
                  <div className="col-md-3 d-flex gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingDocId ? "Update" : "Save"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetDocForm}>
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Doctor Name</th>
                    <th>Qualification</th>
                    <th>Specialization / Dept</th>
                    <th>Hospital</th>
                    <th>Exp / Fee</th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {docPaged.slice.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-muted py-3">
                        No doctors found.
                      </td>
                    </tr>
                  ) : (
                    docPaged.slice.map((doc) => (
                      <tr key={doc.id}>
                        <td className="fw-semibold">{doc.name}</td>
                        <td>{doc.qualification}</td>
                        <td>{doc.department_name}</td>
                        <td>{doc.hospital_name}</td>
                        <td className="tabular-nums">
                          {doc.experience_years} yrs · ₹{doc.consultation_fee}
                        </td>
                        <td>
                          <span className={`badge ${doc.is_available ? "bg-success" : "bg-secondary"}`}>
                            {doc.is_available ? "Available" : "Unavailable"}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-info me-1"
                            onClick={() => setSelectedDocView(doc)}
                          >
                            View
                          </button>
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditDoc(doc)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => deleteDoc(doc)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={docPaged.safePage} totalPages={docPaged.totalPages} onPage={setDocPage} />
          </div>

          {selectedDocView && (
            <div className="sq-card p-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold mb-0">{selectedDocView.name}</h6>
                <button className="btn-close" onClick={() => setSelectedDocView(null)} />
              </div>
              <div className="small row g-2">
                <div className="col-md-4"><strong>Hospital:</strong> {selectedDocView.hospital_name}</div>
                <div className="col-md-4"><strong>Department:</strong> {selectedDocView.department_name}</div>
                <div className="col-md-4"><strong>Qualification:</strong> {selectedDocView.qualification}</div>
                <div className="col-md-4"><strong>Experience:</strong> {selectedDocView.experience_years} years</div>
                <div className="col-md-4"><strong>Consultation Fee:</strong> ₹{selectedDocView.consultation_fee}</div>
                <div className="col-md-4"><strong>Status:</strong> {selectedDocView.is_available ? "Available" : "Unavailable"}</div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- HOSPITAL TOKENS DETAILED PAGE ---------------- */}
      {!loading && view === "tokens" && (
        <>
          {renderBackBar(`Active: ${activeFilteredTokens.length} | History: ${historyFilteredTokens.length}`)}

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Active Hospital Patient Tokens ({activeFilteredTokens.length})</h5>
              <div className="d-flex flex-wrap gap-2">
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokHospFilter}
                  onChange={(e) => {
                    setTokHospFilter(e.target.value);
                    setTokDeptFilter("");
                    setTokPage(1);
                  }}
                >
                  <option value="">All Hospitals</option>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokDeptFilter}
                  onChange={(e) => {
                    setTokDeptFilter(e.target.value);
                    setTokPage(1);
                  }}
                >
                  <option value="">All Departments</option>
                  {tokDeptsForFilter.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokStatusFilter}
                  onChange={(e) => {
                    setTokStatusFilter(e.target.value);
                    setTokPage(1);
                  }}
                >
                  <option value="">All Statuses</option>
                  {TOKEN_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Hospital</th>
                    <th>Department</th>
                    <th>Doctor</th>
                    <th>Status</th>
                    <th>Date / Time</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tokPaged.slice.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-3">
                        No hospital tokens match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    tokPaged.slice.map((t) => (
                      <tr key={t.id}>
                        <td className="fw-bold tabular-nums">{t.token_number}</td>
                        <td>{t.customer_name}</td>
                        <td>{t.hospital_name}</td>
                        <td>{t.department_name}</td>
                        <td>{t.doctor_name || "Any"}</td>
                        <td>
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="tabular-nums text-muted">
                          <div>{t.booking_date}</div>
                          <div style={{ fontSize: "0.7rem" }}>{formatDateTime(t.created_at)}</div>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            disabled={["COMPLETED", "CANCELLED", "CALLED", "SERVING"].includes(t.status)}
                            onClick={() => updateStatus(t, "CALLED")}
                          >
                            Call
                          </button>
                          <button
                            className="btn btn-sm btn-outline-warning me-1"
                            disabled={!["WAITING", "CALLED", "ARRIVED"].includes(t.status)}
                            onClick={() => updateStatus(t, "SERVING")}
                          >
                            Serving
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger me-1"
                            disabled={["COMPLETED", "CANCELLED"].includes(t.status)}
                            onClick={() => {
                              if (window.confirm(`Cancel token ${t.token_number}?`)) {
                                updateStatus(t, "CANCELLED");
                              }
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            className="btn btn-sm btn-outline-success me-1"
                            disabled={t.status !== "SERVING"}
                            onClick={() => updateStatus(t, "COMPLETED")}
                          >
                            Complete
                          </button>
                          <button
                            className="btn btn-sm btn-outline-info"
                            onClick={() => setReceiptToken(t)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={tokPaged.safePage} totalPages={tokPaged.totalPages} onPage={setTokPage} />
          </div>

          <div className="sq-card p-3">
            <h5 className="fw-bold mb-3">Token History ({historyFilteredTokens.length})</h5>
            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Hospital</th>
                    <th>Department</th>
                    <th>Doctor</th>
                    <th>Status</th>
                    <th>Completed / Updated</th>
                    <th className="text-end">View</th>
                  </tr>
                </thead>
                <tbody>
                  {historyFilteredTokens.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-3">
                        No completed, cancelled, or no-show tokens yet.
                      </td>
                    </tr>
                  ) : (
                    historyFilteredTokens.map((t) => (
                      <tr key={t.id}>
                        <td className="fw-bold tabular-nums">{t.token_number}</td>
                        <td>{t.customer_name}</td>
                        <td>{t.hospital_name}</td>
                        <td>{t.department_name}</td>
                        <td>{t.doctor_name || "Any"}</td>
                        <td><StatusBadge status={t.status} /></td>
                        <td className="tabular-nums text-muted">{formatDateTime(t.completed_at || t.cancelled_at || t.updated_at)}</td>
                        <td className="text-end">
                          <button className="btn btn-sm btn-outline-info" onClick={() => setReceiptToken(t)}>View</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <TokenReceiptModal token={receiptToken} onClose={() => setReceiptToken(null)} />
    </DashboardLayout>
  );
}
