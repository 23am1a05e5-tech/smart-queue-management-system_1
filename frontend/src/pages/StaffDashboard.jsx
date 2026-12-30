import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api, { WS_URL, getErrorMsg } from "../services/api";
import { announceSchedule, announceStatusChange, announceToken, unlockAudio } from "../services/announce";
import { useAuth } from "../context/AuthContext";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { StatCard, StatusBadge } from "../components/Common";

export function StaffDashboard({ defaultCategory = null }) {
  const { user } = useAuth();
  const isAdmin = ["SUPER_ADMIN", "HOSPITAL_ADMIN", "BANK_ADMIN"].includes(user?.role);
  const staffType = user?.role === "STAFF" ? (user?.assignment?.staff_type || null) : null;
  const lockedCategory = defaultCategory || staffType;
  const [tokens, setTokens] = useState([]);
  const [tvPaused, setTvPaused] = useState(false);
  const [volume, setVolume] = useState(1.0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [categoryFilter, setCategoryFilter] = useState(defaultCategory || "ALL");
  const [centreFilter, setCentreFilter] = useState("");
  const [qrInput, setQrInput] = useState("");
  const [qrResult, setQrResult] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [voiceLang, setVoiceLang] = useState("en");
  const [voiceOn, setVoiceOn] = useState(true);
  const [schedule, setSchedule] = useState(null);
  const prevScheduleRef = React.useRef(null);
  const seenEventsRef = React.useRef(new Set());
  const voiceOnRef = React.useRef(voiceOn);
  const voiceLangRef = React.useRef(voiceLang);
  const scheduleRef = React.useRef(schedule);
  voiceOnRef.current = voiceOn;
  voiceLangRef.current = voiceLang;
  scheduleRef.current = schedule;
  const [insights, setInsights] = useState(null);
  const [smsLogs, setSmsLogs] = useState([]);
  const [noShowTimeout, setNoShowTimeout] = useState(180);
  const [noShowGrace, setNoShowGrace] = useState(120);
  const [msg, setMsg] = useState("");

  const handleScheduleChange = useCallback(
    (nextSched) => {
      if (!nextSched?.state) return;
      const prev = prevScheduleRef.current;
      prevScheduleRef.current = nextSched.state;
      setSchedule(nextSched);
      if (typeof nextSched.tv_announcements_paused === "boolean") {
        setTvPaused(nextSched.tv_announcements_paused);
      }
      if (prev && prev !== nextSched.state && voiceOn) {
        if (nextSched.state === "LUNCH_BREAK") {
          announceSchedule("LUNCH_BREAK", voiceLang);
        } else if (prev === "LUNCH_BREAK" && nextSched.state === "OPEN") {
          announceSchedule("RESUME", voiceLang);
        }
      }
    },
    [voiceOn, voiceLang]
  );

  const loadTokens = useCallback(async () => {
    try {
      const [tRes, iRes, sRes, cRes, schRes] = await Promise.all([
        api.get("/tokens/"),
        api.get("/tokens/ai-insights/"),
        api.get("/tokens/sms-logs/"),
        api.get("/tokens/queue-config/"),
        api.get("/tokens/schedule-status/"),
      ]);
      setTokens(tRes.data.results || tRes.data);
      setInsights(iRes.data);
      setSmsLogs(sRes.data || []);
      if (cRes.data?.no_show_timeout_seconds) {
        setNoShowTimeout(cRes.data.no_show_timeout_seconds);
      }
      if (cRes.data?.no_show_grace_seconds) {
        setNoShowGrace(cRes.data.no_show_grace_seconds);
      }
      handleScheduleChange(schRes.data);
    } catch {
      // ignore
    }
  }, [handleScheduleChange]);

  const confirmArrival = async (tok) => {
    try {
      await api.post(`/tokens/${tok.id}/confirm-arrival/`);
      setMsg(`Arrival confirmed for token ${tok.token_number} (${tok.token_reference}). Auto-cancellation stopped.`);
      loadTokens();
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  const checkNoShows = async () => {
    try {
      const { data } = await api.post("/tokens/check-no-shows/");
      const parts = [];
      if (data.marked_count > 0) parts.push(`No-Show: ${data.marked_tokens.join(", ")}`);
      if (data.cancelled_count > 0) parts.push(`Auto-Cancelled: ${data.cancelled_tokens.join(", ")}`);
      setMsg(
        parts.length > 0
          ? `Timers processed — ${parts.join(" | ")}.`
          : `No overdue tokens (wait: ${data.timeout_seconds}s, grace: ${data.grace_seconds}s).`
      );
      loadTokens();
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  const requeueToken = async (tok) => {
    try {
      await api.post(`/tokens/${tok.id}/requeue/`);
      setMsg(`Token ${tok.token_number} (${tok.token_reference}) re-queued to WAITING.`);
      loadTokens();
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  useEffect(() => {
    loadTokens();
    const ws = new WebSocket(WS_URL);
    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.event === "scheduled_announcement" && data.kind) {
          if (data.schedule) {
            prevScheduleRef.current = data.schedule.state;
            setSchedule(data.schedule);
          }
          const key = data.announce_key || `${new Date().toISOString().slice(0, 10)}:${data.kind}`;
          if (!seenEventsRef.current.has(key) && !localStorage.getItem(`sq_ann_${key}`)) {
            seenEventsRef.current.add(key);
            try { localStorage.setItem(`sq_ann_${key}`, "1"); } catch {}
            setMsg(data.schedule?.message || `${data.kind} announcement triggered.`);
            if (voiceOnRef.current) {
              announceSchedule(data.kind, voiceLangRef.current);
            }
          }
          return;
        }
        if (data.event === "schedule_changed" && data.schedule) {
          handleScheduleChange(data.schedule);
        } else if (data.event === "token_called" || data.event === "token_recalled") {
          if (staffType && data.category && data.category !== staffType) return;
          const statusKind = String(data.status || "CALLED").toUpperCase();
          const eid = data.event_id || `${data.token_id}:${data.event}:${statusKind}:${data.token_number}`;
          if (!seenEventsRef.current.has(eid)) {
            seenEventsRef.current.add(eid);
            setMsg(`LIVE ${statusKind}: Token ${data.token_number} — ${data.department_or_service || ""} (${data.counter_label || ""})`);
            if (voiceOnRef.current && scheduleRef.current?.state !== "LUNCH_BREAK") {
              if (["SERVING", "COMPLETED", "CANCELLED"].includes(statusKind)) {
                announceStatusChange(data, statusKind, voiceLangRef.current);
              } else {
                announceToken(data, voiceLangRef.current);
              }
            }
          }
        } else if (data.event === "token_serving" || data.event === "token_completed" || data.event === "token_cancelled") {
          if (staffType && data.category && data.category !== staffType) return;
          const kind = data.event === "token_serving" ? "SERVING" : data.event === "token_completed" ? "COMPLETED" : "CANCELLED";
          const eid = data.event_id || `${data.token_id}:${data.event}:${data.token_number}`;
          if (!seenEventsRef.current.has(eid)) {
            seenEventsRef.current.add(eid);
            setMsg(`${kind}: Token ${data.token_number} — ${data.department_or_service || ""}`);
            if (voiceOnRef.current && scheduleRef.current?.state !== "LUNCH_BREAK") {
              announceStatusChange(data, kind, voiceLangRef.current);
            }
          }
        }
      } catch {
        // ignore
      }
      loadTokens();
    };
    const timer = setInterval(loadTokens, 7000);
    return () => {
      ws.close();
      clearInterval(timer);
    };
  }, [loadTokens, handleScheduleChange]);

  const centreOptions = useMemo(() => {
    const map = new Map();
    tokens.forEach((t) => {
      if (categoryFilter !== "ALL" && t.category !== categoryFilter) return;
      if (t.category === "HOSPITAL" && t.hospital) {
        map.set(`H:${t.hospital}`, { key: `H:${t.hospital}`, label: `${t.hospital_name} (Hospital)` });
      } else if (t.category === "BANK" && t.bank_branch) {
        map.set(`B:${t.bank_branch}`, { key: `B:${t.bank_branch}`, label: `${t.bank_name} — ${t.branch_name} (Bank)` });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [tokens, categoryFilter]);

  useEffect(() => {
    setCategoryFilter(defaultCategory || "ALL");
    setCentreFilter("");
    setQrResult(null);
  }, [defaultCategory]);

  const scopedTokens = useMemo(
    () =>
      tokens.filter((t) => {
        if (lockedCategory && t.category !== lockedCategory) return false;
        if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
        if (centreFilter.startsWith("H:") && t.hospital !== centreFilter.slice(2)) return false;
        if (centreFilter.startsWith("B:") && t.bank_branch !== centreFilter.slice(2)) return false;
        return true;
      }),
    [tokens, lockedCategory, categoryFilter, centreFilter]
  );

  const callNext = async () => {
    setMsg("");
    try {
      const payload = {};
      if (categoryFilter !== "ALL") payload.category = categoryFilter;
      if (centreFilter.startsWith("H:")) payload.hospital = centreFilter.slice(2);
      if (centreFilter.startsWith("B:")) payload.bank_branch = centreFilter.slice(2);
      const { data } = await api.post("/tokens/call-next/", payload);
      const tok = data.token;
      setMsg(`Called token ${tok.token_number} (${tok.token_reference})!`);
      if (voiceOn && schedule?.state !== "LUNCH_BREAK") {
        announceToken(
          {
            token_number: tok.token_number,
            customer_name: tok.customer_name,
            category: tok.category,
            doctor_name: tok.doctor_name,
            counter_label: tok.counter_name || tok.doctor_name || tok.department_name || "Counter 1",
            department_or_service: tok.department_name || tok.bank_service_name || "",
          },
          voiceLang
        );
      }
      loadTokens();
    } catch (err) {
      setMsg(getErrorMsg(err, "No waiting tokens."));
    }
  };

  const recallToken = async (tok) => {
    setMsg("");
    try {
      await api.post(`/tokens/${tok.id}/recall/`);
      setMsg(`Announced token ${tok.token_number} (${tok.status}) on Live TV!`);
      const payload = {
        token_number: tok.token_number,
        customer_name: tok.customer_name,
        category: tok.category,
        doctor_name: tok.doctor_name,
        status: tok.status,
        counter_label: tok.counter_name || tok.doctor_name || tok.department_name || "Counter 1",
        department_or_service: tok.department_name || tok.bank_service_name || "",
      };
      if (voiceOn && schedule?.state !== "LUNCH_BREAK") {
        if (["SERVING", "COMPLETED", "CANCELLED"].includes(tok.status)) {
          announceStatusChange(payload, tok.status, voiceLang, volume);
        } else {
          announceToken(payload, voiceLang, volume);
        }
      }
    } catch (err) {
      setMsg(getErrorMsg(err, "Failed to announce token."));
    }
  };

  const setStatus = async (tok, status) => {
    try {
      await api.post(`/tokens/${tok.id}/update-status/`, { status });
      setMsg(`Token ${tok.token_number} (${tok.token_reference}) marked ${status}.`);
      loadTokens();
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  const runVerify = async (value) => {
    const query = (value ?? qrInput).trim();
    if (!query) return;
    setVerifying(true);
    setQrResult(null);
    try {
      const payload = { qr_data: query };
      if (lockedCategory) payload.category = lockedCategory;
      else if (categoryFilter !== "ALL") payload.category = categoryFilter;
      // Only send hospital/branch context when verifying by display number (not exact unique QR ref)
      if (!query.toUpperCase().startsWith("SQ-")) {
        if (centreFilter.startsWith("H:")) payload.hospital = centreFilter.slice(2);
        if (centreFilter.startsWith("B:")) payload.bank_branch = centreFilter.slice(2);
      }
      const { data } = await api.post("/tokens/verify-qr/", payload);
      setQrResult(data);
    } catch (err) {
      const resp = err?.response?.data;
      setQrResult({
        valid: false,
        status_label: resp?.status_label || "Invalid QR Reference",
        message: resp?.message || getErrorMsg(err, "Invalid QR token."),
      });
    } finally {
      setVerifying(false);
    }
  };

  const verifyQr = (e) => {
    e.preventDefault();
    runVerify(qrInput);
  };

  const waiting = scopedTokens.filter((t) => t.status === "WAITING");
  const activeServing =
    scopedTokens.find((t) => t.status === "SERVING") ||
    scopedTokens.find((t) => t.status === "ARRIVED") ||
    scopedTokens.find((t) => t.status === "CALLED") ||
    null;

  const getCentreName = (t) =>
    t.category === "HOSPITAL" ? t.hospital_name : `${t.bank_name} (${t.branch_name})`;

  const getServiceLabel = (t) =>
    t.category === "HOSPITAL"
      ? `${t.department_name || ""}${t.doctor_name ? ` · ${t.doctor_name}` : ""}`
      : `${t.bank_service_name || ""}${t.counter_name ? ` · ${t.counter_name}` : ""}`;

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const toggleTvPause = async () => {
    try {
      const { data } = await api.post("/tokens/toggle-tv-announcements/", { paused: !tvPaused });
      setTvPaused(Boolean(data.tv_announcements_paused));
      setMsg(data.tv_announcements_paused ? "Live TV announcements paused." : "Live TV announcements resumed.");
    } catch (err) {
      setMsg(getErrorMsg(err));
    }
  };

  const formatCountdown = (iso) => {
    if (!iso) return null;
    const sec = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const resultAlertClass = (res) => {
    if (!res) return "alert-info";
    if (res.valid) return "alert-success";
    if (res.status_label === "Token Already Completed" || res.status_label === "Token Skipped") {
      return "alert-warning";
    }
    return "alert-danger";
  };

  return (
    <DashboardLayout
      title={
        lockedCategory === "HOSPITAL"
          ? "Hospital Queue Console & QR"
          : lockedCategory === "BANK"
            ? "Bank Queue Console & QR"
            : "Staff Queue Console & QR Scanner"
      }
    >
      {user?.assignment && (
        <div className="alert alert-primary py-2 small mb-3">
          <strong>Assigned:</strong>{" "}
          {user.assignment.hospital_name || user.assignment.branch_name || "All Queues"}
          {user.assignment.department_name ? ` — ${user.assignment.department_name}` : ""}
          {user.assignment.counter_name ? ` — ${user.assignment.counter_name}` : ""}
        </div>
      )}
      {schedule?.state === "LUNCH_BREAK" && (
        <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 small mb-3">
          <div>
            <i className="bi bi-cup-hot-fill me-2" />
            <strong>Lunch Break (12:30 PM – 1:30 PM IST):</strong> Normal token announcements are paused. Waiting tokens remain safely preserved.
          </div>
          <button
            type="button"
            className="btn btn-sm btn-warning fw-semibold"
            onClick={() => {
              unlockAudio();
              announceSchedule("LUNCH_BREAK", voiceLang);
            }}
          >
            <i className="bi bi-megaphone-fill me-1" /> Announce Lunch Break
          </button>
        </div>
      )}
      {schedule?.state === "DINNER_BREAK" && (
        <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 small mb-3">
          <div>
            <i className="bi bi-moon-stars-fill me-2" />
            <strong>Night Dinner Time (7:30 PM – 8:30 PM IST):</strong> Dinner Time is in progress. Please wait patiently and follow the queue.
          </div>
          <button
            type="button"
            className="btn btn-sm btn-warning fw-semibold"
            onClick={() => {
              unlockAudio();
              announceSchedule("DINNER_BREAK", voiceLang);
            }}
          >
            <i className="bi bi-megaphone-fill me-1" /> Announce Dinner
          </button>
        </div>
      )}
      {schedule?.state === "SERVICE_CLOSED" && (
        <div className="alert alert-danger py-2 small mb-3">
          <i className="bi bi-door-closed-fill me-2" />
          <strong>Hospital Closed (9:30 PM IST):</strong> {schedule.message}
        </div>
      )}
      {msg && <div className="alert alert-info py-2 small">{msg}</div>}

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="small text-muted fw-semibold">Queue Scope:</span>
          <div className="btn-group btn-group-sm">
            {["ALL", "HOSPITAL", "BANK"].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn ${categoryFilter === cat ? "btn-primary" : "btn-outline-secondary"}`}
                onClick={() => {
                  setCategoryFilter(cat);
                  setCentreFilter("");
                }}
              >
                {cat === "ALL" ? "All Queues" : cat === "HOSPITAL" ? "Hospitals" : "Banks"}
              </button>
            ))}
          </div>
          <select
            className="form-select form-select-sm w-auto"
            value={centreFilter}
            onChange={(e) => setCentreFilter(e.target.value)}
          >
            <option value="">All Hospitals / Branches</option>
            {centreOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm w-auto"
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value)}
            title="Voice Announcement Language"
          >
            <option value="en">Voice: English</option>
            <option value="te">Voice: Telugu</option>
            <option value="hi">Voice: Hindi</option>
          </select>
          <button
            type="button"
            className={`btn btn-sm ${voiceOn ? "btn-success" : "btn-outline-secondary"}`}
            onClick={() => setVoiceOn((v) => !v)}
          >
            <i className={`bi ${voiceOn ? "bi-volume-up-fill" : "bi-volume-mute-fill"} me-1`} />
            {voiceOn ? "Audio ON" : "Audio OFF"}
          </button>
          <Link
            to={
              centreFilter.startsWith("H:")
                ? `/tv-display?category=HOSPITAL&hospital=${centreFilter.slice(2)}`
                : centreFilter.startsWith("B:")
                  ? `/tv-display?category=BANK&bank_branch=${centreFilter.slice(2)}`
                  : categoryFilter !== "ALL"
                    ? `/tv-display?category=${categoryFilter}`
                    : "/tv-display"
            }
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm btn-dark fw-semibold"
          >
            <i className="bi bi-tv me-1" /> Open Live TV Display
          </Link>
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <StatCard title="Waiting" value={waiting.length} icon="bi-hourglass-split" color="warning" />
        </div>
        <div className="col-6 col-md-3">
          <StatCard title="Current Token" value={activeServing?.token_number || "—"} icon="bi-broadcast" color="primary" />
        </div>
        <div className="col-6 col-md-3">
          <StatCard
            title="Completed"
            value={scopedTokens.filter((t) => t.status === "COMPLETED").length}
            icon="bi-check2-circle"
            color="success"
          />
        </div>
        <div className="col-6 col-md-3">
          <StatCard
            title="No-Show"
            value={scopedTokens.filter((t) => t.status === "NO_SHOW").length}
            icon="bi-person-x"
            color="danger"
          />
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-lg-6">
          <div className="sq-card p-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold mb-0">Live Queue Control</h5>
              <button className="btn btn-primary fw-semibold" onClick={callNext}>
                <i className="bi bi-megaphone me-1" /> CALL NEXT
              </button>
            </div>
            {activeServing ? (
              <div className="bg-light rounded-3 p-3 border">
                <div className="d-flex justify-content-between align-items-start mb-2">
                  <div>
                    <div className="display-6 fw-bold text-primary tabular-nums">{activeServing.token_number}</div>
                    <div className="text-muted font-monospace mb-1" style={{ fontSize: "0.75rem" }}>
                      {activeServing.token_reference}
                    </div>
                    <div className="fw-semibold">{activeServing.customer_name}</div>
                    <div className="small text-muted">{getCentreName(activeServing)}</div>
                    <div className="small text-muted">{getServiceLabel(activeServing)}</div>
                  </div>
                  <div className="text-end">
                    <span className="badge bg-light text-dark border d-block mb-1">{activeServing.category}</span>
                    <StatusBadge status={activeServing.status} />
                  </div>
                </div>
                <div className="d-flex flex-wrap gap-2 mt-3">
                  <button className="btn btn-info btn-sm fw-semibold text-white" onClick={() => recallToken(activeServing)}>
                    <i className="bi bi-megaphone-fill me-1" /> Call Again
                  </button>
                  {(activeServing.status === "CALLED" || activeServing.status === "NO_SHOW") && (
                    <button className="btn btn-primary btn-sm fw-semibold" onClick={() => confirmArrival(activeServing)}>
                      <i className="bi bi-person-check me-1" /> Confirm Arrival
                    </button>
                  )}
                  <button className="btn btn-warning btn-sm fw-semibold" onClick={() => setStatus(activeServing, "SERVING")}>
                    Start Serving
                  </button>
                  <button className="btn btn-success btn-sm fw-semibold" onClick={() => setStatus(activeServing, "COMPLETED")}>
                    Complete
                  </button>
                  <button className="btn btn-danger btn-sm fw-semibold" onClick={() => setStatus(activeServing, "NO_SHOW")}>
                    Mark No Show
                  </button>
                  <button className="btn btn-secondary btn-sm fw-semibold" onClick={() => setStatus(activeServing, "SKIPPED")}>
                    Skip
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-muted small py-3">No token currently called or serving. Click CALL NEXT.</div>
            )}
          </div>
        </div>

        <div className="col-lg-6">
          <div className="sq-card p-4 h-100">
            <h5 className="fw-bold mb-2">
              <i className="bi bi-qr-code-scan me-2 text-primary" />
              QR Token Verifier
            </h5>
            <p className="small text-muted mb-3">
              Enter a token number (e.g. <code>H001</code>, <code>B001</code>) or scan/paste its QR reference (<code>SQ-H-XXXXXXXXXX</code>)
            </p>
            <form onSubmit={verifyQr} className="d-flex gap-2 mb-3">
              <input
                className="form-control"
                placeholder="Enter H001, B001, or SQ-H-..."
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                required
              />
              <button className="btn btn-primary fw-semibold" disabled={verifying}>
                {verifying ? "Checking..." : "Verify"}
              </button>
            </form>
            {qrResult && (
              <div className={`alert ${resultAlertClass(qrResult)} py-2 small mb-0`}>
                <div className="fw-bold mb-1">
                  {qrResult.status_label ? `${qrResult.status_label}: ` : ""}
                  {qrResult.message}
                </div>
                {qrResult.token && (
                  <div className="border-top pt-2 mt-2">
                    <div><strong>Token Number:</strong> {qrResult.token.token_number} ({qrResult.token.category})</div>
                    <div><strong>QR Reference:</strong> <code>{qrResult.token.token_reference}</code></div>
                    <div><strong>Customer:</strong> {qrResult.token.customer_name}</div>
                    <div><strong>Hospital / Bank:</strong> {getCentreName(qrResult.token)}</div>
                    <div><strong>Department / Service:</strong> {getServiceLabel(qrResult.token)}</div>
                    <div><strong>Booking Date:</strong> {qrResult.token.booking_date} ({qrResult.token.booking_time_slot})</div>
                    <div><strong>Status:</strong> <StatusBadge status={qrResult.token.status} /></div>
                  </div>
                )}
                {qrResult.multiple_matches?.length > 1 && (
                  <div className="border-top pt-2 mt-2">
                    <div className="fw-semibold mb-1">Select exact booking ({qrResult.multiple_matches.length} found):</div>
                    <div className="d-flex flex-column gap-1">
                      {qrResult.multiple_matches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className="btn btn-sm btn-outline-dark text-start"
                          onClick={() => {
                            setQrInput(m.token_reference);
                            runVerify(m.token_reference);
                          }}
                        >
                          <strong>{m.token_number}</strong> · {m.token_reference} · {m.customer_name} · {getCentreName(m)} ({m.status})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="sq-card p-3 mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="fw-semibold small">
            <i className="bi bi-broadcast text-primary me-1" />Live TV Controller:
          </span>
          <button
            type="button"
            className={`btn btn-sm fw-semibold ${tvPaused ? "btn-success" : "btn-warning"}`}
            onClick={toggleTvPause}
          >
            <i className={`bi ${tvPaused ? "bi-play-fill" : "bi-pause-fill"} me-1`} />
            {tvPaused ? "Resume TV Announcements" : "Pause TV Announcements"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-warning"
            onClick={() => { unlockAudio(); announceSchedule("LUNCH_BREAK", voiceLang, volume); }}
          >
            Announce Lunch
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-success"
            onClick={() => { unlockAudio(); announceSchedule("RESUME", voiceLang, volume); }}
          >
            Announce Resume
          </button>
        </div>
        <div className="d-flex align-items-center gap-2 small">
          <span>Volume</span>
          <input type="range" min={0} max={1} step={0.1} value={volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ width: 90 }} />
          {!isAdmin && <span className="badge bg-light text-secondary border">Read-Only Queue (Admin controls status)</span>}
        </div>
      </div>

      <div className="sq-card p-3 mb-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h6 className="fw-bold mb-0">
            Active Queue Tokens ({scopedTokens.filter((t) => ["WAITING", "ARRIVED", "CALLED", "SERVING"].includes(t.status)).length})
          </h6>
          <div className="d-flex align-items-center gap-2 small">
            <span className="text-muted">
              Wait: <strong>{noShowTimeout}s</strong> · Grace: <strong>{noShowGrace}s</strong>
            </span>
            <button type="button" className="btn btn-sm btn-outline-danger" onClick={checkNoShows}>
              <i className="bi bi-clock-history me-1" /> Check Timers
            </button>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle small mb-0">
            <thead className="table-light">
              <tr>
                <th>Token &amp; QR Ref</th>
                <th>Customer</th>
                <th>Category</th>
                <th>Hospital / Bank</th>
                <th>Department / Service</th>
                <th>Doctor</th>
                <th>Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {scopedTokens.filter((t) => ["WAITING", "ARRIVED", "CALLED", "SERVING"].includes(t.status)).length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center text-muted py-3">
                    No active queue tokens right now.
                  </td>
                </tr>
              ) : (
                scopedTokens.filter((t) => ["WAITING", "ARRIVED", "CALLED", "SERVING"].includes(t.status)).map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="fw-bold tabular-nums">{t.token_number}</div>
                      <button
                        type="button"
                        className="btn btn-link p-0 font-monospace text-decoration-none"
                        style={{ fontSize: "0.7rem" }}
                        title={`Booking ID: ${t.id} — Click to verify exact QR reference`}
                        onClick={() => {
                          setQrInput(t.token_reference);
                          runVerify(t.token_reference);
                        }}
                      >
                        {t.token_reference}
                      </button>
                    </td>
                    <td>{t.customer_name}</td>
                    <td>
                      <span className="badge bg-light text-dark border">{t.category}</span>
                    </td>
                    <td>{getCentreName(t)}</td>
                    <td>{t.category === "HOSPITAL" ? t.department_name : t.bank_service_name}</td>
                    <td>{t.category === "HOSPITAL" ? (t.doctor_name || "Any") : (t.counter_name || "—")}</td>
                    <td className="tabular-nums">{t.booking_date}</td>
                    <td>
                      <StatusBadge status={t.status} />
                      {t.no_show_deadline_at && (
                        <div className="badge bg-danger bg-opacity-10 text-danger mt-1 tabular-nums">
                          Report in {formatCountdown(t.no_show_deadline_at)}
                        </div>
                      )}
                    </td>
                    <td className="text-nowrap">
                      <button className="btn btn-sm btn-primary me-1" onClick={() => recallToken(t)} title="Announce token number, status and counter/room on Live TV">
                        <i className="bi bi-megaphone-fill me-1" />Announce
                      </button>
                      {isAdmin && (
                        <>
                          <button className="btn btn-sm btn-outline-primary me-1" onClick={() => setStatus(t, "CALLED")}>
                            Call
                          </button>
                          {(t.status === "CALLED" || t.status === "NO_SHOW") && (
                            <button className="btn btn-sm btn-outline-info me-1" onClick={() => confirmArrival(t)} title="Stop auto-cancellation and mark ARRIVED">
                              Arrived
                            </button>
                          )}
                          <button className="btn btn-sm btn-outline-warning me-1" onClick={() => setStatus(t, "SERVING")}>
                            Serve
                          </button>
                          <button className="btn btn-sm btn-outline-success me-1" onClick={() => setStatus(t, "COMPLETED")}>
                            Done
                          </button>
                          {(t.status === "NO_SHOW" || t.status === "SKIPPED") ? (
                            <button className="btn btn-sm btn-outline-primary" onClick={() => requeueToken(t)}>
                              Re-queue
                            </button>
                          ) : (
                            <>
                              <button className="btn btn-sm btn-outline-danger me-1" onClick={() => setStatus(t, "NO_SHOW")}>
                                No Show
                              </button>
                              <button className="btn btn-sm btn-outline-secondary" onClick={() => setStatus(t, "SKIPPED")}>
                                Skip
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sq-card p-3 mb-4">
        <h6 className="fw-bold mb-2">
          <i className="bi bi-megaphone text-primary me-1" />
          Updated Tokens — Announce on Live TV ({scopedTokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length})
        </h6>
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle small mb-0">
            <thead className="table-light">
              <tr>
                <th>Token</th>
                <th>Customer</th>
                <th>Counter / Room</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {scopedTokens.filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status)).length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-2">
                    No completed or cancelled tokens yet.
                  </td>
                </tr>
              ) : (
                scopedTokens
                  .filter((t) => ["COMPLETED", "CANCELLED"].includes(t.status))
                  .slice(0, 15)
                  .map((t) => (
                    <tr key={t.id}>
                      <td className="fw-bold tabular-nums">{t.token_number}</td>
                      <td>{t.customer_name}</td>
                      <td>{t.category === "HOSPITAL" ? (t.doctor_name || t.department_name || "—") : (t.counter_name || "Counter 1")}</td>
                      <td><StatusBadge status={t.status} /></td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => recallToken(t)}
                        >
                          <i className="bi bi-megaphone-fill me-1" />Announce
                        </button>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI Queue Insights & SMS Delivery Log */}
      <div className="row g-4">
        <div className="col-lg-6">
          <div className="sq-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold mb-0"><i className="bi bi-stars text-primary me-1" />AI Queue Insights</h6>
              <span className="badge bg-primary bg-opacity-10 text-primary">
                Avg Service: {insights?.avg_service_minutes ?? 10}m
              </span>
            </div>
            <div className="small text-muted mb-2">{insights?.note}</div>
            {(insights?.busy_queues || []).length === 0 ? (
              <div className="small text-muted">No queue data today yet.</div>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm small mb-0">
                  <thead className="table-light"><tr><th>Queue</th><th>Waiting</th><th>Est. Wait</th><th>Load</th></tr></thead>
                  <tbody>
                    {insights.busy_queues.map((q) => (
                      <tr key={q.queue}>
                        <td>{q.queue}</td>
                        <td className="tabular-nums">{q.waiting}</td>
                        <td className="tabular-nums">{q.predicted_wait_minutes}m</td>
                        <td>
                          <span className={`badge ${q.load_level === "HIGH" ? "bg-danger" : q.load_level === "MODERATE" ? "bg-warning text-dark" : "bg-success"}`}>
                            {q.load_level}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        <div className="col-lg-6">
          <div className="sq-card p-3 h-100">
            <h6 className="fw-bold mb-2">
              <i className="bi bi-chat-dots text-success me-1" />Recent SMS Notifications ({smsLogs.length})
            </h6>
            <div style={{ maxHeight: 220, overflowY: "auto" }}>
              {smsLogs.length === 0 ? (
                <div className="small text-muted">No SMS logs yet. Call, recall, mark No Show, or complete a token to send/log SMS.</div>
              ) : (
                smsLogs.slice(0, 12).map((l) => (
                  <div key={l.id} className="border-bottom py-2 small">
                    <div className="d-flex justify-content-between">
                      <strong>{l.token_number} · {l.event_type}</strong>
                      <span className={`badge ${l.status === "SENT" ? "bg-success" : l.status === "FAILED" ? "bg-danger" : "bg-secondary"}`}>
                        {l.status} ({l.provider})
                      </span>
                    </div>
                    <div className="text-muted">{l.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
