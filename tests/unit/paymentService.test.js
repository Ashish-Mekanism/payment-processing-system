import { connect, clearDatabase, disconnect } from "../setup.js";
import paymentService from "../../src/services/paymentService.js";
import Payment from "../../src/models/Payment.js";
import { PAYMENT_STATUS } from "../../src/utils/constants.js";
import { jest } from "@jest/globals";
import gatewaySimulator from "../../src/services/gatewaySimulator.js";
import retryService from "../../src/services/retryService.js";

beforeAll(async () => await connect());
afterEach(async () => {
  await clearDatabase();
  jest.clearAllMocks();
});
afterAll(async () => await disconnect());

jest.spyOn(gatewaySimulator, "processPayment");
jest.spyOn(retryService, "scheduleRetry");
jest.spyOn(retryService, "cancelRetry");
jest.spyOn(retryService, "setRetryHandler");

describe("PaymentService", () => {
  const validPaymentData = {
    amount: 1000,
    currency: "INR",
    merchantId: "merchant-1",
    description: "Test payment"
  };

  describe("createPayment", () => {
    it("should create a new payment with pending status", async () => {
      const { payment, isNew } = await paymentService.createPayment(
        validPaymentData,
        "idem-key-1"
      );

      expect(isNew).toBe(true);
      expect(payment.paymentId).toBeDefined();
      expect(payment.status).toBe(PAYMENT_STATUS.PENDING);
      expect(payment.amount).toBe(1000);
      expect(payment.currency).toBe("INR");
      expect(payment.merchantId).toBe("merchant-1");
      expect(payment.idempotencyKey).toBe("idem-key-1");
      expect(payment.retryCount).toBe(0);
    });

    it("should return existing payment for same idempotency key", async () => {
      const { payment: first } = await paymentService.createPayment(
        validPaymentData,
        "idem-key-2"
      );

      const { payment: second, isNew } = await paymentService.createPayment(
        validPaymentData,
        "idem-key-2"
      );

      expect(isNew).toBe(false);
      expect(second.paymentId).toBe(first.paymentId);
    });

    it("should allow same idempotency key for different merchants", async () => {
      const { payment: first } = await paymentService.createPayment(
        validPaymentData,
        "shared-key"
      );

      const { payment: second } = await paymentService.createPayment(
        { ...validPaymentData, merchantId: "merchant-2" },
        "shared-key"
      );

      expect(first.paymentId).not.toBe(second.paymentId);
    });
  });

  describe("processPayment", () => {
    it("should transition pending → success when gateway succeeds", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "process-success-key"
      );

      gatewaySimulator.processPayment.mockResolvedValue({
        success: true,
        transactionId: "txn_123",
        message: "OK"
      });

      const result = await paymentService.processPayment(payment.paymentId);

      expect(result.status).toBe(PAYMENT_STATUS.SUCCESS);
      expect(result.gatewayResponse.transactionId).toBe("txn_123");
    });

    it("should transition pending → failed when gateway fails and schedule retry", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "process-fail-key"
      );

      gatewaySimulator.processPayment.mockResolvedValue({
        success: false,
        errorCode: "INSUFFICIENT_FUNDS",
        message: "Insufficient funds"
      });

      const result = await paymentService.processPayment(payment.paymentId);

      expect(result.status).toBe(PAYMENT_STATUS.FAILED);
      expect(result.retryCount).toBe(1);
      expect(retryService.scheduleRetry).toHaveBeenCalledWith(
        payment.paymentId,
        1
      );
    });

    it("should prevent concurrent processing of the same payment", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "concurrent-key"
      );

      gatewaySimulator.processPayment.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve({ success: true, transactionId: "txn_456" }),
              100
            )
          )
      );

      const results = await Promise.allSettled([
        paymentService.processPayment(payment.paymentId),
        paymentService.processPayment(payment.paymentId)
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);
      expect(rejected[0].reason.errorCode).toMatch(
        /PAYMENT_LOCKED|INVALID_STATE_TRANSITION/
      );
    });

    it("should not retry beyond max attempts", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "max-retry-key"
      );

      await Payment.updateOne(
        { paymentId: payment.paymentId },
        { $set: { retryCount: 2, maxRetries: 3 } }
      );

      gatewaySimulator.processPayment.mockResolvedValue({
        success: false,
        errorCode: "CARD_DECLINED",
        message: "Card declined"
      });

      const result = await paymentService.processPayment(payment.paymentId);

      expect(result.status).toBe(PAYMENT_STATUS.FAILED);
      expect(result.retryCount).toBe(3);
      expect(retryService.scheduleRetry).not.toHaveBeenCalledWith(
        payment.paymentId,
        3
      );
    });

    it("should throw NotFoundError for non-existent payment", async () => {
      await expect(
        paymentService.processPayment("pay_nonexistent")
      ).rejects.toThrow("not found");
    });
  });

  describe("getPaymentById", () => {
    it("should return payment by ID", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "get-key"
      );

      const found = await paymentService.getPaymentById(payment.paymentId);

      expect(found.paymentId).toBe(payment.paymentId);
      expect(found.amount).toBe(1000);
    });

    it("should throw NotFoundError for non-existent ID", async () => {
      await expect(
        paymentService.getPaymentById("pay_doesnotexist")
      ).rejects.toThrow("not found");
    });
  });

  describe("listPayments", () => {
    it("should return paginated list of payments", async () => {
      for (let i = 0; i < 5; i++) {
        await paymentService.createPayment(validPaymentData, `list-key-${i}`);
      }

      const result = await paymentService.listPayments({ page: 1, limit: 3 });

      expect(result.payments).toHaveLength(3);
      expect(result.pagination.total).toBe(5);
      expect(result.pagination.totalPages).toBe(2);
    });

    it("should filter by status", async () => {
      const { payment } = await paymentService.createPayment(
        validPaymentData,
        "filter-key-1"
      );
      await paymentService.createPayment(validPaymentData, "filter-key-2");

      await Payment.updateOne(
        { paymentId: payment.paymentId },
        { $set: { status: PAYMENT_STATUS.SUCCESS } }
      );

      const result = await paymentService.listPayments({ status: "success" });

      expect(result.payments).toHaveLength(1);
      expect(result.payments[0].status).toBe(PAYMENT_STATUS.SUCCESS);
    });
  });
});
