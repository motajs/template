import rainFs from '../shader/rain.frag?raw';
import { WeatherPostEffect } from '../weather';

export class RainWeather extends WeatherPostEffect {
    protected getFragmentShader(): string {
        return rainFs;
    }
}
