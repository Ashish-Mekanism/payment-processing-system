import { connect, clearDatabase, disconnect } from "../setup.js";
import request from "supertest";
import app from "../../src/app.js";
import Payment from "../../src/models/Payment.js";
import { PAYMENT_STATUS } from "../../src/utils/constants.js";
import { generatePaymentId } from "../../src/utils/helpers.js";

beforeAll(async () => await connect());
afterEach(async () => await clearDatabase());
afterAll(async () => await disconnect());

describe("Webhook API Integration", () => {
  const seedPayment = async (status, overrides = {}) => {
    const paymentId = generatePaymentId();
    await Payment.create({
      paymentId,
      idempotencyKey: `idem-${paymentId}`,
      amount: 1000,
      currency: "INR",
      merchantId: "merchant-webhook-1",
      status,
      ...overrides
    });
    return paymentId;
  };

  describe("POST /api/v1/webhooks/payment-update", () => {
    it("should update processing payment to success", async () => {
      const paymentId = await seedPayment(PAYMENT_STATUS.PROCESSING);

      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({
          paymentId,
          status: "success",
          transactionId: "txn_webhook_1"
        });

      expect(res.status).toBe(200);
      expect(res.body.data.action).toBe("applied");
      expect(res.body.data.currentStatus).toBe(PAYMENT_STATUS.SUCCESS);
    });

    it("should ignore duplicate webhook", async () => {
      const paymentId = await seedPayment(PAYMENT_STATUS.SUCCESS);

      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({
          paymentId,
          status: "success",
          transactionId: "txn_webhook_dup"
        });

      expect(res.status).toBe(200);
      expect(res.body.data.action).toBe("ignored");
      expect(res.body.data.reason).toBe("duplicate");
    });

    it("should return 400 for invalid payload", async () => {
      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({});

      expect(res.status).toBe(400);
    });

    it("should return 400 for invalid status value", async () => {
      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({
          paymentId: "pay_test",
          status: "invalid_status"
        });

      expect(res.status).toBe(400);
    });

    it("should return 404 for unknown paymentId", async () => {
      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({
          paymentId: "pay_unknown_webhook",
          status: "success"
        });

      expect(res.status).toBe(404);
    });

    it("should handle late success for failed payment", async () => {
      const paymentId = await seedPayment(PAYMENT_STATUS.FAILED, {
        errorReason: "GATEWAY_TIMEOUT"
      });

      const res = await request(app)
        .post("/api/v1/webhooks/payment-update")
        .send({
          paymentId,
          status: "success",
          transactionId: "txn_late_success"
        });

      expect(res.status).toBe(200);
      expect(res.body.data.action).toBe("applied");
      expect(res.body.data.currentStatus).toBe(PAYMENT_STATUS.SUCCESS);
    });
  });
});
