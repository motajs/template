import { IAnimationParsedData } from '@motajs/render-anim';
import { AnimationTarget } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import {
    ICombatFlowHandler,
    ICombatFlowHooks,
    IEnemyDamageInfo,
    IMapDamageInfo
} from '@user/data-system';
import { IMapDamageTriggerHooks } from '@/data/enemy';
import {
    DEFAULT_COMBAT_ANIMATION,
    DEFAULT_COMBAT_SOUND,
    DEFAULT_MAP_DAMAGE_ANIMATION,
    DEFAULT_MAP_DAMAGE_SOUND
} from '../config';
import { SETTING_AUTOSAVE_ON_COMBAT } from '../misc';
import { isAutosaveTriggerEnabled, triggerAutosaveIfAllowed } from './autosave';

/**
 * 判断动画资源是否自带任意帧音效
 */
function hasEmbeddedSound(data: IAnimationParsedData | null): boolean {
    if (!data) return false;
    return data.frames.some(frame => (frame.sound?.length ?? 0) > 0);
}

/**
 * 渲染端战斗流程钩子：负责战前自动存档与播放战斗特效/音效
 */
export class ClientCombatHooks implements ICombatFlowHooks<
    IEnemyAttr,
    IHeroAttr
> {
    constructor(readonly state: IClientCore) {}

    async onBeforeCombat(
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>,
        handler?: ICombatFlowHandler<IEnemyAttr, IHeroAttr>
    ): Promise<void> {
        const state = this.state;

        // 战前自动存档并异步落盘（强制战斗或事件脚本中触发的战斗不存档，并排除撞击步已提前写入的在途移动指令）
        if (
            !handler?.force &&
            !state.eventSystem?.executor?.executing &&
            isAutosaveTriggerEnabled(state, SETTING_AUTOSAVE_ON_COMBAT, true)
        ) {
            triggerAutosaveIfAllowed(state, true, true);
        }

        const locator = info.handler.locator;
        const hasMapLocator =
            locator !== null && locator.x >= 0 && locator.y >= 0;

        // 支援怪（24）战前跳跃聚拢动画（使用临时动态图块副本，不破坏怪物上下文）
        const guards = info.handler.enemy.getAttribute('guard');
        if (
            !state.replaySystem.replaying &&
            hasMapLocator &&
            guards.size > 0 &&
            info.handler.context.floor
        ) {
            const layer = state.maps.getMap(
                info.handler.context.floor
            )?.eventLayer;
            if (layer) {
                const jumpTasks: Promise<void>[] = [];
                for (const guardView of guards) {
                    const gLoc =
                        info.handler.context.getEnemyLocatorByView(guardView);
                    if (!gLoc) continue;
                    const dyn = layer.createDynamic(
                        guardView.getBaseEnemy().code,
                        gLoc.x,
                        gLoc.y
                    );
                    if (!dyn) continue;
                    state.mainMapRenderer.vertex?.setStaticAlpha(
                        layer,
                        gLoc.x,
                        gLoc.y,
                        0
                    );
                    dyn.mover.speed(300);
                    dyn.mover.jump(locator.x, locator.y, false);
                    const ctrl = dyn.mover.start();
                    if (ctrl) {
                        jumpTasks.push(
                            ctrl.onEnd.then(async () => {
                                await layer.deleteDynamic(dyn);
                            })
                        );
                    } else {
                        jumpTasks.push(layer.deleteDynamic(dyn));
                    }
                }
                if (jumpTasks.length > 0) {
                    state.soundPlayer.play('jump.opus');
                    await Promise.all(jumpTasks);
                }
            }
        }

        // 优先读取第一个装备栏装备配置的战斗特效动画，未装备或未配置时回退至默认 hand
        const firstEquip = state.hero?.equip?.getEquips()[0];
        const animName =
            firstEquip?.item.equip?.animate || DEFAULT_COMBAT_ANIMATION;
        const animData = state.animationManager.getAnimation(animName);
        if (!hasEmbeddedSound(animData)) {
            state.soundPlayer.play(DEFAULT_COMBAT_SOUND);
        }

        if (state.replaySystem.replaying || !animData) return;

        state.animationManager.play({
            name: animName,
            target: hasMapLocator ? AnimationTarget.Map : AnimationTarget.Hero,
            x: hasMapLocator ? locator.x : 0,
            y: hasMapLocator ? locator.y : 0
        });
    }
}

/**
 * 渲染端地图伤害反馈钩子：订阅数据端地图伤害触发事件并在扣血/位移前播放特效与音效
 */
export class ClientMapDamageHooks implements IMapDamageTriggerHooks {
    constructor(readonly state: IClientCore) {}

    onTriggerMapDamage(damage: Readonly<IMapDamageInfo>): void {
        if (damage.damage <= 0 && damage.extra.repulse.size === 0) return;

        const animData = this.state.animationManager.getAnimation(
            DEFAULT_MAP_DAMAGE_ANIMATION
        );
        if (!hasEmbeddedSound(animData)) {
            this.state.soundPlayer.play(DEFAULT_MAP_DAMAGE_SOUND);
        }
        if (!this.state.replaySystem.replaying && animData) {
            this.state.animationManager.play({
                name: DEFAULT_MAP_DAMAGE_ANIMATION,
                target: AnimationTarget.Hero
            });
        }
    }
}
