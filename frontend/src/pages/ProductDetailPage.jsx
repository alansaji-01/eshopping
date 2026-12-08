import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, ShoppingCart, PackageCheck, Store } from 'lucide-react';
import api, { formatINR, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

export default function ProductDetailPage({ onToast }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { wishlistProductIds, addToCart, toggleWishlist } = useStore();

  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/products/${id}`)
      .then((res) => setProduct(res.data.product))
      .catch((err) => setError(getErrorMessage(err, 'Product not found')))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-slate-500">Loading product...</div>;
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
          <ArrowLeft className="h-4 w-4" />
          Back to catalog
        </Link>
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
          {error || 'Product not found'}
        </div>
      </div>
    );
  }

  const isWishlisted = wishlistProductIds.has(product.id);
  const outOfStock = product.stock <= 0;

  const handleAddToCart = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setAdding(true);
    try {
      await addToCart(product.id, quantity);
      onToast?.(`Added ${quantity} x "${product.name}" to cart`, 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not add to cart'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const added = await toggleWishlist(product.id);
      onToast?.(added ? 'Added to wishlist' : 'Removed from wishlist', 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not update wishlist'), 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Shop
      </Link>

      <div className="mt-6 grid grid-cols-1 gap-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-2 md:p-8">
        <div className="overflow-hidden rounded-2xl bg-slate-100">
          <img
            src={product.image_url}
            alt={product.name}
            className="h-full max-h-[440px] w-full object-cover"
          />
        </div>

        <div className="flex flex-col">
          <span className="inline-flex w-fit rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {product.category}
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {product.name}
          </h1>

          <div className="mt-3 flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Store className="h-4 w-4 text-slate-400" />
              Seller: <strong className="text-slate-700">{product.seller_name || 'Verified Seller'}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <PackageCheck className="h-4 w-4 text-emerald-500" />
              {outOfStock ? 'Out of stock' : `${product.stock} units available`}
            </span>
          </div>

          <p className="mt-5 text-3xl font-extrabold text-slate-900">{formatINR(product.price)}</p>

          <p className="mt-4 leading-relaxed text-sm text-slate-600">{product.description}</p>

          <div className="mt-auto pt-8">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  -
                </button>
                <span className="w-10 text-center text-sm font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, product.stock), q + 1))}
                  className="px-3.5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock || adding}
                onClick={handleAddToCart}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>{adding ? 'Adding...' : outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
              </button>

              <button
                type="button"
                onClick={handleWishlist}
                className={`flex items-center justify-center rounded-xl border px-4 py-3 text-sm font-semibold transition cursor-pointer ${
                  isWishlisted
                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
