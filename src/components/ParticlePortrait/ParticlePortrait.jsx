import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { PORTRAIT_CONFIG } from './config/portraitConfig.js';
import vertexShader from './shaders/particle.vert';
import fragmentShader from './shaders/particle.frag';
import { disposeScene } from './utils/disposeScene.js';
import {
  extractPortraitPixelData,
  loadPortraitTexture,
} from './utils/portraitImage.js';
import { createPortraitParticleGeometry } from './utils/particleGeometry.js';
import './ParticlePortrait.css';

function smoothstep(edge0, edge1, value) {
  if (edge1 <= edge0) {
    return value >= edge1 ? 1 : 0;
  }
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function detectLowEndDevice() {
  const cores = typeof navigator.hardwareConcurrency === 'number'
    ? navigator.hardwareConcurrency
    : 8;
  const memory = typeof navigator.deviceMemory === 'number'
    ? navigator.deviceMemory
    : 8;
  return cores <= 4 || memory <= 4;
}

function getEffectivePixelRatio(isLowEnd) {
  const maxDpr = isLowEnd
    ? PORTRAIT_CONFIG.lowEndMaxPixelRatio
    : PORTRAIT_CONFIG.maxPixelRatio;
  return Math.min(window.devicePixelRatio || 1, maxDpr);
}

function fitCameraToPortrait(camera, width, height, portraitAspect) {
  const viewportAspect = width / height;
  camera.aspect = viewportAspect;

  const { portraitHeight } = PORTRAIT_CONFIG.particles;
  const baseZ = PORTRAIT_CONFIG.camera.position[2];
  const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
  const tanHalfFov = Math.tan(halfFovRad);

  const portraitWidth = portraitHeight * portraitAspect;
  const requiredHeightZ =
    (portraitHeight * PORTRAIT_CONFIG.camera.fitPadding) / (2 * tanHalfFov);
  const requiredWidthZ =
    (portraitWidth * PORTRAIT_CONFIG.camera.fitPadding) /
    (2 * tanHalfFov * Math.max(viewportAspect, 0.1));

  camera.position.z = Math.max(baseZ, requiredHeightZ, requiredWidthZ);
  camera.updateProjectionMatrix();
}

/**
 * Three.js viewport and mouse-interactive GLSL ShaderMaterial particle portrait.
 */
function ParticlePortrait() {
  const containerRef = useRef(null);
  const textureRef = useRef(null);
  const portraitDataRef = useRef(null);
  const materialRef = useRef(null);

  const [loadState, setLoadState] = useState({
    status: 'loading',
    error: null,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    let isCancelled = false;
    const isLowEnd = detectLowEndDevice();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = getEffectivePixelRatio(isLowEnd);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PORTRAIT_CONFIG.backgroundColor);

    const { fov, near, far, position } = PORTRAIT_CONFIG.camera;
    const camera = new THREE.PerspectiveCamera(fov, width / height, near, far);
    camera.position.set(...position);
    fitCameraToPortrait(camera, width, height, 0.75);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowEnd,
      powerPreference: isLowEnd ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.domElement.className = 'particle-portrait-canvas';
    container.appendChild(renderer.domElement);

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;

    const applyReducedMotionUniforms = (material) => {
      if (!material) {
        return;
      }
      material.uniforms.uFloatAmplitude.value = prefersReducedMotion
        ? 0
        : PORTRAIT_CONFIG.particles.floatAmplitude;
      material.uniforms.uTurbulenceStrength.value = prefersReducedMotion
        ? 0
        : PORTRAIT_CONFIG.physics.turbulenceStrength;
      material.uniforms.uSwirlStrength.value = prefersReducedMotion
        ? 0
        : PORTRAIT_CONFIG.physics.swirlStrength;
    };

    const handleReducedMotionChange = (event) => {
      prefersReducedMotion = event.matches;
      applyReducedMotionUniforms(materialRef.current);
    };
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

    const interactionState = {
      targetProgress: 0,
      targetHover: 0,
      targetMouse: new THREE.Vector2(0, 0),
      prevMouse: new THREE.Vector2(0, 0),
      instantVelocity: new THREE.Vector2(0, 0),
    };

    const tempPointerVec = new THREE.Vector3();
    const tempRayDir = new THREE.Vector3();

    const updatePointerFromEvent = (event) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);

      // Project normalized pointer coordinates onto the z = 0 portrait plane.
      tempPointerVec.set(ndcX, ndcY, 0.5).unproject(camera);
      tempRayDir.copy(tempPointerVec).sub(camera.position).normalize();
      if (Math.abs(tempRayDir.z) > 1e-5) {
        const distanceToPlane = -camera.position.z / tempRayDir.z;
        interactionState.targetMouse.set(
          camera.position.x + tempRayDir.x * distanceToPlane,
          camera.position.y + tempRayDir.y * distanceToPlane
        );
      }

      if (prefersReducedMotion) {
        interactionState.targetProgress = 0;
        interactionState.targetHover = 0;
        return;
      }

      const distFromCenter = Math.hypot(ndcX, ndcY);
      const { centerAttractionRadius, scatterThreshold } = PORTRAIT_CONFIG.interaction;
      interactionState.targetProgress = smoothstep(
        centerAttractionRadius,
        scatterThreshold,
        distFromCenter
      );
      interactionState.targetHover = 1;
    };

    const handlePointerLeave = () => {
      interactionState.targetProgress = 0;
      interactionState.targetHover = 0;
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerenter', updatePointerFromEvent, { passive: true });
    canvas.addEventListener('pointermove', updatePointerFromEvent, { passive: true });
    canvas.addEventListener('pointerdown', updatePointerFromEvent, { passive: true });
    canvas.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    canvas.addEventListener('pointercancel', handlePointerLeave, { passive: true });

    let resizeFrameId = 0;
    const performResize = () => {
      resizeFrameId = 0;
      const nextWidth = container.clientWidth || window.innerWidth;
      const nextHeight = container.clientHeight || window.innerHeight;
      if (nextWidth === 0 || nextHeight === 0) {
        return;
      }

      const portraitAspect = portraitDataRef.current
        ? portraitDataRef.current.aspectRatio
        : 0.75;
      fitCameraToPortrait(camera, nextWidth, nextHeight, portraitAspect);

      const nextPixelRatio = getEffectivePixelRatio(isLowEnd);
      renderer.setPixelRatio(nextPixelRatio);
      renderer.setSize(nextWidth, nextHeight);

      if (materialRef.current) {
        materialRef.current.uniforms.uPixelRatio.value = nextPixelRatio;
      }
    };

    const scheduleResize = () => {
      if (resizeFrameId === 0) {
        resizeFrameId = window.requestAnimationFrame(performResize);
      }
    };

    const resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(container);

    const initPortraitParticles = async () => {
      try {
        const texture = await loadPortraitTexture(PORTRAIT_CONFIG.image.src, {
          crossOrigin: PORTRAIT_CONFIG.image.crossOrigin,
        });

        if (isCancelled) {
          texture.dispose();
          return;
        }

        const pixelData = extractPortraitPixelData(texture.image);

        if (isCancelled) {
          texture.dispose();
          return;
        }

        textureRef.current = texture;
        portraitDataRef.current = pixelData;

        const currentWidth = container.clientWidth || window.innerWidth;
        const currentHeight = container.clientHeight || window.innerHeight;
        if (currentWidth > 0 && currentHeight > 0) {
          fitCameraToPortrait(camera, currentWidth, currentHeight, pixelData.aspectRatio);
        }

        const particleOptions = {
          ...PORTRAIT_CONFIG.particles,
          sampleStep: isLowEnd
            ? PORTRAIT_CONFIG.particles.lowEndSampleStep
            : PORTRAIT_CONFIG.particles.sampleStep,
        };

        const { geometry } = createPortraitParticleGeometry(pixelData, particleOptions);
        const currentPixelRatio = getEffectivePixelRatio(isLowEnd);

        const material = new THREE.ShaderMaterial({
          vertexShader,
          fragmentShader,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          uniforms: {
            uTime: { value: 0 },
            uProgress: { value: 0 },
            uProgressLag: { value: 0 },
            uMouse: { value: new THREE.Vector2(0, 0) },
            uMouseVelocity: { value: new THREE.Vector2(0, 0) },
            uHover: { value: 0 },
            uPixelRatio: { value: currentPixelRatio },
            uPointSize: { value: PORTRAIT_CONFIG.particles.pointSize },
            uSizeVariation: { value: PORTRAIT_CONFIG.particles.sizeVariation },
            uGlowIntensity: { value: PORTRAIT_CONFIG.particles.glowIntensity },
            uTrailIntensity: { value: PORTRAIT_CONFIG.particles.trailIntensity },
            uColorVibrance: { value: PORTRAIT_CONFIG.particles.colorVibrance },
            uHueVariation: { value: PORTRAIT_CONFIG.particles.hueVariation },
            uFloatAmplitude: { value: PORTRAIT_CONFIG.particles.floatAmplitude },
            uFloatSpeed: { value: PORTRAIT_CONFIG.particles.floatSpeed },
            uAttractionRadius: { value: PORTRAIT_CONFIG.interaction.attractionRadius },
            uAttractionStrength: { value: PORTRAIT_CONFIG.interaction.attractionStrength },
            uRepulsionRadius: { value: PORTRAIT_CONFIG.interaction.repulsionRadius },
            uRepulsionStrength: { value: PORTRAIT_CONFIG.interaction.repulsionStrength },
            uTurbulenceStrength: { value: PORTRAIT_CONFIG.physics.turbulenceStrength },
            uTurbulenceFrequency: { value: PORTRAIT_CONFIG.physics.turbulenceFrequency },
            uTurbulenceSpeed: { value: PORTRAIT_CONFIG.physics.turbulenceSpeed },
            uSwirlStrength: { value: PORTRAIT_CONFIG.physics.swirlStrength },
            uStaggerAmount: { value: PORTRAIT_CONFIG.physics.staggerAmount },
          },
        });

        applyReducedMotionUniforms(material);
        materialRef.current = material;

        const points = new THREE.Points(geometry, material);
        // Prevent scattered particles from being culled against the assembled bounding sphere.
        points.frustumCulled = false;
        scene.add(points);

        setLoadState({ status: 'ready', error: null });
      } catch (err) {
        if (isCancelled) {
          return;
        }

        const message =
          err instanceof Error ? err.message : 'Unable to load portrait image.';
        setLoadState({ status: 'error', error: message });
      }
    };

    initPortraitParticles();

    const clock = new THREE.Clock();
    let elapsedTime = 0;
    let animationFrameId = 0;
    let isPaused = document.hidden;

    const renderLoop = () => {
      if (isPaused || isCancelled) {
        animationFrameId = 0;
        return;
      }

      const delta = Math.min(clock.getDelta(), 0.05);
      elapsedTime += delta;

      const material = materialRef.current;
      if (material) {
        const {
          progressSpeed,
          inertiaLagSpeed,
          hoverSpeed,
          mouseLerpSpeed,
          velocityDecaySpeed,
        } = PORTRAIT_CONFIG.interaction;
        const progressAlpha = 1 - Math.exp(-progressSpeed * delta);
        const lagAlpha = 1 - Math.exp(-inertiaLagSpeed * delta);
        const hoverAlpha = 1 - Math.exp(-hoverSpeed * delta);
        const mouseAlpha = 1 - Math.exp(-mouseLerpSpeed * delta);
        const velocityAlpha = 1 - Math.exp(-velocityDecaySpeed * delta);

        material.uniforms.uTime.value = elapsedTime;
        material.uniforms.uProgress.value +=
          (interactionState.targetProgress - material.uniforms.uProgress.value) * progressAlpha;
        material.uniforms.uProgressLag.value +=
          (material.uniforms.uProgress.value - material.uniforms.uProgressLag.value) * lagAlpha;
        material.uniforms.uHover.value +=
          (interactionState.targetHover - material.uniforms.uHover.value) * hoverAlpha;

        interactionState.prevMouse.copy(material.uniforms.uMouse.value);
        material.uniforms.uMouse.value.lerp(interactionState.targetMouse, mouseAlpha);

        if (delta > 0.0001) {
          interactionState.instantVelocity
            .copy(material.uniforms.uMouse.value)
            .sub(interactionState.prevMouse)
            .divideScalar(delta)
            .clampLength(0, 12);
          material.uniforms.uMouseVelocity.value.lerp(
            interactionState.instantVelocity,
            velocityAlpha
          );
        }
      }

      renderer.render(scene, camera);
      animationFrameId = window.requestAnimationFrame(renderLoop);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        isPaused = true;
        if (animationFrameId !== 0) {
          window.cancelAnimationFrame(animationFrameId);
          animationFrameId = 0;
        }
      } else {
        isPaused = false;
        // Discard accumulated hidden-tab delta to prevent sudden jumps on resume.
        clock.getDelta();
        if (animationFrameId === 0 && !isCancelled) {
          animationFrameId = window.requestAnimationFrame(renderLoop);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!isPaused) {
      animationFrameId = window.requestAnimationFrame(renderLoop);
    }

    return () => {
      isCancelled = true;
      if (animationFrameId !== 0) {
        window.cancelAnimationFrame(animationFrameId);
      }
      if (resizeFrameId !== 0) {
        window.cancelAnimationFrame(resizeFrameId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
      resizeObserver.disconnect();

      canvas.removeEventListener('pointerenter', updatePointerFromEvent);
      canvas.removeEventListener('pointermove', updatePointerFromEvent);
      canvas.removeEventListener('pointerdown', updatePointerFromEvent);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('pointercancel', handlePointerLeave);

      materialRef.current = null;

      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }
      portraitDataRef.current = null;

      disposeScene(scene);
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div ref={containerRef} className="particle-portrait-container">
      {loadState.status === 'loading' && (
        <div className="particle-portrait-status" role="status" aria-live="polite">
          Loading portrait...
        </div>
      )}
      {loadState.status === 'error' && (
        <div className="particle-portrait-status particle-portrait-status--error" role="alert">
          {loadState.error}
        </div>
      )}
    </div>
  );
}

export default ParticlePortrait;
