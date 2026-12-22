import User from '../models/User.js';
import { sendEmail, isEmailEnabled } from './mailer.js';
import { pushToUsers, pushToAdmins, notifyOwnerNtfy } from './push.js';
import { formatDeliveryWindow } from './deliveryWindow.js';
import logger from './logger.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');

function layout(title, bodyHtml) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f0e6;font-family:Segoe UI,Arial,sans-serif;color:#3d3328">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#fff;border-radius:12px;padding:28px;border-top:4px solid #8B6e4F">
      <h1 style="margin:0 0 4px;font-size:22px;color:#5c4f3d">Savatsya Gau Samvardhan</h1>
      <p style="margin:0 0 20px;color:#8B6e4F;font-size:13px">${esc(title)}</p>
      ${bodyHtml}
    </div>
    <p style="text-align:center;color:#9a8f80;font-size:12px;margin-top:16px">Savatsya Gau Samvardhan</p>
  </div></body></html>`;
}

function itemsTable(order) {
  const rows = order.items.map((i) => `<tr><td style="padding:6px 0">${esc(i.productName)} × ${i.quantity}</td><td style="padding:6px 0;text-align:right">${inr(i.price * i.quantity)}</td></tr>`).join('');
  return `<table style="width:100%;border-collapse:collapse;border-top:1px solid #eee;border-bottom:1px solid #eee;margin:16px 0">${rows}
    <tr><td style="padding:8px 0;font-weight:600">Total</td><td style="padding:8px 0;text-align:right;font-weight:600">${inr(order.total)}</td></tr></table>`;
}

function addressBlock(order) {
  const a = order.shippingAddress;
  if (!a?.street) return '';
  return `<p style="margin:0 0 4px;font-weight:600">Shipping to</p><p style="margin:0 0 16px;color:#6b6054">${esc(a.street)}, ${esc(a.city)}, ${esc(a.state)} – ${esc(a.pincode)}</p>`;
}

/**
 * Called once an order is confirmed as paid: email + device push to the customer,
 * email + device push (+ optional ntfy) to the owner. Every channel is best-effort.
 */
export async function notifyOrderPaid(order) {
  const result = { customerEmail: false, ownerEmail: false, push: {} };
  try {
    const customer = await User.findById(order.userId).lean();
    const window = formatDeliveryWindow(order.estimatedDelivery);
    const trackUrl = `${frontendUrl()}/profile?tab=orders`;

    if (customer?.email && isEmailEnabled()) {
      const html = layout(`Order ${order.orderNumber} confirmed`, `
        <p>Namaste ${esc(customer.name || '')},</p>
        <p>Thank you! We have received your payment of <strong>${inr(order.total)}</strong> and your order <strong>${esc(order.orderNumber)}</strong> is confirmed.</p>
        ${window ? `<div style="background:#f5f0e6;border-left:4px solid #8B6e4F;padding:12px 16px;border-radius:6px;margin:16px 0"><strong>Estimated delivery</strong><br>${esc(window)}</div>` : ''}
        ${itemsTable(order)}${addressBlock(order)}
        <p><a href="${trackUrl}" style="display:inline-block;background:#8B6e4F;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px">Track your order</a></p>`);
      const r = await sendEmail({ to: customer.email, subject: `Order confirmed — ${order.orderNumber}`, html });
      result.customerEmail = !!r?.ok;
    }

    const ownerEmail = process.env.OWNER_EMAIL || process.env.ADMIN_NOTIFY_EMAIL;
    if (ownerEmail && isEmailEnabled()) {
      const html = layout(`New paid order ${order.orderNumber}`, `
        <p><strong>${esc(customer?.name || customer?.email || 'A customer')}</strong> paid <strong>${inr(order.total)}</strong> via ${esc(order.paymentMethod)}.</p>
        ${itemsTable(order)}${addressBlock(order)}
        <p style="color:#6b6054">Phone: ${esc(customer?.phone || '—')}<br>Customer email: ${esc(customer?.email || '—')}</p>
        <p><a href="${frontendUrl()}/admin/orders" style="display:inline-block;background:#8B6e4F;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px">Open orders</a></p>`);
      const r = await sendEmail({ to: ownerEmail, subject: `New paid order ${order.orderNumber} — ${inr(order.total)}`, html });
      result.ownerEmail = !!r?.ok;
    }

    result.push.customer = await pushToUsers([order.userId], {
      title: 'Order confirmed 🎉',
      body: `${order.orderNumber} · ${inr(order.total)}${window ? ` · arrives ${window}` : ''}`,
      url: '/profile?tab=orders',
      tag: `order-${order._id}`,
    });
    result.push.owner = await pushToAdmins({
      title: 'New paid order',
      body: `${order.orderNumber} · ${inr(order.total)}`,
      url: '/admin/orders',
      tag: `admin-order-${order._id}`,
    });
    await notifyOwnerNtfy({ title: 'New paid order', message: `${order.orderNumber} - ${inr(order.total)}` });
  } catch (err) {
    logger.error('notifications', 'notifyOrderPaid failed', { error: err.message });
  }
  return result;
}

/** Customer-facing status updates (shipped / delivered / cancelled) */
export async function notifyOrderStatus(order) {
  try {
    const customer = await User.findById(order.userId).lean();
    const copy = {
      shipped: ['Your order is on its way', 'has been shipped'],
      delivered: ['Your order was delivered', 'has been delivered'],
      cancelled: ['Your order was cancelled', 'has been cancelled'],
    }[order.status];
    if (!copy) return;
    const window = formatDeliveryWindow(order.estimatedDelivery);
    const t = order.tracking || {};
    if (customer?.email && isEmailEnabled()) {
      const trackingHtml = t.trackingNumber
        ? `<p>Carrier: <strong>${esc(t.carrier || '—')}</strong><br>Tracking number: <strong>${esc(t.trackingNumber)}</strong>${t.url ? `<br><a href="${esc(t.url)}">Track on the carrier's site</a>` : ''}</p>` : '';
      const html = layout(copy[0], `<p>Namaste ${esc(customer.name || '')},</p>
        <p>Your order <strong>${esc(order.orderNumber)}</strong> ${copy[1]}.</p>
        ${order.status === 'shipped' && window ? `<p>Estimated delivery: <strong>${esc(window)}</strong></p>` : ''}${trackingHtml}`);
      await sendEmail({ to: customer.email, subject: `${copy[0]} — ${order.orderNumber}`, html });
    }
    await pushToUsers([order.userId], { title: copy[0], body: `${order.orderNumber} ${copy[1]}`, url: '/profile?tab=orders', tag: `order-${order._id}` });
  } catch (err) {
    logger.error('notifications', 'notifyOrderStatus failed', { error: err.message });
  }
}
