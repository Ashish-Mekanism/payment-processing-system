import winston from "winston";
import config from "./env.js";

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.errors({ stack: true }),
  config.nodeEnv === "development"
    ? winston.format.combine(winston.format.colorize(), winston.format.simple())
    : winston.format.json()
);

const logger = winston.createLogger({
  level: config.logLevel,
  format: logFormat,
  defaultMeta: { service: "payment-gateway" },
  transports: [new winston.transports.Console()]
});

if (config.nodeEnv === "test") {
  logger.silent = true;
}

export default logger;
