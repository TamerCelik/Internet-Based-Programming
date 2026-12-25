import { Request, Router } from 'express';
import { GameCategory } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';
import {
  ChildDeviceJwtPayload,
  ParentJwtPayload,
  requireChildOrParentAuth,
} from '../../middleware/auth.middleware';
import { computeNextDifficulty } from './adaptive.engine';
import { generateAdaptiveTask, generateSmartWaitMiniTask } from './task.generator';

export const adaptiveRouter = Router();

const categoryEnum = z.enum(['ATTENTION', 'MEMORY', 'LOGIC', 'LANGUAGE']);

const submitResultSchema = z.object({
  childId: z.string().uuid().optional(),
  category: categoryEnum,
  isCorrect: z.boolean(),
  reactionTimeMs: z.number().int().min(100).max(120000),
});

async function resolveChildId(req: Request, bodyChildId?: string): Promise<string> {
  const user = req.user!;
  if (user.role === 'child') {
    return (user as ChildDeviceJwtPayload).childId;
  }
  const targetId = bodyChildId ?? (typeof req.query.childId === 'string' ? req.query.childId : undefined);
  if (!targetId) {
    throw new AppError('childId is required for parent requests', 400);
  }
  const child = await prisma.child.findFirst({
    where: { id: targetId, parentId: (user as ParentJwtPayload).parentId },
    select: { id: true },
  });
  if (!child) {
    throw new AppError('Child not found or access denied', 404);
  }
  return child.id;
}

adaptiveRouter.get('/next-task', requireChildOrParentAuth, async (req, res, next) => {
  try {
    const childId = await resolveChildId(req);
    const categoryParse = categoryEnum.safeParse(req.query.category ?? 'ATTENTION');
    if (!categoryParse.success) {
      throw new AppError('Invalid category. Use ATTENTION, MEMORY, LOGIC, or LANGUAGE', 400);
    }

    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, currentDifficultyLevel: true },
    });
    if (!child) {
      throw new AppError('Child not found', 404);
    }

    const task = generateAdaptiveTask(categoryParse.data, child.currentDifficultyLevel);
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

/// Ebeveyn meşgul olduğunda Akıllı Bekleme Modu için düşük stresli mini görev üretir.
adaptiveRouter.get('/smart-wait-task', requireChildOrParentAuth, async (req, res, next) => {
  try {
    const childId = await resolveChildId(req);
    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, currentDifficultyLevel: true },
    });
    if (!child) {
      throw new AppError('Child not found', 404);
    }

    const task = generateSmartWaitMiniTask(child.currentDifficultyLevel);
    res.json({ smartWaitMode: true, task });
  } catch (err) {
    next(err);
  }
});

adaptiveRouter.post('/submit', requireChildOrParentAuth, async (req, res, next) => {
  try {
    const data = submitResultSchema.parse(req.body);
    const childId = await resolveChildId(req, data.childId);

    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: {
        id: true,
        currentDifficultyLevel: true,
        consecutiveCorrect: true,
      },
    });
    if (!child) {
      throw new AppError('Child not found', 404);
    }

    const adaptiveResult = computeNextDifficulty({
      currentLevel: child.currentDifficultyLevel,
      consecutiveCorrect: child.consecutiveCorrect,
      isCorrect: data.isCorrect,
      reactionTimeMs: data.reactionTimeMs,
    });

    const [session, updatedChild] = await prisma.$transaction([
      prisma.gameSession.create({
        data: {
          childId: child.id,
          category: data.category as GameCategory,
          difficultyLevel: child.currentDifficultyLevel,
          isCorrect: data.isCorrect,
          reactionTimeMs: data.reactionTimeMs,
        },
      }),
      prisma.child.update({
        where: { id: child.id },
        data: {
          currentDifficultyLevel: adaptiveResult.nextLevel,
          consecutiveCorrect: adaptiveResult.nextConsecutiveCorrect,
        },
        select: {
          id: true,
          currentDifficultyLevel: true,
          consecutiveCorrect: true,
        },
      }),
    ]);

    res.status(201).json({
      session,
      adaptive: adaptiveResult,
      child: updatedChild,
      nextTask: generateAdaptiveTask(data.category, adaptiveResult.nextLevel),
    });
  } catch (err) {
    next(err);
  }
});
