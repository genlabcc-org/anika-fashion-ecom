import React, { useState, useEffect } from "react";
import { orderService, getTrack123Url } from "../../services/orderService";
import { whatsappService } from "../../services/whatsappService";
import { isFromShopCourier } from "../../utils/orderUtils";
import { TbBarcode, TbScan } from "react-icons/tb";
import { FiCamera } from "react-icons/fi";
import BarcodeScannerModal from "./BarcodeScannerModal";
import useHardwareBarcodeScanner from "../hooks/useHardwareBarcodeScanner";
import "./ManualShippingCard.css";

const formatDateTime = (dateStr) => {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const day = d.getDate();
    const month = d.toLocaleString("en-GB", { month: "short" });
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${day} ${month}, ${hours}:${minutes} ${ampm}`;
  } catch (_) {
    return dateStr;
  }
};

export const COURIER_OPTIONS = [
  {
    id: "st-courier",
    label: "St courier",
    code: "stcourier",
    trackingUrl: (awb) => `https://stcourier.com/track/shipment?awb=${encodeURIComponent(awb || "")}`,
    track123Url: (awb) => `https://stcourier.com/track/shipment?awb=${encodeURIComponent(awb || "")}`,
    officialUrl: "https://stcourier.com/",
    placeholder: "e.g. 22611923666",
  },
  {
    id: "indian-post",
    label: "Indian Post",
    code: "india-post",
    trackingUrl: (awb) => `https://www.track123.com/track?code=india-post&trackNos=${encodeURIComponent(awb || "")}`,
    track123Url: (awb) => `https://www.track123.com/track?code=india-post&trackNos=${encodeURIComponent(awb || "")}`,
    officialUrl: "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx",
    placeholder: "e.g. EX123456789IN",
  },
  {
    id: "franch-express",
    label: "Franch Express",
    code: "franch-express",
    trackingUrl: (awb) => `https://www.track123.com/track?code=franch-express&trackNos=${encodeURIComponent(awb || "")}`,
    track123Url: (awb) => `https://www.track123.com/track?code=franch-express&trackNos=${encodeURIComponent(awb || "")}`,
    officialUrl: "https://franchexpress.com/",
    placeholder: "e.g. 22611921496",
  },
  {
    id: "from-shop",
    label: "From Shop",
    code: "from-shop",
    trackingUrl: () => "",
    track123Url: () => "",
    officialUrl: "",
    placeholder: "",
    isPickup: true,
  },
];

export const getCourierConfig = (name) => {
  const norm = String(name || "").toLowerCase().trim();

  if (isFromShopCourier(norm)) {
    return COURIER_OPTIONS.find((c) => c.id === "from-shop") || COURIER_OPTIONS[3];
  }

  // 1. Check Indian Post / India Post / Speed Post first (before "st", because "post" contains "st")
  if (norm.includes("india") || norm.includes("indian") || norm.includes("speed post") || norm === "post" || norm === "indian-post") {
    return COURIER_OPTIONS.find((c) => c.id === "indian-post") || COURIER_OPTIONS[1];
  }

  // 2. Check ST Courier (exact check for ST, ST Courier, STCourier - avoid false match on "post")
  if (norm.includes("st courier") || norm.includes("stcourier") || /(^|\s|[^a-z])st(\s|$|[^a-z])/i.test(norm)) {
    return COURIER_OPTIONS.find((c) => c.id === "st-courier") || COURIER_OPTIONS[0];
  }

  // 3. Check Franch Express
  if (norm.includes("franch")) {
    return COURIER_OPTIONS.find((c) => c.id === "franch-express") || COURIER_OPTIONS[2];
  }

  // 4. Exact match by label or id
  const exact = COURIER_OPTIONS.find((c) => c.label.toLowerCase() === norm || c.id.toLowerCase() === norm);
  if (exact) return exact;

  return COURIER_OPTIONS.find((c) => c.id === "franch-express") || COURIER_OPTIONS[2];
};

