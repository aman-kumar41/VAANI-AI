const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const conversationRoutes = require('./conversation.routes');
const aiRoutes = require('./ai.routes');
const taskRoutes = require('./task.routes');
const telephonyRoutes = require('./telephony.routes');
const ttsRoutes = require('./tts.routes');
const appointmentRoutes = require('./appointment.routes');
const orderRoutes = require('./order.routes');
const supportRoutes = require('./support.routes');

const router = express.Router();

// Mount modular sub-routers
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/conversations', conversationRoutes);
router.use('/ai', aiRoutes);
router.use('/tasks', taskRoutes);
router.use('/telephony', telephonyRoutes);
router.use('/tts', ttsRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/orders', orderRoutes);
router.use('/support', supportRoutes);

module.exports = router;
