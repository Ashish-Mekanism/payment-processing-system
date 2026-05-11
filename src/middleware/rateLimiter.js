import rateLimit from "express-rate-limit";
import { API_RATE_LIMIT } from "../utils/constants.js";
import { formatResponse } from "../utils/helpers.js";

const apiLimiter = rateLimit({
  windowMs: API_RATE_LIMIT.windowMs,
  max: API_RATE_LIMIT.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: formatResponse(false, null, {
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many requests, please try again later"
  })
});

const paymentCreationLimiter = rateLimit({
  windowMs: 60000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: formatResponse(false, null, {
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many payment requests, please try again later"
  })
});

export {
  apiLimiter,
  paymentCreationLimiter
};
