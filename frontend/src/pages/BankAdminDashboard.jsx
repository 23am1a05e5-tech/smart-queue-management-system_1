import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { WS_URL, getErrorMsg } from "../services/api";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { StatCard, StatusBadge, TokenReceiptModal } from "../components/Common";
import { LocationQuickAdd } from "../components/LocationQuickAdd";
import { BankServicesManager } from "./BankServicesManager";

const BANK_TYPES = [
  { value: "PUBLIC", label: "Public Sector Bank" },
  { value: "PRIVATE", label: "Private Sector Bank" },
  { value: "COOPERATIVE", label: "Cooperative Bank" },
];

const TOKEN_STATUSES = ["WAITING", "CALLED", "SERVING", "COMPLETED", "SKIPPED", "CANCELLED"];

const formatDateTime = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
};

export function BankAdminDashboard({ initialView = "dashboard" }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const view = initialView;

  const [banks, setBanks] = useState([]);
  const [branches, setBranches] = useState([]);
  const [counters, setCounters] = useState([]);
  const [services, setServices] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [areas, setAreas] = useState([]);

  const [msg, setMsg] = useState({ text: "", type: "info" });
  const [loading, setLoading] = useState(true);

  // Dashboard quick-create forms (preserved from original)
  const [newCounter, setNewCounter] = useState({ branch: "", name: "", service: "", is_open: true });
  const [newService, setNewService] = useState({ bank: "", name: "", avg_service_minutes: 8 });

  // Bank CRUD state
  const [showBankForm, setShowBankForm] = useState(false);
  const [editingBankId, setEditingBankId] = useState(null);
  const [bankForm, setBankForm] = useState({ name: "", bank_type: "PUBLIC", is_active: true });
  const [selectedBankView, setSelectedBankView] = useState(null);

  // Branch CRUD & filter state
  const [branchBankFilter, setBranchBankFilter] = useState(searchParams.get("bank") || "");
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState(null);
  const [selectedBranchView, setSelectedBranchView] = useState(null);
  const [branchForm, setBranchForm] = useState({
    bank: "",
    name: "",
    ifsc_code: "",
    state: "",
    city: "",
    area: "",
    address: "",
    phone: "",
    opening_time: "09:30",
    closing_time: "16:30",
    is_active: true,
  });

  // Counter CRUD & filter state
  const [counterBankFilter, setCounterBankFilter] = useState(searchParams.get("bank") || "");
  const [counterBranchFilter, setCounterBranchFilter] = useState(searchParams.get("branch") || "");
  const [showCounterForm, setShowCounterForm] = useState(false);
  const [editingCounterId, setEditingCounterId] = useState(null);

  // Token filter & receipt modal state
  const [tokenBankFilter, setTokenBankFilter] = useState(searchParams.get("bank") || "");
  const [tokenBranchFilter, setTokenBranchFilter] = useState(searchParams.get("branch") || "");
  const [tokenStatusFilter, setTokenStatusFilter] = useState(searchParams.get("status") || "");
  const [receiptToken, setReceiptToken] = useState(null);

  useEffect(() => {
    setBranchBankFilter(searchParams.get("bank") || "");
    setCounterBankFilter(searchParams.get("bank") || "");
    setCounterBranchFilter(searchParams.get("branch") || "");
    setTokenBankFilter(searchParams.get("bank") || "");
    setTokenBranchFilter(searchParams.get("branch") || "");
    setTokenStatusFilter(searchParams.get("status") || "");
  }, [searchParams, view]);

  const notify = (text, type = "success") => setMsg({ text, type });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, br, c, s, t, st, ci, ar] = await Promise.all([
        api.get("/banks/"),
        api.get("/banks/branches/"),
        api.get("/banks/counters/"),
        api.get("/banks/services/"),
        api.get("/tokens/", { params: { category: "BANK" } }),
        api.get("/locations/states/"),
        api.get("/locations/cities/"),
        api.get("/locations/areas/"),
      ]);
      const bList = b.data.results || b.data;
      const brList = br.data.results || br.data;
      setBanks(bList);
      setBranches(brList);
      setCounters(c.data.results || c.data);
      setServices(s.data.results || s.data);
      setTokens(t.data.results || t.data);
      setStates(st.data.results || st.data);
      setCities(ci.data.results || ci.data);
      setAreas(ar.data.results || ar.data);
      if (bList.length > 0) {
        setNewService((p) => ({ ...p, bank: p.bank || bList[0].id }));
        setBranchForm((p) => ({ ...p, bank: p.bank || bList[0].id }));
      }
      if (brList.length > 0) {
        setNewCounter((p) => ({ ...p, branch: p.branch || brList[0].id }));
      }
    } catch (err) {
      notify(getErrorMsg(err, "Failed to load bank dashboard data."), "danger");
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

  // --- Bank CRUD ---
  const resetBankForm = () => {
    setEditingBankId(null);
    setBankForm({ name: "", bank_type: "PUBLIC", is_active: true });
    setShowBankForm(false);
  };

  const saveBank = async (e) => {
    e.preventDefault();
    try {
      if (editingBankId) {
        await api.patch(`/banks/${editingBankId}/`, bankForm);
        notify("Bank updated successfully.");
      } else {
        await api.post("/banks/", bankForm);
        notify("Bank added successfully.");
      }
      resetBankForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditBank = (bank) => {
    setEditingBankId(bank.id);
    setBankForm({ name: bank.name, bank_type: bank.bank_type, is_active: bank.is_active });
    setShowBankForm(true);
  };

  const deleteBank = async (bank) => {
    if (!window.confirm(`Delete bank "${bank.name}" and its branches?`)) return;
    try {
      await api.delete(`/banks/${bank.id}/`);
      if (selectedBankView?.id === bank.id) setSelectedBankView(null);
      notify("Bank deleted successfully.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Branch CRUD ---
  const resetBranchForm = () => {
    setEditingBranchId(null);
    setBranchForm({
      bank: banks[0]?.id || "",
      name: "",
      ifsc_code: "",
      state: "",
      city: "",
      area: "",
      address: "",
      phone: "",
      opening_time: "09:30",
      closing_time: "16:30",
      is_active: true,
    });
    setShowBranchForm(false);
  };

  const saveBranch = async (e) => {
    e.preventDefault();
    try {
      if (editingBranchId) {
        await api.patch(`/banks/branches/${editingBranchId}/`, branchForm);
        notify("Branch updated successfully.");
      } else {
        await api.post("/banks/branches/", branchForm);
        notify("Branch added successfully.");
      }
      resetBranchForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditBranch = (br) => {
    setEditingBranchId(br.id);
    setBranchForm({
      bank: br.bank,
      name: br.name,
      ifsc_code: br.ifsc_code || "",
      state: br.state,
      city: br.city,
      area: br.area,
      address: br.address || "",
      phone: br.phone || "",
      opening_time: (br.opening_time || "09:30").slice(0, 5),
      closing_time: (br.closing_time || "16:30").slice(0, 5),
      is_active: br.is_active,
    });
    setShowBranchForm(true);
  };

  const deleteBranch = async (br) => {
    if (!window.confirm(`Delete branch "${br.name}"?`)) return;
    try {
      await api.delete(`/banks/branches/${br.id}/`);
      if (selectedBranchView?.id === br.id) setSelectedBranchView(null);
      notify("Branch deleted successfully.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Counter CRUD ---
  const resetCounterForm = () => {
    setEditingCounterId(null);
    setNewCounter({ branch: branches[0]?.id || "", name: "", service: "", is_open: true });
    setShowCounterForm(false);
  };

  const saveCounter = async (e) => {
    e.preventDefault();
    const payload = {
      branch: newCounter.branch,
      name: newCounter.name.trim(),
      service: newCounter.service || null,
      is_open: Boolean(newCounter.is_open),
    };
    try {
      if (editingCounterId) {
        await api.patch(`/banks/counters/${editingCounterId}/`, payload);
        notify("Service counter updated successfully.");
      } else {
        await api.post("/banks/counters/", payload);
        notify("Service counter created.");
      }
      resetCounterForm();
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  const startEditCounter = (c) => {
    setEditingCounterId(c.id);
    setNewCounter({
      branch: c.branch,
      name: c.name,
      service: c.service || "",
      is_open: c.is_open,
    });
    setShowCounterForm(true);
  };

  const deleteCounter = async (c) => {
    if (!window.confirm(`Delete counter "${c.name}"?`)) return;
    try {
      await api.delete(`/banks/counters/${c.id}/`);
      notify("Service counter deleted.");
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Service Add ---
  const addService = async (e) => {
    e.preventDefault();
    try {
      await api.post("/banks/services/", newService);
      notify("Banking service added.");
      setNewService((p) => ({ ...p, name: "" }));
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // --- Token Status ---
  const updateStatus = async (tok, status) => {
    try {
      const { data } = await api.post(`/tokens/${tok.id}/update-status/`, { status });
      if (data?.token) {
        setTokens((prev) => prev.map((item) => (item.id === tok.id ? data.token : item)));
      }
      notify(`Token ${tok.token_number} updated to ${status}.`);
      loadAll();
    } catch (err) {
      notify(getErrorMsg(err), "danger");
    }
  };

  // Filtered lists
  const filteredBranches = useMemo(
    () => (branchBankFilter ? branches.filter((br) => br.bank === branchBankFilter) : branches),
    [branches, branchBankFilter]
  );

  const counterBranchesForFilter = useMemo(
    () => (counterBankFilter ? branches.filter((br) => br.bank === counterBankFilter) : branches),
    [branches, counterBankFilter]
  );

  const filteredCounters = useMemo(
    () =>
      counters.filter((c) => {
        if (counterBankFilter && c.bank_id !== counterBankFilter) return false;
        if (counterBranchFilter && c.branch !== counterBranchFilter) return false;
        return true;
      }),
    [counters, counterBankFilter, counterBranchFilter]
  );

  const tokenBranchesForFilter = useMemo(
    () => (tokenBankFilter ? branches.filter((br) => br.bank === tokenBankFilter) : branches),
    [branches, tokenBankFilter]
  );

  const filteredTokens = useMemo(
    () =>
      tokens.filter((t) => {
        if (tokenBankFilter) {
          const br = branches.find((b) => b.id === t.bank_branch);
          if (!br || br.bank !== tokenBankFilter) return false;
        }
        if (tokenBranchFilter && t.bank_branch !== tokenBranchFilter) return false;
        if (tokenStatusFilter && t.status !== tokenStatusFilter) return false;
        return true;
      }),
    [tokens, branches, tokenBankFilter, tokenBranchFilter, tokenStatusFilter]
  );

  const ACTIVE_STATUSES = ["WAITING", "ARRIVED", "CALLED", "SERVING"];
  const activeFilteredTokens = useMemo(
    () => filteredTokens.filter((t) => ACTIVE_STATUSES.includes(t.status)),
    [filteredTokens]
  );
  const historyFilteredTokens = useMemo(
    () => filteredTokens.filter((t) => !ACTIVE_STATUSES.includes(t.status)),
    [filteredTokens]
  );

  const pageTitles = {
    dashboard: "Bank Admin Dashboard",
    banks: "Registered Banks",
    branches: "Bank Branches",
    counters: "Service Counters",
    services: "Banking Service Management",
    tokens: "Bank Tokens",
  };

  const renderStatCards = () => (
    <div className="row g-3 mb-4">
      <div className="col-6 col-md-3">
        <StatCard
          title="Banks"
          value={banks.length}
          icon="bi-bank"
          color="primary"
          onClick={() => navigate("/bank-admin/banks")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Branches"
          value={branches.length}
          icon="bi-building"
          color="info"
          onClick={() => navigate("/bank-admin/branches")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Counters"
          value={counters.length}
          icon="bi-window"
          color="success"
          onClick={() => navigate("/bank-admin/counters")}
        />
      </div>
      <div className="col-6 col-md-3">
        <StatCard
          title="Bank Tokens"
          value={tokens.filter((t) => ["WAITING", "ARRIVED", "CALLED", "SERVING"].includes(t.status)).length}
          icon="bi-ticket-perforated"
          color="warning"
          onClick={() => navigate("/bank-admin/tokens")}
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
          onClick={() => navigate("/bank-admin/dashboard")}
        >
          <i className="bi bi-arrow-left me-1" /> Back to Dashboard
        </button>
        <span className="small text-muted">{subtitle}</span>
      </div>
    </div>
  );

  return (
    <DashboardLayout title={pageTitles[view] || "Bank Admin Dashboard"}>
      {msg.text && (
        <div className={`alert alert-${msg.type} py-2 small d-flex justify-content-between align-items-center`}>
          <span>{msg.text}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setMsg({ text: "", type: "info" })} />
        </div>
      )}

      {renderStatCards()}

      {loading && (
        <div className="text-center text-muted py-4 small">
          <span className="spinner-border spinner-border-sm me-2" /> Loading bank data...
        </div>
      )}

      {/* ---------------- OVERVIEW DASHBOARD (Existing UI preserved) ---------------- */}
      {!loading && view === "dashboard" && (
        <>
          <div className="row g-4 mb-4">
            <div className="col-md-6">
              <div className="sq-card p-3">
                <h6 className="fw-bold mb-2">Create Service Counter</h6>
                <form onSubmit={saveCounter}>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={newCounter.branch}
                    onChange={(e) => setNewCounter({ ...newCounter, branch: e.target.value })}
                    required
                  >
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.bank_name} — {br.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="form-control form-control-sm mb-2"
                    placeholder="Counter Name (e.g. Counter 5)"
                    value={newCounter.name}
                    onChange={(e) => setNewCounter({ ...newCounter, name: e.target.value })}
                    required
                  />
                  <button className="btn btn-primary btn-sm w-100">Add Counter</button>
                </form>
              </div>
            </div>
            <div className="col-md-6">
              <div className="sq-card p-3">
                <h6 className="fw-bold mb-2">Add Banking Service</h6>
                <form onSubmit={addService}>
                  <select
                    className="form-select form-select-sm mb-2"
                    value={newService.bank}
                    onChange={(e) => setNewService({ ...newService, bank: e.target.value })}
                    required
                  >
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="form-control form-control-sm mb-2"
                    placeholder="Service Name"
                    value={newService.name}
                    onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                    required
                  />
                  <button className="btn btn-primary btn-sm w-100">Add Service</button>
                </form>
              </div>
            </div>
          </div>

          <div className="sq-card p-3">
            <h6 className="fw-bold mb-3">Bank Customer Tokens ({services.length} services configured)</h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Customer</th>
                    <th>Branch</th>
                    <th>Service</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)).length === 0 ? (
                    <tr><td colSpan={6} className="text-center text-muted py-3">No active bank tokens right now.</td></tr>
                  ) : (
                  tokens.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)).map((t) => (
                    <tr key={t.id}>
                      <td className="fw-bold">{t.token_number}</td>
                      <td>{t.customer_name}</td>
                      <td>
                        {t.bank_name} ({t.branch_name})
                      </td>
                      <td>{t.bank_service_name}</td>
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

          <div className="sq-card p-3 mt-4">
            <h6 className="fw-bold mb-3">
              Completed / History Tokens ({tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length})
            </h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Customer</th>
                    <th>Bank / Branch</th>
                    <th>Service</th>
                    <th>Status</th>
                    <th>Completed / Cancelled At</th>
                    <th>View</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length === 0 ? (
                    <tr><td colSpan={7} className="text-center text-muted py-3">No completed or cancelled bank tokens yet.</td></tr>
                  ) : (
                    tokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).map((t) => (
                      <tr key={t.id}>
                        <td className="fw-bold">{t.token_number}</td>
                        <td>{t.customer_name}</td>
                        <td>{t.bank_name} ({t.branch_name})</td>
                        <td>{t.bank_service_name}</td>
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

      {/* ---------------- BANKS DETAILED PAGE ---------------- */}
      {!loading && view === "banks" && (
        <>
          {renderBackBar(`Showing ${banks.length} registered bank(s)`)}

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">All Registered Banks ({banks.length})</h5>
              <button
                className="btn btn-primary btn-sm fw-semibold"
                onClick={() => {
                  if (showBankForm && !editingBankId) {
                    resetBankForm();
                  } else {
                    setEditingBankId(null);
                    setBankForm({ name: "", bank_type: "PUBLIC", is_active: true });
                    setShowBankForm(true);
                  }
                }}
              >
                <i className="bi bi-plus-lg me-1" /> Add Bank
              </button>
            </div>

            {showBankForm && (
              <form onSubmit={saveBank} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingBankId ? "Edit Bank" : "Add New Bank"}</h6>
                <div className="row g-2 align-items-end">
                  <div className="col-md-5">
                    <label className="form-label small fw-semibold mb-1">Bank Name</label>
                    <input
                      className="form-control form-control-sm"
                      placeholder="e.g. Union Bank of India"
                      value={bankForm.name}
                      onChange={(e) => setBankForm({ ...bankForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Bank Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={bankForm.bank_type}
                      onChange={(e) => setBankForm({ ...bankForm, bank_type: e.target.value })}
                    >
                      {BANK_TYPES.map((bt) => (
                        <option key={bt.value} value={bt.value}>
                          {bt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <div className="form-check mb-1">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="bank-active"
                        checked={bankForm.is_active}
                        onChange={(e) => setBankForm({ ...bankForm, is_active: e.target.checked })}
                      />
                      <label className="form-check-label small" htmlFor="bank-active">
                        Active
                      </label>
                    </div>
                  </div>
                  <div className="col-md-2 d-flex gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingBankId ? "Update" : "Save"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetBankForm}>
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
                    <th>Bank Name</th>
                    <th>Type</th>
                    <th>Branches</th>
                    <th>Services</th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {banks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No banks registered yet.
                      </td>
                    </tr>
                  ) : (
                    banks.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <button
                            type="button"
                            className="btn btn-link p-0 fw-semibold text-decoration-none text-start"
                            onClick={() => navigate(`/bank-admin/branches?bank=${b.id}`)}
                          >
                            {b.name}
                          </button>
                        </td>
                        <td>{b.bank_type_display}</td>
                        <td className="tabular-nums">
                          <span className="badge bg-info bg-opacity-10 text-info">{b.branches_count ?? 0}</span>
                        </td>
                        <td className="tabular-nums">{b.services?.length ?? 0}</td>
                        <td>
                          <span className={`badge ${b.is_active ? "bg-success" : "bg-secondary"}`}>
                            {b.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-info me-1"
                            onClick={() => setSelectedBankView(b)}
                          >
                            View
                          </button>
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditBank(b)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => deleteBank(b)}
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
          </div>

          {selectedBankView && (
            <div className="sq-card p-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold mb-0">
                  {selectedBankView.name} — Branches ({branches.filter((br) => br.bank === selectedBankView.id).length})
                </h6>
                <div className="d-flex gap-2">
                  <button
                    className="btn btn-sm btn-outline-primary"
                    onClick={() => navigate(`/bank-admin/branches?bank=${selectedBankView.id}`)}
                  >
                    Manage in Branches Page
                  </button>
                  <button className="btn-close" onClick={() => setSelectedBankView(null)} />
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-sm small mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Branch</th>
                      <th>IFSC</th>
                      <th>Location</th>
                      <th>Counters</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branches.filter((br) => br.bank === selectedBankView.id).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-center text-muted py-2">
                          No branches found for this bank.
                        </td>
                      </tr>
                    ) : (
                      branches
                        .filter((br) => br.bank === selectedBankView.id)
                        .map((br) => (
                          <tr key={br.id}>
                            <td className="fw-semibold">{br.name}</td>
                            <td className="font-monospace">{br.ifsc_code || "—"}</td>
                            <td>
                              {br.area_name}, {br.city_name}, {br.state_name}
                            </td>
                            <td className="tabular-nums">{br.total_counters_count ?? br.counters_count ?? 0}</td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- BRANCHES DETAILED PAGE ---------------- */}
      {!loading && view === "branches" && (
        <>
          {renderBackBar(`Showing ${filteredBranches.length} of ${branches.length} branch(es)`)}
          <LocationQuickAdd states={states} cities={cities} onChanged={loadAll} />

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Bank Branches ({filteredBranches.length})</h5>
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <select
                  className="form-select form-select-sm w-auto"
                  value={branchBankFilter}
                  onChange={(e) => setBranchBankFilter(e.target.value)}
                >
                  <option value="">All Banks</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary btn-sm fw-semibold"
                  onClick={() => {
                    if (showBranchForm && !editingBranchId) {
                      resetBranchForm();
                    } else {
                      setEditingBranchId(null);
                      setBranchForm((p) => ({
                        ...p,
                        bank: branchBankFilter || banks[0]?.id || "",
                        name: "",
                        ifsc_code: "",
                        address: "",
                        phone: "",
                      }));
                      setShowBranchForm(true);
                    }
                  }}
                >
                  <i className="bi bi-plus-lg me-1" /> Add Branch
                </button>
              </div>
            </div>

            {showBranchForm && (
              <form onSubmit={saveBranch} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingBranchId ? "Edit Branch" : "Add New Branch"}</h6>
                <div className="row g-2">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Bank</label>
                    <select
                      className="form-select form-select-sm"
                      value={branchForm.bank}
                      onChange={(e) => setBranchForm({ ...branchForm, bank: e.target.value })}
                      required
                    >
                      <option value="">Select Bank</option>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Branch Name</label>
                    <input
                      className="form-control form-control-sm"
                      value={branchForm.name}
                      onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">IFSC Code</label>
                    <input
                      className="form-control form-control-sm"
                      value={branchForm.ifsc_code}
                      onChange={(e) => setBranchForm({ ...branchForm, ifsc_code: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">State</label>
                    <select
                      className="form-select form-select-sm"
                      value={branchForm.state}
                      onChange={(e) =>
                        setBranchForm({ ...branchForm, state: e.target.value, city: "", area: "" })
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
                      value={branchForm.city}
                      disabled={!branchForm.state}
                      onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value, area: "" })}
                      required
                    >
                      <option value="">Select City</option>
                      {cities
                        .filter((c) => c.state === branchForm.state)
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
                      value={branchForm.area}
                      disabled={!branchForm.city}
                      onChange={(e) => setBranchForm({ ...branchForm, area: e.target.value })}
                      required
                    >
                      <option value="">Select Area</option>
                      {areas
                        .filter((a) => a.city === branchForm.city)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold mb-1">Address</label>
                    <input
                      className="form-control form-control-sm"
                      value={branchForm.address}
                      onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Phone</label>
                    <input
                      className="form-control form-control-sm"
                      value={branchForm.phone}
                      onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="col-md-3 d-flex align-items-end gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingBranchId ? "Update" : "Save"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetBranchForm}>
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
                    <th>Branch Name</th>
                    <th>Bank Name</th>
                    <th>Location</th>
                    <th>Counters</th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBranches.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No branches match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredBranches.map((br) => (
                      <tr key={br.id}>
                        <td className="fw-semibold">
                          {br.name}
                          {br.ifsc_code && (
                            <div className="text-muted font-monospace" style={{ fontSize: "0.72rem" }}>
                              {br.ifsc_code}
                            </div>
                          )}
                        </td>
                        <td>{br.bank_name}</td>
                        <td>
                          {br.area_name}, {br.city_name}, {br.state_name}
                        </td>
                        <td className="tabular-nums">
                          <span className="badge bg-success bg-opacity-10 text-success">
                            {br.total_counters_count ?? br.counters_count ?? 0}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${br.is_active ? "bg-success" : "bg-secondary"}`}>
                            {br.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-info me-1"
                            onClick={() => setSelectedBranchView(br)}
                          >
                            View
                          </button>
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditBranch(br)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => deleteBranch(br)}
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
          </div>

          {selectedBranchView && (
            <div className="sq-card p-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold mb-0">
                  {selectedBranchView.bank_name} — {selectedBranchView.name}
                </h6>
                <button className="btn-close" onClick={() => setSelectedBranchView(null)} />
              </div>
              <div className="small row g-2">
                <div className="col-md-4"><strong>IFSC:</strong> {selectedBranchView.ifsc_code || "—"}</div>
                <div className="col-md-4"><strong>Phone:</strong> {selectedBranchView.phone || "—"}</div>
                <div className="col-md-4">
                  <strong>Hours:</strong> {selectedBranchView.opening_time?.slice(0, 5)} – {selectedBranchView.closing_time?.slice(0, 5)}
                </div>
                <div className="col-12"><strong>Address:</strong> {selectedBranchView.address}</div>
                <div className="col-12 pt-1">
                  <button
                    className="btn btn-sm btn-outline-primary me-2"
                    onClick={() =>
                      navigate(`/bank-admin/counters?bank=${selectedBranchView.bank}&branch=${selectedBranchView.id}`)
                    }
                  >
                    View Counters
                  </button>
                  <button
                    className="btn btn-sm btn-outline-warning"
                    onClick={() =>
                      navigate(`/bank-admin/tokens?bank=${selectedBranchView.bank}&branch=${selectedBranchView.id}`)
                    }
                  >
                    View Branch Tokens
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- COUNTERS DETAILED PAGE ---------------- */}
      {!loading && view === "counters" && (
        <>
          {renderBackBar(`Showing ${filteredCounters.length} of ${counters.length} counter(s)`)}

          <div className="sq-card p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Service Counters ({filteredCounters.length})</h5>
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <select
                  className="form-select form-select-sm w-auto"
                  value={counterBankFilter}
                  onChange={(e) => {
                    setCounterBankFilter(e.target.value);
                    setCounterBranchFilter("");
                  }}
                >
                  <option value="">All Banks</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={counterBranchFilter}
                  onChange={(e) => setCounterBranchFilter(e.target.value)}
                >
                  <option value="">All Branches</option>
                  {counterBranchesForFilter.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary btn-sm fw-semibold"
                  onClick={() => {
                    if (showCounterForm && !editingCounterId) {
                      resetCounterForm();
                    } else {
                      setEditingCounterId(null);
                      setNewCounter({
                        branch: counterBranchFilter || counterBranchesForFilter[0]?.id || branches[0]?.id || "",
                        name: "",
                        service: "",
                        is_open: true,
                      });
                      setShowCounterForm(true);
                    }
                  }}
                >
                  <i className="bi bi-plus-lg me-1" /> Add Counter
                </button>
              </div>
            </div>

            {showCounterForm && (
              <form onSubmit={saveCounter} className="bg-light border rounded-3 p-3 mb-3">
                <h6 className="fw-bold mb-2">{editingCounterId ? "Edit Counter" : "Add New Counter"}</h6>
                <div className="row g-2 align-items-end">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold mb-1">Bank Branch</label>
                    <select
                      className="form-select form-select-sm"
                      value={newCounter.branch}
                      onChange={(e) => setNewCounter({ ...newCounter, branch: e.target.value, service: "" })}
                      required
                    >
                      {branches.map((br) => (
                        <option key={br.id} value={br.id}>
                          {br.bank_name} — {br.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold mb-1">Counter Name</label>
                    <input
                      className="form-control form-control-sm"
                      placeholder="e.g. Counter 5"
                      value={newCounter.name}
                      onChange={(e) => setNewCounter({ ...newCounter, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold mb-1">Status</label>
                    <select
                      className="form-select form-select-sm"
                      value={newCounter.is_open ? "true" : "false"}
                      onChange={(e) => setNewCounter({ ...newCounter, is_open: e.target.value === "true" })}
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </div>
                  <div className="col-md-3 d-flex gap-1">
                    <button className="btn btn-primary btn-sm flex-grow-1" type="submit">
                      {editingCounterId ? "Update Counter" : "Save Counter"}
                    </button>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={resetCounterForm}>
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
                    <th>Counter Name</th>
                    <th>Bank Name</th>
                    <th>Branch Name</th>
                    <th>Assigned Service</th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCounters.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No counters match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredCounters.map((c) => (
                      <tr key={c.id}>
                        <td className="fw-semibold">{c.name}</td>
                        <td>{c.bank_name}</td>
                        <td>{c.branch_name}</td>
                        <td>{c.service_name || "General"}</td>
                        <td>
                          <span className={`badge ${c.is_open ? "bg-success" : "bg-secondary"}`}>
                            {c.is_open ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="text-end text-nowrap">
                          <button
                            className="btn btn-sm btn-outline-primary me-1"
                            onClick={() => startEditCounter(c)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => deleteCounter(c)}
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
          </div>
        </>
      )}

      {/* ---------------- BANKING SERVICE MANAGEMENT PAGE ---------------- */}
      {!loading && view === "services" && (
        <>
          {renderBackBar("Add, edit, activate/deactivate, or assign custom banking services to branches")}
          <BankServicesManager banks={banks} branches={branches} onChanged={loadAll} />
        </>
      )}

      {/* ---------------- BANK TOKENS DETAILED PAGE ---------------- */}
      {!loading && view === "tokens" && (
        <>
          {renderBackBar(`Active: ${activeFilteredTokens.length} | History: ${historyFilteredTokens.length}`)}

          <div className="sq-card p-3 mb-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Active Generated Bank Tokens ({activeFilteredTokens.length})</h5>
              <div className="d-flex flex-wrap gap-2">
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokenBankFilter}
                  onChange={(e) => {
                    setTokenBankFilter(e.target.value);
                    setTokenBranchFilter("");
                  }}
                >
                  <option value="">All Banks</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokenBranchFilter}
                  onChange={(e) => setTokenBranchFilter(e.target.value)}
                >
                  <option value="">All Branches</option>
                  {tokenBranchesForFilter.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={tokenStatusFilter}
                  onChange={(e) => setTokenStatusFilter(e.target.value)}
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
                    <th>Customer</th>
                    <th>Bank</th>
                    <th>Branch</th>
                    <th>Service</th>
                    <th>Status</th>
                    <th>Generated At</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeFilteredTokens.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-3">
                        No active bank tokens match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    activeFilteredTokens.map((t) => (
                      <tr key={t.id}>
                        <td className="fw-bold tabular-nums">{t.token_number}</td>
                        <td>{t.customer_name}</td>
                        <td>{t.bank_name}</td>
                        <td>{t.branch_name}</td>
                        <td>{t.bank_service_name}</td>
                        <td>
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="tabular-nums text-muted">{formatDateTime(t.created_at)}</td>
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
          </div>

          <div className="sq-card p-3">
            <h5 className="fw-bold mb-3">Token History ({historyFilteredTokens.length})</h5>
            <div className="table-responsive">
              <table className="table table-hover align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Token</th>
                    <th>Customer</th>
                    <th>Bank</th>
                    <th>Branch</th>
                    <th>Service</th>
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
                        <td>{t.bank_name}</td>
                        <td>{t.branch_name}</td>
                        <td>{t.bank_service_name}</td>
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
