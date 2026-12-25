import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { ThemeProvider } from "./context/ThemeContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/Layout/AppLayout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Invoices from "./pages/Invoices";
import Inventory from "./pages/Inventory";
import ProductSales from "./pages/ProductSales";
// L-2 FIX: Removed dead CustomerSales import (route redirects to CustomerProductSales)
import CustomerProductSales from "./pages/CustomerProductSales";
import Customers from "./pages/Customers";
import GstReturns from "./pages/GstReturns";
import Ledger from "./pages/Ledger"; // L-1 FIX: Import previously missing Ledger page
import CustomerServices from "./pages/CustomerServices";
import Settings from "./pages/Settings";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              {/* Pages that open forms are mounted at `<path>/*`: on mobile their
                  dialogs become sub-routes (/customers/new, /invoices/:id/edit, ...)
                  rendered by the same page, so the list underneath stays put. */}
              <Route path="/login" element={<Login />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route index element={<Dashboard />} />
                  <Route path="invoices/*" element={<Invoices />} />
                  <Route path="inventory/*" element={<Inventory />} />
                  <Route path="product-sales" element={<ProductSales />} />
                  <Route
                    path="customer-sales"
                    element={<Navigate to="/customer-product-sales" replace />}
                  />
                  <Route path="customer-product-sales" element={<CustomerProductSales />} />
                  <Route
                    path="purchases"
                    element={<Navigate to="/invoices?type=purchase" replace />}
                  />
                  <Route path="customers/*" element={<Customers />} />
                  <Route path="gst-returns" element={<GstReturns />} />
                  <Route path="customer-services/*" element={<CustomerServices />} />
                  <Route path="settings/*" element={<Settings />} />
                  <Route path="ledger" element={<Ledger />} /> {/* L-1 FIX: Register Ledger route */}
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
