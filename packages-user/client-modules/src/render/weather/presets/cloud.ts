import cloudFs from '../shader/cloud.frag?raw';
import { WeatherPostEffect } from '../weather';

export class CloudWeather extends WeatherPostEffect {
    protected getFragmentShader(): string {
        return cloudFs;
    }

    protected getOverlayAlias(): string {
        return 'cloud.png';
    }
}
