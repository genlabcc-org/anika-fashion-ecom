import React, { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import './Policy.css';
import SiteHeader from '../SiteHeader';
import SEO from '../SEO';

const SiteFooter = lazy(() => import('../SiteFooter'));

const LoadingSkeleton = ({ height = '200px' }) => (
  <div style={{ height, background: '#f5f5f5', borderRadius: '8px', margin: '16px 0' }} />
);

export default function CancellationsReturns() {
  const navigate = useNavigate();

  const handleHeaderLinkClick = (link) => {
    if (link === 'Home') {
      navigate('/');
    } else {
      navigate(`/${link.toLowerCase()}`);
    }
  };

  return (
    <div className="policy-root">
      <SEO
        title="Cancellation & Returns Policy | Anika Fashion Store"
        description="Read Anika Fashion Store's cancellation and returns policy. Returns are accepted only for damaged or missing items, reported within 24 hours with an unboxing video."
        canonical="/cancellations-returns"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'Cancellations & Returns', path: '/cancellations-returns' },
        ]}
      />
      <SiteHeader activeLink="" onLinkClick={handleHeaderLinkClick} />

      <section className="policy-section">
        <div className="policy-card">
          <h1 className="policy-h1">Cancellation &amp; Returns Policy at Anika Fashion Store</h1>
          <p className="policy-updated">24-Hour Unboxing Video Verification Policy</p>

          <p className="policy-intro">
            At Anika Fashion Store, every piece is checked and packed with care before it leaves us. Please
            read this policy before placing your order, so you know exactly how cancellations, returns,
            replacements and refunds work.
          </p>

          <h2 className="policy-h2">Returns We Do Not Accept</h2>
          <p className="policy-p">We are unable to accept returns for the following reasons:</p>
          <ul className="policy-list">
            <li>The product does not suit you</li>
            <li>You changed your mind after ordering</li>
            <li>You ordered for someone else and they did not like it</li>
            <li>Someone placed the order on your behalf</li>
            <li>The order was placed by mistake</li>
            <li>Bangle size or motif width does not fit</li>
            <li>Delay in delivery</li>
            <li>The product was not received before your occasion date</li>
            <li>Damage caused while wearing or trying the product after delivery</li>
          </ul>

          <h2 className="policy-h2">Returns We Accept</h2>
          <p className="policy-p">Returns are accepted only in these two cases:</p>
          <ul className="policy-list">
            <li>Damaged products</li>
            <li>Missing items</li>
          </ul>

          <h2 className="policy-h2">How to Request a Return</h2>
          <p className="policy-p">
            Please raise your request within 24 hours of delivery by sending us a message on{' '}
            <a
              href="https://wa.me/919363631636"
              className="policy-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>{' '}
            with:
          </p>
          <ul className="policy-list">
            <li>Your name</li>
            <li>Your Order ID</li>
            <li>A 360° unboxing video</li>
          </ul>

          <p className="policy-p" style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
            Important conditions:
          </p>
          <ul className="policy-sub-list">
            <li>The unboxing video is compulsory. It must be a continuous recording, with no cuts or editing.</li>
            <li>Repacked items will not be accepted.</li>
            <li>Requests made after 24 hours of delivery will not be accepted.</li>
            <li>Packages returned without an unboxing video will not be considered for review.</li>
          </ul>

          <h2 className="policy-h2">Return Instructions (After Approval)</h2>
          <p className="policy-p">Once your request is approved:</p>
          <ul className="policy-list">
            <li>Return the item within 48 hours of delivery.</li>
            <li>You can send it through India Post, ST Courier, Franch Express or DTDC.</li>
            <li>
              Shipping charges are calculated at checkout based on your delivery address and are shown on
              the payment page before you pay.
            </li>
            <li>Our team will share the return address with you.</li>
            <li>After dispatching, please send the tracking number to us on WhatsApp.</li>
          </ul>

          <h2 className="policy-h2">Refund &amp; Replacement</h2>
          <ul className="policy-list">
            <li>After we receive and inspect the product, we will update you on the status through WhatsApp.</li>
            <li>Replacements are shipped at no additional cost.</li>
            <li>Refunds, where applicable, are processed for the product price only.</li>
          </ul>

          <h2 className="policy-h2">Order Cancellation</h2>
          <p className="policy-p">
            Orders can be cancelled before they are processed or dispatched, either from your Orders page or
            by contacting us on{' '}
            <a
              href="https://wa.me/919363631636"
              className="policy-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>{' '}
            as soon as possible. Once an order has been shipped, it cannot be cancelled. Eligible refunds for
            cancelled prepaid orders are processed to your original payment method within 3–5 working days.
          </p>
        </div>
      </section>

      <Suspense fallback={<LoadingSkeleton height="300px" />}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
