import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api, { WS_URL, getErrorMsg } from "../services/api";
import { playNotificationChime, unlockAudio } from "../services/announce";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { StatCard, StatusBadge, TokenReceiptModal } from "../components/Common";

export function CustomerDashboard() {
  const [tokens, setTokens] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [stats, setStats] = useState({});
  const [schedule, setSchedule] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [soundOn, setSoundOn] = useState(false);
  const [liveCall, setLiveCall] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [msg, setMsg] = useState("");
  const myTokenIdsRef = useRef(new Set());
  const soundOnRef = useRef(soundOn);
  const seenCallRef = useRef(new Set());
  soundOnRef.current = soundOn;
  myTokenIdsRef.current = new Set(tokens.map((t) => String(t.id)));

  const loadAll = useCallback(async () => {
    try {
      const [tRes, nRes, aRes, sRes] = await Promise.all([
        api.get("/tokens/"),
        api.get("/notifications/"),
        api.get("/tokens/analytics/"),
        api.get("/tokens/schedule-status/"),
      ]);
      setTokens(tRes.data.results || tRes.data);
      setNotifications(nRes.data.results || nRes.data);
      setStats(aRes.data);
      setSchedule(sRes.data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
    const ws = new WebSocket(WS_URL);
    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        const tokenEvents = ["token_called", "token_recalled", "token_serving", "token_completed", "token_cancelled"];
        if (
          tokenEvents.includes(data.event) &&
          myTokenIdsRef.current.has(String(data.token_id))
        ) {
          const statusKind =
            data.event === "token_serving"
              ? "SERVING"
              : data.event === "token_completed"
                ? "COMPLETED"
                : data.event === "token_cancelled"
                  ? "CANCELLED"
                  : String(data.status || "CALLED").toUpperCase();
          const eid = data.event_id || `${data.token_id}:${data.event}:${statusKind}:${data.token_number}`;
          if (!seenCallRef.current.has(eid)) {
            seenCallRef.current.add(eid);
            const msgByStatus = {
              CALLED: `Token number ${data.token_number}, please proceed to ${data.counter_label || data.department_or_service || "your counter"}.`,
              SERVING: `Token number ${data.token_number} is now being served.`,
              COMPLETED: `Service for token number ${data.token_number} has been completed.`,
              CANCELLED: `Token number ${data.token_number} has been cancelled.`,
            };
            setLiveCall({
              token_number: data.token_number,
              status: statusKind,
              dept: data.department_or_service || "",
              counter: data.counter_label || "",
              message: msgByStatus[statusKind] || `Token ${data.token_number} updated to ${statusKind}.`,
              time: new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }),
            });
            if (soundOnRef.current) {
              playNotificationChime(0.8);
            }
          }
        }
      } catch {
        // ignore
      }
      loadAll();
    };
    const timer = setInterval(loadAll, 8000);
    return () => {
      ws.close();
      clearInterval(timer);
    };
  }, [loadAll]);

  const cancelToken = async (tok) => {
    if (!window.confirm(`Cancel token ${tok.token_number}?`)) return;
    try {
      await api.post(`/tokens/${tok.id}/cancel/`);
      setMsg(`Token ${tok.token_number} cancelled.`);
      loadAll();
    } catch (err) {
      alert(getErrorMsg(err));
    }
  };

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const formatCountdown = (iso) => {
    if (!iso) return null;
    const sec = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
    return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  };

  const active = tokens.filter((t) => ["WAITING", "CALLED", "ARRIVED", "SERVING"].includes(t.status));
  const history = tokens.filter((t) => ["COMPLETED", "CANCELLED", "SKIPPED", "NO_SHOW"].includes(t.status));

  return (
    <DashboardLayout title="Customer Dashboard">
      {schedule?.state === "LUNCH_BREAK" && (
        <div className="alert alert-warning d-flex align-items-center gap-2 py-2 small mb-3">
          <i className="bi bi-cup-hot-fill fs-5" />
          <div>
            <strong>Lunch Break (12:30 PM – 1:30 PM IST):</strong> {schedule.message}
          </div>
        </div>
      )}
      {schedule?.state === "SERVICE_CLOSED" && (
        <div className="alert alert-danger d-flex align-items-center gap-2 py-2 small mb-3">
          <i className="bi bi-door-closed-fill fs-5" />
          <div>
            <strong>Service Closed (6:00 PM IST):</strong> {schedule.message}
          </div>
        </div>
      )}
      {liveCall && (
        <div
          className={`alert ${
            liveCall.status === "COMPLETED"
              ? "alert-success"
              : liveCall.status === "CANCELLED"
                ? "alert-danger"
                : liveCall.status === "SERVING"
                  ? "alert-warning"
                  : "alert-primary"
          } d-flex justify-content-between align-items-center py-2 small mb-3`}
        >
          <span>
            <i className="bi bi-megaphone-fill me-2" />
            <strong>Latest Announcement ({liveCall.status || "CALLED"}):</strong>{" "}
            {liveCall.message || `Token ${liveCall.token_number} — proceed to ${liveCall.counter || liveCall.dept}.`}
            {liveCall.time && <span className="text-muted ms-2">({liveCall.time})</span>}
          </span>
          <button type="button" className="btn-close btn-sm" onClick={() => setLiveCall(null)} />
        </div>
      )}
      {msg && <div className="alert alert-info py-2 small">{msg}</div>}
      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3"><StatCard title="Active Tokens" value={active.length} icon="bi-ticket-perforated" color="primary" /></div>
        <div className="col-6 col-md-3"><StatCard title="Hospital Tokens" value={stats.hospital_tokens ?? 0} icon="bi-hospital" color="info" /></div>
        <div className="col-6 col-md-3"><StatCard title="Bank Tokens" value={stats.bank_tokens ?? 0} icon="bi-bank" color="success" /></div>
        <div className="col-6 col-md-3"><StatCard title="Completed" value={stats.completed_tokens ?? 0} icon="bi-check2-circle" color="success" /></div>
      </div>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h5 className="fw-bold mb-0">MY DIGITAL TOKEN / LIVE QUEUE STATUS</h5>
        <div className="d-flex gap-2">
          <button
            type="button"
            className={`btn btn-sm ${soundOn ? "btn-success" : "btn-outline-secondary"}`}
            onClick={() => {
              const next = !soundOn;
              if (next) unlockAudio();
              setSoundOn(next);
            }}
          >
            <i className={`bi ${soundOn ? "bi-volume-up-fill" : "bi-volume-mute"} me-1`} />
            {soundOn ? "Sound On" : "Sound Off"}
          </button>
          <Link to="/book" className="btn btn-primary btn-sm fw-semibold">
            <i className="bi bi-plus-lg me-1" /> Book New Token
          </Link>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="sq-card p-4 text-center text-muted mb-4">
          {history.length > 0 && ["COMPLETED", "CANCELLED"].includes(history[0].status) ? (
            <div className="mb-2">
              <div className="fw-bold text-dark">TOKEN {history[0].token_number}</div>
              <div className={`small fw-semibold ${history[0].status === "COMPLETED" ? "text-success" : "text-danger"}`}>
                STATUS: {history[0].status === "COMPLETED" ? "Your service has been completed successfully." : "YOUR TOKEN HAS BEEN CANCELLED."}
              </div>
            </div>
          ) : null}
          No active tokens right now. <Link to="/book">Book a Hospital or Bank token</Link>.
        </div>
      ) : (
        <div className="row g-3 mb-4">
          {active.map((t) => {
            const statusTextMap = {
              WAITING: "WAITING IN QUEUE",
              CALLED: "YOUR TOKEN HAS BEEN CALLED",
              ARRIVED: "ARRIVAL CONFIRMED",
              SERVING: "YOU ARE CURRENTLY BEING SERVED.",
            };
            const pos = t.queue_detail?.queue_position;
            const posLabel =
              t.status === "SERVING"
                ? "Serving"
                : t.status === "CALLED"
                  ? "Called"
                  : pos > 0
                    ? `#${pos}`
                    : "—";
            return (
              <div className="col-md-6" key={t.id}>
                <div className="sq-card p-4 h-100">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <span className="badge bg-primary bg-opacity-10 text-primary me-2">{t.category}</span>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="fs-2 fw-bold text-primary tabular-nums">{t.token_number}</div>
                  </div>
                  <div className={`small fw-bold mb-2 ${t.status === "CALLED" ? "text-primary" : t.status === "SERVING" ? "text-warning" : "text-secondary"}`}>
                    STATUS: {statusTextMap[t.status] || t.status}
                  </div>
                  {t.no_show_deadline_at && (
                    <div className="alert alert-danger py-1 px-2 small mb-2 tabular-nums">
                      <i className="bi bi-alarm me-1" />
                      Please report within <strong>{formatCountdown(t.no_show_deadline_at)}</strong>
                    </div>
                  )}
                  <h6 className="fw-bold mb-1">
                    {t.category === "HOSPITAL" ? t.hospital_name : `${t.bank_name} — ${t.branch_name}`}
                  </h6>
                  <div className="small text-muted mb-1">
                    {t.category === "HOSPITAL"
                      ? `${t.department_name || ""}${t.doctor_name ? ` · ${t.doctor_name}` : ""}`
                      : `${t.bank_service_name || ""}${t.counter_name ? ` · ${t.counter_name}` : ""}`}
                  </div>
                  <div className="small text-muted mb-3">
                    <i className="bi bi-calendar3 me-1" />{t.booking_date} · <i className="bi bi-clock me-1" />{t.booking_time_slot}
                  </div>
                  <div className="row g-2 text-center bg-light rounded-3 p-2 mb-1">
                    <div className="col-3">
                      <div className="fw-bold tabular-nums">{t.queue_detail?.current_serving_token || "—"}</div>
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>Serving</div>
                    </div>
                    <div className="col-3 border-start">
                      <div className="fw-bold tabular-nums">{posLabel}</div>
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>Position</div>
                    </div>
                    <div className="col-3 border-start border-end">
                      <div className="fw-bold tabular-nums">{t.queue_detail?.people_ahead ?? 0}</div>
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>Ahead</div>
                    </div>
                    <div className="col-3">
                      <div className="fw-bold tabular-nums text-primary">{t.queue_detail?.estimated_wait_minutes ?? 0}m</div>
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>Est. Wait</div>
                    </div>
                  </div>
                  <div className="text-muted text-end mb-3" style={{ fontSize: "0.68rem" }}>
                    Estimated waiting time only (not a guaranteed appointment time)
                  </div>
                  <div className="d-flex gap-2">
                    <button className="btn btn-outline-primary btn-sm flex-grow-1" onClick={() => setReceipt(t)}>
                      <i className="bi bi-qr-code me-1" /> QR Receipt
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="row g-4">
        <div className="col-lg-8">
          <div className="sq-card p-3">
            <h6 className="fw-bold mb-3">Booking History</h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0 small">
                <thead className="table-light"><tr><th>Token</th><th>Centre</th><th>Date</th><th>Status</th><th>Receipt</th></tr></thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr><td colSpan={5} className="text-muted text-center py-3">No past tokens yet.</td></tr>
                  ) : history.map((t) => (
                    <tr key={t.id}>
                      <td className="fw-bold">{t.token_number}</td>
                      <td>{t.category === "HOSPITAL" ? t.hospital_name : `${t.bank_name} (${t.branch_name})`}</td>
                      <td>{t.booking_date}</td>
                      <td><StatusBadge status={t.status} /></td>
                      <td><button className="btn btn-link btn-sm p-0" onClick={() => setReceipt(t)}>View</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="sq-card p-3">
            <h6 className="fw-bold mb-3">Notifications ({notifications.length})</h6>
            <div style={{ maxHeight: 260, overflowY: "auto" }}>
              {notifications.length === 0 ? (
                <div className="small text-muted">No notifications yet.</div>
              ) : notifications.map((n) => (
                <div key={n.id} className="border-bottom py-2 small">
                  <div className="fw-semibold">{n.title}</div>
                  <div className="text-muted">{n.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <TokenReceiptModal token={receipt} onClose={() => setReceipt(null)} />
    </DashboardLayout>
  );
}
