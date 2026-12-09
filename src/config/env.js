import dotenv from 'dotenv';

dotenv.config({ quiet: true });

function readPort(value = '3000') {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT должен быть целым числом от 1 до 65535.');
  }
  return port;
}

if (!process.env.DATABASE_URL) {
  throw new Error('Укажите DATABASE_URL в файле .env.');
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('Укажите JWT_SECRET длиной от 32 символов в файле .env.');
}

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: readPort(process.env.PORT),
  jwtSecret: process.env.JWT_SECRET,
};
