import { useCallback, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider } from './context/StoreContext';
import Navbar from './components/Navbar';
import ProductFormModal from './components/ProductFormModal';
import ProtectedRoute from './components/ProtectedRoute';

import HomePage from './pages/HomePage';
import ProductDetailPage from './pages/ProductDetailPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import WishlistPage from './pages/WishlistPage';
import CartPage from './pages/CartPage';
import OrdersPage from './pages/OrdersPage';
import SalesDashboardPage from './pages/SalesDashboardPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import ProfilePage from './pages/ProfilePage';

function AppShell() {
  const [toast, setToast] = useState(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3500);
  }, []);

  const openAddProduct = () => {
    setEditingProduct(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (product) => {
    setEditingProduct(product);
    setProductModalOpen(true);
  };

  const handleProductSaved = (_product, isEditing) => {
    setRefreshSignal((s) => s + 1);
    showToast(isEditing ? 'Product updated successfully' : 'Product created successfully', 'success');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar onOpenAddProduct={openAddProduct} />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${
              toast.type === 'error' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <main className="flex-1">
        <Routes>
          <Route
            path="/"
            element={<HomePage refreshSignal={refreshSignal} onToast={showToast} />}
          />
          <Route
            path="/products/:id"
            element={<ProductDetailPage onToast={showToast} />}
          />
          <Route path="/login" element={<LoginPage onToast={showToast} />} />
          <Route path="/register" element={<RegisterPage onToast={showToast} />} />

          <Route
            path="/wishlist"
            element={
              <ProtectedRoute>
                <WishlistPage onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cart"
            element={
              <ProtectedRoute>
                <CartPage onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders"
            element={
              <ProtectedRoute>
                <OrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/sales"
            element={
              <ProtectedRoute allowedRoles={['sales', 'admin']}>
                <SalesDashboardPage
                  refreshSignal={refreshSignal}
                  onOpenAddProduct={openAddProduct}
                  onOpenEditProduct={openEditProduct}
                  onToast={showToast}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboardPage
                  refreshSignal={refreshSignal}
                  onOpenAddProduct={openAddProduct}
                  onOpenEditProduct={openEditProduct}
                  onToast={showToast}
                />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-400">
        AuraMart Role-Based E-Commerce Platform • Built with React, Express, Cloudinary & Razorpay Test Mode
      </footer>

      <ProductFormModal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        initialProduct={editingProduct}
        onSaved={handleProductSaved}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <StoreProvider>
          <AppShell />
        </StoreProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
