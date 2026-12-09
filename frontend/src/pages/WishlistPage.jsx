import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { formatINR, getErrorMessage } from '../api/client';
import { useStore } from '../context/StoreContext';

export default function WishlistPage({ onToast }) {
  const { wishlist, storeError, addToCart, toggleWishlist } = useStore();

  const handleMoveToCart = async (product) => {
    try {
      await addToCart(product.id, 1);
      await toggleWishlist(product.id);
      onToast?.(`Moved "${product.name}" to cart`, 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not move item to cart'), 'error');
    }
  };

  const handleRemove = async (product) => {
    try {
      await toggleWishlist(product.id);
      onToast?.(`Removed "${product.name}" from wishlist`, 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not remove item'), 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Your Wishlist</h1>
          <p className="text-sm text-slate-500">
            {wishlist.length} saved item{wishlist.length === 1 ? '' : 's'}
          </p>
        </div>
        <Link to="/" className="text-sm font-semibold text-indigo-600 hover:underline">
          Continue Shopping
        </Link>
      </div>

      {storeError && (
        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {storeError}
        </div>
      )}

      {wishlist.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-12 text-center">
          <Heart className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-800">Your wishlist is empty</h2>
          <p className="mt-1 text-sm text-slate-500">
            Tap the heart icon on any product to save it for later.
          </p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Explore Products
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {wishlist.map(({ product }) => (
            <div
              key={product.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <Link to={`/products/${product.id}`} className="aspect-[4/3] bg-slate-100">
                <img
                  src={product.image_url}
                  alt={product.name}
                  className="h-full w-full object-cover"
                />
              </Link>
              <div className="flex flex-1 flex-col p-4">
                <span className="text-xs font-semibold text-indigo-600">{product.category}</span>
                <Link
                  to={`/products/${product.id}`}
                  className="mt-1 font-bold text-slate-900 hover:text-indigo-600"
                >
                  {product.name}
                </Link>
                <p className="mt-1 text-lg font-extrabold text-slate-900">
                  {formatINR(product.price)}
                </p>

                <div className="mt-auto flex items-center gap-2 pt-4">
                  <button
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => handleMoveToCart(product)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50 cursor-pointer"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    <span>{product.stock <= 0 ? 'Out of Stock' : 'Move to Cart'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(product)}
                    title="Remove from wishlist"
                    className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
