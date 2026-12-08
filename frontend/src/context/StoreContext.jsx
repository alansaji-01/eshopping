import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from './AuthContext';

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const { user } = useAuth();
  const [cart, setCart] = useState({ items: [], itemCount: 0, subtotal: 0 });
  const [wishlist, setWishlist] = useState([]);
  const [loadingStore, setLoadingStore] = useState(false);

  const refreshStore = useCallback(async () => {
    if (!user) {
      setCart({ items: [], itemCount: 0, subtotal: 0 });
      setWishlist([]);
      return;
    }
    setLoadingStore(true);
    try {
      const [cartRes, wishlistRes] = await Promise.all([api.get('/cart'), api.get('/wishlist')]);
      setCart(cartRes.data);
      setWishlist(wishlistRes.data.items || []);
    } catch {
      // Handled gracefully if session expires
    } finally {
      setLoadingStore(false);
    }
  }, [user]);

  useEffect(() => {
    refreshStore();
  }, [refreshStore]);

  const wishlistProductIds = useMemo(
    () => new Set(wishlist.map((item) => item.product_id)),
    [wishlist]
  );

  const addToCart = async (productId, quantity = 1) => {
    const res = await api.post('/cart', { productId, quantity });
    setCart(res.data);
    return res.data;
  };

  const updateCartQuantity = async (productId, quantity) => {
    const res = await api.patch(`/cart/${productId}`, { quantity });
    setCart(res.data);
    return res.data;
  };

  const removeFromCart = async (productId) => {
    const res = await api.delete(`/cart/${productId}`);
    setCart(res.data);
    return res.data;
  };

  const clearCartState = () => {
    setCart({ items: [], itemCount: 0, subtotal: 0 });
  };

  const toggleWishlist = async (productId) => {
    if (wishlistProductIds.has(productId)) {
      await api.delete(`/wishlist/${productId}`);
      setWishlist((prev) => prev.filter((item) => item.product_id !== productId));
      return false;
    }
    const res = await api.post('/wishlist', { productId });
    setWishlist(res.data.items || []);
    return true;
  };

  return (
    <StoreContext.Provider
      value={{
        cart,
        wishlist,
        wishlistProductIds,
        loadingStore,
        refreshStore,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCartState,
        toggleWishlist,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
