import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FiCheckCircle, FiX, FiMinus, FiPlus, FiTrash2 } from 'react-icons/fi';
import { useStore } from '../hooks/useStore';
import { maxCartQty, stockError } from '../utils/cartStock';
import { productSize } from '../utils/productOptions';
import { getOriginalImageUrl } from '../utils/imageUtils';
import Toast from './Toast';
import './CartDrawer.css';

const money = amount => '₹' + amount.toLocaleString('en-IN');

export default function CartDrawer() {
  const addedId = useStore(s => s.addedCartItemId);
  const items = useStore(s => s.cartItems);
  const busy = useStore(s => s.loadingCart);
  const updateQty = useStore(s => s.updateCartQty);
  const remove = useStore(s => s.removeFromCart);
  const close = useStore(s => s.closeCartDrawer);
  const error = useStore(s => s.cartError);
  const clearError = useStore(s => s.clearCartError);
  const dialog = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => close(), [location.key, close]);
  useEffect(() => {
    if (addedId == null) return;
    const panel = dialog.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.showModal();
    return () => {
      panel.close();
      document.body.style.overflow = previous;
    };
  }, [addedId]);

  if (addedId == null) return <Toast message={error} type="error" onClose={clearError} />;

  const added = items.find(item => item.id === addedId);
  const rows = added ? [added, ...items.filter(item => item !== added)] : items;
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const warning = stockError(items);
  const go = (path, state) => {
    close();
    navigate(path, { state });
  };

  return (
    <dialog className="cart-drawer" ref={dialog} aria-labelledby="drawer-title"
      onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="drawer-panel">
        <div className="drawer-heading">
          <h2 id="drawer-title">My Cart ({count})</h2>
          <button type="button" onClick={close} aria-label="Close cart"><FiX /></button>
        </div>
        {added && <p className="drawer-added" role="status"><FiCheckCircle /> Added to cart</p>}
        <div className="drawer-list">
          {!count && <p>Your cart is empty.</p>}
          {rows.map(item => {
            const max = maxCartQty(item, items);
            return (
              <div key={item.id} className="drawer-row">
                <img alt="" src={getOriginalImageUrl(item.image)} />
                <div>
                  <h3>{item.name}</h3>
                  {productSize(item.size) && <p>Size: {item.size}</p>}
                  {item.color && <p>Colour: <span className="drawer-swatch" style={{ backgroundColor: item.color }} /> {item.color}</p>}
                  <div className="drawer-quantity">
                    <button disabled={busy || item.qty <= 1} aria-label={`Decrease quantity of ${item.name}`}
                      onClick={() => updateQty(item.id, item.qty - 1)}><FiMinus /></button>
                    <span>{item.qty}</span>
                    <button disabled={busy || item.qty >= max} aria-label={`Increase quantity of ${item.name}`}
                      onClick={() => updateQty(item.id, item.qty + 1)}><FiPlus /></button>
                  </div>
                  {item.qty === max && <p>Stock limit reached</p>}
                </div>
                <div className="drawer-price">
                  <strong>{money(item.price * item.qty)}</strong>
                  <button disabled={busy} aria-label={`Remove ${item.name}`} onClick={() => remove(item.id)}><FiTrash2 /></button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="drawer-footer">
          {(error || warning) && <p role="alert">{error || warning}</p>}
          {!!count && <>
            <div className="drawer-subtotal"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            <p>Shipping calculated at checkout</p>
            <button className="drawer-checkout" disabled={busy || !!warning}
              onClick={() => go('/shipping', { selectedItems: items })}>Checkout</button>
            <button className="drawer-view" onClick={() => go('/cart')}>View Cart</button>
          </>}
          <button className="drawer-continue" onClick={close}>Continue Shopping</button>
        </div>
      </div>
    </dialog>
  );
}
