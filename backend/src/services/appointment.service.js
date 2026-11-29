const { getDb } = require('../db/database');

const VALID_STATUSES = ['confirmed', 'cancelled', 'completed'];

class AppointmentError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AppointmentError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class AppointmentService {
  /**
   * Helper to format database row into clean API representation
   */
  _formatAppointment(row) {
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      providerName: row.provider_name,
      serviceName: row.service_name,
      appointmentDate: row.appointment_date,
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
      notes: row.notes || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  /**
   * Checks if an appointment overlaps with existing active bookings
   * @param {object} params
   * @returns {object|null} Conflicting appointment if found, null otherwise
   */
  checkOverlap({ providerName, appointmentDate, startTime, endTime, userId = null, excludeId = null }) {
    const db = getDb();

    // Query 1: Check provider schedule conflict on same date
    let providerQuery = `
      SELECT * FROM appointments
      WHERE LOWER(TRIM(provider_name)) = LOWER(TRIM(?))
        AND appointment_date = ?
        AND status != 'cancelled'
        AND (start_time < ? AND end_time > ?)
    `;
    const providerParams = [providerName, appointmentDate, endTime, startTime];

    if (excludeId) {
      providerQuery += ' AND id != ?';
      providerParams.push(excludeId);
    }

    const providerConflict = db.prepare(providerQuery).get(...providerParams);
    if (providerConflict) {
      return {
        type: 'PROVIDER_CONFLICT',
        conflict: this._formatAppointment(providerConflict)
      };
    }

    // Query 2: If userId provided, check user double-booking conflict
    if (userId) {
      let userQuery = `
        SELECT * FROM appointments
        WHERE user_id = ?
          AND appointment_date = ?
          AND status != 'cancelled'
          AND (start_time < ? AND end_time > ?)
      `;
      const userParams = [userId, appointmentDate, endTime, startTime];

      if (excludeId) {
        userQuery += ' AND id != ?';
        userParams.push(excludeId);
      }

      const userConflict = db.prepare(userQuery).get(...userParams);
      if (userConflict) {
        return {
          type: 'USER_CONFLICT',
          conflict: this._formatAppointment(userConflict)
        };
      }
    }

    return null;
  }

  /**
   * Create a new appointment
   */
  createAppointment({ userId, providerName, serviceName, appointmentDate, startTime, endTime, notes = '' }) {
    if (!userId) {
      throw new AppointmentError('User ID is required to book an appointment', 'UNAUTHORIZED', 401);
    }

    const cleanProvider = (providerName || '').trim();
    if (!cleanProvider || cleanProvider.length < 2) {
      throw new AppointmentError('Provider or business name must be at least 2 characters long', 'INVALID_PROVIDER', 400);
    }

    const cleanService = (serviceName || '').trim();
    if (!cleanService || cleanService.length < 2) {
      throw new AppointmentError('Service name must be at least 2 characters long', 'INVALID_SERVICE', 400);
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!appointmentDate || !dateRegex.test(appointmentDate)) {
      throw new AppointmentError('Appointment date must be formatted as YYYY-MM-DD', 'INVALID_DATE', 400);
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!startTime || !timeRegex.test(startTime)) {
      throw new AppointmentError('Start time must be formatted as HH:MM in 24-hour time', 'INVALID_START_TIME', 400);
    }

    // If endTime omitted, default to 30 minutes after startTime
    let cleanEndTime = endTime;
    if (!cleanEndTime) {
      const [h, m] = startTime.split(':').map(Number);
      const totalMinutes = h * 60 + m + 30;
      const endH = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
      const endM = String(totalMinutes % 60).padStart(2, '0');
      cleanEndTime = `${endH}:${endM}`;
    } else if (!timeRegex.test(cleanEndTime)) {
      throw new AppointmentError('End time must be formatted as HH:MM in 24-hour time', 'INVALID_END_TIME', 400);
    }

    if (startTime >= cleanEndTime) {
      throw new AppointmentError('End time must be after start time', 'INVALID_TIME_RANGE', 400);
    }

    // Check overlap
    const conflict = this.checkOverlap({
      providerName: cleanProvider,
      appointmentDate,
      startTime,
      endTime: cleanEndTime,
      userId
    });

    if (conflict) {
      const msg = conflict.type === 'PROVIDER_CONFLICT'
        ? `Scheduling conflict: '${cleanProvider}' already has a confirmed booking between ${conflict.conflict.startTime} and ${conflict.conflict.endTime} on ${appointmentDate}.`
        : `You already have an active appointment scheduled between ${conflict.conflict.startTime} and ${conflict.conflict.endTime} on ${appointmentDate}.`;
      throw new AppointmentError(msg, 'OVERLAP_CONFLICT', 409);
    }

    const db = getDb();
    const id = `apt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const insertStmt = db.prepare(`
      INSERT INTO appointments (
        id, user_id, provider_name, service_name, appointment_date,
        start_time, end_time, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)
    `);

    insertStmt.run(
      id,
      userId,
      cleanProvider,
      cleanService,
      appointmentDate,
      startTime,
      cleanEndTime,
      (notes || '').trim(),
      now,
      now
    );

    return this.getAppointmentById(id, userId);
  }

  /**
   * Retrieve appointments for an authenticated user
   */
  getAppointments({ userId, status, limit = 50 }) {
    if (!userId) {
      throw new AppointmentError('User ID is required', 'UNAUTHORIZED', 401);
    }

    const db = getDb();
    let query = 'SELECT * FROM appointments WHERE user_id = ?';
    const params = [userId];

    if (status && VALID_STATUSES.includes(status.toLowerCase().trim())) {
      query += ' AND status = ?';
      params.push(status.toLowerCase().trim());
    }

    query += ' ORDER BY appointment_date ASC, start_time ASC LIMIT ?';
    params.push(Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100));

    const rows = db.prepare(query).all(...params);
    return rows.map(r => this._formatAppointment(r));
  }

  /**
   * Retrieve single appointment by ID verifying user ownership
   */
  getAppointmentById(id, userId) {
    if (!id || !userId) return null;
    const db = getDb();
    const row = db.prepare('SELECT * FROM appointments WHERE id = ? AND user_id = ?').get(id, userId);
    return this._formatAppointment(row);
  }

  /**
   * Cancel an appointment verifying user ownership
   */
  cancelAppointment(id, userId) {
    if (!id || !userId) {
      throw new AppointmentError('Appointment ID and User ID are required', 'MISSING_PARAMS', 400);
    }

    const db = getDb();
    const existing = this.getAppointmentById(id, userId);
    if (!existing) {
      throw new AppointmentError('Appointment not found or you do not have permission to access it', 'APPOINTMENT_NOT_FOUND', 404);
    }

    if (existing.status === 'cancelled') {
      return existing; // Idempotent
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run('cancelled', now, id, userId);

    return this.getAppointmentById(id, userId);
  }
}

module.exports = {
  AppointmentService: new AppointmentService(),
  AppointmentError
};
