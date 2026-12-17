import { Request, Response, NextFunction } from 'express';
import { taskService } from '../services/taskService.js';
import { handleServiceError } from '../utils/errorHandler.js';

export class BookingController {
  async createBooking(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.createBooking(req.body, req.user);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.createBooking');
    }
  }

  async listMyBookings(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const limit = req.query.limit
        ? parseInt(String(req.query.limit), 10)
        : undefined;
      const page = req.query.page
        ? parseInt(String(req.query.page), 10)
        : undefined;

      const response = await taskService.listMyBookings(
        { limit, page },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.listMyBookings');
    }
  }

  async listMyMaintenancePackages(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.listMyMaintenancePackages(req.user);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.listMyMaintenancePackages');
    }
  }

  async scheduleMaintenancePackageVisit(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.scheduleMaintenancePackageVisit(
        req.params.orderId,
        req.params.itemId,
        req.body,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.scheduleMaintenancePackageVisit');
    }
  }

  async rescheduleMaintenancePackageVisit(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.rescheduleMaintenancePackageVisit(
        req.params.orderId,
        req.params.itemId,
        req.body,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.rescheduleMaintenancePackageVisit');
    }
  }

  async cancelMaintenancePackage(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.cancelMaintenancePackage(
        req.params.orderId,
        req.params.packageGroupId,
        { reason: req.body?.reason },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.cancelMaintenancePackage');
    }
  }

  async listMyPendingRefundFollowUps(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const response = await taskService.listMyPendingRefundFollowUps(req.user);
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.listMyPendingRefundFollowUps');
    }
  }

  async getSlotAvailability(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const date = String(req.query.date || '').trim();
      const city = String(req.query.city || '').trim();
      if (!date || !city) {
        res.status(400).json({ success: false, error: 'date and city are required' });
        return;
      }

      // durationMinutes is optional — forwarded as-is so task-service can
      // include per-slot partner capacity in the response.
      const durationMinutes = req.query.durationMinutes
        ? String(req.query.durationMinutes)
        : undefined;
      const availabilityMode = req.query.availabilityMode === 'hourly' ? 'hourly' : 'standard';
      const area = req.query.area ? String(req.query.area) : undefined;
      const serviceArea = req.query.serviceArea ? String(req.query.serviceArea) : undefined;
      const serviceAddress = req.query.serviceAddress ? String(req.query.serviceAddress) : undefined;
      const lat = req.query.lat ? String(req.query.lat) : undefined;
      const lng = req.query.lng ? String(req.query.lng) : undefined;
      const preferredHelperGender = req.query.preferredHelperGender
        ? String(req.query.preferredHelperGender)
        : undefined;
      const categorySlug =
        String(req.query.categorySlug || '').trim().toLowerCase() === 'daily-labour'
          ? 'daily-labour'
          : undefined;

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getBookNowSlotAvailability(
        {
          date,
          city,
          durationMinutes,
          availabilityMode,
          area,
          serviceArea,
          serviceAddress,
          lat,
          lng,
          preferredHelperGender,
          categorySlug,
        },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getSlotAvailability');
    }
  }

  async getHourlyHelperAvailability(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const area = String(req.query.area || '').trim();
      const address = String(req.query.address || '').trim();
      const city = String(req.query.city || '').trim();
      const state = String(req.query.state || '').trim();
      if (!area && !address) {
        res.status(400).json({ success: false, error: 'area or address is required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getHourlyHelperAvailability(
        { area, address, city, state },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getHourlyHelperAvailability');
    }
  }

  async getBookingOrderIdForTask(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getBookingOrderIdForTask(
        req.params.taskId,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getBookingOrderIdForTask');
    }
  }

  async getBooking(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getBookingOrder(
        req.params.orderId,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getBooking');
    }
  }

  async getRescheduleEligibility(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getBookingRescheduleEligibility(
        req.params.orderId,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getRescheduleEligibility');
    }
  }

  async getRescheduleSlots(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.getBookingRescheduleSlots(
        req.params.orderId,
        { date: String(req.query.date || '') },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.getRescheduleSlots');
    }
  }

  async rescheduleBooking(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.rescheduleBookingOrder(
        req.params.orderId,
        req.body,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.rescheduleBooking');
    }
  }

  async cancelBookingItem(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const taskId = String(req.body?.taskId || '').trim();
      if (!taskId) {
        res.status(400).json({ success: false, error: 'taskId is required' });
        return;
      }

      const response = await taskService.cancelBookingOrderItem(
        req.params.orderId,
        { taskId, reason: req.body?.reason },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.cancelBookingItem');
    }
  }

  async cancelBooking(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.cancelBookingOrder(
        req.params.orderId,
        { reason: req.body?.reason },
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.cancelBooking');
    }
  }

  async abandonUnpaidBooking(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.abandonUnpaidBookingOrder(
        req.params.orderId,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.abandonUnpaidBooking');
    }
  }

  async confirmBookingPayment(
    req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      res.setHeader('X-Served-By', 'api-gateway');
      res.setHeader('X-Target-Service', 'task-service');

      const response = await taskService.confirmBookingPayment(
        req.params.orderId,
        req.user,
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      handleServiceError(error, res, 'BookingController.confirmBookingPayment');
    }
  }
}

export const bookingController = new BookingController();
