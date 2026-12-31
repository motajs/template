import snowFs from '../shader/snow.frag?raw';
import { WeatherPostEffect } from '../weather';

export class SnowWeather extends WeatherPostEffect {
    protected getFragmentShader(): string {
        return snowFs;
    }
}
