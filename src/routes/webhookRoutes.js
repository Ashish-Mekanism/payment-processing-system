import express from "express";
const router = express.Router();
import webhookController from "../controllers/webhookController.js";
import { validate, webhookSchema } from "../middleware/validator.js";

router.post(
  "/payment-update",
  validate(webhookSchema),
  webhookController.handlePaymentWebhook
);

export default router;
