import React from "react";
import { Link } from "react-router-dom";
import { PublicLayout } from "../layouts/PublicLayout";

export function HomePage() {
  return (
    <PublicLayout>
      <section className="sq-hero py-5">
        <div className="container py-4 text-center">
          <span className="badge bg-light text-primary rounded-pill px-3 py-2 mb-3 fw-semibold">
            Real-Time Digital Token Allocation Platform
          </span>
          <h1 className="display-5 fw-bold mb-3">
            Smart Queue Management System<br />for Hospitals &amp; Banks
          </h1>
          <p className="lead text-light opacity-75 mx-auto mb-4" style={{ maxWidth: 680 }}>
            Skip long physical lines. Book digital queue tokens online with QR verification,
            track your live queue position via WebSockets, and get real-time waiting estimates.
          </p>
          <div className="d-flex flex-wrap justify-content-center gap-3">
            <Link to="/register" className="btn btn-light btn-lg fw-semibold text-primary px-4">
              Create Free Account
            </Link>
            <Link to="/book" className="btn btn-outline-light btn-lg px-4">
              Book Digital Token
            </Link>
          </div>
        </div>
      </section>

      <section id="services" className="container py-5">
        <div className="text-center mb-4">
          <h2 className="fw-bold">Choose Your Service Category</h2>
          <p className="text-muted">Dedicated digital token booking exclusively for Hospitals and Banks</p>
        </div>
        <div className="row g-4 justify-content-center">
          <div className="col-md-6 col-lg-5">
            <div className="sq-card sq-service-card p-4 h-100 text-center">
              <div
                className="rounded-circle bg-primary bg-opacity-10 text-primary mx-auto d-flex align-items-center justify-content-center mb-3"
                style={{ width: 80, height: 80, fontSize: "2.2rem" }}
              >
                <i className="bi bi-hospital-fill" />
              </div>
              <h3 className="fw-bold mb-2">Hospitals</h3>
              <p className="text-muted small mb-3">
                Government, Private, Multi-speciality, General Hospitals &amp; Clinics across
                Cardiology, General Medicine, Dermatology, Orthopaedics, Paediatrics, Neurology, Dental, ENT &amp; Gynaecology.
              </p>
              <Link to="/book?category=HOSPITAL" className="btn btn-primary w-100 fw-semibold">
                Book Hospital Token (H001...)
              </Link>
            </div>
          </div>

          <div className="col-md-6 col-lg-5">
            <div className="sq-card sq-service-card p-4 h-100 text-center">
              <div
                className="rounded-circle bg-primary bg-opacity-10 text-primary mx-auto d-flex align-items-center justify-content-center mb-3"
                style={{ width: 80, height: 80, fontSize: "2.2rem" }}
              >
                <i className="bi bi-bank2" />
              </div>
              <h3 className="fw-bold mb-2">Banks</h3>
              <p className="text-muted small mb-3">
                Public Sector, Private &amp; Cooperative Bank branches for Account Opening Enquiry,
                Cash Deposit/Withdrawal, Passbook Update, Cheque, ATM, Loan Enquiry &amp; Customer Support.
              </p>
              <Link to="/book?category=BANK" className="btn btn-primary w-100 fw-semibold">
                Book Bank Token (B001...)
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="bg-white border-top border-bottom py-5">
        <div className="container">
          <div className="row g-4 text-center">
            {[
              ["bi-ticket-perforated-fill", "Instant Digital Tokens", "Sequential daily token numbers (H001, B001) generated atomically."],
              ["bi-qr-code-scan", "QR Code Verification", "Unique signed QR code on every downloadable & printable receipt."],
              ["bi-broadcast", "WebSocket Live Tracking", "Automatic updates for serving token, people ahead & waiting time."],
              ["bi-shield-check", "5-Role Access Control", "Separate portals for Customer, Staff, Hospital Admin, Bank Admin & Super Admin."],
            ].map(([icon, title, desc]) => (
              <div className="col-sm-6 col-lg-3" key={title}>
                <i className={`bi ${icon} text-primary fs-1`} />
                <h6 className="fw-bold mt-2">{title}</h6>
                <p className="text-muted small mb-0">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="container py-5 text-center">
        <h3 className="fw-bold mb-2">Contact &amp; Support</h3>
        <p className="text-muted mb-3">
          Smart Queue Management System — Final Year B.Tech CSE Project
        </p>
        <div className="d-flex flex-wrap justify-content-center gap-4 small text-muted">
          <span><i className="bi bi-envelope me-1 text-primary" /> support@smartqueue.in</span>
          <span><i className="bi bi-telephone me-1 text-primary" /> +91 98480 00000</span>
          <span><i className="bi bi-geo-alt me-1 text-primary" /> Hyderabad, Telangana, India</span>
        </div>
      </section>
    </PublicLayout>
  );
}
