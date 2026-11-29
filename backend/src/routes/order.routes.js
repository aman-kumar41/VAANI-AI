const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  trackOrder,
  listOrders,
  createOrder
} = require('../controllers/order.controller');

const router = express.Router();

router.use(requireAuth);

router.get('/', listOrders);
router.post('/', createOrder);
router.get('/track/:trackingNumber', trackOrder);

module.exports = router;
