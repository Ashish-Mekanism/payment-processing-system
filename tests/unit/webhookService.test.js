import { connect, clearDatabase, disconnect } from "../setup.js";
import webhookService from "../../src/services/webhookService.js";
import Payment from "../../src/models/Payment.js";
import { PAYMENT_STATUS } from "../../src/utils/constants.js";
import { generatePaymentId } from "../../src/utils/helpers.js";

beforeAll(async () => await connect());
afterEach(async () => await clearDatabase());
afterAll(async () => await disconnect());

describe("WebhookService", () => {
  const createPaymentInState = async (status, overrides = {}) => {
    const paymentId = generatePaymentId();
    const payment = await Payment.create({
      paymentId,
      idempotencyKey: `idem-${paymentId}`,
      amount: 1000,
      currency: "INR",
      merchantId: "merchant-1",
      status,
      ...overrides
    });
    return payment;
  };

  describe("duplicate callbacks", () => {
    it("should ignore webhook if status matches current status", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.SUCCESS);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_dup"
      });

      expect(result.action).toBe("ignored");
      expect(result.reason).toBe("duplicate");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.webhookHistory).toHaveLength(1);
    });
  });

  describe("terminal state handling", () => {
    it("should ignore failed webhook for already successful payment", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.SUCCESS);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.FAILED,
        errorCode: "CARD_DECLINED"
      });

      expect(result.action).toBe("ignored");
      expect(result.reason).toBe("already_terminal");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.SUCCESS);
    });
  });

  describe("early callbacks", () => {
    it("should apply success webhook to pending payment", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PENDING);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_early"
      });

      expect(result.action).toBe("applied");
      expect(result.reason).toBe("early_callback");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.SUCCESS);
    });

    it("should apply failed webhook to pending payment", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PENDING);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.FAILED,
        errorCode: "INSUFFICIENT_FUNDS"
      });

      expect(result.action).toBe("applied");
      expect(result.reason).toBe("early_callback");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.FAILED);
      expect(updated.errorReason).toBe("INSUFFICIENT_FUNDS");
    });
  });

  describe("normal webhook (processing state)", () => {
    it("should transition processing → success", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PROCESSING);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_normal"
      });

      expect(result.action).toBe("applied");
      expect(result.reason).toBe("normal");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.SUCCESS);
      expect(updated.lockedAt).toBeNull();
    });

    it("should transition processing → failed", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PROCESSING);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.FAILED,
        errorCode: "GATEWAY_TIMEOUT"
      });

      expect(result.action).toBe("applied");
      expect(result.reason).toBe("normal");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.FAILED);
    });

    it("should reject invalid transition from processing", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PROCESSING);

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.PENDING // invalid: processing → pending
      });

      expect(result.action).toBe("ignored");
      expect(result.reason).toBe("invalid_transition");
    });
  });

  describe("conflicting state (late success)", () => {
    it("should apply late success webhook to failed payment", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.FAILED, {
        errorReason: "GATEWAY_TIMEOUT"
      });

      const result = await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_late"
      });

      expect(result.action).toBe("applied");
      expect(result.reason).toBe("late_success");

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.status).toBe(PAYMENT_STATUS.SUCCESS);
      expect(updated.errorReason).toBeNull();
    });
  });

  describe("unknown payment", () => {
    it("should throw NotFoundError for unknown paymentId", async () => {
      await expect(
        webhookService.processWebhook({
          paymentId: "pay_nonexistent",
          status: PAYMENT_STATUS.SUCCESS
        })
      ).rejects.toThrow("not found");
    });
  });

  describe("webhook history", () => {
    it("should record all webhooks in history array", async () => {
      const payment = await createPaymentInState(PAYMENT_STATUS.PROCESSING);

      await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_1"
      });

      await webhookService.processWebhook({
        paymentId: payment.paymentId,
        status: PAYMENT_STATUS.SUCCESS,
        transactionId: "txn_1"
      });

      const updated = await Payment.findOne({ paymentId: payment.paymentId });
      expect(updated.webhookHistory).toHaveLength(2);
      expect(updated.webhookHistory[0].status).toBe(PAYMENT_STATUS.SUCCESS);
    });
  });
});
