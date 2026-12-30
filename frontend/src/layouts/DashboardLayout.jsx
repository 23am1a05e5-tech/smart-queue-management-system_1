import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const MENUS = {
  CUSTOMER: [
    { to: "/customer/dashboard", label: "My Dashboard", icon: "bi-speedometer2" },
    { to: "/book", label: "Book Digital Token", icon: "bi-ticket-perforated" },
    { to: "/book?category=HOSPITAL", label: "Hospitals", icon: "bi-hospital" },
    { to: "/book?category=BANK", label: "Banks", icon: "bi-bank" },
    { to: "/tv-display", label: "Live Queue TV", icon: "bi-tv" },
  ],
  STAFF: [
    { section: "Hospital Staff" },
    { to: "/staff/hospital", label: "Hospital Queue Console & QR", icon: "bi-hospital" },
    { to: "/tv-display/hospitals", label: "Hospital Live TV Display", icon: "bi-tv" },
    { section: "Bank Staff" },
    { to: "/staff/bank", label: "Bank Queue Console & QR", icon: "bi-bank" },
    { to: "/tv-display/banks", label: "Bank Live TV Display", icon: "bi-tv" },
  ],
  HOSPITAL_ADMIN: [
    { to: "/hospital-admin/dashboard", label: "Hospital Admin", icon: "bi-hospital" },
    { section: "Location Management" },
    { to: "/admin/locations/cities", label: "Cities", icon: "bi-geo-alt" },
    { to: "/admin/locations/areas", label: "Areas / Localities", icon: "bi-pin-map" },
    { section: "Operations" },
    { to: "/staff/dashboard", label: "Queue & QR Console", icon: "bi-qr-code-scan" },
    { to: "/tv-display", label: "Live TV Display", icon: "bi-tv" },
  ],
  BANK_ADMIN: [
    { to: "/bank-admin/dashboard", label: "Bank Admin", icon: "bi-bank" },
    { section: "Location Management" },
    { to: "/admin/locations/cities", label: "Cities", icon: "bi-geo-alt" },
    { to: "/admin/locations/areas", label: "Areas / Localities", icon: "bi-pin-map" },
    { section: "Operations" },
    { to: "/bank-admin/services", label: "Banking Services", icon: "bi-list-check" },
    { to: "/staff/dashboard", label: "Queue & QR Console", icon: "bi-qr-code-scan" },
    { to: "/tv-display", label: "Live TV Display", icon: "bi-tv" },
  ],
  SUPER_ADMIN: [
    { to: "/super-admin/dashboard", label: "Super Admin", icon: "bi-shield-lock" },
    { section: "Location Management" },
    { to: "/admin/locations/cities", label: "Cities", icon: "bi-geo-alt" },
    { to: "/admin/locations/areas", label: "Areas / Localities", icon: "bi-pin-map" },
    { section: "Hospital Management" },
    { to: "/hospital-admin/hospitals", label: "Hospitals", icon: "bi-hospital" },
    { to: "/hospital-admin/departments", label: "Departments", icon: "bi-diagram-3" },
    { to: "/hospital-admin/doctors", label: "Doctors", icon: "bi-person-heart" },
    { to: "/hospital-admin/tokens", label: "Hospital Tokens", icon: "bi-ticket-perforated" },
    { section: "Bank Management" },
    { to: "/bank-admin/banks", label: "Banks", icon: "bi-bank" },
    { to: "/bank-admin/branches", label: "Branches", icon: "bi-building" },
    { to: "/bank-admin/counters", label: "Counters", icon: "bi-window" },
    { to: "/bank-admin/services", label: "Banking Services", icon: "bi-list-check" },
    { to: "/bank-admin/tokens", label: "Bank Tokens", icon: "bi-ticket-detailed" },
    { section: "Operations" },
    { to: "/staff/dashboard", label: "Queue & QR Console", icon: "bi-qr-code-scan" },
    { to: "/tv-display", label: "Live TV Display", icon: "bi-tv" },
  ],
};

export function DashboardLayout({ title, children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const items = MENUS[user?.role] || MENUS.CUSTOMER;

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div>
      <aside className="sq-sidebar p-3">
        <Link to="/" className="text-white text-decoration-none fw-bold fs-5 d-flex align-items-center gap-2 mb-4 px-2">
          <span className="badge bg-primary p-2"><i className="bi bi-layers-fill" /></span>
          SmartQueue
        </Link>
        <div className="d-flex flex-column gap-1 flex-grow-1 overflow-auto">
          {items.map((it, idx) =>
            it.section ? (
              <div
                key={`sec-${idx}`}
                className="text-uppercase text-secondary fw-semibold px-2 pt-3 pb-1"
                style={{ fontSize: "0.68rem", letterSpacing: "0.06em" }}
              >
                {it.section}
              </div>
            ) : (
              <Link
                key={it.to}
                to={it.to}
                className={`sq-sidebar-link ${location.pathname === it.to.split("?")[0] ? "active" : ""}`}
              >
                <i className={`bi ${it.icon}`} />
                {it.label}
              </Link>
            )
          )}
        </div>
        <div className="border-top border-secondary pt-3 mt-3 px-2">
          <div className="small fw-semibold text-white">{user?.full_name}</div>
          <div className="small text-secondary mb-2">{user?.role?.replace("_", " ")}</div>
          <button className="btn btn-outline-light btn-sm w-100" onClick={handleLogout}>
            <i className="bi bi-box-arrow-right me-1" /> Logout
          </button>
        </div>
      </aside>
      <div className="sq-main">
        <header className="bg-white border-bottom px-4 py-3 d-flex justify-content-between align-items-center no-print">
          <h4 className="fw-bold mb-0">{title}</h4>
          <span className="badge bg-primary bg-opacity-10 text-primary">
            <i className="bi bi-broadcast me-1" /> Live Queue Connected
          </span>
        </header>
        <main className="p-4 flex-grow-1">{children}</main>
      </div>
    </div>
  );
}
