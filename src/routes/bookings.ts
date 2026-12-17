import { Router } from 'express';
import { bookingController } from '../controllers/BookingController.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

router.post('/', authMiddleware, bookingController.createBooking.bind(bookingController));
router.get('/mine', authMiddleware, bookingController.listMyBookings.bind(bookingController));
router.get(
  '/maintenance-packages/mine',
  authMiddleware,
  bookingController.listMyMaintenancePackages.bind(bookingController),
);
router.post(
  '/maintenance-packages/:orderId/visits/:itemId/schedule',
  authMiddleware,
  bookingController.scheduleMaintenancePackageVisit.bind(bookingController),
);
router.post(
  '/maintenance-packages/:orderId/visits/:itemId/reschedule',
  authMiddleware,
  bookingController.rescheduleMaintenancePackageVisit.bind(bookingController),
);
router.post(
  '/maintenance-packages/:orderId/groups/:packageGroupId/cancel',
  authMiddleware,
  bookingController.cancelMaintenancePackage.bind(bookingController),
);
router.get(
  '/refund-follow-ups/mine',
  authMiddleware,
  bookingController.listMyPendingRefundFollowUps.bind(bookingController),
);
router.get(
  '/slot-availability',
  authMiddleware,
  bookingController.getSlotAvailability.bind(bookingController),
);
router.get(
  '/hourly-helper-availability',
  authMiddleware,
  bookingController.getHourlyHelperAvailability.bind(bookingController),
);
router.get(
  '/by-task/:taskId',
  authMiddleware,
  bookingController.getBookingOrderIdForTask.bind(bookingController),
);
router.get(
  '/:orderId/reschedule/eligibility',
  authMiddleware,
  bookingController.getRescheduleEligibility.bind(bookingController),
);
router.get(
  '/:orderId/reschedule/slots',
  authMiddleware,
  bookingController.getRescheduleSlots.bind(bookingController),
);
router.post(
  '/:orderId/reschedule',
  authMiddleware,
  bookingController.rescheduleBooking.bind(bookingController),
);
router.get('/:orderId', authMiddleware, bookingController.getBooking.bind(bookingController));
router.post(
  '/:orderId/abandon',
  authMiddleware,
  bookingController.abandonUnpaidBooking.bind(bookingController),
);
router.post(
  '/:orderId/confirm-payment',
  authMiddleware,
  bookingController.confirmBookingPayment.bind(bookingController),
);
router.post(
  '/:orderId/cancel-item',
  authMiddleware,
  bookingController.cancelBookingItem.bind(bookingController),
);
router.post(
  '/:orderId/cancel',
  authMiddleware,
  bookingController.cancelBooking.bind(bookingController),
);

export default router;
