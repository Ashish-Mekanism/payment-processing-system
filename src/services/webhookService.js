import Payment from "../models/Payment.js";
import logger from "../config/logger.js";
import { PAYMENT_STATUS, VALID_TRANSITIONS } from "../utils/constants.js";
import { NotFoundError } from "../utils/errors.js";

export const processWebhook = async (payload) => {
  const { paymentId, status, transactionId, errorCode, metadata } = payload;

  logger.info("Webhook received", { paymentId, status, transactionId });

  const payment = await Payment.findOne({ paymentId });

  if (!payment) {
    logger.warn("Webhook received for unknown payment", { paymentId });
    throw new NotFoundError(`Payment ${paymentId} not found`);
  }

  const webhookEvent = {
    status,
    receivedAt: new Date(),
    raw: payload
  };

  if (payment.status === status) {
    logger.info("Duplicate webhook — status already matches, ignoring", {
      paymentId,
      currentStatus: payment.status
    });

    await Payment.updateOne(
      { paymentId },
      { $push: { webhookHistory: webhookEvent } }
    );

    return { action: "ignored", reason: "duplicate", payment };
  }

  if (payment.status === PAYMENT_STATUS.SUCCESS) {
    logger.warn(
      "Webhook received for already successful payment — ignoring",
      {
        paymentId,
        webhookStatus: status
      }
    );

    await Payment.updateOne(
      { paymentId },
      { $push: { webhookHistory: webhookEvent } }
    );

    return { action: "ignored", reason: "already_terminal", payment };
  }

  if (payment.status === PAYMENT_STATUS.PENDING) {
    logger.warn("Early webhook — payment still pending", {
      paymentId,
      webhookStatus: status
    });

    if (
      status === PAYMENT_STATUS.SUCCESS ||
      status === PAYMENT_STATUS.FAILED
    ) {
      const updated = await Payment.findOneAndUpdate(
        { paymentId, status: PAYMENT_STATUS.PENDING },
        {
          $set: {
            status,
            gatewayResponse: { transactionId, errorCode, source: "webhook" },
            ...(status === PAYMENT_STATUS.FAILED && {
              errorReason: errorCode || "Failed via webhook"
            })
          },
          $push: { webhookHistory: webhookEvent }
        },
        { returnDocument: "after" }
      );

      if (!updated) {
        return { action: "skipped", reason: "state_changed", payment };
      }

      logger.info("Early webhook applied", { paymentId, newStatus: status });
      return {
        action: "applied",
        reason: "early_callback",
        payment: updated
      };
    }

    await Payment.updateOne(
      { paymentId },
      { $push: { webhookHistory: webhookEvent } }
    );

    return { action: "ignored", reason: "invalid_early_transition", payment };
  }

  if (payment.status === PAYMENT_STATUS.PROCESSING) {
    const allowed = VALID_TRANSITIONS[PAYMENT_STATUS.PROCESSING];
    if (!allowed || !allowed.includes(status)) {
      logger.warn("Invalid webhook status transition", {
        paymentId,
        from: payment.status,
        to: status
      });

      await Payment.updateOne(
        { paymentId },
        { $push: { webhookHistory: webhookEvent } }
      );

      return { action: "ignored", reason: "invalid_transition", payment };
    }

    const updated = await Payment.findOneAndUpdate(
      { paymentId, status: PAYMENT_STATUS.PROCESSING },
      {
        $set: {
          status,
          gatewayResponse: {
            transactionId,
            errorCode,
            source: "webhook",
            metadata
          },
          lockedAt: null,
          lockedBy: null,
          ...(status === PAYMENT_STATUS.FAILED && {
            errorReason: errorCode || "Failed via webhook"
          })
        },
        $push: { webhookHistory: webhookEvent }
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      return { action: "skipped", reason: "state_changed", payment };
    }

    logger.info("Webhook applied successfully", {
      paymentId,
      newStatus: status
    });
    return { action: "applied", reason: "normal", payment: updated };
  }

  if (
    payment.status === PAYMENT_STATUS.FAILED &&
    status === PAYMENT_STATUS.SUCCESS
  ) {
    const updated = await Payment.findOneAndUpdate(
      { paymentId, status: PAYMENT_STATUS.FAILED },
      {
        $set: {
          status: PAYMENT_STATUS.SUCCESS,
          gatewayResponse: { transactionId, source: "webhook_late_success" },
          errorReason: null
        },
        $push: { webhookHistory: webhookEvent }
      },
      { returnDocument: "after" }
    );

    if (updated) {
      logger.info("Late success webhook applied to failed payment", {
        paymentId
      });
      return { action: "applied", reason: "late_success", payment: updated };
    }
  }

  await Payment.updateOne(
    { paymentId },
    { $push: { webhookHistory: webhookEvent } }
  );

  logger.info("Webhook recorded but not acted upon", {
    paymentId,
    currentStatus: payment.status,
    webhookStatus: status
  });

  return { action: "ignored", reason: "no_action_taken", payment };
};

export default { processWebhook };
