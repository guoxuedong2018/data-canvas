import jwt from 'jsonwebtoken';
import { verifyToken } from '../src/lib/auth';

function secret() {
  if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is required in production');
  }
  return process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-prod';
}

const verification = { algorithms: ['HS256'] as jwt.Algorithm[], issuer: 'data-canvas' };

export function verifyAccessToken(token: string): { userId: string } | null {
  const payload = verifyToken(token);
  if (!payload || payload.type !== 'access' || typeof payload.userId !== 'string') return null;
  return { userId: payload.userId };
}

export function authorizeProject(token: unknown, userId: string, projectId: string) {
  if (typeof token !== 'string' || !token) {
    return { error: { code: 'PROJECT_TOKEN_REQUIRED', message: 'join requires a projectToken' } };
  }
  const invalid = { error: { code: 'PROJECT_TOKEN_INVALID', message: 'Invalid project membership token' } };
  try {
    const decoded = jwt.verify(token, secret(), {
      ...verification,
      audience: 'data-canvas-realtime',
      clockTolerance: 30,
    });
    if (
      typeof decoded === 'string' ||
      decoded.type !== 'realtime' ||
      decoded.userId !== userId ||
      decoded.projectId !== projectId
    )
      return invalid;
    return { role: typeof decoded.role === 'string' ? decoded.role : '', error: undefined };
  } catch {
    return invalid;
  }
}
