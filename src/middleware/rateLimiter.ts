import rateLimit from 'express-rate-limit';

/** Protects sensitive auth endpoints from brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many attempts. Please wait a few minutes and try again.',
    },
  },
});

/** A looser limiter for general API traffic. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  // Never rate-limit the session restore that runs on every page load: behind Railway /
  // Cloudflare all users can share one proxy IP, and a 429 here used to log people out.
  skip: (req) => req.path === '/auth/refresh' || req.path === '/auth/me',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again.' },
  },
});
