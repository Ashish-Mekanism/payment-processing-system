import Joi from "joi";
import { ValidationError } from "../utils/errors.js";

const createPaymentSchema = Joi.object({
  amount: Joi.number().positive().required().messages({
    "number.base": "Amount must be a number",
    "number.positive": "Amount must be greater than 0",
    "any.required": "Amount is required"
  }),
  currency: Joi.string().length(3).uppercase().default("INR").messages({
    "string.length": "Currency must be a 3-letter code"
  }),
  merchantId: Joi.string().trim().required().messages({
    "any.required": "Merchant ID is required",
    "string.empty": "Merchant ID cannot be empty"
  }),
  description: Joi.string().max(500).allow("").default("")
});

const webhookSchema = Joi.object({
  paymentId: Joi.string().required().messages({
    "any.required": "Payment ID is required"
  }),
  status: Joi.string()
    .valid("pending", "processing", "success", "failed")
    .required()
    .messages({
      "any.only": "Status must be one of: pending, processing, success, failed",
      "any.required": "Status is required"
    }),
  transactionId: Joi.string().allow(null, ""),
  errorCode: Joi.string().allow(null, ""),
  metadata: Joi.object().allow(null)
});

const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      const details = error.details.map((d) => ({
        field: d.path.join("."),
        message: d.message
      }));

      throw new ValidationError("Validation failed", details);
    }

    req.body = value;
    next();
  };
};

export {
  validate,
  createPaymentSchema,
  webhookSchema
};
