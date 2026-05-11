import { connect, clearDatabase, disconnect } from "../setup.js";
import request from "supertest";
import app from "../../src/app.js";
import Payment from "../../src/models/Payment.js";
import { PAYMENT_STATUS } from "../../src/utils/constants.js";
import { generatePaymentId } from "../../src/utils/helpers.js";
import { jest } from "@jest/globals";
import gatewaySimulator from "../../src/services/gatewaySimulator.js";
import retryService from "../../src/services/retryService.js";

beforeAll(async () => {
  await connect();
  jest.spyOn(gatewaySimulator, "processPayment").mockResolvedValue({
    success: true,
    transactionId: "txn_integration_123",
    message: "OK"
  });
  jest.spyOn(retryService, "scheduleRetry").mockImplementation(() => {});
  jest.spyOn(retryService, "cancelRetry").mockImplementation(() => {});
  jest.spyOn(retryService, "setRetryHandler").mockImplementation(() => {});
});

afterEach(async () => await clearDatabase());
afterAll(async () => {
  jest.restoreAllMocks();
  await disconnect();
});

describe("Payment API Integration", () => {
  describe("POST /api/v1/payments", () => {
    it("should create a payment with valid data", async () => {
      const res = await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-test-key-1")
        .send({
          amount: 500,
          currency: "INR",
          merchantId: "merchant-int-1"
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.payment.paymentId).toBeDefined();
      expect(res.body.data.payment.status).toBe(PAYMENT_STATUS.PENDING);
      expect(res.body.data.payment.amount).toBe(500);
    });

    it("should return 200 for duplicate idempotency key", async () => {
      await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-dup-key")
        .send({
          amount: 200,
          currency: "INR",
          merchantId: "merchant-int-1"
        });

      const res = await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-dup-key")
        .send({
          amount: 200,
          currency: "INR",
          merchantId: "merchant-int-1"
        });

      expect(res.status).toBe(200);
      expect(res.body.data.idempotent).toBe(true);
    });

    it("should return 400 when Idempotency-Key header is missing", async () => {
      const res = await request(app).post("/api/v1/payments").send({
        amount: 100,
        merchantId: "merchant-int-1"
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("should return 400 for invalid amount", async () => {
      const res = await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-invalid-amount")
        .send({
          amount: -100,
          merchantId: "merchant-int-1"
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it("should return 400 for missing merchantId", async () => {
      const res = await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-no-merchant")
        .send({
          amount: 100
        });

      expect(res.status).toBe(400);
    });
  });

  describe("GET /api/v1/payments/:paymentId", () => {
    it("should return payment details by ID", async () => {
      const createRes = await request(app)
        .post("/api/v1/payments")
        .set("Idempotency-Key", "int-get-key")
        .send({
          amount: 300,
          merchantId: "merchant-int-1"
        });

      const paymentId = createRes.body.data.payment.paymentId;

      const res = await request(app).get(`/api/v1/payments/${paymentId}`);

      expect(res.status).toBe(200);
      expect(res.body.data.payment.paymentId).toBe(paymentId);
    });

    it("should return 404 for non-existent payment", async () => {
      const res = await request(app).get("/api/v1/payments/pay_doesnotexist");

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("PAYMENT_NOT_FOUND");
    });
  });

  describe("GET /api/v1/payments", () => {
    it("should return paginated list", async () => {
      // Create 3 payments
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post("/api/v1/payments")
          .set("Idempotency-Key", `int-list-key-${i}`)
          .send({
            amount: 100 * (i + 1),
            merchantId: "merchant-int-1"
          });
      }

      const res = await request(app).get("/api/v1/payments?page=1&limit=2");

      expect(res.status).toBe(200);
      expect(res.body.data.payments).toHaveLength(2);
      expect(res.body.data.pagination.total).toBe(3);
    });
  });

  describe("POST /api/v1/payments/:paymentId/retry", () => {
    it("should retry a failed payment", async () => {
      const paymentId = generatePaymentId();

      await Payment.create({
        paymentId,
        idempotencyKey: "int-retry-idem",
        amount: 400,
        currency: "INR",
        merchantId: "merchant-int-1",
        status: PAYMENT_STATUS.FAILED,
        errorReason: "CARD_DECLINED",
        retryCount: 1
      });

      const res = await request(app).post(
        `/api/v1/payments/${paymentId}/retry`
      );

      expect(res.status).toBe(200);
      expect(res.body.data.payment.status).toBe(PAYMENT_STATUS.SUCCESS);
    });
  });

  describe("Health check", () => {
    it("should return 200 with status ok", async () => {
      const res = await request(app).get("/health");

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
    });
  });

  describe("404 handler", () => {
    it("should return 404 for unknown routes", async () => {
      const res = await request(app).get("/api/v1/unknown");

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });
});
