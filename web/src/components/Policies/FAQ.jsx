import React, { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import './Policy.css';
import SiteHeader from '../SiteHeader';
import SEO from '../SEO';

const SiteFooter = lazy(() => import('../SiteFooter'));

const LoadingSkeleton = ({ height = '200px' }) => (
  <div style={{ height, background: '#f5f5f5', borderRadius: '8px', margin: '16px 0' }} />
);

const WHATSAPP_URL = 'https://wa.me/919363631636';

export default function FAQ() {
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
        title="FAQs: Payment, Shipping & Returns | Anika Fashion Store"
        description="Find answers about payments, shipping and delivery, cancellations and returns at Anika Fashion Store. Pay securely with Razorpay and get delivery in 2-3 days."
        canonical="/faq"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'FAQ', path: '/faq' },
        ]}
      />
      <SiteHeader activeLink="" onLinkClick={handleHeaderLinkClick} />

      <section className="policy-section">
        <div className="policy-card">
          <h1 className="policy-h1">Frequently Asked Questions | Anika Fashion Store</h1>
          <p className="policy-updated">Payments · Shipping &amp; Delivery · Cancellations &amp; Returns</p>

          <p className="policy-intro">
            Have a question about your order? Find quick answers below on payments, shipping, and
            cancellations and returns.
          </p>

          <h2 className="policy-h2">Payment FAQs</h2>

          <p className="policy-p">
            <strong>What payment methods do you accept?</strong>
            <br />
            We accept online payments through Razorpay, including UPI, debit and credit cards, net banking
            and wallets. The options available are shown at checkout.
          </p>

          <p className="policy-p">
            <strong>Is Cash on Delivery (COD) available?</strong>
            <br />
            COD is currently unavailable. You can pay securely online with Razorpay.
          </p>

          <p className="policy-p">
            <strong>Is it safe to pay on Anika Fashion Store?</strong>
            <br />
            Yes. All payments are processed through Razorpay, a trusted payment gateway. Your payment details
            are encrypted, and we do not store your card information.
          </p>

          <p className="policy-p">
            <strong>Can I pay using UPI?</strong>
            <br />
            Yes, UPI is available at checkout through Razorpay.
          </p>

          <p className="policy-p">
            <strong>My payment failed but the money was deducted. What should I do?</strong>
            <br />
            The amount is usually refunded to your original payment method within 3–5 working days. If you
            don&apos;t receive it, contact us on WhatsApp at{' '}
            <a href={WHATSAPP_URL} className="policy-link" target="_blank" rel="noopener noreferrer">
              +91 93636 31636
            </a>
            .
          </p>

          <h2 className="policy-h2">Shipping FAQs</h2>

          <p className="policy-p">
            <strong>Which courier services do you use?</strong>
            <br />
            We ship with Franch Express, Indian Post and ST Courier.
          </p>

          <p className="policy-p">
            <strong>How long does delivery take?</strong>
            <br />
            Most orders are delivered within 2-3 working days after dispatch. Remote areas may take slightly
            longer.
          </p>

          <p className="policy-p">
            <strong>Do you deliver on Sundays?</strong>
            <br />
            No. Sunday is our holiday, so there are no dispatches or deliveries on that day. Orders placed
            on Sunday are processed on the next working day.
          </p>

          <p className="policy-p">
            <strong>How can I track my order?</strong>
            <br />
            After your order is shipped, we will send you the tracking details by email and WhatsApp.
          </p>

          <p className="policy-p">
            <strong>What if my order is delayed?</strong>
            <br />
            Delays can sometimes happen because of weather, festivals or courier issues. Please contact us on{' '}
            <a href={WHATSAPP_URL} className="policy-link" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>{' '}
            and we will help you. Please note that delays in delivery are not eligible for return.
          </p>

          <h2 className="policy-h2">Cancellation &amp; Returns FAQs</h2>

          <p className="policy-p">
            <strong>Can I return a product if I don&apos;t like it or it doesn&apos;t suit me?</strong>
            <br />
            No. We do not accept returns if the product doesn&apos;t suit you, you changed your mind, the
            order was placed by mistake, or someone else ordered on your behalf.
          </p>

          <p className="policy-p">
            <strong>Can I return bangles if the size or motif width doesn&apos;t fit?</strong>
            <br />
            No. Returns are not accepted for bangle size or motif width issues, so please check the size
            details carefully before ordering.
          </p>

          <p className="policy-p">
            <strong>When do you accept returns?</strong>
            <br />
            Only for damaged products or missing items.
          </p>

          <p className="policy-p">
            <strong>How do I request a return?</strong>
            <br />
            Within 24 hours of delivery, message us on{' '}
            <a href={WHATSAPP_URL} className="policy-link" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>{' '}
            with your name, Order ID and a 360° unboxing video.
          </p>

          <p className="policy-p">
            <strong>Why is the unboxing video compulsory?</strong>
            <br />
            The video helps us verify the issue fairly and quickly. It must be a continuous recording with no
            cuts or editing. Requests without it cannot be reviewed.
          </p>

          <p className="policy-p">
            <strong>What if I report the issue after 24 hours?</strong>
            <br />
            Requests made after 24 hours of delivery are not accepted. Repacked items are also not accepted.
          </p>

          <p className="policy-p">
            <strong>How do I send the product back after my request is approved?</strong>
            <br />
            Return the item within 48 hours of delivery using India Post, ST Courier, Franch Express or DTDC.
            Our team will share the return address. Once dispatched, send the tracking number to us on
            WhatsApp.
          </p>

          <p className="policy-p">
            <strong>Who pays the return shipping charges?</strong>
            <br />
            Shipping charges are calculated at checkout based on your delivery address and are shown on the
            payment page before you pay.
          </p>

          <p className="policy-p">
            <strong>Will I get a refund or a replacement?</strong>
            <br />
            After we receive and inspect the product, we will update you on WhatsApp. Replacements are
            shipped at no additional cost. Refunds, where applicable, are for the product price only.
          </p>

          <p className="policy-p">
            <strong>Are you going to accept returns if the product was damaged while wearing or trying it?</strong>
            <br />
            No. Damage caused while wearing or trying the product after delivery is not eligible for return.
          </p>

          <p className="policy-p">
            <strong>Can I cancel my order after placing it?</strong>
            <br />
            Orders can be cancelled before dispatch from your Orders page or by contacting us. Once shipped,
            they cannot be cancelled. You can also contact us on{' '}
            <a href={WHATSAPP_URL} className="policy-link" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>{' '}
            as soon as possible.
          </p>
        </div>
      </section>

      <Suspense fallback={<LoadingSkeleton height="300px" />}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
