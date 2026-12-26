import { IExcitable, IExcitableController } from '@motajs/animate';
import { IHookController } from '@motajs/common';
import { IClientCore } from '@user/client-modules';
import { IHeroLocationHooks, IMapLayer, IMapLayerHooks } from '@user/data-base';
import { ITileStore, TileType } from '@user/data-common';
import { clamp } from 'lodash-es';
import { lerpRgba, parseLightColor, TRANSPARENT_RGBA } from './color';
import { MapLightPostEffect } from './postEffect';
import {
    IClientLightController,
    IFloorLightConfig,
    IFloorLightSave,
    ILightSaveData,
    IModifyLightOptions,
    IPointLightConfig,
    IPointLightPatch,
    IResolvedPointLight,
    ISerializedPointLight,
    ISetAmbientOptions,
    ITileLightTemplate,
    LightColorInput,
    LightRgba,
    MAX_LIGHT_COUNT
} from './types';

/** 默认光线浸墙深度（像素） */
const DEFAULT_IMMERSE = 4;
/** 默认阴影与体积光模糊半径（像素） */
const DEFAULT_BLUR = 3;
/** 默认光源高度（以墙高 1.0 为单位） */
const DEFAULT_HEIGHT = 0.5;
/** 默认丁达尔散射强度 */
const DEFAULT_TYNDALL = 0;
/** 默认光源强度倍率 */
const DEFAULT_INTENSITY = 1;

/** 邻接遮挡位掩码：对应着色器 lightmap.frag 中的 bit0..bit3 */
const MASK_LEFT = 1;
const MASK_RIGHT = 2;
const MASK_TOP = 4;
const MASK_BOTTOM = 8;

interface IMutablePointLight {
    readonly id: string;
    x: number;
    y: number;
    followHero: boolean;
    offsetX: number;
    offsetY: number;
    radius: number;
    innerRadius: number;
    color: LightRgba;
    intensity: number;
    occluded: boolean;
    height: number;
    tyndall: number;
}

interface IMutableFloorLight {
    enabled: boolean;
    ambient: LightRgba;
    immerse: number;
    blur: number;
    readonly lights: Map<string, IMutablePointLight>;
}

interface IAmbientTransitionTask {
    readonly floorId: string;
    readonly startAmbient: LightRgba;
    readonly targetAmbient: LightRgba;
    readonly startImmerse: number;
    readonly targetImmerse: number;
    readonly startBlur: number;
    readonly targetBlur: number;
    readonly targetEnabled: boolean;
    startTime: number;
    readonly duration: number;
    readonly resolve: () => void;
}

interface ILightTransitionTask {
    readonly light: IMutablePointLight;
    readonly startX: number;
    readonly targetX: number;
    readonly startY: number;
    readonly targetY: number;
    readonly startOffsetX: number;
    readonly targetOffsetX: number;
    readonly startOffsetY: number;
    readonly targetOffsetY: number;
    readonly startRadius: number;
    readonly targetRadius: number;
    readonly startInnerRadius: number;
    readonly targetInnerRadius: number;
    readonly startColor: LightRgba;
    readonly targetColor: LightRgba;
    readonly startIntensity: number;
    readonly targetIntensity: number;
    readonly startHeight: number;
    readonly targetHeight: number;
    readonly startTyndall: number;
    readonly targetTyndall: number;
    startTime: number;
    readonly duration: number;
    readonly resolve: () => void;
}

export interface IOccluderGridResult {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8Array;
}

//#region 遮挡图构建工具

/**
 * 判定指定图块数字是否作为光线遮挡体：
 * 与原光照插件口径（terrains / autotile / tileset / animates + noPass）一致，
 * 事件层不可通行的地形、动画墙/门、自动元件与 Tileset 阻挡光线，怪物/NPC/道具不阻挡。
 */
