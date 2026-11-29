const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  createTicket,
  getTickets,
  getTicketById,
  updateTicket,
  escalateTicket,
  answerFaq
} = require('../controllers/support.controller');

const router = express.Router();

// Public FAQ endpoint
router.post('/faq', answerFaq);

// Authenticated endpoints
router.use(requireAuth);

router.post('/tickets', createTicket);
router.get('/tickets', getTickets);
router.get('/tickets/:id', getTicketById);
router.patch('/tickets/:id', updateTicket);
router.post('/tickets/:id/escalate', escalateTicket);

module.exports = router;
