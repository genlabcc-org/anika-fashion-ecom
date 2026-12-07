import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Policy.css';
import SiteHeader from '../SiteHeader';
import SEO from '../SEO';
import { DEFAULT_STATE_KEY, shippingService } from '../../services/shippingService';

const SiteFooter = lazy(() => import('../SiteFooter'));

const LoadingSkeleton = ({ height = '200px' }) => (
  <div style={{ height, background: '#f5f5f5', borderRadius: '8px', margin: '16px 0' }} />
);

export default function ShippingPolicy() {
  const navigate = useNavigate();
  const [defaultRate, setDefaultRate] = useState(null);

  useEffect(() => {
    let active = true;
    shippingService
      .getRates()
      .then((rates) => {
        if (!active || !Array.isArray(rates)) return;
        const match = rates.find((r) => r.state === DEFAULT_STATE_KEY) || null;
        setDefaultRate(match);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleHeaderLinkClick = (link) => {
    if (link === 'Home') {
      navigate('/');
    } else {
      navigate(`/${link.toLowerCase()}`);
    }
  };

  const renderShippingChargesText = () => {
    if (!defaultRate) {
      return 'Shipping charges are calculated at checkout based on your delivery location and order value.';
    }
    const fee = Number(defaultRate.fee) || 0;
    const freeAbove =
      defaultRate.free_above != null && Number(defaultRate.free_above) > 0
        ? Number(defaultRate.free_above)
        : null;

    if (fee === 0) {
      return 'We offer free shipping on standard orders. Exact shipping applicability for your delivery location is shown at checkout.';
    }
    if (freeAbove != null) {
      return `Free shipping on orders above ₹${freeAbove}. A flat shipping fee of ₹${fee} applies to orders below that amount (exact charges by state are shown at checkout).`;
    }
    return `A standard shipping fee of ₹${fee} applies (exact charges by delivery location are shown at checkout).`;
  };

  return (
    <div className="policy-root">
      <SEO
        title="Shipping & Delivery Information | Anika Fashion Store"
        description="Get your Anika Fashion Store order in 2-3 working days. We ship with Franch Express, Indian Post and ST Courier, with order tracking on every shipment."
        canonical="/shipping-policy"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'Shipping & Delivery', path: '/shipping-policy' },
        ]}
      />
      <SiteHeader activeLink="" onLinkClick={handleHeaderLinkClick} />

      <section className="policy-section">
        <div className="policy-card">
          <h1 className="policy-h1">Shipping &amp; Delivery at Anika Fashion Store</h1>
          <p className="policy-updated">2–3 Working Days Delivery · Order Tracking Included</p>

          <p className="policy-intro">
            At Anika Fashion Store, we want your new favourite jewellery to reach you quickly and safely. Every order is
            carefully packed and shipped through trusted courier partners so it arrives in perfect condition.
          </p>

          <h2 className="policy-h2">Our Courier Partners</h2>
          <p className="policy-p">We deliver your orders through:</p>
          <ul className="policy-list">
            <li>Franch Express</li>
            <li>Indian Post</li> 
            <li>ST Courier</li>
          </ul>
          <p className="policy-p">
            We choose the best courier for your delivery location, so your order reaches you as smoothly as
            possible.
          </p>

          <h2 className="policy-h2">Delivery Time</h2>
          <p className="policy-p">
            Most orders are delivered within 2-3 working days after dispatch. Delivery time may vary slightly
            depending on your location, especially for remote areas.
          </p>

          <h2 className="policy-h2">Sunday Holiday</h2>
          <p className="policy-p">
            Sunday is our holiday, so orders are not dispatched or delivered on Sundays. Orders placed on
            Sunday are processed on the next working day.
          </p>

          <h2 className="policy-h2">Order Tracking</h2>
          <p className="policy-p">
            Once your order is shipped, you will receive the tracking details by email and WhatsApp. Use them
            to follow your parcel until it reaches your doorstep.
          </p>

          <h2 className="policy-h2">Shipping Charges</h2>
          <p className="policy-p">{renderShippingChargesText()}</p>
        </div>
      </section>

      <Suspense fallback={<LoadingSkeleton height="300px" />}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
