import { AppError, PROBLEMS, type Problem, type ProblemCode } from '@app/domain';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

/** Everything that comes in goes through a schema. What is wrong is said by field name, never by repeating the value. */
export function read<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const fields = [...new Set(r.error.issues.map((i) => i.path.join('.') || 'the request'))];
  throw new AppError('VALIDATION_FAILED', `Please check: ${fields.join(', ')}`);
}

const codeOf = (e: { statusCode?: number }): ProblemCode => {
  if (e instanceof AppError) return e.code;
  if (e.statusCode === 429) return 'RATE_LIMITED';
  if (e.statusCode === 413) return 'TOO_LARGE';
  if (e.statusCode !== undefined && e.statusCode >= 400 && e.statusCode < 500) return 'VALIDATION_FAILED';
  return 'INTERNAL';
};

export function sendProblem(req: FastifyRequest, reply: FastifyReply, code: ProblemCode, detail?: string) {
  const [status, title] = PROBLEMS[code];
  const body: Problem = { type: `/problems/${code.toLowerCase().replaceAll('_', '-')}`, title, status, ...(detail && { detail }), code, traceId: req.id };
  return reply.code(status).type('application/problem+json').header('cache-control', 'no-store').send(body);
}

/** Where an error happened. The message comes out first, because a line of a note could look like a place in the code. */
export const places = (e: Error) => e.stack?.replace(e.message, '').split('\n').filter((l) => /^\s+at .*:\d+:\d+\)?$/.test(l)).slice(0, 8);

export function problems(app: FastifyInstance) {
  app.setErrorHandler((e: Error & { statusCode?: number; code?: string }, req, reply) => {
    const code = codeOf(e);
    // Messages of errors can hold what the user wrote (a database repeats the value), so only the kind and the place are logged.
    const cause = e.cause as { code?: string } | undefined;
    if (code === 'NOT_READY' && cause) req.log.warn({ traceId: req.id, code: cause.code }, 'not ready'); // the user only hears "try it again"
    if (code === 'INTERNAL') {
      req.log.error({ traceId: req.id, kind: e.name, code: e.code ?? cause?.code, at: places(e) }, 'request failed');
    }
    return sendProblem(req, reply, code, e instanceof AppError ? e.detail : undefined);
  });
}
