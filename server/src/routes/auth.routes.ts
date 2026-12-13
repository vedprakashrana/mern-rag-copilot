import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { getMe, login, loginSchema, register, registerSchema } from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { createRateLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';

const router = Router();

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const authRateLimit = createRateLimiter({
  windowSec: 60,
  maxRequests: 20,
  keyPrefix: 'rl:auth',
});

router.post('/register', authRateLimit, validate(registerSchema), asyncHandler(register));
router.post('/login', authRateLimit, validate(loginSchema), asyncHandler(login));
router.get('/me', requireAuth, asyncHandler(getMe));

export default router;
