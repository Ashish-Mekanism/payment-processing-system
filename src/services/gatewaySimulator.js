import logger from "../config/logger.js";
import { GATEWAY_ERROR_CODES } from "../utils/constants.js";

const TIMEOUT_MS = 5000;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const processPayment = async (paymentData) => {
  const { paymentId, amount } = paymentData;
  const random = Math.random();

  logger.info("Gateway: Processing payment", { paymentId, amount });

  if (random < 0.6) {
    const d = 200 + Math.random() * 300;
    await delay(d);

    const response = {
      success: true,
      transactionId: `txn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      message: "Payment processed successfully"
    };

    logger.info("Gateway: Payment succeeded", {
      paymentId,
      transactionId: response.transactionId
    });
    return response;
  }

  if (random < 0.85) {
    const d = 100 + Math.random() * 200;
    await delay(d);

    const errorCodes = [
      GATEWAY_ERROR_CODES.INSUFFICIENT_FUNDS,
      GATEWAY_ERROR_CODES.CARD_DECLINED,
      GATEWAY_ERROR_CODES.INTERNAL_ERROR
    ];
    const errorCode =
      errorCodes[Math.floor(Math.random() * errorCodes.length)];

    const response = {
      success: false,
      errorCode,
      message: `Payment failed: ${errorCode}`
    };

    logger.warn("Gateway: Payment failed", { paymentId, errorCode });
    return response;
  }

  if (random < 0.95) {
    const d = 2000 + Math.random() * 3000;

    logger.warn("Gateway: Simulating timeout", {
      paymentId,
      delay: Math.round(d)
    });

    await delay(Math.min(d, TIMEOUT_MS));

    return {
      success: false,
      errorCode: GATEWAY_ERROR_CODES.GATEWAY_TIMEOUT,
      message: "Gateway request timed out"
    };
  }

  logger.error("Gateway: Simulating network error", { paymentId });
  return {
    success: false,
    errorCode: GATEWAY_ERROR_CODES.NETWORK_ERROR,
    message: "Network error communicating with gateway"
  };
};

export default { processPayment };
