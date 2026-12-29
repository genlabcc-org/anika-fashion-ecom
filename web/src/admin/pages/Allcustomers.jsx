import React, { useState, useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Toast from "../../components/Toast";
import ExportOrdersModal from "../components/ExportOrdersModal";
import { useAdmin } from "../../hooks/useAdmin";
import { useStore } from "../../hooks/useStore";
import { clean } from "../../utils/customerName";
import "./Allcustomers.css";

const INITIAL_VISIBLE = 10;
const LOAD_MORE_COUNT = 20;
const nameCollator = new Intl.Collator("en-IN", { sensitivity: "base", numeric: true });

const sortOptions = [
  { field: "name", direction: "ascending", label: "Name A–Z", indicator: "A–Z" },
  { field: "name", direction: "descending", label: "Name Z–A", indicator: "Z–A" },
  { field: "orderCount", direction: "descending", label: "Most orders", indicator: "↓" },
  { field: "orderCount", direction: "ascending", label: "Fewest orders", indicator: "↑" },
  { field: "totalSpent", direction: "descending", label: "Highest spend", indicator: "↓" },
  { field: "totalSpent", direction: "ascending", label: "Lowest spend", indicator: "↑" },
];

const SpinnerIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ verticalAlign: "middle", marginRight: "6px" }}>
    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83">
      <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite" />
    </path>
  </svg>
);

const ChevronDown = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#aaa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

/* ── Skeleton row ── */
const SkeletonCustomerRow = () => (
  <tr className="ac__tr">
    <td className="ac__td ac__td--check"><div className="skeleton-shimmer" style={{ width: 14, height: 14, borderRadius: 3 }} /></td>
    <td className="ac__td ac__td--name">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div className="skeleton-shimmer" style={{ width: 120, height: 14, borderRadius: '4px' }} />
        <div className="skeleton-shimmer" style={{ width: 80, height: 10, borderRadius: '4px' }} />
      </div>
    </td>
    <td className="ac__td ac__td--contact ac__td--hide-sm">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div className="skeleton-shimmer" style={{ width: 140, height: 12, borderRadius: '4px' }} />
        <div className="skeleton-shimmer" style={{ width: 90, height: 12, borderRadius: '4px' }} />
      </div>
    </td>
    <td className="ac__td ac__td--center ac__td--hide-md"><div className="skeleton-shimmer" style={{ width: 24, height: 12, margin: 'auto', borderRadius: '4px' }} /></td>
    <td className="ac__td ac__td--center ac__td--hide-md"><div className="skeleton-shimmer" style={{ width: 60, height: 12, margin: 'auto', borderRadius: '4px' }} /></td>
    <td className="ac__td ac__td--center ac__td--hide-lg"><div className="skeleton-shimmer" style={{ width: 80, height: 12, margin: 'auto', borderRadius: '4px' }} /></td>
    <td className="ac__td ac__td--center"><div className="skeleton-shimmer" style={{ width: 70, height: 16, borderRadius: '12px', margin: 'auto' }} /></td>
    <td className="ac__td ac__td--center"><div className="skeleton-shimmer" style={{ width: 48, height: 24, borderRadius: '4px', margin: 'auto' }} /></td>
  </tr>
);

const getRecentVisitRawDate = (c) =>
  c?.recentVisitAt || c?.last_visit_at || c?.updated_at || c?.created_at || null;

const formatRecentVisit = (c) => {
  if (c?.recentVisit) {
    return {
      date: c.recentVisit,
      time: "",
      tooltip: `Recent visit: ${c.recentVisit}`,
    };
  }
  const raw = getRecentVisitRawDate(c);
  if (!raw) {
    return { date: "N/A", time: "", tooltip: undefined };
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return { date: "N/A", time: "", tooltip: undefined };
  }
  const date = parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return {
    date,
    time,
    tooltip: parsed.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }),
  };
};

