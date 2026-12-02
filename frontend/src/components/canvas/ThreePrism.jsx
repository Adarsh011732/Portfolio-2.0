import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const FRAME_INTERVAL = 1000 / 30;

export default function ThreePrism() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    let frameId = null;
    let previousFrame = null;
    let stage = null;
    let unavailable = false;

    function createStage() {
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: 'low-power' });
      } catch {
        unavailable = true;
        return;
      }

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
      camera.position.z = 7.5;
      const group = new THREE.Group();
      group.rotation.set(0.32, -0.6, 0.12);
      scene.add(group);

      const solid = new THREE.IcosahedronGeometry(1.4, 0);
      const wireframe = new THREE.WireframeGeometry(solid);
      solid.dispose();
      const shellMaterial = new THREE.LineBasicMaterial({ color: 0xb0b0b0, transparent: true, opacity: 0.65 });
      group.add(new THREE.LineSegments(wireframe, shellMaterial));

      const core = new THREE.OctahedronGeometry(0.65, 0);
      const coreMaterial = new THREE.MeshBasicMaterial({ color: 0x353535, wireframe: true });
      group.add(new THREE.Mesh(core, coreMaterial));

      const ring = new THREE.TorusGeometry(1.85, 0.012, 8, 64);
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x686868 });
      const orbit = new THREE.Mesh(ring, ringMaterial);
      orbit.rotation.x = 1.1;
      group.add(orbit);

      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      container.appendChild(renderer.domElement);
      stage = { renderer, scene, camera, group, resources: [wireframe, shellMaterial, core, coreMaterial, ring, ringMaterial] };
      resize();
    }

    function draw() {
      if (stage) stage.renderer.render(stage.scene, stage.camera);
    }

    function resize() {
      if (!stage) return;
      const { clientWidth: width, clientHeight: height } = container;
      if (!width || !height) return;
      stage.camera.aspect = width / height;
      stage.camera.updateProjectionMatrix();
      stage.renderer.setSize(width, height);
      if (inView && !document.hidden) draw();
    }

    function animate(now) {
      if (previousFrame === null) previousFrame = now - FRAME_INTERVAL;
      const elapsed = now - previousFrame;
      if (elapsed >= FRAME_INTERVAL - 1) {
        stage.group.rotation.y += Math.min(elapsed, 50) * 0.00022;
        stage.group.rotation.x += Math.min(elapsed, 50) * 0.00008;
        draw();
        previousFrame = now;
      }
      frameId = requestAnimationFrame(animate);
    }

    function stop() {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previousFrame = null;
    }

    function update() {
      if (!inView || document.hidden || unavailable) {
        stop();
        return;
      }
      if (!stage) createStage();
      if (!stage) return;
      if (reducedMotion.matches) {
        stop();
        draw();
      } else if (frameId === null) {
        frameId = requestAnimationFrame(animate);
      }
    }

    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio > 0;
      update();
    }, { threshold: 0.05 });
    const sizing = new ResizeObserver(resize);
    intersection.observe(container);
    sizing.observe(container);
    document.addEventListener('visibilitychange', update);
    reducedMotion.addEventListener('change', update);

    return () => {
      stop();
      sizing.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', update);
      reducedMotion.removeEventListener('change', update);
      if (stage) {
        stage.resources.forEach(resource => resource.dispose());
        stage.renderer.dispose();
        stage.renderer.domElement.remove();
      }
    };
  }, []);

  return <div ref={containerRef} className="h-full w-full pointer-events-none" aria-hidden="true" />;
}
