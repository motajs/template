import { IAnimationParsedData } from '@motajs/render-anim';
import { AnimationTarget } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import {
    ICombatFlowHooks,
    IEnemyDamageInfo,
    IMapDamageInfo
} from '@user/data-system';
import { IMapDamageTriggerHooks } from '@/data/enemy';

/** 默认战斗特效动画名称 */
const DEFAULT_COMBAT_ANIMATION = 'hand';
/** 默认战斗音效文件名 */
const DEFAULT_COMBAT_SOUND = 'attack.opus';
/** 默认地图伤害特效动画名称 */
const DEFAULT_MAP_DAMAGE_ANIMATION = 'zone';
/** 默认地图伤害音效文件名 */
const DEFAULT_MAP_DAMAGE_SOUND = 'zone.opus';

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
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>
    ): Promise<void> {
        const state = this.state;

        // 战前自动存档并异步落盘，便于随时撤回及在自动存档栏预览/跨刷新读取
        if (!state.replaySystem.replaying) {
            state.save.autosave(state);
            void state.save.saveAutosaveToDB?.();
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

        const locator = info.handler.locator;
        const hasMapLocator =
            locator !== null && locator.x >= 0 && locator.y >= 0;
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
        // 阻击后退或捕捉移动期间勇士原地等待动态图块动画完成，先将勇士行走动画切回站立帧
        if (damage.extra.repulse.size > 0 || damage.extra.catch.size > 0) {
            this.state.heroRenderer?.stopAnimate();
        }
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
