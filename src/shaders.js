export const terrainVertexShader = /* glsl */ `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const terrainFragmentShader = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uSeaLevel;
  uniform float uSnowLine;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    vec3 lightDirection = normalize(uSunDirection);
    float height = vWorldPosition.y;
    float slope = 1.0 - clamp(normal.y, 0.0, 1.0);

    vec3 sand = vec3(0.48, 0.40, 0.25);
    vec3 meadow = vec3(0.18, 0.30, 0.13);
    vec3 forest = vec3(0.075, 0.17, 0.095);
    vec3 rock = vec3(0.26, 0.27, 0.25);
    vec3 snow = vec3(0.78, 0.82, 0.82);

    float vegetation = smoothstep(uSeaLevel + 0.7, uSeaLevel + 5.5, height);
    vec3 baseColor = mix(sand, meadow, vegetation);
    float highland = smoothstep(uSeaLevel + 8.0, uSnowLine - 3.0, height);
    baseColor = mix(baseColor, forest, highland * 0.76);
    float exposedRock = max(smoothstep(0.22, 0.62, slope), smoothstep(uSnowLine - 8.0, uSnowLine + 1.0, height) * 0.68);
    baseColor = mix(baseColor, rock, exposedRock);
    float snowAmount = smoothstep(uSnowLine - 1.5, uSnowLine + 3.5, height) * (1.0 - smoothstep(0.28, 0.72, slope));
    baseColor = mix(baseColor, snow, snowAmount);

    float mineralVariation = sin(vWorldPosition.x * 0.34) * sin(vWorldPosition.z * 0.29) * 0.025;
    baseColor += mineralVariation;

    // Phong reflectance, matching the AP3 lighting model.
    float diffuse = max(dot(normal, lightDirection), 0.0);
    vec3 reflectedLight = reflect(-lightDirection, normal);
    float specular = pow(max(dot(reflectedLight, viewDirection), 0.0), 28.0) * 0.075;
    vec3 color = baseColor * (uAmbientColor + uSunColor * diffuse) + uSunColor * specular;

    float fogFactor = smoothstep(uFogNear, uFogFar, distance(cameraPosition, vWorldPosition));
    color = mix(color, uFogColor, fogFactor);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const skyVertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const skyFragmentShader = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform vec3 uHorizonColor;
  uniform vec3 uZenithColor;
  uniform float uDayFactor;
  varying vec3 vDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float horizon = pow(1.0 - max(direction.y, 0.0), 2.2);
    vec3 color = mix(uZenithColor, uHorizonColor, horizon);
    float sunDot = max(dot(direction, normalize(uSunDirection)), 0.0);
    float sunDisc = pow(sunDot, 900.0);
    float sunGlow = pow(sunDot, 18.0) * 0.22;
    color += vec3(1.0, 0.73, 0.43) * (sunDisc * 2.2 + sunGlow) * uDayFactor;
    float stars = step(0.9975, hash(floor(direction * 420.0))) * smoothstep(0.0, 0.35, direction.y);
    color += vec3(0.68, 0.79, 1.0) * stars * (1.0 - uDayFactor) * 0.75;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const waterVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWaveStrength;
  varying vec3 vWorldPosition;

  void main() {
    vec3 displaced = position;
    float waveA = sin(position.x * 0.11 + uTime * 0.85);
    float waveB = sin(position.z * 0.16 - uTime * 0.63);
    float waveC = sin((position.x + position.z) * 0.055 + uTime * 0.42);
    displaced.y += (waveA * 0.32 + waveB * 0.22 + waveC * 0.38) * uWaveStrength;
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const waterFragmentShader = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform vec3 uZenithColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uDayFactor;
  varying vec3 vWorldPosition;

  void main() {
    vec3 dx = dFdx(vWorldPosition);
    vec3 dy = dFdy(vWorldPosition);
    vec3 normal = normalize(cross(dx, dy));
    if (normal.y < 0.0) normal = -normal;
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    vec3 lightDirection = normalize(uSunDirection);
    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
    vec3 deepWater = mix(vec3(0.025, 0.07, 0.10), vec3(0.035, 0.20, 0.24), uDayFactor);
    vec3 reflectedSky = mix(uFogColor, uZenithColor, 0.55);
    vec3 color = mix(deepWater, reflectedSky, 0.22 + fresnel * 0.64);
    vec3 reflectedLight = reflect(-lightDirection, normal);
    float specular = pow(max(dot(reflectedLight, viewDirection), 0.0), 150.0);
    color += uSunColor * specular * 1.1;
    float fogFactor = smoothstep(uFogNear, uFogFar, distance(cameraPosition, vWorldPosition));
    color = mix(color, uFogColor, fogFactor);
    gl_FragColor = vec4(color, 0.88);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