export function isOccluderTile(num: number, tileStore: ITileStore): boolean {
    if (num <= 0) return false;
    const raw = tileStore.getData(num);
    if (!raw || raw.eventPass) return false;
    if (raw.doorInfo) return true;
    return (
        raw.type === TileType.Terrain ||
        raw.type === TileType.Animate ||
        raw.type === TileType.Autotile ||
        raw.type === TileType.Tileset
    );
}

/**
 * 根据事件图层构建世界空间 RG8 遮挡图：
 * R 通道编码墙体高度（0 或 255），G 通道编码四向同为遮挡墙体的邻接位掩码，
 * 用于在相邻墙之间无缝封闭、仅在暴露墙面应用 immerse 浸墙效果。
 */
export function buildOccluderGrid(
    layer: IMapLayer | null,
    tileStore: ITileStore
): IOccluderGridResult {
    if (!layer || layer.width <= 0 || layer.height <= 0) {
        return { width: 1, height: 1, data: new Uint8Array(2) };
    }

    const width = layer.width;
    const height = layer.height;
    const solid = new Uint8Array(width * height);

    for (let y = 0; y < height; y++) {
        const rowOffset = y * width;
        for (let x = 0; x < width; x++) {
            const num = layer.getBlock(x, y);
            if (isOccluderTile(num, tileStore)) {
                solid[rowOffset + x] = 1;
            }
        }
    }

    const data = new Uint8Array(width * height * 2);
    for (let y = 0; y < height; y++) {
        const rowOffset = y * width;
        for (let x = 0; x < width; x++) {
            const idx = rowOffset + x;
            if (solid[idx] === 0) continue;

            // 地图边界外侧视为封闭，避免外圈墙体在画布边缘露出多余浸墙亮边
            let mask = 0;
            if (x === 0 || solid[idx - 1] === 1) mask |= MASK_LEFT;
            if (x === width - 1 || solid[idx + 1] === 1) mask |= MASK_RIGHT;
            if (y === 0 || solid[idx - width] === 1) mask |= MASK_TOP;
            if (y === height - 1 || solid[idx + width] === 1) {
                mask |= MASK_BOTTOM;
            }

            const outIdx = idx * 2;
            data[outIdx] = 255;
            data[outIdx + 1] = mask;
        }
    }

    return { width, height, data };
}

//#endregion

