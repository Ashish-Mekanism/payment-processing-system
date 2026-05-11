import paymentService from "../services/paymentService.js";
import { formatResponse } from "../utils/helpers.js";
import logger from "../config/logger.js";

const createPayment = async (req, res, next) => {
  try {
    const { payment, isNew } = await paymentService.createPayment(
      req.body,
      req.idempotencyKey
    );

    if (!isNew) {
      return res
        .status(200)
        .json(formatResponse(true, { payment, idempotent: true }));
    }

    setImmediate(async () => {
      try {
        await paymentService.processPayment(payment.paymentId);
      } catch (error) {
        logger.error("Async payment processing failed", {
          paymentId: payment.paymentId,
          error: error.message
        });
      }
    });

    res.status(201).json(formatResponse(true, { payment }));
  } catch (error) {
    next(error);
  }
};

const getPayment = async (req, res, next) => {
  try {
    const payment = await paymentService.getPaymentById(req.params.paymentId);

    res.status(200).json(formatResponse(true, { payment }));
  } catch (error) {
    next(error);
  }
};

const listPayments = async (req, res, next) => {
  try {
    const result = await paymentService.listPayments(req.query);

    res.status(200).json(formatResponse(true, result));
  } catch (error) {
    next(error);
  }
};

const retryPayment = async (req, res, next) => {
  try {
    const payment = await paymentService.processPayment(req.params.paymentId);

    res.status(200).json(formatResponse(true, { payment }));
  } catch (error) {
    next(error);
  }
};

export { createPayment, getPayment, listPayments, retryPayment };

export default {
  createPayment,
  getPayment,
  listPayments,
  retryPayment
};
