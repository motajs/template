import sunFs from '../shader/sun.frag?raw';
import { WeatherPostEffect } from '../weather';

export class SunWeather extends WeatherPostEffect {
    protected getFragmentShader(): string {
        return sunFs;
    }

    protected getOverlayAlias(): string {
        return 'sun.png';
    }

    protected isOverlayRepeat(): boolean {
        return false;
    }
}
