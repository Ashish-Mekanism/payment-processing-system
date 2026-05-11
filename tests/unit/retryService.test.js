import { jest } from '@jest/globals';
import { calculateBackoff } from "../../src/utils/helpers.js";
import retryService from "../../src/services/retryService.js";

describe("retryService", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    retryService.cancelAll();
  });

  afterEach(() => {
    retryService.cancelAll();
    jest.useRealTimers();
  });

  describe("calculateBackoff", () => {
    it("should increase delay exponentially", () => {
      const delay0 = calculateBackoff(0, 1000, 2);
      const delay1 = calculateBackoff(1, 1000, 2);
      const delay2 = calculateBackoff(2, 1000, 2);

      expect(delay0).toBeGreaterThanOrEqual(750);
      expect(delay0).toBeLessThanOrEqual(1250);

      expect(delay1).toBeGreaterThanOrEqual(1500);
      expect(delay1).toBeLessThanOrEqual(2500);

      expect(delay2).toBeGreaterThanOrEqual(3000);
      expect(delay2).toBeLessThanOrEqual(5000);
    });

    it("should respect base delay parameter", () => {
      const delay = calculateBackoff(0, 500, 2);
      expect(delay).toBeGreaterThanOrEqual(375);
      expect(delay).toBeLessThanOrEqual(625);
    });
  });

  describe("scheduleRetry", () => {
    it("should schedule a retry timer", () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      retryService.setRetryHandler(handler);

      retryService.scheduleRetry("pay_test1", 1);

      expect(retryService.getPendingCount()).toBe(1);
    });

    it("should cancel previous timer when scheduling same payment", () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      retryService.setRetryHandler(handler);

      retryService.scheduleRetry("pay_test2", 1);
      retryService.scheduleRetry("pay_test2", 2);

      expect(retryService.getPendingCount()).toBe(1);
    });

    it("should execute handler after delay", async () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      retryService.setRetryHandler(handler);

      retryService.scheduleRetry("pay_test3", 1);

      jest.runAllTimers();

      await Promise.resolve();

      expect(handler).toHaveBeenCalledWith("pay_test3");
    });
  });

  describe("cancelRetry", () => {
    it("should cancel a pending retry", () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      retryService.setRetryHandler(handler);

      retryService.scheduleRetry("pay_cancel", 1);
      expect(retryService.getPendingCount()).toBe(1);

      retryService.cancelRetry("pay_cancel");
      expect(retryService.getPendingCount()).toBe(0);
    });

    it("should be safe to cancel non-existent retry", () => {
      expect(() => retryService.cancelRetry("pay_nonexistent")).not.toThrow();
    });
  });

  describe("cancelAll", () => {
    it("should cancel all pending retries", () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      retryService.setRetryHandler(handler);

      retryService.scheduleRetry("pay_a", 1);
      retryService.scheduleRetry("pay_b", 1);
      retryService.scheduleRetry("pay_c", 1);

      expect(retryService.getPendingCount()).toBe(3);

      retryService.cancelAll();
      expect(retryService.getPendingCount()).toBe(0);
    });
  });
});
