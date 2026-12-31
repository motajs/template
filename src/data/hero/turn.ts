import { FaceDirection, FaceGroup, ReplayCode } from '@user/data-common';
import { IStateSystem } from '@user/data-system';

/**
 * 执行勇士原地转向并记录 `ReplayCode.Turn`；若省略目标方向则按四方向顺时针旋转
 * @param state 数据端系统状态
 * @param direction 可选目标朝向
 * @returns 转向后的合法四向朝向；若当前正在移动或方向非法则返回 `null`
 */
export function turnHeroDirection(
    state: IStateSystem,
    direction?: FaceDirection
): FaceDirection | null {
    const mover = state.hero.location.mover;
    if (mover.moving) return null;
    const dir4 = state.faceManager.get<FaceDirection>(FaceGroup.Dir4);
    if (!dir4) return null;

    let next: FaceDirection;
    if (direction === undefined) {
        next = dir4.next(dir4.degrade(mover.faceDirection));
    } else {
        const degraded = dir4.degrade(direction);
        if (degraded === FaceDirection.Unknown) return null;
        next = degraded;
    }

    mover.setFaceDir(next);
    state.replaySystem.record(ReplayCode.Turn, next);
    return next;
}
