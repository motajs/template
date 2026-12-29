import {
    AssetCategoryKind,
    AssetListFormat,
    IAssetCategory
} from '@motajs/editor-impl/react';

/** 样板工程在 public/content 下的四个标准素材分类 */
export const TEMPLATE_ASSET_CATEGORIES: readonly IAssetCategory[] = [
    {
        id: 'texture',
        label: '图片',
        kind: AssetCategoryKind.Image,
        dir: 'public/content/texture',
        listPath: 'public/content/texture/.list.jsonc',
        listFormat: AssetListFormat.ObjectList,
        listKey: 'textures'
    },
    {
        id: 'audio',
        label: '音频',
        kind: AssetCategoryKind.Audio,
        dir: 'public/content/audio',
        listPath: 'public/content/audio/.list.jsonc',
        listFormat: AssetListFormat.ObjectList
    },
    {
        id: 'animation',
        label: '动画',
        kind: AssetCategoryKind.Animation,
        dir: 'public/content/animation',
        listPath: 'public/content/animation/.list.jsonc',
        listFormat: AssetListFormat.StringList,
        extension: '.animate'
    },
    {
        id: 'font',
        label: '字体',
        kind: AssetCategoryKind.Font,
        dir: 'public/content/font',
        listPath: 'public/content/font/.list.jsonc',
        listFormat: AssetListFormat.StringList
    }
];
