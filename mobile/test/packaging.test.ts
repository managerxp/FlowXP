import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCustom, emptyCart, saleBody, totals, withPackaging } from '../src/lib/cart.ts';
import { orderTotals, withOrderPackaging, type Order } from '../src/lib/orders.ts';

test('the packaging charge is previewed with the GST of the largest line, and the sale only says it is wanted', () => {
  const cart = addCustom(addCustom(emptyCart(), 'Water', 2000, 1, 18, 1), 'Biryani', 25000, 1, 5, 2);
  const packed = withPackaging(cart, 1000);
  assert.equal(totals(packed).totalPaise - totals(cart).totalPaise, 1050, 'Rs 10 plus 5 percent');
  assert.equal(saleBody(cart, { method: 'CASH' }, { packaging: true }).items.length, 2, 'the server adds the line, not the phone');
  assert.equal((saleBody(cart, { method: 'CASH' }, { packaging: true }) as { packaging?: boolean }).packaging, true);
  assert.ok(!('packaging' in saleBody(cart, { method: 'CASH' })));
  assert.equal(withPackaging(emptyCart(), 1000).lines.length, 0, 'nothing to pack, nothing to charge');
  const order = { order_id: 1, order_number: 'T1', order_type: 'TAKEAWAY', table_id: null, table_name: null, customer_id: null, customer_name: null, status: 'OPEN', notes: null,
    items: [{ order_item_id: 1, product_id: 1, description: 'Dosa', modifiers: [], quantity: 2, unit_price: 80, line_total: 160, tax_rate: 5, kitchen_notes: null, status: 'SERVED', billed: false }] } as Order;
  assert.equal(orderTotals(withOrderPackaging(order, 10)).totalPaise - orderTotals(order).totalPaise, 1050);
});
