const { OrderService, OrderError } = require('../services/order.service');

const trackOrder = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { trackingNumber } = req.params;
    const { language = 'en' } = req.query;

    const result = OrderService.trackOrder({
      userId,
      trackingNumber,
      language
    });

    return res.status(200).json({
      success: true,
      data: result.order,
      spokenSummary: result.spokenSummary
    });
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

const listOrders = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { limit, language = 'en' } = req.query;

    const orders = OrderService.listOrders({ userId, limit, language });

    return res.status(200).json({
      success: true,
      data: orders,
      total: orders.length
    });
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

const createOrder = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { customerName, itemName, trackingNumber, status, estimatedDelivery, carrier, currentLocation } = req.body;

    const result = OrderService.createOrder({
      userId,
      customerName,
      itemName,
      trackingNumber,
      status,
      estimatedDelivery,
      carrier,
      currentLocation
    });

    return res.status(201).json({
      success: true,
      data: result.order,
      message: 'Demo order created successfully'
    });
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

module.exports = {
  trackOrder,
  listOrders,
  createOrder
};
