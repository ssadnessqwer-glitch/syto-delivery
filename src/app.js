import { fileURLToPath } from 'node:url';
import express from 'express';
import { handleError, notFound } from './middleware/errors.js';
import { authRouter } from './routes/auth.js';
import { menuRouter } from './routes/menu.js';
import { ordersRouter } from './routes/orders.js';

const publicPath = fileURLToPath(new URL('../public/', import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  const apiRouter = express.Router();
  apiRouter.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  apiRouter.use(express.json({ limit: '32kb' }));
  apiRouter.use('/auth', authRouter);
  apiRouter.use('/orders', ordersRouter);
  apiRouter.use(menuRouter);
  apiRouter.use(notFound);

  app.use('/api', apiRouter);
  app.use(express.static(publicPath));
  app.use(notFound);
  app.use(handleError);
  return app;
}