function lerpNumber(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function createMutableLight(config: IPointLightConfig): IMutablePointLight {
    const radius = Math.max(0, config.radius);
    const innerRadius =
        config.innerRadius !== undefined
            ? clamp(config.innerRadius, 0, radius)
            : radius * 0.25;
    return {
        id: config.id,
        x: config.x ?? 0,
        y: config.y ?? 0,
        followHero: config.followHero ?? false,
        offsetX: config.offsetX ?? 0,
        offsetY: config.offsetY ?? 0,
        radius,
        innerRadius,
        color: parseLightColor(config.color, TRANSPARENT_RGBA),
        intensity: Math.max(0, config.intensity ?? DEFAULT_INTENSITY),
        occluded: config.occluded ?? true,
        height: Math.max(0, config.height ?? DEFAULT_HEIGHT),
        tyndall: clamp(config.tyndall ?? DEFAULT_TYNDALL, 0, 1)
    };
}

function serializeLight(light: IMutablePointLight): ISerializedPointLight {
    return {
        id: light.id,
        x: light.x,
        y: light.y,
        followHero: light.followHero,
        offsetX: light.offsetX,
        offsetY: light.offsetY,
        radius: light.radius,
        innerRadius: light.innerRadius,
        color: [light.color[0], light.color[1], light.color[2], light.color[3]],
        intensity: light.intensity,
        occluded: light.occluded,
        height: light.height,
        tyndall: light.tyndall
    };
}

function deserializeLight(saved: ISerializedPointLight): IMutablePointLight {
    const radius = Math.max(0, Number(saved.radius) || 0);
    const innerRadius = clamp(Number(saved.innerRadius) || 0, 0, radius);
    return {
        id: saved.id,
        x: Number(saved.x) || 0,
        y: Number(saved.y) || 0,
        followHero: Boolean(saved.followHero),
        offsetX: Number(saved.offsetX) || 0,
        offsetY: Number(saved.offsetY) || 0,
        radius,
        innerRadius,
        color: parseLightColor(saved.color, TRANSPARENT_RGBA),
        intensity: Math.max(0, Number(saved.intensity) || 0),
        occluded: saved.occluded !== false,
        height: Math.max(0, Number(saved.height) || 0),
        tyndall: clamp(Number(saved.tyndall) || 0, 0, 1)
    };
}

/**
 * 渲染端 WebGL2 光照控制器：
 * 管理按楼层隔离的环境暗幕与光源、跨层全局光源、图块自动光源、
 * 平滑渐变动画、勇士跟随同步、RG8 遮挡图维护以及存档读写。
 */
export class ClientLightController
    implements IClientLightController, IExcitable<number>
{
    //#region 内部状态

    private readonly floors: Map<string, IMutableFloorLight> = new Map();
    private readonly globalLights: Map<string, IMutablePointLight> = new Map();
    private readonly tileLightTemplates: Map<number, ITileLightTemplate> =
        new Map();
    private tileAutoLights: IResolvedPointLight[] = [];

    private readonly ambientTasks: Map<string, IAmbientTransitionTask> =
        new Map();
    private readonly lightTasks: Map<string, ILightTransitionTask> = new Map();

    private excitationController: IExcitableController<number> | null = null;
    private heroLocationHook: IHookController<IHeroLocationHooks> | null = null;
    private layerHook: IHookController<IMapLayerHooks> | null = null;
    private boundLayer: IMapLayer | null = null;

    private occluderDirty: boolean = true;
    private tileLightsDirty: boolean = true;
    private sceneDirty: boolean = true;
    private lastHeroX: number = Number.NaN;
    private lastHeroY: number = Number.NaN;

    //#endregion

    constructor(
        private readonly state: IClientCore,
        private readonly postEffect: MapLightPostEffect
    ) {}

    //#region 生命周期挂载

    /**
     * 绑定游戏激励源、勇士切层钩子与当前地图事件层钩子
     */
    init(): void {
        if (!this.excitationController) {
            this.excitationController = this.state.gameExcitation.add(this);
        }
        if (!this.heroLocationHook) {
            this.heroLocationHook = this.state.hero.location.addHook({
                onSetFloor: () => {
                    this.onFloorChanged();
                }
            });
        }
        this.bindCurrentEventLayer();
        this.occluderDirty = true;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    private bindCurrentEventLayer(): void {
        const layer = this.state.hero.location.map?.eventLayer ?? null;
        if (layer === this.boundLayer) return;

        this.layerHook?.unload();
        this.layerHook = null;
        this.boundLayer = layer;

        if (!layer) return;
        this.layerHook = layer.addHook({
            onUpdateBlock: () => {
                this.markMapDirty();
            },
            onUpdateArea: () => {
                this.markMapDirty();
            },
            onResize: () => {
                this.markMapDirty();
            }
        });
    }

    private onFloorChanged(): void {
        this.bindCurrentEventLayer();
        this.occluderDirty = true;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.lastHeroX = Number.NaN;
        this.lastHeroY = Number.NaN;
        this.syncToPostEffect();
    }

    private markMapDirty(): void {
        this.occluderDirty = true;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    //#endregion

    //#region 楼层与光源状态读写

    private resolveFloorId(floorId?: string): string {
        return floorId ?? this.state.hero.location.floorId ?? '';
    }

    private getOrCreateFloor(floorId: string): IMutableFloorLight {
        let entry = this.floors.get(floorId);
        if (!entry) {
            entry = {
                enabled: false,
                ambient: TRANSPARENT_RGBA,
                immerse: DEFAULT_IMMERSE,
                blur: DEFAULT_BLUR,
                lights: new Map()
            };
            this.floors.set(floorId, entry);
        }
        return entry;
    }

    private cancelAmbientTask(floorId: string): void {
        const prev = this.ambientTasks.get(floorId);
        if (!prev) return;
        this.ambientTasks.delete(floorId);
        prev.resolve();
    }

    private cancelLightTask(taskKey: string): void {
        const prev = this.lightTasks.get(taskKey);
        if (!prev) return;
        this.lightTasks.delete(taskKey);
        prev.resolve();
    }

    setAmbient(
        color: LightColorInput | undefined,
        options: ISetAmbientOptions = {}
    ): Promise<void> {
        const floorId = this.resolveFloorId(options.floorId);
        const entry = this.getOrCreateFloor(floorId);
        this.cancelAmbientTask(floorId);

        const targetAmbient =
            color !== undefined
                ? parseLightColor(color, TRANSPARENT_RGBA)
                : entry.ambient;
        const targetImmerse =
            options.immerse !== undefined
                ? Math.max(0, options.immerse)
                : entry.immerse;
        const targetBlur =
            options.blur !== undefined ? Math.max(0, options.blur) : entry.blur;
        const targetEnabled =
            options.enabled !== undefined
                ? options.enabled
                : targetAmbient[3] > 0 ||
                  entry.lights.size > 0 ||
                  this.globalLights.size > 0;
        const duration = Math.max(0, options.time ?? 0);

        if (duration <= 0 || this.state.verifyMode) {
            entry.ambient = targetAmbient;
            entry.immerse = targetImmerse;
            entry.blur = targetBlur;
            entry.enabled = targetEnabled;
            this.sceneDirty = true;
            this.syncToPostEffect();
            return Promise.resolve();
        }

        // 过渡开始前先确保后处理开启，淡出结束后再按 targetEnabled 决定是否关闭
        entry.enabled = true;
        this.sceneDirty = true;
        this.syncToPostEffect();

        return new Promise<void>(resolve => {
            this.ambientTasks.set(floorId, {
                floorId,
                startAmbient: entry.ambient,
                targetAmbient,
                startImmerse: entry.immerse,
                targetImmerse,
                startBlur: entry.blur,
                targetBlur,
                targetEnabled,
                startTime: -1,
                duration,
                resolve
            });
        });
    }

    addLight(config: IPointLightConfig, floorId?: string): void {
        const light = createMutableLight(config);
        if (config.global) {
            this.cancelLightTask(`@global:${light.id}`);
            this.globalLights.set(light.id, light);
            const currFloorId = this.resolveFloorId(floorId);
            if (currFloorId) {
                const currEntry = this.getOrCreateFloor(currFloorId);
                currEntry.enabled = true;
            }
        } else {
            const targetFloorId = this.resolveFloorId(floorId);
            const entry = this.getOrCreateFloor(targetFloorId);
            this.cancelLightTask(`${targetFloorId}:${light.id}`);
            entry.lights.set(light.id, light);
            entry.enabled = true;
        }
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    private findLightEntry(
        id: string,
        floorId?: string
    ): { readonly key: string; readonly light: IMutablePointLight } | null {
        const resolvedFloor = this.resolveFloorId(floorId);
        const floor = this.floors.get(resolvedFloor);
        const floorLight = floor?.lights.get(id);
        if (floorLight) {
            return { key: `${resolvedFloor}:${id}`, light: floorLight };
        }
        const globalLight = this.globalLights.get(id);
        if (globalLight) {
            return { key: `@global:${id}`, light: globalLight };
        }
        return null;
    }

    modifyLight(
        id: string,
        patch: IPointLightPatch,
        options: IModifyLightOptions = {}
    ): Promise<void> {
        const found = this.findLightEntry(id, options.floorId);
        if (!found) return Promise.resolve();

        const { key, light } = found;
        this.cancelLightTask(key);

        if (patch.followHero !== undefined) light.followHero = patch.followHero;
        if (patch.occluded !== undefined) light.occluded = patch.occluded;

        const targetX = patch.x !== undefined ? patch.x : light.x;
        const targetY = patch.y !== undefined ? patch.y : light.y;
        const targetOffsetX =
            patch.offsetX !== undefined ? patch.offsetX : light.offsetX;
        const targetOffsetY =
            patch.offsetY !== undefined ? patch.offsetY : light.offsetY;
        const targetRadius =
            patch.radius !== undefined
                ? Math.max(0, patch.radius)
                : light.radius;
        const targetInnerRadius =
            patch.innerRadius !== undefined
                ? clamp(patch.innerRadius, 0, targetRadius)
                : clamp(light.innerRadius, 0, targetRadius);
        const targetColor =
            patch.color !== undefined
                ? parseLightColor(patch.color, light.color)
                : light.color;
        const targetIntensity =
            patch.intensity !== undefined
                ? Math.max(0, patch.intensity)
                : light.intensity;
        const targetHeight =
            patch.height !== undefined
                ? Math.max(0, patch.height)
                : light.height;
        const targetTyndall =
            patch.tyndall !== undefined
                ? clamp(patch.tyndall, 0, 1)
                : light.tyndall;
        const duration = Math.max(0, options.time ?? 0);

        if (duration <= 0 || this.state.verifyMode) {
            light.x = targetX;
            light.y = targetY;
            light.offsetX = targetOffsetX;
            light.offsetY = targetOffsetY;
            light.radius = targetRadius;
            light.innerRadius = targetInnerRadius;
            light.color = targetColor;
            light.intensity = targetIntensity;
            light.height = targetHeight;
            light.tyndall = targetTyndall;
            this.sceneDirty = true;
            this.syncToPostEffect();
            return Promise.resolve();
        }

        return new Promise<void>(resolve => {
            this.lightTasks.set(key, {
                light,
                startX: light.x,
                targetX,
                startY: light.y,
                targetY,
                startOffsetX: light.offsetX,
                targetOffsetX,
                startOffsetY: light.offsetY,
                targetOffsetY,
                startRadius: light.radius,
                targetRadius,
                startInnerRadius: light.innerRadius,
                targetInnerRadius,
                startColor: light.color,
                targetColor,
                startIntensity: light.intensity,
                targetIntensity,
                startHeight: light.height,
                targetHeight,
                startTyndall: light.tyndall,
                targetTyndall,
                startTime: -1,
                duration,
                resolve
            });
        });
    }

    removeLight(id: string, floorId?: string): boolean {
        const resolvedFloor = this.resolveFloorId(floorId);
        const floor = this.floors.get(resolvedFloor);
        if (floor && floor.lights.has(id)) {
            this.cancelLightTask(`${resolvedFloor}:${id}`);
            floor.lights.delete(id);
            this.sceneDirty = true;
            this.syncToPostEffect();
            return true;
        }
        if (this.globalLights.has(id)) {
            this.cancelLightTask(`@global:${id}`);
            this.globalLights.delete(id);
            this.sceneDirty = true;
            this.syncToPostEffect();
            return true;
        }
        return false;
    }

    clearLights(
        floorId?: string,
        disable: boolean = true,
        includeGlobal: boolean = false
    ): void {
        const resolvedFloor = this.resolveFloorId(floorId);
        const floor = this.floors.get(resolvedFloor);
        if (floor) {
            for (const id of floor.lights.keys()) {
                this.cancelLightTask(`${resolvedFloor}:${id}`);
            }
            floor.lights.clear();
            if (disable) {
                this.cancelAmbientTask(resolvedFloor);
                floor.enabled = false;
                floor.ambient = TRANSPARENT_RGBA;
            }
        }
        if (includeGlobal) {
            for (const id of this.globalLights.keys()) {
                this.cancelLightTask(`@global:${id}`);
            }
            this.globalLights.clear();
        }
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    bindTileLight(tile: number | string, template: ITileLightTemplate): void {
        const num = this.state.tileStore.num(tile);
        if (num === undefined || num <= 0) return;
        this.tileLightTemplates.set(num, template);
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    unbindTileLight(tile: number | string): void {
        const num = this.state.tileStore.num(tile);
        if (num === undefined) return;
        if (!this.tileLightTemplates.delete(num)) return;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    getFloorConfig(floorId?: string): Readonly<IFloorLightConfig> | null {
        const resolvedFloor = this.resolveFloorId(floorId);
        const floor = this.floors.get(resolvedFloor);
        if (!floor) return null;
        return {
            enabled: floor.enabled,
            ambient: [
                floor.ambient[0],
                floor.ambient[1],
                floor.ambient[2],
                floor.ambient[3]
            ],
            immerse: floor.immerse,
            blur: floor.blur
        };
    }

    //#endregion

    //#region 每帧激励与渲染同步

    private rebuildTileAutoLights(layer: IMapLayer | null): void {
        this.tileLightsDirty = false;
        this.tileAutoLights = [];
        if (!layer || this.tileLightTemplates.size === 0) return;

        for (let y = 0; y < layer.height; y++) {
            for (let x = 0; x < layer.width; x++) {
                const num = layer.getBlock(x, y);
                const tpl = this.tileLightTemplates.get(num);
                if (!tpl) continue;
                const radius = Math.max(0, tpl.radius);
                const innerRadius =
                    tpl.innerRadius !== undefined
                        ? clamp(tpl.innerRadius, 0, radius)
                        : radius * 0.25;
                this.tileAutoLights.push({
                    x: x + 0.5,
                    y: y + 0.5,
                    innerRadius,
                    radius,
                    color: parseLightColor(tpl.color, TRANSPARENT_RGBA),
                    intensity: Math.max(0, tpl.intensity ?? DEFAULT_INTENSITY),
                    occluded: tpl.occluded ?? true,
                    height: Math.max(0, tpl.height ?? DEFAULT_HEIGHT),
                    tyndall: clamp(tpl.tyndall ?? DEFAULT_TYNDALL, 0, 1)
                });
            }
        }
    }

    private getHeroVisualCenter(): { readonly x: number; readonly y: number } {
        const visual = this.state.heroRenderer.getHeroVisualPos();
        if (visual) {
            return { x: visual.x + 0.5, y: visual.y + 0.5 };
        }
        return {
            x: this.state.hero.location.x + 0.5,
            y: this.state.hero.location.y + 0.5
        };
    }

    private hasFollowHeroLight(floor: IMutableFloorLight): boolean {
        for (const light of floor.lights.values()) {
            if (light.followHero) return true;
        }
        for (const light of this.globalLights.values()) {
            if (light.followHero) return true;
        }
        return false;
    }

    private resolveLightForGpu(
        light: IMutablePointLight,
        heroCenter: { readonly x: number; readonly y: number }
    ): IResolvedPointLight {
        const x = light.followHero ? heroCenter.x + light.offsetX : light.x;
        const y = light.followHero ? heroCenter.y + light.offsetY : light.y;
        return {
            x,
            y,
            innerRadius: light.innerRadius,
            radius: light.radius,
            color: light.color,
            intensity: light.intensity,
            occluded: light.occluded,
            height: light.height,
            tyndall: light.tyndall
        };
    }

    private syncToPostEffect(): void {
        const floorId = this.state.hero.location.floorId;
        const floor = floorId ? this.floors.get(floorId) : undefined;
        const wasEnabled = this.postEffect.enabled;

        if (!floor || !floor.enabled) {
            this.sceneDirty = false;
            if (wasEnabled) {
                this.postEffect.disable();
                this.state.mainMapRenderer.requestUpdate();
            }
            return;
        }

        const layer = this.state.hero.location.map?.eventLayer ?? null;
        if (this.occluderDirty) {
            this.occluderDirty = false;
            const grid = buildOccluderGrid(layer, this.state.tileStore);
            this.postEffect.setOccluderData(grid.width, grid.height, grid.data);
        }
        if (this.tileLightsDirty) {
            this.rebuildTileAutoLights(layer);
        }

        const heroCenter = this.getHeroVisualCenter();
        this.lastHeroX = heroCenter.x;
        this.lastHeroY = heroCenter.y;

        const resolved: IResolvedPointLight[] = [];
        for (const light of floor.lights.values()) {
            if (resolved.length >= MAX_LIGHT_COUNT) break;
            resolved.push(this.resolveLightForGpu(light, heroCenter));
        }
        for (const light of this.globalLights.values()) {
            if (resolved.length >= MAX_LIGHT_COUNT) break;
            resolved.push(this.resolveLightForGpu(light, heroCenter));
        }
        for (const light of this.tileAutoLights) {
            if (resolved.length >= MAX_LIGHT_COUNT) break;
            resolved.push(light);
        }

        this.postEffect.setSceneData(
            floor.ambient,
            floor.immerse,
            floor.blur,
            resolved
        );
        this.postEffect.enable();
        this.sceneDirty = false;
        this.state.mainMapRenderer.requestUpdate();
    }

    excited(timestamp: number): void {
        // 1. 步进环境光渐变任务
        if (this.ambientTasks.size > 0) {
            const finished: IAmbientTransitionTask[] = [];
            for (const [floorId, task] of this.ambientTasks) {
                if (task.startTime < 0) task.startTime = timestamp;
                const t = clamp(
                    (timestamp - task.startTime) / task.duration,
                    0,
                    1
                );
                const entry = this.floors.get(floorId);
                if (entry) {
                    entry.ambient = lerpRgba(
                        task.startAmbient,
                        task.targetAmbient,
                        t
                    );
                    entry.immerse = lerpNumber(
                        task.startImmerse,
                        task.targetImmerse,
                        t
                    );
                    entry.blur = lerpNumber(task.startBlur, task.targetBlur, t);
                    if (t >= 1) {
                        entry.enabled = task.targetEnabled;
                    }
                }
                this.sceneDirty = true;
                if (t >= 1) {
                    finished.push(task);
                }
            }
            for (const task of finished) {
                this.ambientTasks.delete(task.floorId);
                task.resolve();
            }
        }

        // 2. 步进点光源参数渐变任务
        if (this.lightTasks.size > 0) {
            const finishedKeys: string[] = [];
            const finishedResolves: (() => void)[] = [];
            for (const [key, task] of this.lightTasks) {
                if (task.startTime < 0) task.startTime = timestamp;
                const t = clamp(
                    (timestamp - task.startTime) / task.duration,
                    0,
                    1
                );
                const light = task.light;
                light.x = lerpNumber(task.startX, task.targetX, t);
                light.y = lerpNumber(task.startY, task.targetY, t);
                light.offsetX = lerpNumber(
                    task.startOffsetX,
                    task.targetOffsetX,
                    t
                );
                light.offsetY = lerpNumber(
                    task.startOffsetY,
                    task.targetOffsetY,
                    t
                );
                light.radius = lerpNumber(
                    task.startRadius,
                    task.targetRadius,
                    t
                );
                light.innerRadius = lerpNumber(
                    task.startInnerRadius,
                    task.targetInnerRadius,
                    t
                );
                light.color = lerpRgba(task.startColor, task.targetColor, t);
                light.intensity = lerpNumber(
                    task.startIntensity,
                    task.targetIntensity,
                    t
                );
                light.height = lerpNumber(
                    task.startHeight,
                    task.targetHeight,
                    t
                );
                light.tyndall = lerpNumber(
                    task.startTyndall,
                    task.targetTyndall,
                    t
                );
                this.sceneDirty = true;
                if (t >= 1) {
                    finishedKeys.push(key);
                    finishedResolves.push(task.resolve);
                }
            }
            for (let i = 0; i < finishedKeys.length; i++) {
                this.lightTasks.delete(finishedKeys[i]);
                finishedResolves[i]();
            }
        }

        // 3. 跟随勇士光源的位置变化检测（静止时零重绘开销）
        const floorId = this.state.hero.location.floorId;
        const floor = floorId ? this.floors.get(floorId) : undefined;
        if (floor && floor.enabled && this.hasFollowHeroLight(floor)) {
            const center = this.getHeroVisualCenter();
            const moved =
                Math.abs(center.x - this.lastHeroX) > 1e-4 ||
                Math.abs(center.y - this.lastHeroY) > 1e-4;
            if (moved) {
                this.sceneDirty = true;
            }
        }

        if (this.occluderDirty || this.tileLightsDirty || this.sceneDirty) {
            this.syncToPostEffect();
        }
    }

    //#endregion

    //#region 存档、重置与销毁

    saveState(): ILightSaveData {
        const floors: Record<string, IFloorLightSave> = {};
        for (const [floorId, entry] of this.floors) {
            if (!entry.enabled && entry.lights.size === 0) continue;
            const lights: ISerializedPointLight[] = [];
            for (const light of entry.lights.values()) {
                lights.push(serializeLight(light));
            }
            floors[floorId] = {
                enabled: entry.enabled,
                ambient: [
                    entry.ambient[0],
                    entry.ambient[1],
                    entry.ambient[2],
                    entry.ambient[3]
                ],
                immerse: entry.immerse,
                blur: entry.blur,
                lights
            };
        }

        const globalLights: ISerializedPointLight[] = [];
        for (const light of this.globalLights.values()) {
            globalLights.push(serializeLight(light));
        }

        return { floors, globalLights };
    }

    loadState(data: ILightSaveData): void {
        this.clearAllTasks();
        this.floors.clear();
        this.globalLights.clear();

        if (data?.floors) {
            for (const [floorId, saved] of Object.entries(data.floors)) {
                const lights = new Map<string, IMutablePointLight>();
                if (Array.isArray(saved.lights)) {
                    for (const item of saved.lights) {
                        lights.set(item.id, deserializeLight(item));
                    }
                }
                this.floors.set(floorId, {
                    enabled: Boolean(saved.enabled),
                    ambient: parseLightColor(saved.ambient, TRANSPARENT_RGBA),
                    immerse: Math.max(0, Number(saved.immerse) || 0),
                    blur: Math.max(0, Number(saved.blur) || 0),
                    lights
                });
            }
        }

        if (Array.isArray(data?.globalLights)) {
            for (const item of data.globalLights) {
                this.globalLights.set(item.id, deserializeLight(item));
            }
        }

        this.bindCurrentEventLayer();
        this.occluderDirty = true;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.syncToPostEffect();
    }

    private clearAllTasks(): void {
        for (const task of this.ambientTasks.values()) {
            task.resolve();
        }
        this.ambientTasks.clear();
        for (const task of this.lightTasks.values()) {
            task.resolve();
        }
        this.lightTasks.clear();
    }

    reset(): void {
        this.clearAllTasks();
        this.floors.clear();
        this.globalLights.clear();
        this.occluderDirty = true;
        this.tileLightsDirty = true;
        this.sceneDirty = true;
        this.lastHeroX = Number.NaN;
        this.lastHeroY = Number.NaN;
        this.syncToPostEffect();
    }

    destroy(): void {
        this.clearAllTasks();
        this.excitationController?.revoke();
        this.excitationController = null;
        this.heroLocationHook?.unload();
        this.heroLocationHook = null;
        this.layerHook?.unload();
        this.layerHook = null;
        this.boundLayer = null;
        this.postEffect.disable();
        this.state.mainMapRenderer.removePostEffect(this.postEffect);
        this.postEffect.destroy(this.state.mainMapRenderer.gl);
    }

    //#endregion
}