/* ── Mobile Card ───────────────────────────────────────────────── */
const CustomerCard = ({ customer, selected, onToggle, onViewDetail, loading }) => {
  if (loading) {
    return (
      <div className="ac__card skeleton-shimmer" style={{ minHeight: '180px', opacity: 0.85, borderRadius: '8px', marginBottom: '12px' }} />
    );
  }

  const recentVisit = formatRecentVisit(customer);

  return (
    <div className={`ac__card ${selected ? "ac__card--selected" : ""}`}>
      <div className="ac__card-top">
        <input
          type="checkbox"
          className="ac__checkbox"
          checked={selected}
          onChange={() => onToggle(customer.id)}
        />
        <div className="ac__card-name">{customer.name || "No name set"}</div>
        <span className={`ac__badge ac__badge--${(customer.status || "Confirmed") === "Confirmed" ? "confirmed" : "disabled"}`}>
          {customer.status || "Confirmed"}
        </span>
      </div>

      <div className="ac__card-body">
        <div className="ac__card-row">
          <span className="ac__card-lbl">Email</span>
          <span className="ac__card-val">{customer.email || "N/A"}</span>
        </div>
        <div className="ac__card-row">
          <span className="ac__card-lbl">Phone</span>
          <span className="ac__card-val">{customer.phone || customer.phone_number || customer.mobile || customer.phoneNumber || "No phone set"}</span>
        </div>
        <div className="ac__card-row">
          <span className="ac__card-lbl">Orders</span>
          <span className="ac__card-val">{customer.orderCount || 0}</span>
        </div>
        <div className="ac__card-row">
          <span className="ac__card-lbl">Total Spent</span>
          <span className="ac__card-val">₹{Number(customer.totalSpent || 0).toLocaleString("en-IN")}</span>
        </div>
        <div className="ac__card-row">
          <span className="ac__card-lbl">Recent Visit</span>
          <span className="ac__card-val ac__card-val--visit" title={recentVisit.tooltip}>
            <span>{recentVisit.date}</span>
            {recentVisit.time && <span className="ac__visit-time">{recentVisit.time}</span>}
          </span>
        </div>
      </div>

      <div className="ac__card-footer">
        <button className="ac__view-btn" onClick={() => onViewDetail && onViewDetail(customer)}>
          View Details
        </button>
      </div>
    </div>
  );
};

/* ── Add Customer Modal ─────────────────────────────────────────── */
const EMPTY_FORM = {
  name: "",
  email: "",
  phone: "",
  orders: "",
  totalSpent: "",
  recentVisit: "",
  status: "Confirmed",
};

const AddCustomerModal = ({ onClose, onAdd }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Name is required";
    if (!form.email.trim()) e.email = "Email is required";
    if (!form.phone.trim()) e.phone = "Phone is required";
    if (!form.recentVisit.trim()) e.recentVisit = "Recent visit date is required";
    return e;
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = () => {
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    onAdd({
      id: Date.now(),
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      orders: parseInt(form.orders, 10) || 0,
      totalSpent: parseFloat(form.totalSpent) || 0,
      recentVisit: form.recentVisit.trim(),
      created_at: new Date().toISOString(),
      status: form.status,
    });
    onClose();
  };

  return (
    <div className="ac__modal-overlay" onClick={onClose}>
      <div className="ac__modal" onClick={(e) => e.stopPropagation()}>
        <div className="ac__modal-header">
          <h2 className="ac__modal-title">Add Customer</h2>
          <button className="ac__modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="ac__modal-body">
          {/* Row 1: Name + Email */}
          <div className="ac__modal-row">
            <div className="ac__field">
              <label className="ac__field-label">Full Name <span className="ac__required">*</span></label>
              <input
                className={`ac__field-input${errors.name ? " ac__field-input--error" : ""}`}
                placeholder="e.g. Ranganath"
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
              />
              {errors.name && <span className="ac__field-error">{errors.name}</span>}
            </div>
            <div className="ac__field">
              <label className="ac__field-label">Email <span className="ac__required">*</span></label>
              <input
                className={`ac__field-input${errors.email ? " ac__field-input--error" : ""}`}
                placeholder="e.g. user@gmail.com"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
              />
              {errors.email && <span className="ac__field-error">{errors.email}</span>}
            </div>
          </div>

          {/* Row 2: Phone + Recent Visit */}
          <div className="ac__modal-row">
            <div className="ac__field">
              <label className="ac__field-label">Phone <span className="ac__required">*</span></label>
              <input
                className={`ac__field-input${errors.phone ? " ac__field-input--error" : ""}`}
                placeholder="e.g. +91 98400 11111"
                value={form.phone}
                onChange={(e) => handleChange("phone", e.target.value)}
              />
              {errors.phone && <span className="ac__field-error">{errors.phone}</span>}
            </div>
            <div className="ac__field">
              <label className="ac__field-label">Recent Visit <span className="ac__required">*</span></label>
              <input
                className={`ac__field-input${errors.recentVisit ? " ac__field-input--error" : ""}`}
                placeholder="e.g. 2 Dec 2026, 04:30 pm"
                value={form.recentVisit}
                onChange={(e) => handleChange("recentVisit", e.target.value)}
              />
              {errors.recentVisit && <span className="ac__field-error">{errors.recentVisit}</span>}
            </div>
          </div>

          {/* Row 3: Orders + Total Spent */}
          <div className="ac__modal-row">
            <div className="ac__field">
              <label className="ac__field-label">Orders</label>
              <input
                className="ac__field-input"
                type="number"
                min="0"
                placeholder="e.g. 87"
                value={form.orders}
                onChange={(e) => handleChange("orders", e.target.value)}
              />
            </div>
            <div className="ac__field">
              <label className="ac__field-label">Total Spent (₹)</label>
              <input
                className="ac__field-input"
                type="number"
                min="0"
                placeholder="e.g. 5000"
                value={form.totalSpent}
                onChange={(e) => handleChange("totalSpent", e.target.value)}
              />
            </div>
          </div>

          {/* Row 4: Status */}
          <div className="ac__modal-row">
            <div className="ac__field">
              <label className="ac__field-label">Status</label>
              <div className="ac__select-wrapper">
                <select
                  className="ac__select ac__field-input"
                  value={form.status}
                  onChange={(e) => handleChange("status", e.target.value)}
                >
                  <option value="Confirmed">Confirmed</option>
                  <option value="Disabled">Disabled</option>
                </select>
                <ChevronDown />
              </div>
            </div>
          </div>
        </div>

        <div className="ac__modal-footer">
          <button className="ac__cancel-btn" onClick={onClose}>Cancel</button>
          <button className="ac__submit-btn" onClick={handleSubmit}>Add Customer</button>
        </div>
      </div>
    </div>
  );
};

