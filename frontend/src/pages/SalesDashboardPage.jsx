import { useCallback, useEffect, useState } from 'react';
import { PlusCircle, Pencil, Trash2, Package, ShoppingBag } from 'lucide-react';
import api, { formatINR, getErrorMessage } from '../api/client';

export default function SalesDashboardPage({
  refreshSignal,
  onOpenAddProduct,
  onOpenEditProduct,
  onToast,
}) {
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, orderRes] = await Promise.all([
        api.get('/products/mine'),
        api.get('/orders/sales'),
      ]);
      setProducts(prodRes.data.products || []);
      setOrders(orderRes.data.orders || []);
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Failed to load seller dashboard'), 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`Delete "${product.name}"?`)) return;
    try {
      await api.delete(`/products/${product.id}`);
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      onToast?.(`Deleted "${product.name}"`, 'success');
    } catch (err) {
      onToast?.(getErrorMessage(err, 'Failed to delete product'), 'error');
    }
  };

  const totalRevenue = orders.reduce((sum, o) => sum + Number(o.seller_total || 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Sales Person Dashboard</h1>
          <p className="text-sm text-slate-500">
            Manage only your own product listings and track orders containing your items
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddProduct}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 cursor-pointer"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            My Products
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{products.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Orders With My Products
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{orders.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            My Sales Revenue
          </p>
          <p className="mt-2 text-2xl font-extrabold text-emerald-600">
            {formatINR(totalRevenue)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold cursor-pointer ${
            tab === 'products'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShoppingBag className="h-4 w-4" />
          <span>My Products ({products.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold cursor-pointer ${
            tab === 'orders'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Package className="h-4 w-4" />
          <span>Orders ({orders.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="mt-8 text-sm text-slate-500">Loading seller data...</div>
      ) : tab === 'products' ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {products.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              You have not added any products yet. Click &ldquo;Add Product&rdquo; to create your first listing.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Stock</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((product) => (
                    <tr key={product.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-11 w-11 rounded-lg object-cover bg-slate-100"
                          />
                          <div>
                            <p className="font-semibold text-slate-900">{product.name}</p>
                            <p className="line-clamp-1 max-w-xs text-xs text-slate-400">
                              {product.description}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{product.category}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatINR(product.price)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{product.stock}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenEditProduct(product)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
                            title="Edit product"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(product)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="Delete product"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No orders contain your products yet.
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
                  <div>
                    <span className="font-bold text-slate-900">Order #{order.id}</span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span className="text-slate-600">
                      Buyer: {order.buyer_name} ({order.buyer_email})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold capitalize text-slate-700">
                      {order.status}
                    </span>
                    <span className="text-sm font-extrabold text-emerald-700">
                      Your items: {formatINR(order.seller_total)}
                    </span>
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.product_image}
                          alt={item.product_name}
                          className="h-10 w-10 rounded-lg object-cover bg-slate-100"
                        />
                        <span className="font-medium text-slate-800">
                          {item.product_name} × {item.quantity}
                        </span>
                      </div>
                      <span className="font-semibold text-slate-900">
                        {formatINR(item.line_total)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
