import type { Request, Response, NextFunction } from 'express';
import { isPollPath, log } from './logger.js';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const path = req.originalUrl.split('?')[0] ?? req.path;
  const poll = isPollPath(path);
  const logIn = poll ? log.http.debug : log.http.info;

  logIn(`→ ${req.method} ${path}`);

  res.on('finish', () => {
    const ms = Date.now() - start;
    const line = `← ${req.method} ${path} ${res.statusCode} ${ms}ms`;
    if (poll) {
      log.http.debug(line);
    } else if (res.statusCode >= 500) {
      log.http.error(line);
    } else if (res.statusCode >= 400) {
      log.http.warn(line);
    } else {
      log.http.info(line);
    }
  });

  next();
}
