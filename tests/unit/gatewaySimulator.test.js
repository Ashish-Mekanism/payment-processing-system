import gatewaySimulator from "../../src/services/gatewaySimulator.js";

describe("GatewaySimulator", () => {
  const paymentData = {
    paymentId: "pay_test123",
    amount: 500,
    currency: "INR"
  };

  it("should return a response with required fields", async () => {
    const response = await gatewaySimulator.processPayment(paymentData);

    expect(response).toHaveProperty("success");
    expect(typeof response.success).toBe("boolean");
    expect(response).toHaveProperty("message");

    if (response.success) {
      expect(response).toHaveProperty("transactionId");
      expect(response.transactionId).toBeTruthy();
    } else {
      expect(response).toHaveProperty("errorCode");
    }
  });

  it("should produce varied outcomes over multiple calls", async () => {
    const results = { success: 0, failure: 0 };

    for (let i = 0; i < 20; i++) {
      const response = await gatewaySimulator.processPayment(paymentData);
      if (response.success) {
        results.success++;
      } else {
        results.failure++;
      }
    }

    expect(results.success).toBeGreaterThan(0);
    expect(results.failure).toBeGreaterThan(0);
  }, 60000);

  it("should include valid error codes for failures", async () => {
    const validErrorCodes = [
      "INSUFFICIENT_FUNDS",
      "CARD_DECLINED",
      "INTERNAL_ERROR",
      "GATEWAY_TIMEOUT",
      "NETWORK_ERROR"
    ];

    let failureResponse = null;
    for (let i = 0; i < 100; i++) {
      const response = await gatewaySimulator.processPayment(paymentData);
      if (!response.success) {
        failureResponse = response;
        break;
      }
    }

    if (failureResponse) {
      expect(validErrorCodes).toContain(failureResponse.errorCode);
    }
  }, 30000);
});
