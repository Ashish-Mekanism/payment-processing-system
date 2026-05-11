import mongoose from "mongoose";
import { PAYMENT_STATUS } from "../utils/constants.js";

const webhookEventSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      required: true
    },
    receivedAt: {
      type: Date,
      default: Date.now
    },
    raw: {
      type: mongoose.Schema.Types.Mixed
    }
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    paymentId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    idempotencyKey: {
      type: String,
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: [1, "Amount must be at least 1"]
    },
    currency: {
      type: String,
      default: "INR",
      uppercase: true
    },
    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
      index: true
    },
    merchantId: {
      type: String,
      required: true
    },
    description: {
      type: String,
      default: ""
    },
    gatewayResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    retryCount: {
      type: Number,
      default: 0
    },
    maxRetries: {
      type: Number,
      default: 3
    },
    lockedAt: {
      type: Date,
      default: null
    },
    lockedBy: {
      type: String,
      default: null
    },
    webhookHistory: {
      type: [webhookEventSchema],
      default: []
    },
    errorReason: {
      type: String,
      default: null
    }
  },
  {
    timestamps: true
  }
);

paymentSchema.index({ idempotencyKey: 1, merchantId: 1 }, { unique: true });

paymentSchema.index({ status: 1, retryCount: 1 });

paymentSchema.statics.LOCK_TTL_MS = 5 * 60 * 1000;

export default mongoose.model("Payment", paymentSchema);
