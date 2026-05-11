import logger from "../config/logger.js";
import { isAppError } from "../utils/errors.js";
import { formatResponse } from "../utils/helpers.js";

const errorHandler = (err, req, res, next) => {
  if (isAppError(err)) {
    logger.warn("Application error", {
      errorCode: err.errorCode,
      message: err.message,
      statusCode: err.statusCode,
      path: req.path
    });

    return res.status(err.statusCode).json(
      formatResponse(false, null, {
        code: err.errorCode,
        message: err.message,
        ...(err.details && { details: err.details })
      })
    );
  }

  if (err.name === "ValidationError" && err.errors) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message
    }));

    return res.status(400).json(
      formatResponse(false, null, {
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        details
      })
    );
  }

  if (err.code === 11000) {
    return res.status(409).json(
      formatResponse(false, null, {
        code: "DUPLICATE_PAYMENT",
        message: "A payment with this idempotency key already exists"
      })
    );
  }

  logger.error("Unhandled error", {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  });

  const statusCode = err.statusCode || 500;

  res.status(statusCode).json(
    formatResponse(false, null, {
      code: "INTERNAL_ERROR",
      message:
        process.env.NODE_ENV === "production"
          ? "An unexpected error occurred"
          : err.message
    })
  );
};

export default errorHandler;
