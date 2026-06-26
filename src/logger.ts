/**
 * Logger utility — writes exclusively to stderr.
 *
 * This is critical for MCP servers using StdioServerTransport:
 * stdout carries the JSON-RPC protocol stream, so any stray
 * console.log() output will corrupt client communication.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLevel: LogLevel = (process.env['LOG_LEVEL'] as LogLevel) ?? 'info';

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[currentLevel];
}

function formatMessage(level: LogLevel, message: string, data?: unknown): string {
  const timestamp = new Date().toISOString();
  const base = `[${timestamp}] [${level.toUpperCase()}] ${message}`;
  if (data !== undefined) {
    return `${base} ${JSON.stringify(data)}`;
  }
  return base;
}

export const logger = {
  debug(message: string, data?: unknown): void {
    if (shouldLog('debug')) {
      process.stderr.write(formatMessage('debug', message, data) + '\n');
    }
  },

  info(message: string, data?: unknown): void {
    if (shouldLog('info')) {
      process.stderr.write(formatMessage('info', message, data) + '\n');
    }
  },

  warn(message: string, data?: unknown): void {
    if (shouldLog('warn')) {
      process.stderr.write(formatMessage('warn', message, data) + '\n');
    }
  },

  error(message: string, data?: unknown): void {
    if (shouldLog('error')) {
      process.stderr.write(formatMessage('error', message, data) + '\n');
    }
  },
};
