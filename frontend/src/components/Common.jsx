import React from "react";

export function StatusBadge({ status }) {
  const cls = `badge rounded-pill px-3 py-1 fw-semibold sq-status-${(status || "waiting").toLowerCase()}`;
  return <span className={cls}>{status}</span>;
}

export function StatCard({ title, value, icon, color = "primary", onClick }) {
  return (
    <div
      className={`sq-card p-3 h-100 d-flex align-items-center justify-content-between ${onClick ? "sq-stat-clickable" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div>
        <div className="small text-muted fw-medium">{title}</div>
        <div className="fs-3 fw-bold tabular-nums mt-1">{value}</div>
        {onClick && (
          <div className="text-primary fw-semibold mt-1" style={{ fontSize: "0.72rem" }}>
            View details <i className="bi bi-arrow-right" />
          </div>
        )}
      </div>
      <div
        className={`rounded-3 d-flex align-items-center justify-content-center bg-${color} bg-opacity-10 text-${color}`}
        style={{ width: 46, height: 46, fontSize: "1.35rem" }}
      >
        <i className={`bi ${icon}`} />
      </div>
    </div>
  );
}

export function TokenReceiptModal({ token, onClose }) {
  if (!token) return null;
  const place =
    token.category === "HOSPITAL"
      ? token.hospital_name
      : `${token.bank_name} — ${token.branch_name}`;
  const detail =
    token.category === "HOSPITAL"
      ? `${token.department_name || ""}${token.doctor_name ? ` (${token.doctor_name})` : ""}`
      : `${token.bank_service_name || ""}${token.counter_name ? ` — ${token.counter_name}` : ""}`;

  return (
    <div
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{ background: "rgba(15,23,42,0.6)", zIndex: 1080 }}
    >
      <div className="sq-card bg-white p-4" style={{ maxWidth: 460, width: "100%" }}>
        <div className="d-flex justify-content-between align-items-center mb-3 no-print">
          <h5 className="fw-bold mb-0">Digital Token Receipt</h5>
          <button className="btn-close" onClick={onClose} />
        </div>
        <div className="text-center border rounded-3 p-3 bg-light">
          <div className="small text-primary fw-bold text-uppercase mb-1">
            {token.category === "HOSPITAL" ? "Hospital Queue Token" : "Bank Queue Token"}
          </div>
          <div className="display-5 fw-bold text-dark tabular-nums">{token.token_number}</div>
          <div className="small text-muted font-monospace mb-2">{token.token_reference}</div>
          <StatusBadge status={token.status} />
          {token.qr_ref?.qr_image_base64 && (
            <div className="my-3">
              <img
                src={token.qr_ref.qr_image_base64}
                alt="QR Code"
                className="border rounded bg-white p-2"
                style={{ width: 160, height: 160 }}
              />
            </div>
          )}
          <div className="text-start small border-top pt-2 mt-2">
            <div><strong>Customer:</strong> {token.customer_name}</div>
            <div><strong>Centre:</strong> {place}</div>
            <div><strong>Service / Dept:</strong> {detail}</div>
            <div><strong>Date:</strong> {token.booking_date}</div>
            <div><strong>Time Slot:</strong> {token.booking_time_slot}</div>
            <div>
              <strong>Est. Wait:</strong> {token.queue_detail?.estimated_wait_minutes ?? 0} mins
            </div>
          </div>
        </div>
        <div className="d-flex gap-2 mt-3 no-print">
          <button className="btn btn-primary flex-grow-1" onClick={() => window.print()}>
            <i className="bi bi-printer me-1" /> Print / Save PDF
          </button>
          <button className="btn btn-outline-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
