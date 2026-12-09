import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const options = { issuer: 'food-delivery', audience: 'food-delivery-web' };

export function credentialStamp(email, passwordHash) {
  return createHmac('sha256', config.jwtSecret).update(JSON.stringify([email, passwordHash])).digest('base64url');
}

export function issueToken(user, passwordHash) {
  const claims = { role: user.role };
  if (user.role === 'admin') claims.credentials = credentialStamp(user.email, passwordHash);
  return jwt.sign(claims, config.jwtSecret, {
    ...options,
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: '8h',
  });
}

export function readToken(token) {
  return jwt.verify(token, config.jwtSecret, { ...options, algorithms: ['HS256'] });
}
