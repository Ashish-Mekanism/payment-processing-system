import webhookService from "../services/webhookService.js";
import { formatResponse } from "../utils/helpers.js";

const handlePaymentWebhook = async (req, res, next) => {
  try {
    const result = await webhookService.processWebhook(req.body);

    res.status(200).json(
      formatResponse(true, {
        action: result.action,
        reason: result.reason,
        paymentId: result.payment.paymentId,
        currentStatus: result.payment.status
      })
    );
  } catch (error) {
    next(error);
  }
};

export { handlePaymentWebhook };

export default {
  handlePaymentWebhook
};
