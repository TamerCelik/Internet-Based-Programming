import { Router } from 'express';
import { ParentJwtPayload, requireParentAuth } from '../../middleware/auth.middleware';
import {
  getAnonymizedPilotExport,
  getChildAnalyticsDashboard,
  getChildRecommendations,
} from './analytics.service';

export const analyticsRouter = Router();

analyticsRouter.get('/:childId', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const data = await getChildAnalyticsDashboard(req.params.childId, user.parentId);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/:childId/recommendations', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const recommendations = await getChildRecommendations(req.params.childId, user.parentId);
    res.json(recommendations);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/:childId/export', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const report = await getAnonymizedPilotExport(req.params.childId, user.parentId);
    res.json(report);
  } catch (err) {
    next(err);
  }
});
