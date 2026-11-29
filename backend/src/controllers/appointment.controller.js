const { AppointmentService, AppointmentError } = require('../services/appointment.service');

const createAppointment = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { providerName, serviceName, appointmentDate, startTime, endTime, notes } = req.body;

    const appointment = AppointmentService.createAppointment({
      userId,
      providerName,
      serviceName,
      appointmentDate,
      startTime,
      endTime,
      notes
    });

    return res.status(201).json({
      success: true,
      data: appointment,
      message: 'Appointment booked successfully'
    });
  } catch (err) {
    if (err instanceof AppointmentError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

const getAppointments = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status, limit } = req.query;

    const appointments = AppointmentService.getAppointments({ userId, status, limit });

    return res.status(200).json({
      success: true,
      data: appointments,
      total: appointments.length
    });
  } catch (err) {
    if (err instanceof AppointmentError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

const getAppointmentById = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const appointment = AppointmentService.getAppointmentById(id, userId);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Appointment not found' }
      });
    }

    return res.status(200).json({
      success: true,
      data: appointment
    });
  } catch (err) {
    next(err);
  }
};

const cancelAppointment = (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const updated = AppointmentService.cancelAppointment(id, userId);

    return res.status(200).json({
      success: true,
      data: updated,
      message: 'Appointment cancelled successfully'
    });
  } catch (err) {
    if (err instanceof AppointmentError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

module.exports = {
  createAppointment,
  getAppointments,
  getAppointmentById,
  cancelAppointment
};
