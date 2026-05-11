class AppError extends Error {
  constructor(message, statusCode, errorCode, details = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, details = null) {
    super(message, 400, "VALIDATION_ERROR", details);
    this.name = "ValidationError";
  }
}

class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404, "PAYMENT_NOT_FOUND");
    this.name = "NotFoundError";
  }
}

class ConflictError extends AppError {
  constructor(message, errorCode = "DUPLICATE_PAYMENT") {
    super(message, 409, errorCode);
    this.name = "ConflictError";
  }
}

class GatewayError extends AppError {
  constructor(message, gatewayErrorCode) {
    super(message, 502, gatewayErrorCode);
    this.name = "GatewayError";
  }
}

const isAppError = (err) => err instanceof AppError;

export {
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
  GatewayError,
  isAppError
};
