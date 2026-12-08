import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, CheckCircle2, Clock } from 'lucide-react';
import api, { formatINR, getErrorMessage } from '../api/client';

const STATUS_BADGE = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  processing: 'bg-sky-50 text-sky-700 border-sky-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  delivered: 'bg-teal-50 text-teal-700 border-teal-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/orders/my')
      .then((res) => setOrders(res.data.orders || []))
      .catch((err) => setError(getErrorMessage(err, 'Failed to load orders')))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Order History</h1>
          <p className="text-sm text-slate-500">Track your verified Razorpay purchases and statuses</p>
        </div>
        <Link to="/" className="text-sm font-semibold text-indigo-600 hover:underline">
          Back to Storefront
        </Link>
      </div>

      {loading ? (
        <div className="mt-8 text-sm text-slate-500">Loading your orders...</div>
      ) : error ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {error}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-12 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-800">No orders yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Once you complete checkout, your verified orders will appear here.
          </p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => (
            <div
              key={order.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-5">
                  <div>
                    <span className="text-slate-400">ORDER #</span>
                    <span className="font-bold text-slate-800">{order.id}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">DATE </span>
                    <span className="font-semibold text-slate-700">
                      {new Date(order.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">PAYMENT ID </span>
                    <span className="font-mono text-slate-600">
                      {order.razorpay_payment_id || order.razorpay_order_id}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold capitalize ${
                      STATUS_BADGE[order.status] || STATUS_BADGE.pending
                    }`}
                  >
                    {order.payment_status === 'verified' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    {order.status}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">
                    {formatINR(order.total_amount)}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 px-5">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.product_image}
                        alt={item.product_name}
                        className="h-14 w-14 rounded-xl object-cover bg-slate-100"
                      />
                      <div>
                        <p className="text-sm font-bold text-slate-900">{item.product_name}</p>
                        <p className="text-xs text-slate-500">
                          {formatINR(item.unit_price)} × {item.quantity}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatINR(item.line_total)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-100 bg-slate-50/40 px-5 py-2.5 text-xs text-slate-500">
                Shipping to: <span className="font-medium text-slate-700">{order.shipping_address}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
