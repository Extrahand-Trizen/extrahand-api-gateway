import { Router, Request, Response, NextFunction } from 'express';
import { taskService } from '../services/taskService.js';
import { authMiddleware } from '../middleware/auth.js';
import { handleServiceError } from '../utils/errorHandler.js';
import { UserToken } from '../types/service.js';
import logger from '../config/logger.js';

const router = Router();

/**
 * GET /api/v1/book-now/available-leads
 * Proxy: task-service /api/v1/book-now/available-leads
 *
 * Returns all unassigned Book Now tasks that match the partner's work areas.
 * Tasks marked "overdue" in the admin UI are status === 'open' in the DB and
 * are therefore included — no special handling required here.
 *
 * Optional query params: categories, lat, lng, radiusKm
 */
router.get(
  '/available-leads',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const userToken = req.user as UserToken;

      const params: Record<string, any> = {};
      if (req.query.categories) params.categories = String(req.query.categories);
      if (req.query.lat) params.lat = parseFloat(String(req.query.lat));
      if (req.query.lng) params.lng = parseFloat(String(req.query.lng));
      if (req.query.radiusKm) params.radiusKm = parseFloat(String(req.query.radiusKm));

      logger.info('📋 [BookNow] Fetching available leads for partner', {
        profileId: userToken?.profileId,
        params,
      });

      const response = await taskService.getAvailableBookNowLeads(params, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.getAvailableLeads');
    }
  },
);

/**
 * GET /api/v1/book-now/available-qc-orders
 * Proxy: task-service /api/v1/book-now/available-qc-orders
 * Returns unassigned Quick Commerce orders within 3 km of partner.
 */
router.get(
  '/available-qc-orders',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const userToken = req.user as UserToken;
      const params: Record<string, any> = {};
      if (req.query.lat) params.lat = parseFloat(String(req.query.lat));
      if (req.query.lng) params.lng = parseFloat(String(req.query.lng));

      logger.info('📦 [BookNow] Fetching available Quick Commerce orders for partner', {
        profileId: userToken?.profileId,
        params,
      });

      const response = await taskService.getAvailableQcOrders(params, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.getAvailableQcOrders');
    }
  },
);

/**
 * POST /api/v1/book-now/qc-orders/:id/apply
 * Proxy: task-service /api/v1/book-now/qc-orders/:id/apply
 * Atomically claims an available Quick Commerce order for the partner.
 */
router.post(
  '/qc-orders/:id/apply',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;

      logger.info('🤝 [BookNow] Partner applying for Quick Commerce order', {
        orderId: id,
        profileId: userToken?.profileId,
      });

      const response = await taskService.applyQcOrder(id, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.applyQcOrder');
    }
  },
);

/**
 * POST /api/v1/book-now/qc-orders/:id/complete
 * Proxy: task-service /api/v1/book-now/qc-orders/:id/complete
 * Partner marks a Quick Commerce order as delivered and triggers payout.
 */
router.post(
  '/qc-orders/:id/complete',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;

      logger.info('✅ [BookNow] Partner completing Quick Commerce order', {
        orderId: id,
        profileId: userToken?.profileId,
      });

      const response = await taskService.completeQcOrder(id, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.completeQcOrder');
    }
  },
);

/**
 * POST /api/v1/book-now/tasks/:id/partner-accept
 * Proxy: task-service /api/v1/book-now/tasks/:id/partner-accept
 *
 * Atomically assigns the unassigned Book Now task to the calling partner.
 * Only the first partner to call wins — subsequent calls receive 400.
 */
router.post(
  '/tasks/:id/partner-accept',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;

      logger.info('✅ [BookNow] Partner accepting lead', {
        taskId: id,
        profileId: userToken?.profileId,
      });

      const response = await taskService.acceptBookNowLead(id, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.acceptLead');
    }
  },
);

/**
 * GET /api/v1/book-now/my-offers
 * Proxy: task-service /api/v1/book-now/my-offers
 */
router.get(
  '/my-offers',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userToken = req.user as UserToken;
      const response = await taskService.getMyBookNowOffers(userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.getMyOffers');
    }
  },
);

/**
 * POST /api/v1/book-now/tasks/:id/offer-response
 * Body: { action: 'accept' | 'reject' }
 */
router.post(
  '/tasks/:id/offer-response',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;
      const response = await taskService.respondToBookNowOffer(
        id,
        { action: req.body?.action },
        userToken,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.respondToOffer');
    }
  },
);

/**
 * GET /api/v1/book-now/my-leads
 * Proxy: task-service /api/v1/book-now/my-leads
 *
 * Returns the partner's own accepted/active Book Now tasks.
 */
router.get(
  '/my-leads',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const userToken = req.user as UserToken;
      const response = await taskService.getMyBookNowLeads(userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.getMyLeads');
    }
  },
);

router.post(
  '/service-area-change-preview',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workAreas: unknown = req.body?.workAreas;
      if (!Array.isArray(workAreas) || !workAreas.every((area) => typeof area === 'string')) {
        res.status(400).json({ success: false, error: 'Work areas must be provided' });
        return;
      }

      const userToken = req.user as UserToken;
      const response = await taskService.previewPartnerServiceAreaChange(
        {
          workAreas,
          location: req.body?.location,
        },
        userToken,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.previewPartnerServiceAreaChange');
    }
  },
);

/**
 * PATCH /api/v1/book-now/tasks/:id/status
 * Proxy: task-service /api/v1/book-now/tasks/:id/status
 *
 * Partner updates the status of their own active Book Now task.
 * Body: { status: 'started' | 'in_progress' | 'review' | 'completed' }
 */
router.patch(
  '/tasks/:id/status',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;

      logger.info('📋 [BookNow] Partner updating lead status', {
        taskId: id,
        profileId: userToken?.profileId,
        status: req.body?.status,
      });

      const response = await taskService.updateBookNowLeadStatus(id, req.body, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.updateLeadStatus');
    }
  },
);

/**
 * POST /api/v1/book-now/tasks/:id/confirm-assignment
 * Proxy: task-service /api/v1/book-now/tasks/:id/confirm-assignment
 *
 * Partner confirms acknowledgement of their auto-assigned Book Now lead.
 */
router.post(
  '/tasks/:id/confirm-assignment',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userToken = req.user as UserToken;

      logger.info('✅ [BookNow] Partner confirming assignment', {
        taskId: id,
        profileId: userToken?.profileId,
      });

      const response = await taskService.confirmBookNowLead(id, userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.confirmAssignment');
    }
  },
);

/**
 * GET /api/v1/book-now/cancellation-pass-status
 * Proxy: task-service /api/v1/book-now/cancellation-pass-status
 *
 * Returns the partner's current month cancellation pass status.
 */
router.get(
  '/cancellation-pass-status',
  authMiddleware,
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const userToken = req.user as UserToken;
      const response = await taskService.getCancellationPassStatus(userToken);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookNowController.getCancellationPassStatus');
    }
  },
);

export default router;
