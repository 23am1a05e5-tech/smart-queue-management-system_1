import React from "react";
import { Link } from "react-router-dom";
import { getRoleHome, useAuth } from "../context/AuthContext";

export function PublicLayout({ children }) {
  const { isAuthenticated, user, logout } = useAuth();
  return (
    <div className="min-vh-100 d-flex flex-column">
      <nav className="navbar navbar-expand-lg navbar-dark bg-dark shadow-sm sticky-top" style={{ backgroundColor: "#0f172a" }}>
        <div className="container">
          <Link className="navbar-brand fw-bold d-flex align-items-center gap-2" to="/">
            <span className="badge bg-primary p-2"><i className="bi bi-layers-fill" /></span>
            SmartQueue
          </Link>
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <Link to="/" className="nav-link text-light px-2">Home</Link>
            <Link to="/#services" className="nav-link text-light px-2">Services</Link>
            <Link to="/#about" className="nav-link text-light px-2">About</Link>
            <Link to="/#contact" className="nav-link text-light px-2">Contact</Link>
            <Link to="/tv-display" className="nav-link text-warning px-2 fw-semibold">
              <i className="bi bi-tv me-1" />Live TV
            </Link>
            {isAuthenticated ? (
              <>
                <Link to={getRoleHome(user.role)} className="btn btn-primary btn-sm">Dashboard</Link>
                <button className="btn btn-outline-light btn-sm" onClick={logout}>Logout</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline-light btn-sm">Customer Login</Link>
                <Link to="/staff/login" className="btn btn-outline-info btn-sm">Staff Login</Link>
                <Link to="/admin/login" className="btn btn-warning btn-sm fw-semibold">Admin Login</Link>
                <Link to="/register" className="btn btn-primary btn-sm">Register</Link>
              </>
            )}
          </div>
        </div>
      </nav>
      <main className="flex-grow-1">{children}</main>
      <footer className="bg-dark text-secondary py-3 text-center small mt-auto" style={{ backgroundColor: "#0f172a" }}>
        Smart Queue Management System — Hospitals &amp; Banks Digital Token Platform
      </footer>
    </div>
  );
}
