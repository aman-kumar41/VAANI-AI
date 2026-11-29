const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  createAppointment,
  getAppointments,
  getAppointmentById,
  cancelAppointment
} = require('../controllers/appointment.controller');

const router = express.Router();

router.use(requireAuth);

router.post('/', createAppointment);
router.get('/', getAppointments);
router.get('/:id', getAppointmentById);
router.patch('/:id/cancel', cancelAppointment);

module.exports = router;
