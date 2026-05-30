import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AdminPayload {
  id: string;
  email: string;
  role: string;
  type: 'admin';
}

export interface GuestPayload {
  id: string;
  email: string;
  eventId: string;
  type: 'guest';
}

export type AuthPayload = AdminPayload | GuestPayload;

declare global {
  namespace Express {
    interface Request {
      admin?: AdminPayload;
      guest?: GuestPayload;
    }
  }
}

export const authenticateAdmin = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as AdminPayload;
    if (payload.type !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    req.admin = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

export const authenticateGuest = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as GuestPayload;
    if (payload.type !== 'guest') {
      res.status(403).json({ error: 'Guest access required' });
      return;
    }
    req.guest = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};
