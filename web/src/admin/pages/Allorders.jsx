import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useStore } from "../../hooks/useStore";
import { orderService } from "../../services/orderService";
import { isRevenueOrder, formatCustomerOrderCount, getOrderCustomerKey, isCountableCustomerOrder } from "../../utils/orderUtils";
import { supabase } from "../../lib/supabase";
import Toast from "../../components/Toast";
import ExportOrdersModal from "../components/ExportOrdersModal";
import { useAdmin } from "../../hooks/useAdmin";
import { getTodayISTStr, getPresetDates, generateOrdersCsv, downloadCsvFile } from "../../utils/exportUtils";
import "./Allorders.css";

const STATUS_STYLE = {
  "Order Placed": { bg: "#E0F2FE", color: "#0369A1" },
  Pending: { bg: "#FFF4E5", color: "#D97706" },
  Paid: { bg: "#FEF9C3", color: "#A16207" },
  Shipped: { bg: "#EFF6FF", color: "#2563EB" },
  Delivered: { bg: "#F0FDF4", color: "#16A34A" },
  Confirmed: { bg: "#F5F3FF", color: "#7C3AED" },
  Return: { bg: "#FEF2F2", color: "#DC2626" },
  Returned: { bg: "#FEF2F2", color: "#DC2626" },
  Cancelled: { bg: "#FEF2F2", color: "#DC2626" },
  Refunded: { bg: "#ECFDF5", color: "#047857" },
  "Refund Completed": { bg: "#ECFDF5", color: "#047857" },
  "Partially Refunded": { bg: "#FEF3C7", color: "#B45309" },
  "Refund Failed": { bg: "#FEF2F2", color: "#DC2626" },
  "Out for Delivery": { bg: "#FFEDD5", color: "#C2410C" },
  "Out of Delivery": { bg: "#FFEDD5", color: "#C2410C" },
};

export const getEffectiveOrderStatus = (o) => {
  if (!o) return "Pending";
  const s = (o.status || "").trim();
  const norm = s.toLowerCase();
  if (["cancelled", "canceled", "delivered", "refund completed", "refunded"].includes(norm)) {
    return s;
  }
  if (norm !== "shipped" && (Boolean(o.manual_awb || o.waybill || o.shipped_at) || (o.delivery_status || "").toLowerCase() === "shipped")) {
    return "Shipped";
  }
  return s || "Pending";
};

const PAYMENT_STYLE = {
  Paid: { bg: "#F0FDF4", color: "#16A34A" },
  COD: { bg: "#FFF4E5", color: "#D97706" },
};

const CATEGORIES = ["All Category", "Necklaces", "Earrings", "Rings", "Bracelets"];
const STATUSES = ["All Status", "To Pack / Needs Action", "Paid", "Order Placed", "Confirmed", "Shipped", "Delivered", "Refunded", "Partially Refunded", "Refund Failed", "Cancelled", "Returned"];
const INITIAL_VISIBLE = 10;
const LOAD_MORE_COUNT = 20;

const DATE_PRESETS = [
  { key: "all_time", label: "All Time" },
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "last_30_days", label: "Last 30 Days" },
  { key: "this_month", label: "This Month" },
  { key: "custom", label: "Custom Range" },
];

const calculatePresetDates = (preset) => {
  const todayStr = getTodayISTStr();
  const [y, m, d] = todayStr.split("-").map(Number);

  if (preset === "today") {
    return { from: todayStr, to: todayStr };
  }
  if (preset === "yesterday") {
    const target = new Date(Date.UTC(y, m - 1, d - 1));
    const yStr = target.toISOString().split("T")[0];
    return { from: yStr, to: yStr };
  }
  return getPresetDates(preset);
};

/* ── Icons ── */
const CalendarIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const ChevronDownIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const FilterIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="8" y1="12" x2="16" y2="12" />
    <line x1="11" y1="18" x2="13" y2="18" />
  </svg>
);

const EnvelopeClosedIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);

const EnvelopeOpenIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z" />
    <path d="m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10" />
  </svg>
);

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const SearchIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#bbb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

const EmptyBoxIcon = () => (
  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#ccc" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
    <line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);

const SpinnerIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#aaa" strokeWidth="2.5" strokeLinecap="round">
    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83">
      <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite" />
    </path>
  </svg>
);

/* ── Skeleton row ── */
const SkeletonRow = () => (
  <tr className="ao__skeleton-row">
    <td><div className="ao__skeleton" style={{ width: 14, height: 14, borderRadius: 3 }} /></td>
    <td><div className="ao__skeleton" style={{ width: 90 }} /></td>
    <td><div className="ao__skeleton" style={{ width: 110 }} /></td>
    <td className="ao__col-items"><div className="ao__skeleton" style={{ width: 24 }} /></td>
    <td><div className="ao__skeleton" style={{ width: 60 }} /></td>
    <td className="ao__col-payment"><div className="ao__skeleton" style={{ width: 48, borderRadius: 20 }} /></td>
    <td><div className="ao__skeleton" style={{ width: 70, borderRadius: 20 }} /></td>
    <td><div className="ao__skeleton" style={{ width: 48, borderRadius: 6 }} /></td>
  </tr>
);

