const { getDb } = require('../db/database');

const ORDER_STEPS = [
  { key: 'order_placed', label: { en: 'Order Placed', hi: 'ऑर्डर दर्ज', gu: 'ઓર્ડર સ્વીકાર્યો' } },
  { key: 'processing', label: { en: 'Processing & Packed', hi: 'प्रसंस्करण एवं पैक किया', gu: 'પ્રોસેસિંગ અને પેક કર્યું' } },
  { key: 'dispatched', label: { en: 'Dispatched & In Transit', hi: 'रवाना एवं मार्ग में', gu: 'ડિસ્પેચ અને માર્ગમાં' } },
  { key: 'out_for_delivery', label: { en: 'Out for Delivery', hi: 'वितरण के लिए निकला', gu: 'ડિલિવરી માટે નીકળ્યું' } },
  { key: 'delivered', label: { en: 'Delivered', hi: 'सफलतापूर्वक वितरित', gu: 'સફળતાપૂર્વક પહોંચાડ્યું' } }
];

class OrderError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'OrderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class OrderService {
  /**
   * Helper to format raw database row into enriched tracking object
   */
  _formatOrder(row, language = 'en') {
    if (!row) return null;

    const currentStepIndex = ORDER_STEPS.findIndex(s => s.key === row.status);
    const progressPercent = currentStepIndex >= 0 ? Math.round(((currentStepIndex + 1) / ORDER_STEPS.length) * 100) : 20;

    const timeline = ORDER_STEPS.map((step, idx) => ({
      key: step.key,
      title: step.label[language] || step.label.en,
      isCompleted: idx <= currentStepIndex,
      isCurrent: idx === currentStepIndex
    }));

    return {
      id: row.id,
      userId: row.user_id,
      customerName: row.customer_name,
      itemName: row.item_name,
      trackingNumber: row.tracking_number,
      status: row.status,
      statusLabel: (ORDER_STEPS.find(s => s.key === row.status)?.label[language]) || row.status,
      estimatedDelivery: row.estimated_delivery,
      currentLocation: row.current_location || 'Fulfillment Center',
      carrier: row.carrier || 'Vaani Express Courier (Demo Logistics)',
      progressPercent,
      timeline,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  /**
   * Track an order by tracking number or order ID strictly for the authenticated user
   */
  trackOrder({ userId, trackingNumber, orderId, language = 'en' }) {
    if (!userId) {
      throw new OrderError('User ID is required to track an order', 'UNAUTHORIZED', 401);
    }

    const cleanTracking = (trackingNumber || '').trim();
    const cleanOrderId = (orderId || '').trim();

    if (!cleanTracking && !cleanOrderId) {
      throw new OrderError('Please provide a tracking number or order ID', 'MISSING_TRACKING_PARAM', 400);
    }

    const db = getDb();
    let row = null;

    if (cleanTracking) {
      const stmt = db.prepare(`
        SELECT * FROM orders
        WHERE LOWER(TRIM(tracking_number)) = LOWER(TRIM(?)) AND user_id = ?
      `);
      row = stmt.get(cleanTracking, userId);
    }

    if (!row && cleanOrderId) {
      const stmt = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?');
      row = stmt.get(cleanOrderId, userId);
    }

    // If still not found, check if tracking number matches without case or spaces
    if (!row && cleanTracking) {
      const normalized = cleanTracking.replace(/[\s-_]/g, '').toLowerCase();
      const allUserOrders = db.prepare('SELECT * FROM orders WHERE user_id = ?').all(userId);
      row = allUserOrders.find(o => o.tracking_number.replace(/[\s-_]/g, '').toLowerCase() === normalized) || null;
    }

    if (!row) {
      const targetQuery = cleanTracking || cleanOrderId;
      throw new OrderError(`No active order found matching tracking number '${targetQuery}'. Please check the tracking number.`, 'ORDER_NOT_FOUND', 404);
    }

    const orderData = this._formatOrder(row, language);

    // Build natural multilingual spoken summary
    let spokenSummary = '';
    const statusText = orderData.statusLabel;
    const estDate = orderData.estimatedDelivery;

    if (language === 'hi') {
      spokenSummary = `${orderData.itemName} का आपका ऑर्डर वर्तमान में ${statusText} है। वर्तमान स्थान ${orderData.currentLocation} है। अनुमानित डिलीवरी तिथि ${estDate} है।`;
    } else if (language === 'gu') {
      spokenSummary = `${orderData.itemName} માટેનો તમારો ઓર્ડર હાલમાં ${statusText} છે. વર્તમાન સ્થળ ${orderData.currentLocation} છે. અંદાજિત ડિલિવરી તારીખ ${estDate} છે.`;
    } else {
      spokenSummary = `Your order for ${orderData.itemName} (Tracking: ${orderData.trackingNumber}) is currently ${statusText} at ${orderData.currentLocation}. Estimated delivery is ${estDate}.`;
    }

    return {
      order: orderData,
      spokenSummary
    };
  }

  /**
   * List all orders for the authenticated user
   */
  listOrders({ userId, limit = 50, language = 'en' }) {
    if (!userId) {
      throw new OrderError('User ID is required', 'UNAUTHORIZED', 401);
    }

    const db = getDb();
    const query = 'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?';
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const rows = db.prepare(query).all(userId, parsedLimit);

    return rows.map(r => this._formatOrder(r, language));
  }

  /**
   * Create a new order (for demonstration / testing)
   */
  createOrder({
    userId,
    customerName,
    itemName,
    trackingNumber,
    status = 'processing',
    estimatedDelivery,
    carrier = 'Vaani Express Courier (Demo Logistics)',
    currentLocation = 'Regional Sorting Hub'
  }) {
    if (!userId) throw new OrderError('User ID is required', 'UNAUTHORIZED', 401);

    const cleanItem = (itemName || '').trim();
    if (!cleanItem) throw new OrderError('Item name cannot be empty', 'EMPTY_ITEM', 400);

    const cleanTracking = (trackingNumber || `VN-${Math.floor(1000 + Math.random() * 9000)}-IND`).trim().toUpperCase();
    const id = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const est = estimatedDelivery || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

    const db = getDb();
    const insertStmt = db.prepare(`
      INSERT INTO orders (
        id, user_id, customer_name, item_name, tracking_number,
        status, estimated_delivery, current_location, carrier, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertStmt.run(
      id,
      userId,
      customerName || 'Valued Customer',
      cleanItem,
      cleanTracking,
      status,
      est,
      currentLocation,
      carrier,
      now,
      now
    );

    return this.trackOrder({ userId, trackingNumber: cleanTracking });
  }
}

module.exports = {
  OrderService: new OrderService(),
  OrderError
};
