const { SupportService, SupportError } = require('../services/support.service');

/**
 * POST /api/support/tickets
 * Create a new support ticket
 */
const createTicket = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { issue, category, priority, contactPreference, language } = req.body;

    const ticket = SupportService.createTicket({
      userId,
      issue,
      category,
      priority,
      contactPreference,
      language
    });

    return res.status(201).json({
      success: true,
      data: ticket
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

/**
 * GET /api/support/tickets
 * List tickets for authenticated user
 */
const getTickets = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status, limit, offset } = req.query;

    const tickets = SupportService.getTickets({
      userId,
      status,
      limit,
      offset
    });

    return res.status(200).json({
      success: true,
      data: tickets,
      count: tickets.length
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

/**
 * GET /api/support/tickets/:id
 * Get single ticket details
 */
const getTicketById = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const ticket = SupportService.getTicketById({
      ticketId: id,
      userId
    });

    return res.status(200).json({
      success: true,
      data: ticket
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

/**
 * PATCH /api/support/tickets/:id
 * Update status or resolution notes
 */
const updateTicket = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { status, resolutionNotes, escalatedToHuman } = req.body;

    const ticket = SupportService.updateTicketStatus({
      ticketId: id,
      userId,
      status,
      resolutionNotes,
      escalatedToHuman
    });

    return res.status(200).json({
      success: true,
      data: ticket
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

/**
 * POST /api/support/tickets/:id/escalate
 * Escalate ticket to a human agent with simulation notice
 */
const escalateTicket = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { language = 'en' } = req.body;

    const result = SupportService.escalateToHuman({
      ticketId: id,
      userId,
      language
    });

    return res.status(200).json({
      success: true,
      data: result.ticket,
      spokenMessage: result.spokenMessage,
      isSimulated: result.isSimulated,
      disclaimer: result.disclaimer
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

/**
 * POST /api/support/faq
 * Query support knowledge base FAQ
 */
const answerFaq = async (req, res, next) => {
  try {
    const { question, language = 'en' } = req.body;
    const result = SupportService.answerSupportFaq({ question, language });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err instanceof SupportError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message }
      });
    }
    next(err);
  }
};

module.exports = {
  createTicket,
  getTickets,
  getTicketById,
  updateTicket,
  escalateTicket,
  answerFaq
};