/* ── Dropdown ── */
const FilterDropdown = ({ value, options, onChange }) => {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [open]);

  return (
    <div className="ao__dd" ref={dropdownRef}>
      <button className="ao__dd-btn" onClick={() => setOpen((o) => !o)}>
        <span>{value}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div className="ao__dd-menu">
          {options.map((opt) => (
            <div
              key={opt}
              className={`ao__dd-item${value === opt ? " ao__dd-item--active" : ""}`}
              onClick={() => {
                onChange(opt);
                setOpen(false);
              }}
            >
              {opt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ── Main Component ── */
const AllOrders = ({
  orders = [],
  allOrders = [],
  searchedOrders = [],
  searchingOrders = false,
  onSearchDb,
  products = [],
  loading,
  loadingMoreOrders = false,
  hasMoreOrders = false,
  totalOrdersCount = 0,
  onLoadMore,
  error = null,
  onViewDetail,
}) => {
  const [category, setCategory] = useState("All Category");
  const [status, setStatus] = useState("All Status");
  const [paymentFilter, setPaymentFilter] = useState("All Payment");
  const [readFilter, setReadFilter] = useState("all"); // "all" | "unread"
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [datePreset, setDatePreset] = useState("all_time");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [activeTab, setActiveTab] = useState("all");
  const loadMoreRef = useRef(null);

  const markOrdersRead = useStore((state) => state.markOrdersRead);
  const fetchNewOrdersCount = useStore((state) => state.fetchNewOrdersCount);
  const newOrdersCount = useStore((state) => state.newOrdersCount);

  const [reconciling, setReconciling] = useState(false);
  const [showReconcileModal, setShowReconcileModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [missingPayments, setMissingPayments] = useState([]);

  const { isAdmin: adminHookStatus } = useAdmin();
  const storeIsAdmin = useStore((state) => state.isAdmin);
  const isAdmin = storeIsAdmin || adminHookStatus;

  const statsSource = allOrders.length > 0 ? allOrders : orders;

  const hasActiveDateFilter = datePreset !== "all_time" || !!startDate || !!endDate;
  const hasActiveFilters =
    category !== "All Category" ||
    status !== "All Status" ||
    paymentFilter !== "All Payment" ||
    readFilter !== "all" ||
    search.trim() !== "" ||
    hasActiveDateFilter;

  const toPackCount = useMemo(() => {
    return statsSource.filter((o) => {
      const s = getEffectiveOrderStatus(o).toLowerCase().trim();
      return !o.is_packed && !["cancelled", "canceled", "delivered", "refund completed", "refunded", "shipped"].includes(s);
    }).length;
  }, [statsSource]);

  const [toast, setToast] = useState({ message: "", type: "" });
  const showToast = (message, type = "info") => {
    setToast({ message: "", type: "" });
    setTimeout(() => setToast({ message, type }), 10);
  };

  const categoryOptions = useMemo(() => {
    const staticCats = ["All Category", "Necklaces", "Earrings", "Rings", "Bracelets", "Bangles"];
    const unique = new Set([
      ...staticCats,
      ...products
        .map((p) => p.category)
        .filter((c) => c && typeof c === "string" && c.trim() !== "")
    ]);
    return Array.from(unique);
  }, [products]);

  const PAYMENT_OPTIONS = ["All Payment", "Paid", "COD"];

  useEffect(() => {
    if (!onSearchDb) return;
    const trimmed = search.trim();
    if (!trimmed) {
      onSearchDb("");
      return;
    }
    const timer = setTimeout(() => {
      onSearchDb(trimmed);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, onSearchDb]);

  const baseOrders = useMemo(() => {
    if (!hasActiveFilters && activeTab === "all") return orders;
    const map = new Map();
    statsSource.forEach((o) => map.set(o.id, o));
    searchedOrders.forEach((o) => {
      const existing = map.get(o.id);
      map.set(o.id, existing ? { ...existing, ...o } : o);
    });
    orders.forEach((o) => {
      const existing = map.get(o.id);
      map.set(o.id, existing ? { ...existing, ...o } : o);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.order_date || 0).getTime() - new Date(a.order_date || 0).getTime()
    );
  }, [orders, statsSource, searchedOrders, hasActiveFilters, activeTab]);

  /* ── Derived lists ── */
  const displayOrders = activeTab === "return"
    ? baseOrders.filter((o) => o.type?.toLowerCase() === "return")
    : baseOrders;

  const filtered = displayOrders.filter((o) => {
    const matchCategory = (() => {
      if (category === "All Category") return true;
      const baseItemName = o.item_name?.split(" + ")[0] || "";
      const product = products.find((p) => p.name?.toLowerCase() === baseItemName.toLowerCase());
      const categoryName = product?.category || "Uncategorized";
      return categoryName.toLowerCase() === category.toLowerCase();
    })();

    const matchStatus = (() => {
      const eff = getEffectiveOrderStatus(o);
      if (status === "All Status") return true;
      if (status === "To Pack / Needs Action") {
        const s = eff.toLowerCase().trim();
        return !["shipped", "delivered", "cancelled", "canceled", "returned", "return", "refund completed", "refunded"].includes(s);
      }
      if (status.toLowerCase() === "returned") {
        return eff.toLowerCase() === "return" || eff.toLowerCase() === "returned";
      }
      return eff.toLowerCase() === status.toLowerCase();
    })();

    const matchPayment = (() => {
      if (paymentFilter === "All Payment") return true;
      return o.payment?.toUpperCase() === paymentFilter.toUpperCase();
    })();

    const cleanSearch = search.trim().replace(/^#/, "").toLowerCase();
    const matchSearch =
      !cleanSearch ||
      (o.id || "").toLowerCase().includes(cleanSearch) ||
      (o.customer?.name || "").toLowerCase().includes(cleanSearch) ||
      (o.customer?.email || "").toLowerCase().includes(cleanSearch) ||
      (o.customer?.phone || "").toLowerCase().includes(cleanSearch) ||
      (o.item_name || "").toLowerCase().includes(cleanSearch) ||
      (o.waybill || "").toLowerCase().includes(cleanSearch) ||
      (o.razorpay_order_id || "").toLowerCase().includes(cleanSearch) ||
      (o.razorpay_payment_id || "").toLowerCase().includes(cleanSearch);

    const matchRead = (() => {
      if (readFilter === "unread") return o.admin_read === false;
      if (readFilter === "to_pack") {
        const s = getEffectiveOrderStatus(o).toLowerCase().trim();
        return !o.is_packed && !["cancelled", "canceled", "delivered", "refund completed", "refunded", "shipped"].includes(s);
      }
      return true;
    })();

    const matchDate = (() => {
      if (!startDate && !endDate) return true;
      const rawDate = o.order_date || o.created_at || o.date;
      if (!rawDate) return false;
      const orderTime = new Date(rawDate).getTime();
      if (isNaN(orderTime)) return false;

      if (startDate) {
        const start = new Date(`${startDate}T00:00:00+05:30`).getTime();
        if (orderTime < start) return false;
      }
      if (endDate) {
        const end = new Date(`${endDate}T23:59:59.999+05:30`).getTime();
        if (orderTime > end) return false;
      }
      return true;
    })();

    return matchCategory && matchStatus && matchPayment && matchSearch && matchRead && matchDate;
  });

  const handleFindMissingPayments = async () => {
    if (reconciling) return;
    setReconciling(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("razorpay", {
        body: { action: "reconcile_payments", days: 7 },
      });

      if (fnError) {
        let msg = fnError.message;
        if (fnError.context && typeof fnError.context.json === "function") {
          try {
            const errJson = await fnError.context.json();
            if (errJson?.error) msg = errJson.error;
          } catch (_) { }
        }
        throw new Error(msg || "Failed to reconcile payments");
      }

      const list = data?.missingPayments || [];
      setMissingPayments(list);
      setShowReconcileModal(true);
      if (list.length === 0) {
        showToast("No missing paid orders found in the last 7 days.", "success");
      } else {
        showToast(`Found ${list.length} paid Razorpay payment(s) without orders.`, "warning");
      }
    } catch (err) {
      console.error("Reconciliation error:", err);
      showToast(err.message || "Error checking Razorpay payments", "error");
    } finally {
      setReconciling(false);
    }
  };

  const isFilteredView = hasActiveFilters || activeTab !== "all";
  const visibleOrders = filtered.slice(0, visibleCount);
  const hasMore = isFilteredView
    ? visibleCount < filtered.length
    : visibleCount < filtered.length || hasMoreOrders;
  const isLoadingBatchRef = useRef(false);

  useEffect(() => {
    if (!loadingMoreOrders) {
      isLoadingBatchRef.current = false;
    }
  }, [visibleCount, filtered.length, loadingMoreOrders]);

  useEffect(() => {
    if (loading || loadingMoreOrders || searchingOrders || !hasMore) return;

    const checkAndLoadMore = () => {
      if (isLoadingBatchRef.current) return;
      const node = loadMoreRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 160) {
        isLoadingBatchRef.current = true;
        setVisibleCount((prev) => prev + LOAD_MORE_COUNT);
        if (!isFilteredView && hasMoreOrders && visibleCount + LOAD_MORE_COUNT > filtered.length) {
          onLoadMore?.(LOAD_MORE_COUNT);
        }
      }
    };

    window.addEventListener("scroll", checkAndLoadMore, { passive: true, capture: true });
    window.addEventListener("wheel", checkAndLoadMore, { passive: true });
    window.addEventListener("touchmove", checkAndLoadMore, { passive: true });

    return () => {
      window.removeEventListener("scroll", checkAndLoadMore, { capture: true });
      window.removeEventListener("wheel", checkAndLoadMore);
      window.removeEventListener("touchmove", checkAndLoadMore);
    };
  }, [loading, loadingMoreOrders, searchingOrders, hasMore, isFilteredView, hasMoreOrders, visibleCount, filtered.length, onLoadMore]);

  const count = (s) => {
    if (s.toLowerCase() === "return" || s.toLowerCase() === "returned") {
      return statsSource.filter((o) => {
        const eff = getEffectiveOrderStatus(o).toLowerCase();
        return eff === "return" || eff === "returned";
      }).length;
    }
    return statsSource.filter((o) => getEffectiveOrderStatus(o).toLowerCase() === s.toLowerCase()).length;
  };

  /* ── Selection ── */
  const toggleRow = (id) =>
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const allChecked = visibleOrders.length > 0 && visibleOrders.every((o) => selected.includes(o.id));

  const toggleAll = () =>
    setSelected(allChecked
      ? selected.filter((id) => !visibleOrders.find((o) => o.id === id))
      : [...new Set([...selected, ...visibleOrders.map((o) => o.id)])]);

  /* ── Stats helpers ── */
  const revenue = statsSource
    .filter(isRevenueOrder)
    .reduce((s, o) => s + Number(o.total_price || 0), 0);

  const fmtRevenue = (v) => {
    if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
    if (v >= 1000) return `₹${(v / 1000).toFixed(1)}K`;
    return `₹${v.toLocaleString('en-IN')}`;
  };

  /* ── Precomputed fallback order count map (single O(N) pass, no per-row filtering) ── */
  const fallbackCountMap = useMemo(() => {
    const map = new Map();
    for (const o of statsSource) {
      if (!isCountableCustomerOrder(o)) continue;
      const key = getOrderCustomerKey(o);
      if (key) {
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [statsSource]);

  const getCustomerOrderCount = useCallback((order) => {
    if (typeof order?.customer?.orderCount === "number") {
      return order.customer.orderCount;
    }
    const key = getOrderCustomerKey(order);
    return key ? (fallbackCountMap.get(key) || 0) : 0;
  }, [fallbackCountMap]);

  const fulfillmentRate = statsSource.length > 0
    ? Math.round((count('Delivered') / statsSource.length) * 100)
    : 0;

  const codCount = statsSource.filter(o => o.payment?.toUpperCase() === 'COD').length;
  const paidCount = statsSource.filter(o => o.payment?.toUpperCase() === 'PAID').length;

  // Unfulfilled orders that need packing/shipping (Pending, Confirmed, Order Placed, Paid, or Pickup Cancelled)
  const actionNeeded = statsSource.filter(o => {
    const s = getEffectiveOrderStatus(o).toLowerCase().trim();
    if (['shipped', 'delivered', 'cancelled', 'canceled', 'returned', 'return', 'refund completed', 'refunded'].includes(s)) {
      return false;
    }
    return true;
  }).length;
  const inTransit = count('Shipped');
  const problems = count('Cancelled') + count('Returned');

  const handleResetFilters = () => {
    setCategory("All Category");
    setStatus("All Status");
    setPaymentFilter("All Payment");
    setReadFilter("all");
    setSearch("");
    setDatePreset("all_time");
    setStartDate("");
    setEndDate("");
    setVisibleCount(INITIAL_VISIBLE);
  };

  const handleResetDateFilter = () => {
    setDatePreset("all_time");
    setStartDate("");
    setEndDate("");
    setVisibleCount(INITIAL_VISIBLE);
  };

  const handlePresetSelect = (presetKey) => {
    setDatePreset(presetKey);
    setVisibleCount(INITIAL_VISIBLE);

    if (presetKey === "all_time") {
      setStartDate("");
      setEndDate("");
      return;
    }

    if (presetKey === "custom") {
      return;
    }

    const { from, to } = calculatePresetDates(presetKey);
    setStartDate(from || "");
    setEndDate(to || "");
  };

  const handleStartDateChange = (e) => {
    setStartDate(e.target.value);
    setDatePreset("custom");
    setVisibleCount(INITIAL_VISIBLE);
  };

  const handleEndDateChange = (e) => {
    setEndDate(e.target.value);
    setDatePreset("custom");
    setVisibleCount(INITIAL_VISIBLE);
  };

  const handleBulkMarkRead = async (read) => {
    if (selected.length === 0 || bulkLoading) return;
    const count = selected.length;
    try {
      setBulkLoading(true);
      if (typeof markOrdersRead === "function") {
        await markOrdersRead(selected, read);
      } else {
        await orderService.setOrdersRead(selected, read);
      }
      setSelected([]);
      if (typeof fetchNewOrdersCount === "function") fetchNewOrdersCount();
      showToast(read ? `${count} ${count === 1 ? 'order' : 'orders'} marked as read` : `${count} ${count === 1 ? 'order' : 'orders'} marked as unread`, "success");
    } catch (err) {
      console.error("Bulk mark read failed:", err);
      showToast("Failed to update orders: " + (err?.message || "Unknown error"), "error");
    } finally {
      setBulkLoading(false);
    }
  };

  const handleDownloadSelected = async () => {
    if (selected.length === 0 || bulkLoading) return;
    try {
      setBulkLoading(true);
      const rows = await orderService.exportOrdersData({ orderIds: selected });
      if (!rows || rows.length === 0) {
        showToast("No order data found for selected orders.", "warning");
        return;
      }
      const csvContent = generateOrdersCsv(rows);
      const filename = `anika-selected-orders-${getTodayISTStr()}.csv`;
      downloadCsvFile(csvContent, filename);
      showToast(
        `Successfully downloaded ${rows.length} selected ${rows.length === 1 ? "order" : "orders"}!`,
        "success"
      );
    } catch (err) {
      console.error("Selected orders export error:", err);
      showToast(err?.message || "Failed to download selected orders", "error");
    } finally {
      setBulkLoading(false);
    }
  };

  const handleToggleSingleRead = async (orderId, read) => {
    try {
      if (typeof markOrdersRead === "function") {
        await markOrdersRead([orderId], read);
      } else {
        await orderService.setOrdersRead([orderId], read);
      }
      if (typeof fetchNewOrdersCount === "function") fetchNewOrdersCount();
      showToast(read ? "Order marked as read" : "Order marked as unread", "success");
    } catch (err) {
      console.error("Toggle read failed:", err);
      showToast("Failed to update order: " + (err?.message || "Unknown error"), "error");
    }
  };


  const renderBody = () => {
    if (loading) {
      return Array.from({ length: INITIAL_VISIBLE }).map((_, i) => <SkeletonRow key={i} />);
    }

    if (error) {
      return (
        <tr>
          <td colSpan={8} className="ao__empty">
            <div className="ao__empty-state">
              <div className="ao__empty-icon ao__empty-icon--error">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <p className="ao__empty-title">Something went wrong</p>
              <p className="ao__empty-desc">{error}</p>
            </div>
          </td>
        </tr>
      );
    }

    if (orders.length === 0) {
      return (
        <tr>
          <td colSpan={8} className="ao__empty">
            <div className="ao__empty-state">
              <div className="ao__empty-icon">
                <EmptyBoxIcon />
              </div>
              <p className="ao__empty-title">No orders yet</p>
              <p className="ao__empty-desc">
                Orders from your customers will appear here once they start coming in.
              </p>
            </div>
          </td>
        </tr>
      );
    }

    if (visibleOrders.length === 0) {
      if (searchingOrders) {
        return Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />);
      }
      return (
        <tr>
          <td colSpan={8} className="ao__empty">
            <div className="ao__empty-state ao__empty-state--sm">
              <p className="ao__empty-title">No orders match your filters</p>
              <p className="ao__empty-desc">Try adjusting your search or filter criteria.</p>
            </div>
          </td>
        </tr>
      );
    }

    return visibleOrders.map((order) => {
      const displayStatus = getEffectiveOrderStatus(order);
      const ss = STATUS_STYLE[displayStatus] || STATUS_STYLE[order.status] || { bg: "#FFF4E5", color: "#D97706" };
      const ps = PAYMENT_STYLE[order.payment] || { bg: "#FFF4E5", color: "#D97706" };
      const sel = selected.includes(order.id);
      const isUnread = order.admin_read === false;

      return (
        <tr
          key={order.id}
          className={`ao__row${sel ? " ao__row--selected" : ""}${isUnread ? " ao__row--unread" : " ao__row--read"}`}
        >
          <td className="ao__td-check">
            <input
              type="checkbox"
              className="ao__checkbox"
              checked={sel}
              onChange={() => toggleRow(order.id)}
            />
          </td>
          <td className="ao__cell-id">
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              {isUnread && <span className="ao__unread-dot" title="Unread order" />}
              <span style={{ fontWeight: isUnread ? "700" : "500" }}>
                #{order.id?.slice(-6) || order.id}
              </span>
            </div>
          </td>
          <td className="ao__cell-customer">
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <span className="ao__cell-customer-name" style={{ fontWeight: isUnread ? "700" : "500", color: isUnread ? "#000" : "inherit" }}>
                  {order.customer?.name || "Unknown"}
                </span>
                {(() => {
                  const count = getCustomerOrderCount(order);
                  const isFirst = count === 1;
                  return (
                    <span
                      className={`ao__customer-order-count ${isFirst ? 'ao__customer-order-count--first' : 'ao__customer-order-count--repeat'}`}
                      title={isFirst ? 'New customer (1st order)' : `Repeat customer (${count} orders)`}
                    >
                      {formatCustomerOrderCount(count)}
                    </span>
                  );
                })()}
              </div>
              <span style={{ fontSize: "11px", color: "#888" }}>{order.customer?.email || ""}</span>
            </div>
          </td>
          <td className="ao__cell-items ao__col-items">{order.item_name} {order.quantity > 1 ? `x${order.quantity}` : ""}</td>
          <td className="ao__cell-total">₹{Number(order.total_price || 0).toLocaleString("en-IN")}</td>
          <td className="ao__col-payment">
            <span className="ao__badge" style={{ background: ps.bg, color: ps.color }}>
              {order.payment}
            </span>
          </td>
          <td>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span className="ao__badge" style={{ background: ss.bg, color: ss.color }}>
                {displayStatus}
              </span>
              {!["cancelled", "canceled", "delivered", "shipped"].includes(displayStatus.toLowerCase()) && (
                <span className={`ao__pack-chip ${order.is_packed ? "ao__pack-chip--packed" : "ao__pack-chip--topack"}`}>
                  {order.is_packed ? "Packed" : "To pack"}
                </span>
              )}
            </div>
          </td>
          <td>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                className="ao__read-icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleSingleRead(order.id, !isUnread);
                }}
                title={isUnread ? "Mark as read" : "Mark as unread"}
                aria-label={isUnread ? "Mark as read" : "Mark as unread"}
              >
                {isUnread ? <EnvelopeOpenIcon /> : <EnvelopeClosedIcon />}
              </button>
              <button
                className="ao__view-btn"
                onClick={() => {
                  try {
                    sessionStorage.setItem(`anika_opened_from_list_${order.id}`, "true");
                  } catch (_) { }
                  onViewDetail?.(order);
                }}
              >
                View
              </button>
            </div>
          </td>
        </tr>
      );
    });
  };

  const renderMobileCards = () => {
    if (loading) {
      return (
        <div className="ao__cards-list">
          {Array.from({ length: INITIAL_VISIBLE }).map((_, i) => (
            <div key={i} className="ao__card ao__card--skeleton">
              <div className="ao__card-header">
                <div className="ao__skeleton" style={{ width: 90, height: 16 }} />
                <div className="ao__skeleton" style={{ width: 70, height: 22, borderRadius: 20 }} />
              </div>
              <div className="ao__card-body">
                <div className="ao__skeleton" style={{ width: 140, height: 14 }} />
                <div className="ao__skeleton" style={{ width: 200, height: 12 }} />
              </div>
              <div className="ao__card-footer">
                <div className="ao__skeleton" style={{ width: 50, height: 20, borderRadius: 20 }} />
                <div className="ao__skeleton" style={{ width: 70, height: 28, borderRadius: 6 }} />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (error) {
      return (
        <div className="ao__empty-state">
          <div className="ao__empty-icon ao__empty-icon--error">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <p className="ao__empty-title">Something went wrong</p>
          <p className="ao__empty-desc">{error}</p>
        </div>
      );
    }

    if (orders.length === 0) {
      return (
        <div className="ao__empty-state">
          <div className="ao__empty-icon">
            <EmptyBoxIcon />
          </div>
          <p className="ao__empty-title">No orders yet</p>
          <p className="ao__empty-desc">
            Orders from your customers will appear here once they start coming in.
          </p>
        </div>
      );
    }

    if (visibleOrders.length === 0) {
      if (searchingOrders) {
        return (
          <div className="ao__empty-state ao__empty-state--sm">
            <span className="ao__loading-text"><SpinnerIcon /> Searching all orders…</span>
          </div>
        );
      }
      return (
        <div className="ao__empty-state ao__empty-state--sm">
          <p className="ao__empty-title">No orders match your filters</p>
          <p className="ao__empty-desc">Try adjusting your search or filter criteria.</p>
        </div>
      );
    }

    return (
      <>
        <div className="ao__mobile-select-bar">
          <label className="ao__mobile-select-label">
            <input
              type="checkbox"
              className="ao__checkbox"
              checked={allChecked}
              onChange={toggleAll}
              disabled={loading || visibleOrders.length === 0}
            />
            <span>Select Visible ({visibleOrders.length})</span>
          </label>
          {selected.length > 0 && (
            <span className="ao__mobile-selected-badge">{selected.length} selected</span>
          )}
        </div>
        <div className="ao__cards-list">
          {visibleOrders.map((order) => {
            const displayStatus = getEffectiveOrderStatus(order);
            const ss = STATUS_STYLE[displayStatus] || STATUS_STYLE[order.status] || { bg: "#FFF4E5", color: "#D97706" };
            const ps = PAYMENT_STYLE[order.payment] || { bg: "#FFF4E5", color: "#D97706" };
            const sel = selected.includes(order.id);
            const isUnread = order.admin_read === false;
            return (
              <div key={order.id} className={`ao__card${sel ? " ao__card--selected" : ""}${isUnread ? " ao__card--unread" : ""}`}>
                <div className="ao__card-header">
                  <div className="ao__card-header-left">
                    <input
                      type="checkbox"
                      className="ao__checkbox"
                      checked={sel}
                      onChange={() => toggleRow(order.id)}
                    />
                    {isUnread && <span className="ao__unread-dot" title="Unread" />}
                    <span className="ao__card-id" style={{ fontWeight: isUnread ? "700" : "600", color: isUnread ? "#000" : "inherit" }}>
                      #{order.id?.slice(-6) || order.id}
                    </span>
                  </div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <button
                      type="button"
                      className="ao__read-icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSingleRead(order.id, !isUnread);
                      }}
                      title={isUnread ? "Mark as read" : "Mark as unread"}
                      aria-label={isUnread ? "Mark as read" : "Mark as unread"}
                    >
                      {isUnread ? <EnvelopeOpenIcon /> : <EnvelopeClosedIcon />}
                    </button>
                    <span className="ao__badge" style={{ background: ss.bg, color: ss.color }}>
                      {displayStatus}
                    </span>
                    {!["cancelled", "canceled", "delivered", "shipped"].includes(displayStatus.toLowerCase()) && (
                      <span className={`ao__pack-chip ${order.is_packed ? "ao__pack-chip--packed" : "ao__pack-chip--topack"}`}>
                        {order.is_packed ? "Packed" : "To pack"}
                      </span>
                    )}
                  </div>
                </div>
                <div className="ao__card-body">
                  <div className="ao__card-customer">
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span className="ao__card-customer-name" style={{ fontWeight: isUnread ? "700" : "600", color: isUnread ? "#000" : "inherit" }}>
                        {order.customer?.name || "Unknown"}
                      </span>
                      {(() => {
                        const count = getCustomerOrderCount(order);
                        const isFirst = count === 1;
                        return (
                          <span
                            className={`ao__customer-order-count ${isFirst ? 'ao__customer-order-count--first' : 'ao__customer-order-count--repeat'}`}
                            title={isFirst ? 'New customer (1st order)' : `Repeat customer (${count} orders)`}
                          >
                            {formatCustomerOrderCount(count)}
                          </span>
                        );
                      })()}
                    </div>
                    {order.customer?.email && (
                      <span className="ao__card-customer-email">{order.customer?.email}</span>
                    )}
                  </div>
                  <div className="ao__card-items">
                    <span className="ao__card-items-text">
                      {order.item_name} {order.quantity > 1 ? `x${order.quantity}` : ''}
                    </span>
                  </div>
                </div>
                <div className="ao__card-footer">
                  <div className="ao__card-footer-left">
                    <span className="ao__badge" style={{ background: ps.bg, color: ps.color }}>
                      {order.payment}
                    </span>
                    <span className="ao__card-total">₹{Number(order.total_price || 0).toLocaleString('en-IN')}</span>
                  </div>
                  <button
                    className="ao__view-btn"
                    onClick={() => {
                      try {
                        sessionStorage.setItem(`anika_opened_from_list_${order.id}`, "true");
                      } catch (_) { }
                      onViewDetail?.(order);
                    }}
                  >
                    View Details
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <div className="ao">

      {/* ── Page header ── */}
      <div className="ao__page-header">
        <div className="ao__page-title-block">
          <h1 className="ao__title">All Orders</h1>
          <p className="ao__subtitle">
            {loading ? "Loading…" : `${hasActiveFilters ? filtered.length : (totalOrdersCount || filtered.length)} Orders`}
          </p>
        </div>

        <div className="ao__page-actions">
          <button
            type="button"
            className="ao__sync-btn"
            onClick={handleFindMissingPayments}
            disabled={reconciling || loading}
            title="Scan Razorpay for paid transactions without orders (last 7 days)"
          >
            {/* <span className={`ao__sync-icon${reconciling ? " ao__sync-icon--spin" : ""}`}>🔍</span> */}
            <span>{reconciling ? "Checking Razorpay..." : "Find missing paid orders"}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              className="ao__sync-btn ao__export-btn"
              onClick={() => (selected.length > 0 ? handleDownloadSelected() : setShowExportModal(true))}
              disabled={loading || bulkLoading}
              title={selected.length > 0 ? `Download ${selected.length} selected order(s)` : "Download order data (CSV export)"}
            >
              <span>
                {selected.length > 0 ? `Download Data (${selected.length})` : "Download Data"}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ── Stats grid ── */}
      <div className="ao__stats-grid">

        {/* KPI row */}
        <div className="ao__kpi-row">

          {/* Total Orders + Revenue */}
          <div className="ao__kpi-card ao__kpi-card--orders">
            <div className="ao__kpi-top">
              <span className="ao__kpi-label">Total Orders</span>
            </div>
            <div className={`ao__kpi-value${loading ? ' ao__kpi-value--loading' : ''}`}>
              {loading ? '—' : (totalOrdersCount || orders.length).toLocaleString()}
            </div>
            <div className="ao__kpi-sub">
              Revenue: <strong>{loading ? '—' : fmtRevenue(revenue)}</strong>
            </div>
            <div className="ao__kpi-bar">
              <div className="ao__kpi-bar-fill" style={{ width: '100%', background: '#6366f1' }} />
            </div>
          </div>

          {/* Action needed */}
          <div
            className="ao__kpi-card ao__kpi-card--action"
            style={{ cursor: "pointer" }}
            onClick={() => { setStatus("To Pack / Needs Action"); setVisibleCount(INITIAL_VISIBLE); }}
            title="Click to view all unfulfilled orders needing action"
          >
            <div className="ao__kpi-top">
              <span className="ao__kpi-label">To Pack / Needs Action</span>
            </div>
            <div className={`ao__kpi-value${loading ? ' ao__kpi-value--loading' : ''}`}>
              {loading ? '—' : actionNeeded}
            </div>
            <div className="ao__kpi-sub" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              {count('Paid') > 0 && <span className="ao__kpi-chip ao__kpi-chip--confirmed">{count('Paid')} Paid</span>}
              {count('Order Placed') > 0 && <span className="ao__kpi-chip ao__kpi-chip--pending">{count('Order Placed')} Placed</span>}
              {count('Pending') > 0 && <span className="ao__kpi-chip ao__kpi-chip--pending">{count('Pending')} Pending</span>}
              {count('Confirmed') > 0 && <span className="ao__kpi-chip ao__kpi-chip--confirmed">{count('Confirmed')} Confirmed</span>}
            </div>
            <div className="ao__kpi-bar">
              <div className="ao__kpi-bar-fill" style={{
                width: statsSource.length ? `${(actionNeeded / statsSource.length) * 100}%` : '0%',
                background: '#f59e0b'
              }} />
            </div>
          </div>

          {/* In Transit */}
          <div className="ao__kpi-card ao__kpi-card--transit">
            <div className="ao__kpi-top">
              <span className="ao__kpi-label">In Transit</span>
            </div>
            <div className={`ao__kpi-value${loading ? ' ao__kpi-value--loading' : ''}`}>
              {loading ? '—' : inTransit}
            </div>
            <div className="ao__kpi-sub">
              Delivered: <strong>{loading ? '—' : count('Delivered')}</strong>
              &nbsp;·&nbsp; Rate: <strong>{loading ? '—' : `${fulfillmentRate}%`}</strong>
            </div>
            <div className="ao__kpi-bar">
              <div className="ao__kpi-bar-fill" style={{
                width: `${fulfillmentRate}%`,
                background: '#10b981'
              }} />
            </div>
          </div>

          {/* Payment split */}
          <div className="ao__kpi-card ao__kpi-card--payment">
            <div className="ao__kpi-top">
              <span className="ao__kpi-label">Payment Split</span>
            </div>
            <div className={`ao__kpi-value${loading ? ' ao__kpi-value--loading' : ''}`}>
              {loading ? '—' : `${paidCount} / ${codCount}`}
            </div>
            <div className="ao__kpi-sub">
              <span className="ao__kpi-chip ao__kpi-chip--paid">{loading ? '—' : paidCount} Paid</span>
              <span className="ao__kpi-chip ao__kpi-chip--cod">{loading ? '—' : codCount} COD</span>
            </div>
            <div className="ao__kpi-bar">
              <div className="ao__kpi-bar-split">
                <div style={{ flex: paidCount || 0, background: '#10b981' }} />
                <div style={{ flex: codCount || 0, background: '#f59e0b' }} />
              </div>
            </div>
          </div>

        </div>

        {/* Status pill row */}
        <div className="ao__pill-row">
          {[
            { label: 'Pending', val: count('Pending'), color: '#f59e0b', bg: '#fffbeb' },
            { label: 'Confirmed', val: count('Confirmed'), color: '#7c3aed', bg: '#f5f3ff' },
            { label: 'Shipped', val: count('Shipped'), color: '#2563eb', bg: '#eff6ff' },
            { label: 'Delivered', val: count('Delivered'), color: '#16a34a', bg: '#f0fdf4' },
            { label: 'Cancelled', val: count('Cancelled'), color: '#dc2626', bg: '#fef2f2' },
            { label: 'Returned', val: count('Returned'), color: '#dc2626', bg: '#fef2f2' },
          ].map(({ label, val, color, bg }) => {
            const isActive = status.toLowerCase() === label.toLowerCase();
            return (
              <div
                key={label}
                className={`ao__pill${isActive ? ' ao__pill--active' : ''}`}
                style={{
                  '--pill-color': color,
                  '--pill-bg': bg,
                  cursor: 'pointer',
                  outline: isActive ? `2px solid ${color}` : 'none',
                  outlineOffset: '-1px'
                }}
                onClick={() => {
                  setStatus(isActive ? "All Status" : label);
                  setVisibleCount(INITIAL_VISIBLE);
                }}
                title={`Filter by ${label}`}
              >
                <span className="ao__pill-dot" />
                <span className="ao__pill-label">{label}</span>
                <span className={`ao__pill-val${loading ? ' ao__pill-val--loading' : ''}`}>
                  {loading ? '—' : val}
                </span>
              </div>
            );
          })}
        </div>

      </div>


      {/* ── Toolbar ── */}
      <div className="ao__toolbar">
        {/* Read / Unread / To Pack Tabs */}
        <div className="ao__read-tabs">
          <button
            type="button"
            className={`ao__read-tab${readFilter === "all" ? " ao__read-tab--active" : ""}`}
            onClick={() => { setReadFilter("all"); setVisibleCount(INITIAL_VISIBLE); }}
          >
            All
          </button>
          <button
            type="button"
            className={`ao__read-tab${readFilter === "unread" ? " ao__read-tab--active" : ""}`}
            onClick={() => { setReadFilter("unread"); setVisibleCount(INITIAL_VISIBLE); }}
          >
            <span className="ao__unread-tab-dot" />
            Unread ({newOrdersCount})
          </button>
          <button
            type="button"
            className={`ao__read-tab${readFilter === "to_pack" ? " ao__read-tab--active" : ""}`}
            onClick={() => { setReadFilter("to_pack"); setVisibleCount(INITIAL_VISIBLE); }}
          >
            <span className="ao__topack-tab-dot" />
            To Pack ({toPackCount})
          </button>
        </div>

        <FilterDropdown value={category} options={categoryOptions} onChange={(v) => { setCategory(v); setVisibleCount(INITIAL_VISIBLE); }} />
        <FilterDropdown value={status} options={STATUSES} onChange={(v) => { setStatus(v); setVisibleCount(INITIAL_VISIBLE); }} />
        <FilterDropdown value={paymentFilter} options={PAYMENT_OPTIONS} onChange={(v) => { setPaymentFilter(v); setVisibleCount(INITIAL_VISIBLE); }} />

        <button
          className={`ao__filter-btn${filterPanelOpen || hasActiveDateFilter ? ' ao__filter-btn--active' : ''}`}
          onClick={() => setFilterPanelOpen(o => !o)}
          style={hasActiveDateFilter ? { background: '#f5f3ff', color: '#4f46e5', borderColor: '#c7d2fe' } : {}}
        >
          <CalendarIcon />
          <span>
            {hasActiveDateFilter
              ? `Date: ${DATE_PRESETS.find(p => p.key === datePreset)?.label || 'Custom'}`
              : 'Date Filter'}
          </span>
          <ChevronDownIcon />
        </button>

        {hasActiveFilters && (
          <button className="ao__filter-btn" onClick={handleResetFilters} style={{ background: '#fef2f2', color: '#ef4444', borderColor: '#fca5a5' }}>
            Clear Filters
          </button>
        )}

        <div className="ao__search">
          <SearchIcon />
          <input
            className="ao__search-input"
            placeholder="Search orders (ID, Customer, Item)"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setVisibleCount(INITIAL_VISIBLE); }}
          />
        </div>
      </div>

      {/* Expanded Filter Panel (Datewise Filter) */}
      {filterPanelOpen && (
        <div className="ao__filter-panel" style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '16px',
          alignItems: 'center',
          background: '#fff',
          padding: '14px 18px',
          borderRadius: '10px',
          border: '1px solid #e5e7eb',
          marginBottom: '16px',
          boxShadow: '0 2px 10px rgba(0,0,0,0.04)'
        }}>
          {/* Preset Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Date Presets
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {DATE_PRESETS.map((p) => {
                const isSelected = datePreset === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handlePresetSelect(p.key)}
                    style={{
                      padding: '5px 12px',
                      fontSize: '12px',
                      borderRadius: '6px',
                      border: isSelected ? '1px solid #111' : '1px solid #e5e7eb',
                      background: isSelected ? '#111' : '#f9fafb',
                      color: isSelected ? '#fff' : '#374151',
                      fontWeight: isSelected ? '600' : '500',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date Picker Inputs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280' }}>
                From Date
              </label>
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={handleStartDateChange}
                style={{
                  padding: '6px 10px',
                  fontSize: '12.5px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  background: '#fff',
                  color: '#111',
                  outline: 'none',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280' }}>
                To Date
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={handleEndDateChange}
                style={{
                  padding: '6px 10px',
                  fontSize: '12.5px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  background: '#fff',
                  color: '#111',
                  outline: 'none',
                  fontFamily: 'inherit'
                }}
              />
            </div>
          </div>

          {/* Result Info & Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', marginLeft: 'auto', gap: '10px', flexWrap: 'wrap', paddingTop: '10px' }}>
            {hasActiveDateFilter && (
              <span style={{ fontSize: '12px', color: '#4b5563', background: '#f3f4f6', padding: '4px 10px', borderRadius: '20px' }}>
                {filtered.length} order{filtered.length === 1 ? '' : 's'} found
              </span>
            )}
            {hasActiveDateFilter && (
              <button
                type="button"
                onClick={handleResetDateFilter}
                style={{
                  padding: '6px 12px',
                  fontSize: '12.5px',
                  background: '#fef2f2',
                  color: '#ef4444',
                  border: '1px solid #fca5a5',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                Clear Date
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterPanelOpen(false)}
              style={{
                padding: '6px 14px',
                fontSize: '12.5px',
                background: '#111',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontWeight: '500'
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* ── Bulk Actions Bar (Gmail style) ── */}
      {selected.length > 0 && (
        <div className="ao__bulk-bar">
          <span className="ao__bulk-count"><strong>{selected.length}</strong> selected</span>
          <button
            type="button"
            className="ao__bulk-btn"
            onClick={() => handleBulkMarkRead(true)}
            disabled={bulkLoading}
          >
            <EnvelopeOpenIcon />
            <span>Mark as read</span>
          </button>
          <button
            type="button"
            className="ao__bulk-btn"
            onClick={() => handleBulkMarkRead(false)}
            disabled={bulkLoading}
          >
            <EnvelopeClosedIcon />
            <span>Mark as unread</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              className="ao__bulk-btn"
              onClick={handleDownloadSelected}
              disabled={bulkLoading}
            >
              <DownloadIcon />
              <span>Download Data</span>
            </button>
          )}
          <button
            type="button"
            className="ao__bulk-btn ao__bulk-btn--clear"
            onClick={() => setSelected([])}
          >
            Deselect all
          </button>
        </div>
      )}

      {/* ── Table (Desktop View >= 768px) ── */}
      <div className="ao__table-wrap ao__desktop-view">
        <table className="ao__table">
          <thead>
            <tr>
              <th className="ao__th-check">
                <input
                  type="checkbox"
                  className="ao__checkbox"
                  checked={allChecked}
                  onChange={toggleAll}
                  disabled={loading || visibleOrders.length === 0}
                />
              </th>
              <th>Order ID</th>
              <th>Customer</th>
              <th className="ao__col-items">Items</th>
              <th>Total</th>
              <th className="ao__col-payment">Payment</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>{renderBody()}</tbody>
        </table>
      </div>

      {/* ── Cards (Mobile View < 768px) ── */}
      <div className="ao__cards-wrap ao__mobile-view">
        {renderMobileCards()}
      </div>

      {/* ── Scroll Sentinel for Infinite Loading ── */}
      <div ref={loadMoreRef} style={{ height: "1px", width: "100%" }} aria-hidden="true" />

      {/* ── Footer ── */}
      <div className="ao__footer">
        <span className="ao__showing">
          {loading
            ? <span className="ao__loading-text"><SpinnerIcon /> Loading orders…</span>
            : filtered.length === 0
              ? "No orders to show"
              : `Showing 1–${visibleOrders.length} of ${isFilteredView ? filtered.length : (totalOrdersCount || statsSource.length || filtered.length)} orders`
          }
        </span>
        {!loading && (searchingOrders || (!isFilteredView && loadingMoreOrders) || hasMore) && (
          <span className="ao__loading-text">
            <SpinnerIcon />{" "}
            {searchingOrders
              ? "Searching orders…"
              : loadingMoreOrders
                ? "Loading 20 more orders…"
                : "Scroll to load more…"}
          </span>
        )}
      </div>

      {/* ── Razorpay Payment Reconciliation Modal ── */}
      {showReconcileModal && (
        <div className="ao__modal-overlay" onClick={() => setShowReconcileModal(false)}>
          <div className="ao__modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="ao__modal-header">
              <div>
                <h3 className="ao__modal-title">Razorpay Payment Reconciliation</h3>
                <p className="ao__modal-subtitle">
                  Captured payments from the last 7 days with no matching orders in Supabase
                </p>
              </div>
              <button
                type="button"
                className="ao__modal-close-icon"
                onClick={() => setShowReconcileModal(false)}
                title="Close"
              >
                ✕
              </button>
            </div>

            <div className="ao__modal-body">
              {missingPayments.length === 0 ? (
                <div className="ao__reconcile-empty">
                  <div className="ao__reconcile-check-icon">✓</div>
                  <h4>All Payments Reconciled</h4>
                  <p>Every captured Razorpay payment in the last 7 days has a corresponding order in Supabase.</p>
                </div>
              ) : (
                <div className="ao__reconcile-table-wrap">
                  <table className="ao__reconcile-table">
                    <thead>
                      <tr>
                        <th>Payment ID</th>
                        <th>Order ID</th>
                        <th>Amount</th>
                        <th>Email</th>
                        <th>Phone</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {missingPayments.map((p) => (
                        <tr key={p.payment_id}>
                          <td>
                            <code className="ao__reconcile-code">{p.payment_id}</code>
                          </td>
                          <td>
                            <code className="ao__reconcile-code">{p.order_id || "N/A"}</code>
                          </td>
                          <td style={{ fontWeight: 600 }}>₹{Number(p.amount || 0).toLocaleString("en-IN")}</td>
                          <td>{p.email || "N/A"}</td>
                          <td>{p.phone || "N/A"}</td>
                          <td>{new Date(p.created_at).toLocaleString("en-IN")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="ao__modal-footer">
              <button
                type="button"
                className="ao__modal-btn ao__modal-btn--secondary"
                onClick={() => setShowReconcileModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="ao__modal-btn ao__modal-btn--primary"
                onClick={handleFindMissingPayments}
                disabled={reconciling}
              >
                {reconciling ? "Scanning..." : "Re-scan Razorpay"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CSV Export Modal ── */}
      <ExportOrdersModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onToast={showToast}
      />

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: "", type: "" })}
      />
    </div>
  );
};

export default AllOrders;