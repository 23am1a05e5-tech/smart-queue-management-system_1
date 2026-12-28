import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getRoleHome, useAuth } from "../context/AuthContext";
import api, { getErrorMsg } from "../services/api";
import { PublicLayout } from "../layouts/PublicLayout";

function BaseLoginForm({ title, subtitle, endpoint, icon, accent = "primary" }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const user = await login(email.trim(), password, endpoint);
      if (!user || !user.role) {
        setError("Login succeeded, but account role could not be verified. Please try again.");
        return;
      }
      navigate(getRoleHome(user.role), { replace: true });
    } catch (err) {
      setError(getErrorMsg(err, "Login failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="container py-5">
        <div className="row justify-content-center">
          <div className="col-md-6 col-lg-5">
            <div className="sq-card p-4 p-md-5">
              <div className="text-center mb-4">
                <i className={`bi ${icon} text-${accent} fs-1`} />
                <h3 className="fw-bold mt-2 mb-1">{title}</h3>
                <p className="text-muted small mb-0">{subtitle}</p>
              </div>
              {location.state?.registered && (
                <div className="alert alert-success py-2 small">
                  Account created! Please sign in with your credentials.
                </div>
              )}
              {error && <div className="alert alert-danger py-2 small">{error}</div>}
              <form onSubmit={onSubmit}>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">Email Address</label>
                  <input type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">Password</label>
                  <input type="password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                <button className={`btn btn-${accent} w-100 fw-semibold py-2`} disabled={busy}>
                  {busy ? "Signing In..." : "Sign In"}
                </button>
              </form>
              <div className="text-center small mt-3">
                <Link to="/forgot-password" className="text-decoration-none">Forgot password?</Link>
                {" · "}
                <Link to="/register" className="text-decoration-none">Create customer account</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

export function CustomerLoginPage() {
  return (
    <BaseLoginForm
      title="Customer Login"
      subtitle="Book Hospital & Bank tokens and track live queues"
      endpoint="/auth/login/"
      icon="bi-person-circle"
    />
  );
}

export function AdminLoginPage() {
  return (
    <BaseLoginForm
      title="Admin Portal Login"
      subtitle="For Super Admin, Hospital Admin & Bank Admin"
      endpoint="/auth/admin-login/"
      icon="bi-shield-lock-fill"
      accent="primary"
    />
  );
}

export function StaffLoginPage() {
  return (
    <BaseLoginForm
      title="Staff Login"
      subtitle="Hospital department & Bank counter queue console"
      endpoint="/auth/staff-login/"
      icon="bi-person-badge-fill"
      accent="info"
    />
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "", password_confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (form.password !== form.password_confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/auth/register/", form);
      navigate("/login", { replace: true, state: { email: form.email, registered: true } });
    } catch (err) {
      setError(getErrorMsg(err, "Registration failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="container py-5">
        <div className="row justify-content-center">
          <div className="col-md-6 col-lg-5">
            <div className="sq-card p-4 p-md-5">
              <h3 className="fw-bold text-center mb-1">Customer Registration</h3>
              <p className="text-muted small text-center mb-4">Create your account to book Hospital &amp; Bank tokens</p>
              {error && <div className="alert alert-danger py-2 small">{error}</div>}
              <form onSubmit={onSubmit}>
                <input className="form-control mb-2" placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
                <input type="email" className="form-control mb-2" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                <input className="form-control mb-2" placeholder="Phone Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <input type="password" className="form-control mb-2" placeholder="Password (min 6 chars)" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
                <input type="password" className="form-control mb-3" placeholder="Confirm Password" minLength={6} value={form.password_confirm} onChange={(e) => setForm({ ...form, password_confirm: e.target.value })} required />
                <button className="btn btn-primary w-100 fw-semibold py-2" disabled={busy}>
                  {busy ? "Creating Account..." : "Register"}
                </button>
              </form>
              <div className="text-center small mt-3">
                Already have an account? <Link to="/login">Sign in</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [uid, setUid] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const requestReset = async (e) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      const { data } = await api.post("/auth/forgot-password/", { email });
      setMsg(data.message);
      if (data.reset_uid) setUid(data.reset_uid);
      if (data.reset_token) setToken(data.reset_token);
    } catch (e2) {
      setErr(getErrorMsg(e2));
    }
  };

  const confirmReset = async (e) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      const { data } = await api.post("/auth/reset-password/", { uid, token, new_password: newPassword });
      setMsg(data.message);
    } catch (e2) {
      setErr(getErrorMsg(e2));
    }
  };

  return (
    <PublicLayout>
      <div className="container py-5">
        <div className="row justify-content-center">
          <div className="col-md-6 col-lg-5">
            <div className="sq-card p-4">
              <h4 className="fw-bold mb-3">Reset Password</h4>
              {msg && <div className="alert alert-success py-2 small">{msg}</div>}
              {err && <div className="alert alert-danger py-2 small">{err}</div>}
              {!uid ? (
                <form onSubmit={requestReset}>
                  <input type="email" className="form-control mb-3" placeholder="Registered Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  <button className="btn btn-primary w-100">Generate Reset Token</button>
                </form>
              ) : (
                <form onSubmit={confirmReset}>
                  <input className="form-control mb-2" placeholder="UID" value={uid} onChange={(e) => setUid(e.target.value)} required />
                  <input className="form-control mb-2" placeholder="Reset Token" value={token} onChange={(e) => setToken(e.target.value)} required />
                  <input type="password" className="form-control mb-3" placeholder="New Password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
                  <button className="btn btn-success w-100">Update Password</button>
                </form>
              )}
              <div className="text-center small mt-3"><Link to="/login">Back to Login</Link></div>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
