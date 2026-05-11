import logger from "../config/logger.js";
import { RETRY_POLICY } from "../utils/constants.js";
import { calculateBackoff } from "../utils/helpers.js";

const activeTimers = new Map();
let retryHandler = null;

export const setRetryHandler = (handler) => {
  retryHandler = handler;
};

export const cancelRetry = (paymentId) => {
  const timer = activeTimers.get(paymentId);
  if (timer) {
    clearTimeout(timer);
    activeTimers.delete(paymentId);
    logger.info("Retry cancelled", { paymentId });
  }
};

export const scheduleRetry = (paymentId, attempt) => {
  cancelRetry(paymentId);

  const delayMs = calculateBackoff(
    attempt - 1,
    RETRY_POLICY.baseDelayMs,
    RETRY_POLICY.backoffMultiplier
  );

  logger.info("Retry scheduled", {
    paymentId,
    attempt,
    delayMs,
    maxAttempts: RETRY_POLICY.maxAttempts
  });

  const timer = setTimeout(async () => {
    activeTimers.delete(paymentId);

    try {
      if (!retryHandler) {
        logger.error("Retry handler not registered", { paymentId });
        return;
      }

      logger.info("Executing retry", { paymentId, attempt });
      await retryHandler(paymentId);
    } catch (error) {
      logger.error("Retry execution failed", {
        paymentId,
        attempt,
        error: error.message
      });
    }
  }, delayMs);

  activeTimers.set(paymentId, timer);
};

export const getPendingCount = () => activeTimers.size;

export const cancelAll = () => {
  for (const [paymentId, timer] of activeTimers) {
    clearTimeout(timer);
    logger.info("Retry cancelled during shutdown", { paymentId });
  }
  activeTimers.clear();
};

export default {
  setRetryHandler,
  scheduleRetry,
  cancelRetry,
  getPendingCount,
  cancelAll
};