export default function ManualShippingCard({ order, address, onOrderUpdated, showToast }) {
  const [manualCourierName, setManualCourierName] = useState(() => {
    const raw = order?.manual_courier_name || order?.courier_name || "Franch Express";
    return getCourierConfig(raw).label;
  });
  const [manualAwb, setManualAwb] = useState(order?.manual_awb || order?.waybill || "");
  const [isEditingTracking, setIsEditingTracking] = useState(false);
  const [savingAction, setSavingAction] = useState(null); // 'pack' | 'ship' | 'edit' | 'deliver' | null
  const isSaving = Boolean(savingAction);
  const [awbError, setAwbError] = useState("");
  const [sendingWa, setSendingWa] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanSuccessFlash, setScanSuccessFlash] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState("");
  const [lastScanSource, setLastScanSource] = useState("");

  const selectedCourier = getCourierConfig(manualCourierName);
  const isPickupSelected = Boolean(selectedCourier?.isPickup);
  const isSavedFromShop = isFromShopCourier(order?.manual_courier_name || order?.courier_name);

  const isMobile = typeof window !== "undefined" && (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    (window.innerWidth <= 768 && navigator.maxTouchPoints > 0)
  );

  // Sync state when order prop changes
  useEffect(() => {
    const raw = order?.manual_courier_name || order?.courier_name || "Franch Express";
    setManualCourierName(getCourierConfig(raw).label);
    setManualAwb(order?.manual_awb || order?.waybill || "");
  }, [order?.manual_courier_name, order?.courier_name, order?.manual_awb, order?.waybill]);

  const normStatus = (order?.status || "").toLowerCase();
  const normDeliveryStatus = (order?.delivery_status || "").toLowerCase();
  const isPaid = normStatus === "paid";
  const isDelivered = normStatus === "delivered" || normDeliveryStatus === "delivered";
  const isCancelled = ["cancelled", "canceled"].includes(normStatus) || ["cancelled", "canceled"].includes(normDeliveryStatus);
  const isRefunded = ["refunded", "refund completed"].includes(normStatus);
  const isPacked = Boolean(order?.is_packed);
  const hasSavedTracking = Boolean(order?.manual_awb || order?.waybill);

  // An order is in-transit/shipped if it has saved tracking or shipped status, provided it is not delivered or cancelled
  const isShipped =
    !isDelivered &&
    !isCancelled &&
    !isRefunded &&
    (normStatus === "shipped" ||
      normDeliveryStatus === "shipped" ||
      ["in transit", "in-transit", "out for delivery"].includes(normDeliveryStatus) ||
      Boolean(order?.shipped_at) ||
      hasSavedTracking);

  // Auto-reconcile status in DB if order has tracking saved but status in DB is still "Paid" or unfulfilled
  useEffect(() => {
    if (!order?.id) return;
    const s = (order.status || "").toLowerCase().trim();
    const d = (order.delivery_status || "").toLowerCase().trim();
    const activeAwb = order.manual_awb || order.waybill || "";
    const hasTracking = Boolean(activeAwb || order.shipped_at || d === "shipped");
    const isTerminal = ["shipped", "delivered", "cancelled", "canceled", "refund completed", "refunded"].includes(s);

    if (hasTracking && !isTerminal) {
      const now = order.shipped_at || new Date().toISOString();
      const updates = {
        status: "Shipped",
        delivery_status: order.delivery_status || "Shipped",
        shipped_at: now,
      };

      orderService.updateOrderStatus(order.id, "Shipped").then(() => {
        if (typeof onOrderUpdated === "function") {
          onOrderUpdated(updates);
        }
      }).catch((err) => {
        console.warn("[ManualShippingCard] Auto-sync to Shipped failed:", err);
      });
    }
  }, [order?.id, order?.status, order?.delivery_status, order?.manual_awb, order?.waybill, order?.shipped_at, onOrderUpdated]);

  // Barcode / Scanner input handler: strip spaces immediately
  const handleAwbChange = (e) => {
    const raw = e.target.value;
    const stripped = raw.replace(/\s+/g, "");
    setManualAwb(stripped);
    if (awbError) setAwbError("");
  };

  // Common barcode scan handler (works for both Camera and PC Barcode Gun)
  const handleScannedBarcode = (scannedCode, source = "scanner") => {
    const clean = (scannedCode || "").replace(/[\s\r\n]+/g, "").trim();
    if (!clean) return;

    if (!isPacked) {
      if (typeof showToast === "function") {
        showToast("Please mark the order as packed first to enter tracking.", "warning");
      }
      return;
    }

    // Auto-enter edit mode if tracking was already saved
    if (hasSavedTracking && !isEditingTracking) {
      setIsEditingTracking(true);
    }

    setManualAwb(clean);
    setAwbError("");
    setLastScannedCode(clean);
    setLastScanSource(source);
    setScanSuccessFlash(true);

    setTimeout(() => {
      setScanSuccessFlash(false);
    }, 3500);

    if (typeof showToast === "function") {
      showToast(`Scanned Tracking ID: ${clean}`, "success");
    }
  };

  // Listen globally on PC for USB / Bluetooth hardware barcode scanner gun
  useHardwareBarcodeScanner({
    onScan: (code) => handleScannedBarcode(code, "hardware"),
    enabled: !isPickupSelected && isPacked && !isSaving,
    playSound: false,
  });

  const validateAwb = (val) => {
    const clean = (val || "").replace(/\s+/g, "").trim();
    if (!clean) {
      return { valid: false, error: "Please enter a tracking ID." };
    }
    if (clean.length < 6 || clean.length > 30) {
      return { valid: false, error: "Tracking ID must be between 6 and 30 characters." };
    }
    if (!/^[a-zA-Z0-9-]+$/.test(clean)) {
      return { valid: false, error: "Tracking ID can only contain letters, numbers, and hyphens." };
    }
    return { valid: true, value: clean };
  };

  // ── Stage 1: Mark as Packed ──
  const handleMarkPacked = async () => {
    if (savingAction || !order?.id) return;
    setSavingAction("pack");
    try {
      const now = new Date().toISOString();
      const updates = {
        is_packed: true,
        packed_at: now,
      };

      await orderService.setOrderPacked(order.id, true);
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updates);
      }
      if (typeof showToast === "function") {
        showToast("Order marked as packed!", "success");
      }
    } catch (err) {
      console.error("Failed to mark packed:", err);
      if (typeof showToast === "function") {
        showToast("Failed to mark order as packed: " + (err.message || err), "error");
      }
    } finally {
      setSavingAction(null);
    }
  };

  // ── Stage 2: Save & Mark as Shipped ──
  const handleSaveAndShip = async (e) => {
    e?.preventDefault();
    if (savingAction || !order?.id) return;

    if (!isPacked) {
      if (typeof showToast === "function") {
        showToast("Please mark the order as packed first.", "error");
      }
      return;
    }

    const validation = validateAwb(manualAwb);
    if (!validation.valid) {
      setAwbError(validation.error);
      if (typeof showToast === "function") {
        showToast(validation.error, "error");
      }
      return;
    }

    const trackingId = validation.value;
    const courier = (manualCourierName || "").trim() || "Franch Express";
    const trackingUrl = getTrack123Url(trackingId, courier).replace(/indian-post/g, "india-post");

    const confirmed = window.confirm(`Save tracking ID ${trackingId}?`);
    if (!confirmed) return;

    setSavingAction("ship");
    try {
      const now = new Date().toISOString();
      const updates = {
        manual_awb: trackingId,
        manual_courier_name: courier,
        manual_tracking_url: trackingUrl,
        tracking_url: trackingUrl,
        status: "Shipped",
        shipped_at: now,
        waybill: trackingId,
        courier_name: courier,
        delivery_status: "Shipped",
        fulfillment_type: "manual",
        shipment_error: null,
      };

      await orderService.markManualOrderShipped(order.id, {
        manualAwb: trackingId,
        manualCourierName: courier,
        manualTrackingUrl: trackingUrl,
        shippedAt: now,
      });

      // Dispatch WhatsApp notification only after tracking save succeeds
      let waSuccess = false;
      let waError = "";
      try {
        const waRes = await whatsappService.sendManualOrderShippingNotification({
          order: { ...order, ...updates },
          courierName: courier,
          trackingId,
          trackingUrl,
          force: false,
        });
        if (waRes?.success) {
          waSuccess = !waRes.skipped;
          updates.whatsapp_tracking_sent_at = new Date().toISOString();
        } else if (waRes?.error) {
          waError = waRes.error;
          console.warn("[ManualShippingCard] WhatsApp notification warning:", waRes.error);
        }
      } catch (waErr) {
        waError = waErr?.message || String(waErr);
        console.warn("[ManualShippingCard] WhatsApp notification error:", waErr);
      }

      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updates);
      }
      setIsEditingTracking(false);
      if (typeof showToast === "function") {
        if (waError) {
          showToast(`Tracking saved, but WhatsApp notification failed: ${waError}`, "error");
        } else if (waSuccess) {
          showToast(`Tracking ID saved! Order marked as Shipped (${courier}) • WhatsApp notification sent!`, "success");
        } else {
          showToast(`Tracking ID saved! Order marked as Shipped (${courier}).`, "success");
        }
      }
    } catch (err) {
      console.error("Failed to save tracking:", err);
      if (typeof showToast === "function") {
        showToast("Failed to save tracking: " + (err.message || err), "error");
      }
    } finally {
      setSavingAction(null);
    }
  };

  // ── Stage 2 (Edit): Update Tracking ID (without altering shipped_at) ──
  const handleUpdateTracking = async (e) => {
    e?.preventDefault();
    if (savingAction || !order?.id) return;

    const validation = validateAwb(manualAwb);
    if (!validation.valid) {
      setAwbError(validation.error);
      if (typeof showToast === "function") {
        showToast(validation.error, "error");
      }
      return;
    }

    const trackingId = validation.value;
    const courier = (manualCourierName || "").trim() || "Franch Express";
    const trackingUrl = getTrack123Url(trackingId, courier).replace(/indian-post/g, "india-post");

    const confirmed = window.confirm(`Save tracking ID ${trackingId}?`);
    if (!confirmed) return;

    setSavingAction("edit");
    try {
      // NOTE: Editing must NOT change shipped_at!
      const shouldMarkShipped = !isDelivered && !isCancelled && !isRefunded;
      const updates = {
        manual_awb: trackingId,
        manual_courier_name: courier,
        manual_tracking_url: trackingUrl,
        tracking_url: trackingUrl,
        waybill: trackingId,
        courier_name: courier,
        ...(shouldMarkShipped ? { status: "Shipped", delivery_status: "Shipped" } : {}),
      };

      await orderService.updateManualTracking(order.id, {
        manualAwb: trackingId,
        manualCourierName: courier,
        manualTrackingUrl: trackingUrl,
        ...(shouldMarkShipped ? { status: "Shipped", deliveryStatus: "Shipped" } : {}),
      });

      // Dispatch WhatsApp notification on tracking update
      let waSuccess = false;
      let waError = "";
      try {
        const waRes = await whatsappService.sendManualOrderShippingNotification({
          order: { ...order, ...updates },
          courierName: courier,
          trackingId,
          trackingUrl,
          force: false,
        });
        if (waRes?.success) {
          waSuccess = !waRes.skipped;
          updates.whatsapp_tracking_sent_at = new Date().toISOString();
        } else if (waRes?.error) {
          waError = waRes.error;
          console.warn("[ManualShippingCard] WhatsApp notification warning:", waRes.error);
        }
      } catch (waErr) {
        waError = waErr?.message || String(waErr);
        console.warn("[ManualShippingCard] WhatsApp notification error:", waErr);
      }

      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updates);
      }
      setIsEditingTracking(false);
      if (typeof showToast === "function") {
        if (waError) {
          showToast(`Tracking updated, but WhatsApp notification failed: ${waError}`, "error");
        } else if (waSuccess) {
          showToast("Tracking ID updated and WhatsApp notification sent!", "success");
        } else {
          showToast("Tracking ID updated successfully!", "success");
        }
      }
    } catch (err) {
      console.error("Failed to update tracking:", err);
      if (typeof showToast === "function") {
        showToast("Failed to update tracking: " + (err.message || err), "error");
      }
    } finally {
      setSavingAction(null);
    }
  };

  // ── Manual / On-Demand WhatsApp Dispatch ──
  const handleResendWhatsApp = async () => {
    if (sendingWa || !order?.id) return;
    const courierCheck = order.manual_courier_name || order.courier_name || "Franch Express";
    if (isFromShopCourier(courierCheck)) {
      if (typeof showToast === "function") {
        showToast("WhatsApp courier tracking is skipped for From Shop pickup orders.", "info");
      }
      return;
    }
    setSendingWa(true);
    try {
      const courier = order.manual_courier_name || order.courier_name || "Franch Express";
      const awb = order.manual_awb || order.waybill || "";
      const existingUrl = order.manual_tracking_url || order.tracking_url || "";
      const isStCourier = String(courier).toLowerCase().includes("st");
      const shouldRegenerate = !existingUrl || existingUrl === "https://stcourier.com" || existingUrl.includes("17track.net") || existingUrl.includes("indiapost.gov.in") || existingUrl.includes("indian-post") || (isStCourier && existingUrl.includes("track123.com"));
      let trackingUrl = !shouldRegenerate && existingUrl
        ? existingUrl
        : (awb ? getTrack123Url(awb, courier) : "");
      if (trackingUrl) {
        trackingUrl = trackingUrl.replace(/indian-post/g, "india-post");
      }

      const waRes = await whatsappService.sendManualOrderShippingNotification({
        order,
        courierName: courier,
        trackingId: awb,
        trackingUrl,
        force: true, // Bypass duplicate guard on manual click
      });

      if (waRes?.success) {
        const sentAt = new Date().toISOString();
        if (typeof onOrderUpdated === "function") {
          onOrderUpdated({ whatsapp_tracking_sent_at: sentAt });
        }
        if (typeof showToast === "function") {
          showToast("WhatsApp message delivered to customer!", "success");
        }
      } else {
        if (typeof showToast === "function") {
          showToast(`WhatsApp dispatch failed: ${waRes?.error || "Unknown error"}`, "error");
        }
      }
    } catch (err) {
      if (typeof showToast === "function") {
        showToast(`WhatsApp error: ${err.message || err}`, "error");
      }
    } finally {
      setSendingWa(false);
    }
  };


  // ── Stage 3 / Direct Pickup: Mark From Shop Order as Delivered ──
  const handleMarkShopPickupDelivered = async () => {
    if (savingAction || !order?.id || isDelivered || isCancelled || isRefunded) return;

    const confirmed = window.confirm(
      "Mark this order as Delivered (From Shop pickup)? No courier tracking will be required."
    );
    if (!confirmed) return;

    setSavingAction("deliver");
    try {
      const now = new Date().toISOString();
      const packedAt = order?.packed_at || now;
      const updates = {
        status: "Delivered",
        delivered_at: now,
        delivery_status: "Delivered",
        fulfillment_type: "manual",
        manual_courier_name: "From Shop",
        courier_name: "From Shop",
        manual_awb: null,
        waybill: null,
        manual_tracking_url: null,
        tracking_url: null,
        is_packed: true,
        packed_at: packedAt,
      };

      await orderService.markShopPickupDelivered(order.id, {
        packedAt,
        deliveredAt: now,
      });

      setIsEditingTracking(false);
      setManualAwb("");
      setAwbError("");
      setManualCourierName("From Shop");

      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updates);
      }
      if (typeof showToast === "function") {
        showToast("Order marked as Delivered (From Shop pickup)!", "success");
      }
    } catch (err) {
      console.error("Failed to mark shop pickup delivered:", err);
      if (typeof showToast === "function") {
        showToast("Failed to mark order as delivered: " + (err.message || err), "error");
      }
    } finally {
      setSavingAction(null);
    }
  };

  // ── Stage 3: Mark as Delivered ──
  const handleMarkDelivered = async () => {
    if (savingAction || !order?.id) return;

    const confirmed = window.confirm("Mark this order as Delivered?");
    if (!confirmed) return;

    setSavingAction("deliver");
    try {
      const now = new Date().toISOString();
      const updates = {
        status: "Delivered",
        delivered_at: now,
        delivery_status: "Delivered",
      };

      await orderService.markOrderDelivered(order.id, now);
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updates);
      }
      if (typeof showToast === "function") {
        showToast("Order marked as Delivered!", "success");
      }
    } catch (err) {
      console.error("Failed to mark delivered:", err);
      if (typeof showToast === "function") {
        showToast("Failed to mark order as delivered: " + (err.message || err), "error");
      }
    } finally {
      setSavingAction(null);
    }
  };

  return (
    <div className="msc" id="admin-manual-shipping-card">
      {/* Card Header */}
      <div className="msc__header">
        <h2 className="msc__title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8b0030" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="1" y="3" width="15" height="13" />
            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
            <circle cx="5.5" cy="18.5" r="2.5" />
            <circle cx="18.5" cy="18.5" r="2.5" />
          </svg>
          Shipping & Fulfillment
        </h2>
        <span className={`msc__badge ${isSavedFromShop ? "msc__badge--shop" : ""}`} id="msc-fulfillment-badge">
          <span className="msc__badge-dot" />
          {isSavedFromShop ? "From Shop" : "Manual Courier"}
        </span>
      </div>

      {/* Overview Grid */}
      <div className="msc__info-grid">
        <span className="msc__info-label">Courier Partner:</span>
        <span className="msc__info-value" id="msc-info-courier">
          {order?.manual_courier_name || order?.courier_name || "Franch Express"}
        </span>

        <span className="msc__info-label">Packing Status:</span>
        <span className="msc__info-value" id="msc-info-packed">
          {isPacked ? (
            <span style={{ color: "#16a34a" }}>
              Packed ✓ {order?.packed_at && <span style={{ fontSize: "11.5px", color: "#64748b", fontWeight: 400 }}>({formatDateTime(order.packed_at)})</span>}
            </span>
          ) : (
            <span style={{ color: "#d97706" }}>Not packed</span>
          )}
        </span>

        <span className="msc__info-label">Shipping Status:</span>
        <span className="msc__info-value" id="msc-info-status">
          <span
            style={{
              padding: "2px 8px",
              borderRadius: "4px",
              fontSize: "12px",
              fontWeight: 600,
              backgroundColor: isDelivered ? "#dcfce7" : isShipped ? "#fef9c3" : isPaid ? "#e0f2fe" : "#f1f5f9",
              color: isDelivered ? "#16a34a" : isShipped ? "#a16207" : isPaid ? "#0369a1" : "#475569",
            }}
          >
            {isDelivered ? "Delivered" : isShipped ? "Shipped" : (order?.status || "Pending")}
          </span>
        </span>

        {hasSavedTracking && (
          <>
            <span className="msc__info-label">Tracking ID / AWB:</span>
            <span className="msc__info-value" id="msc-info-awb">
              <span className="msc__tracking-pill">{order.manual_awb}</span>
            </span>
          </>
        )}

        {order?.shipped_at && (
          <>
            <span className="msc__info-label">Shipped At:</span>
            <span className="msc__info-value" id="msc-info-shipped-at">
              {formatDateTime(order.shipped_at)}
            </span>
          </>
        )}

        {order?.delivered_at && (
          <>
            <span className="msc__info-label">Delivered At:</span>
            <span className="msc__info-value" id="msc-info-delivered-at">
              {formatDateTime(order.delivered_at)}
            </span>
          </>
        )}

        {order?.whatsapp_tracking_sent_at && (
          <>
            <span className="msc__info-label">WhatsApp Status:</span>
            <span className="msc__info-value" id="msc-info-whatsapp-sent">
              <span style={{ color: "#16a34a", fontWeight: 600 }}>Sent ✓</span>{" "}
              <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                ({formatDateTime(order.whatsapp_tracking_sent_at)})
              </span>
            </span>
          </>
        )}
      </div>

      {/* 3 Stages Container */}
      <div className="msc__stages">
        {/* ── STAGE 1: PACKED ── */}
        <div
          className={`msc__stage ${isPacked
            ? "msc__stage--completed"
            : isPaid
              ? "msc__stage--active"
              : "msc__stage--locked"
            }`}
          id="msc-stage-1"
        >
          <div className="msc__stage-header">
            <div className="msc__stage-meta">
              <div className="msc__stage-num">
                {isPacked ? "✓" : "1"}
              </div>
              <span className="msc__stage-name">Stage 1: Parcel Packing</span>
            </div>
            <span
              className={`msc__stage-badge ${isPacked
                ? "msc__stage-badge--done"
                : isPaid
                  ? "msc__stage-badge--active"
                  : "msc__stage-badge--pending"
                }`}
            >
              {isPacked ? "Packed" : isPaid ? "Action Required" : "Pending"}
            </span>
          </div>

          <div className="msc__stage-body">
            {isPaid && !isPacked && (
              <>
                <p className="msc__stage-desc">
                  Verify items and mark parcel as packed to unlock tracking entry.
                </p>
                <button
                  type="button"
                  id="msc-mark-packed-btn"
                  className="msc__btn msc__btn--pack"
                  onClick={handleMarkPacked}
                  disabled={isSaving}
                >
                  {savingAction === "pack" ? (
                    <>
                      <span className="msc__spinner" /> Marking as Packed...
                    </>
                  ) : (
                    <>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Mark as Packed
                    </>
                  )}
                </button>
              </>
            )}

            {isPacked && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#16a34a", fontWeight: "600" }}>
                <span>✓ Order is packed and ready for dispatch.</span>
                {order?.packed_at && (
                  <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "400" }}>
                    ({formatDateTime(order.packed_at)})
                  </span>
                )}
              </div>
            )}

            {!isPaid && !isPacked && (
              <p className="msc__stage-desc">
                Order status is <strong>{order?.status}</strong>. Mark as Packed is available when status is Paid.
              </p>
            )}
          </div>
        </div>

        {/* ── STAGE 2: TRACKING / FROM SHOP PICKUP ── */}
        <div
          className={`msc__stage ${(hasSavedTracking || (isDelivered && isSavedFromShop)) && !isEditingTracking
            ? "msc__stage--completed"
            : !isDelivered && !isCancelled && !isRefunded
              ? "msc__stage--active"
              : "msc__stage--locked"
            }`}
          id="msc-stage-2"
        >
          <div className="msc__stage-header">
            <div className="msc__stage-meta">
              <div className="msc__stage-num">
                {(hasSavedTracking || (isDelivered && isSavedFromShop)) ? "✓" : "2"}
              </div>
              <span className="msc__stage-name">
                {(isSavedFromShop || isPickupSelected) ? "Stage 2: Shop Pickup / Courier" : "Stage 2: Courier Tracking"}
              </span>
            </div>
            <span
              className={`msc__stage-badge ${(hasSavedTracking || (isDelivered && isSavedFromShop))
                ? "msc__stage-badge--done"
                : (isPacked || isPickupSelected)
                  ? "msc__stage-badge--active"
                  : "msc__stage-badge--pending"
                }`}
            >
              {isDelivered && isSavedFromShop
                ? "From Shop"
                : hasSavedTracking
                  ? (isEditingTracking ? "Editing" : "Shipped")
                  : isPickupSelected
                    ? "Shop Pickup"
                    : isPacked
                      ? "Ready to Ship"
                      : "Locked"}
            </span>
          </div>

          <div className="msc__stage-body">
            {/* When completed directly via From Shop pickup */}
            {isDelivered && isSavedFromShop && !isEditingTracking ? (
              <div className="msc__readonly-box">
                <div>
                  <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#15803d", marginBottom: "2px" }}>
                    Collected From Shop (Direct Pickup)
                  </div>
                  <div style={{ fontSize: "12px", color: "#64748b" }}>
                    Customer collected this order directly from the store.
                  </div>
                </div>
              </div>
            ) : hasSavedTracking && !isEditingTracking ? (
              <div>
                <div className="msc__readonly-box">
                  <div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginBottom: "4px" }}>
                      Carrier: <strong>{order.manual_courier_name || order.courier_name || "Franch Express"}</strong>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className="msc__tracking-pill" id="msc-readonly-awb">{order.manual_awb || order.waybill}</span>
                      {(order?.manual_tracking_url || order?.tracking_url || order?.manual_awb || order?.waybill) && (() => {
                        const savedCourierName = order.manual_courier_name || order.courier_name || "Franch Express";
                        const savedCourierConfig = getCourierConfig(savedCourierName);
                        const awb = order.manual_awb || order.waybill;
                        const existingUrl = order.manual_tracking_url || order.tracking_url || "";
                        const isStCourier = savedCourierConfig.id === "st-courier";
                        let displayUrl = (existingUrl && !existingUrl.includes("17track.net") && !existingUrl.includes("indiapost.gov.in") && !existingUrl.includes("indian-post") && !(isStCourier && existingUrl.includes("track123.com")))
                          ? existingUrl
                          : getTrack123Url(awb, savedCourierName);
                        if (displayUrl) {
                          displayUrl = displayUrl.replace(/indian-post/g, "india-post");
                        }
                        const linkLabel = savedCourierConfig.id === "st-courier"
                          ? `Track on ${savedCourierConfig.label} ↗`
                          : "Track on Track123 ↗";

                        return (
                          <a
                            href={displayUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: "12px", color: "#8b0030", textDecoration: "underline" }}
                            id="msc-readonly-track-link"
                          >
                            {linkLabel}
                          </a>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={handleResendWhatsApp}
                        disabled={sendingWa}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          backgroundColor: "#25D366",
                          color: "#fff",
                          border: "none",
                          borderRadius: "4px",
                          padding: "2px 8px",
                          fontSize: "11px",
                          fontWeight: "600",
                          cursor: sendingWa ? "not-allowed" : "pointer",
                          opacity: sendingWa ? 0.7 : 1,
                        }}
                        title={
                          order?.whatsapp_tracking_sent_at
                            ? `Resend WhatsApp notification (last sent: ${formatDateTime(order.whatsapp_tracking_sent_at)})`
                            : "Send WhatsApp shipping notification to customer"
                        }
                      >
                        {sendingWa
                          ? "Sending WA..."
                          : order?.whatsapp_tracking_sent_at
                            ? "Resend WhatsApp"
                            : "Send WhatsApp"}
                      </button>
                      {order?.whatsapp_tracking_sent_at && (
                        <span
                          style={{
                            fontSize: "11px",
                            color: "#16a34a",
                            fontWeight: 500,
                          }}
                          title={`WhatsApp sent at ${formatDateTime(order.whatsapp_tracking_sent_at)}`}
                        >
                          ✓ WA Sent
                        </span>
                      )}
                    </div>
                    {order?.shipped_at && (
                      <span className="msc__shipped-time">
                        Shipped on {formatDateTime(order.shipped_at)}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      id="msc-scan-tracking-btn"
                      className="msc__btn msc__btn--scan-edit"
                      onClick={() => {
                        setIsEditingTracking(true);
                        setIsScannerOpen(true);
                      }}
                      disabled={isSaving || isCancelled || isRefunded}
                      title="Scan new barcode to update tracking ID"
                    >
                      <TbScan size={14} />
                      <span>Scan Barcode</span>
                    </button>
                    <button
                      type="button"
                      id="msc-edit-tracking-btn"
                      className="msc__btn msc__btn--edit"
                      onClick={() => {
                        setIsEditingTracking(true);
                        setManualAwb(order.manual_awb || order.waybill || "");
                        setManualCourierName(getCourierConfig(order.manual_courier_name || order.courier_name).label);
                        setAwbError("");
                      }}
                      disabled={isSaving || isCancelled || isRefunded}
                      title="Edit tracking ID (preserves shipped timestamp)"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* When tracking is NOT saved yet, or admin clicked Edit */
              <form onSubmit={hasSavedTracking ? handleUpdateTracking : handleSaveAndShip}>
                <p className="msc__stage-desc">
                  {hasSavedTracking
                    ? "Update tracking ID to correct any typos, or switch to From Shop for store pickup."
                    : isPickupSelected
                      ? "Customer is buying or collecting this website order directly from the shop."
                      : "Choose a courier partner (or From Shop for in-store pickup). Barcode scanner input is accepted."}
                </p>

                <div className="msc__form-grid">
                  <div className="msc__form-group" style={isPickupSelected ? { gridColumn: "1 / -1" } : undefined}>
                    <label className="msc__label" htmlFor="msc-courier-input">
                      Courier Partner / Fulfillment <span style={{ color: "#dc2626" }}>*</span>
                    </label>
                    <select
                      id="msc-courier-input"
                      className="msc__input msc__select"
                      value={selectedCourier.label}
                      onChange={(e) => {
                        setManualCourierName(e.target.value);
                        if (awbError) setAwbError("");
                      }}
                      disabled={isDelivered || isCancelled || isRefunded || isSaving}
                    >
                      {COURIER_OPTIONS.map((c) => (
                        <option key={c.id} value={c.label}>
                          {c.label}
                        </option>
                      ))}
                    </select>

                    {selectedCourier.officialUrl ? (
                      <div className="msc__courier-meta">
                        <span className="msc__courier-meta-title">Official Portal:</span>
                        <a
                          href={selectedCourier.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="msc__courier-portal-link"
                        >
                          {selectedCourier.label} Website ↗
                        </a>
                      </div>
                    ) : (
                      <div className="msc__courier-meta">
                        <span className="msc__courier-meta-title">Direct Store Pickup · No AWB or shipping link needed</span>
                      </div>
                    )}
                  </div>

                  {!isPickupSelected && (
                  <div className="msc__form-group">
                    <div className="msc__label-with-scanner">
                      <label className="msc__label" htmlFor="msc-awb-input">
                        Tracking ID / AWB Number <span style={{ color: "#dc2626" }}>*</span>
                      </label>
                      <button
                        type="button"
                        id="msc-scan-open-btn"
                        className="msc__scan-trigger-btn"
                        onClick={() => setIsScannerOpen(true)}
                        disabled={!isPacked || isSaving}
                        title={isMobile ? "Scan barcode using phone camera" : "Scan barcode with camera or PC barcode gun"}
                      >
                        {isMobile ? <FiCamera size={13} /> : <TbBarcode size={14} />}
                        <span>{isMobile ? "Scan with Camera" : "Scan Barcode"}</span>
                      </button>
                    </div>

                    <div className="msc__input-scanner-wrap">
                      <input
                        id="msc-awb-input"
                        type="text"
                        className={`msc__input ${awbError ? "msc__input--error" : ""} ${scanSuccessFlash ? "msc__input--scanned" : ""}`}
                        value={manualAwb}
                        onChange={handleAwbChange}
                        disabled={!isPacked || isSaving}
                        placeholder={isMobile ? `Enter or scan ${selectedCourier.label} AWB` : selectedCourier.placeholder}
                        maxLength={30}
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        id="msc-input-quick-scan"
                        className="msc__input-icon-btn"
                        onClick={() => setIsScannerOpen(true)}
                        disabled={!isPacked || isSaving}
                        title={isMobile ? "Scan barcode with camera" : "Scan barcode (Camera or PC Gun)"}
                        aria-label="Scan barcode"
                      >
                        <TbScan size={16} />
                      </button>
                    </div>

                    {scanSuccessFlash && (
                      <div className="msc__scan-success-badge">
                        ✓ Scanned: <strong>{lastScannedCode}</strong>{" "}
                        <span style={{ fontSize: "11px", opacity: 0.9 }}>
                          {lastScanSource === "hardware" ? "(PC Barcode Gun)" : "(Camera Scanner)"}
                        </span>
                      </div>
                    )}

                    {awbError ? (
                      <span className="msc__error-text">{awbError}</span>
                    ) : (
                      <div className="msc__scanner-hint-row">
                        <span className="msc__hint">
                          6–30 characters. Spaces stripped automatically.
                        </span>
                        {!isMobile && (
                          <span
                            className="msc__hw-ready-pill"
                            title="Hardware barcode scanner gun active. Pull trigger on parcel barcode to auto-fill."
                          >
                            <span className="msc__hw-ready-dot" />
                            PC Scanner Gun Ready
                          </span>
                        )}
                      </div>
                    )}
                    {manualAwb.trim().length >= 4 ? (
                      <div className="msc__tracking-preview-box">
                        <span className="msc__tracking-preview-title">
                          {selectedCourier.id === "st-courier"
                            ? `${selectedCourier.label} Tracking Link:`
                            : `Track123 Tracking Link (${selectedCourier.label}):`}
                        </span>
                        <a
                          href={(selectedCourier.trackingUrl || selectedCourier.track123Url)(manualAwb.trim()).replace(/indian-post/g, "india-post")}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="msc__tracking-preview-link"
                        >
                          {(selectedCourier.trackingUrl || selectedCourier.track123Url)(manualAwb.trim()).replace(/indian-post/g, "india-post")} ↗
                        </a>
                      </div>
                    ) : (
                      <div className="msc__tracking-preview-hint">
                        <span>Select courier above and enter tracking ID to generate live tracking link.</span>
                      </div>
                    )}
                  </div>
                  )}
                </div>

                {isPickupSelected ? (
                  <div className="msc__shop-pickup-box">
                    <p className="msc__shop-pickup-text">
                      Customer ordered on the website and received the product directly from the shop. No courier tracking ID or shipping WhatsApp message will be sent.
                    </p>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        id="msc-shop-pickup-deliver-btn"
                        className="msc__btn msc__btn--deliver"
                        onClick={handleMarkShopPickupDelivered}
                        disabled={isDelivered || isCancelled || isRefunded || isSaving}
                      >
                        {savingAction === "deliver" ? (
                          <>
                            <span className="msc__spinner" /> Marking as Delivered...
                          </>
                        ) : (
                          <>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                            Mark as Delivered (From Shop)
                          </>
                        )}
                      </button>

                      {isEditingTracking && (
                        <button
                          type="button"
                          id="msc-cancel-edit-btn"
                          className="msc__btn msc__btn--secondary"
                          onClick={() => {
                            setIsEditingTracking(false);
                            setManualAwb(order.manual_awb || order.waybill || "");
                            setManualCourierName(getCourierConfig(order.manual_courier_name || order.courier_name).label);
                            setAwbError("");
                          }}
                          disabled={isSaving}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {!isPacked && !hasSavedTracking && (
                      <p style={{ fontSize: "12px", color: "#b45309", margin: "0 0 10px 0" }}>
                        ⚠️ Please mark the order as packed above to enable courier tracking entry (or choose From Shop for direct store pickup).
                      </p>
                    )}

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                      <button
                        type="submit"
                        id="msc-submit-tracking-btn"
                        className="msc__btn msc__btn--primary"
                        disabled={!isPacked || isSaving}
                      >
                        {isSaving && (savingAction === "ship" || savingAction === "edit") ? (
                          <>
                            <span className="msc__spinner" /> Saving...
                          </>
                        ) : hasSavedTracking ? (
                          "Update Tracking ID"
                        ) : (
                          "Save & Mark as Shipped"
                        )}
                      </button>

                      {isEditingTracking && (
                        <button
                          type="button"
                          id="msc-cancel-edit-btn"
                          className="msc__btn msc__btn--secondary"
                          onClick={() => {
                            setIsEditingTracking(false);
                            setManualAwb(order.manual_awb || order.waybill || "");
                            setManualCourierName(getCourierConfig(order.manual_courier_name || order.courier_name).label);
                            setAwbError("");
                          }}
                          disabled={isSaving}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </>
                )}
              </form>
            )}
          </div>
        </div>

        {/* ── STAGE 3: DELIVERED ── */}
        <div
          className={`msc__stage ${isDelivered
            ? "msc__stage--completed"
            : isShipped
              ? "msc__stage--active"
              : "msc__stage--locked"
            }`}
          id="msc-stage-3"
        >
          <div className="msc__stage-header">
            <div className="msc__stage-meta">
              <div className="msc__stage-num">
                {isDelivered ? "✓" : "3"}
              </div>
              <span className="msc__stage-name">Stage 3: Order Delivery</span>
            </div>
            <span
              className={`msc__stage-badge ${isDelivered
                ? "msc__stage-badge--done"
                : isShipped
                  ? "msc__stage-badge--active"
                  : "msc__stage-badge--pending"
                }`}
            >
              {isDelivered ? "Delivered" : isShipped ? "In Transit" : "Pending"}
            </span>
          </div>

          <div className="msc__stage-body">
            {isShipped && (
              <>
                <p className="msc__stage-desc">
                  Once the external courier confirms package handover to the customer, mark the order as Delivered.
                </p>
                <button
                  type="button"
                  id="msc-mark-delivered-btn"
                  className="msc__btn msc__btn--deliver"
                  onClick={handleMarkDelivered}
                  disabled={isSaving}
                >
                  {savingAction === "deliver" ? (
                    <>
                      <span className="msc__spinner" /> Marking as Delivered...
                    </>
                  ) : (
                    <>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Mark as Delivered
                    </>
                  )}
                </button>
              </>
            )}

            {isDelivered && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#16a34a", fontWeight: "600" }}>
                <span>
                  {isSavedFromShop
                    ? "✓ Order collected directly from shop by customer."
                    : "✓ Order has been safely delivered to customer."}
                </span>
                {order?.delivered_at && (
                  <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "400" }}>
                    ({formatDateTime(order.delivered_at)})
                  </span>
                )}
              </div>
            )}

            {!isShipped && !isDelivered && (
              <p className="msc__stage-desc">
                {isPickupSelected
                  ? "Click \"Mark as Delivered (From Shop)\" above once the customer collects the product."
                  : "Available after the order has been shipped with tracking details."}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Barcode Scanner Modal (Camera & PC Scanner Gun) */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleScannedBarcode}
        title="Tracking Barcode Scanner"
      />
    </div>
  );
}
