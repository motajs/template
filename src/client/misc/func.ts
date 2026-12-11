export interface INumberFormatPair {
    /** 进位数字，例如一万就应该写 1e4 */
    readonly start: number;
    /** 改进位对应的缩写标记 */
    readonly flag: string;
}

const DEFAULT_FORMAT_PAIR: INumberFormatPair[] = [
    { start: 1e4, flag: 'w' },
    { start: 1e8, flag: 'e' },
    { start: 1e12, flag: 'z' },
    { start: 1e16, flag: 'j' },
    { start: 1e20, flag: 'g' }
];

/**
 * 格式化数字为缩写字符串
 * @param num 原始数字
 * @param digit 格式化后的预期位数，包含缩写标记字符，真实结果不一定严格等于此值，默认为 6
 * @param pairs 自定义格式化格式数字，要求 `start` 必须严格递增，不会自行排序
 */
export function formatNumber(
    num: number,
    digit: number = 6,
    pairs: INumberFormatPair[] = DEFAULT_FORMAT_PAIR
): string {
    if (!isFinite(num)) return 'Inf';
    if (isNaN(num)) return '???';
    if (pairs.length === 0) return '???';
    if (num < pairs[0].start) {
        return num.toFixed(0);
    }
    const pair = pairs.find(v => {
        const minified = num / v.start;
        return minified <= 10 ** (digit - v.flag.length);
    });
    if (pair) {
        const minified = num / pair.start;
        const minifiedDigit = Math.ceil(Math.log10(minified));
        const str = minified.toFixed(
            Math.max(minifiedDigit - pair.flag.length, 0)
        );
        return str + pair.flag;
    } else {
        return num.toExponential(Math.max(digit - 4, 2));
    }
}
