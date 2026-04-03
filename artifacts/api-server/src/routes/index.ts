import { Router, type IRouter } from "express";
import healthRouter from "./health";
import framesRouter from "./frames";
import detectionsRouter from "./detections";
import alertsRouter from "./alerts";
import searchRouter from "./search";
import statsRouter from "./stats";
import videosRouter from "./videos";

const router: IRouter = Router();

router.use(healthRouter);
router.use(framesRouter);
router.use(detectionsRouter);
router.use(alertsRouter);
router.use(searchRouter);
router.use(statsRouter);
router.use(videosRouter);

export default router;
