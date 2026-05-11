import crypto from "crypto";

const generatePaymentId = () => {
  return `pay_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
};

const calculateBackoff = (attempt, baseDelay = 1000, multiplier = 2) => {
  const exponentialDelay = baseDelay * Math.pow(multiplier, attempt);
  const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);
  return Math.floor(exponentialDelay + jitter);
};

const formatResponse = (success, data = null, error = null) => {
  const response = { success };
  if (data) response.data = data;
  if (error) response.error = error;
  return response;
};

export {
  generatePaymentId,
  calculateBackoff,
  formatResponse
};
