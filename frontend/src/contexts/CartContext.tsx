import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useProducts } from '@/hooks/useProducts';
import { API_ENDPOINTS } from '@/config/api';
import { apiFetch, apiJson } from '@/lib/apiFetch';

export type Product = {
  id: string;
  name: string;
  category: 'incense' | 'ghee' | 'oil' | 'other';
  price: number;
  image: string;
  description: string;
  weight?: string;
  fragrance?: string;
  stock?: number;
  rating?: number;
  numReviews?: number;
};

export type CartItem = {
  product: Product;
  quantity: number;
};

type CartContextType = {
  items: CartItem[];
  addToCart: (product: Product, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  totalPrice: number;
  /** true once the saved cart has been merged with the account's cart on the server */
  isSynced: boolean;
};

const STORAGE_KEY = 'sawatsya-cart';
const MAX_QTY = 99;
const clampQty = (q: number, stock?: number) => {
  const n = Math.max(1, Math.min(MAX_QTY, Math.floor(Number.isFinite(q) ? q : 1)));
  return stock && stock > 0 ? Math.min(n, stock) : n;
};

const CartContext = createContext<CartContextType | undefined>(undefined);

// Read synchronously so the very first render already has the saved cart (no empty-cart flash,
// and nothing can overwrite the saved cart with an empty one before it is loaded).
function loadSavedCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((i) => i?.product?.id && Number.isFinite(i.quantity) && i.quantity > 0 && Number.isFinite(i.product.price));
  } catch {
    return [];
  }
}

export const CartProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [rawItems, setItems] = useState<CartItem[]>(loadSavedCart);
  const [isSynced, setIsSynced] = useState(false);
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { products, isLive } = useProducts();

  const hydratedFor = useRef<string | null>(null);
  const prevUserId = useRef<string | undefined>(undefined);
  const lastPushed = useRef<string>('');

  const catalog = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Always price from the current catalogue so a stale saved cart can never show wrong totals
  const items = useMemo(
    () => rawItems.map((i) => {
      const fresh = catalog.get(i.product.id);
      return fresh ? { ...i, product: fresh, quantity: clampQty(i.quantity, fresh.stock) } : i;
    }),
    [rawItems, catalog],
  );

  const totalItems = useMemo(() => items.reduce((n, i) => n + i.quantity, 0), [items]);
  const totalPrice = useMemo(() => items.reduce((sum, i) => sum + i.product.price * i.quantity, 0), [items]);

  // Persist locally on every change (including empty), never before the initial load above
  useEffect(() => {
    try {
      if (rawItems.length > 0) localStorage.setItem(STORAGE_KEY, JSON.stringify(rawItems));
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* storage full or blocked: cart still works in memory */ }
  }, [rawItems]);

  // Logging out clears the cart from this device so the next visitor does not inherit it
  const userId = user?.id;
  useEffect(() => {
    if (prevUserId.current && !userId && !authLoading) {
      setItems([]);
      hydratedFor.current = null;
      lastPushed.current = '';
      setIsSynced(false);
    }
    if (userId) prevUserId.current = userId;
  }, [userId, authLoading]);

  // On login / page reload: merge the account's saved cart with this device's cart
  useEffect(() => {
    if (!isAuthenticated || !userId || !isLive || hydratedFor.current === userId) return;
    let cancelled = false;
    (async () => {
      try {
        const { items: serverItems } = await apiJson<{ items: { productId: string; quantity: number }[] }>(API_ENDPOINTS.CART);
        if (cancelled) return;
        setItems((local) => {
          const merged = new Map(local.map((i) => [i.product.id, i]));
          for (const s of serverItems) {
            const product = catalog.get(s.productId);
            if (!product) continue; // product no longer exists
            const existing = merged.get(s.productId);
            merged.set(s.productId, { product, quantity: clampQty(Math.max(existing?.quantity ?? 0, s.quantity), product.stock) });
          }
          return [...merged.values()];
        });
        hydratedFor.current = userId;
        setIsSynced(true);
      } catch (err) {
        // Offline / server asleep: keep working locally, retry on the next change of auth state
        console.warn('Cart sync unavailable, using this device only:', err);
        hydratedFor.current = userId;
        setIsSynced(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated, userId, isLive, catalog]);

  // Push changes to the server (debounced), only after the merge above so nothing is overwritten
  useEffect(() => {
    if (!isAuthenticated || !userId || hydratedFor.current !== userId) return;
    const payload = JSON.stringify({ items: rawItems.map((i) => ({ productId: i.product.id, quantity: i.quantity })) });
    if (payload === lastPushed.current) return;
    const send = (keepalive = false) =>
      apiFetch(API_ENDPOINTS.CART, { method: 'PUT', body: payload, keepalive })
        .then((res) => { if (res.ok) lastPushed.current = payload; })
        .catch((err) => console.warn('Cart save failed, will retry on next change:', err));
    const t = setTimeout(() => { void send(); }, 500);
    const flush = () => { clearTimeout(t); void send(true); };
    window.addEventListener('pagehide', flush);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', flush); };
  }, [rawItems, isAuthenticated, userId, isSynced]);

  const addToCart = useCallback((product: Product, quantity: number) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) => (i.product.id === product.id ? { ...i, product, quantity: clampQty(i.quantity + quantity, product.stock) } : i));
      }
      return [...prev, { product, quantity: clampQty(quantity, product.stock) }];
    });
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    if (quantity < 1) {
      setItems((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setItems((prev) => prev.map((i) => (i.product.id === productId ? { ...i, quantity: clampQty(quantity, i.product.stock) } : i)));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({ items, addToCart, removeFromCart, updateQuantity, clearCart, totalItems, totalPrice, isSynced }),
    [items, addToCart, removeFromCart, updateQuantity, clearCart, totalItems, totalPrice, isSynced],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
