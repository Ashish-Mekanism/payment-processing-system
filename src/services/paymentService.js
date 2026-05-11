import Payment from "../models/Payment.js";
import gatewaySimulator from "./gatewaySimulator.js";
import retryService from "./retryService.js";
import logger from "../config/logger.js";
import { generatePaymentId } from "../utils/helpers.js";
import {
  PAYMENT_STATUS,
  VALID_TRANSITIONS,
  RETRY_POLICY
} from "../utils/constants.js";
import { NotFoundError, ConflictError } from "../utils/errors.js";

const handleGatewayFailure = async (payment, gatewayResponse, lockId) => {
  const newRetryCount = payment.retryCount + 1;
  const canRetry = newRetryCount < payment.maxRetries;

  const updated = await Payment.findOneAndUpdate(
    { paymentId: payment.paymentId, lockedBy: lockId },
    {
      $set: {
        status: PAYMENT_STATUS.FAILED,
        gatewayResponse,
        errorReason: gatewayResponse.message || gatewayResponse.errorCode,
        retryCount: newRetryCount,
        lockedAt: null,
        lockedBy: null
      }
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    logger.warn(
      "Failed to update payment after gateway failure — lock may have expired",
      {
        paymentId: payment.paymentId
      }
    );
    return payment;
  }

  if (canRetry) {
    logger.info("Scheduling retry", {
      paymentId: payment.paymentId,
      attempt: newRetryCount,
      maxRetries: payment.maxRetries
    });
    retryService.scheduleRetry(payment.paymentId, newRetryCount);
  } else {
    logger.warn("Max retries exceeded", {
      paymentId: payment.paymentId,
      retryCount: newRetryCount
    });
  }

  return updated;
};

export const createPayment = async (data, idempotencyKey) => {
  const { amount, currency, merchantId, description } = data;

  const existing = await Payment.findOne({ idempotencyKey, merchantId });
  if (existing) {
    logger.info("Idempotent request — returning existing payment", {
      paymentId: existing.paymentId,
      idempotencyKey
    });
    return { payment: existing, isNew: false };
  }

  const paymentId = generatePaymentId();

  const payment = await Payment.create({
    paymentId,
    idempotencyKey,
    amount,
    currency: currency || "INR",
    merchantId,
    description: description || "",
    status: PAYMENT_STATUS.PENDING,
    maxRetries: RETRY_POLICY.maxAttempts
  });

  logger.info("Payment created", { paymentId, amount, merchantId });

  return { payment, isNew: true };
};

export const processPayment = async (paymentId) => {
  const lockId = `worker_${process.pid}_${Date.now()}`;
  const now = new Date();

  const payment = await Payment.findOneAndUpdate(
    {
      paymentId,
      status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED] },
      $or: [
        { lockedAt: null },
        { lockedAt: { $lt: new Date(now.getTime() - Payment.LOCK_TTL_MS) } }
      ]
    },
    {
      $set: {
        status: PAYMENT_STATUS.PROCESSING,
        lockedAt: now,
        lockedBy: lockId
      }
    },
    { returnDocument: "after" }
  );

  if (!payment) {
    const existing = await Payment.findOne({ paymentId });
    if (!existing) {
      throw new NotFoundError(`Payment ${paymentId} not found`);
    }

    if (existing.status === PAYMENT_STATUS.SUCCESS) {
      logger.info("Payment already succeeded, skipping", { paymentId });
      return existing;
    }

    if (existing.status === PAYMENT_STATUS.PROCESSING) {
      throw new ConflictError(
        "Payment is currently being processed",
        "PAYMENT_LOCKED"
      );
    }

    throw new ConflictError(
      `Cannot process payment in ${existing.status} state`,
      "INVALID_STATE_TRANSITION"
    );
  }

  logger.info("Payment processing started", {
    paymentId,
    attempt: payment.retryCount + 1
  });

  try {
    const gatewayResponse = await gatewaySimulator.processPayment({
      paymentId: payment.paymentId,
      amount: payment.amount,
      currency: payment.currency
    });

    if (gatewayResponse.success) {
      const updated = await Payment.findOneAndUpdate(
        { paymentId, status: PAYMENT_STATUS.PROCESSING, lockedBy: lockId },
        {
          $set: {
            status: PAYMENT_STATUS.SUCCESS,
            gatewayResponse,
            lockedAt: null,
            lockedBy: null
          }
        },
        { returnDocument: "after" }
      );

      logger.info("Payment succeeded", {
        paymentId,
        transactionId: gatewayResponse.transactionId
      });

      return updated;
    }

    return await handleGatewayFailure(payment, gatewayResponse, lockId);
  } catch (error) {
    if (
      error?.isAppError &&
      (error.kind === "ConflictError" || error.kind === "NotFoundError")
    ) {
      throw error;
    }

    logger.error("Unexpected error processing payment", {
      paymentId,
      error: error.message
    });

    return await handleGatewayFailure(
      payment,
      {
        success: false,
        errorCode: "UNEXPECTED_ERROR",
        message: error.message
      },
      lockId
    );
  }
};

export const getPaymentById = async (paymentId) => {
  const payment = await Payment.findOne({ paymentId });
  if (!payment) {
    throw new NotFoundError(`Payment ${paymentId} not found`);
  }
  return payment;
};

export const listPayments = async (filters = {}) => {
  const query = {};

  if (filters.status) query.status = filters.status;
  if (filters.merchantId) query.merchantId = filters.merchantId;

  const page = parseInt(filters.page, 10) || 1;
  const limit = Math.min(parseInt(filters.limit, 10) || 20, 100);
  const skip = (page - 1) * limit;

  const [payments, total] = await Promise.all([
    Payment.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Payment.countDocuments(query)
  ]);

  return {
    payments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
};

export const isValidTransition = (fromStatus, toStatus) => {
  const allowed = VALID_TRANSITIONS[fromStatus];
  return allowed && allowed.includes(toStatus);
};

export default {
  createPayment,
  processPayment,
  getPaymentById,
  listPayments,
  isValidTransition
};