/* ── Main Component ────────────────────────────────────────────── */
const AllCustomers = ({
  customers = [],
  allCustomers: allCustomersProp = [],
  searchedCustomers = [],
  searchingCustomers = false,
  onSearchDb,
  loading,
  loadingMoreCustomers = false,
  hasMoreCustomers = false,
  totalCustomersCount = 0,
  onLoadMore,
  onViewDetail,
}) => {
  const [selectedIds, setSelectedIds] = useState([]);
  const [customerFilter, setCustomerFilter] = useState("All Customers");
  const [sort, setSort] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [showFilters, setShowFilters] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [localCustomers, setLocalCustomers] = useState([]);
  const loadMoreRef = useRef(null);
  const isLoadingBatchRef = useRef(false);

  const { isAdmin: adminHookStatus } = useAdmin();
  const storeIsAdmin = useStore((state) => state.isAdmin);
  const isAdmin = storeIsAdmin || adminHookStatus;

  const location = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState({ message: "", type: "" });
  const showToast = (message, type = "info") => {
    setToast({ message: "", type: "" });
    setTimeout(() => setToast({ message, type }), 10);
  };

  useEffect(() => {
    const msg = location.state?.toastMessage;
    if (msg) {
      showToast(msg, location.state?.toastType || "success");
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);

  // Full customer list for accurate KPI stats
  const statsSource = useMemo(() => {
    const base = allCustomersProp.length > 0 ? allCustomersProp : customers;
    return [...base, ...localCustomers];
  }, [allCustomersProp, customers, localCustomers]);

  const filtersChanged = customerFilter !== "All Customers" || sort !== null;
  const hasActiveFilters = searchQuery.trim() !== "" || filtersChanged;

  useEffect(() => {
    if (!onSearchDb) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      onSearchDb("");
      return;
    }
    const timer = setTimeout(() => {
      onSearchDb(trimmed);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, onSearchDb]);

  // Merge local added customers (if any) with database customers
  const baseCustomers = useMemo(() => {
    if (!hasActiveFilters) {
      return [...customers, ...localCustomers];
    }
    const map = new Map();
    statsSource.forEach((c) => map.set(c.id, c));
    customers.forEach((c) => map.set(c.id, c));
    searchedCustomers.forEach((c) => {
      if (!map.has(c.id)) map.set(c.id, c);
    });
    return Array.from(map.values());
  }, [customers, localCustomers, statsSource, searchedCustomers, hasActiveFilters]);

  const handleAddCustomer = (newCustomer) => {
    setLocalCustomers((prev) => [...prev, newCustomer]);
  };

  /* Filtering */
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matches = baseCustomers.filter((c) => {
      const matchSearch =
        !q ||
        (c.name || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        String(c.phone || "").toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (customerFilter === "New this month") {
        const now = new Date();
        if (!c.created_at) return false;
        const d = new Date(c.created_at);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }

      if (customerFilter === "Active Accounts") {
        return (c.status || "Confirmed") === "Confirmed";
      }

      if (customerFilter === "Disabled Accounts") {
        return c.status === "Disabled";
      }

      return true; // "All Customers"
    });

    // Sort the full filtered list before slicing it for desktop and mobile.
    if (sort) {
      const direction = sort.direction === "ascending" ? 1 : -1;
      matches.sort((a, b) => {
        if (sort.field !== "name") {
          return direction * (Number(a[sort.field] || 0) - Number(b[sort.field] || 0));
        }
        const first = clean(a.name);
        const second = clean(b.name);
        if (!first || !second) return Number(!first) - Number(!second);
        return direction * nameCollator.compare(first, second);
      });
    }
    return matches;
  }, [baseCustomers, searchQuery, customerFilter, sort]);

  const visibleCustomers = filtered.slice(0, visibleCount);
  const hasMore = hasActiveFilters
    ? visibleCount < filtered.length
    : visibleCount < filtered.length || hasMoreCustomers;

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
  }, [searchQuery, customerFilter, sort]);

  useEffect(() => {
    if (!loadingMoreCustomers) {
      isLoadingBatchRef.current = false;
    }
  }, [visibleCount, filtered.length, loadingMoreCustomers]);

  useEffect(() => {
    if (loading || loadingMoreCustomers || searchingCustomers || !hasMore) return;

    const checkAndLoadMore = () => {
      if (isLoadingBatchRef.current) return;
      const el = loadMoreRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 350) {
        isLoadingBatchRef.current = true;
        setVisibleCount((prev) => prev + LOAD_MORE_COUNT);
        if (!hasActiveFilters && visibleCount + LOAD_MORE_COUNT >= customers.length && hasMoreCustomers && onLoadMore) {
          onLoadMore(LOAD_MORE_COUNT);
        }
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          checkAndLoadMore();
        }
      },
      { root: null, rootMargin: "350px 0px", threshold: 0 }
    );

    const currentTarget = loadMoreRef.current;
    if (currentTarget) observer.observe(currentTarget);

    const onScroll = () => checkAndLoadMore();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });

    const timer = setTimeout(checkAndLoadMore, 120);

    return () => {
      clearTimeout(timer);
      if (currentTarget) observer.unobserve(currentTarget);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [loading, loadingMoreCustomers, searchingCustomers, hasMore, hasActiveFilters, visibleCount, customers.length, hasMoreCustomers, onLoadMore]);

  /* Select logic */
  const allChecked = visibleCustomers.length > 0 && visibleCustomers.every((c) => selectedIds.includes(c.id));
  const toggleAll = () => setSelectedIds(allChecked
    ? selectedIds.filter((id) => !visibleCustomers.find((c) => c.id === id))
    : [...new Set([...selectedIds, ...visibleCustomers.map((c) => c.id)])]);
  const toggleOne = (id) => setSelectedIds((prev) =>
    prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]);

  /* Stats (always computed from full customer list) */
  const totalCustomers = totalCustomersCount || statsSource.length;
  const now = new Date();
  const newThisMonth = statsSource.filter((c) => {
    if (!c.created_at) return false;
    const d = new Date(c.created_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  const activeAccounts = statsSource.filter((c) => (c.status || "Confirmed") === "Confirmed").length;
  const disabledAccounts = statsSource.filter((c) => c.status === "Disabled").length;
  const avgOrderValue = statsSource.length > 0
    ? Math.round(statsSource.reduce((s, c) => s + (c.totalSpent || 0), 0) / statsSource.length)
    : 0;

  const renderTableBody = () => {
    if (loading) {
      return Array.from({ length: INITIAL_VISIBLE }).map((_, i) => <SkeletonCustomerRow key={i} />);
    }

    if (statsSource.length === 0 && customers.length === 0) {
      return (
        <tr>
          <td colSpan={8} className="ac__empty">
            <div className="ac__empty-state">
              <p className="ac__empty-title">No customers yet</p>
              <p className="ac__empty-sub">Database customer list is empty.</p>
            </div>
          </td>
        </tr>
      );
    }

    if (visibleCustomers.length === 0) {
      if (searchingCustomers) {
        return (
          <tr>
            <td colSpan={8} className="ac__empty">
              <div className="ac__empty-state">
                <p className="ac__empty-title"><SpinnerIcon /> Searching customers…</p>
              </div>
            </td>
          </tr>
        );
      }
      return (
        <tr>
          <td colSpan={8} className="ac__empty">
            <div className="ac__empty-state">
              <p className="ac__empty-title">No customers match filters</p>
              <p className="ac__empty-sub">Try adjusting filters or search query.</p>
            </div>
          </td>
        </tr>
      );
    }

    return visibleCustomers.map((customer) => {
      const recentVisit = formatRecentVisit(customer);
      return (
        <tr key={customer.id} className="ac__tr">
          <td className="ac__td ac__td--check">
            <input type="checkbox" className="ac__checkbox"
              checked={selectedIds.includes(customer.id)}
              onChange={() => toggleOne(customer.id)} />
          </td>
          <td className="ac__td ac__td--name">
            <span className="ac__name-text">{customer.name || "No name set"}</span>
            <span className="ac__name-email-sm">{customer.email || ""}</span>
          </td>
          <td className="ac__td ac__td--contact ac__td--hide-sm">
            <span>{customer.email || "N/A"}</span>
            <span>{customer.phone || customer.phone_number || customer.mobile || customer.phoneNumber || "No phone set"}</span>
          </td>
          <td className="ac__td ac__td--center ac__td--hide-md">{customer.orderCount || 0}</td>
          <td className="ac__td ac__td--center ac__td--hide-md">₹{Number(customer.totalSpent || 0).toLocaleString("en-IN")}</td>
          <td className="ac__td ac__td--center ac__td--hide-lg" title={recentVisit.tooltip}>
            <div className="ac__visit-cell">
              <span>{recentVisit.date}</span>
              {recentVisit.time && <span className="ac__visit-time">{recentVisit.time}</span>}
            </div>
          </td>
          <td className="ac__td ac__td--center">
            <span className={`ac__badge ac__badge--${(customer.status || "Confirmed") === "Confirmed" ? "confirmed" : "disabled"}`}>
              {customer.status || "Confirmed"}
            </span>
          </td>
          <td className="ac__td ac__td--center">
            <button className="ac__view-btn" onClick={() => onViewDetail && onViewDetail(customer)}>
              View
            </button>
          </td>
        </tr>
      );
    });
  };

  const displayTotal = hasActiveFilters ? filtered.length : (totalCustomersCount || statsSource.length || filtered.length);

  const renderSortSelect = (field, title) => {
    const options = field ? sortOptions.filter(option => option.field === field) : sortOptions;
    return (
      <select
        className="ac__select"
        aria-label={title ? `Sort by ${title}` : "Sort customers"}
        value={options.includes(sort) ? sort.label : ""}
        onChange={event => setSort(sortOptions.find(option => option.label === event.target.value) || null)}
      >
        <option value="">Recently updated</option>
        {options.map(option => <option key={option.label}>{option.label}</option>)}
      </select>
    );
  };

  const renderSortHeader = (field, title) => {
    const active = sort?.field === field;
    const className = field === "name" ? "ac__th" : "ac__th ac__th--center ac__th--hide-md";
    return (
      <th className={className} scope="col" aria-sort={active ? sort.direction : "none"}>
        <span className="ac__column-sort">
          {title}
          {active && <span aria-hidden="true">{sort.indicator}</span>}
          <ChevronDown />
          {renderSortSelect(field, title)}
        </span>
      </th>
    );
  };

  return (
    <div className="ac">
      {/* ── Header ── */}
      <div className="ac__header">
        <div className="ac__header-left">
          <h1 className="ac__title">All Customers</h1>
          <span className="ac__subtitle">{loading ? "Loading…" : `${displayTotal} customers`}</span>
        </div>
        <div className="ac__header-actions">
          {isAdmin && (
            <button
              type="button"
              className="ac__export-btn"
              onClick={() => setShowExportModal(true)}
              title="Download order data (CSV export)"
            >
              <span className="ac__export-icon">📥</span>
              <span>Download Data</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Stat Cards ── */}
      <div className="ac__stats-row">
        <div className="ac__stat-card">
          <div className="ac__stat-label">Total Customers</div>
          <div className="ac__stat-value">{loading ? "—" : totalCustomers}</div>
          <div className="ac__stat-sub">All Time</div>
        </div>
        <div className="ac__stat-card">
          <div className="ac__stat-label">New this month</div>
          <div className="ac__stat-value">{loading ? "—" : newThisMonth}</div>
          <div className="ac__stat-sub">Current Month</div>
        </div>
        <div className="ac__stat-card">
          <div className="ac__stat-label">Active Accounts</div>
          <div className="ac__stat-value">{loading ? "—" : activeAccounts}</div>
          <div className="ac__stat-sub">Enabled</div>
        </div>
        <div className="ac__stat-card">
          <div className="ac__stat-label">Disabled Accounts</div>
          <div className="ac__stat-value">{loading ? "—" : disabledAccounts}</div>
          <div className="ac__stat-sub">Restricted</div>
        </div>
        <div className="ac__stat-card">
          <div className="ac__stat-label">Avg. order value</div>
          <div className="ac__stat-value">₹{loading ? "—" : avgOrderValue.toLocaleString("en-IN")}</div>
          <div className="ac__stat-sub">Per customer</div>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div className="ac__toolbar">
        <div className="ac__search-wrapper">
          <SearchIcon />
          <input
            type="text"
            className="ac__search-input"
            placeholder="Search name, email, contact..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setVisibleCount(INITIAL_VISIBLE); }}
          />
        </div>

        <button
          className="ac__filter-toggle"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6" x2="20" y2="6" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="11" y1="18" x2="13" y2="18" />
          </svg>
          Filters
          {filtersChanged && <span className="ac__filter-dot" />}
        </button>

        <div className={`ac__filters${showFilters ? " ac__filters--open" : ""}`}>
          <div className="ac__select-wrapper">
            <select className="ac__select" aria-label="Filter customers" value={customerFilter}
              onChange={(e) => { setCustomerFilter(e.target.value); setVisibleCount(INITIAL_VISIBLE); }}>
              <option>All Customers</option>
              <option>New this month</option>
              <option>Active Accounts</option>
              <option>Disabled Accounts</option>
            </select>
            <ChevronDown />
          </div>
          <div className="ac__select-wrapper ac__mobile-sort">
            {renderSortSelect()}
            <ChevronDown />
          </div>
        </div>
      </div>

      {/* ── Table (tablet +) ── */}
      {(loading || statsSource.length > 0 || customers.length > 0) && (
        <div className="ac__table-wrapper">
          <table className="ac__table">
            <thead>
              <tr>
                <th className="ac__th ac__th--check">
                  <input type="checkbox" className="ac__checkbox" checked={allChecked} onChange={toggleAll} disabled={loading} />
                </th>
                {renderSortHeader("name", "Customer")}
                <th className="ac__th ac__th--hide-sm">Contact</th>
                {renderSortHeader("orderCount", "Orders")}
                {renderSortHeader("totalSpent", "Total Spent")}
                <th className="ac__th ac__th--center ac__th--hide-lg">Recent Visit</th>
                <th className="ac__th ac__th--center">Status</th>
                <th className="ac__th ac__th--center">Action</th>
              </tr>
            </thead>
            <tbody>
              {renderTableBody()}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Mobile Cards ── */}
      {(loading || statsSource.length > 0 || customers.length > 0) && (
        <div className="ac__cards-wrapper">
          {loading ? (
            Array.from({ length: INITIAL_VISIBLE }).map((_, i) => <CustomerCard key={i} loading={true} />)
          ) : (
            visibleCustomers.map((customer) => (
              <CustomerCard
                key={customer.id}
                customer={customer}
                selected={selectedIds.includes(customer.id)}
                onToggle={toggleOne}
                onViewDetail={onViewDetail}
              />
            ))
          )}
        </div>
      )}

      {/* ── Scroll Sentinel for Infinite Loading ── */}
      <div ref={loadMoreRef} style={{ height: "1px", width: "100%" }} aria-hidden="true" />

      {/* ── Footer ── */}
      {!loading && (statsSource.length > 0 || customers.length > 0) && (
        <div className="ac__footer">
          <span className="ac__showing">
            Showing {filtered.length === 0 ? 0 : 1}–{visibleCustomers.length} of {displayTotal}
            <span className="ac__showing-full"> Customers</span>
          </span>
          {(searchingCustomers || (!hasActiveFilters && loadingMoreCustomers) || hasMore) && (
            <span className="ac__showing" style={{ display: "inline-flex", alignItems: "center" }}>
              <SpinnerIcon />
              {searchingCustomers
                ? "Searching customers…"
                : loadingMoreCustomers
                  ? "Loading 20 more customers…"
                  : "Scroll to load more…"}
            </span>
          )}
        </div>
      )}

      {/* ── Add Customer Modal ── */}
      {showModal && (
        <AddCustomerModal
          onClose={() => setShowModal(false)}
          onAdd={handleAddCustomer}
        />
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

export default AllCustomers;
