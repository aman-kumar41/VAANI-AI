const { getDb } = require('../db/database');

const VALID_CATEGORIES = ['billing', 'technical', 'delivery', 'general', 'account'];
const VALID_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const VALID_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

class SupportError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'SupportError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class SupportService {
  /**
   * Helper to format a database row into a clean camelCase object
   */
  _formatTicket(row) {
    if (!row) return null;
    return {
      id: row.id,
      ticketId: row.id,
      userId: row.user_id,
      issue: row.issue,
      category: row.category,
      priority: row.priority,
      status: row.status,
      contactPreference: row.contact_preference || 'in_app',
      resolutionNotes: row.resolution_notes || null,
      escalatedToHuman: Boolean(row.escalated_to_human),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  /**
   * Create a new support ticket
   */
  createTicket({ userId, issue, category = 'general', priority = 'medium', contactPreference = 'in_app', language = 'en' }) {
    if (!userId) {
      throw new SupportError('User ID is required', 'UNAUTHORIZED', 401);
    }
    if (!issue || typeof issue !== 'string' || issue.trim().length < 5) {
      throw new SupportError('Issue description must be at least 5 characters long', 'INVALID_ISSUE', 400);
    }

    const cleanCategory = VALID_CATEGORIES.includes(category?.toLowerCase())
      ? category.toLowerCase()
      : 'general';
    const cleanPriority = VALID_PRIORITIES.includes(priority?.toLowerCase())
      ? priority.toLowerCase()
      : 'medium';

    const db = getDb();
    const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO support_tickets (
        id, user_id, issue, category, priority, status, contact_preference, resolution_notes, escalated_to_human, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, 'open', ?, NULL, 0, ?, ?)
    `);

    stmt.run(
      ticketId,
      userId,
      issue.trim(),
      cleanCategory,
      cleanPriority,
      contactPreference,
      now,
      now
    );

    const created = this.getTicketById({ ticketId, userId });
    return created;
  }

  /**
   * List tickets for authenticated user with optional status filter
   */
  getTickets({ userId, status = null, limit = 20, offset = 0 }) {
    if (!userId) {
      throw new SupportError('User ID is required', 'UNAUTHORIZED', 401);
    }

    const db = getDb();
    let query = 'SELECT * FROM support_tickets WHERE user_id = ?';
    const params = [userId];

    if (status && VALID_STATUSES.includes(status.toLowerCase())) {
      query += ' AND status = ?';
      params.push(status.toLowerCase());
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(Math.min(Number(limit) || 20, 100), Math.max(Number(offset) || 0, 0));

    const rows = db.prepare(query).all(...params);
    return rows.map(r => this._formatTicket(r));
  }

  /**
   * Get ticket by ID enforcing ownership isolation
   */
  getTicketById({ ticketId, userId }) {
    if (!ticketId) {
      throw new SupportError('Ticket ID is required', 'MISSING_TICKET_ID', 400);
    }

    const db = getDb();
    const row = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(ticketId);

    if (!row) {
      throw new SupportError(`Support ticket "${ticketId}" was not found`, 'TICKET_NOT_FOUND', 404);
    }

    if (userId && row.user_id !== userId) {
      throw new SupportError('You are not authorized to access this support ticket', 'FORBIDDEN', 403);
    }

    return this._formatTicket(row);
  }

  /**
   * Update ticket status or resolution notes
   */
  updateTicketStatus({ ticketId, userId, status, resolutionNotes = null, escalatedToHuman = null }) {
    // Verify existence & ownership
    const ticket = this.getTicketById({ ticketId, userId });

    const updates = [];
    const params = [];

    if (status) {
      if (!VALID_STATUSES.includes(status.toLowerCase())) {
        throw new SupportError(`Invalid status "${status}". Allowed: ${VALID_STATUSES.join(', ')}`, 'INVALID_STATUS', 400);
      }
      updates.push('status = ?');
      params.push(status.toLowerCase());
    }

    if (resolutionNotes !== null && resolutionNotes !== undefined) {
      updates.push('resolution_notes = ?');
      params.push(resolutionNotes);
    }

    if (escalatedToHuman !== null && escalatedToHuman !== undefined) {
      updates.push('escalated_to_human = ?');
      params.push(escalatedToHuman ? 1 : 0);
    }

    if (updates.length === 0) {
      return ticket;
    }

    updates.push('updated_at = ?');
    const now = new Date().toISOString();
    params.push(now);

    params.push(ticketId);
    params.push(userId);

    const db = getDb();
    const query = `UPDATE support_tickets SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`;
    db.prepare(query).run(...params);

    return this.getTicketById({ ticketId, userId });
  }

  /**
   * Escalate ticket to a human representative
   * Explicitly discloses simulation notice for simulated human connection
   */
  escalateToHuman({ ticketId, userId, language = 'en' }) {
    const simulationNotice = '[Simulation Notice: Real-time human telephony connection is simulated in development environment. An escalation event has been logged for Tier-2 support team.]';

    const updated = this.updateTicketStatus({
      ticketId,
      userId,
      status: 'in_progress',
      escalatedToHuman: true,
      resolutionNotes: simulationNotice
    });

    const messages = {
      en: `Your ticket ${ticketId} has been escalated to our Senior Customer Support Team. A human representative will review your case. ${simulationNotice}`,
      hi: `आपका टिकट ${ticketId} वरिष्ठ ग्राहक सहायता टीम को भेज दिया गया है। एक प्रतिनिधि आपके मामले की समीक्षा करेगा। ${simulationNotice}`,
      gu: `તમારી ટિકિટ ${ticketId} વરિષ્ઠ ગ્રાહક સહાયતા ટીમને મોકલી દેવામાં આવી છે. એક પ્રતિનિધિ તમારા કેસની સમીક્ષા કરશે. ${simulationNotice}`
    };

    return {
      ticket: updated,
      spokenMessage: messages[language] || messages.en,
      isSimulated: true,
      disclaimer: simulationNotice
    };
  }

  /**
   * Answer common customer support FAQs
   */
  answerSupportFaq({ question, language = 'en' }) {
    if (!question || typeof question !== 'string') {
      throw new SupportError('Question is required', 'MISSING_QUESTION', 400);
    }

    const q = question.toLowerCase();

    // Delivery / Shipping
    if (q.includes('delivery') || q.includes('shipping') || q.includes('डिलीवरी') || q.includes('ડિલિવરી') || q.includes('tracking') || q.includes('track')) {
      const resp = {
        en: 'Standard delivery takes 2 to 4 business days across India; Express delivery takes 24 to 48 hours. You can track any shipment using your tracking number in the Order Tracking widget.',
        hi: 'भारत भर में मानक डिलीवरी 2 से 4 कार्य दिवस लेती है; एक्सप्रेस डिलीवरी 24 से 48 घंटे में पहुंचती है। आप ऑर्डर ट्रैकिंग विजेट में अपने ट्रैकिंग नंबर से पार्सल ट्रैक कर सकते हैं।',
        gu: 'સમગ્ર ભારતમાં સામાન્ય ડિલિવરી ૨ થી ૪ કામકાજના દિવસો લે છે; એક્સપ્રેસ ડિલિવરી ૨૪ થી ૪૮ કલાકમાં પહોંચે છે. તમે ઓર્ડર ટ્રેકિંગ વિજેટમાં તમારા ટ્રેકિંગ નંબર વડે પાર્સલ ટ્રેક કરી શકો છો.'
      };
      return { category: 'delivery', answer: resp[language] || resp.en };
    }

    // Returns / Refunds
    if (q.includes('return') || q.includes('refund') || q.includes('वापसी') || q.includes('રીટર્ન') || q.includes('exchange')) {
      const resp = {
        en: 'Products are eligible for free return or exchange within 7 days of delivery provided they remain in original condition with packaging intact. Refunds are credited to source account in 3-5 business days.',
        hi: 'उत्पाद डिलीवरी के 7 दिनों के भीतर मुफ्त वापसी या विनिमय के लिए पात्र हैं, बशर्ते वे मूल स्थिति में हों। रिफंड 3-5 कार्य दिवसों में मूल खाते में जमा किया जाता है।',
        gu: 'ઉત્પાદનો ડિલિવરીના ૭ દિવસની અંદર મફત રીટર્ન અથવા બદલી માટે પાત્ર છે. રિફંડ ૩-૫ કામકાજના દિવસોમાં મૂળ ખાતામાં જમા કરવામાં આવે છે.'
      };
      return { category: 'billing', answer: resp[language] || resp.en };
    }

    // Appointments / Cancellation
    if (q.includes('appointment') || q.includes('doctor') || q.includes('clinic') || q.includes('अपॉइंटमेंट') || q.includes('એપોઇન્ટમેન્ટ')) {
      const resp = {
        en: 'Doctor and clinic appointments can be rescheduled or cancelled directly from your Dashboard up to 2 hours before the scheduled time slot with zero penalty.',
        hi: 'डॉक्टर और क्लिनिक अपॉइंटमेंट को आपके डैशबोर्ड से सीधे निर्धारित समय से 2 घंटे पहले तक बिना किसी शुल्क के पुनर्निर्धारित या रद्द किया जा सकता है।',
        gu: 'ડૉક્ટર અને ક્લિનિક એપોઇન્ટમેન્ટ્સ તમારા ડેશબોર્ડ પરથી નિર્ધારિત સમયના ૨ કલાક પહેલાં કોઈપણ દંડ વિના સીધા જ રદ અથવા ફરીથી શેડ્યૂલ કરી શકાય છે.'
      };
      return { category: 'general', answer: resp[language] || resp.en };
    }

    // Default general help
    const resp = {
      en: 'Our AI Customer Support Assistant can assist with orders, appointment bookings, delivery inquiries, and support ticket creation. You can also request to escalate to a human agent at any time.',
      hi: 'हमारा एआई ग्राहक सहायता सहायक ऑर्डर, अपॉइंटमेंट बुकिंग, डिलीवरी पूछताछ और सहायता टिकट निर्माण में मदद कर सकता है। आप किसी भी समय मानव एजेंट से बात करने का अनुरोध कर सकते हैं।',
      gu: 'અમારા એઆઈ ગ્રાહક સહાયક ઓર્ડર, એપોઇન્ટમેન્ટ બુકિંગ, ડિલિવરી પૂછપરછ અને સહાયતા ટિકિટ બનાવવામાં મદદ કરી શકે છે. તમે કોઈપણ સમયે માનવ એજન્ટ સાથે વાત કરવાની વિનંતી પણ કરી શકો છો.'
    };
    return { category: 'general', answer: resp[language] || resp.en };
  }
}

module.exports = {
  SupportService: new SupportService(),
  SupportError,
  VALID_CATEGORIES,
  VALID_PRIORITIES,
  VALID_STATUSES
};
