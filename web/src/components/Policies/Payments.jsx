import React, { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import './Policy.css';
import SiteHeader from '../SiteHeader';
import SEO from '../SEO';

const SiteFooter = lazy(() => import('../SiteFooter'));

const LoadingSkeleton = ({ height = '200px' }) => (
  <div style={{ height, background: '#f5f5f5', borderRadius: '8px', margin: '16px 0' }} />
);

export default function Payments() {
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
        title="Payment Options"
        description="Learn about secure payment options at Anika Jewellery, including Razorpay UPI, cards, net banking, wallets, and payment FAQs."
        canonical="/payments"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'Payments', path: '/payments' },
        ]}
      />
      <SiteHeader activeLink="" onLinkClick={handleHeaderLinkClick} />

      <section className="policy-section">
        <div className="policy-card">
          <h1 className="policy-h1">Payment Options at Anika Jewellery</h1>
          <p className="policy-updated">Secure Online Checkout</p>

          <p className="policy-intro">
            Shopping at Anika Jewellery is simple and secure. We use Razorpay, one of India&apos;s trusted
            payment gateways, to process all online payments, so you can pay with the method you prefer.
          </p>

          <h2 className="policy-h2">Pay securely online with Razorpay</h2>
          <p className="policy-p">
            Choose from UPI, debit and credit cards, net banking, and popular wallets at checkout. Your
            payment details are encrypted and processed securely, and we never store your card information.
          </p>

          <h2 className="policy-h2">Cash on Delivery (COD)</h2>
          <p className="policy-p">
            Cash on Delivery is currently unavailable. We&apos;re working to bring it back, so check this
            page for updates.
          </p>
        </div>
      </section>

      <Suspense fallback={<LoadingSkeleton height="300px" />}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
