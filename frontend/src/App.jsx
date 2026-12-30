import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { HomePage } from "./pages/HomePage";
import { AdminLoginPage, CustomerLoginPage, ForgotPasswordPage, RegisterPage, StaffLoginPage } from "./pages/AuthPages";
import { BookTokenPage } from "./pages/BookTokenPage";
import { CustomerDashboard } from "./pages/CustomerDashboard";
import { StaffDashboard } from "./pages/StaffDashboard";
import { HospitalAdminDashboard } from "./pages/HospitalAdminDashboard";
import { BankAdminDashboard } from "./pages/BankAdminDashboard";
import { SuperAdminDashboard } from "./pages/SuperAdminDashboard";
import { LocationManagementPage } from "./pages/LocationManagementPage";
import { TVDisplayPage } from "./pages/TVDisplayPage";

function Protected({ roles, children }) {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return <div className="p-5 text-center">Loading SmartQueue...</div>;
  if (!isAuthenticated || !user?.role) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<CustomerLoginPage />} />
        <Route path="/user/login" element={<Navigate to="/login" replace />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/staff/login" element={<StaffLoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/book" element={<BookTokenPage />} />
        <Route path="/hospital" element={<Navigate to="/book?category=HOSPITAL" replace />} />
        <Route path="/bank" element={<Navigate to="/book?category=BANK" replace />} />
        <Route path="/tv" element={<Navigate to="/tv-display" replace />} />
        <Route path="/tv-display" element={<TVDisplayPage />} />
        <Route path="/tv-display/hospitals" element={<TVDisplayPage defaultCategory="HOSPITAL" />} />
        <Route path="/tv-display/banks" element={<TVDisplayPage defaultCategory="BANK" />} />

        <Route path="/customer/dashboard" element={<Protected roles={["CUSTOMER"]}><CustomerDashboard /></Protected>} />
        <Route path="/staff/dashboard" element={<Protected roles={["STAFF", "HOSPITAL_ADMIN", "BANK_ADMIN", "SUPER_ADMIN"]}><StaffDashboard /></Protected>} />
        <Route path="/staff/hospital" element={<Protected roles={["STAFF", "HOSPITAL_ADMIN", "SUPER_ADMIN"]}><StaffDashboard defaultCategory="HOSPITAL" /></Protected>} />
        <Route path="/staff/bank" element={<Protected roles={["STAFF", "BANK_ADMIN", "SUPER_ADMIN"]}><StaffDashboard defaultCategory="BANK" /></Protected>} />
        <Route path="/hospital-admin/dashboard" element={<Protected roles={["HOSPITAL_ADMIN", "SUPER_ADMIN"]}><HospitalAdminDashboard initialView="dashboard" /></Protected>} />
        <Route path="/hospital-admin/hospitals" element={<Protected roles={["HOSPITAL_ADMIN", "SUPER_ADMIN"]}><HospitalAdminDashboard initialView="hospitals" /></Protected>} />
        <Route path="/hospital-admin/departments" element={<Protected roles={["HOSPITAL_ADMIN", "SUPER_ADMIN"]}><HospitalAdminDashboard initialView="departments" /></Protected>} />
        <Route path="/hospital-admin/doctors" element={<Protected roles={["HOSPITAL_ADMIN", "SUPER_ADMIN"]}><HospitalAdminDashboard initialView="doctors" /></Protected>} />
        <Route path="/hospital-admin/tokens" element={<Protected roles={["HOSPITAL_ADMIN", "SUPER_ADMIN"]}><HospitalAdminDashboard initialView="tokens" /></Protected>} />
        <Route path="/bank-admin/dashboard" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="dashboard" /></Protected>} />
        <Route path="/bank-admin/banks" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="banks" /></Protected>} />
        <Route path="/bank-admin/branches" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="branches" /></Protected>} />
        <Route path="/bank-admin/counters" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="counters" /></Protected>} />
        <Route path="/bank-admin/services" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="services" /></Protected>} />
        <Route path="/bank-admin/tokens" element={<Protected roles={["BANK_ADMIN", "SUPER_ADMIN"]}><BankAdminDashboard initialView="tokens" /></Protected>} />
        <Route path="/super-admin/dashboard" element={<Protected roles={["SUPER_ADMIN"]}><SuperAdminDashboard /></Protected>} />
        <Route path="/admin/locations/cities" element={<Protected roles={["SUPER_ADMIN", "HOSPITAL_ADMIN", "BANK_ADMIN"]}><LocationManagementPage initialView="cities" /></Protected>} />
        <Route path="/admin/locations/areas" element={<Protected roles={["SUPER_ADMIN", "HOSPITAL_ADMIN", "BANK_ADMIN"]}><LocationManagementPage initialView="areas" /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
