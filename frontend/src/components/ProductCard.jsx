import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, ShoppingCart, Check } from 'lucide-react';
import { formatINR, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

export default function ProductCard({ product, onToast }) {
  const { user } = useAuth();
  const { wishlistProductIds, addToCart, toggleWishlist } = useStore();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const isWishlisted = wishlistProductIds.has(product.id);
  const outOfStock = product.stock <= 0;

  const handleAddToCart = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setAdding(true);
    try {
      await addToCart(product.id, 1);
      setAddedFeedback(true);
      onToast?.(`Added "${product.name}" to cart`, 'success');
      setTimeout(() => setAddedFeedback(false), 1200);
    } catch (error) {
      onToast?.(getErrorMessage(error, 'Could not add to cart'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleWishlist = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const added = await toggleWishlist(product.id);
      onToast?.(
        added ? `Saved "${product.name}" to wishlist` : `Removed "${product.name}" from wishlist`,
        'success'
      );
    } catch (error) {
      onToast?.(getErrorMessage(error, 'Wishlist update failed'), 'error');
    }
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
        <Link to={`/products/${product.id}`} className="block h-full w-full">
          <img
            src={product.image_url}
            alt={product.name}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            loading="lazy"
          />
        </Link>

        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-700 backdrop-blur">
          {product.category}
        </span>

        <button
          type="button"
          onClick={handleToggleWishlist}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border shadow-sm transition cursor-pointer ${
            isWishlisted
              ? 'border-rose-200 bg-rose-50 text-rose-600'
              : 'border-slate-200 bg-white/90 text-slate-500 hover:text-rose-600'
          }`}
        >
          <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/products/${product.id}`}
            className="line-clamp-1 text-base font-bold text-slate-900 hover:text-indigo-600"
          >
            {product.name}
          </Link>
        </div>

        <p className="mt-1 line-clamp-2 text-xs text-slate-500">{product.description}</p>

        <div className="mt-auto pt-4">
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-extrabold text-slate-900">
              {formatINR(product.price)}
            </span>
            <span
              className={`text-xs font-medium ${
                outOfStock ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {outOfStock ? 'Out of stock' : `${product.stock} in stock`}
            </span>
          </div>

          {product.seller_name && (
            <p className="mt-1 text-[11px] text-slate-400">Sold by {product.seller_name}</p>
          )}

          <button
            type="button"
            disabled={outOfStock || adding}
            onClick={handleAddToCart}
            className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
              addedFeedback
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-900 text-white hover:bg-indigo-600'
            }`}
          >
            {addedFeedback ? (
              <>
                <Check className="h-4 w-4" />
                <span>Added!</span>
              </>
            ) : (
              <>
                <ShoppingCart className="h-4 w-4" />
                <span>{adding ? 'Adding...' : outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
