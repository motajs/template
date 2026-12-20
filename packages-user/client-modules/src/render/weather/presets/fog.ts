import fogFs from '../shader/fog.frag?raw';
import { WeatherPostEffect } from '../weather';

export class FogWeather extends WeatherPostEffect {
    protected getFragmentShader(): string {
        return fogFs;
    }

    protected getOverlayAlias(): string {
        return 'fog.png';
    }
}
