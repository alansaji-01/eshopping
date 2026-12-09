import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Heart,
  ShoppingCart,
  PlusCircle,
  LayoutDashboard,
  ShieldCheck,
  Package,
  LogOut,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

const ROLE_BADGE_STYLES = {
  admin: 'bg-purple-100 text-purple-800 border-purple-200',
  sales: 'bg-amber-100 text-amber-800 border-amber-200',
  user: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

const ROLE_LABELS = {
  admin: 'Admin',
  sales: 'Sales Person',
  user: 'User',
};

export default function Navbar({ onOpenAddProduct }) {
  const { user, logout } = useAuth();
  const { cart, wishlist } = useStore();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <div>
            <span className="text-lg font-extrabold tracking-tight">AuraMart</span>
            <span className="hidden text-xs font-medium text-slate-500 sm:block">
              Curated Marketplace
            </span>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1 sm:gap-2">
          <NavLink to="/" className={navLinkClass} end>
            Shop
          </NavLink>

          {user && (user.role === 'admin' || user.role === 'sales') && (
            <button
              type="button"
              onClick={onOpenAddProduct}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 cursor-pointer"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Add Product</span>
            </button>
          )}

          {user && user.role === 'sales' && (
            <NavLink to="/sales" className={navLinkClass}>
              <LayoutDashboard className="h-4 w-4" />
              <span>Seller Hub</span>
            </NavLink>
          )}

          {user && user.role === 'admin' && (
            <NavLink to="/admin" className={navLinkClass}>
              <ShieldCheck className="h-4 w-4" />
              <span>Admin Console</span>
            </NavLink>
          )}

          {user && (
            <>
              <NavLink to="/orders" className={navLinkClass}>
                <Package className="h-4 w-4" />
                <span className="hidden md:inline">Orders</span>
              </NavLink>

              <NavLink to="/profile" className={navLinkClass}>
                <span>Profile</span>
              </NavLink>

              <NavLink to="/wishlist" className={navLinkClass}>
                <div className="relative">
                  <Heart className="h-4 w-4" />
                  {wishlist.length > 0 && (
                    <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                      {wishlist.length}
                    </span>
                  )}
                </div>
                <span className="hidden md:inline">Wishlist</span>
              </NavLink>

              <NavLink to="/cart" className={navLinkClass}>
                <div className="relative">
                  <ShoppingCart className="h-4 w-4" />
                  {cart.itemCount > 0 && (
                    <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                      {cart.itemCount}
                    </span>
                  )}
                </div>
                <span className="hidden md:inline">Cart</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <div className="flex items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-slate-900 leading-tight">{user.name}</p>
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    ROLE_BADGE_STYLES[user.role] || ROLE_BADGE_STYLES.user
                  }`}
                >
                  {ROLE_LABELS[user.role] || user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <LogIn className="h-4 w-4" />
                <span>Login</span>
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                <UserPlus className="h-4 w-4" />
                <span>Register</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
