import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2, ShieldCheck, CreditCard } from 'lucide-react';
import api, { formatINR, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

export default function CartPage({ onToast }) {
  const { user } = useAuth();
  const { cart, updateCartQuantity, removeFromCart, clearCartState } = useStore();
  const navigate = useNavigate();

  const [shippingAddress, setShippingAddress] = useState(
    '221B MG Road, Indiranagar, Bengaluru, Karnataka 560038'
  );
  const [checkingOut, setCheckingOut] = useState(false);

  const handleQuantity = async (productId, nextQty) => {
    try {
      await updateCartQuantity(productId, nextQty);
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not update quantity'), 'error');
    }
  };

  const handleRemove = async (productId) => {
    try {
      await removeFromCart(productId);
      onToast?.('Removed item from cart', 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Could not remove item'), 'error');
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!shippingAddress.trim() || shippingAddress.trim().length < 5) {
      onToast?.('Please enter a valid shipping address', 'error');
      return;
    }

    if (!window.Razorpay) {
      onToast?.('Razorpay Checkout SDK failed to load. Please refresh the page.', 'error');
      return;
    }

    setCheckingOut(true);
    try {
      const orderRes = await api.post('/payments/create-order');
      const { razorpayOrderId, amount, currency, keyId } = orderRes.data;

      const options = {
        key: keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount,
        currency,
        name: 'AuraMart',
        description: 'Test Mode E-Commerce Order',
        order_id: razorpayOrderId,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
        },
        theme: {
          color: '#4f46e5',
        },
        handler: async (response) => {
          try {
            await api.post('/payments/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              shippingAddress: shippingAddress.trim(),
            });
            clearCartState();
            onToast?.('Payment verified! Your order has been placed.', 'success');
            navigate('/orders');
          } catch (verifyErr) {
            onToast?.(
              getErrorMessage(verifyErr, 'Payment verification failed on server'),
              'error'
            );
          } finally {
            setCheckingOut(false);
          }
        },
        modal: {
          ondismiss: () => {
            setCheckingOut(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (failureRes) => {
        onToast?.(
          failureRes?.error?.description || 'Payment failed in Razorpay checkout.',
          'error'
        );
        setCheckingOut(false);
      });
      rzp.open();
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Failed to initiate Razorpay checkout'), 'error');
      setCheckingOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Shopping Cart</h1>
          <p className="text-sm text-slate-500">
            {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} in your bag
          </p>
        </div>
        <Link to="/" className="text-sm font-semibold text-indigo-600 hover:underline">
          Continue Shopping
        </Link>
      </div>

      {cart.items.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-12 text-center">
          <ShoppingCart className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-800">Your cart is empty</h2>
          <p className="mt-1 text-sm text-slate-500">
            Add products from the storefront to proceed to Razorpay checkout.
          </p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Browse Storefront
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {cart.items.map((item) => (
              <div
                key={item.product_id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
              >
                <img
                  src={item.product.image_url}
                  alt={item.product.name}
                  className="h-24 w-24 shrink-0 rounded-xl object-cover bg-slate-100"
                />

                <div className="flex-1">
                  <span className="text-xs font-semibold text-indigo-600">
                    {item.product.category}
                  </span>
                  <Link
                    to={`/products/${item.product_id}`}
                    className="block text-base font-bold text-slate-900 hover:text-indigo-600"
                  >
                    {item.product.name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    Unit price: {formatINR(item.product.price)} • {item.product.stock} in stock
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex items-center rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleQuantity(item.product_id, item.quantity - 1)}
                      className="px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={item.quantity >= item.product.stock}
                      onClick={() => handleQuantity(item.product_id, item.quantity + 1)}
                      className="px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  <div className="w-24 text-right font-extrabold text-slate-900">
                    {formatINR(item.line_total)}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemove(item.product_id)}
                    title="Remove item"
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleCheckout}
            className="h-fit rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-4"
          >
            <h2 className="text-lg font-extrabold text-slate-900">Order Summary</h2>

            <div className="mt-4 space-y-2 border-b border-slate-100 pb-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal ({cart.itemCount} items)</span>
                <span className="font-semibold text-slate-900">{formatINR(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Shipping</span>
                <span className="font-semibold text-emerald-600">Free</span>
              </div>
            </div>

            <div className="mt-4 flex justify-between text-base font-extrabold text-slate-900">
              <span>Total</span>
              <span>{formatINR(cart.subtotal)}</span>
            </div>

            <div className="mt-5">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Shipping Address
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Enter full delivery address..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={checkingOut}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              <span>{checkingOut ? 'Opening Razorpay...' : 'Pay with Razorpay (Test Mode)'}</span>
            </button>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>HMAC-SHA256 verified on backend before order creation</span>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
