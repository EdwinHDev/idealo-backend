import 'dotenv/config';
import * as joi from 'joi';

interface EnvVars {
  // Server Configuration
  PORT: number;
  HOST_API: string;
  HOST_ORIGIN: string;

  // Database Configuration
  DB_PASSWORD: string;
  DB_NAME: string;
  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;

  // JWT Configuration
  JWT_SECRET: string;
  JWT_REFRESH_SECRET: string;
}

const envsSchema = joi
  .object({
    // Server Configuration
    PORT: joi.number().required(),
    HOST_API: joi.string().required(),
    HOST_ORIGIN: joi.string().required(),

    // Database Configuration
    DB_PASSWORD: joi.string().required(),
    DB_NAME: joi.string().required(),
    DB_HOST: joi.string().required(),
    DB_PORT: joi.number().required(),
    DB_USERNAME: joi.string().required(),

    // JWT Configuration
    JWT_SECRET: joi.string().required(),
    JWT_REFRESH_SECRET: joi.string().required(),
  })
  .unknown(true);

const { error, value } = envsSchema.validate(process.env) as {
  error?: joi.ValidationError;
  value: EnvVars;
};

if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

const envVars: EnvVars = value;

export const envs = {
  // Server Configuration
  port: envVars.PORT,
  hostApi: envVars.HOST_API,
  hostOrigin: envVars.HOST_ORIGIN,

  // Database Configuration
  dbPassword: envVars.DB_PASSWORD,
  dbName: envVars.DB_NAME,
  dbHost: envVars.DB_HOST,
  dbPort: envVars.DB_PORT,
  dbUsername: envVars.DB_USERNAME,

  // JWT Configuration
  jwtSecret: envVars.JWT_SECRET,
  jwtRefreshSecret: envVars.JWT_REFRESH_SECRET,
};
