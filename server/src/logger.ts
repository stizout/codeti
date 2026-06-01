type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const configuredLevel = (process.env.LOG_LEVEL ?? 'info').toLowerCase() as LogLevel;
const minRank = LEVEL_RANK[configuredLevel] ?? LEVEL_RANK.info;

function emit(level: LogLevel, tag: string, message: string, detail?: unknown): void {
  if (LEVEL_RANK[level] < minRank) return;

  const ts = new Date().toISOString();
  const prefix = `${ts} [${tag}]`;
  const line = detail === undefined ? `${prefix} ${message}` : `${prefix} ${message}`;

  if (level === 'error') {
    console.error(detail === undefined ? line : line, detail);
    return;
  }
  if (level === 'warn') {
    console.warn(detail === undefined ? line : line, detail);
    return;
  }
  console.log(detail === undefined ? line : line, detail);
}

function child(tag: string) {
  return {
    debug: (message: string, detail?: unknown) => emit('debug', tag, message, detail),
    info: (message: string, detail?: unknown) => emit('info', tag, message, detail),
    warn: (message: string, detail?: unknown) => emit('warn', tag, message, detail),
    error: (message: string, detail?: unknown) => emit('error', tag, message, detail),
  };
}

/** Paths polled frequently by the UI — logged at debug unless LOG_LEVEL=debug is already default... use debug only. */
export function isPollPath(path: string): boolean {
  return path === '/api/health' || path.endsWith('/status');
}

export const log = {
  http: child('http'),
  api: child('api'),
  index: child('index'),
  faq: child('faq'),
  scrape: child('scrape'),
  store: child('store'),
};
