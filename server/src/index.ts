import cors from 'cors';
import express from 'express';
import {
  getCachedFaqAggregation,
  getFaqProgressWithCounts,
  runFaqAggregation,
  runFaqReparse,
} from './faqAggregator.js';
import { requestLogger } from './httpLog.js';
import { log } from './logger.js';
import { runAggregation, runRecheck } from './scraper.js';
import { getCachedAllPlayers, getProgress, getCachedMatches } from './utils.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json());
app.use(requestLogger);

app.get('/', (_req, res) => {
  res.type('text/plain').send(
    'Baseball Triple-A API. Use the Next.js app at http://localhost:3000 — not this port.\n',
  );
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/aggregate/status', (_req, res) => {
  res.json(getProgress());
});

app.get('/api/players/triple-a', async (_req, res) => {
  log.api.info('GET /api/players/triple-a');
  try {
    const players = await runAggregation(false);
    const allPlayers = getCachedAllPlayers();
    log.api.info(`triple-a players: ${players.length} matches, ${allPlayers?.length ?? 0} indexed`);
    res.json({
      count: players.length,
      players,
      totalIndexed: allPlayers?.length ?? 0,
      progress: getProgress(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Aggregation failed';
    log.api.error(`GET /api/players/triple-a failed: ${message}`);
    res.status(500).json({
      error: message,
      progress: getProgress(),
      players: getCachedMatches() ?? [],
      totalIndexed: getCachedAllPlayers()?.length ?? 0,
    });
  }
});

app.post('/api/aggregate/refresh', async (_req, res) => {
  log.api.info('POST /api/aggregate/refresh');
  if (getProgress().status === 'running') {
    log.api.warn('index refresh rejected: scrape already running');
    res.status(409).json({ error: 'Aggregation already in progress', progress: getProgress() });
    return;
  }

  void runAggregation(true).catch((err) => {
    log.index.error('index refresh failed', err instanceof Error ? err.message : err);
  });

  res.status(202).json({ message: 'Aggregation started', progress: getProgress() });
});

app.get('/api/faq/aggregate/status', async (_req, res) => {
  res.json(await getFaqProgressWithCounts());
});

app.get('/api/faq/aggregate', async (_req, res) => {
  log.api.info('GET /api/faq/aggregate');
  try {
    const aggregation = await runFaqAggregation(false);
    log.api.info(
      `FAQ aggregate: ${aggregation.playerCount} players, ${aggregation.questions.length} question templates`,
    );
    res.json({
      ...aggregation,
      progress: await getFaqProgressWithCounts(aggregation.playersTarget),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'FAQ aggregation failed';
    log.api.error(`GET /api/faq/aggregate failed: ${message}`);
    res.status(500).json({
      error: message,
      progress: await getFaqProgressWithCounts(),
      ...(getCachedFaqAggregation() ?? {}),
    });
  }
});

app.post('/api/faq/aggregate/refresh', async (_req, res) => {
  log.api.info('POST /api/faq/aggregate/refresh');
  const progress = await getFaqProgressWithCounts();
  if (progress.status === 'running' && progress.phase !== 'idle') {
    log.api.warn('FAQ refresh rejected: job already running');
    res.status(409).json({ error: 'FAQ aggregation already in progress', progress });
    return;
  }

  void runFaqAggregation(true).catch((err) => {
    log.faq.error('FAQ refresh job failed', err instanceof Error ? err.message : err);
  });

  res.status(202).json({ message: 'FAQ page fetch + parse started', progress: await getFaqProgressWithCounts() });
});

app.post('/api/faq/aggregate/reparse', async (_req, res) => {
  log.api.info('POST /api/faq/aggregate/reparse');
  const progress = await getFaqProgressWithCounts();
  if (progress.status === 'running' && progress.phase !== 'idle') {
    log.api.warn('FAQ reparse rejected: job already running');
    res.status(409).json({ error: 'FAQ aggregation already in progress', progress });
    return;
  }

  void runFaqReparse().catch((err) => {
    log.faq.error('FAQ reparse job failed', err instanceof Error ? err.message : err);
  });

  res.status(202).json({
    message: 'FAQ reparse started',
    progress: await getFaqProgressWithCounts(),
  });
});

app.post('/api/aggregate/recheck', async (_req, res) => {
  log.api.info('POST /api/aggregate/recheck');
  if (getProgress().status === 'running') {
    log.api.warn('recheck rejected: scrape running');
    res.status(409).json({ error: 'Aggregation already in progress', progress: getProgress() });
    return;
  }

  try {
    const players = await runRecheck();
    log.api.info(`recheck complete: ${players.length} triple-a matches`);
    res.json({
      message: 'Matches re-computed from saved index',
      count: players.length,
      players,
      totalIndexed: getCachedAllPlayers()?.length ?? 0,
      progress: getProgress(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Re-check failed';
    const status = message.includes('No saved player index') ? 404 : 500;
    log.api.error(`recheck failed: ${message}`);
    res.status(status).json({
      error: message,
      progress: getProgress(),
      players: getCachedMatches() ?? [],
      totalIndexed: getCachedAllPlayers()?.length ?? 0,
    });
  }
});

app.listen(PORT, () => {
  log.api.info(`Express API listening on http://localhost:${PORT} (LOG_LEVEL=${configuredLevel()})`);
});

function configuredLevel(): string {
  return process.env.LOG_LEVEL ?? 'info';
}
