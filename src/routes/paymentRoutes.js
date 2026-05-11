import express from "express";
const router = express.Router();
import paymentController from "../controllers/paymentController.js";
import idempotencyCheck from "../middleware/idempotency.js";
import { validate, createPaymentSchema } from "../middleware/validator.js";
import { paymentCreationLimiter } from "../middleware/rateLimiter.js";

router.post(
  "/",
  paymentCreationLimiter,
  idempotencyCheck,
  validate(createPaymentSchema),
  paymentController.createPayment
);

router.get("/", paymentController.listPayments);

router.get("/:paymentId", paymentController.getPayment);

router.post("/:paymentId/retry", paymentController.retryPayment);

export default router;
