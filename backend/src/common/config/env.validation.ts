import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().default(4000),
  CORS_ORIGINS: Joi.string().required(),

  DATABASE_URL: Joi.string().uri().required(),
  REDIS_URL: Joi.string().uri().required(),

  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().default(30),

  STORAGE_DRIVER: Joi.string().valid('local', 's3').default('local'),
  STORAGE_DIR: Joi.string().default('./storage'),
  STORAGE_ENCRYPTION_KEY: Joi.string().min(16).required(),
  MAX_UPLOAD_MB: Joi.number().default(25),
  MAX_AUDIO_SECONDS: Joi.number().default(120),
  RETENTION_DAYS: Joi.number().default(30),

  ML_SERVICE_URL: Joi.string().uri().optional(),
  ML_INTERNAL_KEY: Joi.string().optional(),
  DEFAULT_MODEL: Joi.string().default('dpdfnet2'),

  ADMIN_EMAIL: Joi.string().email().optional(),
  ADMIN_PASSWORD: Joi.string().optional(),
});
