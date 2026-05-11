import app from "./app.js";
import connectDB from "./src/config/db.js";
import config from "./src/config/env.js";
import paymentService from "./src/services/paymentService.js";
import retryService from "./src/services/retryService.js";

connectDB()
  .then(() => {
    retryService.setRetryHandler((paymentId) =>
      paymentService.processPayment(paymentId)
    );

    app.listen(config.port, () => {
      console.log(`Server running on port ${config.port}`);
    });
  })
  .catch((err) => {
    console.error("Failed to connect to database", err);
  });
