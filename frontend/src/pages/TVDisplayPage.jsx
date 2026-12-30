import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api, { WS_URL } from "../services/api";
import { announceSchedule, announceStatusChange, announceToken, buildAnnouncementText, buildStatusAnnouncementText, unlockAudio } from "../services/announce";

const LUNCH_REPEAT_MS = 10 * 60 * 1000; // Repeat lunch announcement every 10 minutes

export function TVDisplayPage({ defaultCategory = "" }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [category, setCategory] = useState(searchParams.get("category") || defaultCategory);
  const [hospitalId, setHospitalId] = useState(searchParams.get("hospital") || "");
  const [departmentId, setDepartmentId] = useState(searchParams.get("department") || "");
  const [branchId, setBranchId] = useState(searchParams.get("bank_branch") || "");

  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);

  const [feed, setFeed] = useState({
    current: null,
    next_token: null,
    schedule: null,
    now_calling: [],
    now_serving: [],
    waiting: [],
    completed: [],
    skipped: [],
    previous: [],
  });
  const [now, setNow] = useState(new Date());
  const [wsConnected, setWsConnected] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [lang, setLang] = useState("en");
  const [volume, setVolume] = useState(1.0);
  const [flash, setFlash] = useState(false);
  const [latestAnnouncement, setLatestAnnouncement] = useState(null);
  const [announcementHistory, setAnnouncementHistory] = useState([]);
  const [showResumedBanner, setShowResumedBanner] = useState(false);

  const seenEventsRef = useRef(new Set());
  const prevScheduleStateRef = useRef(null);
  const scheduleStateRef = useRef(null);
  const audioRef = useRef(audioEnabled);
  const langRef = useRef(lang);
  const volumeRef = useRef(volume);
  audioRef.current = audioEnabled;
  langRef.current = lang;
  volumeRef.current = volume;

  const handleScheduleTransition = useCallback((nextSchedule) => {
    const nextState = nextSchedule?.state || null;
    if (!nextState) return;
    const prevState = prevScheduleStateRef.current;
    scheduleStateRef.current = nextState;

    if (prevState !== nextState) {
      prevScheduleStateRef.current = nextState;
      if (!audioRef.current) return;
      if (nextState === "LUNCH_BREAK") {
        const lunchKind = category === "BANK" ? "BANK_LUNCH" : category === "HOSPITAL" ? "HOSPITAL_LUNCH" : "LUNCH_BREAK";
        announceSchedule(lunchKind, langRef.current, volumeRef.current);
      } else if (nextState === "DINNER_BREAK") {
        const key = `${new Date().toISOString().slice(0, 10)}:DINNER_BREAK`;
        if (!seenEventsRef.current.has(key) && !localStorage.getItem(`sq_ann_${key}`)) {
          seenEventsRef.current.add(key);
          try { localStorage.setItem(`sq_ann_${key}`, "1"); } catch {}
          announceSchedule("DINNER_BREAK", langRef.current, volumeRef.current);
        }
      } else if (prevState === "LUNCH_BREAK" && nextState === "OPEN") {
        setShowResumedBanner(true);
        setTimeout(() => setShowResumedBanner(false), 60000);
        announceSchedule("RESUME", langRef.current, volumeRef.current);
      } else if (prevState === "OPEN" && nextState === "SERVICE_CLOSED") {
        const closeKind = category === "BANK" ? "BANK_CLOSED" : "SERVICE_CLOSED";
        const key = `${new Date().toISOString().slice(0, 10)}:${closeKind}`;
        if (!seenEventsRef.current.has(key) && !localStorage.getItem(`sq_ann_${key}`)) {
          seenEventsRef.current.add(key);
          try { localStorage.setItem(`sq_ann_${key}`, "1"); } catch {}
          announceSchedule(closeKind, langRef.current, volumeRef.current);
        }
      }
    }
  }, [category]);

  // Repeat lunch break announcement every 10 minutes (not continuously)
  useEffect(() => {
    if (feed.schedule?.state !== "LUNCH_BREAK") return;
    const repeatTimer = setInterval(() => {
      if (audioRef.current) {
        announceSchedule("LUNCH_BREAK", langRef.current, volumeRef.current);
      }
    }, LUNCH_REPEAT_MS);
    return () => clearInterval(repeatTimer);
  }, [feed.schedule?.state]);

  useEffect(() => {
    if (defaultCategory && !searchParams.get("category")) {
      setCategory(defaultCategory);
    }
  }, [defaultCategory, searchParams]);

  // Live IST clock
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    api.get("/hospitals/").then((r) => setHospitals(r.data.results || r.data)).catch(() => {});
    api.get("/banks/branches/").then((r) => setBranches(r.data.results || r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!hospitalId) {
      setDepartments([]);
      return;
    }
    api
      .get("/hospitals/departments/", { params: { hospital: hospitalId } })
      .then((r) => setDepartments(r.data.results || r.data))
      .catch(() => setDepartments([]));
  }, [hospitalId]);

  const loadFeed = useCallback(async () => {
    const params = {};
    if (category) params.category = category;
    if (hospitalId) params.hospital = hospitalId;
    if (departmentId) params.department = departmentId;
    if (branchId) params.bank_branch = branchId;
    try {
      const { data } = await api.get("/tokens/tv-display/", { params });
      setFeed(data);
      handleScheduleTransition(data?.schedule);
    } catch {
      // ignore transient network errors
    }
  }, [category, hospitalId, departmentId, branchId, handleScheduleTransition]);

  useEffect(() => {
    loadFeed();
    const timer = setInterval(loadFeed, 10000);
    return () => clearInterval(timer);
  }, [loadFeed]);

  // Real-time WebSocket listener with strict duplicate announcement prevention
  useEffect(() => {
    let ws;
    let alive = true;
    let reconnectTimer;

    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(WS_URL);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (alive) reconnectTimer = setTimeout(connect, 3000);
      };
      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data.event === "scheduled_announcement" && data.kind) {
            if (category && data.category && data.category !== category) return;
            if (data.schedule) {
              setFeed((prev) => ({ ...prev, schedule: data.schedule }));
              prevScheduleStateRef.current = data.schedule.state;
              scheduleStateRef.current = data.schedule.state;
            }
            const key = data.announce_key || `${new Date().toISOString().slice(0, 10)}:${data.kind}`;
            if (!seenEventsRef.current.has(key) && !localStorage.getItem(`sq_ann_${key}`)) {
              seenEventsRef.current.add(key);
              try { localStorage.setItem(`sq_ann_${key}`, "1"); } catch {}
              if (audioRef.current) {
                announceSchedule(data.kind, langRef.current, volumeRef.current);
              }
            }
            return;
          }
          if (data.event === "schedule_changed" && data.schedule) {
            setFeed((prev) => ({ ...prev, schedule: data.schedule }));
            handleScheduleTransition(data.schedule);
          }
          loadFeed();
          if (data.event === "tv_pause_changed") {
            setFeed((prev) => ({
              ...prev,
              schedule: { ...(prev.schedule || {}), tv_announcements_paused: Boolean(data.tv_announcements_paused) },
            }));
            return;
          }
          if (data.event === "token_serving" || data.event === "token_completed" || data.event === "token_cancelled") {
            const kind = data.event === "token_serving" ? "SERVING" : data.event === "token_completed" ? "COMPLETED" : "CANCELLED";
            const paused = feed.schedule?.tv_announcements_paused;
            if (scheduleStateRef.current === "LUNCH_BREAK" || paused) return;
            if (category && data.category !== category) return;
            const eid = data.event_id || `${data.token_id}:${data.event}:${data.token_number}`;
            if (seenEventsRef.current.has(eid)) return;
            seenEventsRef.current.add(eid);
            const text = buildStatusAnnouncementText(data, kind, langRef.current);
            const entry = {
              id: eid,
              token_number: data.token_number,
              status: kind,
              dept: data.department_or_service || "",
              counter: data.counter_label || "",
              text,
              time: new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }),
            };
            setLatestAnnouncement(entry);
            setAnnouncementHistory((prev) => [entry, ...prev].slice(0, 8));
            setFlash(true);
            setTimeout(() => setFlash(false), 3500);
            if (audioRef.current) {
              announceStatusChange(data, kind, langRef.current, volumeRef.current);
            }
            return;
          }
          if (data.event === "token_called" || data.event === "token_recalled") {
            // Pause normal token announcements during lunch break or manual pause
            if (scheduleStateRef.current === "LUNCH_BREAK" || feed.schedule?.tv_announcements_paused) return;
            if (category && data.category !== category) return;
            if (hospitalId && data.hospital_id && data.hospital_id !== hospitalId) return;
            if (departmentId && data.department_id && data.department_id !== departmentId) return;
            if (branchId && data.bank_branch_id && data.bank_branch_id !== branchId) return;

            const statusKind = String(data.status || "CALLED").toUpperCase();
            const eid = data.event_id || `${data.token_id}:${data.event}:${statusKind}:${data.token_number}`;
            if (seenEventsRef.current.has(eid)) return;
            seenEventsRef.current.add(eid);

            const isStatusAnn = ["SERVING", "COMPLETED", "CANCELLED"].includes(statusKind);
            const text = isStatusAnn
              ? buildStatusAnnouncementText(data, statusKind, langRef.current)
              : buildAnnouncementText(data, langRef.current);
            const entry = {
              id: eid,
              token_number: data.token_number,
              status: statusKind,
              dept: data.department_or_service || "",
              counter: data.counter_label || "",
              text,
              time: new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }),
            };
            setLatestAnnouncement(entry);
            setAnnouncementHistory((prev) => [entry, ...prev].slice(0, 8));

            setFlash(true);
            setTimeout(() => setFlash(false), 3500);
            if (audioRef.current) {
              if (isStatusAnn) {
                announceStatusChange(data, statusKind, langRef.current, volumeRef.current);
              } else {
                announceToken(data, langRef.current, volumeRef.current);
              }
            }
          }
        } catch {
          loadFeed();
        }
      };
    };

    connect();
    return () => {
      alive = false;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [loadFeed, category, hospitalId, departmentId, branchId]);

  const applyFilter = (nextCat, nextHosp, nextDept, nextBranch) => {
    setCategory(nextCat);
    setHospitalId(nextHosp);
    setDepartmentId(nextDept);
    setBranchId(nextBranch);
    const sp = {};
    if (nextCat) sp.category = nextCat;
    if (nextHosp) sp.hospital = nextHosp;
    if (nextDept) sp.department = nextDept;
    if (nextBranch) sp.bank_branch = nextBranch;
    setSearchParams(sp);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const current = feed.current;
  const nextTok = feed.next_token;
  const isHospitalView = category === "HOSPITAL";
  const isBankView = category === "BANK";

  const selectedCentreLabel =
    current?.centre_name ||
    hospitals.find((h) => h.id === hospitalId)?.name ||
    (() => {
      const br = branches.find((b) => b.id === branchId);
      return br
        ? `${br.bank_name} — ${br.name}`
        : isHospitalView
          ? "Hospital Live Queue Display"
          : isBankView
            ? "Bank Live Queue Display"
            : "SmartQueue Live TV Display";
    })();

  const statusColor = (status) => {
    if (status === "SERVING") return "bg-success";
    if (status === "CALLED") return "bg-primary";
    if (status === "ARRIVED") return "bg-info text-dark";
    if (status === "WAITING") return "bg-secondary";
    if (status === "SKIPPED") return "bg-danger";
    return "bg-dark";
  };

  return (
    <div
      className="min-vh-100 d-flex flex-column"
      style={{ background: "#f1f5f9", color: "#0f172a" }}
    >
      {/* Top SmartQueue Header */}
      <header
        className="px-4 py-3 text-white shadow-sm d-flex flex-wrap justify-content-between align-items-center gap-3"
        style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 60%, #1d4ed8 100%)" }}
      >
        <div>
          <div className="d-flex align-items-center gap-2">
            <span className="badge bg-warning text-dark fw-bold">
              <i className="bi bi-tv me-1" /> LIVE TV
            </span>
            <h3 className="fw-bold mb-0">{selectedCentreLabel}</h3>
          </div>
          <div className="small text-light opacity-75 mt-1">
            {current?.department_or_service || "View-Only Waiting Area Queue Board · Automatic Voice Announcements"}
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="btn-group btn-group-sm">
            <Link to="/tv-display" className={`btn ${!category ? "btn-light fw-semibold" : "btn-outline-light"}`} onClick={() => applyFilter("", "", "", "")}>
              All
            </Link>
            <Link to="/tv-display/hospitals" className={`btn ${isHospitalView ? "btn-light fw-semibold" : "btn-outline-light"}`} onClick={() => applyFilter("HOSPITAL", "", "", "")}>
              Hospitals
            </Link>
            <Link to="/tv-display/banks" className={`btn ${isBankView ? "btn-light fw-semibold" : "btn-outline-light"}`} onClick={() => applyFilter("BANK", "", "", "")}>
              Banks
            </Link>
          </div>

          {!isBankView && (
            <select
              className="form-select form-select-sm w-auto"
              value={hospitalId}
              onChange={(e) => applyFilter("HOSPITAL", e.target.value, "", "")}
            >
              <option value="">All Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          )}

          {hospitalId && departments.length > 0 && (
            <select
              className="form-select form-select-sm w-auto"
              value={departmentId}
              onChange={(e) => applyFilter("HOSPITAL", hospitalId, e.target.value, "")}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          )}

          {!isHospitalView && (
            <select
              className="form-select form-select-sm w-auto"
              value={branchId}
              onChange={(e) => applyFilter("BANK", "", "", e.target.value)}
            >
              <option value="">All Bank Branches</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>{br.bank_name} — {br.name}</option>
              ))}
            </select>
          )}

          <select
            className="form-select form-select-sm w-auto"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            title="Voice Language"
          >
            <option value="en">English</option>
            <option value="te">తెలుగు (Telugu)</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>

          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            title={`Volume: ${Math.round(volume * 100)}%`}
            style={{ width: 64 }}
          />

          <button
            type="button"
            className={`btn btn-sm ${audioEnabled ? "btn-success" : "btn-outline-light"}`}
            onClick={() => {
              unlockAudio();
              setAudioUnlocked(true);
              setAudioEnabled((v) => !v);
            }}
          >
            <i className={`bi ${audioEnabled ? "bi-volume-up-fill" : "bi-volume-mute-fill"}`} />
          </button>

          {!audioUnlocked && (
            <button
              type="button"
              className="btn btn-sm btn-warning fw-semibold"
              onClick={() => {
                unlockAudio();
                setAudioUnlocked(true);
                setAudioEnabled(true);
                if (feed.schedule?.state === "LUNCH_BREAK") {
                  announceSchedule("LUNCH_BREAK", lang, volume);
                } else if (current) {
                  announceToken(current, lang, volume);
                }
              }}
              title="Click once to enable browser TV voice audio"
            >
              <i className="bi bi-broadcast me-1" /> Activate Voice
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm btn-warning fw-semibold"
            disabled={!current && feed.schedule?.state !== "LUNCH_BREAK"}
            onClick={() => {
              unlockAudio();
              setAudioUnlocked(true);
              if (feed.schedule?.state === "LUNCH_BREAK") {
                announceSchedule("LUNCH_BREAK", lang, volume);
              } else if (current) {
                announceToken(current, lang, volume);
              }
            }}
            title="Announce Again"
          >
            <i className="bi bi-megaphone-fill me-1" /> Repeat
          </button>

          <button type="button" className="btn btn-sm btn-outline-light" onClick={toggleFullscreen} title="Fullscreen">
            <i className="bi bi-arrows-fullscreen" />
          </button>
          <Link to="/" className="btn btn-sm btn-outline-light">Home</Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="container-fluid p-4 flex-grow-1">
        {feed.schedule?.state === "LUNCH_BREAK" ? (
          <div className="sq-card p-4 p-md-5 text-center mx-auto my-3 border-warning border-2" style={{ maxWidth: 880 }}>
            <img
              src={isBankView ? "/tv/bank-lunch.svg" : isHospitalView ? "/tv/hospital-lunch.svg" : "/tv/lunch.jpg"}
              alt={isBankView ? "Bank Lunch Break" : "Hospital Lunch Break"}
              className="img-fluid rounded-4 shadow-sm mb-3"
              style={{ maxHeight: 360, width: "100%", objectFit: "cover" }}
            />
            <h1 className="display-5 fw-bold text-warning mb-2">
              <i className="bi bi-cup-hot-fill me-2" />
              {isBankView ? "Bank Lunch Break" : isHospitalView ? "Hospital OPD Lunch Break" : "Lunch Break"}
            </h1>
            <p className="fs-5 text-muted mb-3">
              {isBankView
                ? "Attention please, the bank is on lunch break from 12:30 PM to 1:30 PM. Thank you for your patience."
                : isHospitalView
                  ? "Attention please, the hospital outpatient department is on lunch break from 12:30 PM to 1:30 PM."
                  : feed.schedule.message}
            </p>
            <span className="badge bg-warning text-dark fs-6 px-3 py-2">
              {feed.waiting.length} Waiting Token(s) Safely Preserved · Resumes at 1:30 PM IST
            </span>
          </div>
        ) : feed.schedule?.state === "DINNER_BREAK" ? (
          <div className="sq-card p-4 p-md-5 text-center mx-auto my-3 border-warning border-2" style={{ maxWidth: 880 }}>
            <img
              src="/tv/dinner.jpg"
              alt="Night Dinner Time"
              className="img-fluid rounded-4 shadow-sm mb-3"
              style={{ maxHeight: 320, width: "100%", objectFit: "cover" }}
            />
            <h1 className="display-4 fw-bold text-warning mb-2">
              <i className="bi bi-moon-stars-fill me-2" />Night Dinner Time
            </h1>
            <p className="fs-5 text-muted mb-3">{feed.schedule.message}</p>
            <span className="badge bg-warning text-dark fs-6 px-3 py-2">
              7:30 PM – 8:30 PM IST · {feed.waiting.length} Waiting Token(s) Safely Preserved
            </span>
          </div>
        ) : feed.schedule?.state === "SERVICE_CLOSED" ? (
          <div className="sq-card p-4 p-md-5 text-center mx-auto my-3 border-danger border-2" style={{ maxWidth: 880 }}>
            <img
              src={isBankView ? "/tv/bank-closed.svg" : isHospitalView ? "/tv/hospital-closed.svg" : "/tv/closed.svg"}
              alt={isBankView ? "Bank Closed" : "Hospital OPD Closed"}
              className="img-fluid rounded-4 shadow-sm mb-3"
              style={{ maxHeight: 360, width: "100%", objectFit: "cover" }}
            />
            <h1 className="display-5 fw-bold text-danger mb-2">
              <i className="bi bi-door-closed-fill me-2" />
              {isBankView ? "Bank Closed (6:00 PM IST)" : isHospitalView ? "Hospital OPD Closed (9:30 PM IST)" : (feed.schedule.label || "Service Closed")}
            </h1>
            <p className="fs-5 text-muted mb-0">
              {isBankView
                ? "Attention please, the bank is now closed for the day. Thank you for visiting."
                : isHospitalView
                  ? "Attention please, the hospital outpatient department is now closed for the day. Emergency hospital services remain open 24/7."
                  : feed.schedule.message}
            </p>
          </div>
        ) : (
          <div className="row g-4">
            {showResumedBanner && (
              <div className="col-12">
                <img
                  src="/tv/services-resumed.svg"
                  alt="Services Resumed"
                  className="img-fluid rounded-4 shadow-sm w-100"
                  style={{ maxHeight: 160, objectFit: "cover" }}
                />
              </div>
            )}
            {/* Left: Giant Current & Next Token Cards */}
            <div className="col-lg-5 d-flex flex-column gap-4">
              <div
                className="sq-card p-4 text-center flex-grow-1 d-flex flex-column justify-content-center"
                style={{
                  borderWidth: flash ? 4 : 2,
                  borderColor: flash ? "#2563eb" : "#bfdbfe",
                  background: flash ? "#eff6ff" : "#ffffff",
                  transition: "all 0.25s ease",
                }}
              >
                <div className="mb-2 d-flex justify-content-center">
                  <img
                    src="/tv/open.jpg"
                    alt="Service Open Digital Token"
                    className="rounded-3 shadow-sm border"
                    style={{ maxHeight: 110, objectFit: "cover" }}
                  />
                </div>
                <div className="text-uppercase fw-bold text-primary fs-5 mb-2">
                  {flash ? "🔔 NOW CALLING" : "CURRENT TOKEN / NOW SERVING"}
                </div>
                {current ? (
                  <>
                    <div
                      className="fw-bold tabular-nums text-primary"
                      style={{ fontSize: "clamp(4rem, 9vw, 7.5rem)", lineHeight: 1 }}
                    >
                      {current.token_number}
                    </div>
                    <div className="mt-2">
                      <span className={`badge fs-6 px-3 py-2 ${statusColor(current.status)}`}>
                        {current.status}
                      </span>
                    </div>
                    <div className="mt-3 fs-4 fw-bold text-dark">
                      {current.customer_name || "Customer"}
                    </div>
                    <div className="fs-5 text-secondary mt-1">
                      <i className="bi bi-arrow-right-circle-fill text-success me-2" />
                      <strong>{current.counter_label}</strong>
                    </div>
                    <div className="small text-muted mt-1">
                      {current.centre_name} · {current.department_or_service}
                    </div>
                  </>
                ) : (
                  <div className="py-5 text-muted fs-4">Waiting for next token call...</div>
                )}
              </div>

              <div className="sq-card p-4 text-center border-warning border-2 bg-warning bg-opacity-10">
                <div className="text-uppercase fw-bold text-dark small mb-1">NEXT TOKEN</div>
                {nextTok ? (
                  <div className="d-flex justify-content-center align-items-center gap-3">
                    <span className="display-5 fw-bold tabular-nums text-dark">{nextTok.token_number}</span>
                    <div className="text-start small">
                      <div className="fw-bold">{nextTok.customer_name}</div>
                      <div className="text-muted">{nextTok.department_or_service}</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-muted fw-semibold">No waiting tokens</div>
                )}
              </div>
            </div>

            {/* Right: Waiting Queue Table + Completed / Skipped */}
            <div className="col-lg-7 d-flex flex-column gap-4">
              <div className="sq-card p-4 flex-grow-1">
                <h5 className="fw-bold mb-3 text-primary">
                  <i className="bi bi-list-ol me-2" />
                  Live Queue Board ({feed.waiting.length} Waiting)
                </h5>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Token</th>
                        <th>{isBankView ? "Service" : "Department / Service"}</th>
                        <th>{isBankView ? "Counter" : "Doctor / Counter"}</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...(feed.now_serving || []), ...(feed.now_calling || []), ...(feed.waiting || [])].length === 0 ? (
                        <tr>
                          <td colSpan={4} className="text-center text-muted py-4">
                            No active tokens in this queue today.
                          </td>
                        </tr>
                      ) : (
                        [...(feed.now_serving || []), ...(feed.now_calling || []), ...(feed.waiting || [])].map((t, i) => (
                          <tr key={t.id} className={t.status === "SERVING" ? "table-success" : t.status === "CALLED" ? "table-primary" : i === 0 ? "table-warning" : ""}>
                            <td className="fw-bold fs-5 tabular-nums">{t.token_number}</td>
                            <td>{t.department_or_service}</td>
                            <td>{t.counter_label}</td>
                            <td>
                              <span className={`badge ${statusColor(t.status)}`}>
                                {t.id === nextTok?.id && t.status === "WAITING" ? "NEXT" : t.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="row g-3">
                <div className="col-md-6">
                  <div className="sq-card p-3 h-100">
                    <h6 className="fw-bold text-success mb-2">
                      <i className="bi bi-check2-circle me-1" />Completed ({(feed.completed || []).length})
                    </h6>
                    <div className="d-flex flex-wrap gap-1">
                      {(feed.completed || []).length === 0 ? (
                        <span className="small text-muted">None yet</span>
                      ) : (
                        feed.completed.map((t) => (
                          <span key={t.id} className="badge bg-success fs-6 px-2 py-1">{t.token_number}</span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="sq-card p-3 h-100">
                    <h6 className="fw-bold text-danger mb-2">
                      <i className="bi bi-skip-forward me-1" />Skipped ({(feed.skipped || []).length})
                    </h6>
                    <div className="d-flex flex-wrap gap-1">
                      {(feed.skipped || []).length === 0 ? (
                        <span className="small text-muted">None</span>
                      ) : (
                        feed.skipped.map((t) => (
                          <span key={t.id} className="badge bg-danger fs-6 px-2 py-1">{t.token_number}</span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="row g-3 mt-1">
                <div className="col-12">
                  <div className="sq-card p-3">
                    <h6 className="fw-bold text-primary mb-2">
                      <i className="bi bi-megaphone-fill me-1" />Latest Announcement &amp; History
                    </h6>
                    {latestAnnouncement ? (
                      <div className="alert alert-primary py-2 px-3 small mb-2">
                        <strong className="me-2">{latestAnnouncement.token_number}</strong>
                        <span>{latestAnnouncement.text}</span>
                        <span className="text-muted ms-2">({latestAnnouncement.time})</span>
                      </div>
                    ) : (
                      <div className="small text-muted mb-2">Waiting for the next live announcement...</div>
                    )}
                    {announcementHistory.length > 0 && (
                      <div className="d-flex flex-wrap gap-2">
                        {announcementHistory.map((h) => (
                          <span key={h.id} className="badge bg-light text-dark border small">
                            {h.token_number} · {h.dept || h.counter} ({h.time})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Scrolling Ticker & IST Footer */}
      <footer className="px-4 py-2 bg-dark text-light d-flex flex-wrap justify-content-between align-items-center gap-2 small">
        <span>
          <i className={`bi bi-circle-fill me-1 ${wsConnected ? "text-success" : "text-warning"}`} />
          {wsConnected ? "Live WebSocket Connected (View-Only Display)" : "Reconnecting..."}
        </span>
        <span className="text-warning fw-medium">
          Please keep your digital QR token ready when your number is announced.
        </span>
        <span className="tabular-nums fw-bold text-white">
          {feed.schedule?.display_date_ist || now.toLocaleDateString()} ·{" "}
          {now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
        </span>
      </footer>
    </div>
  );
}
