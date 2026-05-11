import { formatResponse } from "../utils/helpers.js";

const idempotencyCheck = (req, res, next) => {
  const idempotencyKey = req.headers["idempotency-key"];

  if (!idempotencyKey) {
    return res.status(400).json(
      formatResponse(false, null, {
        code: "VALIDATION_ERROR",
        message: "Idempotency-Key header is required"
      })
    );
  }

  if (typeof idempotencyKey !== "string" || idempotencyKey.length > 256) {
    return res.status(400).json(
      formatResponse(false, null, {
        code: "VALIDATION_ERROR",
        message: "Idempotency-Key must be a string with max 256 characters"
      })
    );
  }

  req.idempotencyKey = idempotencyKey.trim();
  next();
};

export default idempotencyCheck;
