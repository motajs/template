import {
    Hookable,
    HookController,
    IHookController,
    IFaceHandler
} from '@motajs/common';
import {
    FaceDirection,
    IDataCommon,
    IFacedTileLocator,
    shouldReplay
} from '@user/data-common';
import { HeroMover } from './mover';
import {
    IHeroLocation,
    IHeroLocationHooks,
    IHeroLocationSave,
    IHeroMover
} from './types';
import { IGameMap, IMapState } from '../map';

export class HeroLocation
    extends Hookable<IHeroLocationHooks>
    implements IHeroLocation
{
    x: number;
    y: number;
    floorId: string | undefined = undefined;
    map: IGameMap | null = null;

    readonly state: IDataCommon;
    readonly mover: IHeroMover<this>;

    constructor(
        state: IDataCommon,
        loc: IFacedTileLocator,
        faceHandler: IFaceHandler<FaceDirection>
    ) {
        super();
        this.state = state;
        this.x = loc.x;
        this.y = loc.y;
        const mover = new HeroMover(this, faceHandler);
        mover.faceDirection = loc.direction;
        this.mover = mover;
    }

    protected createController(
        hook: Partial<IHeroLocationHooks>
    ): IHookController<IHeroLocationHooks> {
        return new HookController(this, hook);
    }

    @shouldReplay('Setting hero floor should be replayed.')
    setFloor(map: IGameMap | null, silent: boolean = false): void {
        this.floorId = map?.floorId ?? void 0;
        this.map = map;
        this.forEachHook(hook => hook.onSetFloor?.(map, silent));
    }

    @shouldReplay('Setting hero position should be replayed.')
    setPos(x: number, y: number): void {
        this.x = x;
        this.y = y;
        this.forEachHook(hook => hook.onSetPos?.(x, y));
    }

    getCurrentFaceDirection(): FaceDirection {
        return this.mover.faceDirection;
    }

    saveState(): IHeroLocationSave {
        return {
            x: this.x,
            y: this.y,
            direction: this.mover.faceDirection,
            floorId: this.floorId
        };
    }

    loadState(state: IHeroLocationSave): void {
        const replay = this.state.replaySystem;
        replay.disable();
        this.mover.setFaceDir(state.direction);
        this.mover.setMoveDir(state.direction);
        this.setPos(state.x, state.y);
        const maps = (this.state as { readonly maps?: IMapState }).maps;
        if (maps) {
            const target =
                state.floorId !== undefined ? maps.getMap(state.floorId) : null;
            this.setFloor(target, true);
        } else {
            this.floorId = state.floorId;
            this.map = null;
        }
        replay.revert();
    }
}
